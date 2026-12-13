'use client'

import { useEffect, useState } from 'react'
import { actions, milestones, report, timeline } from '@/lib/ayn/incident'
import type { CrewNotification } from '@/lib/ayn/notify'
import { publishFocus } from '@/lib/ayn/focus'
import { compare, number } from '@/lib/ayn/impact'
import { rankedTrains } from '@/lib/ayn/model'
import { cn } from '@/lib/utils'

export function drillRow(train: string, hour: number): CrewNotification {
  return { id: 'drill-' + Date.now(), source: 'console', kind: 'dispatch', train_id: train,
    plant_id: train[0], hour: Math.round(hour), message: 'Training exercise · No crew page sent',
    sent_at: new Date().toISOString(), delivered: true, acknowledged_at: null, acknowledged_by: null, progress: [] }
}

export function IncidentPanel({row, advance, close}: {
  row: CrewNotification; advance?: (row: CrewNotification) => void; close: () => void
}) {
  const entries = timeline(row)
  const stage = entries.length - 1
  const done = stage === actions.length
  const [now, setNow] = useState(() => Date.now())
  const train = rankedTrains(row.hour).find(t => t.id === row.train_id)!
  const impact = compare(train, 6)
  useEffect(() => {
    if (!done) {
      const timer = setInterval(() => setNow(Date.now()), 1000)
      return () => clearInterval(timer)
    }
  }, [done])
  useEffect(() => {
    if (!row.acknowledged_at && Date.now() - Date.parse(row.sent_at) < 15000)
      publishFocus({plant: train.plant, target: train.id, hour: row.hour})
  }, [row.id, row.sent_at, row.acknowledged_at, row.hour, train.id, train.plant])
  const elapsed = Math.max(0, Math.floor(((done ? Date.parse(entries[stage].at) : now) - Date.parse(row.sent_at))/1000))
  function step() {
    const event = { at: new Date().toISOString(), by: 'Drill crew' }
    advance?.(stage === 0 ? {...row, acknowledged_at: event.at, acknowledged_by: event.by}
      : {...row, progress: [...(row.progress ?? []), event]})
  }
  return <section aria-live="polite" className={cn('flex min-h-0 flex-1 flex-col gap-4 overflow-auto rounded-2xl border bg-card p-7', done ? 'border-healthy' : 'border-critical/70')}>
    <div className="flex items-center justify-between text-xl font-semibold">
      <span className={done ? 'text-healthy' : 'text-critical'}>{advance && 'DRILL · '}{done ? 'RECOVERY VERIFIED' : 'ACTIVE INCIDENT'}</span>
      <span className="tabular-nums">{Math.floor(elapsed/60)}m {String(elapsed%60).padStart(2,'0')}s</span>
    </div>
    <div><h2 className="text-4xl font-semibold">Train {train.id} · Plant {train.plant}</h2>
      <p className="mt-1 text-lg text-muted-foreground">Paged at +{row.hour} h · Pressure drop {train.pressureDrop.toFixed(1)}%</p></div>
    <div className="rounded-xl bg-muted px-5 py-3 text-lg">
      <p>Simulated exposure with a 6 h delay</p>
      <strong className="text-2xl">{number(impact.later.lost)} m³ · AED {number(impact.later.cost)}</strong>
    </div>
    <ol>{milestones.map((label,i) => <li key={label} className="flex items-center gap-3 border-b py-3 text-xl">
      <span className={cn('grid size-8 shrink-0 place-items-center rounded-full border', entries[i] && 'bg-healthy text-stage')}>{entries[i] ? '✓' : i+1}</span>
      <span className={entries[i] ? '' : 'text-muted-foreground'}>{label}</span>
      {entries[i] && <span className="ml-auto max-w-48 truncate text-base text-muted-foreground">{entries[i].by} · {new Date(entries[i].at).toLocaleTimeString('en-GB',{timeZone:'Asia/Dubai'})}</span>}
    </li>)}</ol>
    <div className="mt-auto flex flex-wrap items-center justify-between gap-2 text-lg">
      {done ? <a className="rounded-full bg-primary px-5 py-3 font-semibold text-primary-foreground"
        download={'Ayn-' + row.id + '.txt'} href={'data:text/plain;charset=utf-8,' + encodeURIComponent(report(row))}>Download incident report</a>
        : advance ? <button onClick={step} className="rounded-full bg-primary px-6 py-3 font-semibold text-primary-foreground">{actions[stage]}</button>
        : <p>{row.progress === undefined ? 'Apply notifications.sql to enable all stages' : 'Next on Telegram · ' + actions[stage]}</p>}
      <button onClick={close} className="rounded-full border px-4 py-2">{advance ? 'Exit drill' : 'Minimize'}</button>
    </div>
  </section>
}
