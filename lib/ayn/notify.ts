// Crew notifications: the messages Ayn sends to the crew's Telegram group, and
// the record the dashboard shows for each. Pure functions, shared by the API
// routes (which send) and the dashboards (which display).
//
// Two kinds:
//   warning   sent automatically, once per playback run, when the intake risk
//             first reaches amber. A quiet heads-up with no Acknowledge button.
//   dispatch  sent by a person, from the console's red button or the Notify
//             crew button on screen. Rings the phone and asks for an Acknowledge.

import {
  CLEANING_LIMIT,
  PLANTS,
  TRAINS,
  fleetSummary,
  formatClock,
  formatHours,
  plantRisk,
  rankedTrains,
  riskStatus,
  STATUS_LABEL,
  trainStateAt,
} from './model'

export type NotificationKind = 'warning' | 'dispatch'

/** Where a dispatch was sent from. Warnings are always 'auto'. */
export type NotificationSource = 'auto' | 'dashboard' | 'console'

/** A row of the `notifications` table, as the dashboard reads it. */
export interface CrewNotification {
  id: string
  kind: NotificationKind
  source: NotificationSource | null
  train_id: string
  plant_id: string
  hour: number
  message: string
  sent_at: string
  delivered: boolean
  acknowledged_at: string | null
  acknowledged_by: string | null
  progress?: import('./incident').Entry[]
}

export function isTrainId(id: unknown): id is string {
  return typeof id === 'string' && TRAINS.some((t) => t.id === id)
}

const escapeHtml = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')

/**
 * The dispatch for one train at one forecast hour, as Telegram HTML plus a
 * plain text copy for the database and the dashboard.
 */
export function crewMessage(trainId: string, hour: number, source: NotificationSource) {
  const spec = TRAINS.find((t) => t.id === trainId)
  if (!spec) throw new Error(`Unknown train ${trainId}`)
  const plant = PLANTS.find((p) => p.id === spec.plant)!
  const h = clampHour(hour)
  const train = trainStateAt(spec, h)
  const risk = plantRisk(plant, h)
  const clock = formatClock(h)
  const ranked = rankedTrains(h)
  const next = ranked.find((t) => t.id !== trainId)

  const drop = `Pressure drop is ${train.pressureDrop.toFixed(1)}%`
  const action =
    train.hoursToLimit <= 0
      ? `Clean ${trainId} now. ${drop}, past the ${CLEANING_LIMIT}% limit.`
      : train.hoursToLimit > 72
        ? `Check ${trainId}, first in line for cleaning. ${drop} of the ${CLEANING_LIMIT}% limit.`
        : `Clean ${trainId} within ${formatHours(train.hoursToLimit)}. ${drop} of the ${CLEANING_LIMIT}% limit.`
  const lines = [
    `Crew needed: ${plant.name}, ${plant.location}`,
    `Forecast ${clock.offset} (${clock.stamp})`,
    '',
    action,
    `Intake bloom risk ${Math.round(risk * 100)}%, ${STATUS_LABEL[riskStatus(risk)].toLowerCase()}.`,
    next ? `Next in line: ${next.id}, ${formatHours(next.hoursToLimit).toLowerCase()} to the limit.` : null,
    '',
    source === 'console' ? 'Sent from the Ayn console in the control room.' : 'Sent from the Ayn dashboard.',
    'Tap Acknowledge when you are on it.',
  ].filter((l): l is string => l !== null)

  return render(lines, plant.id, h)
}

/**
 * The automatic heads-up when the intake risk first reaches amber. Nobody has
 * to act yet, so it carries no Acknowledge button and arrives silently.
 */
export function warningMessage(hour: number) {
  const h = clampHour(hour)
  const summary = fleetSummary(h)
  const plant = summary.topRisk.plant
  const clock = formatClock(h)
  const top = rankedTrains(h).find((t) => t.plant === plant.id) ?? rankedTrains(h)[0]
  const ttc = summary.timeToCritical
  const lines = [
    `Heads-up: bloom heading for ${plant.name}`,
    `Forecast ${clock.offset} (${clock.stamp})`,
    '',
    `Intake bloom risk is ${Math.round(summary.topRisk.risk * 100)}% and rising` +
      (ttc ? `, critical in about ${Math.round(ttc)} h.` : '.'),
    `${top.id} is first in line for cleaning.`,
    '',
    'No action yet. The control room will page you if a crew is needed.',
  ]
  return { ...render(lines, plant.id, h), trainId: top.id }
}

function clampHour(hour: number) {
  return Math.max(0, Math.min(72, Math.round(hour)))
}

function render(lines: string[], plantId: string, hour: number) {
  const plain = lines.join('\n')
  const html = [`<b>${escapeHtml(lines[0])}</b>`, ...lines.slice(1).map(escapeHtml)].join('\n')
  return { plain, html, plantId, hour }
}

/** The line Telegram shows under the message once someone acknowledges it. */
export function ackLine(name: string, at: Date) {
  const time = new Intl.DateTimeFormat('en-GB', {
    hour: '2-digit',
    minute: '2-digit',
    timeZone: 'Asia/Dubai',
  }).format(at)
  return `Acknowledged by ${name} at ${time} GST`
}
