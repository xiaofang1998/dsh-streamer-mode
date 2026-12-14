import { mkdtempSync, readFileSync, writeFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { Readable } from 'node:stream'

const HERE = fileURLToPath(new URL('.', import.meta.url))
const ROOT = fileURLToPath(new URL('..', import.meta.url))

export async function loadPlugin() {
  const dir = mkdtempSync(join(tmpdir(), 'streamer-host-'))
  const source = readFileSync(join(ROOT, 'index.js'), 'utf8')
  const patched = source.replace(
    /import\s*\{\s*spawn\s*\}\s*from\s*['"]node:child_process['"]/,
    "import { spawn } from './fake_viewer.mjs'",
  )
  if (patched === source) throw new Error('index.js no longer imports spawn from node:child_process')
  writeFileSync(join(dir, 'index.test.mjs'), patched)
  writeFileSync(join(dir, 'fake_viewer.mjs'), readFileSync(join(HERE, 'fake_viewer.mjs'), 'utf8'))
  const plugin = await import(pathToFileURL(join(dir, 'index.test.mjs')).href)
  const fake = await import(pathToFileURL(join(dir, 'fake_viewer.mjs')).href)
  return {
    plugin,
    fake,
    cleanup() { try { rmSync(dir, { recursive: true, force: true }) } catch {} },
  }
}

export function createHost(plugin) {
  let handler = null
  const cleanups = []
  const ctx = {
    effect(fn) {
      const dispose = fn()
      if (typeof dispose === 'function') cleanups.push(dispose)
      return dispose
    },
    inject(deps, fn) {
      fn({
        effect(callback) {
          const dispose = callback()
          if (typeof dispose === 'function') cleanups.push(dispose)
          return dispose
        },
        webServer: {
          register(route) { handler = route.handler; return () => {} },
        },
      })
    },
    get() { return undefined },
  }
  plugin.apply(ctx)
  if (typeof handler !== 'function') throw new Error('plugin did not register the viewer route')
  let disposed = false
  return {
    handler,
    dispose() {
      if (disposed) return
      disposed = true
      for (const fn of cleanups.splice(0).reverse()) { try { fn() } catch {} }
    },
  }
}

export async function request(handler, data, options = {}) {
  const { method = 'POST', headers, raw } = options
  const h = headers ?? { 'x-streamer': '2', 'content-type': 'application/json' }
  const body = raw !== undefined ? raw : (typeof data === 'string' ? data : JSON.stringify(data))
  const req = Object.assign(Readable.from([Buffer.from(body, 'utf8')]), { method, headers: h })
  let status = 0
  let text = ''
  await handler(req, {
    writeHead(code) { status = code },
    end(chunk) { if (chunk !== undefined) text += String(chunk) },
    setHeader() {},
  })
  let json = null
  try { json = text ? JSON.parse(text) : null } catch {}
  return { status, text, json }
}

export function lastChild(fake) {
  return fake.state.children[fake.state.children.length - 1]
}
