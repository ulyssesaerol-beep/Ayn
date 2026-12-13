'use client'

import { focusLabel, listenFocus, type Focus } from '@/lib/ayn/focus'
import { compare, number } from '@/lib/ayn/impact'
import { Pause, Play } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import {
  CLEANING_LIMIT,
  PLANTS,
  fleetSummary,
  formatClock,
  formatHours,
  plantRisk,
  rankedTrains,
  riskStatus,
  type PlantId,
} from '@/lib/ayn/model'
import { useLiveData } from '@/lib/ayn/use-live-data'
import { cn } from '@/lib/utils'
import { IntakeLight } from './intake-light'
import { Logo } from './logo'
import { Plant3D, type PlantViewPreset } from './plant-3d'
import { StatusDot, statusBg } from './status-dot'
import { TrainDrawer } from './train-drawer'

const VIEWS: { id: PlantViewPreset; label: string }[] = [
  { id: 'overview', label: 'Overview' },
  { id: 'vessels', label: 'Vessel row' },
  { id: 'intake', label: 'Intake' },
]

/** How long the camera tour stays on each view. */
const TOUR_MS = 12_000

/**
 * Plant mode: the 3D plant on its own screen, for a monitor at the booth. It
 * follows the hour the console is showing, and by default the plant the bloom
 * threatens most. The camera tours the plant until someone touches it.
 */
