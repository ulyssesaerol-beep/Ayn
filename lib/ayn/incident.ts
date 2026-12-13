import type { CrewNotification } from './notify'

export const milestones = ['Crew paged', 'Crew acknowledged', 'Inspection started', 'Intervention completed', 'Recovery verified']
export const actions = ['Acknowledge', 'Start inspection', 'Complete intervention', 'Verify recovery']
export type Entry = { at: string; by: string }

export function timeline(row: CrewNotification): Entry[] {
  const entries = [{ at: row.sent_at, by: row.source ?? 'Ayn' }]
  if (row.acknowledged_at) entries.push({ at: row.acknowledged_at, by: row.acknowledged_by ?? 'Crew' }, ...(row.progress ?? []))
  return entries
}

export function report(row: CrewNotification) {
  const events = timeline(row)
  return [
    'Ayn incident report · ' + row.id,
    'Plant ' + row.plant_id + ' · Train ' + row.train_id + ' · Forecast +' + row.hour + ' h',
    row.message,
    ...events.map((e,i) => e.at + '   ' + milestones[i] + ' · ' + e.by),
    'Elapsed time ' + Math.round((Date.parse(events.at(-1)!.at) - Date.parse(row.sent_at)) / 1000) + ' seconds',
    'Recovery recorded by crew confirmation. Times in UTC.',
  ].join('\n')
}
