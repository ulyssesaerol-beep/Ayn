// Crew notifications from the dashboards. Posts to the crew's Telegram group
// and records the message in Supabase, so every screen shows it was sent and,
// once someone taps Acknowledge in Telegram, who acknowledged it.
//
//   GET  /api/notify   { telegram, tracking }: what is configured
//   POST /api/notify   { kind: 'dispatch', trainId, hour, source?: 'dashboard' | 'console' }
//                      { kind: 'warning', hour, runId }
//
// Warnings carry the playback run id, so the heads-up goes out once per run
// however many screens are watching. Dispatches have a short cooldown, so the
// console button and the on-screen button cannot double-page the crew.
//
// Behind the demo password (proxy.ts), like the rest of /api.
import { sendDispatch, sendWarning } from '@/lib/ayn/crew-dispatch'
import { isTrainId } from '@/lib/ayn/notify'
import { supabaseAdmin } from '@/lib/ayn/supabase-admin'
import { telegramConfigured } from '@/lib/ayn/telegram'

export const dynamic = 'force-dynamic'
export const maxDuration = 20

export async function GET() {
  return Response.json({ telegram: telegramConfigured(), tracking: supabaseAdmin() !== null })
}

interface NotifyBody {
  kind?: unknown
  trainId?: unknown
  hour?: unknown
  runId?: unknown
  source?: unknown
}

export async function POST(request: Request) {
  const body = (await request.json().catch(() => null)) as NotifyBody | null
  const hour = typeof body?.hour === 'number' && Number.isFinite(body.hour) ? body.hour : 0

  let result
  if (body?.kind === 'warning') {
    const runId = typeof body.runId === 'string' && /^[a-z0-9-]{1,40}$/i.test(body.runId) ? body.runId : null
    if (!runId) return Response.json({ error: 'A warning needs a run id.' }, { status: 400 })
    result = await sendWarning(hour, runId)
  } else {
    const trainId = body?.trainId
    if (!isTrainId(trainId)) return Response.json({ error: 'Unknown train.' }, { status: 400 })
    result = await sendDispatch(trainId, hour, body?.source === 'console' ? 'console' : 'dashboard')
  }

  if (!result.ok) return Response.json({ error: result.error }, { status: result.status })
  return Response.json(result)
}
