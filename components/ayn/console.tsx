'use client'

import { IncidentPanel, drillRow } from './incident-panel'
import { ImpactPanel } from './impact-panel'
import { Bell, Check, Maximize, Pause, Play, RotateCcw, Send } from 'lucide-react'
import { useCallback, useEffect, useState } from 'react'
import { Slider } from '@/components/ui/slider'
import { HORIZON_HOURS, STATUS_LABEL, formatClock, formatHours, type Status } from '@/lib/ayn/model'
import { useAynSession } from '@/lib/ayn/use-ayn-session'
import { useStageScale } from '@/hooks/use-stage-scale'
import { cn } from '@/lib/utils'
import { BloomMap } from './bloom-map'
import { CountUp } from './count-up'
import { CrewMoments } from './crew-moments'
import { IntakeLight } from './intake-light'
import { buildKpis } from './kpi-strip'
import { Logo } from './logo'
import { TONE, copyFor } from './recommendation-card'
import { statusBg, statusVar } from './status-dot'

/** The console screen is laid out at this size and scaled to fit any monitor. */
const STAGE_W = 1920
const STAGE_H = 1080

const clock = (ms: number) =>
  new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Dubai' }).format(new Date(ms))

/**
 * Console mode: the dashboard for the monitor in the Ayn console. One screen,
 * no scrolling, readable from a few metres. Space plays and pauses, R resets,
 * F goes full screen. The red button on the console pages the crew; the
 * button on screen does the same if the hardware is not there.
 */
