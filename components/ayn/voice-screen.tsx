'use client'

import { AlertCircle, Loader2, Mic, Square, Volume2, VolumeX } from 'lucide-react'
import { useCallback, useEffect } from 'react'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { useAskAyn } from '@/hooks/use-ask-ayn'
import { fleetSummary, formatClock, riskStatus } from '@/lib/ayn/model'
import { useLiveData } from '@/lib/ayn/use-live-data'
import { useStageScale } from '@/hooks/use-stage-scale'
import { cn } from '@/lib/utils'
import { IntakeLight } from './intake-light'
import { Logo } from './logo'

/** Laid out at this size and scaled to fit, like the console screen. */
const STAGE_W = 1920
const STAGE_H = 1080

const SUGGESTIONS = [
  'Which train should we clean first?',
  'When will the bloom reach Plant A?',
  'Show me the pump at Plant B',
  'What if we delay cleaning A3 by 6 hours?',
]

type Phase = 'idle' | 'listening' | 'transcribing' | 'thinking' | 'speaking'

const PHASE_LABEL: Record<Phase, string> = {
  idle: 'Tap the circle or press Space, then ask',
  listening: 'Listening',
  transcribing: 'Working out what you said',
  thinking: 'Checking the numbers',
  speaking: 'Answering',
}

/**
 * Voice mode: Ask Ayn on its own screen, for the second monitor at the booth.
 * It follows the forecast hour the console is showing (over Supabase), so
 * answers always match the main screen. It never moves the clock itself.
 */
