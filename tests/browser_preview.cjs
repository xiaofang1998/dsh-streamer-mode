// Run with Electron: electron tests/browser_preview.cjs
const {app, BrowserWindow} = require("electron")
const path = require("node:path")
const fs = require("node:fs")
const assert = require("node:assert/strict")
app.setPath("userData", fs.mkdtempSync(path.join(app.getPath("temp"), "streamer-preview-")))
const timeout = setTimeout(() => { console.error("Preview timed out"); app.exit(1) }, 18000)
app.whenReady().then(async () => {
  const source = new BrowserWindow({show:false,webPreferences:{webviewTag:true,backgroundThrottling:false}})
  const viewer = new BrowserWindow({show:false,webPreferences:{backgroundThrottling:false}})
  await viewer.loadFile(path.resolve(__dirname,"../viewer.html"))
  const run = script => source.webContents.executeJavaScript(script)
  const fixture=path.join(app.getPath("userData"),"source.html")
  fs.writeFileSync(fixture,'<div id=root><main data-chat-flow></main><div data-rightbar-col style="width:320px;height:200px"></div></div>')
  await source.loadFile(fixture)
  await run(`new Promise(resolve=>{
    window.__ModuleLoader__={load(m){m.factory().apply({effect:fn=>fn()})}}
    window.framesSent=[]
    window.fetch=async (_,opts)=>{
      const {action,frame}=JSON.parse(opts.body)
      if(action==="show" && frame.markup)framesSent.push(frame)
      return {ok:true,json:async()=>({hotkey:true})}
    }
    const guest=document.createElement("webview")
    guest.dataset.sidebarBrowserFrame="webview"
    guest.style.cssText="width:320px;height:200px"
    guest.addEventListener("dom-ready",()=>resolve(true))
    guest.src="data:text/html,<body style=background:lime>"
    const rail=document.querySelector("[data-rightbar-col]")
    rail.innerHTML='<section hidden><webview data-sidebar-browser-frame></webview></section><section aria-busy="true"><div></div><div>正在打开…</div></section>'
    rail.querySelector("[aria-busy] div").append(guest)
  })`)
  await run(fs.readFileSync(path.resolve(__dirname,"../client.js"),"utf8"))
  await run(`{const ui=document.querySelector("[data-streamer-control]").shadowRoot
    for(const id of ["open","right","shareBrowser","start"])ui.getElementById(id).click()
  }`)
  for(const green of [true,false]){
    if(!green)await run(`document.querySelector("[aria-busy] webview").loadURL("data:text/html,<body style=background:red>")`)
    const snapshot=await run(`new Promise(resolve=>{
      const timer=setInterval(()=>{
        const frame=framesSent.shift()
        if(!frame?.markup.includes("data:image/webp"))return
        clearInterval(timer);resolve(frame)
      },50)
    })`)
    assert.doesNotMatch(snapshot.markup,/<webview|data:text|正在打开/)
    const pixel=await viewer.webContents.executeJavaScript(`(async()=>{
      receive(${JSON.stringify(snapshot)})
      const img=document.querySelector("#screen").contentDocument.querySelector("[data-dsh-browser-preview]")
      await img.decode()
      if(!img.clientWidth || !img.clientHeight)throw Error("Preview has no layout")
      const ctx=document.createElement("canvas").getContext("2d")
      ctx.drawImage(img,0,0);return [...ctx.getImageData(10,10,1,1).data]
    })()`)
    console.log("Viewer RGBA",pixel)
    assert.ok(pixel[green?1:0]>220 && pixel[green?0:1]<35)
  }
  clearTimeout(timeout);app.exit(0)
}).catch(error=>{console.error(error);app.exit(1)})
