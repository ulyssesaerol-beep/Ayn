'use client'

import { focusLabel, publishFocus, resolveFocus, type Focus } from '@/lib/ayn/focus'
import { simulationAnswer } from '@/lib/ayn/impact'
import { useCallback, useEffect, useRef, useState, type FormEvent, type KeyboardEvent } from 'react'
import { useSpeech } from './use-speech'
import {
  AskError,
  askAyn,
  askBase,
  askHealth,
  normalizeTranscript,
  transcribeAudio,
  type AskHealth,
  type AskTurn,
} from '@/lib/ayn/ask'
import { HORIZON_HOURS, formatHours, rankedTrains, type TrainState } from '@/lib/ayn/model'

export type MicState = 'idle' | 'listening' | 'transcribing'

export interface Exchange {
  id: number
  question: string
  answer?: string
  error?: string
}

interface SpeechResultAlternative {
  transcript: string
}

interface SpeechResult {
  readonly isFinal: boolean
  readonly length: number
  [index: number]: SpeechResultAlternative
}

interface SpeechRecognitionLike {
  lang: string
  interimResults: boolean
  continuous: boolean
  maxAlternatives: number
  start: () => void
  stop: () => void
  onresult: ((event: { results: ArrayLike<SpeechResult> }) => void) | null
  onerror: ((event: { error: string }) => void) | null
  onend: (() => void) | null
}

type SpeechRecognitionCtor = new () => SpeechRecognitionLike

function speechRecognition(): SpeechRecognitionCtor | undefined {
  if (typeof window === 'undefined') return undefined
  const host = window as unknown as {
    SpeechRecognition?: SpeechRecognitionCtor
    webkitSpeechRecognition?: SpeechRecognitionCtor
  }
  return host.SpeechRecognition ?? host.webkitSpeechRecognition
}

// The starter answer is rebuilt at the viewed hour so it can never contradict
// the train list and KPI strip beside it.
function seedExchange(hour: number): Exchange {
  const [first, second] = rankedTrains(hour)
  const when = (t: TrainState) =>
    t.hoursToLimit <= 0
      ? 'now'
      : t.hoursToLimit <= HORIZON_HOURS
        ? `in ${formatHours(t.hoursToLimit)}`
        : 'in over 72 hours'
  const answer =
    first.hoursToLimit <= 0
      ? `Clean ${first.id} now: it is already past the 15% limit. ${second.id} is next, ${when(second)}.`
      : first.hoursToLimit <= HORIZON_HOURS
        ? `Clean ${first.id} first: it reaches the 15% limit ${when(first)}. ${second.id} is next, ${when(second)}.`
        : `No train reaches the 15% limit within 72 hours yet. ${first.id} is the earliest, in over 72 hours.`
  return { id: 0, question: 'Which train should we clean first?', answer }
}
export const MIC_LABEL: Record<MicState, string> = { idle: 'Mic', listening: 'Listening', transcribing: 'Transcribing' }

/** What the panel says about the backend, from its last health check. */
function healthStatus(h: AskHealth): { tone: 'hint' | 'error'; text: string } {
  if (!h.ok) {
    return {
      tone: 'error',
      text: askBase()
        ? `Assistant backend not reachable at ${askBase()}. Start it from backend/ (uvicorn main:app --port 8000); Ayn keeps checking.`
        : 'The assistant API on this deployment is not answering. Ayn keeps checking.',
    }
  }
  if (!h.ai) {
    return {
      tone: 'error',
      text: `Backend is running but no model answered${h.note ? `: ${h.note}` : ''}. Press Check again once it is fixed.`,
    }
  }
  return {
    tone: 'hint',
    text: h.stt
      ? `Ready on ${h.model ?? 'the assistant'}. Ask by text or press Mic.`
      : h.note
        ? `Answers ready on ${h.model ?? 'the assistant'}; the Mic needs speech set up (${h.note}).`
        : 'Ready. Mic uses the browser speech recognition until speech-to-text is configured.',
  }
}

