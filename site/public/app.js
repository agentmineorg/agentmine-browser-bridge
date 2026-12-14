var O=Object.freeze(["x","tiktok","google","reddit","facebook","microsoft"]),_=Object.freeze(["dark","light"]),J=Object.freeze(["right","left"]),M=Object.freeze([{id:"x",label:"X"},{id:"tiktok",label:"TikTok"},{id:"google",label:"Google"},{id:"reddit",label:"Reddit"},{id:"facebook",label:"Facebook"},{id:"microsoft",label:"Microsoft"}]),w=Object.freeze({skin:"x",theme:"dark",hand:"right"});function $(t={}){return{skin:O.includes(t.skin)?t.skin:w.skin,theme:_.includes(t.theme)?t.theme:w.theme,hand:J.includes(t.hand)?t.hand:w.hand}}var V="am_ui";function W(t=globalThis.document){try{let s=String(t?.cookie||""),a=/(?:^|;\s*)am_ui=([^;]+)/.exec(s);if(!a)return null;let[o,i,r]=decodeURIComponent(a[1]).split("|");return!_.includes(o)&&!O.includes(i)?null:$({theme:o,skin:i,hand:r})}catch{return null}}function K(t,s=globalThis.document,a=globalThis.location){try{if(!s)return;let o=String(a?.hostname||"").toLowerCase(),i=o==="agentmine.org"||o.endsWith(".agentmine.org"),r=encodeURIComponent(`${t.theme}|${t.skin}|${t.hand}`),u=[`${V}=${r}`,"Path=/","SameSite=Lax","Max-Age=31536000"];i&&(u.push("Domain=.agentmine.org"),u.push("Secure")),s.cookie=u.join("; ")}catch{}}function Y(t=globalThis.location,s=globalThis.history){try{if(!t?.search)return null;let a=new URLSearchParams(t.search),o=a.get("ui");if(!o)return null;let[i,r,u]=o.split(","),k=$({theme:i,skin:r,hand:u});a.delete("ui");let y=a.toString(),f=t.pathname+(y?`?${y}`:"")+(t.hash||"");return s?.replaceState&&s.replaceState(null,"",f),k}catch{return null}}function S(t=null){let s=t?$(t):T();return`${s.theme},${s.skin},${s.hand}`}function T(t="agentmine_ui_prefs_v1",s=globalThis.localStorage){let a=Y();if(a)return E(a,t,s),a;let o=W();if(o){try{s?.setItem?.(t,JSON.stringify(o))}catch{}return o}let i=()=>{let r=!!globalThis.window?.matchMedia?.("(prefers-color-scheme: light)")?.matches;return{...w,theme:r?"light":w.theme}};try{let r=s?.getItem?.(t);return r?$(JSON.parse(r)):i()}catch{return i()}}function E(t,s="agentmine_ui_prefs_v1",a=globalThis.localStorage){let o=$(t);try{a?.setItem?.(s,JSON.stringify(o))}catch{}return K(o),o}function A(t,s=globalThis.document?.documentElement){let a=$(t);return s?.setAttribute&&(s.setAttribute("data-skin",a.skin),s.setAttribute("data-theme",a.theme),s.setAttribute("data-hand",a.hand)),a}function X(t,s,a,o,i=36){let r=a-t,u=o-s;return Math.abs(r)<i||Math.abs(r)<=Math.abs(u)*1.4?null:r>0?"right":"left"}function U(t,{onHandChange:s,thresholdPx:a=36}={}){if(!t?.addEventListener||typeof s!="function")return()=>{};let o=0,i=0,r=!1,u=y=>{let f=y.touches?.[0]||y;typeof f?.clientX=="number"&&(o=f.clientX,i=f.clientY,r=!0)},k=y=>{if(!r)return;r=!1;let f=y.changedTouches?.[0]||y;if(typeof f?.clientX!="number")return;let B=X(o,i,f.clientX,f.clientY,a);B&&s(B)};return t.addEventListener("touchstart",u,{passive:!0}),t.addEventListener("touchend",k,{passive:!0}),()=>{t.removeEventListener("touchstart",u),t.removeEventListener("touchend",k)}}var h=location.protocol==="chrome-extension:"?"https://bridge.agentmine.org":location.origin,b=typeof chrome<"u"&&!!(chrome.runtime&&chrome.runtime.id),Z=b&&!location.search.includes("full=1")&&!location.search.includes("sidepanel=1"),x=6,d={folder:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor"><path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7z"/></svg>',users:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor"><path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/></svg>',browser:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor"><rect x="3" y="4" width="18" height="16" rx="2"/><path d="M3 10h18"/></svg>',shield:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/></svg>',activity:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor"><polyline points="22 12 18 12 15 21 9 3 6 12 2 12"/></svg>',sliders:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><line x1="4" y1="21" x2="4" y2="14"/><line x1="4" y1="10" x2="4" y2="3"/><line x1="12" y1="21" x2="12" y2="12"/><line x1="12" y1="8" x2="12" y2="3"/><line x1="20" y1="21" x2="20" y2="16"/><line x1="20" y1="12" x2="20" y2="3"/><line x1="1" y1="14" x2="7" y2="14"/><line x1="9" y1="8" x2="15" y2="8"/><line x1="17" y1="16" x2="23" y2="16"/></svg>',pause:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="6" y="4" width="4" height="16"/><rect x="14" y="4" width="4" height="16"/></svg>',play:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polygon points="5 3 19 12 5 21 5 3"/></svg>',ext:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/><polyline points="15 3 21 3 21 9"/><line x1="10" y1="14" x2="21" y2="3"/></svg>',plus:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/></svg>',copy:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="9" y="9" width="13" height="13" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/></svg>',trash:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/><path d="M10 11v6M14 11v6"/></svg>',link:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71"/><path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71"/></svg>',edit:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"/></svg>',terminal:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="4 17 10 11 4 5"/><line x1="12" y1="19" x2="20" y2="19"/></svg>'};function n(t){return String(t??"").replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;").replace(/"/g,"&quot;").replace(/'/g,"&#39;")}function Q(){let t=location.hash.replace("#","");if(["folders","users","browsers","permissions","activity"].includes(t))return t;let s=localStorage.getItem("am_bridge_tab");return s&&["folders","users","browsers","permissions","activity"].includes(s)?s:"folders"}var ee=A(T()),e={loading:!0,signedIn:!1,user:null,ownTenant:"",activeTenant:localStorage.getItem("am_bridge_tenant")||"",sharedTenants:[],accountUrl:"https://auth.agentmine.org/account",signInUrl:"https://auth.agentmine.org/login?redirect=https%3A%2F%2Fbridge.agentmine.org&auto=1",extSignInUrl:"https://auth.agentmine.org/login?redirect=https%3A%2F%2Fbridge.agentmine.org%2Fauth%2Fextension-complete&auto=1",extSessionToken:"",extStatus:null,activeTabHost:"",prefs:ee,controlsOpen:!1,tab:Q(),barsHidden:!1,toast:"",devTelemetry:localStorage.getItem("am_bridge_dev_telemetry")==="1",activeFolderId:localStorage.getItem("am_bridge_folder")||"root",allFolders:[],effective:null,q:"",scope:"effective",filter:"all",sort:"updated_desc",groupBy:"",page:1,listData:{items:[],total:0,groups:null},selectedIds:new Set,showFilters:!1,showCreate:!1,editingItem:null,linkingItem:null,revealedSecret:null,rpcOutput:null},L=null,P=null,C=null;function c(t){e.toast=t;let s=document.getElementById("toastBox");s?(s.textContent=t,s.style.display="block"):l(),L&&clearTimeout(L),L=setTimeout(()=>{e.toast="";let a=document.getElementById("toastBox");a&&(a.style.display="none")},3200)}function I(t){e.prefs=A(E({...e.prefs,...t})),l()}async function N(t,s="Copied"){try{await navigator.clipboard.writeText(t),c(s)}catch{c("Clipboard unavailable")}}async function v(t,s={}){let a=new Headers(s.headers||{});s.body&&!a.has("Content-Type")&&a.set("Content-Type","application/json"),e.extSessionToken&&a.set("Authorization",`Bearer ${e.extSessionToken}`),e.activeTenant&&a.set("X-Bridge-Tenant",e.activeTenant);let o=await fetch(`${h}${t}`,{...s,headers:a,credentials:"include"}),i=await o.json().catch(()=>({}));if(!o.ok)throw new Error(i.error||`Request failed (${o.status})`);return i}async function te(){if(b)try{let t=await chrome.storage.local.get(["am_session_token"]);t.am_session_token&&(e.extSessionToken=t.am_session_token),e.extStatus=await chrome.runtime.sendMessage({type:"GET_STATUS"}).catch(()=>null);let a=(await chrome.tabs.query({active:!0,currentWindow:!0}).catch(()=>[]))[0]?.url||"";(a.startsWith("http://")||a.startsWith("https://"))&&(e.activeTabHost=new URL(a).hostname)}catch{}}async function H(){e.loading=!0,l(),await te();try{let t=await v("/api/v4/auth/me");e.signedIn=!!t.signedIn,e.user=t.user||null,e.ownTenant=t.ownTenant||"",e.sharedTenants=t.sharedTenants||[],t.accountUrl&&(e.accountUrl=t.accountUrl),t.signInUrl&&(e.signInUrl=t.signInUrl),t.extSignInUrl&&(e.extSignInUrl=t.extSignInUrl);let s=new Set([e.ownTenant,...e.sharedTenants.map(a=>a.tenant)]);(!e.activeTenant||!s.has(e.activeTenant))&&(e.activeTenant=e.ownTenant,localStorage.setItem("am_bridge_tenant",e.activeTenant)),e.signedIn&&(await m(),b&&!e.extStatus?.paired&&(await R({silent:!0}),e.extStatus=await chrome.runtime.sendMessage({type:"GET_STATUS"}).catch(()=>e.extStatus)),await p())}catch(t){e.signedIn=!1,c(t.message)}finally{e.loading=!1,l()}}async function m(){let t=await v("/api/v4/folders?limit=50&offset=0&sort=name_asc");e.allFolders=t.items||[],e.allFolders.some(s=>s.id===e.activeFolderId)||(e.activeFolderId="root",localStorage.setItem("am_bridge_folder","root")),e.effective=await v(`/api/v4/folders/${encodeURIComponent(e.activeFolderId)}/effective`)}async function p(){if(!e.signedIn)return;let t=(e.page-1)*x,s=new URLSearchParams({folderId:e.activeFolderId,scope:e.tab==="folders"?"all":e.scope,q:e.q,filter:e.filter,sort:e.sort,groupBy:e.groupBy,limit:String(x),offset:String(t)}),a=await v(`/api/v4/${e.tab}?${s.toString()}`);e.listData={items:a.items||[],total:Number(a.total||0),groups:a.groups||null},b&&(e.tab==="browsers"||e.tab==="activity")&&(e.extStatus=await chrome.runtime.sendMessage({type:"GET_STATUS"}).catch(()=>e.extStatus))}function ae(t){if(t===e.tab){window.scrollTo({top:0,behavior:"smooth"});return}e.tab=t,e.q="",e.filter="all",e.groupBy="",e.page=1,e.listData={items:[],total:0,groups:null},e.showFilters=!1,e.showCreate=!1,e.editingItem=null,e.linkingItem=null,e.rpcOutput=null,e.controlsOpen=!1,e.selectedIds.clear(),e.barsHidden=!1,localStorage.setItem("am_bridge_tab",t),history.replaceState(null,"",`${location.pathname}${location.search}#${t}`),l(),p().then(()=>g()),window.scrollTo({top:0})}async function F(t){e.activeFolderId=t||"root",e.page=1,e.selectedIds.clear(),localStorage.setItem("am_bridge_folder",e.activeFolderId),await m(),await p(),l()}async function se(t){e.activeTenant=t,e.activeFolderId="root",e.page=1,e.controlsOpen=!1,e.selectedIds.clear(),localStorage.setItem("am_bridge_tenant",t),localStorage.setItem("am_bridge_folder","root"),await m(),await p(),l(),c(t===e.ownTenant?"Switched to your folders":"Switched to shared folders")}async function ne(){let t=encodeURIComponent(S(e.prefs));if(b){let s=`${e.extSignInUrl}&ui=${t}`;try{await chrome.runtime.sendMessage({type:"START_SIGN_IN",url:s}),c("Opening AgentMine Sign In...")}catch{window.open(s,"_blank")}return}window.location.href=`${e.signInUrl}&ui=${t}`}async function oe(){try{await v("/api/v4/auth/signout",{method:"POST"})}catch{}e.signedIn=!1,e.user=null,e.extSessionToken="",e.controlsOpen=!1,e.revealedSecret=null,b&&(await chrome.storage.local.remove(["am_session_token"]),await chrome.runtime.sendMessage({type:"SIGN_OUT"}).catch(()=>{})),l(),c("Signed out")}async function R(t={}){if(!b)return;let s=t&&t.silent===!0;try{let a=await chrome.runtime.sendMessage({type:"GET_DEVICE_INFO"}),o=await v("/api/v4/browsers",{method:"POST",body:JSON.stringify({id:a.browserId,name:`${a.browserName} on ${a.device}`,device:a.device,os:a.os,browserName:a.browserName,extVersion:a.extVersion,folderId:e.activeFolderId})});await chrome.runtime.sendMessage({type:"SAVE_BROWSER_PAIRING",browserId:o.item.id,browserToken:o.item.browserToken,bridgeOrigin:h}),await m(),await p(),l(),c(s?"This browser is connected":`Paired "${o.item.name}" to ${e.effective?.folder?.path||"/"}`)}catch(a){c(s?`Could not connect this browser: ${a.message}`:a.message)}}async function ie(){if(e.activeTabHost)try{await v("/api/v4/permissions",{method:"POST",body:JSON.stringify({name:`Allow ${e.activeTabHost}`,actions:["read","interact"],domains:[e.activeTabHost],mode:"ask",folderId:e.activeFolderId})}),await m(),await p(),l(),c(`Added Ask-First permission for ${e.activeTabHost}`)}catch(t){c(t.message)}}async function re(t,s,a){c(`Running ${a} on ${s}...`);try{let o=await v("/api/v4/rpc",{method:"POST",body:JSON.stringify({folderId:e.activeFolderId,browserId:t,action:a})});e.rpcOutput={browserName:s,action:a,ok:!0,latencyMs:o.latencyMs||0,text:JSON.stringify(o.result,null,2).slice(0,1400)}}catch(o){e.rpcOutput={browserName:s,action:a,ok:!1,latencyMs:0,text:o.message}}e.toast="",l()}function le(t){return`curl -X POST ${h}/api/v4/rpc \\
  -H "Authorization: Bearer YOUR_API_KEY" \\
  -H "Content-Type: application/json" \\
  -d '{"folderId":"${e.activeFolderId}","browserId":"${t}","action":"list_tabs"}'`}function G(){if(!e.controlsOpen)return"";let t=e.signedIn&&e.sharedTenants.length>0?`
      <div class="form-box" style="border-top:1px solid var(--border); padding-top:8px;">
        <span class="ag-kv-label">Folder Tree</span>
        <select class="select" data-action="switch-tenant" aria-label="Choose personal or shared folders">
          <option value="${n(e.ownTenant)}" ${e.activeTenant===e.ownTenant?"selected":""}>My Folders (${n(e.user?.email||"Personal")})</option>
          ${e.sharedTenants.map(s=>`<option value="${n(s.tenant)}" ${e.activeTenant===s.tenant?"selected":""}>Shared by ${n(s.ownerName)}</option>`).join("")}
        </select>
      </div>`:"";return`
    <div class="controls-popover" id="controlsPopover">
      <div class="card-head">
        <span class="card-title">Appearance &amp; Account</span>
        <button type="button" class="btn" data-action="close-controls">Done</button>
      </div>

      <div class="form-box">
        <span class="ag-kv-label">Theme</span>
        <div class="toolbar-grid cols-2">
          <button type="button" class="btn ${e.prefs.theme==="light"?"primary":""}" data-set-theme="light">Light</button>
          <button type="button" class="btn ${e.prefs.theme==="dark"?"primary":""}" data-set-theme="dark">Dark</button>
        </div>
      </div>

      <div class="form-box">
        <span class="ag-kv-label">Skin</span>
        <div class="skin-grid">
          ${M.map(s=>`<button type="button" class="btn ${e.prefs.skin===s.id?"active-soft":""}" data-set-skin="${s.id}">${s.label}</button>`).join("")}
        </div>
      </div>

      <div class="form-box">
        <span class="ag-kv-label">Thumb Hand</span>
        <div class="toolbar-grid cols-2">
          <button type="button" class="btn ${e.prefs.hand==="left"?"primary":""}" data-set-hand="left">Left Hand</button>
          <button type="button" class="btn ${e.prefs.hand==="right"?"primary":""}" data-set-hand="right">Right Hand</button>
        </div>
      </div>

      ${t}

      ${b?`<div class="action-group" style="border-top:1px solid var(--border); padding-top:8px;">
               <button type="button" class="btn" data-action="open-web" style="flex:1;">${d.ext} Web Dashboard</button>
               ${Z?'<button type="button" class="btn" data-action="open-full">Full Tab</button>':""}
             </div>`:""}

      ${e.signedIn?`<div class="action-group" style="border-top:1px solid var(--border); padding-top:8px; justify-content:space-between;">
               <a class="btn" href="${n(e.accountUrl)}?ui=${encodeURIComponent(S(e.prefs))}" target="_blank" rel="noreferrer">Account</a>
               <button type="button" class="btn danger" data-action="sign-out">Sign Out</button>
             </div>`:""}
    </div>
  `}function de(){return`
    <div class="app-shell">
      <header class="ui-topbar">
        <div class="topbar-inner">
          <div class="topbar-left">
            <span class="brand-mark">${d.shield} Browser Bridge</span>
          </div>
          <div class="topbar-right">
            ${b?`<button type="button" class="btn" data-action="open-web" aria-label="Open Web Dashboard" title="Open bridge.agentmine.org">${d.ext}<span>Web</span></button>`:""}
            <button type="button" class="btn icon-only" data-action="toggle-controls" aria-label="Appearance and controls">${d.sliders}</button>
          </div>
        </div>
      </header>
      ${G()}
      <main class="main-wrap">
        <section class="card front-door">
          <div>
            <h1 class="card-title" style="font-size:18px;">AgentMine Browser Bridge</h1>
            <p class="card-sub" style="font-size:13px; margin-top:6px;">
              Multi-user folder access for your browsers over an authenticated API.
            </p>
          </div>

          <button type="button" class="btn primary lg" data-action="sign-in" style="width:100%;">
            Sign in with AgentMine
          </button>

          <div class="ag-kv-grid">
            <div class="ag-kv-label">Primitives</div>
            <div class="ag-kv-val">Folders, Users, Browsers, Permissions</div>
            <div class="ag-kv-label">Safety</div>
            <div class="ag-kv-val">Default-deny with permanent payment and banking blocks</div>
            <div class="ag-kv-label">Version</div>
            <div class="ag-kv-val">${n(b?chrome.runtime.getManifest().version:"4.1.1")}</div>
          </div>

          <div class="action-group">
            ${b?"":`<a class="btn" href="${h}/downloads/agentmine-browser-bridge.zip" download>Extension (.zip)</a>
            <a class="btn" href="${h}/downloads/agentmine-browser-bridge.crx" download>Signed (.crx)</a>`}
            <a class="btn" href="${h}/privacy" target="_blank" rel="noreferrer">Privacy</a>
          </div>
        </section>
      </main>
      <div class="toast" id="toastBox" style="display:${e.toast?"block":"none"}">${n(e.toast)}</div>
    </div>
  `}function ce(){let t=e.allFolders.map(o=>`<option value="${n(o.id)}" ${o.id===e.activeFolderId?"selected":""}>${n(o.path)}${o.effectivePaused?" (Paused)":""}</option>`).join(""),s=!!e.effective?.folder?.paused,a=!!e.effective?.isPaused;return`
    <header class="ui-topbar">
      <div class="topbar-inner">
        <div class="topbar-left">
          <select class="folder-picker" data-action="select-folder" aria-label="Active folder">
            ${t||'<option value="root">/</option>'}
          </select>
          <button type="button" class="btn ${a?"warn":""}" data-action="toggle-pause">
            ${s?d.play:d.pause}
            <span>${s?"Resume":"Pause"}</span>
          </button>
        </div>
        <div class="topbar-right">
          ${b?`<button type="button" class="btn" data-action="open-web" aria-label="Open Web Dashboard" title="Open bridge.agentmine.org">${d.ext}<span>Web</span></button>`:""}
          <button type="button" class="btn" data-action="toggle-controls" aria-label="Appearance and account controls">
            ${d.sliders}
            <span>Controls</span>
          </button>
        </div>
      </div>
    </header>
  `}function ue(){return`
    <nav class="ui-bottom-nav" id="bottomNav" aria-label="Main sections">
      <div class="nav-grid">
        ${[{id:"folders",label:"Folders",icon:d.folder},{id:"users",label:"Users",icon:d.users},{id:"browsers",label:"Browsers",icon:d.browser},{id:"permissions",label:"Permissions",icon:d.shield},{id:"activity",label:"Activity",icon:d.activity}].map(s=>`
            <button type="button" class="nav-btn ${e.tab===s.id?"active":""}" data-nav="${s.id}">
              ${s.icon}
              <span>${s.label}</span>
            </button>`).join("")}
      </div>
    </nav>
  `}function pe(){if(e.tab!=="folders"||!e.effective)return"";let t=e.effective;return`
    <section class="card">
      <div class="card-head">
        <div class="breadcrumbs">${t.ancestors.map((a,o)=>`
      ${o>0?'<span class="crumb-sep">/</span>':""}
      <button type="button" class="crumb-btn ${a.id===t.folder.id?"active":""}" data-open-folder="${n(a.id)}">
        ${a.id==="root"?"/":n(a.name)}
      </button>`).join("")}</div>
        <span class="badge ${t.isPaused?"danger":"ok"}">${t.isPaused?"Paused":"Active"}</span>
      </div>

      <div class="stat-strip">
        <button type="button" class="stat-tile" data-nav="users">
          <span class="stat-num">${t.users.length}</span>
          <span class="stat-lbl">Users</span>
        </button>
        <button type="button" class="stat-tile" data-nav="browsers">
          <span class="stat-num">${t.browsers.length}</span>
          <span class="stat-lbl">Browsers</span>
        </button>
        <button type="button" class="stat-tile" data-nav="permissions">
          <span class="stat-num">${t.permissions.length}</span>
          <span class="stat-lbl">Permissions</span>
        </button>
      </div>
    </section>
  `}function ve(){if(e.editingItem){let{entity:s,item:a}=e.editingItem,o=e.allFolders.filter(i=>i.id!==a.id).map(i=>`<option value="${n(i.id)}" ${i.id===(a.parentId||"root")?"selected":""}>Parent: ${n(i.path)}</option>`).join("");if(s==="folders")return`
        <form class="subtle-box form-box" id="editForm">
          <div class="card-head"><span class="card-title">Edit Folder</span><button type="button" class="btn" data-action="close-edit">Cancel</button></div>
          <input class="input" name="name" value="${n(a.name)}" placeholder="Folder name" required />
          <select class="select" name="parentId">${o}</select>
          <button type="submit" class="btn primary">Save Changes</button>
        </form>
      `;if(s==="users")return`
        <form class="subtle-box form-box" id="editForm">
          <div class="card-head"><span class="card-title">Edit User</span><button type="button" class="btn" data-action="close-edit">Cancel</button></div>
          <input class="input" name="name" value="${n(a.name)}" placeholder="User name" required />
          <input class="input" name="email" type="email" value="${n(a.email||"")}" placeholder="Email (grants real multi-user sign-in)" />
          <select class="select" name="status">
            <option value="active" ${a.status==="active"?"selected":""}>Status: Active</option>
            <option value="revoked" ${a.status==="revoked"?"selected":""}>Status: Revoked</option>
          </select>
          <button type="submit" class="btn primary">Save Changes</button>
        </form>
      `;if(s==="browsers")return`
        <form class="subtle-box form-box" id="editForm">
          <div class="card-head"><span class="card-title">Edit Browser</span><button type="button" class="btn" data-action="close-edit">Cancel</button></div>
          <input class="input" name="name" value="${n(a.name)}" placeholder="Browser label" required />
          <button type="submit" class="btn primary">Save Changes</button>
        </form>
      `;if(s==="permissions"){let i=r=>(a.actions||[]).includes(r)?"checked":"";return`
        <form class="subtle-box form-box" id="editForm">
          <div class="card-head"><span class="card-title">Edit Permission</span><button type="button" class="btn" data-action="close-edit">Cancel</button></div>
          <input class="input" name="name" value="${n(a.name)}" placeholder="Permission name" required />
          <input class="input" name="domains" value="${n((a.domains||[]).join(", "))}" placeholder="Domains (e.g., facebook.com, x.com or *)" required />
          <select class="select" name="mode">
            <option value="ask" ${a.mode==="ask"?"selected":""}>Mode: Ask First (1-tap)</option>
            <option value="auto" ${a.mode==="auto"?"selected":""}>Mode: Auto</option>
            <option value="blocked" ${a.mode==="blocked"?"selected":""}>Mode: Blocked</option>
          </select>
          <div class="action-checks">
            <label class="action-check-item"><input type="checkbox" name="actions" value="read" ${i("read")} /> Read</label>
            <label class="action-check-item"><input type="checkbox" name="actions" value="interact" ${i("interact")} /> Interact</label>
            <label class="action-check-item"><input type="checkbox" name="actions" value="publish" ${i("publish")} /> Publish</label>
            <label class="action-check-item"><input type="checkbox" name="actions" value="manage" ${i("manage")} /> Manage</label>
          </div>
          <button type="submit" class="btn primary">Save Changes</button>
        </form>
      `}}if(!e.showCreate)return"";let t=e.allFolders.map(s=>`<option value="${n(s.id)}" ${s.id===e.activeFolderId?"selected":""}>Inside: ${n(s.path)}</option>`).join("");return e.tab==="folders"?`
      <form class="subtle-box form-box" id="createForm">
        <input class="input" name="name" placeholder="Folder name (e.g., Marketing or Client-A)" required />
        <select class="select" name="parentId">${t}</select>
        <div class="action-group">
          <button type="submit" class="btn primary">Create Folder</button>
          <button type="button" class="btn" data-action="close-create">Cancel</button>
        </div>
      </form>
    `:e.tab==="users"?`
      <form class="subtle-box form-box" id="createForm">
        <div class="toolbar-grid cols-2">
          <input class="input" name="name" placeholder="Name (e.g., Scheduler Bot or Alice)" required />
          <select class="select" name="kind">
            <option value="api_key">Type: API Key</option>
            <option value="human">Type: Human (Multi-User Share)</option>
          </select>
        </div>
        <input class="input" name="email" type="email" placeholder="Teammate email (for Human multi-user access)" />
        <div class="action-group">
          <button type="submit" class="btn primary">Create &amp; Link to ${n(e.effective?.folder?.path||"/")}</button>
          <button type="button" class="btn" data-action="close-create">Cancel</button>
        </div>
      </form>
    `:e.tab==="browsers"?`
      <div class="subtle-box form-box">
        <div class="card-head">
          <span class="card-title">Pair a Browser Automatically</span>
          <button type="button" class="btn" data-action="close-create">Close</button>
        </div>
        <p class="card-sub">Install the extension on Chrome, Brave, or Android Quetta, sign in with AgentMine, and tap <strong>Pair This Browser</strong>. Device, OS, Browser, and ID are detected automatically.</p>
        <div class="action-group">
          <a class="btn primary" href="${h}/downloads/agentmine-browser-bridge.zip" download>Download Extension (.zip)</a>
          <a class="btn" href="${h}/downloads/agentmine-browser-bridge.crx" download>Signed (.crx)</a>
        </div>
        <details style="margin-top:6px;">
          <summary>Advanced: Generate Manual Token (Headless / Custom Client)</summary>
          <form class="form-box" id="createForm" style="margin-top:8px;">
            <input class="input" name="name" placeholder="Browser label (e.g., Server Chrome)" required />
            <button type="submit" class="btn">Generate Browser Token</button>
          </form>
        </details>
      </div>
    `:e.tab==="permissions"?`
      <form class="subtle-box form-box" id="createForm">
        <div class="toolbar-grid cols-2">
          <input class="input" name="name" placeholder="Permission name (optional)" />
          <select class="select" name="mode">
            <option value="ask">Mode: Ask First (1-tap)</option>
            <option value="auto">Mode: Auto</option>
            <option value="blocked">Mode: Blocked</option>
          </select>
        </div>
        <input class="input" name="domains" placeholder="Domains (e.g., facebook.com, x.com or *)" required />
        <div class="action-checks">
          <label class="action-check-item"><input type="checkbox" name="actions" value="read" checked /> Read</label>
          <label class="action-check-item"><input type="checkbox" name="actions" value="interact" /> Interact</label>
          <label class="action-check-item"><input type="checkbox" name="actions" value="publish" /> Publish</label>
          <label class="action-check-item"><input type="checkbox" name="actions" value="manage" /> Manage</label>
        </div>
        <div class="action-group">
          <button type="submit" class="btn primary">Save Permission</button>
          <button type="button" class="btn" data-action="close-create">Cancel</button>
        </div>
      </form>
    `:""}function be(){if(!e.linkingItem)return"";let{type:t,id:s,name:a}=e.linkingItem,o=e.allFolders.map(i=>`<option value="${n(i.id)}">${n(i.path)}</option>`).join("");return`
    <form class="card" id="linkForm">
      <div class="card-head">
        <div>
          <h2 class="card-title">Link "${n(a)}" to Folder</h2>
          <p class="card-sub">Direct N:M link without duplicating the item.</p>
        </div>
        <button type="button" class="btn" data-action="close-link">Close</button>
      </div>
      <div class="toolbar-grid cols-2">
        <select class="select" name="folderId">${o}</select>
        <button type="submit" class="btn primary">Add Direct Link</button>
      </div>
      <input type="hidden" name="targetType" value="${n(t)}" />
      <input type="hidden" name="targetId" value="${n(s)}" />
    </form>
  `}function me(){let t=e.tab==="activity",s={folders:'<option value="all">Status: All</option><option value="active">Active</option><option value="paused">Paused</option>',users:'<option value="all">Type: All</option><option value="api_key">API Keys</option><option value="human">Humans</option><option value="revoked">Revoked</option>',browsers:'<option value="all">Status: All</option><option value="online">Online</option><option value="offline">Offline</option>',permissions:'<option value="all">Mode: All</option><option value="auto">Auto</option><option value="ask">Ask First</option><option value="blocked">Blocked</option>',activity:'<option value="all">Outcome: All</option><option value="allowed">Allowed</option><option value="ask">Ask First</option><option value="denied">Denied</option>'},a={folders:'<option value="">Group: None</option><option value="effectivePaused">Group: Paused State</option>',users:'<option value="">Group: None</option><option value="kind">Group: Type</option><option value="status">Group: Status</option>',browsers:'<option value="">Group: None</option><option value="status">Group: Status</option><option value="os">Group: OS</option>',permissions:'<option value="">Group: None</option><option value="mode">Group: Mode</option>',activity:'<option value="">Group: None</option><option value="outcome">Group: Outcome</option><option value="action">Group: Action</option>'};return`
    <section class="card">
      <div class="card-head">
        <div>
          <h1 class="card-title" style="font-size:16px; text-transform:capitalize;">${n(e.tab)}</h1>
          <p class="card-sub">
            ${e.activeTenant!==e.ownTenant?`Shared tree \xB7 ${n(e.effective?.folder?.path||"/")}`:n(e.effective?.folder?.path||"/")}
          </p>
        </div>
        <div class="action-group">
          ${b&&e.activeTabHost&&e.tab==="permissions"?`<button type="button" class="btn" data-action="allow-active-site">Allow ${n(e.activeTabHost)}</button>`:""}
          ${e.tab==="browsers"&&b?`<button type="button" class="btn primary" data-action="pair-browser">${d.plus} ${e.extStatus?.paired?"Re-Pair Browser":"Pair This Browser"}</button>`:t?'<button type="button" class="btn" data-action="refresh">Refresh</button>':`<button type="button" class="btn primary" data-action="toggle-create">${d.plus} ${e.tab==="browsers"?"Pair Browser":"New"}</button>`}
        </div>
      </div>

      ${ve()}

      <div class="search-row">
        <input class="input" id="searchInput" type="search" value="${n(e.q)}" placeholder="Search ${n(e.tab)}..." />
        <button type="button" class="btn ${e.showFilters||e.filter!=="all"||e.groupBy?"active-soft":""}" data-action="toggle-filters" aria-label="Toggle filters, sort, and group options">
          ${d.sliders}
          <span>Filter</span>
        </button>
      </div>

      ${e.showFilters?`<div class="toolbar-grid cols-4">
              <select class="select" id="filterSelect" aria-label="Filter items">
                ${s[e.tab]||""}
              </select>
              <select class="select" id="sortSelect" aria-label="Sort items">
                <option value="updated_desc" ${e.sort==="updated_desc"?"selected":""}>Sort: Newest</option>
                <option value="name_asc" ${e.sort==="name_asc"?"selected":""}>Sort: Name A-Z</option>
                <option value="updated_asc" ${e.sort==="updated_asc"?"selected":""}>Sort: Oldest</option>
              </select>
              ${e.tab!=="folders"&&e.tab!=="activity"?`<select class="select" id="scopeSelect" aria-label="Folder scope">
                      <option value="effective" ${e.scope==="effective"?"selected":""}>Scope: Effective Here</option>
                      <option value="direct" ${e.scope==="direct"?"selected":""}>Scope: Direct Here</option>
                      <option value="all" ${e.scope==="all"?"selected":""}>Scope: All Folders</option>
                    </select>`:""}
              <select class="select" id="groupSelect" aria-label="Group by">
                ${a[e.tab]||""}
              </select>
            </div>`:""}
    </section>
  `}function ge(){return!e.listData.groups||e.listData.groups.length===0?"":`
    <div class="card">
      <span class="card-title">Grouped Summary</span>
      <div class="ag-kv-grid">
        ${e.listData.groups.map(t=>`<div class="ag-kv-label">${n(t.key)}</div><div class="ag-kv-val">${t.count}</div>`).join("")}
      </div>
    </div>
  `}function fe(){let t=e.selectedIds.size;if(t===0||e.tab==="activity")return"";let s=e.allFolders.map(a=>`<option value="${n(a.id)}">${n(a.path)}</option>`).join("");return`
    <div class="card">
      <div class="card-head">
        <span class="card-title">${t} selected</span>
        <button type="button" class="btn" data-action="clear-selection">Clear</button>
      </div>
      <div class="toolbar-grid cols-2">
        <select class="select" id="batchTargetFolder">${s}</select>
        <div class="action-group">
          <button type="button" class="btn" data-batch="link">${d.link} Link</button>
          <button type="button" class="btn" data-batch="move">Move</button>
          ${e.tab==="permissions"?'<button type="button" class="btn" data-batch="copy">Copy</button>':""}
          ${e.tab!=="folders"?'<button type="button" class="btn" data-batch="unlink">Unlink Here</button>':""}
          <button type="button" class="btn danger" data-batch="delete">${d.trash} Delete</button>
        </div>
      </div>
    </div>
  `}function he(t){let s=e.selectedIds.has(t.id)?"checked":"";if(e.tab==="folders"){let i=t.id===e.activeFolderId;return`
      <article class="card">
        <div class="card-head">
          <div class="check-row">
            ${t.id!=="root"?`<input type="checkbox" data-select="${n(t.id)}" ${s} aria-label="Select folder" />`:""}
            <h2 class="card-title mono">${n(t.path)}</h2>
          </div>
          <span class="badge ${t.effectivePaused?"danger":i?"ok":""}">
            ${t.effectivePaused?"Paused":i?"Selected":"Active"}
          </span>
        </div>

        <div class="ag-kv-grid">
          <div class="ag-kv-label">Users</div>
          <div class="ag-kv-val">${t.counts?.users??0}</div>
          <div class="ag-kv-label">Browsers</div>
          <div class="ag-kv-val">${t.counts?.browsers??0}</div>
          <div class="ag-kv-label">Permissions</div>
          <div class="ag-kv-val">${t.counts?.permissions??0}</div>
        </div>

        <div class="card-actions">
          <div class="action-group">
            <button type="button" class="btn ${i?"primary":""}" data-open-folder="${n(t.id)}" ${i?"disabled":""}>
              ${i?"Current":"Open"}
            </button>
            ${t.id!=="root"?`<button type="button" class="btn" data-edit-item="${n(t.id)}">${d.edit} Edit</button>`:""}
            <button type="button" class="btn" data-pause-folder="${n(t.id)}" data-paused="${t.paused?"1":"0"}">
              ${t.paused?"Resume":"Pause"}
            </button>
            ${t.id!=="root"?`<button type="button" class="btn" data-link-open="folder" data-id="${n(t.id)}" data-name="${n(t.path)}">${d.link} Link</button>`:""}
          </div>
          ${t.id!=="root"?`<button type="button" class="btn danger" data-delete-item="folders" data-id="${n(t.id)}" data-name="${n(t.path)}">${d.trash}</button>`:""}
        </div>
      </article>
    `}if(e.tab==="users"){let i=(t.backlinks||[]).map(r=>r.path).join(", ")||"None";return`
      <article class="card">
        <div class="card-head">
          <div class="check-row">
            <input type="checkbox" data-select="${n(t.id)}" ${s} aria-label="Select user" />
            <div>
              <h2 class="card-title">${n(t.name)}</h2>
              <p class="card-sub">${t.kind==="api_key"?"API Key":"Human Account (Multi-User)"}</p>
            </div>
          </div>
          <span class="badge ${t.status==="active"?"ok":"danger"}">${n(t.status)}</span>
        </div>

        <div class="ag-kv-grid">
          ${t.keyPrefix?`<div class="ag-kv-label">Key Prefix</div><div class="ag-kv-val mono">${n(t.keyPrefix)}</div>`:""}
          ${t.email?`<div class="ag-kv-label">Email</div><div class="ag-kv-val">${n(t.email)}</div>`:""}
          <div class="ag-kv-label">Source</div>
          <div class="ag-kv-val">${t.inherited?`Inherited from ${n(t.sourceFolderPath)}`:"Direct"}</div>
          <div class="ag-kv-label">Folders</div>
          <div class="ag-kv-val mono">${n(i)}</div>
        </div>

        <div class="card-actions">
          <div class="action-group">
            <button type="button" class="btn" data-edit-item="${n(t.id)}">${d.edit} Edit</button>
            <button type="button" class="btn" data-link-open="user" data-id="${n(t.id)}" data-name="${n(t.name)}">${d.link} Link</button>
          </div>
          <div class="action-group">
            ${!t.inherited&&(t.backlinks||[]).some(r=>r.folderId===e.activeFolderId)?`<button type="button" class="btn" data-unlink="user" data-id="${n(t.id)}">Unlink</button>`:""}
            <button type="button" class="btn danger" data-delete-item="users" data-id="${n(t.id)}" data-name="${n(t.name)}" data-refs="${(t.backlinks||[]).length}">${d.trash}</button>
          </div>
        </div>
      </article>
    `}if(e.tab==="browsers"){let i=(t.backlinks||[]).map(r=>r.path).join(", ")||"None";return`
      <article class="card">
        <div class="card-head">
          <div class="check-row">
            <input type="checkbox" data-select="${n(t.id)}" ${s} aria-label="Select browser" />
            <div>
              <h2 class="card-title">${n(t.name)}</h2>
              <p class="card-sub mono">${n(t.id)}</p>
            </div>
          </div>
          <span class="badge ${t.status==="online"?"ok":""}">${n(t.status)}</span>
        </div>

        <div class="ag-kv-grid">
          <div class="ag-kv-label">Device</div>
          <div class="ag-kv-val">${n(t.device)} (${n(t.os)})</div>
          <div class="ag-kv-label">Browser</div>
          <div class="ag-kv-val">${n(t.browserName)} v${n(t.extVersion)}</div>
          <div class="ag-kv-label">Source</div>
          <div class="ag-kv-val">${t.inherited?`Inherited from ${n(t.sourceFolderPath)}`:"Direct"}</div>
          <div class="ag-kv-label">Folders</div>
          <div class="ag-kv-val mono">${n(i)}</div>
        </div>

        <div class="card-actions">
          <div class="action-group">
            <button type="button" class="btn primary" data-test-rpc="list_tabs" data-id="${n(t.id)}" data-name="${n(t.name)}">${d.terminal} Test Tabs</button>
            <button type="button" class="btn" data-edit-item="${n(t.id)}">${d.edit} Edit</button>
            <button type="button" class="btn" data-link-open="browser" data-id="${n(t.id)}" data-name="${n(t.name)}">${d.link} Link</button>
            <button type="button" class="btn" data-copy-curl="${n(t.id)}">${d.copy} API</button>
          </div>
          <div class="action-group">
            ${!t.inherited&&(t.backlinks||[]).some(r=>r.folderId===e.activeFolderId)?`<button type="button" class="btn" data-unlink="browser" data-id="${n(t.id)}">Unlink</button>`:""}
            <button type="button" class="btn danger" data-delete-item="browsers" data-id="${n(t.id)}" data-name="${n(t.name)}" data-refs="${(t.backlinks||[]).length}">${d.trash}</button>
          </div>
        </div>
      </article>
    `}if(e.tab==="permissions"){let i=(t.backlinks||[]).map(u=>u.path).join(", ")||"None",r=t.mode==="auto"?"ok":t.mode==="blocked"?"danger":"warn";return`
      <article class="card">
        <div class="card-head">
          <div class="check-row">
            <input type="checkbox" data-select="${n(t.id)}" ${s} aria-label="Select permission" />
            <h2 class="card-title">${n(t.name)}</h2>
          </div>
          <span class="badge ${r}">${n(t.mode)}</span>
        </div>

        <div class="ag-kv-grid">
          <div class="ag-kv-label">Actions</div>
          <div class="ag-kv-val">${n((t.actions||[]).join(", "))}</div>
          <div class="ag-kv-label">Domains</div>
          <div class="ag-kv-val mono">${n((t.domains||[]).join(", "))}</div>
          <div class="ag-kv-label">Source</div>
          <div class="ag-kv-val">${t.inherited?`Inherited from ${n(t.sourceFolderPath)}`:"Direct"}</div>
          <div class="ag-kv-label">Folders</div>
          <div class="ag-kv-val mono">${n(i)}</div>
        </div>

        <div class="card-actions">
          <div class="action-group">
            <button type="button" class="btn" data-edit-item="${n(t.id)}">${d.edit} Edit</button>
            <button type="button" class="btn" data-link-open="permission" data-id="${n(t.id)}" data-name="${n(t.name)}">${d.link} Link</button>
            <button type="button" class="btn" data-cycle-mode="${n(t.id)}" data-mode="${n(t.mode)}">Cycle Mode</button>
          </div>
          <div class="action-group">
            ${!t.inherited&&(t.backlinks||[]).some(u=>u.folderId===e.activeFolderId)?`<button type="button" class="btn" data-unlink="permission" data-id="${n(t.id)}">Unlink</button>`:""}
            <button type="button" class="btn danger" data-delete-item="permissions" data-id="${n(t.id)}" data-name="${n(t.name)}" data-refs="${(t.backlinks||[]).length}">${d.trash}</button>
          </div>
        </div>
      </article>
    `}let a=t.outcome==="allowed"?"ok":t.outcome==="denied"?"danger":"warn",o=String(t.timestamp||"").replace("T"," ").slice(0,19)||"Just now";return`
    <article class="card">
      <div class="card-head">
        <div>
          <h2 class="card-title mono">${n(t.action||"action")}</h2>
          <p class="card-sub">${n(o)}</p>
        </div>
        <span class="badge ${a}">${n(t.outcome||"info")}</span>
      </div>
      <div class="ag-kv-grid">
        <div class="ag-kv-label">Caller</div>
        <div class="ag-kv-val">${n(t.callerName||t.callerId||"System")}</div>
        <div class="ag-kv-label">Target</div>
        <div class="ag-kv-val mono">${n(t.targetUrl||t.browserId||"-")}</div>
        <div class="ag-kv-label">Detail</div>
        <div class="ag-kv-val">${n(t.detail||"-")}</div>
        <div class="ag-kv-label">Latency</div>
        <div class="ag-kv-val">${t.latencyMs??0} ms</div>
      </div>
    </article>
  `}function z(){let t=e.tab==="folders"&&!e.q&&e.filter==="all"?e.listData.items.filter(i=>i.id!==e.activeFolderId):e.listData.items,s=e.tab==="folders"&&!e.q&&e.filter==="all"?Math.max(0,e.listData.total-1):e.listData.total,a=Math.max(1,Math.ceil(s/x)),o=t.length>0?t.map(he).join(""):`<div class="card"><p class="card-sub" style="text-align:center;">${e.tab==="folders"?"No subfolders yet. Tap + New to organize Users, Browsers, and Permissions into folders.":`No ${n(e.tab)} match this view yet.`}</p></div>`;return`
    ${ge()}
    ${fe()}
    ${o}
    ${s>x?`<div class="card pager">
            <span>Page ${e.page} of ${a} (${s} total)</span>
            <div class="action-group">
              <button type="button" class="btn" data-page="${e.page-1}" ${e.page<=1?"disabled":""}>Prev</button>
              <button type="button" class="btn" data-page="${e.page+1}" ${e.page>=a?"disabled":""}>Next</button>
            </div>
          </div>`:""}
  `}function g(){let t=document.getElementById("listZone");if(!t){l();return}t.innerHTML=z(),j(t)}function ye(){if(!e.rpcOutput)return"";let t=e.rpcOutput;return`
    <section class="card">
      <div class="card-head">
        <div>
          <h2 class="card-title">Live API Test: ${n(t.action)} on ${n(t.browserName)}</h2>
          <p class="card-sub">${t.ok?`Succeeded in ${t.latencyMs} ms`:"Failed"}</p>
        </div>
        <button type="button" class="btn" data-action="dismiss-rpc">Close</button>
      </div>
      <pre class="code-block">${n(t.text)}</pre>
    </section>
  `}function ke(){if(e.tab!=="activity")return"";let t=typeof performance<"u"&&performance.memory?`${(performance.memory.usedJSHeapSize/(1024*1024)).toFixed(1)} MB`:"Browser managed";return`
    <section class="card">
      <div class="card-head">
        <div>
          <h2 class="card-title">Resource Telemetry (Dev)</h2>
          <p class="card-sub">Off by default for store builds. Toggle on to inspect runtime health.</p>
        </div>
        <button type="button" class="btn ${e.devTelemetry?"primary":""}" data-action="toggle-telemetry">
          ${e.devTelemetry?"On":"Off"}
        </button>
      </div>
      ${e.devTelemetry?`<div class="ag-kv-grid">
              <div class="ag-kv-label">Runtime</div>
              <div class="ag-kv-val">${b?"MV3 Extension (Event-Driven WS)":"Web Dashboard"}</div>
              <div class="ag-kv-label">WS Status</div>
              <div class="ag-kv-val">${n(e.extStatus?.wsState||"N/A (Web view)")}</div>
              <div class="ag-kv-label">Reconnects</div>
              <div class="ag-kv-val">${n(e.extStatus?.reconnectCount??0)}</div>
              <div class="ag-kv-label">JS Heap</div>
              <div class="ag-kv-val">${n(t)}</div>
            </div>`:""}
    </section>
  `}function l(){let t=document.getElementById("app");if(!t)return;if(e.loading){t.innerHTML='<div class="main-wrap"><div class="card"><span class="card-sub">Loading Browser Bridge...</span></div></div>';return}if(!e.signedIn){t.innerHTML=de(),q();return}let a=!!e.effective?.isPaused?`<div class="paused-banner">
         <span>Paused at ${n(e.effective?.pausedBy?.path||"/")} \u2014 API commands blocked here and in subfolders.</span>
         <button type="button" class="btn" data-action="resume-ancestor" data-id="${n(e.effective?.pausedBy?.id||e.activeFolderId)}">Resume</button>
       </div>`:"",o=e.revealedSecret?`<div class="secret-reveal">
         <div class="card-head">
           <span class="card-title">${n(e.revealedSecret.label)} (shown once)</span>
           <button type="button" class="btn" data-action="dismiss-secret">Done</button>
         </div>
         <div class="mono" style="word-break:break-all;">${n(e.revealedSecret.value)}</div>
         <div class="action-group">
           <button type="button" class="btn primary" data-copy-val="${n(e.revealedSecret.value)}">${d.copy} Copy Key</button>
         </div>
       </div>`:"";t.innerHTML=`
    <div class="app-shell ${e.barsHidden?"bars-hidden":""}">
      ${ce()}
      ${G()}
      ${ue()}
      <main class="main-wrap">
        ${a}
        ${o}
        ${ye()}
        ${be()}
        ${me()}
        ${pe()}
        <div id="listZone" style="display:flex; flex-direction:column; gap:12px;">
          ${z()}
        </div>
        ${ke()}
      </main>
      <div class="toast" id="toastBox" style="display:${e.toast?"block":"none"}">${n(e.toast)}</div>
    </div>
  `;let i=document.getElementById("filterSelect");i&&(i.value=e.filter);let r=document.getElementById("groupSelect");r&&(r.value=e.groupBy),q(),j(document.getElementById("listZone"))}function q(){document.querySelectorAll("[data-nav]").forEach(a=>{a.addEventListener("click",()=>ae(a.getAttribute("data-nav")))}),document.querySelector('[data-action="sign-in"]')?.addEventListener("click",ne),document.querySelector('[data-action="sign-out"]')?.addEventListener("click",oe),document.querySelector('[data-action="toggle-controls"]')?.addEventListener("click",()=>{e.controlsOpen=!e.controlsOpen,l()}),document.querySelector('[data-action="close-controls"]')?.addEventListener("click",()=>{e.controlsOpen=!1,l()}),document.querySelectorAll("[data-set-theme]").forEach(a=>{a.addEventListener("click",()=>I({theme:a.getAttribute("data-set-theme")}))}),document.querySelectorAll("[data-set-skin]").forEach(a=>{a.addEventListener("click",()=>I({skin:a.getAttribute("data-set-skin")}))}),document.querySelectorAll("[data-set-hand]").forEach(a=>{a.addEventListener("click",()=>{let o=a.getAttribute("data-set-hand");I({hand:o}),c(`Switched to ${o==="left"?"Left-Hand":"Right-Hand"} controls`)})}),document.querySelector('[data-action="switch-tenant"]')?.addEventListener("change",a=>{se(a.target.value)}),document.querySelector('[data-action="open-web"]')?.addEventListener("click",()=>{let a=`${h}/?ui=${encodeURIComponent(S(e.prefs))}#${e.tab}`;b?chrome.tabs.create({url:a}):window.open(a,"_blank","noopener,noreferrer")}),document.querySelector('[data-action="open-full"]')?.addEventListener("click",()=>{b&&chrome.tabs.create({url:chrome.runtime.getURL("popup/popup.html?full=1")})}),document.querySelector('[data-action="select-folder"]')?.addEventListener("change",a=>{F(a.target.value)}),document.querySelectorAll(".breadcrumbs [data-open-folder], .card [data-open-folder]").forEach(a=>{a.addEventListener("click",()=>void F(a.getAttribute("data-open-folder")))}),document.querySelector('[data-action="toggle-pause"]')?.addEventListener("click",async()=>{let a=!!e.effective?.folder?.paused;await v(`/api/v4/folders/${encodeURIComponent(e.activeFolderId)}/pause`,{method:"POST",body:JSON.stringify({paused:!a})}),await m(),await p(),l(),c(a?`Resumed ${e.effective.folder.path}`:`Paused ${e.effective.folder.path}`)}),document.querySelector('[data-action="resume-ancestor"]')?.addEventListener("click",async a=>{let o=a.currentTarget.getAttribute("data-id");await v(`/api/v4/folders/${encodeURIComponent(o)}/pause`,{method:"POST",body:JSON.stringify({paused:!1})}),await m(),await p(),l(),c("Folder resumed")}),document.querySelector('[data-action="pair-browser"]')?.addEventListener("click",()=>R()),document.querySelector('[data-action="allow-active-site"]')?.addEventListener("click",ie),document.querySelector('[data-action="toggle-filters"]')?.addEventListener("click",()=>{e.showFilters=!e.showFilters,l()}),document.querySelector('[data-action="toggle-create"]')?.addEventListener("click",()=>{e.editingItem=null,e.showCreate=!e.showCreate,l()}),document.querySelector('[data-action="close-create"]')?.addEventListener("click",()=>{e.showFilters=!1,e.showCreate=!1,l()}),document.querySelector('[data-action="close-edit"]')?.addEventListener("click",()=>{e.editingItem=null,l()}),document.querySelector('[data-action="close-link"]')?.addEventListener("click",()=>{e.linkingItem=null,l()}),document.querySelector('[data-action="dismiss-secret"]')?.addEventListener("click",()=>{e.revealedSecret=null,l()}),document.querySelector('[data-action="dismiss-rpc"]')?.addEventListener("click",()=>{e.rpcOutput=null,l()}),document.querySelector('[data-action="refresh"]')?.addEventListener("click",async()=>{await p(),g(),c("Refreshed")}),document.querySelector('[data-action="toggle-telemetry"]')?.addEventListener("click",()=>{e.devTelemetry=!e.devTelemetry,localStorage.setItem("am_bridge_dev_telemetry",e.devTelemetry?"1":"0"),l()}),document.querySelectorAll("[data-copy-val]").forEach(a=>{a.addEventListener("click",()=>N(a.getAttribute("data-copy-val"),"Copied"))});let t=document.getElementById("searchInput");t&&t.addEventListener("input",a=>{e.q=a.target.value,e.page=1,P&&clearTimeout(P),P=setTimeout(async()=>{await p(),g()},150)}),document.getElementById("filterSelect")?.addEventListener("change",async a=>{e.filter=a.target.value,e.page=1,await p(),g()}),document.getElementById("sortSelect")?.addEventListener("change",async a=>{e.sort=a.target.value,e.page=1,await p(),g()}),document.getElementById("scopeSelect")?.addEventListener("change",async a=>{e.scope=a.target.value,e.page=1,await p(),g()}),document.getElementById("groupSelect")?.addEventListener("change",async a=>{e.groupBy=a.target.value,e.page=1,await p(),g()}),document.getElementById("createForm")?.addEventListener("submit",async a=>{a.preventDefault();let o=new FormData(a.target);try{let i;e.tab==="folders"?i={name:o.get("name"),parentId:o.get("parentId")||e.activeFolderId}:e.tab==="users"?i={name:o.get("name"),kind:o.get("kind"),email:o.get("email"),folderId:e.activeFolderId}:e.tab==="browsers"?i={name:o.get("name"),device:"Custom Client",os:"Headless",folderId:e.activeFolderId}:e.tab==="permissions"&&(i={name:o.get("name"),mode:o.get("mode"),domains:String(o.get("domains")||"").split(","),actions:o.getAll("actions"),folderId:e.activeFolderId});let r=await v(`/api/v4/${e.tab}`,{method:"POST",body:JSON.stringify(i)});e.showFilters=!1,e.showCreate=!1,r.item?.apiKey?e.revealedSecret={label:`API Key for ${r.item.name}`,value:r.item.apiKey}:r.item?.browserToken&&(e.revealedSecret={label:`Browser Token for ${r.item.name}`,value:r.item.browserToken}),await m(),await p(),l(),c(`Created "${r.item?.name||"item"}"`)}catch(i){c(i.message)}}),document.getElementById("editForm")?.addEventListener("submit",async a=>{if(a.preventDefault(),!e.editingItem)return;let{entity:o,item:i}=e.editingItem,r=new FormData(a.target);try{let u={};o==="folders"?u={name:r.get("name"),parentId:r.get("parentId")}:o==="users"?u={name:r.get("name"),email:r.get("email"),status:r.get("status")}:o==="browsers"?u={name:r.get("name")}:o==="permissions"&&(u={name:r.get("name"),mode:r.get("mode"),domains:String(r.get("domains")||"").split(","),actions:r.getAll("actions")}),await v(`/api/v4/${o}/${encodeURIComponent(i.id)}`,{method:"PATCH",body:JSON.stringify(u)}),e.editingItem=null,await m(),await p(),l(),c("Changes saved")}catch(u){c(u.message)}}),document.getElementById("linkForm")?.addEventListener("submit",async a=>{a.preventDefault();let o=new FormData(a.target);try{await v(`/api/v4/folders/${encodeURIComponent(String(o.get("folderId")))}/link`,{method:"POST",body:JSON.stringify({targetType:o.get("targetType"),targetId:o.get("targetId")})}),e.linkingItem=null,await m(),await p(),l(),c("Direct link added")}catch(i){c(i.message)}}),C&&C();let s=document.getElementById("bottomNav");s&&(C=U(s,{onHandChange(a){a!==e.prefs.hand&&(I({hand:a}),c(`Switched to ${a==="left"?"Left-Hand":"Right-Hand"} controls`))}}))}function j(t){t&&(t.querySelectorAll("[data-open-folder]").forEach(s=>{s.addEventListener("click",()=>void F(s.getAttribute("data-open-folder")))}),t.querySelectorAll("[data-edit-item]").forEach(s=>{s.addEventListener("click",()=>{let a=s.getAttribute("data-edit-item"),o=e.listData.items.find(i=>i.id===a);o&&(e.showFilters=!1,e.showCreate=!1,e.editingItem={entity:e.tab,item:o},l(),window.scrollTo({top:0,behavior:"smooth"}))})}),t.querySelectorAll("[data-pause-folder]").forEach(s=>{s.addEventListener("click",async()=>{let a=s.getAttribute("data-pause-folder"),o=s.getAttribute("data-paused")==="1";await v(`/api/v4/folders/${encodeURIComponent(a)}/pause`,{method:"POST",body:JSON.stringify({paused:!o})}),await m(),await p(),l(),c(o?"Folder resumed":"Folder paused")})}),t.querySelectorAll("[data-link-open]").forEach(s=>{s.addEventListener("click",()=>{e.linkingItem={type:s.getAttribute("data-link-open"),id:s.getAttribute("data-id"),name:s.getAttribute("data-name")},l(),window.scrollTo({top:0,behavior:"smooth"})})}),t.querySelectorAll("[data-unlink]").forEach(s=>{s.addEventListener("click",async()=>{try{await v(`/api/v4/folders/${encodeURIComponent(e.activeFolderId)}/unlink`,{method:"POST",body:JSON.stringify({targetType:s.getAttribute("data-unlink"),targetId:s.getAttribute("data-id")})}),await m(),await p(),l(),c("Unlinked from current folder")}catch(a){c(a.message)}})}),t.querySelectorAll("[data-delete-item]").forEach(s=>{s.addEventListener("click",async()=>{let a=s.getAttribute("data-delete-item"),o=s.getAttribute("data-id"),i=s.getAttribute("data-name"),r=Number(s.getAttribute("data-refs")||0),u=r>1?`Delete "${i}" everywhere? It is linked in ${r} folders.`:`Delete "${i}" permanently?`;if(window.confirm(u))try{await v(`/api/v4/${a}/${encodeURIComponent(o)}`,{method:"DELETE"}),e.selectedIds.delete(o),await m(),await p(),l(),c(`Deleted "${i}"`)}catch(k){c(k.message)}})}),t.querySelectorAll("[data-cycle-mode]").forEach(s=>{s.addEventListener("click",async()=>{let a=s.getAttribute("data-cycle-mode"),o=["ask","auto","blocked"],i=s.getAttribute("data-mode"),r=o[(o.indexOf(i)+1)%o.length];await v(`/api/v4/permissions/${encodeURIComponent(a)}`,{method:"PATCH",body:JSON.stringify({mode:r})}),await m(),await p(),g(),c(`Permission set to ${r}`)})}),t.querySelectorAll("[data-test-rpc]").forEach(s=>{s.addEventListener("click",()=>{re(s.getAttribute("data-id"),s.getAttribute("data-name"),s.getAttribute("data-test-rpc"))})}),t.querySelectorAll("[data-copy-curl]").forEach(s=>{s.addEventListener("click",()=>{let a=s.getAttribute("data-copy-curl");N(le(a),"Copied Direct API curl example")})}),t.querySelectorAll("[data-select]").forEach(s=>{s.addEventListener("change",a=>{let o=s.getAttribute("data-select");a.target.checked?e.selectedIds.add(o):e.selectedIds.delete(o),g()})}),t.querySelector('[data-action="clear-selection"]')?.addEventListener("click",()=>{e.selectedIds.clear(),g()}),t.querySelectorAll("[data-batch]").forEach(s=>{s.addEventListener("click",async()=>{let a=s.getAttribute("data-batch"),o=Array.from(e.selectedIds);if(a==="delete"&&!window.confirm(`Delete ${o.length} selected items permanently?`))return;let i=document.getElementById("batchTargetFolder")?.value||e.activeFolderId;try{await v(`/api/v4/${e.tab}/batch`,{method:"POST",body:JSON.stringify({op:a,ids:o,folderId:e.activeFolderId,targetFolderId:i})}),e.selectedIds.clear(),await m(),await p(),l(),c(`Batch ${a} completed (${o.length})`)}catch(r){c(r.message)}})}),t.querySelectorAll("[data-page]").forEach(s=>{s.addEventListener("click",async()=>{e.page=Math.max(1,Number(s.getAttribute("data-page"))),await p(),g(),window.scrollTo({top:0})})}))}var D=0;window.addEventListener("scroll",()=>{if(e.controlsOpen||document.activeElement?.tagName==="INPUT")return;let t=window.scrollY,s=t-D,a=e.barsHidden;if(t<40?a=!1:s>12&&t>80?a=!0:s<-6&&(a=!1),D=t,a!==e.barsHidden){e.barsHidden=a;let o=document.querySelector(".app-shell");o&&o.classList.toggle("bars-hidden",a)}},{passive:!0});b&&chrome.runtime.onMessage.addListener(t=>{t?.type==="SESSION_UPDATED"&&H()});H();