export function Console() {
  const s = useAynSession()
  const scale = useStageScale()
  const clockNow = formatClock(s.hour)

  const [drill, setDrill] = useState<ReturnType<typeof drillRow>>()
  const [hidden, setHidden] = useState('')
  const dispatch = s.crew.latestDispatch
  const incident = dispatch && hidden !== dispatch.id ? dispatch : drill
  useEffect(() => {
    if (dispatch) setDrill(undefined)
  }, [dispatch?.id])
  const { controls } = s
  const onKey = useCallback(
    (e: KeyboardEvent) => {
      if (e.target instanceof HTMLElement && e.target.closest('dialog, button, input, textarea, [role="slider"]')) return
      if (e.code === 'Space') {
        e.preventDefault()
        controls.toggle()
      } else if (e.key === 'r' || e.key === 'R') controls.reset()
      else if (e.key === 'f' || e.key === 'F') void toggleFullscreen()
    },
    [controls],
  )
  useEffect(() => {
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onKey])

  const level = s.level
  const ttc = s.summary.timeToCritical
  const copy = copyFor(level, s.top, s.summary.topRisk.plant.name, ttc)

  return (
    <div className="fixed inset-0 overflow-hidden bg-stage text-foreground">
      <div
        className="absolute top-1/2 left-1/2 flex flex-col gap-6 px-10 pt-7 pb-8"
        style={{
          width: STAGE_W,
          height: STAGE_H,
          transform: `translate(-50%, -50%) scale(${scale})`,
        }}
      >
        {/* Header */}
        <header className="flex items-center justify-between">
          <div className="flex items-center gap-4">
            <Logo className="size-[52px]" animated />
            <span className="text-[40px] leading-none font-semibold tracking-tight">Ayn</span>
            <span lang="ar" dir="rtl" className="text-[34px] leading-none text-muted-foreground">
              عين
            </span>
            <span aria-hidden className="mx-2 h-8 w-px bg-border" />
            <ImpactPanel hour={s.hour} consoleMode incidentId={incident?.id} />
          </div>

          <IntakeLight level={level} summary={s.summary} size="console" />

          <div className="flex items-center gap-5">
            <LiveBadge enabled={s.live.enabled} connected={s.live.connected} />
            <div className="text-end">
              <p className="text-4xl leading-tight font-semibold tracking-tight">{clockNow.offset}</p>
              <p className="text-lg text-muted-foreground">{clockNow.stamp}</p>
            </div>
          </div>
        </header>

        {/* Body */}
        <div className="flex min-h-0 flex-1 gap-6">
          <section
            aria-label="Bloom forecast"
            className="flex min-w-0 flex-1 flex-col overflow-hidden rounded-[14px] border bg-card"
          >
            <div className="relative min-h-0 flex-1">
              <BloomMap hour={s.hour} />
              <div className="pointer-events-none absolute top-5 left-6">
                <p className="text-2xl font-semibold">Bloom forecast</p>
                <p className="text-lg text-muted-foreground">Chlorophyll drift toward the intakes, next 72 hours</p>
              </div>
            </div>
            <div className="flex items-center gap-6 border-t px-7 py-5">
              <button
                type="button"
                onClick={controls.toggle}
                className="grid size-14 shrink-0 place-items-center rounded-full bg-primary text-primary-foreground transition-transform active:scale-95"
                aria-label={s.playing ? 'Pause' : 'Play the 72 hour forecast'}
              >
                {s.playing ? <Pause className="size-6" aria-hidden /> : <Play className="ms-0.5 size-6" aria-hidden />}
              </button>
              <button
                type="button"
                onClick={controls.reset}
                className="grid size-11 shrink-0 place-items-center rounded-full text-muted-foreground hover:bg-muted"
                aria-label="Reset to now"
              >
                <RotateCcw className="size-5" aria-hidden />
              </button>
              <div className="flex flex-1 flex-col gap-2.5">
                <Slider
                  value={[s.hour]}
                  min={0}
                  max={HORIZON_HOURS}
                  step={1}
                  thumbAlignment="center"
                  onValueChange={(v) => controls.scrub(Array.isArray(v) ? v[0] : v)}
                  getAriaLabel={() => 'Forecast time, hours from now'}
                />
                <div className="flex justify-between text-base text-muted-foreground" aria-hidden>
                  <span>Now</span>
                  <span>+24 h</span>
                  <span>+48 h</span>
                  <span>+72 h</span>
                </div>
              </div>
              <p className="w-56 text-end text-base text-muted-foreground">Space to play · R to reset</p>
            </div>
          </section>

          <div className="flex w-[600px] shrink-0 flex-col gap-6">
            {incident ? <IncidentPanel key={incident.id} row={incident}
              advance={incident === drill ? setDrill : undefined}
              close={() => { setHidden(incident.id); setDrill(undefined) }} /> : <>
            {/* Recommendation */}
            <section
              aria-live="polite"
              className="rounded-[14px] border px-7 py-5 transition-colors duration-500"
              style={{ background: `color-mix(in oklab, ${statusVar[level]} 9%, var(--card))` }}
            >
              <div className="flex items-center justify-between">
                <h2 className="text-lg font-medium text-muted-foreground">Recommendation</h2>
                <span
                  key={level}
                  className="ayn-pop inline-flex items-center gap-2 rounded-full border bg-card px-4 py-1.5 text-lg font-semibold"
                >
                  <span aria-hidden className={cn('size-2.5 rounded-full', statusBg[level])} />
                  {TONE[level].word}
                </span>
              </div>
              <div key={level} className="ayn-swap">
                <p className="mt-3 text-[32px] leading-[1.15] font-semibold tracking-tight text-balance">
                  {copy.headline}
                </p>
                <p className="mt-3 text-xl leading-snug text-muted-foreground text-pretty">{copy.actions[0]}</p>
              </div>
            </section>

            <CrewCard session={s} onIncident={() => {
              if (dispatch) setHidden('')
              else setDrill(drillRow(s.top.id, s.hour))
            }} />

            {/* Next to clean */}
            <section className="flex min-h-0 flex-1 flex-col overflow-hidden rounded-[14px] border bg-card px-7 pt-4 pb-1">
              <h2 className="text-lg font-medium text-muted-foreground">Next to clean</h2>
              <ol className="mt-1 flex flex-col">
                {s.trains.slice(0, 3).map((t) => (
                  <li key={t.id} className="flex items-center gap-4 border-t py-3 first:border-t-0">
                    <span aria-hidden className={cn('size-3 rounded-full', statusBg[t.status])} />
                    <span className="w-12 text-2xl font-semibold">{t.id}</span>
                    <span className="flex-1 text-lg text-muted-foreground">Plant {t.plant}</span>
                    <span className="text-[22px] font-medium tabular-nums">{formatHours(t.hoursToLimit)}</span>
                  </li>
                ))}
              </ol>
            </section>
            </>}
          </div>
        </div>

        {/* KPIs */}
        <dl className="grid grid-cols-4 gap-px overflow-hidden rounded-[14px] border bg-border">
          {buildKpis(s.summary).map((k) => (
            <div key={k.label} className="flex flex-col gap-2 bg-card px-7 py-5">
              <dt className="text-lg font-medium text-muted-foreground">{k.label}</dt>
              <dd className="flex items-baseline gap-2">
                <span className="text-5xl font-semibold tracking-tight">
                  {k.count === undefined ? k.value : <CountUp value={k.count} suffix={k.suffix} />}
                </span>
                {k.unit && <span className="text-xl text-muted-foreground">{k.unit}</span>}
              </dd>
              <dd className="flex items-center gap-2 text-lg text-muted-foreground">
                <span aria-hidden className={cn('size-2.5 rounded-full', statusBg[k.status])} />
                <span className="sr-only">{STATUS_LABEL[k.status]}:</span>
                {k.note}
              </dd>
            </div>
          ))}
        </dl>
      </div>

      <button
        type="button"
        onClick={() => void toggleFullscreen()}
        className="absolute right-3 bottom-3 grid size-9 place-items-center rounded-full text-muted-foreground/60 hover:bg-muted hover:text-foreground"
        aria-label="Full screen"
      >
        <Maximize className="size-4" aria-hidden />
      </button>

      <CrewMoments events={s.crew.events} onDismiss={s.crew.dismiss} size="console" />
    </div>
  )
}

type Session = ReturnType<typeof useAynSession>

