window.__ModuleLoader__.load({
  id: '@xiaofang1998/dsh-streamer-mode',
  factory() {
    const controls = [
      ['sidebar','左侧会话和工作区',true,'[data-slot="sidebar"],[data-sidebar-scrollport],[data-sidebar-mask]'],
      ['title','顶部标题和标签',true,'[data-conversation-tabs],[data-conversation-header-leading],[data-slot="conversation.header"],[data-conversation-header-corner],header[data-window-drag]'],
      ['right','右侧文件和终端',true,'[data-conversation-variant="embedded"],[data-rightbar-col],[data-slot="rightbar"],[data-sidebar-right-panel]'],
      ['draft','输入框和草稿',true,'[data-conversation-region="composer"],[data-slot="conversation.composer"],[data-composer-seat],[data-composer-card],[data-composer-input]'],
      ['question','我发出的消息',false,'[data-chat-flow-kind="user"],[data-chat-flow-kind="input-message"],[data-chat-flow-kind="steering"],[data-message-bubble],[data-pending-steering],[data-submission-echo]'],
      ['reason','思考过程',true,'[data-variant="think"],[data-chat-group-part="reasoning"]'],
      ['logs','工具调用和执行日志',true,'[data-chat-flow-kind="tool-call"],[data-chat-flow-kind="command"],[data-chat-flow-kind="turn-process"],[data-chat-call-id],[data-tool],[data-step-process],[data-process-activity],[data-turn-process-member]:not([data-chat-group-part="response"]):not([data-chat-flow-kind="assistant-step"]),[data-turn-process],[data-trajectory-scroll]'],
      ['code','代码块',false,'pre,[data-code-block]'],
      ['media','图片和附件',true,'img,picture,[data-attachment],[data-message-attachments],[data-context-files],[data-slot="conversation.chat.message.images"]'],
      ['secrets','常见密钥、邮箱、手机和路径',true],
    ]
    const forbidden = 'script,style,link,base,meta,iframe,object,embed,template,video,audio,canvas,foreignObject,animate,set,animateTransform,[data-shell-overlay],[data-shortcut-modal],[role="dialog"],[role="menu"],[role="tooltip"],[data-context-menu],[data-windows-menu],[type="password"],[type="hidden"]'
    const token = /(?:[\w.-]{0,64}(?:api[_-]?key|password|passwd|token|secret|authorization|cookie|access[_-]?key)|密码|密钥|令牌)["']?\s*[:=：]\s*[^\n]*|\b(?:bearer|basic)\s+\S+|\b(?:sk-|gh[pousr]_|github_pat_|xox[baprs]-|AKIA|eyJ)[\w.+/=~-]+|(?:[a-z][\w+.-]{1,20}:\/\/|www\.)[^\s<>]+|(?:[a-z]:[\\/]|\\\\|\/(?:Users|home|root|var|mnt|opt|tmp)\/|~\/)[^\n]*|[\w.+%-]{1,128}@[\w.-]+|\b(?:\d{1,3}\.){3}\d{1,3}(?::\d+)?\b|(?:\+?86[- ]?)?1[3-9]\d[- ]?\d{4}[- ]?\d{4}|[a-z\d_+/=-]{28,}/gi
    function maskText(root, options, words) {
      if (!options.secrets && !words.length) return
      const custom = words.length && new RegExp(words.map(w=>w.replace(/[.*+?^$(){}|[\]\\]/g,'\\$&')).join('|'),'giu')
      const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT)
      let group = [], block
      function flush() {
        if (!group.length) return
        for(const n of group)n.data=n.data.replace(/[\u200b-\u200f\ufeff]/g,'')
        const text=group.map(n=>n.data).join('')
        const ranges=[]
        if(options.secrets)for(const m of text.matchAll(token))ranges.push([m.index,m.index+m[0].length,'〔已隐藏〕'])
        if(custom)for(const m of text.matchAll(custom))ranges.push([m.index,m.index+m[0].length,'••••'])
        ranges.sort((a,b)=>a[0]-b[0] || b[1]-a[1])
        let pos=0, index=0, end=0
        for(const n of group){
          const start=pos
          pos+=n.data.length
          let result='',cursor=Math.max(end,start)
          while(index<ranges.length && ranges[index][0]<pos){
            const [from,to,placeholder]=ranges[index++]
            if(from>=cursor){result+=n.data.slice(cursor-start,from-start)+placeholder}
            cursor=end=Math.max(cursor,to)
          }
          n.data=result+n.data.slice(cursor-start)
        }
        group=[]
      }
      for(let n=walker.nextNode();n;n=walker.nextNode()) {
        const owner=n.parentElement.closest('div,p,pre,li,td,h1,h2,h3,h4,section,button,textarea,tr,header,footer,article')
        if(block!==owner) flush()
        block=owner
        group.push(n)
      }
      flush()
      if(options.secrets && /-----BEGIN [^-]*PRIVATE KEY-----/i.test(root.textContent)) return false
      return true
    }

    function safeAttr(name,value) {
      if ((name==='href'||name==='xlink:href') && /^#[\w.:-]+$/.test(value))return true
      if (/^(?:on|src|href|xlink|form|action|download|autofocus|target|ping|title|value|poster|nonce|integrity|placeholder|alt|aria-label|data-(?:conversation-session|row-key|chat-node-key|chat-flow-key|chat-anchor-key|sidebar-right-session|path|url|src|file|text|content$|session-id|id$))/i.test(name)) return false
      if (/url\s*\(\s*['"]?(?!#)/i.test(value)) return false
      return true
    }
    function attributes(el) {
      return Array.from(el.attributes,a=>[a.name,a.value]).filter(([n,v])=>safeAttr(n,v))
    }
    function readStyles() {
      const sheets = [...document.styleSheets,...document.adoptedStyleSheets]
      return sheets.filter(s=>!s.disabled).map(s=>{
        try { return Array.from(s.cssRules,r=>r.cssText).join('\n') }
        catch { return '' }
      }).join('\n').replace(/@import\s+[^;]+;/gi,'').replace(/url\((?!["']?(?:data:|#))[^)]*\)/gi,'none')
    }
    function capture(options,words,slots) {
      const root = document.getElementById('root') || document.getElementById('app')
      if (!root || !root.querySelector('[data-chat-flow],[data-conversation-content],[data-slot="conversation.chat.flow"]') || root.querySelector('[data-global-panel]')) return {cover:'等待返回 DSH 会话'}
      const hidden = controls.filter(([id,,,selector])=>options[id] && selector).map(row=>row[3])
      const remove = [forbidden,...hidden].join(',')
      const fragment=document.implementation.createHTMLDocument('')
      const copy=fragment.importNode(root,true)
      fragment.body.append(copy)
      const originals=[root,...root.querySelectorAll('*')]
      const clones=[copy,...copy.querySelectorAll('*')]
      const omit = new Set(copy.querySelectorAll(remove))
      const scrollTargets=new Set(root.querySelectorAll('[data-conversation-scroll],[data-sidebar-scrollport]'))
      for(const flow of root.querySelectorAll('[data-chat-flow]'))scrollTargets.add(flow.parentElement)
      if(options.sidebar)for(const seat of copy.querySelectorAll('[data-slot="sidebar"]')){
        const col=seat.parentElement
        if(col?.parentElement?.style.gridTemplateColumns)col.style.visibility='hidden'
      }
      let folded = false
      for (let i=0;i<clones.length;i++) {
        const el=clones[i], source=originals[i]
        if(!el.isConnected) continue
        if(omit.has(el)) {
          if (options.logs && el.matches(controls[6][3]) && !folded && !el.hasAttribute('data-turn-process-hidden')) {
            const note=fragment.createElement('div')
            note.textContent='›　执行日志已折叠'
            note.style.cssText='opacity:.62;font-size:13px;line-height:28px;flex:none'
            el.replaceWith(note)
            folded=true
          } else if(el.hasAttribute('data-rightbar-col')) {
            el.replaceChildren();el.style.display='none'
          } else el.remove()
          continue
        }
        if(el.matches('[data-chat-flow-kind="assistant-step"],[data-message-bubble]'))folded=false
        for(const a of Array.from(el.attributes)) if (!safeAttr(a.name,a.value)) el.removeAttribute(a.name)
        if (el.localName==='textarea') el.textContent=options.draft?'':source.value
        if (el.localName==='input') el.removeAttribute('value')
        if (el.localName==='img' && !options.media && source.complete && source.naturalWidth) {
          try {
            const canvas=document.createElement('canvas')
            const factor=Math.min(1,900/source.naturalWidth,900/source.naturalHeight)
            canvas.width=source.naturalWidth*factor;canvas.height=source.naturalHeight*factor
            canvas.getContext('2d').drawImage(source,0,0,canvas.width,canvas.height)
            el.src=canvas.toDataURL('image/webp',0.82)
          } catch {el.remove()}
        }
        const x=source.scrollLeft, y=source.scrollTop
        if (x || y || (scrollTargets.has(source) && source.scrollHeight>source.clientHeight)) {
          slots.set(source,i);el.dataset.dshScrollSlot=i
        }
        if (x || y) el.dataset.dshMirrorScroll=[x,y,Number(y>0 && source.scrollHeight-source.clientHeight-y<2)].join(',')
      }
      const frame=copy.querySelector('[data-sidebar-collapsed],[data-rightbar-collapsed],div:has(> [data-side="sidebar"]),div:has(> [data-rightbar-col]),div:has(> [data-shell-bottom])')
      if (frame && frame.style.gridTemplateColumns && (options.sidebar || options.right)) {
        const col=frame.style.gridTemplateColumns
        if(options.sidebar)frame.style.gridTemplateColumns=col.replace(/^[\d.]+px/,'0px')
        if(options.right) frame.style.gridTemplateColumns=frame.style.gridTemplateColumns.replace(/minmax\([^)]*,\s*1fr\)\s+.*$/,'minmax(0px, 1fr) 0px')
        if(options.sidebar){frame.setAttribute('data-sidebar-collapsed','true');frame.style.setProperty('--dsh-windows-sidebar-width','0px')}
        if(options.right)frame.setAttribute('data-rightbar-collapsed','true')
      }
      for(const use of copy.querySelectorAll('svg use')) {
        const ref=use.getAttribute('href') || use.getAttribute('xlink:href')
        if (!ref?.startsWith('#'))continue
        const symbol=document.getElementById(ref.slice(1))
        if (!symbol?.closest('[data-dsh-icon-sprite]'))continue
        const group=fragment.createElementNS('http://www.w3.org/2000/svg','g')
        for(const part of symbol.children)group.append(fragment.importNode(part,true))
        group.querySelectorAll(forbidden).forEach(n=>n.remove())
        for(const n of group.querySelectorAll('*'))for(const a of Array.from(n.attributes))if(!safeAttr(a.name,a.value))n.removeAttribute(a.name)
        use.replaceWith(group)
      }
      if(maskText(copy,options,words)===false)return {cover:'内容含私钥，已自动遮屏'}
      return {w:innerWidth,h:innerHeight,htmlAttrs:attributes(document.documentElement),bodyAttrs:attributes(document.body),markup:copy.outerHTML}
    }
    function mount() {
      const host=document.createElement('div')
      host.dataset.streamerControl=''
      const ui=host.attachShadow({mode:'open'})
      document.body.append(host)
      ui.innerHTML=`<style>
        :host{all:initial;font:13px/1.5 system-ui,'Microsoft YaHei UI',sans-serif;color:var(--ds-color-text-primary,#252831);--paper:#fff;--edge:#e2e5ed;--soft:#f4f6fa;--muted:#636c7c;--accent:#3463df;--tint:#e9efff;color-scheme:light}
        :host-context([data-ds-dark-theme]),:host-context(.dark){--paper:#242528;--edge:#393b43;--soft:#303238;--muted:#b1b7c2;--accent:#476edd;--tint:#2c3550;color:#eceff7;color-scheme:dark}
        *{box-sizing:border-box;-webkit-app-region:no-drag} [hidden]{display:none!important}
        button,input{font:inherit;color:inherit}button{display:inline-flex;align-items:center;justify-content:center;gap:6px;border:1px solid var(--edge);border-radius:9px;background:var(--paper);padding:7px 11px;cursor:pointer}
        button:hover,label:hover{background:var(--soft)}button:focus-visible,input:focus-visible{outline:2px solid #7294f4;outline-offset:2px}
        #dock{position:fixed;right:14px;bottom:12px;z-index:900;display:flex;gap:4px}
        #dock button{box-shadow:0 2px 8px #15204514;border-radius:19px;font-weight:550}
        #dock svg{width:16px;height:16px;color:#557fff}#dock[data-state=live] #open{color:#087558;background:#e3f7ed;border-color:#b5e5cc}
        #panel{position:fixed;inset:auto 14px 59px auto;z-index:920;width:min(365px,calc(100vw - 28px));max-height:calc(100vh - 76px);overflow:auto;border:1px solid var(--edge);border-radius:16px;box-shadow:0 12px 44px #0b16242b;background:var(--paper);overscroll-behavior:contain;padding:17px}
        header,footer{display:flex;align-items:center;gap:8px}strong{flex:1;font-size:16px}#close{font-size:19px;line-height:1;border:0;padding:5px 7px}
        #status{background:var(--soft);padding:10px 12px;margin:10px 0 12px;border-radius:10px;overflow-wrap:anywhere}#status[data-error=true]{background:#fff0ea;color:#a93b1f}
        h3{margin:0;font-size:13px}small{display:block;color:var(--muted);font-size:12px;margin:5px 0 8px}
        label{display:flex;align-items:center;gap:9px;padding:6px 3px;cursor:pointer;border-radius:6px}input[type=checkbox]{height:16px;width:16px;flex:none;margin:0;accent-color:var(--accent)}
        #flags{display:grid;grid-template-columns:1fr 1fr;column-gap:8px;margin:6px 0 10px}#flags label:last-child{grid-column:1/-1}
        #presets{display:flex;gap:8px;margin:2px 0 9px}#presets button{flex:1;padding:7px 6px;border-radius:10px}#presets button[aria-pressed=true]{border-color:var(--accent);background:var(--tint);color:var(--accent);font-weight:600}
        #guardLabel{padding:4px 3px 6px}#guardNote{color:var(--muted);font-size:12px;line-height:1.4;padding:0 3px 8px}
        #words{width:100%;border:1px solid var(--edge);border-radius:8px;background:var(--soft);padding:8px 10px}
        #start{color:white;background:var(--accent);border:0;flex:1;padding:10px;font-weight:600}button:disabled{opacity:.65;cursor:wait}#quick,#end{background:#fff1ec;border-color:#f5cfc1;color:#a63d22}
        footer{position:sticky;bottom:-17px;padding:9px 0 14px;background:var(--paper);margin:4px 0 -10px}#reset{padding:0 4px;font-size:12px;color:var(--muted);margin-left:auto;border:none}#flags+label{padding-left:0}
        @media(max-width:350px){#flags{grid-template-columns:1fr}}
      </style>
      <div id="dock"><button id="open" aria-expanded="false" aria-controls="panel"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><rect x="2" y="4" width="20" height="14" rx="3"/><path d="M8 21h8M12 18v3"/><circle cx="12" cy="11" r="3"/></svg><span id="label">主播模式</span></button><button hidden id="freeze" title="定格最后画面">定格</button><button hidden id="quick">遮屏</button></div>
      <section hidden id="panel" aria-label="主播模式控制台"><header><strong>主播模式</strong><button id="close" aria-label="收起">×</button></header>
      <div id="status" role="status"></div>
      <header><h3>预设</h3></header><div id="presets"><button id="presetLive" aria-pressed="false">直播编程</button><button id="presetReport" aria-pressed="false">工作汇报</button></div>
      <label id="guardLabel" for="guard"><input type="checkbox" id="guard">切换会话自动遮屏</label><div id="guardNote"></div>
      <header><h3>在观众窗口隐藏</h3><button id="reset">恢复默认</button></header><div id="flags"></div>
      <header><label for="words">额外隐藏的词</label><button id="reveal" style="margin-left:auto;padding:2px 6px">显示</button></header><input id="words" type="password" autocomplete="off" maxlength="320" placeholder="客户名、项目名，用逗号分隔">
      <small>定格保留上一幅画面，遮屏会清空画面。<br>Ctrl + Shift + B 遮屏，恢复需点按钮。</small>
      <footer><button hidden id="end">结束</button><button hidden id="front">定位窗口</button><button id="start">打开观众窗口</button></footer></section>`
      const get=id=>ui.getElementById(id)
      const flags=Object.fromEntries(controls.map(([id,,defaultValue])=>[id,defaultValue]))
      for (const [id,label] of controls) {
        const row=document.createElement('label')
        const input=document.createElement('input')
        input.type='checkbox';input.id=id;input.checked=flags[id]
        row.append(input,label);get('flags').append(row)
      }
      const presets={
        original:{...flags,guard:false},
        live:{...flags,guard:true},
        report:{...flags,guard:true,question:true,code:true}
      }
      const preferencesKey='dsh.streamer-mode.preferences.v1'
      const preferenceKeys=new Set([...Object.keys(flags),'guard'])
      let presetName='original', overrides={}
      function savePreferences() {
        try { localStorage.setItem(preferencesKey,JSON.stringify({preset:presetName,overrides})) } catch {}
      }
      function loadPreferences() {
        try {
          const saved=JSON.parse(localStorage.getItem(preferencesKey)||'null')
          if(!saved||typeof saved!=='object')return
          if(['original','live','report'].includes(saved.preset))presetName=saved.preset
          const manual=saved.overrides
          if(manual&&typeof manual==='object')for(const id of preferenceKeys)if(typeof manual[id]==='boolean')overrides[id]=manual[id]
        } catch {}
      }
      loadPreferences()
      const initial=presets[presetName]
      for(const id of Object.keys(flags))get(id).checked=flags[id]=overrides[id] ?? initial[id]
      get('guard').checked=overrides.guard ?? initial.guard
      get('presetLive').setAttribute('aria-pressed',String(presetName==='live'))
      get('presetReport').setAttribute('aria-pressed',String(presetName==='report'))
      let session, error='', note='', busy=false, dirty=true, cssDirty=true
      function currentSession() {
        const root=document.getElementById('root') || document.getElementById('app') || document
        const candidates=[...root.querySelectorAll('[data-conversation-session]')].filter(el=>
          !el.closest('[hidden],[inert],[aria-hidden="true"],[data-rightbar-col],[data-slot="sidebar"],[data-conversation-variant="embedded"]') &&
          el.checkVisibility({visibilityProperty:true})
        )
        const main=candidates.filter(el=>el.matches('[data-conversation-content]'))
        const visible=main.length ? main : candidates
        const ids=new Set(visible.map(el=>el.getAttribute('data-conversation-session')).filter(Boolean))
        if(ids.size>1)return false
        return ids.values().next().value || null
      }
      function bindGuard() {
        const s=session
        if(s)s.bound=get('guard').checked?currentSession():undefined
      }
      function checkGuard() {
        const s=session
        if(!s||!get('guard').checked)return false
        const id=currentSession()
        if(id===false)return true
        if(s.bound==null) {
          if(!id)return false
          s.bound=id;renderGuard()
          return false
        }
        return id!==s.bound
      }
      function maskGuard() {
        if(session?.state!=='live')return
        note='检测到会话切换，观众画面已遮屏。恢复时会绑定当前会话。'
        pause()
      }
      function renderGuard() {
        const on=get('guard').checked, s=session, id=on?currentSession():null
        let text
        if(!on) text='开启后，切换会话时先遮屏。'
        else if(id===false) text='检测到多个会话。请只保留一个主会话，再恢复同步。'
        else if(!id) text='未识别当前会话，切换时无法自动遮屏。'
        else if(!s||s.state==='idle') text='打开观众窗口后绑定当前会话。'
        else if(s.bound==null) text='未识别当前会话，切换时无法自动遮屏。'
        else if(id!==s.bound) text='检测到会话变化，恢复时会重新绑定。'
        else text='已绑定当前会话，切换时先遮屏。'
        get('guardNote').textContent=text
      }
      function position() {
        const dock=get('dock')
        const composer=document.querySelector('[data-composer-card],[data-composer-seat],[data-slot="conversation.composer"]')?.getBoundingClientRect()
        const overlap=composer && composer.right>innerWidth-dock.offsetWidth-25 && composer.bottom>innerHeight-65
        const bottom=overlap ? Math.min(innerHeight-65,Math.max(12,innerHeight-composer.top+8)) : 12
        dock.style.bottom=bottom+'px'
        const panelBottom=bottom>innerHeight/2 ? 12 : bottom+46
        get('panel').style.bottom=panelBottom+'px'
        get('panel').style.maxHeight=Math.max(120,innerHeight-panelBottom-12)+'px'
      }
      function panel(open) {
        position()
        if(!open){get('words').type='password';get('reveal').textContent='显示'}
        get('panel').hidden=!open
        get('open').setAttribute('aria-expanded',String(open))
      }
      function refresh() {
        const state=session?.state || 'idle'
        const active=state==='live'||state==='paused'||state==='frozen'
        get('dock').dataset.state=state
        get('label').textContent={idle:'主播模式',opening:'正在打开',live:'同步中',paused:'已遮屏',frozen:'已定格'}[state]
        get('quick').hidden=state!=='live'&&state!=='frozen'
        get('freeze').hidden=state!=='live'
        get('end').hidden=get('front').hidden=!active
        get('status').dataset.error=String(!!error)
        get('status').textContent=error || note || ({idle:'只开一个只读窗口。你在这里继续操作，观众看到处理后的 DSH。',opening:'正在打开独立窗口…',live:'在 OBS 或会议软件中，只共享「DSH · 观众窗口」。',paused:'已暂停同步。检查选项后再恢复。',frozen:'画面已定格，观众仍看到最后一帧。修改选项会进入遮屏，恢复会发送当前画面。'})[state]
        renderGuard()
        position()
        get('start').disabled=state==='opening'
        get('start').textContent={idle:'打开观众窗口',opening:'正在打开…',live:'立即遮屏',paused:'恢复同步',frozen:'恢复当前画面'}[state]
      }
      async function request(s,action,frame) {
        const response=await fetch('/streamer-mode/viewer',{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json','X-Streamer':'2'},body:JSON.stringify({action,id:s.id,frame,revision:++s.revision}),keepalive:action==='close'})
        if(!response.ok) throw Error(String(response.status))
        await response.json()
      }
      function stop() {
        const s=session
        session=null;clearTimeout(timer);timer=null;moved.clear();nextFull=0
        if(s) request(s,'close').catch(()=>{})
        error='';note='';refresh()
      }
      function failed(s,e) {
        if(s!==session)return
        stop()
        if(e.message==='410')return
        error=({'403':'桌面服务拒绝请求。请从本机 DSH 主窗口打开主播模式。','405':'桌面版还在运行旧插件。请完全退出 DSH 后重新启动。','404':'当前 DSH 未加载观众窗口服务，请重启桌面版。','409':'已有观众窗口。请关闭旧窗口后再试。','413':'本次会话过大，已停止展示。'})[e.message] || '观众窗口连接中断。请重新打开。错误 '+e.message
        refresh();panel(true)
      }
      let timer, nextFull=0
      const moved=new Set()
      function schedule(){
        if(timer || busy || session?.state!=='live')return
        const wait=dirty?Math.max(12,nextFull-performance.now()):16
        timer=setTimeout(()=>{timer=null;sync()},wait)
      }
      function mark() {dirty=true;schedule()}
      function onScroll(e){
        if(session?.state!=='live'||hiddenTarget(e.target))return
        if(!session.slots?.has(e.target))return mark()
        moved.add(e.target);schedule()
      }
      async function sync() {
        const s=session
        if(!s || s.state!=='live'||busy||(!dirty&&!moved.size))return
        if(checkGuard()){maskGuard();return}
        busy=true
        try {
          if(!dirty){
            const scrollOnly=Array.from(moved,el=>[s.slots.get(el),el.scrollLeft,el.scrollTop,Number(el.scrollTop>0&&el.scrollHeight-el.clientHeight-el.scrollTop<2)])
            moved.clear();s.last=null
            await request(s,'show',{markup:'',w:innerWidth,h:innerHeight,scrollOnly})
            return
          }
          dirty=false;moved.clear()
          const words=get('words').value.split(/[,，、]/).map(w=>w.trim()).filter(Boolean).sort((a,b)=>b.length-a.length)
          const started=performance.now()
          const slots=new WeakMap()
          const frame=capture(flags,words,slots)
          s.slots=slots
          const elapsed=performance.now()-started
          nextFull=performance.now()+Math.min(160,Math.max(22,elapsed*3))
          if(frame.markup && frame.markup===s.last && !cssDirty && frame.w===s.w && frame.h===s.h && JSON.stringify([frame.htmlAttrs,frame.bodyAttrs])===s.attrs)return
          if(cssDirty&&!frame.cover) { frame.css=readStyles();cssDirty=false }
          s.last=frame.markup;s.w=frame.w;s.h=frame.h;s.attrs=JSON.stringify([frame.htmlAttrs,frame.bodyAttrs])
          await request(s,'show',frame)
        } catch(e) { failed(s,e) }
        finally {busy=false;if(dirty||moved.size)schedule()}
      }
      async function start() {
        if(session)return
        const s=session={id:crypto.randomUUID(),state:'opening',revision:0,bound:get('guard').checked?currentSession():undefined}
        error='';note='';refresh()
        try {
          await request(s,'open')
          if(s!==session) {await request(s,'close');return}
          s.state='live';cssDirty=true;mark();refresh();panel(false)
          if(checkGuard())maskGuard()
          else if(s.pauseOnOpen)pause()
          else await sync()
        } catch(e){ failed(s,e) }
      }
      function pause() {
        const s=session
        if(s?.state==='opening'){s.pauseOnOpen=true;return}
        if(s?.state!=='live'&&s?.state!=='frozen')return
        moved.clear();s.state='paused';s.last=null;cssDirty=true;mark();refresh()
        request(s,'pause').catch(e=>failed(s,e))
      }
      function freeze() {
        const s=session
        if(s?.state!=='live')return
        moved.clear();s.state='frozen';s.last=null;mark();refresh()
      }
      function resume() {
        const s=session
        if(!s||(s.state!=='paused'&&s.state!=='frozen'))return
        cssDirty=true;s.state='live';s.last=null;note='';bindGuard();mark();refresh();panel(false);sync()
      }
      get('start').onclick=()=>{
        if(!session)return start()
        if(session.state==='live')return pause()
        if(session.state==='paused'||session.state==='frozen')return resume()
      }
      get('end').onclick=stop
      get('front').onclick=()=>{const s=session;request(s,'front').catch(e=>failed(s,e))}
      get('freeze').onclick=freeze
      get('quick').onclick=pause
      get('open').onclick=()=>panel(get('panel').hidden)
      get('close').onclick=()=>panel(false)
      function updateOptions(preset) {
        get('presetLive').setAttribute('aria-pressed',String(preset==='live'))
        get('presetReport').setAttribute('aria-pressed',String(preset==='report'))
        if(session?.state==='frozen')return pause()
        if(session?.state==='live' && checkGuard())return maskGuard()
        mark();refresh();sync()
      }
      function applyPreset(name) {
        const target=presets[name]
        presetName=name
        for(const id of Object.keys(flags))if(!(id in overrides))get(id).checked=flags[id]=target[id]
        if(!('guard' in overrides)) {
          const changed=get('guard').checked!==target.guard
          get('guard').checked=target.guard
          if(changed)bindGuard()
        }
        savePreferences()
        updateOptions(name)
      }
      get('presetLive').onclick=()=>applyPreset('live')
      get('presetReport').onclick=()=>applyPreset('report')
      get('reset').onclick=()=>{overrides={};applyPreset('original')}
      get('flags').onchange=e=>{
        const id=e.target.id
        if(!preferenceKeys.has(id))return
        flags[id]=e.target.checked
        overrides[id]=e.target.checked
        savePreferences()
        updateOptions()
      }
      get('guard').onchange=()=>{
        overrides.guard=get('guard').checked
        savePreferences()
        note='';bindGuard();updateOptions()
      }
      get('reveal').onclick=()=>{
        const show=get('words').type==='password'
        get('words').type=show?'text':'password'
        get('reveal').textContent=show?'隐藏':'显示'
      }
      get('words').oninput=()=>{pause();mark()}
      const listeners=new AbortController()
      const opts={signal:listeners.signal,capture:true}
      document.addEventListener('pointerdown',e=>{if(!e.composedPath().includes(host))panel(false)},opts)
      window.addEventListener('keydown',e=>{
        if(e.ctrlKey&&e.shiftKey&&e.code==='KeyB'&&session){e.preventDefault();e.stopImmediatePropagation();pause()}
        if(e.key==='Escape'&&!get('panel').hidden)panel(false)
      },opts)
      function hiddenTarget(node) {
        return flags.draft && (node?.nodeType===3?node.parentElement:node)?.closest?.('[data-conversation-region="composer"],[data-slot="conversation.composer"],[data-composer-seat],[data-composer-card],[data-composer-input]')
      }
      window.addEventListener('scroll',onScroll,opts)
      window.addEventListener('resize',mark,opts)
      for(const event of ['input','load'])window.addEventListener(event,e=>{if(!hiddenTarget(e.target))mark()},opts)
      window.addEventListener('pagehide',stop,opts)
      const resize=new ResizeObserver(position)
      const observed=new WeakSet()
      function watchComposer(){
        const seat=document.querySelector('[data-composer-card],[data-composer-seat],[data-slot="conversation.composer"]')
        if (seat && !observed.has(seat)) { observed.add(seat);resize.observe(seat) }
      }
      watchComposer()
      window.addEventListener('resize',position,opts)
      const observer=new MutationObserver(records=>{
        if(records.some(r=>r.type==='childList' && Array.from(r.addedNodes).some(n=>n.nodeType===1)))watchComposer()
        if(session?.state!=='live'||records.every(r=>hiddenTarget(r.target)))return
        if(records.some(r=>document.head.contains(r.target)||r.target.parentElement?.localName==='style'))cssDirty=true
        if(get('guard').checked && records.some(r=>r.attributeName==='data-conversation-session') && checkGuard()){maskGuard();return}
        mark()
      })
      observer.observe(document.documentElement,{attributes:true,subtree:true,childList:true,characterData:true})

      const heart=setInterval(()=>{
        const s=session
        if(s&&s.state!=='opening')request(s,'status').catch(e=>failed(s,e))
      },2000)
      refresh()
      return ()=>{
        observer.disconnect();resize.disconnect();listeners.abort();clearInterval(timer);clearInterval(heart)
        stop();host.remove()
      }
    }
    return {apply(ctx){ctx.effect(mount,'streamer-mode: mirror controls')}}
  },
})
