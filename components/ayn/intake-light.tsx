import { cn } from '@/lib/utils'
import type { fleetSummary, Status } from '@/lib/ayn/model'
import { statusBg, statusVar } from './status-dot'

const LIGHT: Record<Status, string> = { healthy: 'green', watch: 'amber', critical: 'red' }

/** One line on where the bloom is, matching what the console's light shows. */
export function intakeLightLine(level: Status, summary: ReturnType<typeof fleetSummary>) {
  const ttc = summary.timeToCritical
  if (level === 'critical') return `${summary.topRisk.plant.name} intake is critical`
  if (ttc !== null) return `Bloom ${Math.round(ttc)} h from ${summary.topRisk.plant.name}`
  return 'All intakes within normal range'
}

/**
 * The intake light: the same green, amber or red as the LED ring on the Ayn
 * console. It breathes while it is not green.
 */
export function IntakeLight({
  level,
  summary,
  size = 'default',
  className,
}: {
  level: Status
  summary: ReturnType<typeof fleetSummary>
  size?: 'default' | 'console'
  className?: string
}) {
  const big = size === 'console'
  return (
    <div
      key={level}
      role="status"
      className={cn(
        'ayn-pop flex items-center rounded-full border',
        big ? 'gap-3.5 py-3 pr-7 pl-5' : 'gap-2.5 py-1.5 pr-4 pl-3',
        level !== 'healthy' && 'ayn-breathe',
        className,
      )}
      style={
        {
          '--ayn-accent': statusVar[level],
          background: `color-mix(in oklab, ${statusVar[level]} 12%, transparent)`,
          borderColor: `color-mix(in oklab, ${statusVar[level]} 50%, transparent)`,
        } as React.CSSProperties
      }
    >
      <span aria-hidden className={cn('rounded-full', statusBg[level], big ? 'size-[18px]' : 'size-2.5')} />
      <span className={cn('font-semibold', big ? 'text-2xl' : 'text-sm')}>Intake light: {LIGHT[level]}</span>
      <span className={cn('text-muted-foreground', big ? 'text-xl' : 'hidden text-sm md:inline')}>
        {intakeLightLine(level, summary)}
      </span>
    </div>
  )
}
