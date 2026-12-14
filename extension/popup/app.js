var O=Object.freeze(["x","tiktok","google","reddit","facebook","microsoft"]),_=Object.freeze(["dark","light"]),J=Object.freeze(["right","left"]),M=Object.freeze([{id:"x",label:"X"},{id:"tiktok",label:"TikTok"},{id:"google",label:"Google"},{id:"reddit",label:"Reddit"},{id:"facebook",label:"Facebook"},{id:"microsoft",label:"Microsoft"}]),w=Object.freeze({skin:"x",theme:"dark",hand:"right"});function $(e={}){return{skin:O.includes(e.skin)?e.skin:w.skin,theme:_.includes(e.theme)?e.theme:w.theme,hand:J.includes(e.hand)?e.hand:w.hand}}var V="am_ui";function K(e=globalThis.document){try{let s=String(e?.cookie||""),a=/(?:^|;\s*)am_ui=([^;]+)/.exec(s);if(!a)return null;let[o,i,r]=decodeURIComponent(a[1]).split("|");return!_.includes(o)&&!O.includes(i)?null:$({theme:o,skin:i,hand:r})}catch{return null}}function Y(e,s=globalThis.document,a=globalThis.location){try{if(!s)return;let o=String(a?.hostname||"").toLowerCase(),i=o==="agentmine.org"||o.endsWith(".agentmine.org"),r=encodeURIComponent(`${e.theme}|${e.skin}|${e.hand}`),u=[`${V}=${r}`,"Path=/","SameSite=Lax","Max-Age=31536000"];i&&(u.push("Domain=.agentmine.org"),u.push("Secure")),s.cookie=u.join("; ")}catch{}}function W(e=globalThis.location,s=globalThis.history){try{if(!e?.search)return null;let a=new URLSearchParams(e.search),o=a.get("ui");if(!o)return null;let[i,r,u]=o.split(","),k=$({theme:i,skin:r,hand:u});a.delete("ui");let h=a.toString(),f=e.pathname+(h?`?${h}`:"")+(e.hash||"");return s?.replaceState&&s.replaceState(null,"",f),k}catch{return null}}function I(e=null){let s=e?$(e):x();return`${s.theme},${s.skin},${s.hand}`}function x(e="agentmine_ui_prefs_v1",s=globalThis.localStorage){let a=W();if(a)return T(a,e,s),a;let o=K();if(o){try{s?.setItem?.(e,JSON.stringify(o))}catch{}return o}let i=()=>{let r=!!globalThis.window?.matchMedia?.("(prefers-color-scheme: light)")?.matches;return{...w,theme:r?"light":w.theme}};try{let r=s?.getItem?.(e);return r?$(JSON.parse(r)):i()}catch{return i()}}function T(e,s="agentmine_ui_prefs_v1",a=globalThis.localStorage){let o=$(e);try{a?.setItem?.(s,JSON.stringify(o))}catch{}return Y(o),o}function E(e,s=globalThis.document?.documentElement){let a=$(e);return s?.setAttribute&&(s.setAttribute("data-skin",a.skin),s.setAttribute("data-theme",a.theme),s.setAttribute("data-hand",a.hand)),a}function X(e,s,a,o,i=36){let r=a-e,u=o-s;return Math.abs(r)<i||Math.abs(r)<=Math.abs(u)*1.4?null:r>0?"right":"left"}function U(e,{onHandChange:s,thresholdPx:a=36}={}){if(!e?.addEventListener||typeof s!="function")return()=>{};let o=0,i=0,r=!1,u=h=>{let f=h.touches?.[0]||h;typeof f?.clientX=="number"&&(o=f.clientX,i=f.clientY,r=!0)},k=h=>{if(!r)return;r=!1;let f=h.changedTouches?.[0]||h;if(typeof f?.clientX!="number")return;let B=X(o,i,f.clientX,f.clientY,a);B&&s(B)};return e.addEventListener("touchstart",u,{passive:!0}),e.addEventListener("touchend",k,{passive:!0}),()=>{e.removeEventListener("touchstart",u),e.removeEventListener("touchend",k)}}var y=location.protocol==="chrome-extension:"?"https://bridge.agentmine.org":location.origin,g=typeof chrome<"u"&&!!(chrome.runtime&&chrome.runtime.id),D=g&&!location.search.includes("full=1")&&!location.search.includes("sidepanel=1"),C=6,l={folder:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor"><path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7z"/></svg>',users:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor"><path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/></svg>',browser:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor"><rect x="3" y="4" width="18" height="16" rx="2"/><path d="M3 10h18"/></svg>',shield:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/></svg>',activity:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor"><polyline points="22 12 18 12 15 21 9 3 6 12 2 12"/></svg>',sliders:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><line x1="4" y1="21" x2="4" y2="14"/><line x1="4" y1="10" x2="4" y2="3"/><line x1="12" y1="21" x2="12" y2="12"/><line x1="12" y1="8" x2="12" y2="3"/><line x1="20" y1="21" x2="20" y2="16"/><line x1="20" y1="12" x2="20" y2="3"/><line x1="1" y1="14" x2="7" y2="14"/><line x1="9" y1="8" x2="15" y2="8"/><line x1="17" y1="16" x2="23" y2="16"/></svg>',pause:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="6" y="4" width="4" height="16"/><rect x="14" y="4" width="4" height="16"/></svg>',play:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polygon points="5 3 19 12 5 21 5 3"/></svg>',ext:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/><polyline points="15 3 21 3 21 9"/><line x1="10" y1="14" x2="21" y2="3"/></svg>',plus:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/></svg>',copy:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="9" y="9" width="13" height="13" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/></svg>',trash:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/><path d="M10 11v6M14 11v6"/></svg>',link:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71"/><path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71"/></svg>',edit:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"/></svg>',terminal:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="4 17 10 11 4 5"/><line x1="12" y1="19" x2="20" y2="19"/></svg>'};function n(e){return String(e??"").replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;").replace(/"/g,"&quot;").replace(/'/g,"&#39;")}function Z(){let e=location.hash.replace("#","");if(["folders","users","browsers","permissions","activity"].includes(e))return e;let s=localStorage.getItem("am_bridge_tab");return s&&["folders","users","browsers","permissions","activity"].includes(s)?s:"folders"}var Q=E(x()),t={loading:!0,signedIn:!1,user:null,ownTenant:"",activeTenant:localStorage.getItem("am_bridge_tenant")||"",sharedTenants:[],accountUrl:"https://auth.agentmine.org/account",signInUrl:"https://auth.agentmine.org/login?redirect=https%3A%2F%2Fbridge.agentmine.org&auto=1",extSignInUrl:"https://auth.agentmine.org/login?redirect=https%3A%2F%2Fbridge.agentmine.org%2Fauth%2Fextension-complete&auto=1",extSessionToken:"",extStatus:null,activeTabHost:"",prefs:Q,controlsOpen:!1,tab:Z(),barsHidden:!1,toast:"",devTelemetry:localStorage.getItem("am_bridge_dev_telemetry")==="1",activeFolderId:localStorage.getItem("am_bridge_folder")||"root",allFolders:[],effective:null,q:"",scope:"effective",filter:"all",sort:"updated_desc",groupBy:"",page:1,listData:{items:[],total:0,groups:null},selectedIds:new Set,showCreate:!1,editingItem:null,linkingItem:null,revealedSecret:null,rpcOutput:null},A=null,L=null,P=null;function c(e){t.toast=e;let s=document.getElementById("toastBox");s?(s.textContent=e,s.style.display="block"):d(),A&&clearTimeout(A),A=setTimeout(()=>{t.toast="";let a=document.getElementById("toastBox");a&&(a.style.display="none")},3200)}function S(e){t.prefs=E(T({...t.prefs,...e})),d()}async function H(e,s="Copied"){try{await navigator.clipboard.writeText(e),c(s)}catch{c("Clipboard unavailable")}}async function v(e,s={}){let a=new Headers(s.headers||{});s.body&&!a.has("Content-Type")&&a.set("Content-Type","application/json"),t.extSessionToken&&a.set("Authorization",`Bearer ${t.extSessionToken}`),t.activeTenant&&a.set("X-Bridge-Tenant",t.activeTenant);let o=await fetch(`${y}${e}`,{...s,headers:a,credentials:"include"}),i=await o.json().catch(()=>({}));if(!o.ok)throw new Error(i.error||`Request failed (${o.status})`);return i}async function ee(){if(g)try{let e=await chrome.storage.local.get(["am_session_token"]);e.am_session_token&&(t.extSessionToken=e.am_session_token),t.extStatus=await chrome.runtime.sendMessage({type:"GET_STATUS"}).catch(()=>null);let a=(await chrome.tabs.query({active:!0,currentWindow:!0}).catch(()=>[]))[0]?.url||"";(a.startsWith("http://")||a.startsWith("https://"))&&(t.activeTabHost=new URL(a).hostname)}catch{}}async function R(){t.loading=!0,d(),await ee();try{let e=await v("/api/v4/auth/me");t.signedIn=!!e.signedIn,t.user=e.user||null,t.ownTenant=e.ownTenant||"",t.sharedTenants=e.sharedTenants||[],e.accountUrl&&(t.accountUrl=e.accountUrl),e.signInUrl&&(t.signInUrl=e.signInUrl),e.extSignInUrl&&(t.extSignInUrl=e.extSignInUrl);let s=new Set([t.ownTenant,...t.sharedTenants.map(a=>a.tenant)]);(!t.activeTenant||!s.has(t.activeTenant))&&(t.activeTenant=t.ownTenant,localStorage.setItem("am_bridge_tenant",t.activeTenant)),t.signedIn&&(await b(),await p())}catch(e){t.signedIn=!1,c(e.message)}finally{t.loading=!1,d()}}async function b(){let e=await v("/api/v4/folders?limit=50&offset=0&sort=name_asc");t.allFolders=e.items||[],t.allFolders.some(s=>s.id===t.activeFolderId)||(t.activeFolderId="root",localStorage.setItem("am_bridge_folder","root")),t.effective=await v(`/api/v4/folders/${encodeURIComponent(t.activeFolderId)}/effective`)}async function p(){if(!t.signedIn)return;let e=(t.page-1)*C,s=new URLSearchParams({folderId:t.activeFolderId,scope:t.tab==="folders"?"all":t.scope,q:t.q,filter:t.filter,sort:t.sort,groupBy:t.groupBy,limit:String(C),offset:String(e)}),a=await v(`/api/v4/${t.tab}?${s.toString()}`);t.listData={items:a.items||[],total:Number(a.total||0),groups:a.groups||null},g&&(t.tab==="browsers"||t.tab==="activity")&&(t.extStatus=await chrome.runtime.sendMessage({type:"GET_STATUS"}).catch(()=>t.extStatus))}function te(e){if(e===t.tab){window.scrollTo({top:0,behavior:"smooth"});return}t.tab=e,t.q="",t.filter="all",t.groupBy="",t.page=1,t.listData={items:[],total:0,groups:null},t.showCreate=!1,t.editingItem=null,t.linkingItem=null,t.rpcOutput=null,t.controlsOpen=!1,t.selectedIds.clear(),t.barsHidden=!1,localStorage.setItem("am_bridge_tab",e),history.replaceState(null,"",`${location.pathname}${location.search}#${e}`),d(),p().then(()=>m()),window.scrollTo({top:0})}async function F(e){t.activeFolderId=e||"root",t.page=1,t.selectedIds.clear(),localStorage.setItem("am_bridge_folder",t.activeFolderId),await b(),await p(),d()}async function ae(e){t.activeTenant=e,t.activeFolderId="root",t.page=1,t.controlsOpen=!1,t.selectedIds.clear(),localStorage.setItem("am_bridge_tenant",e),localStorage.setItem("am_bridge_folder","root"),await b(),await p(),d(),c(e===t.ownTenant?"Switched to your folders":"Switched to shared folders")}async function se(){let e=encodeURIComponent(I(t.prefs));if(g){let s=`${t.extSignInUrl}&ui=${e}`;try{await chrome.runtime.sendMessage({type:"START_SIGN_IN",url:s}),c("Opening AgentMine Sign In...")}catch{window.open(s,"_blank")}return}window.location.href=`${t.signInUrl}&ui=${e}`}async function ne(){try{await v("/api/v4/auth/signout",{method:"POST"})}catch{}t.signedIn=!1,t.user=null,t.extSessionToken="",t.controlsOpen=!1,t.revealedSecret=null,g&&(await chrome.storage.local.remove(["am_session_token"]),await chrome.runtime.sendMessage({type:"SIGN_OUT"}).catch(()=>{})),d(),c("Signed out")}async function oe(){if(g)try{let e=await chrome.runtime.sendMessage({type:"GET_DEVICE_INFO"}),s=await v("/api/v4/browsers",{method:"POST",body:JSON.stringify({id:e.browserId,name:`${e.browserName} on ${e.device}`,device:e.device,os:e.os,browserName:e.browserName,extVersion:e.extVersion,folderId:t.activeFolderId})});await chrome.runtime.sendMessage({type:"SAVE_BROWSER_PAIRING",browserId:s.item.id,browserToken:s.item.browserToken,bridgeOrigin:y}),await b(),await p(),d(),c(`Paired "${s.item.name}" to ${t.effective?.folder?.path||"/"}`)}catch(e){c(e.message)}}async function ie(){if(t.activeTabHost)try{await v("/api/v4/permissions",{method:"POST",body:JSON.stringify({name:`Allow ${t.activeTabHost}`,actions:["read","interact"],domains:[t.activeTabHost],mode:"ask",folderId:t.activeFolderId})}),await b(),await p(),d(),c(`Added Ask-First permission for ${t.activeTabHost}`)}catch(e){c(e.message)}}async function re(e,s,a){c(`Running ${a} on ${s}...`);try{let o=await v("/api/v4/rpc",{method:"POST",body:JSON.stringify({folderId:t.activeFolderId,browserId:e,action:a})});t.rpcOutput={browserName:s,action:a,ok:!0,latencyMs:o.latencyMs||0,text:JSON.stringify(o.result,null,2).slice(0,1400)}}catch(o){t.rpcOutput={browserName:s,action:a,ok:!1,latencyMs:0,text:o.message}}t.toast="",d()}function le(e){return`curl -X POST ${y}/api/v4/rpc \\
  -H "Authorization: Bearer YOUR_API_KEY" \\
  -H "Content-Type: application/json" \\
  -d '{"folderId":"${t.activeFolderId}","browserId":"${e}","action":"list_tabs"}'`}function G(){if(!t.controlsOpen)return"";let e=t.signedIn&&t.sharedTenants.length>0?`
      <div class="form-box" style="border-top:1px solid var(--border); padding-top:8px;">
        <span class="ag-kv-label">Folder Tree</span>
        <select class="select" data-action="switch-tenant" aria-label="Choose personal or shared folders">
          <option value="${n(t.ownTenant)}" ${t.activeTenant===t.ownTenant?"selected":""}>My Folders (${n(t.user?.email||"Personal")})</option>
          ${t.sharedTenants.map(s=>`<option value="${n(s.tenant)}" ${t.activeTenant===s.tenant?"selected":""}>Shared by ${n(s.ownerName)}</option>`).join("")}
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
          <button type="button" class="btn ${t.prefs.theme==="light"?"primary":""}" data-set-theme="light">Light</button>
          <button type="button" class="btn ${t.prefs.theme==="dark"?"primary":""}" data-set-theme="dark">Dark</button>
        </div>
      </div>

      <div class="form-box">
        <span class="ag-kv-label">Skin</span>
        <div class="skin-grid">
          ${M.map(s=>`<button type="button" class="btn ${t.prefs.skin===s.id?"active-soft":""}" data-set-skin="${s.id}">${s.label}</button>`).join("")}
        </div>
      </div>

      <div class="form-box">
        <span class="ag-kv-label">Thumb Hand</span>
        <div class="toolbar-grid cols-2">
          <button type="button" class="btn ${t.prefs.hand==="left"?"primary":""}" data-set-hand="left">Left Hand</button>
          <button type="button" class="btn ${t.prefs.hand==="right"?"primary":""}" data-set-hand="right">Right Hand</button>
        </div>
      </div>

      ${e}

      ${t.signedIn?`<div class="action-group" style="border-top:1px solid var(--border); padding-top:8px; justify-content:space-between;">
               <a class="btn" href="${n(t.accountUrl)}?ui=${encodeURIComponent(I(t.prefs))}" target="_blank" rel="noreferrer">Account</a>
               <button type="button" class="btn danger" data-action="sign-out">Sign Out</button>
             </div>`:""}
    </div>
  `}function de(){return`
    <div class="app-shell">
      <header class="ui-topbar">
        <div class="topbar-inner">
          <div class="topbar-left">
            <span class="brand-mark">${l.shield} Browser Bridge</span>
          </div>
          <div class="topbar-right">
            ${D?`<button type="button" class="btn icon-only" data-action="open-full" aria-label="Open in full tab">${l.ext}</button>`:""}
            <button type="button" class="btn icon-only" data-action="toggle-controls" aria-label="Appearance and controls">${l.sliders}</button>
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
            <div class="ag-kv-val">4.1.0</div>
          </div>

          <div class="action-group">
            <a class="btn" href="${y}/downloads/agentmine-browser-bridge.zip" download>Extension (.zip)</a>
            <a class="btn" href="${y}/downloads/agentmine-browser-bridge.crx" download>Signed (.crx)</a>
            <a class="btn" href="${y}/privacy" target="_blank" rel="noreferrer">Privacy</a>
          </div>
        </section>
      </main>
      <div class="toast" id="toastBox" style="display:${t.toast?"block":"none"}">${n(t.toast)}</div>
    </div>
  `}function ce(){let e=t.allFolders.map(o=>`<option value="${n(o.id)}" ${o.id===t.activeFolderId?"selected":""}>${n(o.path)}${o.effectivePaused?" (Paused)":""}</option>`).join(""),s=!!t.effective?.folder?.paused,a=!!t.effective?.isPaused;return`
    <header class="ui-topbar">
      <div class="topbar-inner">
        <div class="topbar-left">
          <select class="folder-picker" data-action="select-folder" aria-label="Active folder">
            ${e||'<option value="root">/</option>'}
          </select>
          <button type="button" class="btn ${a?"warn":""}" data-action="toggle-pause">
            ${s?l.play:l.pause}
            <span>${s?"Resume":"Pause"}</span>
          </button>
        </div>
        <div class="topbar-right">
          ${D?`<button type="button" class="btn icon-only" data-action="open-full" aria-label="Open in full tab">${l.ext}</button>`:""}
          <button type="button" class="btn" data-action="toggle-controls" aria-label="Appearance and account controls">
            ${l.sliders}
            <span>Controls</span>
          </button>
        </div>
      </div>
    </header>
  `}function ue(){return`
    <nav class="ui-bottom-nav" id="bottomNav" aria-label="Main sections">
      <div class="nav-grid">
        ${[{id:"folders",label:"Folders",icon:l.folder},{id:"users",label:"Users",icon:l.users},{id:"browsers",label:"Browsers",icon:l.browser},{id:"permissions",label:"Permissions",icon:l.shield},{id:"activity",label:"Activity",icon:l.activity}].map(s=>`
            <button type="button" class="nav-btn ${t.tab===s.id?"active":""}" data-nav="${s.id}">
              ${s.icon}
              <span>${s.label}</span>
            </button>`).join("")}
      </div>
    </nav>
  `}function pe(){if(t.tab!=="folders"||!t.effective)return"";let e=t.effective,s=e.ancestors.map((o,i)=>`
      ${i>0?'<span class="crumb-sep">/</span>':""}
      <button type="button" class="crumb-btn ${o.id===e.folder.id?"active":""}" data-open-folder="${n(o.id)}">
        ${o.id==="root"?"root (/)":n(o.name)}
      </button>`).join(""),a=(e.children||[]).map(o=>`
      <button type="button" class="btn" data-open-folder="${n(o.id)}">${l.folder} ${n(o.name)}</button>`).join("");return`
    <section class="card">
      <div class="card-head">
        <div>
          <h2 class="card-title">Current Folder</h2>
          <div class="breadcrumbs" style="margin-top:6px;">${s}</div>
        </div>
        <span class="badge ${e.isPaused?"danger":"ok"}">${e.isPaused?"Paused":"Active"}</span>
      </div>

      ${a?`<div class="form-box">
               <span class="ag-kv-label">Subfolders Here</span>
               <div class="action-group">${a}</div>
             </div>`:""}

      <div class="ag-kv-grid">
        <div class="ag-kv-label">Users</div>
        <div class="ag-kv-val">${e.users.length} active (${e.users.filter(o=>o.inherited).length} inherited)</div>
        <div class="ag-kv-label">Browsers</div>
        <div class="ag-kv-val">${e.browsers.length} paired (${e.browsers.filter(o=>o.status==="online").length} online)</div>
        <div class="ag-kv-label">Permissions</div>
        <div class="ag-kv-val">${e.permissions.length} ${e.permissions.length===1?"rule":"rules"} (${e.permissions.filter(o=>o.inherited).length} inherited)</div>
      </div>
    </section>
  `}function ve(){if(t.editingItem){let{entity:s,item:a}=t.editingItem,o=t.allFolders.filter(i=>i.id!==a.id).map(i=>`<option value="${n(i.id)}" ${i.id===(a.parentId||"root")?"selected":""}>Parent: ${n(i.path)}</option>`).join("");if(s==="folders")return`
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
      `}}if(!t.showCreate)return"";let e=t.allFolders.map(s=>`<option value="${n(s.id)}" ${s.id===t.activeFolderId?"selected":""}>Inside: ${n(s.path)}</option>`).join("");return t.tab==="folders"?`
      <form class="subtle-box form-box" id="createForm">
        <input class="input" name="name" placeholder="Folder name (e.g., Marketing or Client-A)" required />
        <select class="select" name="parentId">${e}</select>
        <div class="action-group">
          <button type="submit" class="btn primary">Create Folder</button>
          <button type="button" class="btn" data-action="close-create">Cancel</button>
        </div>
      </form>
    `:t.tab==="users"?`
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
          <button type="submit" class="btn primary">Create &amp; Link to ${n(t.effective?.folder?.path||"/")}</button>
          <button type="button" class="btn" data-action="close-create">Cancel</button>
        </div>
      </form>
    `:t.tab==="browsers"?`
      <div class="subtle-box form-box">
        <div class="card-head">
          <span class="card-title">Pair a Browser Automatically</span>
          <button type="button" class="btn" data-action="close-create">Close</button>
        </div>
        <p class="card-sub">Install the extension on Chrome, Brave, or Android Quetta, sign in with AgentMine, and tap <strong>Pair This Browser</strong>. Device, OS, Browser, and ID are detected automatically.</p>
        <div class="action-group">
          <a class="btn primary" href="${y}/downloads/agentmine-browser-bridge.zip" download>Download Extension (.zip)</a>
          <a class="btn" href="${y}/downloads/agentmine-browser-bridge.crx" download>Signed (.crx)</a>
        </div>
        <details style="margin-top:6px;">
          <summary>Advanced: Generate Manual Token (Headless / Custom Client)</summary>
          <form class="form-box" id="createForm" style="margin-top:8px;">
            <input class="input" name="name" placeholder="Browser label (e.g., Server Chrome)" required />
            <button type="submit" class="btn">Generate Browser Token</button>
          </form>
        </details>
      </div>
    `:t.tab==="permissions"?`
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
    `:""}function be(){if(!t.linkingItem)return"";let{type:e,id:s,name:a}=t.linkingItem,o=t.allFolders.map(i=>`<option value="${n(i.id)}">${n(i.path)}</option>`).join("");return`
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
      <input type="hidden" name="targetType" value="${n(e)}" />
      <input type="hidden" name="targetId" value="${n(s)}" />
    </form>
  `}function me(){let e=t.tab==="activity",s={folders:'<option value="all">Status: All</option><option value="active">Active</option><option value="paused">Paused</option>',users:'<option value="all">Type: All</option><option value="api_key">API Keys</option><option value="human">Humans</option><option value="revoked">Revoked</option>',browsers:'<option value="all">Status: All</option><option value="online">Online</option><option value="offline">Offline</option>',permissions:'<option value="all">Mode: All</option><option value="auto">Auto</option><option value="ask">Ask First</option><option value="blocked">Blocked</option>',activity:'<option value="all">Outcome: All</option><option value="allowed">Allowed</option><option value="ask">Ask First</option><option value="denied">Denied</option>'},a={folders:'<option value="">Group: None</option><option value="effectivePaused">Group: Paused State</option>',users:'<option value="">Group: None</option><option value="kind">Group: Type</option><option value="status">Group: Status</option>',browsers:'<option value="">Group: None</option><option value="status">Group: Status</option><option value="os">Group: OS</option>',permissions:'<option value="">Group: None</option><option value="mode">Group: Mode</option>',activity:'<option value="">Group: None</option><option value="outcome">Group: Outcome</option><option value="action">Group: Action</option>'};return`
    <section class="card">
      <div class="card-head">
        <div>
          <h1 class="card-title" style="font-size:16px; text-transform:capitalize;">${n(t.tab)}</h1>
          <p class="card-sub">
            ${t.activeTenant!==t.ownTenant?`Shared tree \xB7 ${n(t.effective?.folder?.path||"/")}`:n(t.effective?.folder?.path||"/")}
          </p>
        </div>
        <div class="action-group">
          ${g&&t.activeTabHost&&t.tab==="permissions"?`<button type="button" class="btn" data-action="allow-active-site">Allow ${n(t.activeTabHost)}</button>`:""}
          ${t.tab==="browsers"&&g?`<button type="button" class="btn primary" data-action="pair-browser">${l.plus} ${t.extStatus?.paired?"Re-Pair Browser":"Pair This Browser"}</button>`:e?'<button type="button" class="btn" data-action="refresh">Refresh</button>':`<button type="button" class="btn primary" data-action="toggle-create">${l.plus} ${t.tab==="browsers"?"Pair Browser":"New"}</button>`}
        </div>
      </div>

      ${ve()}

      <input class="input" id="searchInput" type="search" value="${n(t.q)}" placeholder="Search ${n(t.tab)}..." />

      <div class="toolbar-grid cols-4">
        <select class="select" id="filterSelect" aria-label="Filter items">
          ${s[t.tab]||""}
        </select>
        <select class="select" id="sortSelect" aria-label="Sort items">
          <option value="updated_desc" ${t.sort==="updated_desc"?"selected":""}>Sort: Newest</option>
          <option value="name_asc" ${t.sort==="name_asc"?"selected":""}>Sort: Name A-Z</option>
          <option value="updated_asc" ${t.sort==="updated_asc"?"selected":""}>Sort: Oldest</option>
        </select>
        ${t.tab!=="folders"&&t.tab!=="activity"?`<select class="select" id="scopeSelect" aria-label="Folder scope">
                <option value="effective" ${t.scope==="effective"?"selected":""}>Scope: Effective Here</option>
                <option value="direct" ${t.scope==="direct"?"selected":""}>Scope: Direct Here</option>
                <option value="all" ${t.scope==="all"?"selected":""}>Scope: All Folders</option>
              </select>`:""}
        <select class="select" id="groupSelect" aria-label="Group by">
          ${a[t.tab]||""}
        </select>
      </div>
    </section>
  `}function ge(){return!t.listData.groups||t.listData.groups.length===0?"":`
    <div class="card">
      <span class="card-title">Grouped Summary</span>
      <div class="ag-kv-grid">
        ${t.listData.groups.map(e=>`<div class="ag-kv-label">${n(e.key)}</div><div class="ag-kv-val">${e.count}</div>`).join("")}
      </div>
    </div>
  `}function fe(){let e=t.selectedIds.size;if(e===0||t.tab==="activity")return"";let s=t.allFolders.map(a=>`<option value="${n(a.id)}">${n(a.path)}</option>`).join("");return`
    <div class="card">
      <div class="card-head">
        <span class="card-title">${e} selected</span>
        <button type="button" class="btn" data-action="clear-selection">Clear</button>
      </div>
      <div class="toolbar-grid cols-2">
        <select class="select" id="batchTargetFolder">${s}</select>
        <div class="action-group">
          <button type="button" class="btn" data-batch="link">${l.link} Link</button>
          <button type="button" class="btn" data-batch="move">Move</button>
          ${t.tab==="permissions"?'<button type="button" class="btn" data-batch="copy">Copy</button>':""}
          ${t.tab!=="folders"?'<button type="button" class="btn" data-batch="unlink">Unlink Here</button>':""}
          <button type="button" class="btn danger" data-batch="delete">${l.trash} Delete</button>
        </div>
      </div>
    </div>
  `}function he(e){let s=t.selectedIds.has(e.id)?"checked":"";if(t.tab==="folders"){let i=e.id===t.activeFolderId;return`
      <article class="card">
        <div class="card-head">
          <div class="check-row">
            ${e.id!=="root"?`<input type="checkbox" data-select="${n(e.id)}" ${s} aria-label="Select folder" />`:""}
            <h2 class="card-title mono">${n(e.path)}</h2>
          </div>
          <span class="badge ${e.effectivePaused?"danger":i?"ok":""}">
            ${e.effectivePaused?"Paused":i?"Selected":"Active"}
          </span>
        </div>

        <div class="ag-kv-grid">
          <div class="ag-kv-label">Users</div>
          <div class="ag-kv-val">${e.counts?.users??0}</div>
          <div class="ag-kv-label">Browsers</div>
          <div class="ag-kv-val">${e.counts?.browsers??0}</div>
          <div class="ag-kv-label">Permissions</div>
          <div class="ag-kv-val">${e.counts?.permissions??0}</div>
        </div>

        <div class="card-actions">
          <div class="action-group">
            <button type="button" class="btn ${i?"primary":""}" data-open-folder="${n(e.id)}" ${i?"disabled":""}>
              ${i?"Current":"Open"}
            </button>
            ${e.id!=="root"?`<button type="button" class="btn" data-edit-item="${n(e.id)}">${l.edit} Edit</button>`:""}
            <button type="button" class="btn" data-pause-folder="${n(e.id)}" data-paused="${e.paused?"1":"0"}">
              ${e.paused?"Resume":"Pause"}
            </button>
            ${e.id!=="root"?`<button type="button" class="btn" data-link-open="folder" data-id="${n(e.id)}" data-name="${n(e.path)}">${l.link} Link</button>`:""}
          </div>
          ${e.id!=="root"?`<button type="button" class="btn danger" data-delete-item="folders" data-id="${n(e.id)}" data-name="${n(e.path)}">${l.trash}</button>`:""}
        </div>
      </article>
    `}if(t.tab==="users"){let i=(e.backlinks||[]).map(r=>r.path).join(", ")||"None";return`
      <article class="card">
        <div class="card-head">
          <div class="check-row">
            <input type="checkbox" data-select="${n(e.id)}" ${s} aria-label="Select user" />
            <div>
              <h2 class="card-title">${n(e.name)}</h2>
              <p class="card-sub">${e.kind==="api_key"?"API Key":"Human Account (Multi-User)"}</p>
            </div>
          </div>
          <span class="badge ${e.status==="active"?"ok":"danger"}">${n(e.status)}</span>
        </div>

        <div class="ag-kv-grid">
          ${e.keyPrefix?`<div class="ag-kv-label">Key Prefix</div><div class="ag-kv-val mono">${n(e.keyPrefix)}</div>`:""}
          ${e.email?`<div class="ag-kv-label">Email</div><div class="ag-kv-val">${n(e.email)}</div>`:""}
          <div class="ag-kv-label">Source</div>
          <div class="ag-kv-val">${e.inherited?`Inherited from ${n(e.sourceFolderPath)}`:"Direct"}</div>
          <div class="ag-kv-label">Folders</div>
          <div class="ag-kv-val mono">${n(i)}</div>
        </div>

        <div class="card-actions">
          <div class="action-group">
            <button type="button" class="btn" data-edit-item="${n(e.id)}">${l.edit} Edit</button>
            <button type="button" class="btn" data-link-open="user" data-id="${n(e.id)}" data-name="${n(e.name)}">${l.link} Link</button>
          </div>
          <div class="action-group">
            ${!e.inherited&&(e.backlinks||[]).some(r=>r.folderId===t.activeFolderId)?`<button type="button" class="btn" data-unlink="user" data-id="${n(e.id)}">Unlink</button>`:""}
            <button type="button" class="btn danger" data-delete-item="users" data-id="${n(e.id)}" data-name="${n(e.name)}" data-refs="${(e.backlinks||[]).length}">${l.trash}</button>
          </div>
        </div>
      </article>
    `}if(t.tab==="browsers"){let i=(e.backlinks||[]).map(r=>r.path).join(", ")||"None";return`
      <article class="card">
        <div class="card-head">
          <div class="check-row">
            <input type="checkbox" data-select="${n(e.id)}" ${s} aria-label="Select browser" />
            <div>
              <h2 class="card-title">${n(e.name)}</h2>
              <p class="card-sub mono">${n(e.id)}</p>
            </div>
          </div>
          <span class="badge ${e.status==="online"?"ok":""}">${n(e.status)}</span>
        </div>

        <div class="ag-kv-grid">
          <div class="ag-kv-label">Device</div>
          <div class="ag-kv-val">${n(e.device)} (${n(e.os)})</div>
          <div class="ag-kv-label">Browser</div>
          <div class="ag-kv-val">${n(e.browserName)} v${n(e.extVersion)}</div>
          <div class="ag-kv-label">Source</div>
          <div class="ag-kv-val">${e.inherited?`Inherited from ${n(e.sourceFolderPath)}`:"Direct"}</div>
          <div class="ag-kv-label">Folders</div>
          <div class="ag-kv-val mono">${n(i)}</div>
        </div>

        <div class="card-actions">
          <div class="action-group">
            <button type="button" class="btn primary" data-test-rpc="list_tabs" data-id="${n(e.id)}" data-name="${n(e.name)}">${l.terminal} Test Tabs</button>
            <button type="button" class="btn" data-edit-item="${n(e.id)}">${l.edit} Edit</button>
            <button type="button" class="btn" data-link-open="browser" data-id="${n(e.id)}" data-name="${n(e.name)}">${l.link} Link</button>
            <button type="button" class="btn" data-copy-curl="${n(e.id)}">${l.copy} API</button>
          </div>
          <div class="action-group">
            ${!e.inherited&&(e.backlinks||[]).some(r=>r.folderId===t.activeFolderId)?`<button type="button" class="btn" data-unlink="browser" data-id="${n(e.id)}">Unlink</button>`:""}
            <button type="button" class="btn danger" data-delete-item="browsers" data-id="${n(e.id)}" data-name="${n(e.name)}" data-refs="${(e.backlinks||[]).length}">${l.trash}</button>
          </div>
        </div>
      </article>
    `}if(t.tab==="permissions"){let i=(e.backlinks||[]).map(u=>u.path).join(", ")||"None",r=e.mode==="auto"?"ok":e.mode==="blocked"?"danger":"warn";return`
      <article class="card">
        <div class="card-head">
          <div class="check-row">
            <input type="checkbox" data-select="${n(e.id)}" ${s} aria-label="Select permission" />
            <h2 class="card-title">${n(e.name)}</h2>
          </div>
          <span class="badge ${r}">${n(e.mode)}</span>
        </div>

        <div class="ag-kv-grid">
          <div class="ag-kv-label">Actions</div>
          <div class="ag-kv-val">${n((e.actions||[]).join(", "))}</div>
          <div class="ag-kv-label">Domains</div>
          <div class="ag-kv-val mono">${n((e.domains||[]).join(", "))}</div>
          <div class="ag-kv-label">Source</div>
          <div class="ag-kv-val">${e.inherited?`Inherited from ${n(e.sourceFolderPath)}`:"Direct"}</div>
          <div class="ag-kv-label">Folders</div>
          <div class="ag-kv-val mono">${n(i)}</div>
        </div>

        <div class="card-actions">
          <div class="action-group">
            <button type="button" class="btn" data-edit-item="${n(e.id)}">${l.edit} Edit</button>
            <button type="button" class="btn" data-link-open="permission" data-id="${n(e.id)}" data-name="${n(e.name)}">${l.link} Link</button>
            <button type="button" class="btn" data-cycle-mode="${n(e.id)}" data-mode="${n(e.mode)}">Cycle Mode</button>
          </div>
          <div class="action-group">
            ${!e.inherited&&(e.backlinks||[]).some(u=>u.folderId===t.activeFolderId)?`<button type="button" class="btn" data-unlink="permission" data-id="${n(e.id)}">Unlink</button>`:""}
            <button type="button" class="btn danger" data-delete-item="permissions" data-id="${n(e.id)}" data-name="${n(e.name)}" data-refs="${(e.backlinks||[]).length}">${l.trash}</button>
          </div>
        </div>
      </article>
    `}let a=e.outcome==="allowed"?"ok":e.outcome==="denied"?"danger":"warn",o=String(e.timestamp||"").replace("T"," ").slice(0,19)||"Just now";return`
    <article class="card">
      <div class="card-head">
        <div>
          <h2 class="card-title mono">${n(e.action||"action")}</h2>
          <p class="card-sub">${n(o)}</p>
        </div>
        <span class="badge ${a}">${n(e.outcome||"info")}</span>
      </div>
      <div class="ag-kv-grid">
        <div class="ag-kv-label">Caller</div>
        <div class="ag-kv-val">${n(e.callerName||e.callerId||"System")}</div>
        <div class="ag-kv-label">Target</div>
        <div class="ag-kv-val mono">${n(e.targetUrl||e.browserId||"-")}</div>
        <div class="ag-kv-label">Detail</div>
        <div class="ag-kv-val">${n(e.detail||"-")}</div>
        <div class="ag-kv-label">Latency</div>
        <div class="ag-kv-val">${e.latencyMs??0} ms</div>
      </div>
    </article>
  `}function j(){let e=t.listData.total,s=Math.max(1,Math.ceil(e/C)),a=t.listData.items.length>0?t.listData.items.map(he).join(""):`<div class="card"><p class="card-sub" style="text-align:center;">No ${n(t.tab)} match this view yet.</p></div>`;return`
    ${ge()}
    ${fe()}
    ${a}
    <div class="card pager">
      <span>Page ${t.page} of ${s} (${e} total)</span>
      <div class="action-group">
        <button type="button" class="btn" data-page="${t.page-1}" ${t.page<=1?"disabled":""}>Prev</button>
        <button type="button" class="btn" data-page="${t.page+1}" ${t.page>=s?"disabled":""}>Next</button>
      </div>
    </div>
  `}function m(){let e=document.getElementById("listZone");if(!e){d();return}e.innerHTML=j(),z(e)}function ye(){if(!t.rpcOutput)return"";let e=t.rpcOutput;return`
    <section class="card">
      <div class="card-head">
        <div>
          <h2 class="card-title">Live API Test: ${n(e.action)} on ${n(e.browserName)}</h2>
          <p class="card-sub">${e.ok?`Succeeded in ${e.latencyMs} ms`:"Failed"}</p>
        </div>
        <button type="button" class="btn" data-action="dismiss-rpc">Close</button>
      </div>
      <pre class="code-block">${n(e.text)}</pre>
    </section>
  `}function ke(){if(t.tab!=="activity")return"";let e=typeof performance<"u"&&performance.memory?`${(performance.memory.usedJSHeapSize/(1024*1024)).toFixed(1)} MB`:"Browser managed";return`
    <section class="card">
      <div class="card-head">
        <div>
          <h2 class="card-title">Resource Telemetry (Dev)</h2>
          <p class="card-sub">Off by default for store builds. Toggle on to inspect runtime health.</p>
        </div>
        <button type="button" class="btn ${t.devTelemetry?"primary":""}" data-action="toggle-telemetry">
          ${t.devTelemetry?"On":"Off"}
        </button>
      </div>
      ${t.devTelemetry?`<div class="ag-kv-grid">
              <div class="ag-kv-label">Runtime</div>
              <div class="ag-kv-val">${g?"MV3 Extension (Event-Driven WS)":"Web Dashboard"}</div>
              <div class="ag-kv-label">WS Status</div>
              <div class="ag-kv-val">${n(t.extStatus?.wsState||"N/A (Web view)")}</div>
              <div class="ag-kv-label">Reconnects</div>
              <div class="ag-kv-val">${n(t.extStatus?.reconnectCount??0)}</div>
              <div class="ag-kv-label">JS Heap</div>
              <div class="ag-kv-val">${n(e)}</div>
            </div>`:""}
    </section>
  `}function d(){let e=document.getElementById("app");if(!e)return;if(t.loading){e.innerHTML='<div class="main-wrap"><div class="card"><span class="card-sub">Loading Browser Bridge...</span></div></div>';return}if(!t.signedIn){e.innerHTML=de(),q();return}let a=!!t.effective?.isPaused?`<div class="paused-banner">
         <span>Paused at ${n(t.effective?.pausedBy?.path||"/")} \u2014 API commands blocked here and in subfolders.</span>
         <button type="button" class="btn" data-action="resume-ancestor" data-id="${n(t.effective?.pausedBy?.id||t.activeFolderId)}">Resume</button>
       </div>`:"",o=t.revealedSecret?`<div class="secret-reveal">
         <div class="card-head">
           <span class="card-title">${n(t.revealedSecret.label)} (shown once)</span>
           <button type="button" class="btn" data-action="dismiss-secret">Done</button>
         </div>
         <div class="mono" style="word-break:break-all;">${n(t.revealedSecret.value)}</div>
         <div class="action-group">
           <button type="button" class="btn primary" data-copy-val="${n(t.revealedSecret.value)}">${l.copy} Copy Key</button>
         </div>
       </div>`:"";e.innerHTML=`
    <div class="app-shell ${t.barsHidden?"bars-hidden":""}">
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
          ${j()}
        </div>
        ${ke()}
      </main>
      <div class="toast" id="toastBox" style="display:${t.toast?"block":"none"}">${n(t.toast)}</div>
    </div>
  `;let i=document.getElementById("filterSelect");i&&(i.value=t.filter);let r=document.getElementById("groupSelect");r&&(r.value=t.groupBy),q(),z(document.getElementById("listZone"))}function q(){document.querySelectorAll("[data-nav]").forEach(a=>{a.addEventListener("click",()=>te(a.getAttribute("data-nav")))}),document.querySelector('[data-action="sign-in"]')?.addEventListener("click",se),document.querySelector('[data-action="sign-out"]')?.addEventListener("click",ne),document.querySelector('[data-action="toggle-controls"]')?.addEventListener("click",()=>{t.controlsOpen=!t.controlsOpen,d()}),document.querySelector('[data-action="close-controls"]')?.addEventListener("click",()=>{t.controlsOpen=!1,d()}),document.querySelectorAll("[data-set-theme]").forEach(a=>{a.addEventListener("click",()=>S({theme:a.getAttribute("data-set-theme")}))}),document.querySelectorAll("[data-set-skin]").forEach(a=>{a.addEventListener("click",()=>S({skin:a.getAttribute("data-set-skin")}))}),document.querySelectorAll("[data-set-hand]").forEach(a=>{a.addEventListener("click",()=>{let o=a.getAttribute("data-set-hand");S({hand:o}),c(`Switched to ${o==="left"?"Left-Hand":"Right-Hand"} controls`)})}),document.querySelector('[data-action="switch-tenant"]')?.addEventListener("change",a=>{ae(a.target.value)}),document.querySelector('[data-action="open-full"]')?.addEventListener("click",()=>{g&&chrome.tabs.create({url:chrome.runtime.getURL("popup/popup.html?full=1")})}),document.querySelector('[data-action="select-folder"]')?.addEventListener("change",a=>{F(a.target.value)}),document.querySelectorAll(".breadcrumbs [data-open-folder], .card [data-open-folder]").forEach(a=>{a.addEventListener("click",()=>void F(a.getAttribute("data-open-folder")))}),document.querySelector('[data-action="toggle-pause"]')?.addEventListener("click",async()=>{let a=!!t.effective?.folder?.paused;await v(`/api/v4/folders/${encodeURIComponent(t.activeFolderId)}/pause`,{method:"POST",body:JSON.stringify({paused:!a})}),await b(),await p(),d(),c(a?`Resumed ${t.effective.folder.path}`:`Paused ${t.effective.folder.path}`)}),document.querySelector('[data-action="resume-ancestor"]')?.addEventListener("click",async a=>{let o=a.currentTarget.getAttribute("data-id");await v(`/api/v4/folders/${encodeURIComponent(o)}/pause`,{method:"POST",body:JSON.stringify({paused:!1})}),await b(),await p(),d(),c("Folder resumed")}),document.querySelector('[data-action="pair-browser"]')?.addEventListener("click",oe),document.querySelector('[data-action="allow-active-site"]')?.addEventListener("click",ie),document.querySelector('[data-action="toggle-create"]')?.addEventListener("click",()=>{t.editingItem=null,t.showCreate=!t.showCreate,d()}),document.querySelector('[data-action="close-create"]')?.addEventListener("click",()=>{t.showCreate=!1,d()}),document.querySelector('[data-action="close-edit"]')?.addEventListener("click",()=>{t.editingItem=null,d()}),document.querySelector('[data-action="close-link"]')?.addEventListener("click",()=>{t.linkingItem=null,d()}),document.querySelector('[data-action="dismiss-secret"]')?.addEventListener("click",()=>{t.revealedSecret=null,d()}),document.querySelector('[data-action="dismiss-rpc"]')?.addEventListener("click",()=>{t.rpcOutput=null,d()}),document.querySelector('[data-action="refresh"]')?.addEventListener("click",async()=>{await p(),m(),c("Refreshed")}),document.querySelector('[data-action="toggle-telemetry"]')?.addEventListener("click",()=>{t.devTelemetry=!t.devTelemetry,localStorage.setItem("am_bridge_dev_telemetry",t.devTelemetry?"1":"0"),d()}),document.querySelectorAll("[data-copy-val]").forEach(a=>{a.addEventListener("click",()=>H(a.getAttribute("data-copy-val"),"Copied"))});let e=document.getElementById("searchInput");e&&e.addEventListener("input",a=>{t.q=a.target.value,t.page=1,L&&clearTimeout(L),L=setTimeout(async()=>{await p(),m()},150)}),document.getElementById("filterSelect")?.addEventListener("change",async a=>{t.filter=a.target.value,t.page=1,await p(),m()}),document.getElementById("sortSelect")?.addEventListener("change",async a=>{t.sort=a.target.value,t.page=1,await p(),m()}),document.getElementById("scopeSelect")?.addEventListener("change",async a=>{t.scope=a.target.value,t.page=1,await p(),m()}),document.getElementById("groupSelect")?.addEventListener("change",async a=>{t.groupBy=a.target.value,t.page=1,await p(),m()}),document.getElementById("createForm")?.addEventListener("submit",async a=>{a.preventDefault();let o=new FormData(a.target);try{let i;t.tab==="folders"?i={name:o.get("name"),parentId:o.get("parentId")||t.activeFolderId}:t.tab==="users"?i={name:o.get("name"),kind:o.get("kind"),email:o.get("email"),folderId:t.activeFolderId}:t.tab==="browsers"?i={name:o.get("name"),device:"Custom Client",os:"Headless",folderId:t.activeFolderId}:t.tab==="permissions"&&(i={name:o.get("name"),mode:o.get("mode"),domains:String(o.get("domains")||"").split(","),actions:o.getAll("actions"),folderId:t.activeFolderId});let r=await v(`/api/v4/${t.tab}`,{method:"POST",body:JSON.stringify(i)});t.showCreate=!1,r.item?.apiKey?t.revealedSecret={label:`API Key for ${r.item.name}`,value:r.item.apiKey}:r.item?.browserToken&&(t.revealedSecret={label:`Browser Token for ${r.item.name}`,value:r.item.browserToken}),await b(),await p(),d(),c(`Created "${r.item?.name||"item"}"`)}catch(i){c(i.message)}}),document.getElementById("editForm")?.addEventListener("submit",async a=>{if(a.preventDefault(),!t.editingItem)return;let{entity:o,item:i}=t.editingItem,r=new FormData(a.target);try{let u={};o==="folders"?u={name:r.get("name"),parentId:r.get("parentId")}:o==="users"?u={name:r.get("name"),email:r.get("email"),status:r.get("status")}:o==="browsers"?u={name:r.get("name")}:o==="permissions"&&(u={name:r.get("name"),mode:r.get("mode"),domains:String(r.get("domains")||"").split(","),actions:r.getAll("actions")}),await v(`/api/v4/${o}/${encodeURIComponent(i.id)}`,{method:"PATCH",body:JSON.stringify(u)}),t.editingItem=null,await b(),await p(),d(),c("Changes saved")}catch(u){c(u.message)}}),document.getElementById("linkForm")?.addEventListener("submit",async a=>{a.preventDefault();let o=new FormData(a.target);try{await v(`/api/v4/folders/${encodeURIComponent(String(o.get("folderId")))}/link`,{method:"POST",body:JSON.stringify({targetType:o.get("targetType"),targetId:o.get("targetId")})}),t.linkingItem=null,await b(),await p(),d(),c("Direct link added")}catch(i){c(i.message)}}),P&&P();let s=document.getElementById("bottomNav");s&&(P=U(s,{onHandChange(a){a!==t.prefs.hand&&(S({hand:a}),c(`Switched to ${a==="left"?"Left-Hand":"Right-Hand"} controls`))}}))}function z(e){e&&(e.querySelectorAll("[data-open-folder]").forEach(s=>{s.addEventListener("click",()=>void F(s.getAttribute("data-open-folder")))}),e.querySelectorAll("[data-edit-item]").forEach(s=>{s.addEventListener("click",()=>{let a=s.getAttribute("data-edit-item"),o=t.listData.items.find(i=>i.id===a);o&&(t.showCreate=!1,t.editingItem={entity:t.tab,item:o},d(),window.scrollTo({top:0,behavior:"smooth"}))})}),e.querySelectorAll("[data-pause-folder]").forEach(s=>{s.addEventListener("click",async()=>{let a=s.getAttribute("data-pause-folder"),o=s.getAttribute("data-paused")==="1";await v(`/api/v4/folders/${encodeURIComponent(a)}/pause`,{method:"POST",body:JSON.stringify({paused:!o})}),await b(),await p(),d(),c(o?"Folder resumed":"Folder paused")})}),e.querySelectorAll("[data-link-open]").forEach(s=>{s.addEventListener("click",()=>{t.linkingItem={type:s.getAttribute("data-link-open"),id:s.getAttribute("data-id"),name:s.getAttribute("data-name")},d(),window.scrollTo({top:0,behavior:"smooth"})})}),e.querySelectorAll("[data-unlink]").forEach(s=>{s.addEventListener("click",async()=>{try{await v(`/api/v4/folders/${encodeURIComponent(t.activeFolderId)}/unlink`,{method:"POST",body:JSON.stringify({targetType:s.getAttribute("data-unlink"),targetId:s.getAttribute("data-id")})}),await b(),await p(),d(),c("Unlinked from current folder")}catch(a){c(a.message)}})}),e.querySelectorAll("[data-delete-item]").forEach(s=>{s.addEventListener("click",async()=>{let a=s.getAttribute("data-delete-item"),o=s.getAttribute("data-id"),i=s.getAttribute("data-name"),r=Number(s.getAttribute("data-refs")||0),u=r>1?`Delete "${i}" everywhere? It is linked in ${r} folders.`:`Delete "${i}" permanently?`;if(window.confirm(u))try{await v(`/api/v4/${a}/${encodeURIComponent(o)}`,{method:"DELETE"}),t.selectedIds.delete(o),await b(),await p(),d(),c(`Deleted "${i}"`)}catch(k){c(k.message)}})}),e.querySelectorAll("[data-cycle-mode]").forEach(s=>{s.addEventListener("click",async()=>{let a=s.getAttribute("data-cycle-mode"),o=["ask","auto","blocked"],i=s.getAttribute("data-mode"),r=o[(o.indexOf(i)+1)%o.length];await v(`/api/v4/permissions/${encodeURIComponent(a)}`,{method:"PATCH",body:JSON.stringify({mode:r})}),await b(),await p(),m(),c(`Permission set to ${r}`)})}),e.querySelectorAll("[data-test-rpc]").forEach(s=>{s.addEventListener("click",()=>{re(s.getAttribute("data-id"),s.getAttribute("data-name"),s.getAttribute("data-test-rpc"))})}),e.querySelectorAll("[data-copy-curl]").forEach(s=>{s.addEventListener("click",()=>{let a=s.getAttribute("data-copy-curl");H(le(a),"Copied Direct API curl example")})}),e.querySelectorAll("[data-select]").forEach(s=>{s.addEventListener("change",a=>{let o=s.getAttribute("data-select");a.target.checked?t.selectedIds.add(o):t.selectedIds.delete(o),m()})}),e.querySelector('[data-action="clear-selection"]')?.addEventListener("click",()=>{t.selectedIds.clear(),m()}),e.querySelectorAll("[data-batch]").forEach(s=>{s.addEventListener("click",async()=>{let a=s.getAttribute("data-batch"),o=Array.from(t.selectedIds);if(a==="delete"&&!window.confirm(`Delete ${o.length} selected items permanently?`))return;let i=document.getElementById("batchTargetFolder")?.value||t.activeFolderId;try{await v(`/api/v4/${t.tab}/batch`,{method:"POST",body:JSON.stringify({op:a,ids:o,folderId:t.activeFolderId,targetFolderId:i})}),t.selectedIds.clear(),await b(),await p(),d(),c(`Batch ${a} completed (${o.length})`)}catch(r){c(r.message)}})}),e.querySelectorAll("[data-page]").forEach(s=>{s.addEventListener("click",async()=>{t.page=Math.max(1,Number(s.getAttribute("data-page"))),await p(),m(),window.scrollTo({top:0})})}))}var N=0;window.addEventListener("scroll",()=>{if(t.controlsOpen||document.activeElement?.tagName==="INPUT")return;let e=window.scrollY,s=e-N,a=t.barsHidden;if(e<40?a=!1:s>12&&e>80?a=!0:s<-6&&(a=!1),N=e,a!==t.barsHidden){t.barsHidden=a;let o=document.querySelector(".app-shell");o&&o.classList.toggle("bars-hidden",a)}},{passive:!0});g&&chrome.runtime.onMessage.addListener(e=>{e?.type==="SESSION_UPDATED"&&R()});R();
