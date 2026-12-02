'use client'

import { BellOff } from 'lucide-react'
import { useEffect, useState } from 'react'
import { PLANTS } from '@/lib/ayn/model'
import type { CrewEvent } from '@/lib/ayn/use-crew-notify'
import { cn } from '@/lib/utils'

/** How long each kind stays on screen before it leaves by itself. */
const DURATION: Record<CrewEvent['type'], number> = { sent: 5200, ack: 6500, warning: 4800 }

const clock = (ms: number) =>
  new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Dubai' }).format(new Date(ms))

const plantLabel = (id: string) => {
  const p = PLANTS.find((x) => x.id === id)
  return p ? `${p.name}, ${p.location}` : `Plant ${id}`
}

const SOURCE: Record<string, string> = {
  console: 'Console button',
  dashboard: 'Dashboard',
  auto: 'Automatic',
}

function since(a: number, b: number) {
  const s = Math.max(1, Math.round((a - b) / 1000))
  if (s < 90) return `${s} s after the page`
  return `${Math.round(s / 60)} min after the page`
}

interface Props {
  events: CrewEvent[]
  onDismiss: (key: string) => void
  /** 'console' sizes everything up for a screen read from across a booth. */
  size?: 'default' | 'console'
}

/**
 * The moments worth stopping for: the crew was paged, and someone acknowledged.
 * Each takes the screen for a few seconds, then gets out of the way. The quiet
 * heads-up only gets a toast in the corner.
 */
export function CrewMoments({ events, onDismiss, size = 'default' }: Props) {
  // The newest page or acknowledgement wins; an ack replaces its own "paged".
  const moment = [...events].reverse().find((e) => e.type !== 'warning') ?? null
  const toast = events.find((e) => e.type === 'warning') ?? null

  useEffect(() => {
    // Anything older than the moment on screen is stale: drop it.
    if (!moment) return
    for (const e of events) if (e.type !== 'warning' && e.key !== moment.key) onDismiss(e.key)
  }, [moment, events, onDismiss])

  return (
    <>
      {moment && <Moment key={moment.key} event={moment} size={size} onDone={() => onDismiss(moment.key)} />}
      {toast && <Toast key={toast.key} event={toast} size={size} onDone={() => onDismiss(toast.key)} />}
    </>
  )
}

