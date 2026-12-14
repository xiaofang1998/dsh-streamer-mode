import { spawn } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { createInterface } from 'node:readline'
export const name = 'streamer-mode'
export function apply(ctx) {
  let current
  function close() {
    const child = current?.child
    current = null
    if (child) child.kill()
  }
  function launch(id) {
    const child = spawn(fileURLToPath(new URL('./Viewer.exe',import.meta.url)),[],{stdio:['pipe','pipe','ignore']})
    const session = current = {child,id,queue:[],last:Date.now(),revision:0}
    function fail() {
      if (current === session) close()
      session.queue.splice(0).forEach(fn=>fn(false))
    }
    child.once('exit',fail)
    child.on('error',fail)
    child.stdin.on('error',fail)
    createInterface({input:child.stdout}).on('line',line=>session.queue.shift()?.(line))
    return session
  }
  function ack(s,expected) {
    return new Promise((resolve,reject)=>{
      const timer = setTimeout(()=>{ if (s === current) close(); reject(Error('timeout')) },12000)
      s.queue.push(value=>{clearTimeout(timer); value===expected ? resolve() : reject(Error('closed'))})
    })
  }
  ctx.effect(()=>{
    const watchdog=setInterval(()=>{ if(current && Date.now()-current.last>30000)close() },5000)
    watchdog.unref?.()
    return ()=>{clearInterval(watchdog);close()}
  }, 'streamer cleanup')
  ctx.inject(['webServer'],web=>{
    web.effect(()=>web.webServer.register({kind:'exact',path:'/streamer-mode/viewer',async handler(req,res){
      function reply(code) { res.writeHead(code,{'Content-Type':'application/json','Cache-Control':'no-store'});res.end('{}') }
      const connection = ctx.get('connection')
      if (connection?.requestRejection?.({headers:req.headers}) !== undefined || req.method!=='POST' || req.headers['content-type']!=='application/json' || req.headers['x-streamer']!=='2') return reply(403)
      try {
        let body=''; req.setEncoding('utf8')
        for await (const part of req) {body+=part;if(body.length>12000000)return reply(413)}
        const {action,id,frame,revision}=JSON.parse(body)
        if(typeof id!=='string'||!id||!Number.isSafeInteger(revision))return reply(400)
        if(action==='open') {
          if(current)return reply(409)
          await ack(launch(id),'ready')
        }
        if (!current || current.id!==id)return reply(410)
        const s=current
        s.last=Date.now()
        if(action==='close') close()
        else if(['pause','show','front'].includes(action)) {
          if(action!=='front' && revision<=s.revision)return reply(200)
          if(action!=='front')s.revision=revision
          const data=action==='pause'?{cover:'画面已暂停'}:frame
          if(action==='show' && !(typeof data?.cover==='string'||(typeof data?.markup==='string'&&Number.isFinite(data.w)&&Number.isFinite(data.h))))return reply(400)
          const done=ack(s,'shown')
          const line=action==='front'?'front':Buffer.from(JSON.stringify(data)).toString('base64')
          s.child.stdin.write(line+'\n')
          await done
        } else if(action!=='status' && action!=='open')return reply(400)
        reply(200)
      } catch { reply(500) }
    }}),'streamer viewer')
  })
}