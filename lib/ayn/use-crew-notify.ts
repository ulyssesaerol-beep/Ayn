'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import type { CrewNotification, NotificationKind, NotificationSource } from './notify'
import { supabaseBrowser } from './supabase'

/** How far back the dashboard looks for alerts it should still show. */
const RECENT_MS = 30 * 60 * 1000

export interface NotifyConfig {
  /** Telegram is configured, so the buttons can send. */
  telegram: boolean
  /** Alerts are recorded in Supabase, so acknowledgements come back live. */
  tracking: boolean
}

/** A send this device started that the server has not confirmed yet, or that failed. */
export interface PendingSend {
  trainId: string
  kind: NotificationKind
  state: 'sending' | 'sent' | 'failed'
  at: number
  error?: string
}

/**
 * Something the screen should announce: a page went out ('sent'), someone
 * tapped Acknowledge ('ack'), or the automatic heads-up went out ('warning').
 * Announced once each, on every screen that is open when it happens.
 */
export interface CrewEvent {
  key: string
  type: 'sent' | 'ack' | 'warning'
  trainId: string
  plantId: string
  source: NotificationSource | null
  /** When it happened (ms). For 'ack', the acknowledgement time. */
  at: number
  /** When the page went out (ms), for "58 s after the page". */
  sentAt: number
  by?: string
}

const isDispatch = (r: Pick<CrewNotification, 'kind'>) => r.kind === 'dispatch' || r.kind === ('manual' as string)

