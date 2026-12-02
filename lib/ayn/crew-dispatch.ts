// Server side of crew notifications: record the message in Supabase, post it
// to Telegram, and mark it delivered. Used by /api/notify (the dashboards) and
// /api/device/notify (the console's red button).
import { crewMessage, warningMessage, type NotificationKind, type NotificationSource } from './notify'
import { supabaseAdmin } from './supabase-admin'
import { sendAlert, telegramConfigured } from './telegram'

/** A second dispatch inside this window is treated as the same press. */
export const DISPATCH_COOLDOWN_MS = 15_000

export type SendResult =
  | { ok: true; id: string; delivered: true }
  | { ok: true; skipped: true; reason: 'duplicate' | 'cooldown'; id?: string; retryInMs?: number }
  | { ok: false; status: number; error: string }

// Used when Supabase is not set up, so the cooldown still holds on one server.
let lastDispatchAt = 0

export async function sendWarning(hour: number, runId: string): Promise<SendResult> {
  const message = warningMessage(hour)
  return record({
    kind: 'warning',
    source: 'auto',
    trainId: message.trainId,
    message,
    dedupeKey: `warning:${runId}`,
    silent: true,
  })
}

export async function sendDispatch(trainId: string, hour: number, source: NotificationSource): Promise<SendResult> {
  const db = supabaseAdmin()
  const since = Date.now() - DISPATCH_COOLDOWN_MS
  if (db) {
    const { data } = await db
      .from('notifications')
      .select('id, sent_at')
      .eq('kind', 'dispatch')
      .gte('sent_at', new Date(since).toISOString())
      .order('sent_at', { ascending: false })
      .limit(1)
    const recent = data?.[0] as { id: string; sent_at: string } | undefined
    if (recent) {
      return {
        ok: true,
        skipped: true,
        reason: 'cooldown',
        id: recent.id,
        retryInMs: Date.parse(recent.sent_at) + DISPATCH_COOLDOWN_MS - Date.now(),
      }
    }
  } else if (lastDispatchAt > since) {
    return {
      ok: true,
      skipped: true,
      reason: 'cooldown',
      retryInMs: lastDispatchAt + DISPATCH_COOLDOWN_MS - Date.now(),
    }
  }
  lastDispatchAt = Date.now()

  const result = await record({
    kind: 'dispatch',
    source,
    trainId,
    message: crewMessage(trainId, hour, source),
    dedupeKey: null,
    silent: false,
  })
  if (!result.ok) lastDispatchAt = 0
  return result
}

interface RecordInput {
  kind: NotificationKind
  source: NotificationSource
  trainId: string
  message: { plain: string; html: string; plantId: string; hour: number }
  dedupeKey: string | null
  silent: boolean
}

async function record({ kind, source, trainId, message, dedupeKey, silent }: RecordInput): Promise<SendResult> {
  if (!telegramConfigured()) {
    return {
      ok: false,
      status: 503,
      error: 'Telegram is not set up. Add TELEGRAM_BOT_TOKEN and TELEGRAM_CHAT_ID, then redeploy.',
    }
  }
  const db = supabaseAdmin()

  // Record first, so the Acknowledge button can carry the row id.
  let id: string = crypto.randomUUID()
  if (db) {
    const { data, error } = await db
      .from('notifications')
      .insert({
        kind,
        source,
        train_id: trainId,
        plant_id: message.plantId,
        hour: message.hour,
        message: message.plain,
        dedupe_key: dedupeKey,
      })
      .select('id')
      .single()
    if (error) {
      // Another device already sent this warning in this run.
      if (error.code === '23505') return { ok: true, skipped: true, reason: 'duplicate' }
      return { ok: false, status: 500, error: `Could not record the alert: ${error.message}` }
    }
    id = data.id as string
  }

  try {
    const sent = await sendAlert(message.html, { ackId: kind === 'dispatch' ? id : undefined, silent })
    if (db) {
      await db
        .from('notifications')
        .update({ delivered: true, telegram_chat_id: sent.chatId, telegram_message_id: sent.messageId })
        .eq('id', id)
    }
    return { ok: true, id, delivered: true }
  } catch (err) {
    // Drop the record so a retry is not blocked by the dedupe key or cooldown.
    if (db) await db.from('notifications').delete().eq('id', id)
    return {
      ok: false,
      status: 502,
      error: err instanceof Error ? err.message : 'Telegram did not accept the message.',
    }
  }
}
