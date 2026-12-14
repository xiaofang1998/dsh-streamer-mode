import { EventEmitter } from 'node:events'
import { PassThrough } from 'node:stream'

// state is shared by the temporary copy of index.js and the test file.
export const state = { hotkey: true, respond: null, children: [] }

export function reset(options = {}) {
  state.hotkey = options.hotkey ?? true
  state.respond = options.respond ?? null
  state.children.length = 0
}

function makeChild() {
  const child = new EventEmitter()
  child.stdout = new PassThrough()
  child.stdin = new PassThrough()
  child.killed = false
  child.received = []
  child.sendHotkey = () => child.stdout.write(JSON.stringify({ type: 'hotkey' }) + '\n')
  let buffer = ''
  child.stdin.on('data', chunk => {
    buffer += chunk.toString('utf8')
    let index
    while ((index = buffer.indexOf('\n')) >= 0) {
      const line = buffer.slice(0, index)
      buffer = buffer.slice(index + 1)
      if (!line) continue
      try {
        if (line === 'front') {
          child.received.push({ kind: 'front' })
          child.stdout.write(JSON.stringify({ type: 'shown' }) + '\n')
          continue
        }
        const frame = JSON.parse(Buffer.from(line, 'base64').toString('utf8'))
        child.received.push(frame)
        let type = state.respond ? state.respond(frame, child) : 'shown'
        if (!type) type = 'shown'
        child.stdout.write(JSON.stringify({ type }) + '\n')
      } catch (error) {
        child.stdout.write(JSON.stringify({ type: 'failed' }) + '\n')
      }
    }
  })
  child.kill = () => {
    if (child.killed) return
    child.killed = true
    child.emit('exit', 0, null)
  }
  return child
}

export function spawn(path, args, options) {
  const child = makeChild()
  state.children.push(child)
  setImmediate(() => child.stdout.write(JSON.stringify({ type: 'ready', hotkey: state.hotkey }) + '\n'))
  return child
}