export function useCrewNotify() {
  const [config, setConfig] = useState<NotifyConfig | null>(null)
  const [rows, setRows] = useState<CrewNotification[]>([])
  const [pending, setPending] = useState<Record<string, PendingSend>>({})
  const [events, setEvents] = useState<CrewEvent[]>([])
  // Alerts sent before the last Reset are hidden, so a new run starts clean.
  const [since, setSince] = useState(() => Date.now() - RECENT_MS)
  const mounted = useRef(true)
  // Event keys already announced, so realtime echoes of our own sends and
  // repeated updates never pop twice.
  const announced = useRef(new Set<string>())

  const announce = useCallback((event: CrewEvent) => {
    if (announced.current.has(event.key)) return
    announced.current.add(event.key)
    setEvents((list) => [...list, event])
  }, [])

  const dismiss = useCallback((key: string) => setEvents((list) => list.filter((e) => e.key !== key)), [])

  useEffect(() => {
    mounted.current = true
    fetch('/api/notify')
      .then((r) => (r.ok ? r.json() : null))
      .then((c: NotifyConfig | null) => mounted.current && setConfig(c ?? { telegram: false, tracking: false }))
      .catch(() => mounted.current && setConfig({ telegram: false, tracking: false }))
    return () => {
      mounted.current = false
    }
  }, [])

  // Recorded alerts: load the recent ones, then follow inserts and updates
  // (delivery and acknowledgement are updates) over realtime. Only once the
  // server says alerts are recorded, so a project without the table stays quiet.
  const tracking = Boolean(config?.telegram && config.tracking)
  useEffect(() => {
    if (!tracking) return
    const supabase = supabaseBrowser()
    if (!supabase) return
    let cancelled = false
    const mountedAt = Date.now()

    const onRow = (row: CrewNotification, previous?: CrewNotification) => {
      setRows((list) =>
        [row, ...list.filter((r) => r.id !== row.id)].sort((a, b) => b.sent_at.localeCompare(a.sent_at)),
      )
      const sentAt = Date.parse(row.sent_at)
      // Nothing from before this screen opened pops up.
      if (sentAt < mountedAt - 5000) return
      const base = { trainId: row.train_id, plantId: row.plant_id, source: row.source, sentAt }
      if (row.delivered && !previous?.delivered) {
        announce({ ...base, key: `sent:${row.id}`, type: isDispatch(row) ? 'sent' : 'warning', at: sentAt })
      }
      if (row.acknowledged_at && !previous?.acknowledged_at) {
        announce({
          ...base,
          key: `ack:${row.id}`,
          type: 'ack',
          at: Date.parse(row.acknowledged_at),
          by: row.acknowledged_by ?? 'the crew',
        })
      }
    }

    const byId = new Map<string, CrewNotification>()
    const channel = supabase
      .channel('ayn-crew')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'notifications' }, (payload) => {
        if (payload.eventType === 'DELETE') {
          const old = payload.old as { id?: string }
          if (old.id) byId.delete(old.id)
          setRows((list) => list.filter((r) => r.id !== old.id))
          return
        }
        const row = payload.new as CrewNotification
        const previous = byId.get(row.id)
        byId.set(row.id, row)
        onRow(row, previous)
      })
      .subscribe()

    void supabase
      .from('notifications')
      .select(
        'id, kind, source, train_id, plant_id, hour, message, sent_at, delivered, acknowledged_at, acknowledged_by',
      )
      .gte('sent_at', new Date(Date.now() - RECENT_MS).toISOString())
      .order('sent_at', { ascending: false })
      .limit(50)
      .then(({ data }) => {
        if (cancelled || !data) return
        for (const r of data as CrewNotification[]) if (!byId.has(r.id)) byId.set(r.id, r)
        setRows((list) => mergeRows(list, data as CrewNotification[]))
      })

    return () => {
      cancelled = true
      void supabase.removeChannel(channel)
    }
  }, [tracking, announce])

  /** Page the crew for a train. Rings the phone and asks for an Acknowledge. */
  const send = useCallback(
    async (trainId: string, hour: number, source: NotificationSource = 'dashboard') => {
      setPending((p) => ({ ...p, [trainId]: { trainId, kind: 'dispatch', state: 'sending', at: Date.now() } }))
      try {
        const res = await fetch('/api/notify', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ kind: 'dispatch', trainId, hour, source }),
        })
        const body = (await res.json().catch(() => null)) as {
          error?: string
          id?: string
          skipped?: boolean
          retryInMs?: number
        } | null
        if (!res.ok) throw new Error(body?.error ?? 'The alert was not sent.')
        if (!mounted.current) return
        setPending((p) => ({ ...p, [trainId]: { trainId, kind: 'dispatch', state: 'sent', at: Date.now() } }))
        if (body?.id && !body.skipped) {
          // Announce from the response straight away; the realtime echo is ignored.
          const now = Date.now()
          announce({
            key: `sent:${body.id}`,
            type: 'sent',
            trainId,
            plantId: trainId.charAt(0),
            source,
            at: now,
            sentAt: now,
          })
        }
      } catch (err) {
        if (!mounted.current) return
        const error = err instanceof Error ? err.message : 'The alert was not sent.'
        setPending((p) => ({ ...p, [trainId]: { trainId, kind: 'dispatch', state: 'failed', at: Date.now(), error } }))
      }
    },
    [announce],
  )

  /** The automatic heads-up, once per playback run. Silent, no Acknowledge. */
  const warn = useCallback(async (hour: number, runId: string) => {
    try {
      await fetch('/api/notify', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ kind: 'warning', hour, runId }),
      })
    } catch {
      // A missed heads-up is not worth interrupting the demo for.
    }
  }, [])

  const reset = useCallback(() => {
    setSince(Date.now())
    setPending({})
    setEvents([])
  }, [])

  const visible = rows.filter((r) => Date.parse(r.sent_at) >= since)

  /** The latest page for a train since the last reset, if any. */
  const latestFor = useCallback(
    (trainId: string) => visible.find((r) => r.train_id === trainId && isDispatch(r)) ?? null,
    [visible],
  )

  return {
    config,
    send,
    warn,
    reset,
    latestFor,
    pending,
    events,
    dismiss,
    /** The latest page for any train since the last reset. */
    latestDispatch: visible.find(isDispatch) ?? null,
    /** The latest heads-up since the last reset. */
    latestWarning: visible.find((r) => r.kind === 'warning') ?? null,
  }
}

function mergeRows(list: CrewNotification[], incoming: CrewNotification[]) {
  const byId = new Map(list.map((r) => [r.id, r]))
  for (const r of incoming) if (!byId.has(r.id)) byId.set(r.id, r)
  return [...byId.values()].sort((a, b) => b.sent_at.localeCompare(a.sent_at))
}
