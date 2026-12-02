// Server-side Groq client for the Next.js API routes.
//
// Runs only inside app/api/* route handlers — GROQ_API_KEY stays on the
// server and never reaches the browser. Endpoints (OpenAI-compatible):
//
//   POST https://api.groq.com/openai/v1/chat/completions    -> Ask Ayn answers
//   POST https://api.groq.com/openai/v1/audio/transcriptions -> Mic transcription
//
// Models default to Groq's current production picks (checked Nov 2026):
//   chat: openai/gpt-oss-120b  (~500 tokens/sec — the Llama models were
//        retired from free/developer plans in Aug 2026)
//   stt:  whisper-large-v3-turbo (216x realtime; switch to whisper-large-v3
//        for maximum accuracy). Override both with env vars below.

const GROQ_BASE = 'https://api.groq.com/openai/v1'

/** Filled in .env.local (dev) or the Vercel project settings (deployed). */
export function groqKey(): string | null {
  const key = process.env.GROQ_API_KEY?.trim()
  return key ? key : null
}

export function chatModel(): string {
  return process.env.GROQ_CHAT_MODEL?.trim() || 'openai/gpt-oss-120b'
}

export function sttModel(): string {
  return process.env.GROQ_STT_MODEL?.trim() || 'whisper-large-v3'
}

export class GroqError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'GroqError'
  }
}

const KEY_MISSING =
  'GROQ_API_KEY is not set. Add it to the project environment variables (Vercel: Settings → Environment Variables) and redeploy — or to .env.local when running locally.'

export interface ChatTurn {
  role: 'system' | 'user' | 'assistant'
  content: string
}

/** One chat completion. Fast models return in a couple of seconds. */
export async function groqChat(
  messages: ChatTurn[],
  maxTokens = 500,
  model = chatModel(),
  options: { structured?: boolean; dropNotes?: boolean } = {},
): Promise<string> {
  const key = groqKey()
  if (!key) throw new GroqError(KEY_MISSING)
  // gpt-oss models reason before answering, and reasoning shares the answer's
  // token budget: at the default effort it can crowd out or eat into the reply,
  // which is why answers came back as thinking-out-loud text. Keep reasoning
  // brief and never ship it (include_reasoning is a gpt-oss switch; other
  // model families get neither parameter).
  const gptOss = model.includes('gpt-oss')
  const reasoning = gptOss ? { reasoning_effort: 'low', include_reasoning: false } : {}
  // Asking for {"answer": "..."} keeps the model's working out of the reply:
  // with plain text, gpt-oss sometimes writes its reasoning into the answer
  // ("We need to answer about cleaning now. Already answered."). Groq's
  // structured output is not always reliable on gpt-oss, so a rejected
  // request falls back to plain text, which cleanAnswer then tidies.
  let structured = Boolean(options.structured)
  const send = () =>
    fetch(`${GROQ_BASE}/chat/completions`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model,
        messages,
        max_tokens: maxTokens,
        temperature: 0.2,
        ...reasoning,
        ...(structured ? { response_format: ANSWER_FORMAT } : {}),
      }),
      signal: AbortSignal.timeout(25_000),
    })
  let res: Response
  try {
    res = await send()
    if (structured && res.status === 400) {
      structured = false
      res = await send()
    }
    // The free Groq plan is rate-limited per minute, and a demo asks questions
    // back to back. One short retry keeps a raw 429 off the screen.
    const wait = retryAfterMs(res)
    if ((res.status === 429 || res.status === 503) && wait !== null && wait <= 3_000) {
      await new Promise((resolve) => setTimeout(resolve, wait))
      res = await send()
    }
  } catch {
    throw new GroqError('Could not reach Groq. Check the network and try again.')
  }
  if (!res.ok) throw new GroqError(await errorText(res))
  const data = (await res.json().catch(() => null)) as {
    choices?: Array<{ message?: { content?: string } }>
  } | null
  const content = data?.choices?.[0]?.message?.content ?? ''
  const answer = cleanAnswer(structured ? (answerFromJson(content) ?? content) : content, options.dropNotes ?? true)
  if (!answer) throw new GroqError('Groq returned an empty answer.')
  return answer
}

