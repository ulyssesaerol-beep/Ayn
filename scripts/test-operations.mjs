// Run with Node 24+ from the repository root. All network calls are mocked.
import assert from 'node:assert/strict'
import { registerHooks } from 'node:module'
import { test } from 'node:test'

registerHooks({
  resolve(specifier, context, next) {
    if (specifier.startsWith('@/')) return next(new URL('../' + specifier.slice(2) + '.ts', import.meta.url).href, context)
    if (specifier.startsWith('.') && !specifier.endsWith('.ts') && context.parentURL?.includes('/lib/ayn/'))
      return next(specifier + '.ts', context)
    return next(specifier, context)
  },
})
const { resolveFocus } = await import('../lib/ayn/focus.ts')
const { rankedTrains } = await import('../lib/ayn/model.ts')
const { compare } = await import('../lib/ayn/impact.ts')
const { timeline, report } = await import('../lib/ayn/incident.ts')

test('voice selects real targets and follows the answer when no train was named', () => {
  assert.equal(resolveFocus('Which train is affected?', 'Train B2 needs attention.', 8).target, 'B2')
  assert.equal(resolveFocus('How is A3?', 'B1 is healthier.', 8).target, 'A3')
  assert.equal(resolveFocus('Show C5', '', 0), undefined)
  assert.deepEqual(resolveFocus('Show the pump at Plant B', '', 3), { plant:'B', target:'pump', hour:3 })
  assert.equal(resolveFocus('Show Plant C intake', '', 1).target, 'screens')
  const a = resolveFocus('What if we delay cleaning train A three by six hours?', '', 58)
  assert.deepEqual(a, {plant:'A', target:'A3', delay:6, hour:58})
  assert.equal(resolveFocus('What if we wait 12 hours instead?', '', 59, a).target, 'A3')
  assert.equal(resolveFocus('What happens if we do nothing?', '', 59).delay, 72)
})

test('impact uses imperial capacity and only adds recovery beyond the limit', () => {
  const train = rankedTrains(0)[0]
  const safe = compare(train, 6)
  assert.equal(safe.preserved, 0)
  assert.equal(safe.now.lost, 9 * 4546.09 / 12)
  const critical = compare({...train, pressureDrop:15, hoursToLimit:0}, 12)
  assert.equal(critical.later.downtime, 8)
  assert.equal(critical.avoided, critical.preserved * 4)
  assert.equal(critical.later.risk, 'Critical')
  assert.ok(compare(rankedTrains(72)[0], 6).preserved > 0)
})

test('Telegram workflow records each step once and binds it to the original message', async t => {
  Object.assign(process.env, { TELEGRAM_BOT_TOKEN:'dummy', TELEGRAM_API_BASE:'https://example.invalid',
    NEXT_PUBLIC_SUPABASE_URL:'https://mock.invalid', SUPABASE_SERVICE_ROLE_KEY:'mock' })
  const row = {id:'case', train_id:'A3', plant_id:'A', kind:'dispatch', hour:58, message:'A3',
    sent_at:new Date().toISOString(), acknowledged_at:null, progress:[]}
  const edits = []
  t.mock.method(globalThis, 'fetch', async (input, init) => {
    const request = new Request(input, init)
    const url = new URL(request.url)
    if (url.hostname === 'mock.invalid') {
      if (request.method === 'PATCH') {
        if (row.acknowledged_at) assert.equal(url.searchParams.get('progress'), 'eq.' + JSON.stringify(row.progress))
        Object.assign(row, await request.json())
      } else {
        assert.equal(url.searchParams.get('telegram_chat_id'), 'eq.10')
        assert.equal(url.searchParams.get('telegram_message_id'), 'eq.20')
      }
      return Response.json(request.headers.get('accept')?.includes('object') ? row : [row])
    }
    if (url.pathname.endsWith('editMessageText')) edits.push(await request.json())
    return Response.json({ok:true, result:true})
  })
  const { POST } = await import('../app/api/telegram/route.ts')
  const { webhookSecret } = await import('../lib/ayn/telegram.ts')
  async function tap(data) {
    await POST(new Request('https://local.invalid', {method:'POST',
      headers:{'x-telegram-bot-api-secret-token':await webhookSecret()},
      body: JSON.stringify({callback_query:{ id:'q', data, from:{first_name:'Crew'},
        message:{chat:{id:10}, message_id:20, text:'A3'} }})}))
  }
  await tap('ack:case')
  assert.equal(timeline(row).length, 2)
  const inspect = edits.at(-1).reply_markup.inline_keyboard[0][0].callback_data
  await tap(inspect)
  await tap(inspect)
  assert.equal(timeline(row).length, 3)
  for (let i=0;i<2;i++) await tap(edits.at(-1).reply_markup.inline_keyboard[0][0].callback_data)
  assert.deepEqual(edits.at(-1).reply_markup.inline_keyboard, [])
  assert.match(report(row), /Recovery verified · Crew/)
})
