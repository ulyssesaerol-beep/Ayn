// Telegram webhook. Telegram calls this when someone taps Acknowledge under an
// alert (and for messages to the bot). It is public in proxy.ts, so it checks
// the secret-token header Telegram sends with every call instead.
//
// Acknowledgement and each follow-up stamp the notification and advance
// the inline button. Repeated taps cannot advance a later milestone.
// Sending /chatid to the bot replies with the chat's id, for TELEGRAM_CHAT_ID.
import { actions, milestones, timeline } from '@/lib/ayn/incident'
import { ackLine, type CrewNotification } from '@/lib/ayn/notify'
import { supabaseAdmin } from '@/lib/ayn/supabase-admin'
import { ACK_PREFIX, telegram, webhookSecret } from '@/lib/ayn/telegram'

export const dynamic = 'force-dynamic'

interface TgUser {
  first_name?: string
  last_name?: string
  username?: string
}

interface TgMessage {
  message_id: number
  chat: { id: number; title?: string }
  text?: string
  entities?: unknown[]
}

interface TgUpdate {
  callback_query?: { id: string; from: TgUser; data?: string; message?: TgMessage }
  message?: TgMessage & { from?: TgUser }
}

const displayName = (u: TgUser) =>
  [u.first_name, u.last_name].filter(Boolean).join(' ') || (u.username ? `@${u.username}` : 'the crew')

export async function POST(request: Request) {
  const secret = await webhookSecret()
  if (!secret || request.headers.get('x-telegram-bot-api-secret-token') !== secret) {
    return new Response('Forbidden', { status: 403 })
  }
  const update = (await request.json().catch(() => null)) as TgUpdate | null

  try {
    const query = update?.callback_query
    if (query?.data?.startsWith(ACK_PREFIX)) {
      await acknowledge(query.id, query.data.slice(ACK_PREFIX.length), query.from, query.message)
    } else if (update?.message?.text && /^\/chatid(@\w+)?\b/.test(update.message.text)) {
      await telegram('sendMessage', {
        chat_id: update.message.chat.id,
        text: `This chat's id is ${update.message.chat.id}. Set it as TELEGRAM_CHAT_ID.`,
      })
    }
  } catch (err) {
    // Answer 200 regardless: Telegram retries failed webhooks, which would
    // repeat the edit. The error is still in the function logs.
    console.error('[ayn] telegram webhook', err)
  }
  return Response.json({ ok: true })
}

async function acknowledge(queryId: string, token: string, from: TgUser, message?: TgMessage) {
  const [id, step = '0'] = token.split(':')
  const stage = Number(step)
  const name = displayName(from)
  const at = new Date()
  const db = supabaseAdmin()
  const answer = (text: string) => telegram('answerCallbackQuery', { callback_query_id: queryId, text })
  if (!message?.text || !Number.isInteger(stage) || !actions[stage]) return
  if (!db) {
    await answer('Acknowledged locally. Tracking is offline.')
    await telegram('editMessageText', {
      chat_id: message.chat.id, message_id: message.message_id,
      text: message.text + '\n\n' + ackLine(name, at), entities: message.entities ?? [],
    })
    return
  }
  const { data } = await db.from('notifications').select('*').eq('id', id)
    .eq('kind', 'dispatch').eq('telegram_chat_id', String(message.chat.id))
    .eq('telegram_message_id', message.message_id).maybeSingle()
  if (!data) return answer('Page unavailable. Please try again.')
  let row = data as CrewNotification
  const current = timeline(row).length - 1
  if (current === stage) {
    const update = stage === 0
      ? { acknowledged_at: at.toISOString(), acknowledged_by: name }
      : { progress: [...(row.progress ?? []), { at: at.toISOString(), by: name }] }
    const query = db.from('notifications').update(update).eq('id', id)
    // Compare and swap so repeated taps cannot skip a stage.
    const { data: saved } = await (stage === 0
      ? query.is('acknowledged_at', null)
      : query.eq('progress', JSON.stringify(row.progress ?? []))).select('*').maybeSingle()
    if (!saved) return answer('Update not recorded. Check the incident setup and try again.')
    row = saved as CrewNotification
  }
  const entries = timeline(row)
  const next = entries.length - 1
  const button = row.progress !== undefined && actions[next]
  await answer(current === stage ? milestones[next] : 'Already recorded')
  const lines = entries.slice(1).map((entry, i) => i === 0 ? ackLine(entry.by, new Date(entry.at)) :
    milestones[i + 1] + ' · ' + entry.by + ' · ' + new Date(entry.at).toLocaleTimeString('en-GB', { timeZone: 'Asia/Dubai' }) + ' GST')
  await telegram('editMessageText', {
    chat_id: message.chat.id, message_id: message.message_id,
    text: [row.message, ...lines].join('\n\n'),
    reply_markup: { inline_keyboard: button ? [[{ text: button, callback_data: ACK_PREFIX + id + ':' + next }]] : [] },
    link_preview_options: { is_disabled: true },
  })
}