function useTimer(ms: number, onDone: () => void) {
  const [leaving, setLeaving] = useState(false)
  useEffect(() => {
    const out = setTimeout(() => setLeaving(true), ms - 320)
    const done = setTimeout(onDone, ms)
    return () => {
      clearTimeout(out)
      clearTimeout(done)
    }
    // onDone changes identity every render; the timer must not restart.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ms])
  return [leaving, () => setLeaving(true)] as const
}

function Moment({ event, size, onDone }: { event: CrewEvent; size: 'default' | 'console'; onDone: () => void }) {
  const ms = DURATION[event.type]
  const [leaving, leave] = useTimer(ms, onDone)
  const ack = event.type === 'ack'
  const big = size === 'console'

  const close = () => {
    leave()
    setTimeout(onDone, 300)
  }

  const chips = ack
    ? [`${event.trainId} · Plant ${event.plantId}`, `${clock(event.at)} GST`, since(event.at, event.sentAt)]
    : [SOURCE[event.source ?? 'dashboard'] ?? 'Dashboard', `${clock(event.at)} GST`, 'Telegram']

  return (
    <div
      role="status"
      aria-live="assertive"
      onClick={close}
      className={cn(
        'fixed inset-0 z-50 grid cursor-pointer place-items-center bg-stage/60 p-6 backdrop-blur-[3px]',
        leaving ? 'ayn-moment-out' : 'ayn-moment-in',
      )}
      style={{ '--ayn-accent': ack ? 'var(--healthy)' : 'var(--watch)' } as React.CSSProperties}
    >
      <div
        className={cn(
          'ayn-moment-card relative w-full overflow-hidden rounded-[28px] border-2 bg-card text-center shadow-2xl shadow-black/50',
          big ? 'max-w-[760px] px-14 pt-12 pb-10' : 'max-w-[520px] px-10 pt-9 pb-8',
        )}
        style={{ borderColor: 'color-mix(in oklab, var(--ayn-accent) 55%, transparent)' }}
      >
        <div className={cn('relative mx-auto', big ? 'size-[168px]' : 'size-32')}>
          {ack ? <AckMark /> : <SentMark />}
        </div>

        <p
          className={cn(
            'ayn-moment-line font-semibold tracking-tight text-balance',
            big ? 'mt-6 text-6xl' : 'mt-5 text-4xl',
          )}
          style={{ '--ayn-delay': '180ms' } as React.CSSProperties}
        >
          {ack ? 'Acknowledged' : 'Crew paged'}
        </p>
        <p
          className={cn('ayn-moment-line font-medium text-pretty', big ? 'mt-3 text-[28px]' : 'mt-2 text-xl')}
          style={{ '--ayn-delay': '260ms' } as React.CSSProperties}
        >
          {ack ? `${event.by} is on it` : `Clean ${event.trainId} at ${plantLabel(event.plantId)}`}
        </p>

        <ul
          className={cn('ayn-moment-line flex flex-wrap justify-center gap-2', big ? 'mt-6' : 'mt-5')}
          style={{ '--ayn-delay': '340ms' } as React.CSSProperties}
        >
          {chips.map((c) => (
            <li
              key={c}
              className={cn(
                'rounded-full bg-muted font-medium text-muted-foreground',
                big ? 'px-4 py-2 text-xl' : 'px-3 py-1 text-sm',
              )}
            >
              {c}
            </li>
          ))}
        </ul>

        <p
          className={cn(
            'ayn-moment-line flex items-center justify-center gap-2.5 text-muted-foreground',
            big ? 'mt-6 text-xl' : 'mt-5 text-sm',
          )}
          style={{ '--ayn-delay': '420ms' } as React.CSSProperties}
        >
          {ack ? (
            <span aria-hidden className="size-2.5 rounded-full bg-healthy" />
          ) : (
            <span aria-hidden className="ayn-typing flex gap-1">
              <span className="size-1.5 rounded-full bg-watch" />
              <span className="size-1.5 rounded-full bg-watch" />
              <span className="size-1.5 rounded-full bg-watch" />
            </span>
          )}
          {ack ? 'Logged on every Ayn screen' : 'Waiting for someone to acknowledge'}
        </p>

        <span
          aria-hidden
          className="ayn-moment-timer absolute inset-x-0 bottom-0 h-1 origin-left"
          style={{ animationDuration: `${ms}ms`, background: 'var(--ayn-accent)' }}
        />
      </div>
    </div>
  )
}

/** A paper plane that flies in and settles, with rings going out from it. */
function SentMark() {
  return (
    <>
      <span aria-hidden className="ayn-ripple absolute inset-0 rounded-full" />
      <span aria-hidden className="ayn-ripple absolute inset-0 rounded-full" style={{ animationDelay: '700ms' }} />
      <span
        aria-hidden
        className="ayn-core absolute inset-[21%] grid place-items-center rounded-full"
        style={{ background: 'var(--ayn-accent)' }}
      >
        <svg viewBox="0 0 24 24" className="ayn-plane size-1/2 overflow-visible text-primary-foreground" fill="none">
          <path
            d="M22 2 11 13M22 2l-7 20-4-9-9-4 20-7Z"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      </span>
    </>
  )
}

/** A disc that lands, a tick that draws itself, and a burst around it. */
function AckMark() {
  return (
    <>
      <span aria-hidden className="ayn-halo absolute inset-0 rounded-full" />
      {Array.from({ length: 10 }, (_, i) => (
        <span
          key={i}
          aria-hidden
          className="ayn-spark absolute top-1/2 left-1/2 size-2 rounded-full"
          style={
            { '--a': `${i * 36}deg`, background: i % 2 ? 'var(--bloom)' : 'var(--healthy)' } as React.CSSProperties
          }
        />
      ))}
      <span
        aria-hidden
        className="ayn-core absolute inset-[21%] grid place-items-center rounded-full"
        style={{ background: 'var(--ayn-accent)' }}
      >
        <svg viewBox="0 0 24 24" className="size-[58%] text-primary-foreground" fill="none">
          <path
            d="m5 12.5 4.5 4.5L19 7.5"
            stroke="currentColor"
            strokeWidth="2.6"
            strokeLinecap="round"
            strokeLinejoin="round"
            pathLength={100}
            className="ayn-tick"
          />
        </svg>
      </span>
    </>
  )
}

function Toast({ event, size, onDone }: { event: CrewEvent; size: 'default' | 'console'; onDone: () => void }) {
  const [leaving] = useTimer(DURATION.warning, onDone)
  const big = size === 'console'
  return (
    <div className="pointer-events-none fixed inset-x-0 bottom-6 z-40 flex justify-center px-4">
      <div
        role="status"
        className={cn(
          'flex items-center gap-4 rounded-2xl border bg-card shadow-xl shadow-black/30',
          big ? 'px-6 py-4' : 'px-4 py-3',
          leaving ? 'ayn-toast-out' : 'ayn-toast-in',
        )}
      >
        <span aria-hidden className="relative flex size-3">
          <span className="ayn-pulse absolute inline-flex size-full rounded-full bg-watch" />
          <span className="relative inline-flex size-3 rounded-full bg-watch" />
        </span>
        <span>
          <span className={cn('block font-semibold', big ? 'text-xl' : 'text-sm')}>Heads-up sent to the crew</span>
          <span className={cn('flex items-center gap-1.5 text-muted-foreground', big ? 'text-base' : 'text-xs')}>
            <BellOff className="size-3.5" aria-hidden />
            Silent message, bloom heading for Plant {event.plantId}
          </span>
        </span>
      </div>
    </div>
  )
}
