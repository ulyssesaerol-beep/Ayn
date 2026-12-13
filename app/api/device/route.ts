// Console status for the ESP32, polled about twice a second.
//
//   GET /api/device   Authorization: Bearer <AYN_DEVICE_TOKEN>
//
//   {
//     "status": "healthy" | "watch" | "critical",   ring colour
//     "hour": 31,                                     forecast hour on screen
//     "topTrain": "A3",                               what the button would page for
//     "dispatch": null | {                            latest page in the last 10 min
//       "id": "…", "train": "A3",
//       "acked": false, "by": null
//     }
//   }
//
// Kept small and flat so the firmware can parse it with a fixed buffer.
// Public in proxy.ts; the device token is the check.
import { checkDevice, consoleState, sharedHour } from '@/lib/ayn/device'
import { supabaseAdmin } from '@/lib/ayn/supabase-admin'

export const dynamic = 'force-dynamic'

const RECENT_MS = 10 * 60 * 1000

export async function GET(request: Request) {
  const denied = checkDevice(request)
  if (denied) return denied

  const clock = await sharedHour()
  if ('error' in clock) return Response.json({ error: clock.error }, { status: 503 })
  const state = consoleState(clock.hour)

  let dispatch = null
  const db = supabaseAdmin()
  if (db) {
    const { data } = await db
      .from('notifications')
      .select('*')
      .eq('kind', 'dispatch')
      .eq('delivered', true)
      .gte('sent_at', new Date(Date.now() - RECENT_MS).toISOString())
      .order('sent_at', { ascending: false })
      .limit(1)
    const row = data?.[0]
    if (row) {
      dispatch = {
        id: row.id as string,
        train: row.train_id as string,
        stage: row.acknowledged_at ? 1 + (row.progress?.length ?? 0) : 0,
        acked: Boolean(row.acknowledged_at),
        by: (row.acknowledged_by as string | null) ?? null,
      }
    }
  }

  return Response.json(
    { status: state.status, hour: state.hour, topTrain: state.topTrain, dispatch },
    { headers: { 'Cache-Control': 'no-store' } },
  )
}
