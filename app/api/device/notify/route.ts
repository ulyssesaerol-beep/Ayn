// The console's red button. Pages the crew for the train at the top of the
// cleaning list, at the hour the dashboard is showing.
//
//   POST /api/device/notify   Authorization: Bearer <AYN_DEVICE_TOKEN>
//
//   { "result": "sent", "train": "A3" }
//   { "result": "cooldown", "retryInMs": 9000 }   pressed again within 15 s
//   { "error": "…" }                              with a 4xx/5xx status
//
// Public in proxy.ts; the device token is the check.
import { sendDispatch } from '@/lib/ayn/crew-dispatch'
import { checkDevice, consoleState, sharedHour } from '@/lib/ayn/device'

export const dynamic = 'force-dynamic'
export const maxDuration = 20

export async function POST(request: Request) {
  const denied = checkDevice(request)
  if (denied) return denied

  // Without the shared clock, page for the current hour (the start of the
  // scenario) rather than refusing: the button should always do something.
  const clock = await sharedHour()
  const hour = 'hour' in clock ? clock.hour : 0
  const { topTrain } = consoleState(hour)
  const result = await sendDispatch(topTrain, hour, 'console')

  if (!result.ok) return Response.json({ error: result.error }, { status: result.status })
  if ('skipped' in result) return Response.json({ result: 'cooldown', retryInMs: Math.max(0, result.retryInMs ?? 0) })
  return Response.json({ result: 'sent', train: topTrain, id: result.id })
}