const ANSWER_FORMAT = {
  type: 'json_schema',
  json_schema: {
    name: 'spoken_answer',
    strict: true,
    schema: {
      type: 'object',
      properties: { answer: { type: 'string', description: 'The final answer only, as it will be read aloud.' } },
      required: ['answer'],
      additionalProperties: false,
    },
  },
}

function answerFromJson(content: string): string | null {
  try {
    const parsed = JSON.parse(content) as { answer?: unknown }
    return typeof parsed.answer === 'string' ? parsed.answer : null
  } catch {
    // Sometimes the JSON is wrapped in other text: take the first object.
    const match = content.match(/\{[\s\S]*"answer"[\s\S]*\}/)
    if (!match) return null
    try {
      const parsed = JSON.parse(match[0]) as { answer?: unknown }
      return typeof parsed.answer === 'string' ? parsed.answer : null
    } catch {
      return null
    }
  }
}

// Sentences that are the model talking to itself, not to the operator.
const META = [
  /^(?:we|i)\s+(?:need|should|must|have|will|can|could|want|might)\b/i,
  /^(?:let me|let's|lets|ok(?:ay)?\b|alright\b|so,? the user|now,? (?:we|i)\b|first,? (?:we|i)\b)/i,
  /^(?:the )?(?:user|question|operator)\s+(?:asks|asked|wants|is asking|says)\b/i,
  /^already answered\b/i,
  /^(?:answer|final answer|response)\s*[:.]/i,
  /\b(?:the json|the data says|in the json|according to the json|the system prompt|these instructions)\b/i,
]

/**
 * Tidy a reply into what should be shown and read aloud: drop reasoning
 * markers and the model's notes to itself, normalise spacing and dashes, and
 * remove a second copy of the same answer.
 */
export function cleanAnswer(text: string, dropNotes = true): string {
  let out = text
  // Harmony channel markers: keep only the final channel if they appear.
  const final = out.lastIndexOf('<|message|>')
  if (out.includes('<|channel|>') && final >= 0) out = out.slice(final + '<|message|>'.length)
  out = out
    .replace(/<think>[\s\S]*?<\/think>/gi, '')
    .replace(/<\|[^|>]*\|>/g, ' ')
    .replace(/^\s*(?:analysis|reasoning|thinking|assistantfinal|final)\s*[:|]?\s*/i, '')
    // Narrow and non-breaking spaces render as no space in some fonts.
    .replace(/[     ]/g, ' ')
    .replace(/[​‌‍⁠﻿]/g, '')
    // Dashes read badly aloud; a comma does the same job.
    .replace(/\s*[—–]\s*/g, ', ')
    .replace(/\s+-\s+/g, ', ')
    .replace(/[*#_`]/g, '')
    // A sentence glued to the next one: "limit.We" -> "limit. We".
    .replace(/([a-z0-9%)])([.!?])([A-Z])/g, '$1$2 $3')
    .replace(/\s+/g, ' ')
    .trim()
  if (!dropNotes) return out

  // Split at sentence ends only (not inside 14.1).
  const sentences = out.split(/(?<=[.!?])\s+/).map((x) => x.trim()).filter(Boolean)
  const kept: string[] = []
  for (const sentence of sentences) {
    if (META.some((re) => re.test(sentence))) continue
    if (kept.some((k) => similar(k, sentence))) continue
    kept.push(sentence)
  }
  // Never return nothing because every sentence looked like a note.
  return (kept.length ? kept.join(' ') : out).trim()
}

/** Two sentences that say the same thing (a repeated answer). */
function similar(a: string, b: string) {
  const words = (x: string) => new Set(x.toLowerCase().match(/[a-z0-9]+/g) ?? [])
  const wa = words(a)
  const wb = words(b)
  if (wa.size < 4 || wb.size < 4) return false
  let shared = 0
  for (const w of wa) if (wb.has(w)) shared++
  return shared / Math.min(wa.size, wb.size) >= 0.6
}

/** Whisper transcription for one recording. webm/opus from the browser works. */
export async function groqTranscribe(
  audio: Blob,
  filename: string,
  opts: { language?: string; prompt?: string } = {},
): Promise<string> {
  const key = groqKey()
  if (!key) throw new GroqError(KEY_MISSING)
  const form = new FormData()
  form.append('file', audio, filename)
  form.append('model', sttModel())
  form.append('response_format', 'json')
  form.append('temperature', '0')
  if (opts.language && opts.language !== 'auto') form.append('language', opts.language)
  if (opts.prompt) form.append('prompt', opts.prompt)
  let res: Response
  try {
    res = await fetch(`${GROQ_BASE}/audio/transcriptions`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${key}` },
      body: form,
      signal: AbortSignal.timeout(55_000),
    })
  } catch {
    throw new GroqError('Could not reach Groq with the recording. Check the network and try again.')
  }
  if (!res.ok) throw new GroqError(await errorText(res))
  const data = (await res.json().catch(() => null)) as { text?: string } | null
  return (data?.text ?? '').trim()
}

/** Seconds Groq asks us to wait, in milliseconds, when it sends the header. */
function retryAfterMs(res: Response): number | null {
  if (res.ok) return null
  const header = res.headers.get('retry-after')
  if (!header) return null
  const seconds = Number(header)
  return Number.isFinite(seconds) ? Math.max(0, Math.round(seconds * 1000)) : null
}

async function errorText(res: Response): Promise<string> {
  const body = (await res.json().catch(() => null)) as { error?: { message?: string } } | null
  if (res.status === 429) {
    console.warn('Groq rate limit:', body?.error?.message ?? 'HTTP 429')
    return 'Ayn is answering faster than the free model plan allows. Wait a few seconds and ask again.'
  }
  return body?.error?.message ?? `Groq answered HTTP ${res.status}.`
}

// Whisper mishearings ("urfi health" for "overall health", "foetus" for
// "fleet") read as nonsense to the answering model, which then refuses the
// question. A fast second pass fixes only the words that are clearly wrong —
// something no word-list can do, since mishearings differ every time.
const CORRECTOR_MODEL = process.env.GROQ_CORRECT_MODEL?.trim() || 'openai/gpt-oss-20b'

const CORRECTION_SYSTEM = `You fix speech-recognition mishearings for a voice assistant on a seawater reverse-osmosis desalination dashboard. The transcript often mangles the dashboard's vocabulary. Dashboard words: Train A1, A2, A3, A4, A5, B1, B2, B3, B4, C1, C2, C3 (spoken as "A one", "A three", "bee two"); Plant A, Plant B, Plant C; bloom, chlorophyll, red tide, intake, pretreatment, flotation; cleaning limit, pressure drop, permeate, brine, flux, recovery, salt passage, silt density index, SDI, feed pressure, membrane, vessel, energy recovery, clean in place, MIGD, fleet health, overall health.
Correct only the words that are clearly mishearings so the question fits this dashboard. Change as little as possible: keep the sentence structure, language and every word that already makes sense. Never invent topics, numbers or new questions. If the transcript is already sensible, return it unchanged. If it is unintelligible, return the most likely intended dashboard question.
Reply with the corrected question only: no quotes, no explanation.`

export async function correctTranscript(raw: string): Promise<string> {
  const text = raw.trim()
  if (!text) return text
  try {
    const fixed = await groqChat(
      [
        { role: 'system', content: CORRECTION_SYSTEM },
        { role: 'user', content: text },
      ],
      150,
      CORRECTOR_MODEL,
      // A spoken question can start "I need…": keep every sentence.
      { dropNotes: false },
    )
    // The corrector occasionally wraps its answer in quotes.
    return fixed.replace(/^["'\u201c]+|["'\u201d]+$/g, '').trim() || text
  } catch {
    // Correction is best-effort: an unavailable corrector must never lose a
    // working transcription.
    return text
  }
}