/** Strip symbols the speech synthesiser would read out loud. */
export function forSpeech(text: string) {
  return text
    .replace(/[*#_`]/g, '')
    .replace(/%/g, ' percent')
    .replace(/mg\/m³/g, ' milligrams per cubic metre')
    .replace(/m³\/h/g, ' cubic metres per hour')
    .replace(/°C/g, ' degrees Celsius')
    .replace(/ΔP/g, ' pressure drop')
}

/**
 * Ask Ayn: questions by text or voice, answered from the forecast at `hour`,
 * optionally read aloud. Shared by the dashboard panel and the voice screen.
 */
export function useAskAyn(hour: number, options: { speakAnswers?: boolean; linkPlant?: boolean } = {}) {
  const [text, setText] = useState('')
  const lastFocus = useRef<Focus | undefined>(undefined)
  const currentHour = useRef(hour)
  useEffect(() => { currentHour.current = hour }, [hour])
  const [exchanges, setExchanges] = useState<Exchange[]>(() => [seedExchange(hour)])
  const [mic, setMic] = useState<MicState>('idle')
  const [health, setHealth] = useState<AskHealth | null>(null)
  const [checking, setChecking] = useState(true)
  const [status, setStatus] = useState<{ tone: 'hint' | 'error'; text: string }>({
    tone: 'hint',
    text: 'Try "When will the bloom reach Plant A?" or "How is B2 doing?"',
  })
  const [speakAnswers, setSpeakAnswers] = useState(options.speakAnswers ?? false)
  const [voice, setVoice] = useState('default')
  const { voices, speaking, speak, prime, stop: stopSpeaking } = useSpeech()
  const recorderRef = useRef<MediaRecorder | null>(null)
  const recognitionRef = useRef<SpeechRecognitionLike | null>(null)
  // Microphone loudness, 0 to 1, while recording (for a level meter).
  const [level, setLevel] = useState(0)
  const healthRef = useRef<AskHealth | null>(null)
  const checkRun = useRef(0)
  const nextId = useRef(1)
  const thinking = exchanges.some((e) => !e.answer && !e.error)

  /** Re-read the backend's state. The server is usually started after the page,
      so a single check on mount used to leave "not reachable" on screen. */
  const checkHealth = useCallback(async () => {
    const run = ++checkRun.current
    setChecking(true)
    const result = await askHealth()
    if (run !== checkRun.current) return
    const previous = healthRef.current
    healthRef.current = result
    setHealth(result)
    setChecking(false)
    // Only rewrite the status when the backend state changes, so a re-check
    // never replaces an answer or a question's error.
    if (previous && previous.ok === result.ok && previous.ai === result.ai) return
    setStatus(healthStatus(result))
  }, [])

  useEffect(() => {
    void checkHealth()
    // Poll while the backend is missing, and check again whenever the tab is
    // brought back to the front.
    const timer = window.setInterval(() => {
      const h = healthRef.current
      if (!h || !h.ok || !h.ai) void checkHealth()
    }, 10_000)
    const recheck = () => void checkHealth()
    window.addEventListener('focus', recheck)
    document.addEventListener('visibilitychange', recheck)
    return () => {
      window.clearInterval(timer)
      window.removeEventListener('focus', recheck)
      document.removeEventListener('visibilitychange', recheck)
      checkRun.current++
    }
  }, [checkHealth])

  useEffect(
    () => () => {
      recorderRef.current?.stop()
      recognitionRef.current?.stop()
      stopSpeaking()
    },
    [stopSpeaking],
  )

  // Keep the starter answer in step with the shared clock until the operator
  // asks something; after that the conversation is theirs.
  useEffect(() => {
    setExchanges((prev) => (prev.length === 1 && prev[0].id === 0 ? [seedExchange(hour)] : prev))
  }, [hour])

  async function submit(question: string) {
    const q = question.trim()
    if (!q) {
      setStatus({ tone: 'error', text: 'Type a question or use the mic first.' })
      return
    }
    const id = nextId.current++
    // Oldest first, so the backend sees the conversation in order.
    const history: AskTurn[] = exchanges
      .filter((e) => e.answer)
      .flatMap((e) => [
        { role: 'user' as const, content: e.question },
        { role: 'assistant' as const, content: e.answer as string },
      ])
      .reverse()
    setExchanges((prev) => [{ id, question: q }, ...prev])
    setText('')
    setStatus({ tone: 'hint', text: 'Ayn is checking the numbers on screen.' })
    try {
      const at = currentHour.current
      const prior = lastFocus.current
      const initial = resolveFocus(q, '', at, prior)
      const train = rankedTrains(at).find(t => t.id === initial?.target)
      const show = (focus: Focus) => {
        lastFocus.current = focus
        if (options.linkPlant) publishFocus(focus)
      }
      if (initial) show(initial)
      const answer = initial?.delay !== undefined && train
        ? simulationAnswer(train, initial.delay)
        : initial && /^(please )?(show|highlight|focus|zoom|take me)\b/i.test(q)
          ? 'Showing ' + (initial.target ? focusLabel(initial.target) + ' at ' : '') + 'Plant ' + initial.plant + '.'
          : await askAyn(q, at, history)
      const resolved = resolveFocus(q, answer, at, prior)
      if (resolved && (resolved.target !== initial?.target || resolved.plant !== initial?.plant)) show(resolved)
      setExchanges((prev) => prev.map((e) => (e.id === id ? { ...e, answer } : e)))
      setStatus({ tone: 'hint', text: 'Answer ready. Ask a follow up any time.' })
      if (speakAnswers) speak(forSpeech(answer), voice)
    } catch (err) {
      const message = err instanceof AskError ? err.message : 'Something went wrong. Try again.'
      setExchanges((prev) => prev.map((e) => (e.id === id ? { ...e, error: message } : e)))
      setStatus({ tone: 'error', text: message })
      // A failed call usually means the backend changed under us: re-read it so
      // the banner stops saying "Ready" (or starts saying it again).
      void checkHealth()
    }
  }

  function onSubmit(e: FormEvent) {
    e.preventDefault()
    // Unlock speech inside this tap: phones refuse to speak later otherwise.
    if (speakAnswers) prime()
    if (!thinking) submit(text)
  }

  function onKeyDown(e: KeyboardEvent<HTMLInputElement>) {
    if (e.key === 'Enter' && (e.nativeEvent.isComposing || e.keyCode === 229)) e.preventDefault()
  }

  /** Record locally, then let the backend's Whisper model transcribe it. */
  async function startRecording() {
    let stream: MediaStream
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true })
    } catch (err) {
      const name = err instanceof DOMException ? err.name : ''
      setMic('idle')
      setStatus({
        tone: 'error',
        text:
          name === 'NotAllowedError'
            ? 'Microphone blocked. Allow it in the address bar, then press Mic again.'
            : name === 'NotFoundError'
              ? 'No microphone found. Check the input device in your sound settings.'
              : 'Could not start the microphone.',
      })
      return
    }

    const context = new AudioContext()
    const analyser = context.createAnalyser()
    analyser.fftSize = 1024
    context.createMediaStreamSource(stream).connect(analyser)
    const buffer = new Uint8Array(analyser.fftSize)
    const chunks: Blob[] = []
    const recorder = new MediaRecorder(stream)
    recorderRef.current = recorder
    recorder.ondataavailable = (event) => {
      if (event.data.size) chunks.push(event.data)
    }

    const startedAt = Date.now()
    let spoke = false
    let quietMs = 0
    const timer = window.setInterval(() => {
      analyser.getByteTimeDomainData(buffer)
      let energy = 0
      for (const v of buffer) {
        const x = (v - 128) / 128
        energy += x * x
      }
      const rms = Math.sqrt(energy / buffer.length)
      setLevel(Math.min(1, rms * 6))
      if (rms > 0.03) {
        if (!spoke) setStatus({ tone: 'hint', text: 'Hearing you…' })
        spoke = true
        quietMs = 0
      } else if (spoke) {
        quietMs += 100
      }
      if ((spoke && quietMs >= 1300) || Date.now() - startedAt > 15_000 || (!spoke && Date.now() - startedAt > 8000)) {
        recorder.stop()
      }
    }, 100)

    recorder.onstop = () => {
      window.clearInterval(timer)
      setLevel(0)
      stream.getTracks().forEach((track) => track.stop())
      void context.close()
      recorderRef.current = null
      if (!spoke) {
        setMic('idle')
        setStatus({ tone: 'error', text: 'I did not hear anything. Check the microphone and try again.' })
        return
      }
      setMic('transcribing')
      setStatus({ tone: 'hint', text: 'Transcribing what you said.' })
      transcribeAudio(new Blob(chunks, { type: recorder.mimeType || 'audio/webm' }))
        .then((heard) => {
          if (!heard) {
            setMic('idle')
            setStatus({ tone: 'error', text: 'Nothing was recognised. Try again.' })
            return
          }
          setMic('idle')
          setStatus({ tone: 'hint', text: `Heard: ${heard}` })
          void submit(heard)
        })
        .catch((err: unknown) => {
          setMic('idle')
          setStatus({
            tone: 'error',
            text: err instanceof AskError ? err.message : 'Transcription failed.',
          })
        })
    }

    recorder.start()
    setMic('listening')
    setStatus({ tone: 'hint', text: 'Listening. Start speaking.' })
  }

  /** Fallback for a backend without faster-whisper: Chrome and Edge can listen. */
  function startBrowserSpeech(Recognition: SpeechRecognitionCtor) {
    const recognition = new Recognition()
    recognitionRef.current = recognition
    recognition.lang = 'en-US'
    recognition.interimResults = true
    recognition.continuous = false
    recognition.maxAlternatives = 1
    let finalText = ''
    let lastText = ''
    let failed = false
    let timedOut = false
    let guard = 0

    recognition.onresult = (event) => {
      let transcript = ''
      for (let i = 0; i < event.results.length; i++) {
        const result = event.results[i]
        transcript += result[0]?.transcript ?? ''
        if (result.isFinal) finalText = transcript
      }
      lastText = transcript
      setText(normalizeTranscript(transcript))
    }
    recognition.onerror = (event) => {
      failed = true
      const messages: Record<string, string> = {
        'not-allowed': 'Microphone blocked. Allow it in the address bar, then press Mic again.',
        'audio-capture': 'No microphone found. Check the input device in your sound settings.',
        network: 'Speech recognition could not reach its server. It needs internet, and some VPNs block it.',
        'no-speech': 'I did not hear anything. Try again.',
      }
      setMic('idle')
      setStatus({ tone: 'error', text: messages[event.error] ?? `Microphone error: ${event.error}` })
    }
    recognition.onend = () => {
      window.clearTimeout(guard)
      recognitionRef.current = null
      setMic('idle')
      const heard = normalizeTranscript(finalText || lastText)
      if (heard) {
        setText('')
        void submit(heard)
      } else if (!failed) {
        setStatus({
          tone: 'error',
          text: timedOut
            ? 'I did not hear anything. Press Mic and try again.'
            : 'Nothing was heard. Press Mic and try again.',
        })
      }
    }

    recognition.start()
    // Some browsers neither answer nor fail when they never get audio.
    guard = window.setTimeout(() => {
      timedOut = true
      recognition.stop()
    }, 8000)
    setMic('listening')
    setStatus({ tone: 'hint', text: 'Listening. Start speaking.' })
  }

  function toggleMic() {
    if (mic !== 'idle') {
      recorderRef.current?.stop()
      recognitionRef.current?.stop()
      return
    }
    stopSpeaking()
    const Recognition = speechRecognition()
    if (health?.stt) {
      void startRecording()
      return
    }
    if (Recognition) {
      startBrowserSpeech(Recognition)
      return
    }
    setStatus({
      tone: 'error',
      text: health?.ok
        ? health.note
          ? health.note
          : 'Voice input needs speech-to-text: set GROQ_API_KEY in .env.local (or install requirements-voice.txt when using the backend).'
        : `Voice input needs the assistant API${askBase() ? ` at ${askBase()}` : ''}.`,
    })
  }

  return {
    text,
    setText,
    exchanges,
    mic,
    level,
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
    submit,
    onSubmit,
    onKeyDown,
    toggleMic,
  }
}