/** Where the crew stands: not paged, paged and waiting, or acknowledged. */
function CrewCard({ session: s, onIncident }: { session: Session; onIncident: () => void }) {
  const { crew } = s
  const row = crew.latestDispatch
  const pending = row ? null : Object.values(crew.pending).sort((a, b) => b.at - a.at)[0]
  const warning = crew.latestWarning

  let state: { tone: Status | 'idle'; icon: React.ReactNode; title: string; sub: React.ReactNode }
  if (!crew.config) {
    state = { tone: 'idle', icon: <Bell />, title: 'Connecting…', sub: 'Checking the Telegram setup' }
  } else if (!crew.config.telegram) {
    state = {
      tone: 'idle',
      icon: <Bell />,
      title: 'Telegram is not set up',
      sub: 'Add TELEGRAM_BOT_TOKEN and TELEGRAM_CHAT_ID',
    }
  } else if (row?.acknowledged_at) {
    const at = Date.parse(row.acknowledged_at)
    const secs = Math.max(1, Math.round((at - Date.parse(row.sent_at)) / 1000))
    state = {
      tone: 'healthy',
      icon: <Check />,
      title: `Acknowledged by ${row.acknowledged_by ?? 'the crew'}`,
      sub: `${row.train_id} · ${clock(at)} GST · ${secs < 90 ? `${secs} s` : `${Math.round(secs / 60)} min`} after the page`,
    }
  } else if (row) {
    state = {
      tone: 'watch',
      icon: <Send />,
      title: `Paged for ${row.train_id} at ${clock(Date.parse(row.sent_at))}`,
      sub: (
        <span className="flex items-center gap-2.5">
          {row.source === 'console' ? 'From the console button' : 'From the dashboard'} · waiting for acknowledgement
        </span>
      ),
    }
  } else if (pending?.state === 'sending') {
    state = { tone: 'watch', icon: <Send />, title: 'Paging the crew…', sub: 'Sending on Telegram' }
  } else if (pending?.state === 'failed') {
    state = { tone: 'critical', icon: <Bell />, title: 'The page did not go out', sub: pending.error ?? '' }
  } else if (pending?.state === 'sent') {
    state = {
      tone: 'watch',
      icon: <Send />,
      title: `Paged at ${clock(pending.at)}`,
      sub: 'Acknowledgements need Supabase tracking',
    }
  } else {
    state = {
      tone: 'idle',
      icon: <Bell />,
      title: 'Crew not paged',
      sub: s.level === 'healthy' ? 'Nothing needs a crew right now' : `${s.top.id} is first in line for cleaning`,
    }
  }

  const accent = state.tone === 'idle' ? 'var(--muted-foreground)' : statusVar[state.tone]

  return (
    <section className="rounded-[14px] border bg-card px-7 py-5">
      <div className="flex items-center justify-between">
        <h2 className="text-lg font-medium text-muted-foreground">Crew on Telegram</h2>
        <button onClick={onIncident} className="rounded-full border px-4 py-1 text-base text-primary">{row ? 'View incident' : 'Run drill'}</button>
        {crew.config?.telegram && (
          <button
            type="button"
            onClick={() => s.notifyTop('console')}
            className="rounded-full border px-3.5 py-1 text-base text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
          >
            Page from screen
          </button>
        )}
      </div>
      <div key={state.title} className="ayn-swap mt-4 flex items-center gap-[18px]">
        <span
          className="grid size-16 shrink-0 place-items-center rounded-full border [&>svg]:size-7"
          style={{
            color: accent,
            background: `color-mix(in oklab, ${accent} 15%, transparent)`,
            borderColor: `color-mix(in oklab, ${accent} 55%, transparent)`,
          }}
        >
          {state.icon}
        </span>
        <div className="min-w-0">
          <p className="truncate text-[26px] leading-tight font-semibold">{state.title}</p>
          <p className="mt-1 text-lg text-muted-foreground">{state.sub}</p>
        </div>
      </div>
      <div className="mt-5 flex items-center gap-3 rounded-[10px] bg-muted px-4 py-3">
        <span aria-hidden className="size-3 rounded-full bg-critical" />
        <span className="flex-1 text-lg font-medium">Press the red button to page the crew</span>
        {warning && (
          <span className="ayn-fade text-base text-muted-foreground">
            Heads-up sent {clock(Date.parse(warning.sent_at))}
          </span>
        )}
      </div>
    </section>
  )
}

function LiveBadge({ enabled, connected }: { enabled: boolean; connected: boolean }) {
  const label = !enabled ? 'Simulated' : connected ? 'Live' : 'Connecting'
  return (
    <span
      className={cn(
        'inline-flex items-center gap-2 rounded-full border px-3.5 py-1.5 text-base',
        enabled && connected ? 'border-healthy/40' : 'text-muted-foreground',
      )}
    >
      <span aria-hidden className={cn('size-2 rounded-full', enabled && connected ? 'bg-healthy' : 'bg-watch')} />
      {label}
    </span>
  )
}

async function toggleFullscreen() {
  try {
    if (document.fullscreenElement) await document.exitFullscreen()
    else await document.documentElement.requestFullscreen()
  } catch {
    // Some kiosk browsers refuse; the keyboard shortcut is a convenience.
  }
}