export function PlantScreen() {
  const live = useLiveData()
  const hour = live.hour ?? 0
  const summary = fleetSummary(hour)
  const level = riskStatus(summary.topRisk.risk)
  const fleetCritical = summary.trainsAtRisk > 0
  const clock = formatClock(hour)

  // Follow the bloom: show the plant at most risk until someone picks one.
  const [follow, setFollow] = useState(true)
  const [chosen, setChosen] = useState<PlantId>('A')
  const plantId = follow ? summary.topRisk.plant.id : chosen
  const plant = PLANTS.find((p) => p.id === plantId)!
  const risk = plantRisk(plant, hour)
  const trains = rankedTrains(hour)
    .filter((t) => t.plant === plantId)
    .sort((a, b) => a.id.localeCompare(b.id))

  // Camera tour: overview, vessel row, intake, round again.
  const [touring, setTouring] = useState(true)
  const [view, setView] = useState<{ id: PlantViewPreset; n: number }>({ id: 'overview', n: 0 })
  useEffect(() => {
    if (!touring) return
    const timer = setInterval(() => {
      setView((v) => {
        const next = VIEWS[(VIEWS.findIndex((x) => x.id === v.id) + 1) % VIEWS.length].id
        return { id: next, n: v.n + 1 }
      })
    }, TOUR_MS)
    return () => clearInterval(timer)
  }, [touring])

  const [selectedId, setSelectedId] = useState<string | null>(null)
  const selected = rankedTrains(hour).find((t) => t.id === selectedId) ?? null

  const [focus, setFocus] = useState<Focus>()
  const focusedTrain = focus && rankedTrains(focus.hour).find(t => t.id === focus.target)
  const impact = focusedTrain && focus?.delay !== undefined ? compare(focusedTrain, focus.delay) : null
  const previousTarget = useRef<string | undefined>(undefined)
  const activeRow = useRef<HTMLLIElement>(null)
  useEffect(() => {
    activeRow.current?.scrollIntoView({ block: 'nearest' })
  }, [focus?.target])
  useEffect(() => listenFocus(f => {
    setSelectedId(null)
    setTouring(false)
    setFollow(false)
    setChosen(f.plant)
    if (!f.preview || previousTarget.current !== f.target) {
      const id = f.target === 'screens' ? 'intake' : /^[ABC][1-5]$/.test(f.target) ? 'vessels' : 'overview'
      setView(v => ({ id, n: v.n + 1 }))
    }
    previousTarget.current = f.target
    setFocus(f)
  }), [])

  // Dragging or zooming the plant ends the tour, so it does not fight the hand.
  const canvasRef = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const el = canvasRef.current
    if (!el) return
    const stop = () => setTouring(false)
    el.addEventListener('pointerdown', stop)
    el.addEventListener('wheel', stop, { passive: true })
    return () => {
      el.removeEventListener('pointerdown', stop)
      el.removeEventListener('wheel', stop)
    }
  }, [])

  const goto = (id: PlantViewPreset) => {
    setTouring(false)
    setFocus(undefined)
    setView((v) => ({ id, n: v.n + 1 }))
  }

  return (
    <div className="fixed inset-0 flex flex-col gap-5 overflow-hidden bg-stage px-8 pt-6 pb-7 text-foreground">
      {/* Header */}
      <header className="flex items-center justify-between gap-6">
        <div className="flex items-center gap-4">
          <Logo className="size-11" animated />
          <span className="text-[34px] leading-none font-semibold tracking-tight">Ayn</span>
          <span lang="ar" dir="rtl" className="text-[28px] leading-none text-muted-foreground">
            عين
          </span>
          <span aria-hidden className="mx-1 h-7 w-px bg-border" />
          <span className="text-lg text-muted-foreground">Plant view</span>
        </div>
        <IntakeLight level={level} summary={summary} size="console" />
        <div className="flex items-center gap-5">
          <span
            className={cn(
              'inline-flex items-center gap-2 rounded-full border px-3.5 py-1.5 text-base',
              live.enabled && live.connected ? 'border-healthy/40' : 'text-muted-foreground',
            )}
          >
            <span
              aria-hidden
              className={cn('size-2 rounded-full', live.enabled && live.connected ? 'bg-healthy' : 'bg-watch')}
            />
            {!live.enabled ? 'Simulated' : live.connected ? 'Following the console' : 'Connecting'}
          </span>
          <div className="text-end">
            <p className="text-[32px] leading-tight font-semibold tracking-tight">{clock.offset}</p>
            <p className="text-base text-muted-foreground">{clock.stamp}</p>
          </div>
        </div>
      </header>

      <div className="flex min-h-0 flex-1 gap-5">
        {/* The plant */}
        <section
          aria-label={`3D view of ${plant.name}`}
          data-fleet-critical={fleetCritical || undefined}
          className="ayn-plant-viewport relative isolate min-w-0 flex-1 overflow-hidden rounded-[14px] border bg-stage"
        >
          <div ref={canvasRef} className="absolute inset-0">
            <Plant3D target={focus?.target} plantId={plantId} hour={hour} onSelect={setSelectedId} fill bare view={view.id} viewKey={view.n} />
          </div>

          {/* Plant name and intake risk */}
          <div className="pointer-events-none absolute top-5 left-6 rounded-xl bg-stage/70 px-4 py-3 backdrop-blur-sm">
            <p key={plantId} className="ayn-swap text-2xl font-semibold">
              {plant.name}
            </p>
            <p className="text-lg text-muted-foreground">{plant.location}</p>
            <p className="mt-2 flex items-center gap-2 text-lg">
              <span aria-hidden className={cn('size-2.5 rounded-full', statusBg[riskStatus(risk)])} />
              Intake bloom risk {Math.round(risk * 100)}%
            </p>
          </div>
          <div className="sr-only" role="status">{fleetCritical ? `${summary.trainsAtRisk} trains at the cleaning limit` : ''}</div>

          {/* Plant and camera controls */}
          <div className="absolute right-5 bottom-5 flex flex-col items-end gap-2.5">
            <div className="flex rounded-full border bg-stage/80 p-1 backdrop-blur-sm" role="group" aria-label="Plant">
              <button
                type="button"
                onClick={() => { setFocus(undefined); setFollow(true); goto('overview') }}
                aria-pressed={follow}
                className={cn(
                  'rounded-full px-4 py-1.5 text-base transition-colors',
                  follow ? 'bg-primary text-primary-foreground' : 'text-muted-foreground hover:text-foreground',
                )}
              >
                Follow the bloom
              </button>
              {PLANTS.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => {
                    setFocus(undefined)
                    setFollow(false)
                    setChosen(p.id)
                  }}
                  aria-pressed={!follow && chosen === p.id}
                  className={cn(
                    'rounded-full px-4 py-1.5 text-base transition-colors',
                    !follow && chosen === p.id
                      ? 'bg-primary text-primary-foreground'
                      : 'text-muted-foreground hover:text-foreground',
                  )}
                >
                  {p.name}
                </button>
              ))}
            </div>
            <div className="flex items-center gap-1 rounded-full border bg-stage/80 p-1 backdrop-blur-sm">
              <button
                type="button"
                onClick={() => { setFocus(undefined); setTouring((t) => !t) }}
                aria-pressed={touring}
                aria-label={touring ? 'Stop the camera tour' : 'Start the camera tour'}
                className="inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-base text-muted-foreground hover:text-foreground"
              >
                {touring ? <Pause className="size-4" aria-hidden /> : <Play className="size-4" aria-hidden />}
                Tour
              </button>
              {VIEWS.map((v) => (
                <button
                  key={v.id}
                  type="button"
                  onClick={() => goto(v.id)}
                  aria-pressed={view.id === v.id}
                  className={cn(
                    'rounded-full px-3.5 py-1.5 text-base transition-colors',
                    view.id === v.id ? 'bg-muted text-foreground' : 'text-muted-foreground hover:text-foreground',
                  )}
                >
                  {v.label}
                </button>
              ))}
            </div>
          </div>

          <p className="pointer-events-none absolute bottom-4 left-6 hidden text-base text-muted-foreground min-[1600px]:block">
            Drag to rotate, scroll to zoom, click a vessel for its readings
          </p>
        </section>

        {/* Trains at this plant */}
        <aside className="flex w-[400px] shrink-0 flex-col gap-4">
          {focus && <section aria-live="polite" className="ayn-pop rounded-xl border border-primary/50 bg-primary/10 p-4">
            <div className="flex items-center justify-between"><strong className="text-xl text-primary">{focusLabel(focus.target)} · Plant {focus.plant}</strong>
              <button className="rounded-full border px-3 py-1" onClick={() => { goto('overview'); setFollow(true); setTouring(true) }}>Resume tour</button></div>
            {impact && <div className="mt-3">
              <p>Simulated loss · +{focus.hour.toFixed(1)} h snapshot</p>
              <div className="mt-2 grid grid-cols-2"><div>Act now<br/><strong>{number(focus.preview?.now ?? impact.now.lost)} m³</strong></div>
              <div>Wait {focus.delay} h<br/><strong>{number(focus.preview?.later ?? impact.later.lost)} m³</strong></div></div>
            </div>}
          </section>}
          <section className="flex min-h-0 flex-1 flex-col rounded-[14px] border bg-card px-6 pt-5 pb-3">
            <h2 className="text-lg font-medium text-muted-foreground">Trains at {plant.name}</h2>
            <p className="mt-1 flex justify-between text-sm text-muted-foreground">
              <span className="ps-7">Train, pressure drop</span>
              <span>To the limit</span>
            </p>
            <ul key={plantId} className="ayn-swap mt-2 flex flex-col overflow-y-auto">
              {trains.map((t) => (
                <li key={t.id} ref={focus?.target === t.id ? activeRow : undefined} className={cn('border-t first:border-t-0', focus?.target === t.id && 'bg-primary/15 text-primary')}>
                  <button
                    type="button"
                    onClick={() => setSelectedId(t.id)}
                    className="flex w-full items-center gap-4 py-3.5 text-start transition-colors hover:bg-muted/40"
                  >
                    <span aria-hidden className={cn('size-3 shrink-0 rounded-full', statusBg[t.status])} />
                    <span className="flex min-w-0 flex-1 flex-col">
                      <span className="text-2xl font-semibold">{t.id}</span>
                      <span className="text-base text-muted-foreground">
                        {t.pressureDrop.toFixed(1)}% of {CLEANING_LIMIT}%
                      </span>
                    </span>
                    <span className="flex flex-col items-end">
                      <span className="text-xl font-medium tabular-nums">{formatHours(t.hoursToLimit)}</span>
                    </span>
                  </button>
                  <span aria-hidden className="mb-3 block h-1 rounded-full bg-muted">
                    <span
                      className={cn(
                        'block h-full rounded-full transition-[width,background-color] duration-500',
                        statusBg[t.status],
                      )}
                      style={{ width: `${t.health}%` }}
                    />
                  </span>
                </li>
              ))}
            </ul>
          </section>
          <ul
            className={cn(focus && 'max-[1450px]:hidden', 'flex flex-col gap-2 rounded-[14px] border bg-card px-6 py-4 text-base text-muted-foreground')}
            aria-label="Colour legend"
          >
            <li>
              <StatusDot status="healthy" label="Healthy, over 72 h to the limit" />
            </li>
            <li>
              <StatusDot status="watch" label="Watch, reaches the limit within 72 h" />
            </li>
            <li>
              <StatusDot status="critical" label="Critical, at the cleaning limit now" />
            </li>
            <li className="inline-flex items-center gap-1.5">
              <span aria-hidden className="size-2 rounded-full bg-bloom" />
              Algal bloom at the intake
            </li>
          </ul>
        </aside>
      </div>

      <TrainDrawer train={selected} hour={hour} onClose={() => setSelectedId(null)} />
    </div>
  )
}
