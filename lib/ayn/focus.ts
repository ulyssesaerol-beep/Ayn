import { fleetSummary, rankedTrains, TRAINS, type PlantId } from './model'
import { supabaseBrowser } from './supabase'

const parts = [
  ['screens', 'Intake screens', /intake|\bscreens?\b|bloom|chlorophyll/i],
  ['daf', 'Flotation', /\bdaf\b|flotation/i],
  ['media', 'Media filters', /media filter|sand filter/i],
  ['cartridges', 'Cartridge filters', /cartridge/i],
  ['pump', 'High-pressure pump', /pump/i],
  ['erd', 'Energy recovery', /energy recovery|\berd\b/i],
  ['dosing', 'Dosing skid', /dos(e|ing)|coagulant/i],
  ['perm', 'Permeate tank', /permeate tank|water tank/i],
  ['outfall', 'Brine outfall', /brine|outfall/i],
] as const

export type Focus = { plant: PlantId; target: string; hour: number; delay?: number; preview?: { now: number; later: number } }
export const focusLabel = (target: string) => parts.find(([key]) => key === target)?.[1] ?? (target ? 'Train ' + target : 'Overview')

const words = 'zero one two three four five six seven eight nine ten eleven twelve'.split(' ')
function trainId(text: string) {
  const m = text.match(/\b([abc])[\s-]*(\d+|one|two|three|four|five)\b/i)
  return m && m[1].toUpperCase() + (Number(m[2]) || words.indexOf(m[2].toLowerCase()))
}
const plantId = (s: string) => s.match(/\bplant\s+([abc])\b/i)?.[1].toUpperCase() as PlantId | undefined

export function resolveFocus(q: string, answer: string, hour: number, previous?: Focus): Focus | undefined {
  const explicit = trainId(q)
  const plant = plantId(q)
  const part = parts.slice(1).find(([, , re]) => re.test(q)) ?? (parts[0][2].test(q) ? parts[0] : undefined)
  const simulation = /\b(delay|wait|postpone|defer|do nothing|what if|what happens if)\b/i.test(q) &&
    /\b(clean\w*|delay|wait|postpone|defer|do nothing)\b/i.test(q)
  const trains = rankedTrains(hour)
  const followUp = /\b(it|that|this|there|instead|its)\b/i.test(q) || simulation
  const requested = explicit ?? (followUp && !plant && !part && !/which train|most at risk/i.test(q) ? previous?.target : undefined)
  const named = trains.find(t => t.id === (requested || trainId(answer)) && (!plant || t.plant === plant))
  if (explicit && !named) return
  if (!explicit && part && !simulation && !/train|vessel/i.test(q))
    return { plant: plant ?? plantId(answer) ?? named?.plant ?? (followUp && previous?.plant || fleetSummary(hour).topRisk.plant.id), target: part[0], hour }
  if (simulation || named || /train|vessel|membrane|clean first/i.test(q)) {
    const t = named ?? trains.find(t => !plant || t.plant === plant)!
    const focus: Focus = { plant: t.plant, target: t.id, hour }
    if (simulation) {
      const duration = q.toLowerCase().match(/(\d+(?:\.\d+)?|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve)\s*(?:h(?:ours?|rs?)?)\b/)
      focus.delay = duration ? Math.min(72, Number(duration[1]) || Math.max(0, words.indexOf(duration[1]))) : /do nothing/i.test(q) ? 72 : 6
    }
    return focus
  }
  const site = plant ?? plantId(answer)
  const item = parts.find(([, , re]) => re.test(answer))
  if (site || item) return { plant: site ?? fleetSummary(hour).topRisk.plant.id, target: item?.[0] ?? '', hour }
}

const key = 'ayn-focus-v1'
const sent = new Set<string>()
export function publishFocus(focus: Focus) {
  const payload = { ...focus, id: crypto.randomUUID() }
  sent.add(payload.id)
  if (sent.size > 100) sent.delete(sent.values().next().value!)
  try { localStorage.setItem(key, JSON.stringify(payload)) } catch { /* private browsing */ }
  const client = supabaseBrowser()
  if (!client) return
  const channel = client.channel(key)
  // Supabase reuses the listener's channel on the console. Keep it subscribed.
  void channel.httpSend('focus', payload).catch(() => {})
}

export function listenFocus(receive: (focus: Focus) => void) {
  const seen = new Set<string>()
  function accept(f: Focus & {id: string}) {
    if (!f || typeof f.id !== 'string' || sent.has(f.id) || seen.has(f.id) || !['A','B','C'].includes(f.plant) ||
      !Number.isFinite(f.hour) || f.hour < 0 || f.hour > 72) return
    const train = TRAINS.some(t => t.id === f.target && t.plant === f.plant)
    if (!train && f.target !== '' && !parts.some(([k]) => k === f.target)) return
    if (f.delay !== undefined && (!train || !Number.isFinite(f.delay) || f.delay < 0 || f.delay > 72)) return
    if (f.preview !== undefined && (!f.preview || !Number.isFinite(f.preview.now) || !Number.isFinite(f.preview.later))) return
    seen.add(f.id)
    if (seen.size > 100) seen.delete(seen.values().next().value!)
    receive(f)
  }
  function local(e: StorageEvent) {
    if (e.key === key && e.newValue) {
      try { accept(JSON.parse(e.newValue)) } catch { /* malformed event */ }
    }
  }
  window.addEventListener('storage', local)
  const client = supabaseBrowser()
  const channel = client?.channel(key).on('broadcast', { event: 'focus' }, e => accept(e.payload)).subscribe()
  return () => {
    window.removeEventListener('storage', local)
    if (channel) void client?.removeChannel(channel)
  }
}
