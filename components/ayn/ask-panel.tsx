'use client'

import { AlertCircle, Loader2, Mic, Square, Volume2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Switch } from '@/components/ui/switch'
import { MIC_LABEL, forSpeech, useAskAyn } from '@/hooks/use-ask-ayn'
import { cn } from '@/lib/utils'

export function AskPanel({ hour }: { hour: number }) {
  const {
    text,
    setText,
    exchanges,
    mic,
    health,
    checking,
    status,
    speakAnswers,
    setSpeakAnswers,
    voice,
    setVoice,
    voices,
    speaking,
    speak,
    prime,
    stopSpeaking,
    thinking,
    checkHealth,
    onSubmit,
    onKeyDown,
    toggleMic,
  } = useAskAyn(hour)

  const voiceItems = [
    { value: 'default', label: 'System voice' },
    ...voices.map((v) => ({ value: v.voiceURI, label: v.name })),
  ]

  return (
    <section aria-labelledby="ask-heading" className="rounded-xl border border-border bg-card p-5">
      <h2 id="ask-heading" className="text-lg font-semibold">
        Ask Ayn
      </h2>
      <p className="text-sm text-muted-foreground">Ask by voice or text about trains, intakes and the bloom</p>

      <form onSubmit={onSubmit} className="mt-4 flex items-center gap-2">
        <label htmlFor="ask-input" className="sr-only">
          Question for Ayn
        </label>
        <Input
          id="ask-input"
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={onKeyDown}
          placeholder="Ask a question"
          className="h-10 flex-1"
          aria-describedby="ask-status"
          aria-invalid={status.tone === 'error' || undefined}
        />
        <div className="relative">
          {mic === 'listening' && (
            <span
              aria-hidden
              className="ayn-pulse pointer-events-none absolute inset-0 rounded-full border-2 border-critical"
            />
          )}
          <Button
            type="button"
            variant={mic === 'idle' ? 'outline' : 'default'}
            size="icon-lg"
            className={cn(
              'relative rounded-full',
              mic === 'listening' && 'bg-critical text-background hover:bg-critical/90',
            )}
            onClick={toggleMic}
            aria-label={
              mic === 'idle'
                ? 'Start voice input'
                : mic === 'listening'
                  ? 'Listening, press to stop'
                  : 'Transcribing, press to cancel'
            }
            aria-pressed={mic !== 'idle'}
          >
            {mic === 'transcribing' ? (
              <Loader2 className="size-4 animate-spin" aria-hidden />
            ) : (
              <Mic className="size-4" aria-hidden />
            )}
          </Button>
        </div>
        <Button type="submit" size="lg" className="h-10" disabled={thinking}>
          Ask
        </Button>
      </form>

      <div className="mt-2 flex min-h-5 items-start justify-between gap-3 text-sm">
        <p
          id="ask-status"
          role={status.tone === 'error' ? 'alert' : 'status'}
          className={cn(
            'flex items-start gap-1.5 text-pretty',
            status.tone === 'error' ? 'text-critical' : 'text-muted-foreground',
          )}
        >
          {status.tone === 'error' && <AlertCircle className="mt-0.5 size-4 shrink-0" aria-hidden />}
          {status.text}
        </p>
        <span className="flex shrink-0 items-center gap-2">
          {health && (!health.ok || !health.ai) && (
            <Button type="button" variant="ghost" size="sm" onClick={() => void checkHealth()} disabled={checking}>
              {checking ? <Loader2 className="size-3 animate-spin" aria-hidden /> : null}
              Check again
            </Button>
          )}
          {mic !== 'idle' && <span className="font-medium">{MIC_LABEL[mic]}</span>}
        </span>
      </div>

      <div className="mt-4 flex flex-wrap items-center gap-3 border-y border-border py-3">
        <label className="flex items-center gap-2 text-sm">
          <Switch
            checked={speakAnswers}
            onCheckedChange={(on) => {
              setSpeakAnswers(on)
              if (on) prime()
            }}
          />
          Speak answers
        </label>
        <Button type="button" variant="ghost" size="sm" onClick={stopSpeaking} disabled={!speaking}>
          <Square className="size-3" aria-hidden />
          Stop speaking
        </Button>
        <Select
          items={voiceItems}
          value={voice}
          onValueChange={(v) => {
            setVoice(String(v))
            prime()
          }}
        >
          <SelectTrigger size="sm" className="ms-auto min-w-32" aria-label="Voice">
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

      <ol
        className="mt-4 flex max-h-[26rem] flex-col gap-4 overflow-y-auto"
        aria-label="Conversation, newest first"
        aria-live="polite"
      >
        {exchanges.map((e) => (
          <li key={e.id} className="flex flex-col gap-2">
            <Message who="You" className="bg-muted">
              {e.question}
            </Message>
            {e.error ? (
              <Message who="Ayn" className="border border-critical/40 text-critical">
                <span className="flex items-start gap-1.5">
                  <AlertCircle className="mt-0.5 size-4 shrink-0" aria-hidden />
                  {e.error}
                </span>
              </Message>
            ) : e.answer ? (
              <Message who="Ayn" className="border border-border">
                <span className="flex items-start gap-2">
                  <span className="flex-1 text-pretty">{e.answer}</span>
                  {/* Tap to hear it: on a phone this tap is what lets the page speak. */}
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon-sm"
                    className="shrink-0 text-muted-foreground"
                    aria-label={`Read this answer aloud`}
                    onClick={() => speak(forSpeech(e.answer as string), voice)}
                  >
                    <Volume2 className="size-3.5" aria-hidden />
                  </Button>
                </span>
              </Message>
            ) : (
              <Message who="Ayn" className="border border-border text-muted-foreground">
                <span className="inline-flex items-center gap-2">
                  <Loader2 className="size-3.5 animate-spin" aria-hidden />
                  {'Thinking\u2026'}
                </span>
              </Message>
            )}
          </li>
        ))}
      </ol>
    </section>
  )
}

function Message({ who, className, children }: { who: 'You' | 'Ayn'; className?: string; children: React.ReactNode }) {
  return (
    <div
      className={cn('rounded-lg px-3.5 py-2.5 text-sm', who === 'You' && 'ms-8', who === 'Ayn' && 'me-8', className)}
    >
      <p className="mb-0.5 text-xs font-medium text-muted-foreground">{who}</p>
      <div className="text-pretty">{children}</div>
    </div>
  )
}