export function VoiceScreen() {
  const live = useLiveData()
  const hour = live.hour ?? 0
  const summary = fleetSummary(hour)
  const level = riskStatus(summary.topRisk.risk)
  const clock = formatClock(hour)
  const scale = useStageScale()

  const ask = useAskAyn(hour, { speakAnswers: true, linkPlant: true })
  const { mic, thinking, speaking, toggleMic, stopSpeaking, prime, speakAnswers } = ask
  const phase: Phase =
    mic === 'listening'
      ? 'listening'
      : mic === 'transcribing'
        ? 'transcribing'
        : thinking
          ? 'thinking'
          : speaking
            ? 'speaking'
            : 'idle'

  const start = useCallback(() => {
    // Unlock speech inside this press, so the answer can be read out later.
    if (speakAnswers) prime()
    toggleMic()
  }, [speakAnswers, prime, toggleMic])

  const onKey = useCallback(
    (e: KeyboardEvent) => {
      if (e.target instanceof HTMLElement && e.target.closest('input, textarea, [role="combobox"], [role="listbox"]'))
        return
      if (e.code === 'Space') {
        e.preventDefault()
        if (speaking) stopSpeaking()
        else start()
      } else if (e.key === 'Escape') stopSpeaking()
    },
    [speaking, start, stopSpeaking],
  )
  useEffect(() => {
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onKey])

  const latest = ask.exchanges[0]
  const earlier = ask.exchanges.slice(1, 3)
  const heard = mic !== 'idle' && ask.text ? ask.text : null

  const voiceItems = [
    { value: 'default', label: 'System voice' },
    ...ask.voices.map((v) => ({ value: v.voiceURI, label: v.name })),
  ]

  return (
    <div className="fixed inset-0 overflow-hidden bg-stage text-foreground">
      <div
        className="absolute top-1/2 left-1/2 flex flex-col px-14 pt-8 pb-10"
        style={{ width: STAGE_W, height: STAGE_H, transform: `translate(-50%, -50%) scale(${scale})` }}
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
            <span className="text-xl text-muted-foreground">Ask Ayn, by voice</span>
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
              <p className="text-4xl leading-tight font-semibold tracking-tight">{clock.offset}</p>
              <p className="text-lg text-muted-foreground">{clock.stamp}</p>
            </div>
          </div>
        </header>

        {/* The orb */}
        <div className="mt-10 flex flex-col items-center">
          <Orb phase={phase} level={ask.level} onPress={speaking ? stopSpeaking : start} />
          <p key={phase} aria-live="polite" className="ayn-fade mt-7 flex items-center gap-3 text-2xl font-medium">
            {phase !== 'idle' && <PhaseDots phase={phase} />}
            {PHASE_LABEL[phase]}
          </p>
        </div>

        {/* The exchange */}
        <section
          aria-live="polite"
          className="mx-auto mt-10 flex w-full max-w-[1400px] flex-1 flex-col items-center text-center"
        >
          {heard ? (
            <p className="ayn-fade text-[34px] leading-snug text-muted-foreground text-balance">“{heard}”</p>
          ) : latest ? (
            <div key={latest.id} className="ayn-swap flex flex-col items-center">
              <p className="text-[30px] leading-snug text-muted-foreground text-balance">“{latest.question}”</p>
              {latest.error ? (
                <p className="mt-6 max-w-[1100px] text-[34px] leading-snug text-critical text-balance">
                  <AlertCircle className="me-3 mb-1 inline size-8" aria-hidden />
                  {latest.error}
                </p>
              ) : latest.answer ? (
                <p className="mt-6 line-clamp-5 text-[40px] leading-[1.2] font-semibold tracking-tight text-balance">
                  {latest.answer}
                </p>
              ) : (
                <p className="mt-6 flex items-center gap-4 text-[40px] text-muted-foreground">
                  <Loader2 className="size-9 animate-spin" aria-hidden />
                  Thinking…
                </p>
              )}
            </div>
          ) : null}

          {earlier.length > 0 && !heard && (
            <ol className="mt-auto flex w-full justify-center gap-4 pt-6" aria-label="Earlier questions">
              {earlier.map((e) => (
                <li
                  key={e.id}
                  className="max-w-[560px] truncate rounded-full border px-5 py-2 text-lg text-muted-foreground"
                >
                  {e.question}
                </li>
              ))}
            </ol>
          )}
        </section>

        {/* Suggestions and controls */}
        <footer className="mt-6 flex items-end justify-between gap-8">
          <div>
            <p className="text-lg text-muted-foreground">Try asking</p>
            <ul className="mt-3 flex flex-wrap gap-3">
              {SUGGESTIONS.map((q) => (
                <li key={q}>
                  <button
                    type="button"
                    disabled={thinking || mic !== 'idle'}
                    onClick={() => {
                      if (speakAnswers) prime()
                      void ask.submit(q)
                    }}
                    className="rounded-full border bg-card px-5 py-2.5 text-xl transition-colors hover:bg-muted disabled:opacity-50"
                  >
                    {q}
                  </button>
                </li>
              ))}
            </ul>
          </div>

          <div className="flex shrink-0 flex-col items-end gap-3">
            <p
              role={ask.status.tone === 'error' ? 'alert' : 'status'}
              className={cn(
                'max-w-[560px] text-end text-lg text-pretty',
                ask.status.tone === 'error' ? 'text-critical' : 'text-muted-foreground',
              )}
            >
              {ask.status.tone === 'error' && !latest?.error ? ask.status.text : null}
            </p>
            <form
              onSubmit={ask.onSubmit}
              className="flex items-center gap-2 rounded-full border bg-card py-1.5 pr-1.5 pl-5"
            >
              <label htmlFor="voice-text" className="sr-only">
                Or type a question
              </label>
              <input
                id="voice-text"
                value={mic === 'idle' ? ask.text : ''}
                onChange={(e) => ask.setText(e.target.value)}
                onKeyDown={ask.onKeyDown}
                placeholder="Or type a question"
                className="w-[340px] bg-transparent text-lg outline-none placeholder:text-muted-foreground"
              />
              <button
                type="submit"
                disabled={thinking}
                className="rounded-full bg-primary px-5 py-2 text-lg font-medium text-primary-foreground disabled:opacity-50"
              >
                Ask
              </button>
            </form>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  ask.setSpeakAnswers(!speakAnswers)
                  if (!speakAnswers) prime()
                  else stopSpeaking()
                }}
                aria-pressed={speakAnswers}
                className="inline-flex items-center gap-2 rounded-full border px-4 py-2 text-base text-muted-foreground hover:text-foreground"
              >
                {speakAnswers ? <Volume2 className="size-4" aria-hidden /> : <VolumeX className="size-4" aria-hidden />}
                {speakAnswers ? 'Reading answers aloud' : 'Answers on screen only'}
              </button>
              {speaking && (
                <button
                  type="button"
                  onClick={stopSpeaking}
                  className="inline-flex items-center gap-2 rounded-full border px-4 py-2 text-base text-muted-foreground hover:text-foreground"
                >
                  <Square className="size-3.5" aria-hidden />
                  Stop
                </button>
              )}
              <Select
                items={voiceItems}
                value={ask.voice}
                onValueChange={(v) => {
                  ask.setVoice(String(v))
                  prime()
                }}
              >
                <SelectTrigger className="h-10 min-w-44 rounded-full text-base" aria-label="Voice">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {voiceItems.map((v) => (
                    <SelectItem key={v.value} value={v.value}>
                      {v.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>
        </footer>
      </div>
    </div>
  )
}

/** The big button. Its rings react to the voice while listening. */
function Orb({ phase, level, onPress }: { phase: Phase; level: number; onPress: () => void }) {
  const accent =
    phase === 'listening'
      ? 'var(--critical)'
      : phase === 'idle'
        ? 'var(--primary)'
        : phase === 'speaking'
          ? 'var(--bloom)'
          : 'var(--watch)'
  const label =
    phase === 'idle'
      ? 'Ask Ayn a question'
      : phase === 'listening'
        ? 'Listening, press to stop'
        : phase === 'speaking'
          ? 'Answering, press to stop'
          : 'Working, press to cancel'
  return (
    <button
      type="button"
      onClick={onPress}
      aria-label={label}
      className="group relative grid size-[260px] place-items-center rounded-full outline-none"
      style={{ '--ayn-accent': accent } as React.CSSProperties}
    >
      {/* Outer glow, grows with the voice */}
      <span
        aria-hidden
        className="absolute inset-0 rounded-full transition-transform duration-100 ease-out"
        style={{
          background: `radial-gradient(circle, color-mix(in oklab, ${accent} 30%, transparent) 0%, transparent 68%)`,
          transform: `scale(${1 + (phase === 'listening' ? level * 0.5 : 0)})`,
        }}
      />
      {phase === 'idle' && <span aria-hidden className="ayn-orb-breathe absolute inset-[14%] rounded-full" />}
      {phase === 'listening' && (
        <>
          <span aria-hidden className="ayn-ripple absolute inset-[14%] rounded-full" />
          <span
            aria-hidden
            className="ayn-ripple absolute inset-[14%] rounded-full"
            style={{ animationDelay: '700ms' }}
          />
        </>
      )}
      {(phase === 'transcribing' || phase === 'thinking') && (
        <span aria-hidden className="ayn-orb-spin absolute inset-[9%] rounded-full" />
      )}
      <span
        className="relative grid size-[150px] place-items-center rounded-full transition-[transform,background-color] duration-300 group-active:scale-95"
        style={{
          background: accent,
          transform: phase === 'listening' ? `scale(${1 + level * 0.12})` : undefined,
          boxShadow: `0 0 0 10px color-mix(in oklab, ${accent} 16%, transparent), 0 0 70px color-mix(in oklab, ${accent} 45%, transparent)`,
        }}
      >
        {phase === 'speaking' ? (
          <Bars />
        ) : phase === 'transcribing' || phase === 'thinking' ? (
          <Loader2 className="size-14 animate-spin text-primary-foreground" aria-hidden />
        ) : (
          <Mic className="size-14 text-primary-foreground" aria-hidden />
        )}
      </span>
    </button>
  )
}

function Bars() {
  return (
    <span aria-hidden className="ayn-bars flex h-14 items-center gap-1.5">
      {[0, 1, 2, 3, 4].map((i) => (
        <span key={i} className="w-2 rounded-full bg-primary-foreground" style={{ animationDelay: `${i * 120}ms` }} />
      ))}
    </span>
  )
}

function PhaseDots({ phase }: { phase: Phase }) {
  const color = phase === 'listening' ? 'bg-critical' : phase === 'speaking' ? 'bg-bloom' : 'bg-watch'
  return (
    <span aria-hidden className="ayn-typing flex gap-1">
      <span className={cn('size-2 rounded-full', color)} />
      <span className={cn('size-2 rounded-full', color)} />
      <span className={cn('size-2 rounded-full', color)} />
    </span>
  )
}
