import { CLEANING_LIMIT, type TrainState } from './model'

export const defaults = { cost: 4, demand: 1.5, cleaning: 2, recovery: 6 }
export type Assumptions = typeof defaults
export const number = (n: number) => Math.round(n).toLocaleString('en-US')

// One planned outage, plus extra recovery time if the cleaning limit is exceeded.
// Capacity is in millions of imperial gallons per day.
export function compare(train: TrainState, delay: number, settings = defaults, capacity = train.capacityMigd) {
  const flow = capacity * 4546.09 / 24
  const scenario = (wait: number) => {
    const pressure = train.pressureDrop + wait * train.ratePerHour
    const overdue = Math.max(0, wait - train.hoursToLimit)
    const downtime = settings.cleaning + Math.min(overdue, settings.recovery)
    const lost = flow * downtime
    return { pressure, downtime, lost, cost: lost * settings.cost, households: lost / settings.demand,
      risk: pressure >= CLEANING_LIMIT ? 'Critical' : train.hoursToLimit - wait <= 72 ? 'Watch' : 'Healthy' }
  }
  const now = scenario(0)
  const later = scenario(delay)
  return { now, later, preserved: later.lost - now.lost, avoided: later.cost - now.cost }
}

export function simulationAnswer(train: TrainState, delay: number) {
  const { now, later, preserved } = compare(train, delay)
  return `In this simulation, cleaning ${train.id} now costs ${number(now.lost)} cubic metres of output. Waiting ${delay} hours brings pressure drop to ${later.pressure.toFixed(1)}% and puts ${number(later.lost)} cubic metres at risk, worth AED ${number(later.cost)}. ${preserved > 0 ? 'Acting now could preserve ' + number(preserved) + ' cubic metres.' : 'Both options have the same estimated downtime.'}`
}
