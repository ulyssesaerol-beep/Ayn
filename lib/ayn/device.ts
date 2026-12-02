// The Ayn console's ESP32 talks to two routes with a shared token:
//
//   AYN_DEVICE_TOKEN   any long random string; the same value goes in the
//                      firmware's secrets.h. Without it the routes answer 503.
//
// The ESP32 sends it as `Authorization: Bearer <token>`.
import { fleetSummary, rankedTrains, riskStatus, type Status } from './model'
import { supabaseAdmin } from './supabase-admin'

export function deviceToken(): string | null {
  return process.env.AYN_DEVICE_TOKEN?.trim() || null
}

/** null when the request may go ahead, otherwise the response to send. */
export function checkDevice(request: Request): Response | null {
  const expected = deviceToken()
  if (!expected) {
    return Response.json({ error: 'AYN_DEVICE_TOKEN is not set on the server.' }, { status: 503 })
  }
  const header = request.headers.get('authorization') ?? ''
  const given = header.startsWith('Bearer ') ? header.slice(7).trim() : ''
  if (!safeEqual(given, expected)) return Response.json({ error: 'Wrong device token.' }, { status: 401 })
  return null
}

function safeEqual(a: string, b: string) {
  if (a.length !== b.length) return false
  let diff = 0
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i)
  return diff === 0
}

/**
 * The forecast hour every dashboard is showing: the shared `scenario` row the
 * console screen writes as it plays. null when Supabase is not set up.
 */
export async function sharedHour(): Promise<number | null> {
  const db = supabaseAdmin()
  if (!db) return null
  const { data } = await db.from('scenario').select('hour').eq('id', 1).maybeSingle()
  return typeof data?.hour === 'number' ? data.hour : null
}

export interface ConsoleState {
  hour: number
  /** The intake light: the highest bloom risk across the three intakes. */
  status: Status
  /** The train a press of the red button pages the crew for. */
  topTrain: string
}

export function consoleState(hour: number): ConsoleState {
  const summary = fleetSummary(hour)
  return {
    hour,
    status: riskStatus(summary.topRisk.risk),
    topTrain: rankedTrains(hour)[0].id,
  }
}
