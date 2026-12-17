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
    const forbidden = 'script,style,link,base,meta,iframe,webview,object,embed,template,video,audio,canvas,foreignObject,animate,set,animateTransform,[data-shell-overlay],[data-shortcut-modal],[role="dialog"],[role="menu"],[role="tooltip"],[data-context-menu],[data-windows-menu],[type="password"],[type="hidden"]'
    const browserSelector = 'webview[data-sidebar-browser-frame],iframe[data-sidebar-browser-frame]'
    function visibleBrowser() {
      return Array.from(document.querySelectorAll(browserSelector)).find(el=>
        el.closest(controls[2][3]) && !el.closest('[hidden],[aria-hidden="true"]') &&
        el.checkVisibility({visibilityProperty:true,opacityProperty:true}) && el.clientWidth && el.clientHeight)
    }
    async function browserSnapshot(el) {
      if(el.localName==='iframe'){
        const body=el.contentDocument?.body
        return {text:body ? body.innerText.slice(0,32000) : '跨域网页无法同步，请使用 DSH 桌面版。'}
      }
      const image=await el.capturePage()
      const bitmap=new Image()
      bitmap.src=image.toDataURL()
      await bitmap.decode()
      const scale=Math.min(1,1440/bitmap.naturalWidth,1440/bitmap.naturalHeight)
      const canvas=document.createElement('canvas')
      canvas.width=Math.round(bitmap.naturalWidth*scale)
      canvas.height=Math.round(bitmap.naturalHeight*scale)
      canvas.getContext('2d').drawImage(bitmap,0,0,canvas.width,canvas.height)
      return {src:canvas.toDataURL('image/webp',0.84)}
    }
    const token = /(?:[\w.-]{0,64}(?:api[_-]?key|password|passwd|token|secret|authorization|cookie|access[_-]?key)|密码|密钥|令牌)["']?\s*[:=：]\s*[^\n]*|\b(?:bearer|basic)\s+\S+|\b(?:sk-|gh[pousr]_|github_pat_|xox[baprs]-|AKIA|eyJ)[\w.+/=~-]+|(?:[a-z][\w+.-]{1,20}:\/\/|www\.)[^\s<>]+|(?:[a-z]:[\\/]|\\\\|\/(?:Users|home|root|var|mnt|opt|tmp)\/|~\/)[^\n]*|[\w.+%-]{1,128}@[\w.-]+|\b(?:\d{1,3}\.){3}\d{1,3}(?::\d+)?\b|(?:\+?86[- ]?)?1[3-9]\d[- ]?\d{4}[- ]?\d{4}|[a-z\d_+/=-]{28,}/gi

    function maskText(root, options, words) {
      const result = {hits:0, ok:true}
      if (!options.secrets && !words.length) return result
      const patterns = [...new Set(words.filter(w=>typeof w==='string'&&w).map(w=>w.replace(/[.*+?^\${}()|[\]\\]/g,'\\$&').replace(/\s+/g,'\\s+')))].sort((a,b)=>b.length-a.length)
      const custom = patterns.length ? new RegExp(patterns.join('|'),'giu') : null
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
        result.hits += ranges.length
        let pos=0, index=0, end=0
        for(const n of group){
          const start=pos
          pos+=n.data.length
          let resultText='',cursor=Math.max(end,start)
          while(index<ranges.length && ranges[index][0]<pos){
            const [from,to,placeholder]=ranges[index++]
            if(from>=cursor){resultText+=n.data.slice(cursor-start,from-start)+placeholder}
            cursor=end=Math.max(cursor,to)
          }
          n.data=resultText+n.data.slice(cursor-start)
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
      if(options.secrets && /-----BEGIN [^-]*PRIVATE KEY-----/i.test(root.textContent)) result.ok=false
      return result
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
    function capture(options,words,slots,browser) {
      const root = document.getElementById('root') || document.getElementById('app')
      if (!root || !root.querySelector('[data-chat-flow],[data-conversation-content],[data-slot="conversation.chat.flow"]') || root.querySelector('[data-global-panel]')) return {cover:'等待返回 DSH 会话',hits:0}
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
        if(options.shareBrowser && !options.right && source.matches(browserSelector) && source===visibleBrowser()){
          const shot=source===browser?.element ? browser : null
          const viewport=el.parentElement
          if(viewport.parentElement?.hasAttribute('aria-busy') && viewport.nextElementSibling?.localName==='div')viewport.nextElementSibling.remove()
          // Only inert pixels or plain text enter the viewer, never guest attributes or URLs.
          const preview=fragment.createElement(shot?.src?'img':'div')
          if(shot)preview.dataset.dshBrowserPreview=''
          preview.style.cssText='display:block;width:100%;height:100%;object-fit:contain;white-space:pre-wrap;overflow:hidden;overflow-wrap:anywhere'
          if(shot?.src)preview.src=shot.src
          else preview.textContent=shot?.text ?? '正在同步网页…'
          el.replaceWith(preview)
          continue
        }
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
      const masked=maskText(copy,options,words)
      if(masked.ok===false)return {cover:'内容含私钥，已自动遮屏',hits:masked.hits}
      return {w:innerWidth,h:innerHeight,htmlAttrs:attributes(document.documentElement),bodyAttrs:attributes(document.body),markup:copy.outerHTML,hits:masked.hits}
    }
    function mount() {
      const host=document.createElement('div')
      host.dataset.streamerControl=''
      const ui=host.attachShadow({mode:'open'})
      document.body.append(host)
      ui.innerHTML = [
        '<style>',
        ':host{all:initial;font:13px/1.5 system-ui,"Microsoft YaHei UI",sans-serif;color:var(--ds-color-text-primary,#252831);--paper:#fff;--edge:#e2e5ed;--soft:#f4f6fa;--muted:#636c7c;--accent:#3463df;--tint:#e9efff;--focus:#2e55c4;--warn:#fff0ea;--warnink:#a93b1f;color-scheme:light}',
        ':host-context([data-ds-dark-theme]),:host-context(.dark){--paper:#242528;--edge:#393b43;--soft:#303238;--muted:#b1b7c2;--accent:#476edd;--tint:#2c3550;--focus:#9ab5ff;--warn:#3a2a24;--warnink:#ffc6b5;color:#eceff7;color-scheme:dark}',
        '*{box-sizing:border-box;-webkit-app-region:no-drag} [hidden]{display:none!important}',
        'button,input,select{font:inherit;color:inherit}',
        'button{display:inline-flex;align-items:center;justify-content:center;gap:6px;border:1px solid var(--edge);border-radius:9px;background:var(--paper);padding:7px 11px;cursor:pointer}',
        'button:hover,label:hover,summary:hover{background:var(--soft)}',
        'button:focus-visible,input:focus-visible,select:focus-visible,summary:focus-visible,textarea:focus-visible{outline:2px solid var(--focus);outline-offset:2px}',
        '#dock{position:fixed;right:14px;bottom:12px;z-index:900;display:flex;gap:4px;align-items:center}',
        '#open{cursor:grab;touch-action:none;user-select:none}#open:active{cursor:grabbing}',
        '#dock button{box-shadow:0 2px 8px #15204514;border-radius:19px;font-weight:550}',
        '#dock svg{width:16px;height:16px;color:#557fff}',
        '#dock[data-state=live] #open{color:#087558;background:#e3f7ed;border-color:#b5e5cc}',
        '#timer{font-size:12px;font-variant-numeric:tabular-nums;background:var(--soft);border:1px solid var(--edge);border-radius:999px;padding:3px 8px;white-space:nowrap}',
        '#panel{position:fixed;inset:auto 14px 59px auto;z-index:920;width:min(365px,calc(100vw - 28px));max-height:calc(100vh - 76px);overflow:auto;border:1px solid var(--edge);border-radius:16px;box-shadow:0 12px 44px #0b16242b;background:var(--paper);overscroll-behavior:contain;padding:17px}',
        '#panel header,#panel footer{display:flex;align-items:center;gap:8px}',
        'strong{flex:1;font-size:16px}',
        '#close{font-size:19px;line-height:1;border:0;padding:5px 7px}',
        '#status{background:var(--soft);padding:10px 12px;margin:10px 0 8px;border-radius:10px;overflow-wrap:anywhere}',
        '#status[data-error=true]{background:var(--warn);color:var(--warnink)}',
        '#storageWarning{display:flex;gap:6px;align-items:center;flex-wrap:wrap;background:var(--warn);color:var(--warnink);padding:8px 10px;border-radius:8px;margin:0 0 8px;font-size:12px}',
        '#storageMessage{flex:1;min-width:140px;overflow-wrap:anywhere}',
        '#hotkeyNote{font-size:12px;color:var(--muted);margin:0 2px 6px;overflow-wrap:anywhere}',
        '#hotkeyNote[data-state=false]{color:var(--warnink)}',
        'h3{margin:0;font-size:13px}',
        'small{display:block;color:var(--muted);font-size:12px;margin:5px 0 8px;line-height:1.45}',
        'label{display:flex;align-items:center;gap:9px;padding:6px 3px;cursor:pointer;border-radius:6px}',
        'input[type=checkbox]{height:16px;width:16px;flex:none;margin:0;accent-color:var(--accent)}',
        '#flags{display:grid;grid-template-columns:1fr 1fr;column-gap:8px;margin:6px 0 10px}',
        '#flags label:last-child{grid-column:1/-1}',
        '#presets{display:flex;gap:8px;margin:2px 0 6px}',
        '#presets button{flex:1;padding:7px 6px;border-radius:10px}',
        '#presets button[aria-pressed=true]{border-color:var(--accent);background:var(--tint);color:var(--accent);font-weight:600}',
        '#presetHelp{margin:4px 2px;color:var(--muted);font-size:12px;line-height:1.45}',
        '#presetState{margin:0 2px 8px;font-size:12px;color:var(--accent)}',
        '#guardLabel{padding:4px 3px 6px}',
        '#guardNote{color:var(--muted);font-size:12px;line-height:1.4;padding:0 3px 4px}',
        '#words{width:100%;border:1px solid var(--edge);border-radius:8px;background:var(--soft);padding:8px 10px}',
        'select,input[type=text]{border:1px solid var(--edge);border-radius:8px;background:var(--soft);padding:6px 8px;min-width:0}',
        'details.group{border-top:1px solid var(--edge);margin-top:9px;padding-top:1px}',
        'details.group>summary{display:flex;align-items:center;gap:6px;cursor:pointer;font-weight:600;font-size:13px;list-style:none;padding:8px 2px;border-radius:6px}',
        'details.group>summary::-webkit-details-marker{display:none}',
        'details.group>summary::before{content:"▸";font-size:11px;color:var(--muted);width:12px}',
        'details.group[open]>summary::before{content:"▾"}',
        'details.group[open]>summary{margin-bottom:4px}',
        '.field{display:flex;align-items:center;gap:8px;margin:6px 0}',
        '.field>label{flex:none;width:86px;padding:0}',
        '.field>select,.field>input[type=text]{flex:1}',
        '.field>input[type=color]{flex:none;width:48px;height:30px;padding:2px;border:1px solid var(--edge);border-radius:7px;background:var(--paper)}',
        '.buttonrow{display:flex;gap:6px;flex-wrap:wrap;align-items:center;margin:6px 0}',
        '.buttonrow button{flex:1;min-width:120px}',
        '#reset{flex:0 1 auto;min-width:0;padding:2px 4px;font-size:12px;color:var(--muted);margin-left:auto;border:none}',
        '#preflight{flex:0 0 auto;min-width:0}',
        '#sceneName{flex:1;width:100%}',
        '#scenes{flex:1;min-width:0;width:100%}',
        '#tempWords{display:flex;flex-wrap:wrap;gap:4px 6px;margin:4px 0;font-size:12px;color:var(--muted);overflow-wrap:anywhere}',
        '.chip{display:inline-flex;align-items:center;gap:3px;max-width:100%;background:var(--soft);border:1px solid var(--edge);border-radius:999px;padding:1px 3px 1px 8px}',
        '.chip span{overflow-wrap:anywhere}',
        '.chip button{border:0;background:none;padding:1px 5px;border-radius:999px;line-height:1.3;font-size:14px;cursor:pointer}',
        '#delayState{font-size:12px;color:var(--muted);margin:2px 2px 6px}',
        '#hits{font-size:12px;color:var(--muted);white-space:nowrap}',
        '#preflightResult{white-space:pre-line;font-size:12px;line-height:1.55;color:var(--muted);padding:4px 2px;overflow-wrap:anywhere}',
        '#preflightResult:empty{display:none}',
        '#preflightResult[data-result=warn]{color:var(--warnink)}',
        '#start{color:white;background:var(--accent);border:0;flex:1;padding:10px;font-weight:600}',
        'button:disabled{opacity:.65;cursor:wait}',
        '#quick,#end{background:#fff1ec;border-color:#f5cfc1;color:#a63d22}',
        '#freeze{white-space:nowrap}',
        '#panel footer{position:sticky;bottom:-17px;padding:9px 0 14px;background:var(--paper);margin:4px 0 -10px}',
        '#flags+label{padding-left:0}',
        '.sr-only{position:absolute!important;width:1px;height:1px;padding:0;margin:-1px;overflow:hidden;clip:rect(0 0 0 0);white-space:nowrap;border:0}',
        '@media(max-width:350px){#flags{grid-template-columns:1fr}.field>label{width:72px}}',
        '</style>',
        '<div id="dock"><button id="open" aria-expanded="false" aria-controls="panel" title="打开主播模式控制台"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true" focusable="false"><rect x="2" y="4" width="20" height="14" rx="3"/><path d="M8 21h8M12 18v3"/><circle cx="12" cy="11" r="3"/></svg><span id="label">主播模式</span></button><span id="timer" role="timer" title="本次开播时长" hidden>00:00</span><button hidden id="freeze" title="定格最后画面">定格</button><button hidden id="quick">遮屏</button></div>',
        '<div id="liveStatus" class="sr-only" role="status" aria-live="polite"></div>',
        '<section hidden id="panel" aria-label="主播模式控制台">',
        '<header><strong>主播模式</strong><button id="close" aria-label="收起">×</button></header>',
        '<div id="status" role="status"></div>',
        '<div id="storageWarning" role="alert" hidden><span id="storageMessage"></span><button id="retrySave" type="button">重试保存</button></div>',
        '<div id="hotkeyNote" role="note"></div>',
        '<details id="groupPreset" class="group" open>',
        '<summary>预设与自定义场景</summary>',
        '<div id="presets"><button id="presetLive" aria-pressed="false" aria-describedby="presetHelp">直播编程</button><button id="presetReport" aria-pressed="false" aria-describedby="presetHelp">工作汇报</button></div>',
        '<p id="presetHelp">直播编程：切换会话自动遮屏。工作汇报：还会隐藏提问和代码块。手动勾选优先于预设。</p>',
        '<div id="presetState"></div>',
        '<div class="field"><label for="sceneName">场景名称</label><input id="sceneName" type="text" maxlength="24" autocomplete="off" placeholder="例如：客户演示"></div>',
        '<div class="buttonrow"><button id="saveScene" type="button">保存当前为场景</button><button id="deleteScene" type="button">删除场景</button></div>',
        '<select id="scenes" aria-label="选择自定义场景"><option value="">选择自定义场景…</option></select>',
        '<small>场景保存隐藏项、切换保护、观众画面和延迟，不保存屏蔽词。切换场景会套用保存时的完整设置。</small>',
        '</details>',
        '<details id="groupGuard" class="group" open>',
        '<summary>切换保护</summary>',
        '<label id="guardLabel" for="guard"><input type="checkbox" id="guard" aria-describedby="guardNote">切换会话自动遮屏</label><div id="guardNote"></div>',
        '</details>',
        '<details id="groupHide" class="group" open>',
        '<summary>在观众窗口隐藏</summary>',
        '<div class="buttonrow"><button id="reset" type="button">恢复默认</button></div>',
        '<div id="flags"></div>',
        '<label><input type="checkbox" id="shareBrowser">同步右侧网页（仅本次）</label>',
        '<small>先取消隐藏右侧文件和终端。网页截图会显示图片和敏感文字，无法自动脱敏。</small>',
        '<header><label for="words">额外隐藏的词</label><button id="reveal" type="button" aria-controls="words" aria-pressed="false" style="margin-left:auto;padding:2px 6px">显示</button></header>',
        '<input id="words" type="password" autocomplete="off" maxlength="320" placeholder="客户名、项目名，用逗号分隔">',
        '<small>屏蔽词只在本次使用，不保存到磁盘。选中文字后临时隐藏，刷新后清除。</small>',
        '<div class="buttonrow"><button id="hideSelection" type="button">隐藏选中的文字</button><button id="clearTemp" type="button">清除临时隐藏</button></div>',
        '<div id="tempWords">尚未临时隐藏文字。</div>',
        '</details>',
        '<details id="groupViewer" class="group">',
        '<summary>观众画面与延迟</summary>',
        '<div class="field"><label for="fontScale">观众字号</label><select id="fontScale"><option value="1">100%</option><option value="1.25">125%</option><option value="1.5">150%</option><option value="2">200%</option></select></div>',
        '<div class="field"><label for="ratio">窗口比例</label><select id="ratio"><option value="auto">自动适配</option><option value="16:9">16:9 横屏</option><option value="9:16">9:16 竖屏</option><option value="4:3">4:3 标准</option></select></div>',
        '<label for="spotlight"><input type="checkbox" id="spotlight">指针聚光灯</label>',
        '<label for="pen"><input type="checkbox" id="pen">观众画笔（本地）</label>',
        '<div class="field"><label for="coverText">遮屏文字</label><input id="coverText" type="text" maxlength="120" autocomplete="off" value="画面已暂停"></div>',
        '<div class="field"><label for="coverColor">遮屏背景色</label><input id="coverColor" type="color" value="#161920"></div>',
        '<div class="field"><label for="delay">延迟保护</label><select id="delay"><option value="0">关闭（立即）</option><option value="2">2 秒</option><option value="5">5 秒</option></select></div>',
        '<div id="delayState"></div>',
        '<small>延迟只影响观众画面刷新；遮屏、定格、切会话和隐私变化会立即清空等待队列。字号和比例随每帧发送。</small>',
        '</details>',
        '<details id="groupAssist" class="group">',
        '<summary>开播检查与命中</summary>',
        '<div class="buttonrow"><button id="preflight" type="button">开播检查</button><span id="hits">当前命中 0 处 · 累计 0 处</span></div>',
        '<div id="preflightResult" role="status" aria-live="polite"></div>',
        '</details>',
        '<footer><button hidden id="end">结束</button><button hidden id="front">定位窗口</button><button id="start">打开观众窗口</button></footer>',
        '</section>'
      ].join('\n')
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
      const preferenceKeys=new Set([...Object.keys(flags),'guard'])
      const prefsKey='dsh.streamer-mode.preferences.v1'
      const viewKey='dsh.streamer-mode.view.v1'
      const scenesKey='dsh.streamer-mode.scenes.v1'
      const fonts=[1,1.25,1.5,2], ratios=['auto','16:9','9:16','4:3'], delays=[0,2,5]
      const defaultView={fontScale:1,ratio:'auto',pen:false,spotlight:false,coverText:'画面已暂停',coverColor:'#161920'}
      const MAX_DELAY_ITEMS=8, MAX_DELAY_CHARS=6000000

      let presetName='original', overrides={}, scenes=[], activeScene=null
      let view={...defaultView}, delaySec=0
      let tempWords=[]
      let session, error='', note='', busy=false, dirty=true, cssDirty=true
      let syncTimer=null, nextFull=0
      const moved=new Set()
      let hotkey=null
      let lastHits=0, totalHits=0
      let pending=[], pendingChars=0, pendingTimer=null, sending=false
      let deferred=null
      let resumePending=false, forceNext=false
      let pointer=null, pointerTimer=null, lastPointerSent=null
      let timerStart=0, timerTick=null
      let statusPending=false, statusAgain=false
      let selectionMemo=''
      let sessionKey='1', sessionKeySeq=1, knownSession=null

      function allowedFont(v){const n=Number(v);return fonts.includes(n)?n:1}
      function allowedRatio(v){return ratios.includes(v)?v:'auto'}
      function allowedDelay(v){const n=Number(v);return delays.includes(n)?n:0}
      function normalizeColor(v,fallback){return typeof v==='string'&&/^#[0-9a-f]{6}$/i.test(v)?v.toLowerCase():(fallback||defaultView.coverColor)}
      function normalizeText(v){return typeof v==='string'?v.replace(/[\r\n]+/g,' ').slice(0,120):defaultView.coverText}
      function sanitizePresentation(v){
        const p=v&&typeof v==='object'?v:{}
        return {fontScale:allowedFont(p.fontScale),ratio:allowedRatio(p.ratio),pen:typeof p.pen==='boolean'?p.pen:false,spotlight:typeof p.spotlight==='boolean'?p.spotlight:false,coverText:typeof p.coverText==='string'?normalizeText(p.coverText):defaultView.coverText,coverColor:normalizeColor(p.coverColor)}
      }
      function presentation(){return {fontScale:view.fontScale,ratio:view.ratio,pen:!!view.pen,spotlight:!!view.spotlight,coverText:view.coverText,coverColor:view.coverColor}}

      function showStorageWarning(text){
        get('storageMessage').textContent=text
        get('storageWarning').hidden=false
        host.dataset.storageError='true'
      }
      function clearStorageWarning(){
        get('storageWarning').hidden=true
        get('storageMessage').textContent=''
        host.dataset.storageError=''
      }
      function storageFailure(e,writing){
        const name=e&&e.name?e.name:'Error'
        if(writing)showStorageWarning('设置未保存：本机存储不可用或已写满（'+name+'）。本次修改仍生效，刷新后会回到上次保存的设置。')
        else showStorageWarning('无法读取本机设置，已使用默认值（'+name+'）。')
      }
      function readStore(key){
        try{const raw=localStorage.getItem(key);return raw==null?null:JSON.parse(raw)}
        catch(e){storageFailure(e,false);return null}
      }
      function writeStore(key,value){
        try{
          const text=JSON.stringify(value)
          localStorage.setItem(key,text)
          if(localStorage.getItem(key)!==text)throw Error('verify failed')
          return true
        }catch(e){storageFailure(e,true);return false}
      }
      function persistAll(){
        const a=writeStore(prefsKey,{preset:presetName,overrides})
        const b=writeStore(viewKey,{...view,delay:delaySec})
        const c=writeStore(scenesKey,scenes)
        if(a&&b&&c){clearStorageWarning()}
        return a&&b&&c
      }
      function trackSession(){
        const id=currentSession()
        if(!id||id===false)return
        if(knownSession==null){knownSession=id;return}
        if(id!==knownSession){
          knownSession=id;sessionKeySeq+=1;sessionKey=String(sessionKeySeq)
          clearDelayState()
          if(session?.state==='live'){forceNext=true;mark()}
        }
      }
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
      const dockKey='dsh.streamer-mode.dock.v1'
      let point=null
      try {
        const p=JSON.parse(localStorage.getItem(dockKey))
        if(Number.isFinite(p?.x)&&Number.isFinite(p?.y))point=p
      } catch {}
      function position() {
        const dock=get('dock')
        const dockRect=dock.getBoundingClientRect()
        if(point){
          const x=Math.max(0,Math.min(point.x,innerWidth-dockRect.width))
          const y=Math.max(0,Math.min(point.y,innerHeight-dockRect.height))
          Object.assign(dock.style,{left:x+'px',top:y+'px',right:'auto',bottom:'auto'})
          const below=y+dockRect.height+8, up=y>innerHeight-below
          const right=Math.max(12,Math.min(innerWidth-x-dockRect.width,innerWidth-377))
          Object.assign(get('panel').style,{right:right+'px',top:up?'auto':below+'px',
            bottom:up?(innerHeight-y+8)+'px':'auto',maxHeight:Math.max(80,(up?y-8:innerHeight-below)-12)+'px'})
          return
        }
        const composer=document.querySelector('[data-composer-card],[data-composer-seat],[data-slot="conversation.composer"]')?.getBoundingClientRect()
        const overlap=composer && composer.right>innerWidth-dockRect.width-25 && composer.bottom>innerHeight-65
        const bottom=overlap ? Math.min(innerHeight-65,Math.max(12,innerHeight-composer.top+8)) : 12
        dock.style.bottom=bottom+'px'
        const dockNow=dock.getBoundingClientRect()
        const panelBottom=Math.max(12,innerHeight-dockNow.top+8)
        get('panel').style.bottom=panelBottom+'px'
        get('panel').style.maxHeight=Math.max(120,innerHeight-panelBottom-12)+'px'
      }
      function panel(open, restoreFocus) {
        position()
        if(!open){
          get('words').type='password'
          get('reveal').textContent='显示'
          get('reveal').setAttribute('aria-pressed','false')
        }
        const wasOpen=!get('panel').hidden
        get('panel').hidden=!open
        get('open').setAttribute('aria-expanded',String(open))
        if(!open&&restoreFocus&&wasOpen)get('open').focus()
      }
      function ensureVisibleFocus(previous) {
        let a=ui.activeElement
        if(!a&&previous)a=previous
        if(!a)return
        if(a.hidden||a.closest('[hidden]')||!a.getClientRects().length){
          const st=get('start')
          const target=(!get('panel').hidden&&!st.hidden&&!st.disabled)?st:get('open')
          target.focus()
        }
      }
      function refresh() {
        get('shareBrowser').disabled=flags.right
        if(flags.right)get('shareBrowser').checked=false
        const previousFocus=ui.activeElement
        const state=session?.state || 'idle'
        const active=state==='live'||state==='paused'||state==='frozen'||state==='pausing'
        host.dataset.state=state
        get('dock').dataset.state=state
        get('label').textContent={idle:'主播模式',opening:'正在打开',live:'同步中',pausing:'遮屏中…',paused:'已遮屏',frozen:'已定格'}[state]
        get('quick').hidden=state!=='live'&&state!=='frozen'
        get('freeze').hidden=state!=='live'
        get('end').hidden=get('front').hidden=!active
        get('status').dataset.error=String(!!error)
        get('status').textContent=error || note || ({idle:'只开一个只读窗口。你在这里继续操作，观众看到处理后的 DSH。',opening:'正在打开独立窗口…',live:'在 OBS 或会议软件中，只共享「DSH · 观众窗口」。',pausing:'正在遮屏观众画面…',paused:'已暂停同步。检查选项后再恢复。',frozen:'画面已定格，观众仍看到最后一帧。修改选项会进入遮屏，恢复会发送当前画面。'})[state]
        renderGuard()
        position()
        get('start').disabled=state==='opening'||state==='pausing'
        get('start').textContent={idle:'打开观众窗口',opening:'正在打开…',live:'立即遮屏',pausing:'遮屏中…',paused:'恢复同步',frozen:'恢复当前画面'}[state]
        const liveText={live:'主播模式：同步中',pausing:'主播模式：正在遮屏',paused:'主播模式：已遮屏',frozen:'主播模式：已定格'}[state]||''
        if(get('liveStatus').textContent!==liveText)get('liveStatus').textContent=liveText
        ensureVisibleFocus(previousFocus)
      }
      function request(s, action, frame) {
        const revision=(action==='status'||action==='front')?s.revision:++s.revision
        const run=async()=>{
          const response=await fetch('/streamer-mode/viewer',{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json','X-Streamer':'2'},body:JSON.stringify({action,id:s.id,frame,revision}),keepalive:action==='close'})
          if(!response.ok) throw Error(String(response.status))
          let data=null
          try{data=await response.json()}catch{}
          if(s===session&&data&&typeof data.hotkey==='boolean')setHotkey(data.hotkey)
          return data&&typeof data==='object'?data:{}
        }
        const p=s.chain.then(run,run)
        s.chain=p.catch(()=>{})
        return p
      }
      function hostPaused(s) {
        if(s!==session||s.state==='opening'||s.state==='paused')return
        clearDelayState()
        moved.clear()
        s.state='paused'
        s.last=null
        cssDirty=true
        dirty=true
        resumePending=false
        forceNext=false
        s.resumeAwaiting=false
        refresh()
      }
      function updateDelayUI() {
        host.dataset.delayQueue=String(pending.length)
        host.dataset.delayQueueMax=String(MAX_DELAY_ITEMS)
        host.dataset.delayDeferred=deferred?'true':'false'
        get('delayState').textContent='延迟队列 '+pending.length+'/'+MAX_DELAY_ITEMS+(deferred?' · 待入队 1':'')+(delaySec?' · 延迟 '+delaySec+' 秒':'')
      }
      let browserFrame, browserRequest
      async function pollBrowser() {
        if(session?.state!=='live'||flags.right||!get('shareBrowser').checked||browserRequest)return
        const element=visibleBrowser()
        if(!element){
          if(browserFrame){browserFrame=null;mark()}
          return
        }
        const request=browserRequest={}
        let snapshot
        try {snapshot=await browserSnapshot(element)}
        catch {snapshot={text:'网页暂时无法同步，正在重试…'}}
        if(request!==browserRequest)return
        browserRequest=null
        if(element!==visibleBrowser()||session?.state!=='live')return
        if(browserFrame?.element===element && browserFrame.src===snapshot.src && browserFrame.text===snapshot.text)return
        browserFrame={element,...snapshot}
        mark()
      }
      function clearDelayState() {
        browserFrame=browserRequest=null
        pending.length=0
        pendingChars=0
        deferred=null
        if(pendingTimer){clearTimeout(pendingTimer);pendingTimer=null}
        updateDelayUI()
      }
      function estimateChars(frame) {
        return (frame.markup?frame.markup.length:0)+(frame.css?frame.css.length:0)+(frame.scrollOnly?JSON.stringify(frame.scrollOnly).length:0)+200
      }
      function deferredPlacement() {
        if(!deferred)return
        if(pending.length>=MAX_DELAY_ITEMS)return
        if(pending.length&&pendingChars+deferred.chars>MAX_DELAY_CHARS)return
        const d=deferred
        deferred=null
        pending.push(d)
        pendingChars+=d.chars
        for(let i=pending.length-1;i>0&&pending[i].due<pending[i-1].due;i--){const t=pending[i];pending[i]=pending[i-1];pending[i-1]=t}
        updateDelayUI()
      }
      function enqueueDelayed(frame, urgent) {
        if(!session||session.state!=='live')return
        const itemKind=frame.cover?'cover':frame.markup?'full':(Array.isArray(frame.scrollOnly)&&frame.scrollOnly.length?'scroll':'pointer')
        const item={frame,due:performance.now()+(urgent?0:delaySec*1000),chars:estimateChars(frame),kind:itemKind}
        if(urgent){
          pending.unshift(item)
          pendingChars+=item.chars
          while(pending.length>MAX_DELAY_ITEMS){const dropped=pending.pop();pendingChars-=dropped.chars}
          updateDelayUI();pumpDelayed();return
        }
        if(pending.length<MAX_DELAY_ITEMS&&(pending.length===0||pendingChars+item.chars<=MAX_DELAY_CHARS)){
          pending.push(item);pendingChars+=item.chars
        } else {
          if(item.kind==='pointer'&&deferred&&deferred.kind!=='pointer'){
            if(deferred.kind!=='cover')deferred.frame.pointer=item.frame.pointer
            return
          }
          if(deferred&&deferred.kind==='pointer'&&item.kind!=='pointer'&&deferred.frame.pointer&&!item.frame.pointer)item.frame.pointer=deferred.frame.pointer
          if(deferred&&deferred.kind==='cover'&&item.kind!=='cover')return
          deferred=item
        }
        updateDelayUI();pumpDelayed()
      }
      function queuePointerFrame(frame) {
        const last=pending[pending.length-1]
        if(last&&last.kind==='pointer'){
          pendingChars-=last.chars
          last.frame=frame
          last.chars=estimateChars(frame)
          last.due=performance.now()+delaySec*1000
          pendingChars+=last.chars
          updateDelayUI();pumpDelayed();return
        }
        enqueueDelayed(frame,false)
      }
      function pumpDelayed() {
        if(sending)return
        const s=session
        if(!s||s.state!=='live')return
        if(pendingTimer){clearTimeout(pendingTimer);pendingTimer=null}
        if(!pending.length)deferredPlacement()
        if(!pending.length){updateDelayUI();return}
        const wait=pending[0].due-performance.now()
        if(wait>0){pendingTimer=setTimeout(()=>{pendingTimer=null;pumpDelayed()},Math.ceil(wait));return}
        const item=pending.shift()
        pendingChars-=item.chars
        deferredPlacement()
        updateDelayUI()
        const frame=item.frame
        if(resumePending){frame.resume=true;resumePending=false}
        const isResume=frame.resume===true
        sending=true
        const epoch=s.resumeEpoch||0
        request(s,'show',frame).then(data=>{
          if(s!==session)return
          sending=false
          if(data&&data.paused===true&&(s.resumeEpoch||0)===epoch){hostPaused(s);return}
          if(isResume)s.resumeAwaiting=false
          if(s.state==='live')pumpDelayed()
        }).catch(e=>{
          if(s!==session)return
          sending=false
          failed(s,e)
        })
      }
      function timerText(ms) {
        const t=Math.max(0,Math.floor(ms/1000)), h=Math.floor(t/3600), m=Math.floor(t%3600/60), s=t%60
        return (h?h+':':'')+String(m).padStart(2,'0')+':'+String(s).padStart(2,'0')
      }
      function renderTimer() {get('timer').textContent=timerText(Date.now()-timerStart)}
      function startTimer() {
        if(timerTick){clearInterval(timerTick);timerTick=null}
        timerStart=Date.now()
        get('timer').hidden=false
        renderTimer()
        timerTick=setInterval(renderTimer,500)
      }
      function stopTimer() {
        if(timerTick){clearInterval(timerTick);timerTick=null}
        get('timer').hidden=true
        get('timer').textContent='00:00'
      }
      function updateHitsDisplay() {
        get('hits').textContent='当前命中 '+lastHits+' 处 · 累计 '+totalHits+' 处'
        host.dataset.hits=String(lastHits)
        host.dataset.hitsTotal=String(totalHits)
      }
      function renderHotkey() {
        const el=get('hotkeyNote')
        el.textContent=hotkey===true?'全局快捷键 Ctrl + Shift + B 已启用：由观众窗口统一遮屏。':hotkey===false?'系统热键未注册，页面内 Ctrl+Shift+B 仍可用。':'全局快捷键 Ctrl + Shift + B：打开观众窗口后检测。'
        el.dataset.state=hotkey===true?'true':hotkey===false?'false':''
        host.dataset.hotkey=hotkey===true?'true':hotkey===false?'false':''
      }
      function setHotkey(v) {
        if(typeof v!=='boolean')return
        if(hotkey===v)return
        hotkey=v
        renderHotkey()
      }
      function flushPointer() {
        pointerTimer=null
        const s=session
        if(!s||s.state!=='live')return
        if(pointer&&lastPointerSent&&pointer[0]===lastPointerSent[0]&&pointer[1]===lastPointerSent[1])return
        if(!pointer&&!lastPointerSent)return
        const f={markup:'',w:innerWidth,h:innerHeight,scrollOnly:[],presentation:presentation(),sessionKey:sessionKey}
        if(pointer){f.pointer=pointer.slice();lastPointerSent=pointer.slice()}
        else f.pointer=null
        if(delaySec>0)queuePointerFrame(f)
        else void sendPointerFrame(s,f)
      }
      async function sendPointerFrame(s,f) {
        const epoch=s.resumeEpoch||0
        try{
          const data=await request(s,'show',f)
          if(s!==session||(s.resumeEpoch||0)!==epoch)return
          if(data&&data.paused===true)hostPaused(s)
        }catch(e){if(s===session)failed(s,e)}
      }
      function schedule() {
        if(syncTimer||busy||session?.state!=='live')return
        const wait=dirty?Math.max(12,nextFull-performance.now()):16
        syncTimer=setTimeout(()=>{syncTimer=null;sync()},wait)
      }
      function mark() {dirty=true;schedule()}
      function onScroll(e) {
        if(e.composedPath?.().includes(host))return
        if(session?.state!=='live'||hiddenTarget(e.target))return
        if(!session.slots?.has(e.target))return mark()
        if(delaySec>0)return mark()
        moved.add(e.target);schedule()
      }
      function currentWords() {
        const manual=get('words').value.split(/[,，、]/).map(w=>w.trim()).filter(Boolean)
        return [...new Set([...manual,...tempWords])].sort((a,b)=>b.length-a.length)
      }
      function renderTempWords() {
        const box=get('tempWords')
        box.replaceChildren()
        get('clearTemp').disabled=!tempWords.length
        if(!tempWords.length){box.textContent='尚未临时隐藏文字。';return}
        tempWords.forEach((word,i)=>{
          const chip=document.createElement('span');chip.className='chip'
          const label=document.createElement('span');label.textContent=word.length>40?word.slice(0,40)+'…':word
          const btn=document.createElement('button');btn.type='button';btn.textContent='×';btn.setAttribute('aria-label','取消临时隐藏 '+word)
          btn.onclick=()=>{
            tempWords=tempWords.filter((_,j)=>j!==i)
            renderTempWords()
            note='已取消一段临时隐藏。'
            optionsChanged(true)
          }
          chip.append(label,btn);box.append(chip)
        })
      }
      function readSelection() {
        try{return String(window.getSelection?window.getSelection():'')}catch{return ''}
      }
      function hideSelectedText() {
        let sel=readSelection().trim()
        if(!sel)sel=selectionMemo.trim()
        selectionMemo=''
        if(!sel){note='请先在会话中选中要隐藏的文字。';refresh();return}
        sel=sel.replace(/\u200b/g,'')
        const parts=new Set([sel])
        for(const line of sel.split(/\r?\n/)){const t=line.trim();if(t)parts.add(t)}
        let added=0
        for(const p of parts){if(p&&!tempWords.includes(p)){tempWords.push(p);added++}}
        if(!added){note='所选文字已在临时隐藏列表中。';refresh();return}
        renderTempWords()
        note='已临时隐藏所选文字（'+added+' 段），仅本次有效。'
        optionsChanged(true)
      }
      async function sync() {
        const s=session
        if(!s||s.state!=='live'||busy||(!dirty&&!moved.size))return
        if(checkGuard()){maskGuard();return}
        busy=true
        try {
          if(!dirty){
            const scrollOnly=Array.from(moved,el=>[s.slots.get(el),el.scrollLeft,el.scrollTop,Number(el.scrollTop>0&&el.scrollHeight-el.clientHeight-el.scrollTop<2)])
            moved.clear()
            s.last=null
            const f={markup:'',w:innerWidth,h:innerHeight,scrollOnly,presentation:presentation(),sessionKey:sessionKey}
            if(pointer)f.pointer=pointer.slice()
            const isResume=resumePending
            if(isResume){f.resume=true;resumePending=false}
            const epoch=s.resumeEpoch||0
            const data=await request(s,'show',f)
            if(s!==session)return
            if((s.resumeEpoch||0)!==epoch)return
            if(isResume)s.resumeAwaiting=false
            if(data&&data.paused===true)hostPaused(s)
            return
          }
          trackSession()
          dirty=false;moved.clear()
          const started=performance.now()
          const slots=new WeakMap()
          const frame=capture({...flags,shareBrowser:get('shareBrowser').checked},currentWords(),slots,browserFrame)
          s.slots=slots
          const elapsed=performance.now()-started
          nextFull=performance.now()+Math.min(160,Math.max(22,elapsed*3))
          const pstr=JSON.stringify(presentation())
          const isResume=resumePending
          const isCover=!!frame.cover
          if(!isResume&&!forceNext && frame.markup && frame.markup===s.last && !cssDirty && frame.w===s.w && frame.h===s.h && JSON.stringify([frame.htmlAttrs,frame.bodyAttrs])===s.attrs && pstr===s.pres && sessionKey===s.key){forceNext=false;return}
          if(cssDirty&&!frame.cover){frame.css=readStyles();cssDirty=false}
          s.last=frame.markup;s.w=frame.w;s.h=frame.h;s.attrs=JSON.stringify([frame.htmlAttrs,frame.bodyAttrs]);s.pres=pstr;s.key=sessionKey
          lastHits=frame.hits||0
          if(lastHits)totalHits+=lastHits
          updateHitsDisplay()
          frame.presentation=presentation()
          frame.sessionKey=sessionKey
          if(pointer){frame.pointer=pointer.slice();lastPointerSent=pointer.slice()}
          if(isResume){frame.resume=true;resumePending=false}
          if(isCover)clearDelayState()
          if(delaySec>0&&!isCover){
            enqueueDelayed(frame,isResume)
          }else{
            const epoch=s.resumeEpoch||0
            const data=await request(s,'show',frame)
            if(s!==session)return
            if((s.resumeEpoch||0)!==epoch)return
            if(isResume)s.resumeAwaiting=false
            if(data&&data.paused===true)hostPaused(s)
          }
          forceNext=false
        } catch(e){failed(s,e)}
        finally {if(s===session){busy=false;if(dirty||moved.size)schedule()}}
      }
      async function start() {
        if(session)return
        trackSession()
        const s=session={id:crypto.randomUUID(),state:'opening',revision:0,chain:Promise.resolve(),bound:get('guard').checked?currentSession():undefined,slots:undefined,last:null,w:undefined,h:undefined,attrs:undefined,pres:undefined,key:undefined,resumeEpoch:0,resumeAwaiting:false}
        error='';note='';hotkey=null;renderHotkey();totalHits=0;lastHits=0;updateHitsDisplay();resumePending=false;forceNext=false;dirty=true
        refresh()
        try {
          const opened=await request(s,'open')
          if(s!==session){await request(s,'close').catch(()=>{});return}
          s.state='live';cssDirty=true;startTimer();refresh();panel(false,true)
          if(opened&&opened.paused===true){hostPaused(s);return}
          if(typeof opened?.hotkey!=='boolean'){
            await pollStatus(s)
            if(s!==session)return
            if(s.state==='paused')return
          }
          if(checkGuard()){maskGuard();return}
          if(s.pauseOnOpen){s.pauseOnOpen=false;await pause();return}
          mark();await sync()
        } catch(e){failed(s,e)}
      }
      async function pollStatus(s) {
        s=s||session
        if(!s||s.state==='opening'||statusPending)return
        statusPending=true
        const epoch=s.resumeEpoch||0
        try{
          const data=await request(s,'status')
          if(s!==session)return
          if(data&&data.paused===true&&(s.resumeEpoch||0)===epoch&&!s.resumeAwaiting)hostPaused(s)
        }catch(e){if(s===session)failed(s,e)}
        finally{
          statusPending=false
          if(statusAgain){statusAgain=false;pollStatus()}
        }
      }
      function requestStatusPoll(){
        if(statusPending){statusAgain=true;return}
        pollStatus()
      }
      function pollAfterHotkey(){
        setTimeout(()=>{if(session)requestStatusPoll()},80)
        setTimeout(()=>{if(session)requestStatusPoll()},400)
      }
      async function pause() {
        const s=session
        if(!s)return
        if(s.state==='opening'){s.pauseOnOpen=true;return}
        if(s.state==='pausing'||s.state==='paused')return
        if(s.state!=='live'&&s.state!=='frozen')return
        const prev=s.state
        clearDelayState()
        resumePending=false;forceNext=false;s.resumeAwaiting=false
        moved.clear()
        s.state='pausing';s.last=null;cssDirty=true;dirty=true
        refresh()
        try {
          const epoch=s.resumeEpoch||0
          const data=await request(s,'pause',{presentation:presentation()})
          if(s!==session)return
          if((s.resumeEpoch||0)!==epoch)return
          if((data&&data.paused===true)||s.state==='paused'){
            s.state='paused'
          } else {
            s.state=prev
            note='遮屏未确认：宿主没有返回 paused:true。'
          }
          refresh()
          if(s.state==='live'){mark();sync()}
        } catch(e){failed(s,e)}
      }
      function freeze() {
        const s=session
        if(s?.state!=='live')return
        clearDelayState()
        resumePending=false;forceNext=false;s.resumeAwaiting=false
        moved.clear()
        s.state='frozen';s.last=null;cssDirty=true;dirty=true
        refresh()
      }
      function resume() {
        const s=session
        if(!s||(s.state!=='paused'&&s.state!=='frozen'))return
        clearDelayState()
        s.resumeEpoch=(s.resumeEpoch||0)+1
        cssDirty=true;s.state='live';s.last=null;dirty=true
        note='';error=''
        s.resumeAwaiting=true
        resumePending=true;forceNext=true
        bindGuard()
        mark();refresh();panel(false,true);sync()
      }
      function stop() {
        get('shareBrowser').checked=false
        const s=session
        session=null
        clearDelayState()
        if(syncTimer){clearTimeout(syncTimer);syncTimer=null}
        if(pointerTimer){clearTimeout(pointerTimer);pointerTimer=null}
        moved.clear()
        nextFull=0
        busy=false;sending=false;resumePending=false;forceNext=false
        stopTimer()
        hotkey=null;renderHotkey()
        lastPointerSent=null
        if(s)request(s,'close').catch(()=>{})
        error='';note='';refresh()
      }
      function failed(s,e) {
        if(s!==session)return
        stop()
        if(e&&e.message==='410')return
        error=({'403':'桌面服务拒绝请求。请从本机 DSH 主窗口打开主播模式。','405':'桌面版还在运行旧插件。请完全退出 DSH 后重新启动。','404':'当前 DSH 未加载观众窗口服务，请重启桌面版。','409':'已有观众窗口。请关闭旧窗口后再试。','413':'本次会话过大，已停止展示。'})[e&&e.message] || '观众窗口连接中断。请重新打开。错误 '+(e&&e.message?e.message:'')
        refresh();panel(true)
      }
      function optionsChanged(privacy) {
        clearDelayState()
        if(session?.state==='frozen'){pause();return}
        if(session?.state==='live'&&checkGuard()){maskGuard();return}
        if(privacy)forceNext=true
        mark();refresh();sync()
      }
      function syncViewControls() {
        get('fontScale').value=String(view.fontScale)
        get('ratio').value=view.ratio
        get('spotlight').checked=!!view.spotlight
        get('pen').checked=!!view.pen
        get('coverText').value=view.coverText
        get('coverColor').value=view.coverColor
        get('delay').value=String(delaySec)
      }
      function readViewControls() {
        view={fontScale:allowedFont(get('fontScale').value),ratio:allowedRatio(get('ratio').value),pen:get('pen').checked,spotlight:get('spotlight').checked,coverText:normalizeText(get('coverText').value),coverColor:normalizeColor(get('coverColor').value,view.coverColor)}
        delaySec=allowedDelay(get('delay').value)
      }
      function refreshPausedCover() {
        const s=session
        if(!s||s.state!=='paused')return
        request(s,'pause',{presentation:presentation()}).then(data=>{
          if(s!==session)return
        }).catch(e=>{if(s===session)failed(s,e)})
      }
      function viewChanged() {
        readViewControls()
        persistAll()
        updateDelayUI()
        if(session?.state==='paused')refreshPausedCover()
        optionsChanged(false)
      }
      function renderScenes() {
        const sel=get('scenes')
        const cur=activeScene||''
        sel.replaceChildren()
        const ph=document.createElement('option');ph.value='';ph.textContent='选择自定义场景…';sel.append(ph)
        for(const sc of scenes){const o=document.createElement('option');o.value=sc.name;o.textContent=sc.name;sel.append(o)}
        sel.value=scenes.some(sc=>sc.name===cur)?cur:''
        get('deleteScene').disabled=!sel.value
      }
      function renderPresetState() {
        const modified=Object.keys(overrides).length>0
        get('presetLive').setAttribute('aria-pressed',String(!activeScene&&presetName==='live'))
        get('presetReport').setAttribute('aria-pressed',String(!activeScene&&presetName==='report'))
        const labels={original:'恢复默认',live:'直播编程',report:'工作汇报'}
        const base=activeScene?('场景「'+activeScene+'」'):(labels[presetName]||'恢复默认')
        get('presetState').textContent='当前：'+base+(modified?'（已手动调整）':'')
        host.dataset.preset=presetName
        host.dataset.presetModified=modified?'true':'false'
      }
      function applyPreset(name) {
        if(!presets[name])return
        presetName=name;activeScene=null
        const target=presets[name]
        for(const id of Object.keys(flags))if(!(id in overrides)){flags[id]=target[id];get(id).checked=flags[id]}
        if(!('guard' in overrides)){
          const changed=get('guard').checked!==target.guard
          get('guard').checked=target.guard
          if(changed)bindGuard()
        }
        persistAll()
        renderScenes();renderPresetState()
        optionsChanged(true)
      }
      function applyScene(name) {
        const sc=scenes.find(x=>x.name===name)
        if(!sc)return
        overrides={}
        for(const [id] of controls){flags[id]=sc.flags[id];get(id).checked=flags[id]}
        get('guard').checked=!!sc.guard
        view={...defaultView,...sanitizePresentation(sc.presentation)}
        delaySec=allowedDelay(sc.delay)
        syncViewControls()
        presetName='scene:'+name;activeScene=name
        bindGuard()
        persistAll()
        get('scenes').value=name
        renderPresetState()
        note='已切换到场景「'+name+'」。'
        optionsChanged(true)
      }
      function saveScene() {
        const name=(get('sceneName').value||'').trim().replace(/\s+/g,' ')
        if(!name){note='请输入场景名称。';refresh();get('sceneName').focus();return}
        const idx=scenes.findIndex(x=>x.name===name)
        if(idx<0&&scenes.length>=30){note='最多保存 30 个场景。';refresh();return}
        const scene={name,flags:{...flags},guard:get('guard').checked,presentation:presentation(),delay:delaySec}
        if(idx>=0)scenes[idx]=scene;else scenes.push(scene)
        overrides={}
        presetName='scene:'+name;activeScene=name
        get('sceneName').value=''
        persistAll()
        renderScenes();get('scenes').value=name;renderPresetState()
        note='已保存并切换到场景「'+name+'」。'
        refresh()
      }
      function deleteScene() {
        const name=get('scenes').value
        if(!name||!scenes.some(x=>x.name===name)){note='请先选择要删除的自定义场景。';refresh();return}
        scenes=scenes.filter(x=>x.name!==name)
        if(activeScene===name){
          overrides={}
          presetName='original';activeScene=null
          const target=presets.original
          for(const id of Object.keys(flags)){flags[id]=target[id];get(id).checked=flags[id]}
          get('guard').checked=target.guard
          note='已删除场景「'+name+'」，已恢复默认设置。'
          persistAll();renderScenes();renderPresetState();optionsChanged(true)
        } else {
          note='已删除场景「'+name+'」。'
          persistAll();renderScenes();renderPresetState();refresh()
        }
      }
      function runPreflight() {
        const sid=currentSession()
        const lines=[];let warnings=0
        const warn=t=>{warnings++;lines.push('⚠ '+t)}
        const ok=t=>lines.push('✓ '+t)
        if(sid===false)warn('检测到多个可见会话，请先遮屏并只保留一个主会话。')
        else if(!sid){if(get('guard').checked)warn('未识别当前会话，切换时无法自动遮屏。');else lines.push('· 未识别当前会话（自动遮屏未开启）。')}
        else ok('已唯一识别当前会话。')
        const hiddenLabels=controls.filter(([id])=>flags[id]).map(([,label])=>label)
        ok('已隐藏 '+hiddenLabels.length+' 类区域'+(hiddenLabels.length?'：'+hiddenLabels.join('、'):'')+'。')
        if(flags.secrets)ok('常见密钥、邮箱、手机号和路径会自动替换。');else warn('未开启常见敏感字段替换，可能直接显示密钥或路径。')
        const wc=currentWords().length
        lines.push(wc?'✓ 额外屏蔽词 '+wc+' 条（含临时隐藏 '+tempWords.length+' 条）。':'· 未设置额外屏蔽词。')
        if(get('guard').checked)ok('切换会话自动遮屏已开启。');else lines.push('· 未开启切换会话自动遮屏。')
        let probe=null
        try{probe=capture(flags,currentWords(),new WeakMap())}catch(e){probe=null}
        if(probe&&probe.cover==='等待返回 DSH 会话')warn('未找到可采集的会话内容，请确认当前在 DSH 会话页。')
        else if(probe){if(probe.hits)ok('当前画面已自动遮蔽 '+probe.hits+' 处敏感内容。');else ok('当前画面未命中敏感词。')}
        if(hotkey===true)ok('全局快捷键 Ctrl + Shift + B 已注册。')
        else if(hotkey===false)lines.push('· 系统热键未注册，页面内 Ctrl+Shift+B 仍可用。')
        else lines.push('· 全局快捷键尚未检测（打开观众窗口后确认）。')
        if(session)lines.push(session.state==='live'?'· 观众窗口同步中。':session.state==='paused'?'· 观众窗口已遮屏。':'· 观众窗口已打开。')
        else lines.push('· 观众窗口尚未打开。')
        lines.push(warnings?'结论：有 '+warnings+' 项需要确认，暂不建议开播。':'结论：可以开播。')
        const box=get('preflightResult')
        box.textContent=lines.join('\n')
        box.dataset.result=warnings?'warn':'ok'
        host.dataset.preflight=warnings?'warn':'ok'
        host.dataset.preflightWarnings=String(warnings)
      }
      const storedScenes=readStore(scenesKey)
      if(Array.isArray(storedScenes)){
        const seen=new Set()
        for(const raw of storedScenes){
          if(!raw||typeof raw!=='object')continue
          const name=typeof raw.name==='string'?raw.name.trim().replace(/\s+/g,' ').slice(0,24):''
          if(!name||seen.has(name))continue
          const f={}
          for(const [id,,def] of controls)f[id]=raw.flags&&typeof raw.flags[id]==='boolean'?raw.flags[id]:def
          scenes.push({name,flags:f,guard:typeof raw.guard==='boolean'?raw.guard:false,presentation:sanitizePresentation(raw.presentation),delay:allowedDelay(raw.delay)})
          seen.add(name)
          if(scenes.length>=30)break
        }
      } else if(storedScenes!=null) showStorageWarning('无法读取本机设置，已使用默认值（场景列表格式无效）。')

      const storedView=readStore(viewKey)
      let hasStoredView=false
      if(storedView&&typeof storedView==='object'&&!Array.isArray(storedView)){view=sanitizePresentation(storedView);delaySec=allowedDelay(storedView.delay);hasStoredView=true}
      else if(storedView!=null)showStorageWarning('无法读取本机设置，观众画面设置格式无效。')

      const storedPrefs=readStore(prefsKey)
      if(storedPrefs&&typeof storedPrefs==='object'&&!Array.isArray(storedPrefs)){
        if(typeof storedPrefs.preset!=='string'||!storedPrefs.overrides||typeof storedPrefs.overrides!=='object'||Array.isArray(storedPrefs.overrides))showStorageWarning('无法读取本机设置，请核对隐藏项。')
        if(storedPrefs.preset==='original'||storedPrefs.preset==='live'||storedPrefs.preset==='report')presetName=storedPrefs.preset
        else if(typeof storedPrefs.preset==='string'&&storedPrefs.preset.startsWith('scene:')){
          const nm=storedPrefs.preset.slice(6)
          if(scenes.some(x=>x.name===nm)){
            presetName='scene:'+nm
            if(!hasStoredView){const sc=scenes.find(x=>x.name===nm);view=sanitizePresentation(sc.presentation);delaySec=sc.delay}
          }
        }
        if(storedPrefs.overrides&&typeof storedPrefs.overrides==='object')for(const id of preferenceKeys)if(typeof storedPrefs.overrides[id]==='boolean')overrides[id]=storedPrefs.overrides[id]
      } else if(storedPrefs!=null) showStorageWarning('无法读取本机设置，已使用默认值（偏好格式无效）。')

      activeScene=presetName.startsWith('scene:')?presetName.slice(6):null
      if(activeScene&&!scenes.some(x=>x.name===activeScene)){activeScene=null;presetName='original'}
      const activeBase=activeScene?scenes.find(x=>x.name===activeScene):null
      const baseFlags=activeBase?activeBase.flags:presets[presetName]
      for(const [id] of controls)get(id).checked=flags[id]=overrides[id]??baseFlags[id]
      const baseGuard=activeBase?activeBase.guard:presets[presetName].guard
      get('guard').checked=overrides.guard??baseGuard
      syncViewControls()
      renderScenes()
      renderPresetState()
      renderTempWords()
      updateHitsDisplay()
      renderHotkey()
      updateDelayUI()
      const initialSession=currentSession()
      knownSession=initialSession&&initialSession!==false?initialSession:null

      const listeners=new AbortController()
      const handle=get('open')
      handle.title='单击打开或关闭控制台，按住拖动调整位置'
      let drag=null, dragged=false
      handle.onpointerdown=e=>{
        if(e.button!==0||!e.isPrimary)return
        const rect=get('dock').getBoundingClientRect()
        dragged=false
        drag={id:e.pointerId,x:e.clientX,y:e.clientY,left:rect.left,top:rect.top}
        handle.setPointerCapture(e.pointerId)
      }
      handle.onpointermove=e=>{
        if(drag?.id!==e.pointerId)return
        const dx=e.clientX-drag.x,dy=e.clientY-drag.y
        if(!dragged&&Math.hypot(dx,dy)<5)return
        dragged=true
        point={x:drag.left+dx,y:drag.top+dy}
        position()
      }
      handle.onpointerup=handle.onlostpointercapture=handle.onpointercancel=e=>{
        if(drag?.id!==e.pointerId)return
        drag=null
        if(!dragged)return
        const {left:x,top:y}=get('dock').getBoundingClientRect()
        point={x,y}
        try {localStorage.setItem(dockKey,JSON.stringify(point))} catch {}
      }
      handle.addEventListener('click',e=>{
        if(dragged&&e.detail){e.stopImmediatePropagation();dragged=false}
      },{capture:true,signal:listeners.signal})
      const opts={signal:listeners.signal,capture:true}
      document.addEventListener('pointerdown',e=>{if(!e.composedPath().includes(host))panel(false)},opts)
      window.addEventListener('keydown',e=>{
        if(e.ctrlKey&&e.shiftKey&&e.code==='KeyB'&&!e.isComposing){
          if(!session)return
          if(hotkey===true){
            e.preventDefault();e.stopImmediatePropagation()
            pollAfterHotkey();return
          }
          e.preventDefault();e.stopImmediatePropagation()
          if(e.repeat)return
          pause();return
        }
        if(e.key==='Escape'&&!get('panel').hidden){e.preventDefault();e.stopImmediatePropagation();panel(false,true)}
      },opts)
      window.addEventListener('scroll',onScroll,opts)
      window.addEventListener('resize',()=>{mark();position()},opts)
      for(const event of ['input','load'])window.addEventListener(event,e=>{
        if(e.composedPath().includes(host))return
        if(!hiddenTarget(e.target))mark()
      },opts)
      window.addEventListener('pagehide',stop,opts)
      window.addEventListener('pointermove',e=>{
        if(e.composedPath?.().includes(host))return
        const x=Math.round(e.clientX),y=Math.round(e.clientY)
        if(!Number.isFinite(x)||!Number.isFinite(y))return
        pointer=[x,y]
        if(session?.state==='live'&&!pointerTimer)pointerTimer=setTimeout(flushPointer,80)
      },opts)
      document.documentElement.addEventListener('mouseleave',()=>{
        pointer=null
        if(session?.state==='live'&&!pointerTimer)pointerTimer=setTimeout(flushPointer,80)
      },opts)

      get('start').onclick=()=>{
        if(!session)return start()
        if(session.state==='live')return pause()
        if(session.state==='paused'||session.state==='frozen')return resume()
      }
      get('end').onclick=()=>stop()
      get('front').onclick=()=>{const s=session;if(s)request(s,'front').catch(e=>failed(s,e))}
      get('freeze').onclick=freeze
      get('quick').onclick=()=>pause()
      get('open').onclick=()=>panel(get('panel').hidden)
      get('close').onclick=()=>panel(false,true)
      get('retrySave').onclick=()=>{if(persistAll()){note='本机设置已保存。';refresh()}}
      get('presetLive').onclick=()=>applyPreset('live')
      get('presetReport').onclick=()=>applyPreset('report')
      get('reset').onclick=()=>{overrides={};applyPreset('original')}
      get('shareBrowser').onchange=()=>optionsChanged(true)
      get('flags').onchange=e=>{
        const id=e.target.id
        if(!preferenceKeys.has(id))return
        flags[id]=e.target.checked
        overrides[id]=e.target.checked
        persistAll()
        renderPresetState()
        optionsChanged(true)
      }
      get('guard').onchange=()=>{
        overrides.guard=get('guard').checked
        persistAll()
        note='';bindGuard();renderPresetState();optionsChanged(true)
      }
      get('reveal').onclick=()=>{
        const show=get('words').type==='password'
        get('words').type=show?'text':'password'
        get('reveal').textContent=show?'隐藏':'显示'
        get('reveal').setAttribute('aria-pressed',String(show))
      }
      get('words').oninput=()=>{clearDelayState();pause();mark()}
      get('hideSelection').onclick=hideSelectedText
      get('hideSelection').addEventListener('pointerdown',()=>{const t=readSelection();if(t.trim())selectionMemo=t},{signal:listeners.signal,capture:true})
      get('hideSelection').addEventListener('mousedown',e=>e.preventDefault(),{signal:listeners.signal,capture:true})
      get('clearTemp').onclick=()=>{
        if(!tempWords.length)return
        tempWords=[];renderTempWords();note='已清除临时隐藏文字。';optionsChanged(true)
      }
      get('preflight').onclick=runPreflight
      get('saveScene').onclick=saveScene
      get('deleteScene').onclick=deleteScene
      get('scenes').onchange=()=>{
        const v=get('scenes').value
        get('deleteScene').disabled=!v
        if(v)applyScene(v)
      }
      get('sceneName').onkeydown=e=>{if(e.key==='Enter'){e.preventDefault();saveScene()}}
      for(const id of ['fontScale','ratio','spotlight','pen','coverColor','delay'])get(id).onchange=viewChanged
      get('coverText').oninput=viewChanged
      get('coverColor').oninput=viewChanged

      function hiddenTarget(node) {
        return flags.draft && (node?.nodeType===3?node.parentElement:node)?.closest?.('[data-conversation-region="composer"],[data-slot="conversation.composer"],[data-composer-seat],[data-composer-card],[data-composer-input]')
      }
      const resize=new ResizeObserver(position)
      const observed=new WeakSet()
      function watchComposer(){
        const seat=document.querySelector('[data-composer-card],[data-composer-seat],[data-slot="conversation.composer"]')
        if(seat&&!observed.has(seat)){observed.add(seat);resize.observe(seat)}
      }
      watchComposer()
      const observer=new MutationObserver(records=>{
        if(records.some(r=>r.type==='childList'&&Array.from(r.addedNodes).some(n=>n.nodeType===1)))watchComposer()
        const light=records.filter(r=>r.target!==host&&!host.contains(r.target))
        if(!light.length)return
        if(light.some(r=>r.type==='childList'||(r.attributeName&&['data-conversation-session','hidden','aria-hidden','class','style','data-conversation-variant'].includes(r.attributeName))))trackSession()
        if(session?.state!=='live'||light.every(r=>hiddenTarget(r.target)))return
        if(light.some(r=>document.head.contains(r.target)||r.target.parentElement?.localName==='style'))cssDirty=true
        if(get('guard').checked&&light.some(r=>r.attributeName==='data-conversation-session')&&checkGuard()){maskGuard();return}
        mark()
      })
      observer.observe(document.documentElement,{attributes:true,subtree:true,childList:true,characterData:true})
      const browserTimer=setInterval(pollBrowser,250)
      const heart=setInterval(()=>{const s=session;if(s&&s.state!=='opening')requestStatusPoll()},2000)
      refresh()
      return ()=>{
        observer.disconnect();resize.disconnect();listeners.abort()
        clearInterval(browserTimer)
        if(syncTimer){clearTimeout(syncTimer);syncTimer=null}
        clearInterval(heart);stop();host.remove()
      }
    }
    return {apply(ctx){ctx.effect(mount,'streamer-mode: mirror controls')}}
  },
})
