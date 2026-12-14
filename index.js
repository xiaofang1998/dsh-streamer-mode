import { spawn } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { createInterface } from 'node:readline'

export const name = 'streamer-mode'

const DEFAULT_COVER_TEXT = '画面已暂停'
const DEFAULT_COVER_COLOR = '#161920'
const FONT_SCALES = new Set([1, 1.25, 1.5, 2])
const RATIOS = new Set(['auto', '16:9', '9:16', '4:3'])
const COLOR = /^#[0-9a-f]{6}$/i
const WAIT_MS = 12000
const BODY_LIMIT = 12000000

export function normalizePresentation(value) {
  const source = value && typeof value === 'object' && !Array.isArray(value) ? value : {}
  const text = typeof source.coverText === 'string' ? source.coverText.trim().slice(0, 200) : ''
  return {
    fontScale: FONT_SCALES.has(source.fontScale) ? source.fontScale : 1,
    ratio: RATIOS.has(source.ratio) ? source.ratio : 'auto',
    pen: source.pen === true,
    spotlight: source.spotlight === true,
    coverText: text || DEFAULT_COVER_TEXT,
    coverColor: typeof source.coverColor === 'string' && COLOR.test(source.coverColor) ? source.coverColor : DEFAULT_COVER_COLOR,
  }
}

export function apply(ctx) {
  let current

  function finish(session) {
    session.alive = false
    if (current === session) current = null
    for (const waiter of session.waiters.splice(0)) {
      clearTimeout(waiter.timer)
      waiter.reject(Error('closed'))
    }
    try { session.lines.close() } catch {}
  }

  function close() {
    if (!current) return
    const session = current
    current = null
    try { session.child.kill() } catch {}
    finish(session)
    try { session.child.stdin.destroy() } catch {}
  }

  function waitFor(session) {
    return new Promise((resolve, reject) => {
      if (!session.alive) return reject(Error('closed'))
      const waiter = { resolve, reject, timer: null }
      waiter.timer = setTimeout(() => {
        const at = session.waiters.indexOf(waiter)
        if (at >= 0) session.waiters.splice(at, 1)
        if (current === session) close()
        reject(Error('timeout'))
      }, WAIT_MS)
      waiter.timer.unref?.()
      session.waiters.push(waiter)
    })
  }

  function onViewerLine(session, line) {
    let message
    try { message = JSON.parse(line) } catch { return }
    if (!message || typeof message !== 'object') return
    if (message.type === 'hotkey') {
      session.paused = true
      session.last = Date.now()
      return
    }
    if (message.type === 'ready') session.hotkey = message.hotkey === true
    if (message.type === 'locked') session.paused = true
    const waiter = session.waiters.shift()
    if (!waiter) return
    clearTimeout(waiter.timer)
    waiter.resolve(message)
  }

  function launch(id) {
    const child = spawn(fileURLToPath(new URL('./Viewer.exe', import.meta.url)), [], { stdio: ['pipe', 'pipe', 'ignore'] })
    const session = current = {
      child, id, waiters: [], last: Date.now(), revision: 0,
      paused: false, hotkey: false, alive: true, lines: null,
    }
    function lost() { finish(session) }
    child.once('exit', lost)
    child.once('error', lost)
    child.stdin.on('error', lost)
    session.lines = createInterface({ input: child.stdout })
    session.lines.on('line', line => onViewerLine(session, line))
    return session
  }

  function write(session, text) {
    try { session.child.stdin.write(text) } catch { finish(session) }
  }

  async function sendFrame(session, payload) {
    const reply = waitFor(session)
    write(session, Buffer.from(JSON.stringify(payload)).toString('base64') + '\n')
    return reply
  }

  async function sendFront(session) {
    const reply = waitFor(session)
    write(session, 'front\n')
    return reply
  }

  ctx.effect(() => {
    const watchdog = setInterval(() => { if (current && Date.now() - current.last > 30000) close() }, 5000)
    watchdog.unref?.()
    return () => { clearInterval(watchdog); close() }
  }, 'streamer cleanup')

  ctx.inject(['webServer'], web => {
    web.effect(() => web.webServer.register({
      kind: 'exact',
      path: '/streamer-mode/viewer',
      auth: 'required',
      async handler(req, res) {
        let replied = false
        function reply(code, payload) {
          if (replied) return
          replied = true
          res.writeHead(code, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' })
          res.end(payload === undefined ? '{}' : JSON.stringify(payload))
        }
        const state = session => ({ paused: session.paused, hotkey: session.hotkey })
        try {
          const connection = ctx.get('connection')
          if (connection?.requestRejection?.({ headers: req.headers }) !== undefined || req.method !== 'POST' || req.headers['content-type'] !== 'application/json' || req.headers['x-streamer'] !== '2') return reply(403)
          let body = ''
          req.setEncoding('utf8')
          for await (const part of req) {
            body += part
            if (body.length > BODY_LIMIT) return reply(413)
          }
          const data = JSON.parse(body)
          if (!data || typeof data !== 'object' || Array.isArray(data)) return reply(400)
          const { action, id, frame, revision } = data
          if (typeof id !== 'string' || !id || !Number.isSafeInteger(revision)) return reply(400)
          if (action === 'open') {
            if (current) return reply(409)
            const session = launch(id)
            let first
            try { first = await waitFor(session) } catch { if (current === session) close(); return reply(500) }
            if (first?.type !== 'ready') { if (current === session) close(); return reply(500) }
            if (revision > session.revision) session.revision = revision
            return reply(200, state(session))
          }
          if (!current || current.id !== id) return reply(410)
          const session = current
          session.last = Date.now()
          if (action === 'close') {
            const hotkey = session.hotkey
            close()
            return reply(200, { paused: false, hotkey })
          }
          if (action === 'status') return reply(200, state(session))
          if (action === 'front') {
            let answer
            try { answer = await sendFront(session) } catch { return reply(500) }
            return reply(answer?.type === 'shown' ? 200 : 500, answer?.type === 'shown' ? state(session) : undefined)
          }
          if (action !== 'pause' && action !== 'show') return reply(400)
          if (revision <= session.revision) return reply(200, state(session))
          session.revision = revision
          if (action === 'pause') {
            const presentation = normalizePresentation(frame?.presentation)
            session.paused = true
            let answer
            try { answer = await sendFrame(session, { cover: presentation.coverText, coverColor: presentation.coverColor, presentation, paused: true }) } catch { return reply(500) }
            if (answer?.type === 'failed') return reply(500)
            if (answer?.type === 'locked') session.paused = true
            return reply(200, state(session))
          }
          if (!frame || typeof frame !== 'object' || Array.isArray(frame) ||
              !(typeof frame.cover === 'string' || (typeof frame.markup === 'string' && Number.isFinite(frame.w) && Number.isFinite(frame.h)))) return reply(400)
          if (session.paused && frame.resume !== true) return reply(200, state(session))
          if (frame.resume === true) session.paused = false
          const presentation = normalizePresentation(frame.presentation)
          let answer
          try { answer = await sendFrame(session, { ...frame, presentation }) } catch { return reply(500) }
          if (answer?.type === 'locked') { session.paused = true; return reply(200, state(session)) }
          if (answer?.type !== 'shown') return reply(500)
          return reply(200, state(session))
        } catch { reply(500) }
      },
    }), 'streamer viewer')
  })
}
