// Host protocol tests for index.js (2.5.0). The real plugin is imported from a
// temporary copy whose only change is a fake Viewer.exe child process.
import test from 'node:test'
import assert from 'node:assert/strict'

import { loadPlugin, createHost, request, lastChild } from './host_harness.mjs'

const loaded = await loadPlugin()
const { plugin, fake } = loaded
test.after(() => loaded.cleanup())

let seq = 0
const fresh = (options = {}) => {
  fake.reset(options)
  return createHost(plugin)
}
const open = (host, id = 's' + ++seq, revision = 1) => request(host.handler, { action: 'open', id, revision })
const show = (host, id, revision, frame = {}, extra = {}) => request(host.handler, { action: 'show', id, revision, frame: { markup: '<p>hello</p>', w: 800, h: 600, ...frame }, ...extra })
const status = (host, id, revision = 1) => request(host.handler, { action: 'status', id, revision })

test('normalizePresentation defaults, validation and clamping', () => {
  const n = plugin.normalizePresentation
  assert.deepEqual(n(undefined), { fontScale: 1, ratio: 'auto', pen: false, spotlight: false, coverText: '画面已暂停', coverColor: '#161920' })
  const valid = n({ fontScale: 1.5, ratio: '9:16', pen: true, spotlight: true, coverText: '  自定义遮屏  ', coverColor: '#AbCdEf' })
  assert.equal(valid.fontScale, 1.5)
  assert.equal(valid.ratio, '9:16')
  assert.equal(valid.pen, true)
  assert.equal(valid.spotlight, true)
  assert.equal(valid.coverText, '自定义遮屏')
  assert.match(valid.coverColor, /^#[0-9a-f]{6}$/i)
  for (const value of [1, 1.25, 1.5, 2]) assert.equal(n({ fontScale: value }).fontScale, value)
  for (const value of ['auto', '16:9', '9:16', '4:3']) assert.equal(n({ ratio: value }).ratio, value)
  assert.deepEqual(n({ fontScale: 3, ratio: '1:1', pen: 1, spotlight: 'yes', coverText: 5, coverColor: 'red' }),
    { fontScale: 1, ratio: 'auto', pen: false, spotlight: false, coverText: '画面已暂停', coverColor: '#161920' })
  assert.equal(n({ coverText: 'x'.repeat(500) }).coverText.length, 200)
})

test('open, status, close lifecycle returns JSON state', async () => {
  const host = fresh()
  try {
    const id = 'life-1'
    assert.equal((await status(host, id)).status, 410)

    const opened = await open(host, id, 1)
    assert.equal(opened.status, 200)
    assert.deepEqual(opened.json, { paused: false, hotkey: true })
    assert.match(opened.text, /^\{.*"paused":false.*"hotkey":true.*\}$/)
    const child = lastChild(fake)
    assert.ok(child, 'a Viewer child was spawned')

    const st = await status(host, id)
    assert.equal(st.status, 200)
    assert.deepEqual(st.json, { paused: false, hotkey: true })
    assert.equal(child.received.length, 0, 'status never forwards to the viewer')

    assert.equal((await request(host.handler, { action: 'open', id: 'other', revision: 1 })).status, 409)
    assert.equal((await status(host, 'other')).status, 410)

    const closed = await request(host.handler, { action: 'close', id, revision: 2 })
    assert.equal(closed.status, 200)
    assert.deepEqual(closed.json, { paused: false, hotkey: true })
    assert.equal(child.killed, true)
    assert.equal((await status(host, id)).status, 410)

    const reopened = await open(host, id, 3)
    assert.equal(reopened.status, 200, 'a new viewer may open after close')
  } finally { host.dispose() }
})

test('show forwards the normalized presentation, pointer and returns state JSON', async () => {
  const host = fresh()
  try {
    const id = 'show-1'
    await open(host, id, 1)
    const child = lastChild(fake)
    const presentation = { fontScale: 1.5, ratio: '9:16', pen: true, spotlight: true, coverText: '自定义', coverColor: '#112233' }
    const res = await show(host, id, 2, { markup: '<p>PUBLIC</p>', w: 800, h: 600, presentation, pointer: [12, 34], scrollOnly: [] })
    assert.equal(res.status, 200)
    assert.deepEqual(res.json, { paused: false, hotkey: true })
    assert.equal(child.received.length, 1)
    const rec = child.received[0]
    assert.equal(rec.markup, '<p>PUBLIC</p>')
    assert.deepEqual(rec.presentation, presentation)
    assert.deepEqual(rec.pointer, [12, 34])
    assert.deepEqual(rec.scrollOnly, [])

    // an old frame without presentation is accepted and gets the normalized defaults
    const old = await show(host, id, 3, { markup: '<p>OLD</p>', w: 400, h: 300 })
    assert.equal(old.status, 200)
    assert.equal(child.received.length, 2)
    assert.deepEqual(child.received[1].presentation, { fontScale: 1, ratio: 'auto', pen: false, spotlight: false, coverText: '画面已暂停', coverColor: '#161920' })

    // an invalid presentation is sanitized before it reaches the viewer
    await show(host, id, 4, { presentation: { fontScale: 99, ratio: 'bogus', coverText: 'x', coverColor: 'blue' } })
    assert.equal(child.received[2].presentation.fontScale, 1)
    assert.equal(child.received[2].presentation.ratio, 'auto')
    assert.equal(child.received[2].presentation.coverColor, '#161920')
  } finally { host.dispose() }
})

test('pause with presentation latches paused; only a resume:true show clears it', async () => {
  const host = fresh()
  try {
    const id = 'pause-1'
    await open(host, id, 1)
    const child = lastChild(fake)
    await show(host, id, 2)
    assert.equal(child.received.length, 1)

    const presentation = { fontScale: 1.25, ratio: '4:3', pen: true, spotlight: true, coverText: '稍等', coverColor: '#112233' }
    const paused = await request(host.handler, { action: 'pause', id, revision: 3, frame: { presentation } })
    assert.equal(paused.status, 200)
    assert.deepEqual(paused.json, { paused: true, hotkey: true })
    const cover = child.received[1]
    assert.equal(cover.cover, '稍等')
    assert.equal(cover.coverColor, '#112233')
    assert.equal(cover.paused, true)
    assert.deepEqual(cover.presentation, presentation)

    assert.deepEqual((await status(host, id)).json, { paused: true, hotkey: true })

    // a show without resume is acknowledged but not forwarded while latched
    const blocked = await show(host, id, 4, { markup: '<p>SHOULD_NOT_LEAK</p>' })
    assert.equal(blocked.status, 200)
    assert.deepEqual(blocked.json, { paused: true, hotkey: true })
    assert.equal(child.received.length, 2)

    const resumed = await show(host, id, 5, { markup: '<p>RESUMED</p>', resume: true })
    assert.equal(resumed.status, 200)
    assert.deepEqual(resumed.json, { paused: false, hotkey: true })
    assert.equal(child.received.length, 3)
    assert.equal(child.received[2].resume, true)
    assert.equal(child.received[2].markup, '<p>RESUMED</p>')

    assert.deepEqual((await status(host, id)).json, { paused: false, hotkey: true })
    const next = await show(host, id, 6, { markup: '<p>AFTER</p>' })
    assert.deepEqual(next.json, { paused: false, hotkey: true })
    assert.equal(child.received.length, 4)

    // old client pause (no frame) still gets the default cover text
    await request(host.handler, { action: 'pause', id, revision: 7 })
    assert.equal(child.received[4].cover, '画面已暂停')
    assert.equal(child.received[4].coverColor, '#161920')
    await show(host, id, 8, { resume: true })
  } finally { host.dispose() }
})

test('status, front and revision idempotency', async () => {
  const host = fresh()
  try {
    const id = 'rev-1'
    await open(host, id, 1)
    const child = lastChild(fake)
    await show(host, id, 2)
    assert.equal(child.received.length, 1)

    // the same or an older revision is acknowledged idempotently and not forwarded
    let res = await show(host, id, 2, { markup: '<p>DUP</p>' })
    assert.equal(res.status, 200)
    assert.deepEqual(res.json, { paused: false, hotkey: true })
    assert.equal(child.received.length, 1)
    res = await show(host, id, 1, { markup: '<p>OLD</p>' })
    assert.equal(res.status, 200)
    assert.equal(child.received.length, 1)

    // status does not depend on the revision and never touches the viewer
    res = await status(host, id, 1)
    assert.equal(res.status, 200)
    assert.deepEqual(res.json, { paused: false, hotkey: true })
    assert.equal(child.received.length, 1)
    res = await status(host, id, 999)
    assert.equal(res.status, 200)

    // front always works and does not change revision state
    res = await request(host.handler, { action: 'front', id, revision: 1 })
    assert.equal(res.status, 200)
    assert.deepEqual(res.json, { paused: false, hotkey: true })
    assert.deepEqual(child.received[1], { kind: 'front' })

    res = await show(host, id, 3)
    assert.equal(res.status, 200)
    assert.equal(child.received.length, 3)
  } finally { host.dispose() }
})

test('authentication, malformed requests and body size guards', async () => {
  const host = fresh()
  try {
    const id = 'guard-1'
    assert.equal((await request(host.handler, { action: 'status', id, revision: 1 }, { method: 'GET' })).status, 403)
    assert.equal((await request(host.handler, { action: 'status', id, revision: 1 }, { headers: { 'content-type': 'application/json' } })).status, 403)
    assert.equal((await request(host.handler, { action: 'status', id, revision: 1 }, { headers: { 'x-streamer': '2' } })).status, 403)
    assert.equal((await request(host.handler, { action: 'status', id, revision: 1 }, { headers: { 'x-streamer': '1', 'content-type': 'application/json' } })).status, 403)
    assert.equal((await request(host.handler, 'not json', { raw: '{oops' })).status, 500)
    assert.equal((await request(host.handler, '[]', { raw: '[]' })).status, 400)
    assert.equal((await request(host.handler, { action: 'status', revision: 1 })).status, 400)
    assert.equal((await request(host.handler, { action: 'status', id: '', revision: 1 })).status, 400)
    assert.equal((await request(host.handler, { action: 'status', id, revision: 1.5 })).status, 400)
    assert.equal((await request(host.handler, { action: 'status', id })).status, 400)

    await open(host, id, 1)
    assert.equal((await request(host.handler, { action: 'nope', id, revision: 2 })).status, 400)
    assert.equal((await request(host.handler, { action: 'show', id: 'someone-else', revision: 2, frame: { markup: 'x', w: 1, h: 1 } })).status, 410)
    assert.equal((await show(host, id, 3, { markup: undefined })).status, 400)
    assert.equal((await show(host, id, 4, { w: undefined })).status, 400)

    const big = JSON.stringify({ action: 'show', id, revision: 99, frame: { markup: 'x'.repeat(12_000_001), w: 1, h: 1 } })
    const tooBig = await request(host.handler, big, { raw: big })
    assert.equal(tooBig.status, 413)
  } finally { host.dispose() }
})

test('global hotkey event latches pause; hotkey:false is reported but does not pause', async () => {
  const host = fresh()
  try {
    const id = 'hotkey-1'
    const opened = await open(host, id, 1)
    assert.equal(opened.json.hotkey, true)
    const child = lastChild(fake)
    await show(host, id, 2)
    child.sendHotkey()
    await new Promise(resolve => setImmediate(resolve))
    assert.deepEqual((await status(host, id)).json, { paused: true, hotkey: true })
    const blocked = await show(host, id, 3, { markup: '<p>HOTKEY_LEAK</p>' })
    assert.deepEqual(blocked.json, { paused: true, hotkey: true })
    assert.equal(child.received.length, 1)
    const resumed = await show(host, id, 4, { resume: true, markup: '<p>BACK</p>' })
    assert.deepEqual(resumed.json, { paused: false, hotkey: true })
    assert.equal(child.received.length, 2)
  } finally { host.dispose() }

  const quiet = fresh({ hotkey: false })
  try {
    const id = 'hotkey-2'
    const opened = await open(quiet, id, 1)
    assert.deepEqual(opened.json, { paused: false, hotkey: false })
    assert.deepEqual((await status(quiet, id)).json, { paused: false, hotkey: false })
    assert.deepEqual((await show(quiet, id, 2)).json, { paused: false, hotkey: false })
  } finally { quiet.dispose() }
})

test('a locked viewer response latches pause until a resume show', async () => {
  const host = fresh({ respond: () => 'locked' })
  try {
    const id = 'locked-1'
    await open(host, id, 1)
    const child = lastChild(fake)
    const res = await show(host, id, 2, { markup: '<p>LOCKED</p>' })
    assert.equal(res.status, 200)
    assert.deepEqual(res.json, { paused: true, hotkey: true })
    assert.equal(child.received.length, 1)

    fake.state.respond = null
    const blocked = await show(host, id, 3, { markup: '<p>BLOCKED</p>' })
    assert.deepEqual(blocked.json, { paused: true, hotkey: true })
    assert.equal(child.received.length, 1)

    const resumed = await show(host, id, 4, { markup: '<p>RESUMED</p>', resume: true })
    assert.deepEqual(resumed.json, { paused: false, hotkey: true })
    assert.equal(child.received.length, 2)
  } finally { host.dispose() }
})

test('dispose closes the viewer and clears the watchdog', async () => {
  const host = fresh()
  const id = 'dispose-1'
  await open(host, id, 1)
  const child = lastChild(fake)
  assert.equal(child.killed, false)
  host.dispose()
  assert.equal(child.killed, true)
  assert.equal((await status(host, id)).status, 410)
})
