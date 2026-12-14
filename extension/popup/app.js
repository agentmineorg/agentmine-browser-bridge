var m=location.protocol==="chrome-extension:"?"https://bridge.agentmine.org":location.origin,g=typeof chrome<"u"&&!!(chrome.runtime&&chrome.runtime.id),w=g&&!location.search.includes("full=1")&&!location.search.includes("sidepanel=1"),f=6,l={folder:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor"><path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7z"/></svg>',users:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor"><path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/></svg>',browser:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor"><rect x="3" y="4" width="18" height="16" rx="2"/><path d="M3 10h18"/></svg>',shield:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/></svg>',activity:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor"><polyline points="22 12 18 12 15 21 9 3 6 12 2 12"/></svg>',sun:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="4"/><path d="M12 2v2m0 16v2M4.93 4.93l1.41 1.41m11.32 11.32 1.41 1.41M2 12h2m16 0h2M4.93 19.07l1.41-1.41m11.32-11.32 1.41-1.41"/></svg>',moon:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"/></svg>',hand:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M18 11V6a2 2 0 0 0-4 0v4M14 10V4a2 2 0 0 0-4 0v6M10 10.5V6a2 2 0 0 0-4 0v8l-1.3-1.3a2 2 0 0 0-2.8 2.8l4.6 4.6A5 5 0 0 0 10 21.5h3a7 7 0 0 0 7-7v-3.5a2 2 0 0 0-4 0"/></svg>',pause:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="6" y="4" width="4" height="16"/><rect x="14" y="4" width="4" height="16"/></svg>',play:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polygon points="5 3 19 12 5 21 5 3"/></svg>',ext:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/><polyline points="15 3 21 3 21 9"/><line x1="10" y1="14" x2="21" y2="3"/></svg>',logout:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><polyline points="16 17 21 12 16 7"/><line x1="21" y1="12" x2="9" y2="12"/></svg>',plus:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/></svg>',copy:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="9" y="9" width="13" height="13" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/></svg>',trash:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/><path d="M10 11v6M14 11v6"/></svg>',link:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71"/><path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71"/></svg>'};function s(t){return String(t??"").replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;").replace(/"/g,"&quot;").replace(/'/g,"&#39;")}function A(){let t=location.hash.replace("#","");if(["folders","users","browsers","permissions","activity"].includes(t))return t;let o=localStorage.getItem("am_bridge_tab");return o&&["folders","users","browsers","permissions","activity"].includes(o)?o:"folders"}var e={loading:!0,signedIn:!1,user:null,signInUrl:"https://auth.agentmine.org/login?redirect=https%3A%2F%2Fbridge.agentmine.org&auto=1",extSignInUrl:"https://auth.agentmine.org/login?redirect=https%3A%2F%2Fbridge.agentmine.org%2Fauth%2Fextension-complete&auto=1",extSessionToken:"",tab:A(),theme:document.documentElement.getAttribute("data-theme")||"light",hand:document.documentElement.getAttribute("data-hand")||"right",barsHidden:!1,toast:"",devTelemetry:localStorage.getItem("am_bridge_dev_telemetry")==="1",extStatus:null,activeFolderId:localStorage.getItem("am_bridge_folder")||"root",allFolders:[],effective:null,q:"",scope:"effective",filter:"all",sort:"updated_desc",page:1,listData:{items:[],total:0,groups:null},selectedIds:new Set,showCreate:!1,linkingItem:null,revealedSecret:null},h=null;function r(t){e.toast=t,c(),h&&clearTimeout(h),h=setTimeout(()=>{e.toast="",c()},3200)}async function E(t,o="Copied"){try{await navigator.clipboard.writeText(t),r(o)}catch{r("Clipboard unavailable")}}async function v(t,o={}){let a=new Headers(o.headers||{});o.body&&!a.has("Content-Type")&&a.set("Content-Type","application/json"),e.extSessionToken&&a.set("Authorization",`Bearer ${e.extSessionToken}`);let n=await fetch(`${m}${t}`,{...o,headers:a,credentials:"include"}),i=await n.json().catch(()=>({}));if(!n.ok)throw new Error(i.error||`Request failed (${n.status})`);return i}async function T(){if(g)try{let t=await chrome.storage.local.get(["am_session_token","am_browser_id","am_browser_token"]);t.am_session_token&&(e.extSessionToken=t.am_session_token),e.extStatus=await chrome.runtime.sendMessage({type:"GET_STATUS"}).catch(()=>null)}catch{}}async function S(){e.loading=!0,c(),await T();try{let t=await v("/api/v4/auth/me");e.signedIn=!!t.signedIn,e.user=t.user||null,t.signInUrl&&(e.signInUrl=t.signInUrl),t.extSignInUrl&&(e.extSignInUrl=t.extSignInUrl),e.signedIn&&(await p(),await u())}catch(t){e.signedIn=!1,r(t.message)}finally{e.loading=!1,c()}}async function p(){let t=await v("/api/v4/folders?limit=50&offset=0&sort=name_asc");e.allFolders=t.items||[],e.allFolders.some(a=>a.id===e.activeFolderId)||(e.activeFolderId="root",localStorage.setItem("am_bridge_folder","root"));let o=await v(`/api/v4/folders/${encodeURIComponent(e.activeFolderId)}/effective`);e.effective=o}async function u(){if(!e.signedIn)return;let t=(e.page-1)*f,o=new URLSearchParams({folderId:e.activeFolderId,scope:e.tab==="folders"?"all":e.scope,q:e.q,filter:e.filter,sort:e.sort,limit:String(f),offset:String(t)}),a=await v(`/api/v4/${e.tab}?${o.toString()}`);e.listData={items:a.items||[],total:Number(a.total||0),groups:a.groups||null},g&&(e.tab==="browsers"||e.tab==="activity")&&(e.extStatus=await chrome.runtime.sendMessage({type:"GET_STATUS"}).catch(()=>e.extStatus))}function F(t){if(t===e.tab){window.scrollTo({top:0,behavior:"smooth"});return}e.tab=t,e.q="",e.filter="all",e.page=1,e.listData={items:[],total:0,groups:null},e.showCreate=!1,e.linkingItem=null,e.selectedIds.clear(),e.barsHidden=!1,localStorage.setItem("am_bridge_tab",t),history.replaceState(null,"",`${location.pathname}${location.search}#${t}`),c(),u().then(()=>c()),window.scrollTo({top:0})}function P(){e.theme=e.theme==="dark"?"light":"dark",document.documentElement.setAttribute("data-theme",e.theme),localStorage.setItem("am_bridge_theme",e.theme),c()}function y(){e.hand=e.hand==="right"?"left":"right",document.documentElement.setAttribute("data-hand",e.hand),localStorage.setItem("am_bridge_hand",e.hand),r(`Switched to ${e.hand==="left"?"Left-Hand":"Right-Hand"} controls`)}async function C(){if(g){try{await chrome.runtime.sendMessage({type:"START_SIGN_IN",url:e.extSignInUrl}),r("Opening AgentMine Sign In...")}catch{window.open(e.extSignInUrl,"_blank")}return}window.location.href=e.signInUrl}async function L(){try{await v("/api/v4/auth/signout",{method:"POST"})}catch{}e.signedIn=!1,e.user=null,e.extSessionToken="",e.revealedSecret=null,g&&(await chrome.storage.local.remove(["am_session_token"]),await chrome.runtime.sendMessage({type:"SIGN_OUT"}).catch(()=>{})),r("Signed out"),c()}async function B(){if(!e.effective)return;let t=!!e.effective.folder?.paused;try{await v(`/api/v4/folders/${encodeURIComponent(e.activeFolderId)}/pause`,{method:"POST",body:JSON.stringify({paused:!t})}),await p(),await u(),r(t?`Resumed ${e.effective.folder.path}`:`Paused ${e.effective.folder.path} (and subfolders)`)}catch(o){r(o.message)}}async function _(){if(g)try{let t=await chrome.runtime.sendMessage({type:"GET_DEVICE_INFO"}),o=await v("/api/v4/browsers",{method:"POST",body:JSON.stringify({id:t.browserId,name:`${t.browserName} on ${t.device}`,device:t.device,os:t.os,browserName:t.browserName,extVersion:t.extVersion,folderId:e.activeFolderId})});await chrome.runtime.sendMessage({type:"SAVE_BROWSER_PAIRING",browserId:o.item.id,browserToken:o.item.browserToken,bridgeOrigin:m}),await p(),await u(),r(`Paired "${o.item.name}" to ${e.effective?.folder?.path||"/"}`)}catch(t){r(t.message)}}function M(){return`
    <div class="app-shell">
      <header class="ui-topbar">
        <div class="topbar-inner">
          <div class="topbar-left">
            <span class="brand-mark">${l.shield} Browser Bridge</span>
          </div>
          <div class="topbar-right">
            <button type="button" class="btn icon-only" data-action="toggle-theme" aria-label="Toggle Light or Dark theme">
              ${e.theme==="dark"?l.sun:l.moon}
            </button>
            ${w?`<button type="button" class="btn icon-only" data-action="open-full" aria-label="Open in full tab">${l.ext}</button>`:""}
          </div>
        </div>
      </header>

      <main class="main-wrap">
        <section class="card front-door">
          <div>
            <h1 class="card-title" style="font-size:18px;">AgentMine Browser Bridge</h1>
            <p class="card-sub" style="font-size:13px; margin-top:6px;">
              Control your browsers over an authenticated API with folder-scoped Users, Browsers, and Permissions.
            </p>
          </div>

          <button type="button" class="btn primary lg" data-action="sign-in" style="width:100%;">
            Sign in with AgentMine
          </button>

          <div class="ag-kv-grid">
            <div class="ag-kv-label">Model</div>
            <div class="ag-kv-val">Folders, Users, Browsers, Permissions</div>
            <div class="ag-kv-label">Safety</div>
            <div class="ag-kv-val">Default-deny with permanent payment and banking blocks</div>
            <div class="ag-kv-label">Version</div>
            <div class="ag-kv-val">4.0.0</div>
          </div>

          <div class="action-group" style="padding-top:4px;">
            <a class="btn" href="${m}/downloads/agentmine-browser-bridge.zip" download>Download Extension (.zip)</a>
            <a class="btn" href="${m}/privacy" target="_blank" rel="noreferrer">Privacy</a>
          </div>
        </section>
      </main>
    </div>
  `}function O(){let t=e.allFolders.map(n=>`<option value="${s(n.id)}" ${n.id===e.activeFolderId?"selected":""}>${s(n.path)}${n.effectivePaused?" (Paused)":""}</option>`).join(""),o=!!e.effective?.folder?.paused,a=!!e.effective?.isPaused;return`
    <header class="ui-topbar">
      <div class="topbar-inner">
        <div class="topbar-left">
          <select class="folder-picker" data-action="select-folder" aria-label="Active folder">
            ${t||'<option value="root">/</option>'}
          </select>
          <button
            type="button"
            class="btn ${a?"warn":""}"
            data-action="toggle-pause"
            aria-label="${o?"Resume folder":"Pause folder"}"
            title="${o?"Resume folder":"Pause folder and subfolders"}"
          >
            ${o?l.play:l.pause}
            <span>${o?"Resume":"Pause"}</span>
          </button>
        </div>

        <div class="topbar-right">
          <button type="button" class="btn" data-action="toggle-hand" aria-label="Switch Left or Right hand controls">
            ${l.hand}
            <span>${e.hand==="left"?"L":"R"}</span>
          </button>
          <button type="button" class="btn icon-only" data-action="toggle-theme" aria-label="Toggle Light or Dark theme">
            ${e.theme==="dark"?l.sun:l.moon}
          </button>
          ${w?`<button type="button" class="btn icon-only" data-action="open-full" aria-label="Open in full tab">${l.ext}</button>`:""}
          <button type="button" class="btn icon-only" data-action="sign-out" aria-label="Sign Out" title="Sign Out">
            ${l.logout}
          </button>
        </div>
      </div>
    </header>
  `}function D(){return`
    <nav class="ui-bottom-nav" id="bottomNav" aria-label="Main sections">
      <div class="nav-grid">
        ${[{id:"folders",label:"Folders",icon:l.folder},{id:"users",label:"Users",icon:l.users},{id:"browsers",label:"Browsers",icon:l.browser},{id:"permissions",label:"Permissions",icon:l.shield},{id:"activity",label:"Activity",icon:l.activity}].map(o=>`
            <button type="button" class="nav-btn ${e.tab===o.id?"active":""}" data-nav="${o.id}">
              ${o.icon}
              <span>${o.label}</span>
            </button>`).join("")}
      </div>
    </nav>
  `}function q(){return e.showCreate?e.tab==="folders"?`
      <form class="subtle-box form-box" id="createForm">
        <input class="input" name="name" placeholder="Folder name (e.g., Marketing or Client-A)" required />
        <div class="action-group">
          <button type="submit" class="btn primary">Create Folder inside ${s(e.effective?.folder?.path||"/")}</button>
          <button type="button" class="btn" data-action="close-create">Cancel</button>
        </div>
      </form>
    `:e.tab==="users"?`
      <form class="subtle-box form-box" id="createForm">
        <div class="toolbar-grid cols-2">
          <input class="input" name="name" placeholder="Name (e.g., Content Scheduler Key)" required />
          <select class="select" name="kind">
            <option value="api_key">Type: API Key</option>
            <option value="human">Type: Human Member</option>
          </select>
        </div>
        <input class="input" name="email" type="email" placeholder="Email (optional, for human members)" />
        <div class="action-group">
          <button type="submit" class="btn primary">Create & Link to ${s(e.effective?.folder?.path||"/")}</button>
          <button type="button" class="btn" data-action="close-create">Cancel</button>
        </div>
      </form>
    `:e.tab==="browsers"?`
      <form class="subtle-box form-box" id="createForm">
        <input class="input" name="name" placeholder="Browser label (e.g., Studio Chrome)" required />
        <div class="toolbar-grid cols-2">
          <input class="input" name="device" placeholder="Device (e.g., MiniPC or Pixel)" />
          <input class="input" name="os" placeholder="OS (e.g., Linux, Android, macOS)" />
        </div>
        <div class="action-group">
          <button type="submit" class="btn primary">Register Browser</button>
          <button type="button" class="btn" data-action="close-create">Cancel</button>
        </div>
      </form>
    `:e.tab==="permissions"?`
      <form class="subtle-box form-box" id="createForm">
        <div class="toolbar-grid cols-2">
          <input class="input" name="name" placeholder="Permission name (e.g., Facebook Auto)" />
          <select class="select" name="mode">
            <option value="ask">Mode: Ask First (1-tap)</option>
            <option value="auto">Mode: Auto</option>
            <option value="blocked">Mode: Blocked</option>
          </select>
        </div>
        <input class="input" name="domains" placeholder="Domains comma-separated (e.g., facebook.com, x.com or *)" required />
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
    `:"":""}function N(){if(!e.linkingItem)return"";let{type:t,id:o,name:a}=e.linkingItem,n=e.allFolders.map(i=>`<option value="${s(i.id)}">${s(i.path)}</option>`).join("");return`
    <form class="card" id="linkForm">
      <div class="card-head">
        <div>
          <h2 class="card-title">Link "${s(a)}" to Folder</h2>
          <p class="card-sub">Creates a direct link without duplicating the item.</p>
        </div>
        <button type="button" class="btn" data-action="close-link">Close</button>
      </div>
      <div class="toolbar-grid cols-2">
        <select class="select" name="folderId">${n}</select>
        <button type="submit" class="btn primary">Add Direct Link</button>
      </div>
      <input type="hidden" name="targetType" value="${s(t)}" />
      <input type="hidden" name="targetId" value="${s(o)}" />
    </form>
  `}function U(){let t=e.selectedIds.size;if(t===0||e.tab==="activity")return"";let o=e.allFolders.map(a=>`<option value="${s(a.id)}">${s(a.path)}</option>`).join("");return`
    <div class="card">
      <div class="card-head">
        <span class="card-title">${t} selected</span>
        <button type="button" class="btn" data-action="clear-selection">Clear</button>
      </div>
      <div class="toolbar-grid cols-2">
        <select class="select" id="batchTargetFolder">${o}</select>
        <div class="action-group">
          <button type="button" class="btn" data-batch="link">${l.link} Link</button>
          ${e.tab!=="folders"?'<button type="button" class="btn" data-batch="unlink">Unlink Here</button>':""}
          <button type="button" class="btn danger" data-batch="delete">${l.trash} Delete</button>
        </div>
      </div>
    </div>
  `}function R(){let t=e.tab==="activity",o={folders:'<option value="all">Status: All</option><option value="active">Active</option><option value="paused">Paused</option>',users:'<option value="all">Type: All</option><option value="api_key">API Keys</option><option value="human">Humans</option><option value="revoked">Revoked</option>',browsers:'<option value="all">Status: All</option><option value="online">Online</option><option value="offline">Offline</option>',permissions:'<option value="all">Mode: All</option><option value="auto">Auto</option><option value="ask">Ask First</option><option value="blocked">Blocked</option>',activity:'<option value="all">Outcome: All</option><option value="allowed">Allowed</option><option value="ask">Ask First</option><option value="denied">Denied</option>'};return`
    <section class="card">
      <div class="card-head">
        <div>
          <h1 class="card-title" style="font-size:16px; text-transform:capitalize;">${s(e.tab)}</h1>
          <p class="card-sub">
            ${e.tab==="folders"?`Active path: ${s(e.effective?.folder?.path||"/")} (downward inheritance)`:e.tab==="activity"?"Live authorization & execution history":`Scoped to ${s(e.effective?.folder?.path||"/")} or all items`}
          </p>
        </div>
        <div class="action-group">
          ${e.tab==="browsers"&&g?`<button type="button" class="btn primary" data-action="pair-browser">${l.plus} Pair This Browser</button>`:t?'<button type="button" class="btn" data-action="refresh">Refresh</button>':`<button type="button" class="btn primary" data-action="toggle-create">${l.plus} New</button>`}
        </div>
      </div>

      ${q()}

      <div class="toolbar-grid cols-3">
        <input class="input" id="searchInput" type="search" value="${s(e.q)}" placeholder="Search ${s(e.tab)}..." />
        <select class="select" id="filterSelect" aria-label="Filter items">
          ${o[e.tab]||""}
        </select>
        ${e.tab!=="folders"&&e.tab!=="activity"?`<select class="select" id="scopeSelect" aria-label="Folder scope">
                <option value="effective" ${e.scope==="effective"?"selected":""}>Scope: Effective Here</option>
                <option value="direct" ${e.scope==="direct"?"selected":""}>Scope: Direct Here</option>
                <option value="all" ${e.scope==="all"?"selected":""}>Scope: All Folders</option>
              </select>`:`<select class="select" id="sortSelect" aria-label="Sort order">
                <option value="updated_desc" ${e.sort==="updated_desc"?"selected":""}>Sort: Newest</option>
                <option value="name_asc" ${e.sort==="name_asc"?"selected":""}>Sort: Name A-Z</option>
                <option value="updated_asc" ${e.sort==="updated_asc"?"selected":""}>Sort: Oldest</option>
              </select>`}
      </div>
    </section>
  `}function H(){if(e.tab!=="folders"||!e.effective)return"";let t=e.effective;return`
    <section class="card">
      <div class="card-head">
        <div>
          <h2 class="card-title">Effective Access at ${s(t.folder.path)}</h2>
          <p class="card-sub">Inherited downward from root to this folder (never pulls in subfolders).</p>
        </div>
        <span class="badge ${t.isPaused?"danger":"ok"}">${t.isPaused?"Paused":"Active"}</span>
      </div>
      <div class="ag-kv-grid">
        <div class="ag-kv-label">Chain</div>
        <div class="ag-kv-val mono">${s(t.ancestors.map(o=>o.path).join(" -> "))}</div>
        <div class="ag-kv-label">Users</div>
        <div class="ag-kv-val">${t.users.length} active (${t.users.filter(o=>o.inherited).length} inherited)</div>
        <div class="ag-kv-label">Browsers</div>
        <div class="ag-kv-val">${t.browsers.length} paired (${t.browsers.filter(o=>o.status==="online").length} online)</div>
        <div class="ag-kv-label">Permissions</div>
        <div class="ag-kv-val">${t.permissions.length} ${t.permissions.length===1?"rule":"rules"} (${t.permissions.filter(o=>o.inherited).length} inherited)</div>
      </div>
    </section>
  `}function V(t){let o=e.selectedIds.has(t.id)?"checked":"";if(e.tab==="folders"){let i=t.id===e.activeFolderId;return`
      <article class="card">
        <div class="card-head">
          <div class="check-row">
            ${t.id!=="root"?`<input type="checkbox" data-select="${s(t.id)}" ${o} aria-label="Select folder" />`:""}
            <div>
              <h2 class="card-title mono">${s(t.path)}</h2>
            </div>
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
            <button type="button" class="btn ${i?"primary":""}" data-open-folder="${s(t.id)}" ${i?"disabled":""}>
              ${i?"Current":"Open"}
            </button>
            <button type="button" class="btn" data-pause-folder="${s(t.id)}" data-paused="${t.paused?"1":"0"}">
              ${t.paused?"Resume":"Pause"}
            </button>
            ${t.id!=="root"?`<button type="button" class="btn" data-link-open="folder" data-id="${s(t.id)}" data-name="${s(t.path)}">${l.link} Link</button>`:""}
          </div>
          ${t.id!=="root"?`<button type="button" class="btn danger" data-delete-item="folders" data-id="${s(t.id)}" data-name="${s(t.path)}">${l.trash}</button>`:""}
        </div>
      </article>
    `}if(e.tab==="users"){let i=(t.backlinks||[]).map(d=>d.path).join(", ")||"None";return`
      <article class="card">
        <div class="card-head">
          <div class="check-row">
            <input type="checkbox" data-select="${s(t.id)}" ${o} aria-label="Select user" />
            <div>
              <h2 class="card-title">${s(t.name)}</h2>
              <p class="card-sub">${t.kind==="api_key"?"API Key":"Human Account"}</p>
            </div>
          </div>
          <span class="badge ${t.status==="active"?"ok":"danger"}">${s(t.status)}</span>
        </div>

        <div class="ag-kv-grid">
          ${t.keyPrefix?`<div class="ag-kv-label">Key Prefix</div><div class="ag-kv-val mono">${s(t.keyPrefix)}</div>`:""}
          ${t.email?`<div class="ag-kv-label">Email</div><div class="ag-kv-val">${s(t.email)}</div>`:""}
          <div class="ag-kv-label">Source</div>
          <div class="ag-kv-val">${t.inherited?`Inherited from ${s(t.sourceFolderPath)}`:"Direct"}</div>
          <div class="ag-kv-label">Folders</div>
          <div class="ag-kv-val mono">${s(i)}</div>
        </div>

        <div class="card-actions">
          <div class="action-group">
            <button type="button" class="btn" data-link-open="user" data-id="${s(t.id)}" data-name="${s(t.name)}">${l.link} Link</button>
            <button type="button" class="btn" data-toggle-user="${s(t.id)}" data-status="${s(t.status)}">
              ${t.status==="active"?"Revoke":"Restore"}
            </button>
          </div>
          <div class="action-group">
            ${!t.inherited&&(t.backlinks||[]).some(d=>d.folderId===e.activeFolderId)?`<button type="button" class="btn" data-unlink="user" data-id="${s(t.id)}">Unlink</button>`:""}
            <button type="button" class="btn danger" data-delete-item="users" data-id="${s(t.id)}" data-name="${s(t.name)}" data-refs="${(t.backlinks||[]).length}">${l.trash}</button>
          </div>
        </div>
      </article>
    `}if(e.tab==="browsers"){let i=(t.backlinks||[]).map(d=>d.path).join(", ")||"None";return`
      <article class="card">
        <div class="card-head">
          <div class="check-row">
            <input type="checkbox" data-select="${s(t.id)}" ${o} aria-label="Select browser" />
            <div>
              <h2 class="card-title">${s(t.name)}</h2>
              <p class="card-sub mono">${s(t.id)}</p>
            </div>
          </div>
          <span class="badge ${t.status==="online"?"ok":""}">${s(t.status)}</span>
        </div>

        <div class="ag-kv-grid">
          <div class="ag-kv-label">Device</div>
          <div class="ag-kv-val">${s(t.device)} (${s(t.os)})</div>
          <div class="ag-kv-label">Browser</div>
          <div class="ag-kv-val">${s(t.browserName)} v${s(t.extVersion)}</div>
          <div class="ag-kv-label">Source</div>
          <div class="ag-kv-val">${t.inherited?`Inherited from ${s(t.sourceFolderPath)}`:"Direct"}</div>
          <div class="ag-kv-label">Folders</div>
          <div class="ag-kv-val mono">${s(i)}</div>
        </div>

        <div class="card-actions">
          <div class="action-group">
            <button type="button" class="btn" data-link-open="browser" data-id="${s(t.id)}" data-name="${s(t.name)}">${l.link} Link</button>
            <button type="button" class="btn" data-copy-val="${s(t.id)}">${l.copy} Copy ID</button>
          </div>
          <div class="action-group">
            ${!t.inherited&&(t.backlinks||[]).some(d=>d.folderId===e.activeFolderId)?`<button type="button" class="btn" data-unlink="browser" data-id="${s(t.id)}">Unlink</button>`:""}
            <button type="button" class="btn danger" data-delete-item="browsers" data-id="${s(t.id)}" data-name="${s(t.name)}" data-refs="${(t.backlinks||[]).length}">${l.trash}</button>
          </div>
        </div>
      </article>
    `}if(e.tab==="permissions"){let i=(t.backlinks||[]).map(b=>b.path).join(", ")||"None",d=t.mode==="auto"?"ok":t.mode==="blocked"?"danger":"warn";return`
      <article class="card">
        <div class="card-head">
          <div class="check-row">
            <input type="checkbox" data-select="${s(t.id)}" ${o} aria-label="Select permission" />
            <h2 class="card-title">${s(t.name)}</h2>
          </div>
          <span class="badge ${d}">${s(t.mode)}</span>
        </div>

        <div class="ag-kv-grid">
          <div class="ag-kv-label">Actions</div>
          <div class="ag-kv-val">${s((t.actions||[]).join(", "))}</div>
          <div class="ag-kv-label">Domains</div>
          <div class="ag-kv-val mono">${s((t.domains||[]).join(", "))}</div>
          <div class="ag-kv-label">Source</div>
          <div class="ag-kv-val">${t.inherited?`Inherited from ${s(t.sourceFolderPath)}`:"Direct"}</div>
          <div class="ag-kv-label">Folders</div>
          <div class="ag-kv-val mono">${s(i)}</div>
        </div>

        <div class="card-actions">
          <div class="action-group">
            <button type="button" class="btn" data-link-open="permission" data-id="${s(t.id)}" data-name="${s(t.name)}">${l.link} Link</button>
            <button type="button" class="btn" data-cycle-mode="${s(t.id)}" data-mode="${s(t.mode)}">Cycle Mode</button>
          </div>
          <div class="action-group">
            ${!t.inherited&&(t.backlinks||[]).some(b=>b.folderId===e.activeFolderId)?`<button type="button" class="btn" data-unlink="permission" data-id="${s(t.id)}">Unlink</button>`:""}
            <button type="button" class="btn danger" data-delete-item="permissions" data-id="${s(t.id)}" data-name="${s(t.name)}" data-refs="${(t.backlinks||[]).length}">${l.trash}</button>
          </div>
        </div>
      </article>
    `}let a=t.outcome==="allowed"?"ok":t.outcome==="denied"?"danger":"warn",n=String(t.timestamp||"").replace("T"," ").slice(0,19)||"Just now";return`
    <article class="card">
      <div class="card-head">
        <div>
          <h2 class="card-title mono">${s(t.action||"action")}</h2>
          <p class="card-sub">${s(n)}</p>
        </div>
        <span class="badge ${a}">${s(t.outcome)}</span>
      </div>
      <div class="ag-kv-grid">
        <div class="ag-kv-label">Caller</div>
        <div class="ag-kv-val">${s(t.callerName||t.callerId||"System")}</div>
        <div class="ag-kv-label">Target</div>
        <div class="ag-kv-val mono">${s(t.targetUrl||t.browserId||"-")}</div>
        <div class="ag-kv-label">Detail</div>
        <div class="ag-kv-val">${s(t.detail)}</div>
        <div class="ag-kv-label">Latency</div>
        <div class="ag-kv-val">${t.latencyMs} ms</div>
      </div>
    </article>
  `}function j(){if(e.tab!=="activity")return"";let t=typeof performance<"u"&&performance.memory?`${(performance.memory.usedJSHeapSize/(1024*1024)).toFixed(1)} MB`:"Browser managed";return`
    <section class="card">
      <div class="card-head">
        <div>
          <h2 class="card-title">Resource Telemetry (Dev)</h2>
          <p class="card-sub">Disabled by default for store builds. Toggle on to inspect runtime health.</p>
        </div>
        <button type="button" class="btn ${e.devTelemetry?"primary":""}" data-action="toggle-telemetry">
          ${e.devTelemetry?"On":"Off"}
        </button>
      </div>
      ${e.devTelemetry?`<div class="ag-kv-grid">
              <div class="ag-kv-label">Runtime</div>
              <div class="ag-kv-val">${g?"MV3 Extension (Event-Driven WS)":"Web Dashboard"}</div>
              <div class="ag-kv-label">WS Status</div>
              <div class="ag-kv-val">${s(e.extStatus?.wsState||"N/A (Web view)")}</div>
              <div class="ag-kv-label">Reconnects</div>
              <div class="ag-kv-val">${s(e.extStatus?.reconnectCount??0)}</div>
              <div class="ag-kv-label">JS Heap</div>
              <div class="ag-kv-val">${s(t)}</div>
            </div>`:""}
    </section>
  `}function z(){let t=e.listData.total,o=Math.max(1,Math.ceil(t/f));return`
    <div class="card pager">
      <span>Page ${e.page} of ${o} (${t} total)</span>
      <div class="action-group">
        <button type="button" class="btn" data-page="${e.page-1}" ${e.page<=1?"disabled":""}>Prev</button>
        <button type="button" class="btn" data-page="${e.page+1}" ${e.page>=o?"disabled":""}>Next</button>
      </div>
    </div>
  `}function c(){let t=document.getElementById("app");if(!t)return;if(e.loading){t.innerHTML='<div class="main-wrap"><div class="card"><span class="card-sub">Loading Browser Bridge...</span></div></div>';return}if(!e.signedIn){t.innerHTML=`${M()}${e.toast?`<div class="toast">${s(e.toast)}</div>`:""}`,k();return}let a=!!e.effective?.isPaused?`<div class="paused-banner">
         <span>Paused at ${s(e.effective?.pausedBy?.path||"/")} \u2014 API commands blocked here and in subfolders.</span>
         <button type="button" class="btn" data-action="resume-ancestor" data-id="${s(e.effective?.pausedBy?.id||e.activeFolderId)}">Resume</button>
       </div>`:"",n=e.revealedSecret?`<div class="secret-reveal">
         <div class="card-head">
           <span class="card-title">${s(e.revealedSecret.label)} (shown once)</span>
           <button type="button" class="btn" data-action="dismiss-secret">Done</button>
         </div>
         <div class="mono" style="word-break:break-all;">${s(e.revealedSecret.value)}</div>
         <div class="action-group">
           <button type="button" class="btn primary" data-copy-val="${s(e.revealedSecret.value)}">${l.copy} Copy Key</button>
         </div>
       </div>`:"",i=e.listData.items.length>0?e.listData.items.map(V).join(""):`<div class="card"><p class="card-sub" style="text-align:center;">No ${s(e.tab)} match this view yet.</p></div>`;t.innerHTML=`
    <div class="app-shell ${e.barsHidden?"bars-hidden":""}">
      ${O()}
      ${D()}
      <main class="main-wrap">
        ${a}
        ${n}
        ${N()}
        ${R()}
        ${H()}
        ${U()}
        ${i}
        ${z()}
        ${j()}
      </main>
      ${e.toast?`<div class="toast">${s(e.toast)}</div>`:""}
    </div>
  `,k()}function k(){document.querySelectorAll("[data-nav]").forEach(a=>{a.addEventListener("click",()=>F(a.getAttribute("data-nav")))}),document.querySelector('[data-action="sign-in"]')?.addEventListener("click",C),document.querySelector('[data-action="sign-out"]')?.addEventListener("click",L),document.querySelector('[data-action="toggle-theme"]')?.addEventListener("click",P),document.querySelector('[data-action="toggle-hand"]')?.addEventListener("click",y),document.querySelector('[data-action="toggle-pause"]')?.addEventListener("click",B),document.querySelector('[data-action="pair-browser"]')?.addEventListener("click",_),document.querySelector('[data-action="open-full"]')?.addEventListener("click",()=>{g&&chrome.tabs.create({url:chrome.runtime.getURL("popup/popup.html?full=1")})}),document.querySelector('[data-action="select-folder"]')?.addEventListener("change",async a=>{e.activeFolderId=a.target.value,e.page=1,e.selectedIds.clear(),localStorage.setItem("am_bridge_folder",e.activeFolderId),await p(),await u(),c()}),document.querySelector('[data-action="resume-ancestor"]')?.addEventListener("click",async a=>{let n=a.currentTarget.getAttribute("data-id");await v(`/api/v4/folders/${encodeURIComponent(n)}/pause`,{method:"POST",body:JSON.stringify({paused:!1})}),await p(),await u(),r("Folder resumed")}),document.querySelector('[data-action="toggle-create"]')?.addEventListener("click",()=>{e.showCreate=!e.showCreate,c()}),document.querySelector('[data-action="close-create"]')?.addEventListener("click",()=>{e.showCreate=!1,c()}),document.querySelector('[data-action="close-link"]')?.addEventListener("click",()=>{e.linkingItem=null,c()}),document.querySelector('[data-action="dismiss-secret"]')?.addEventListener("click",()=>{e.revealedSecret=null,c()}),document.querySelector('[data-action="refresh"]')?.addEventListener("click",async()=>{await u(),r("Refreshed")}),document.querySelector('[data-action="toggle-telemetry"]')?.addEventListener("click",()=>{e.devTelemetry=!e.devTelemetry,localStorage.setItem("am_bridge_dev_telemetry",e.devTelemetry?"1":"0"),c()}),document.querySelector('[data-action="clear-selection"]')?.addEventListener("click",()=>{e.selectedIds.clear(),c()});let t=document.getElementById("searchInput");t&&t.addEventListener("change",async a=>{e.q=a.target.value,e.page=1,await u(),c()}),document.getElementById("filterSelect")?.addEventListener("change",async a=>{e.filter=a.target.value,e.page=1,await u(),c()}),document.getElementById("scopeSelect")?.addEventListener("change",async a=>{e.scope=a.target.value,e.page=1,await u(),c()}),document.getElementById("sortSelect")?.addEventListener("change",async a=>{e.sort=a.target.value,e.page=1,await u(),c()}),document.getElementById("createForm")?.addEventListener("submit",async a=>{a.preventDefault();let n=new FormData(a.target);try{let i;e.tab==="folders"?i={name:n.get("name"),parentId:e.activeFolderId}:e.tab==="users"?i={name:n.get("name"),kind:n.get("kind"),email:n.get("email"),folderId:e.activeFolderId}:e.tab==="browsers"?i={name:n.get("name"),device:n.get("device")||"Desktop",os:n.get("os")||"Linux",folderId:e.activeFolderId}:e.tab==="permissions"&&(i={name:n.get("name"),mode:n.get("mode"),domains:String(n.get("domains")||"").split(","),actions:n.getAll("actions"),folderId:e.activeFolderId});let d=await v(`/api/v4/${e.tab}`,{method:"POST",body:JSON.stringify(i)});e.showCreate=!1,d.item?.apiKey?e.revealedSecret={label:`API Key for ${d.item.name}`,value:d.item.apiKey}:d.item?.browserToken&&(e.revealedSecret={label:`Browser Token for ${d.item.name}`,value:d.item.browserToken}),await p(),await u(),r(`Created "${d.item?.name||"item"}"`)}catch(i){r(i.message)}}),document.getElementById("linkForm")?.addEventListener("submit",async a=>{a.preventDefault();let n=new FormData(a.target);try{await v(`/api/v4/folders/${encodeURIComponent(String(n.get("folderId")))}/link`,{method:"POST",body:JSON.stringify({targetType:n.get("targetType"),targetId:n.get("targetId")})}),e.linkingItem=null,await p(),await u(),r("Direct link added")}catch(i){r(i.message)}}),document.querySelectorAll("[data-open-folder]").forEach(a=>{a.addEventListener("click",async()=>{e.activeFolderId=a.getAttribute("data-open-folder"),localStorage.setItem("am_bridge_folder",e.activeFolderId),await p(),await u(),c()})}),document.querySelectorAll("[data-pause-folder]").forEach(a=>{a.addEventListener("click",async()=>{let n=a.getAttribute("data-pause-folder"),i=a.getAttribute("data-paused")==="1";await v(`/api/v4/folders/${encodeURIComponent(n)}/pause`,{method:"POST",body:JSON.stringify({paused:!i})}),await p(),await u(),r(i?"Folder resumed":"Folder paused")})}),document.querySelectorAll("[data-link-open]").forEach(a=>{a.addEventListener("click",()=>{e.linkingItem={type:a.getAttribute("data-link-open"),id:a.getAttribute("data-id"),name:a.getAttribute("data-name")},c(),window.scrollTo({top:0,behavior:"smooth"})})}),document.querySelectorAll("[data-unlink]").forEach(a=>{a.addEventListener("click",async()=>{try{await v(`/api/v4/folders/${encodeURIComponent(e.activeFolderId)}/unlink`,{method:"POST",body:JSON.stringify({targetType:a.getAttribute("data-unlink"),targetId:a.getAttribute("data-id")})}),await p(),await u(),r("Unlinked from current folder")}catch(n){r(n.message)}})}),document.querySelectorAll("[data-delete-item]").forEach(a=>{a.addEventListener("click",async()=>{let n=a.getAttribute("data-delete-item"),i=a.getAttribute("data-id"),d=a.getAttribute("data-name"),b=Number(a.getAttribute("data-refs")||0),I=b>1?`Delete "${d}" everywhere? It is linked in ${b} folders.`:`Delete "${d}" permanently?`;if(window.confirm(I))try{await v(`/api/v4/${n}/${encodeURIComponent(i)}`,{method:"DELETE"}),e.selectedIds.delete(i),await p(),await u(),r(`Deleted "${d}"`)}catch(x){r(x.message)}})}),document.querySelectorAll("[data-toggle-user]").forEach(a=>{a.addEventListener("click",async()=>{let n=a.getAttribute("data-toggle-user"),i=a.getAttribute("data-status")==="active"?"revoked":"active";await v(`/api/v4/users/${encodeURIComponent(n)}`,{method:"PATCH",body:JSON.stringify({status:i})}),await u(),r(`User marked ${i}`)})}),document.querySelectorAll("[data-cycle-mode]").forEach(a=>{a.addEventListener("click",async()=>{let n=a.getAttribute("data-cycle-mode"),i=["ask","auto","blocked"],d=a.getAttribute("data-mode"),b=i[(i.indexOf(d)+1)%i.length];await v(`/api/v4/permissions/${encodeURIComponent(n)}`,{method:"PATCH",body:JSON.stringify({mode:b})}),await p(),await u(),r(`Permission set to ${b}`)})}),document.querySelectorAll("[data-copy-val]").forEach(a=>{a.addEventListener("click",()=>E(a.getAttribute("data-copy-val"),"Copied"))}),document.querySelectorAll("[data-select]").forEach(a=>{a.addEventListener("change",n=>{let i=a.getAttribute("data-select");n.target.checked?e.selectedIds.add(i):e.selectedIds.delete(i),c()})}),document.querySelectorAll("[data-batch]").forEach(a=>{a.addEventListener("click",async()=>{let n=a.getAttribute("data-batch"),i=Array.from(e.selectedIds);if(n==="delete"&&!window.confirm(`Delete ${i.length} selected items permanently?`))return;let d=document.getElementById("batchTargetFolder")?.value||e.activeFolderId;try{await v(`/api/v4/${e.tab}/batch`,{method:"POST",body:JSON.stringify({op:n,ids:i,folderId:e.activeFolderId,targetFolderId:d})}),e.selectedIds.clear(),await p(),await u(),r(`Batch ${n} completed (${i.length})`)}catch(b){r(b.message)}})}),document.querySelectorAll("[data-page]").forEach(a=>{a.addEventListener("click",async()=>{e.page=Math.max(1,Number(a.getAttribute("data-page"))),await u(),c(),window.scrollTo({top:0})})});let o=document.getElementById("bottomNav");if(o){let a=null;o.addEventListener("touchstart",n=>{a=n.touches[0]?.clientX??null},{passive:!0}),o.addEventListener("touchend",n=>{if(a===null)return;let i=(n.changedTouches[0]?.clientX??a)-a;a=null,Math.abs(i)>48&&y()},{passive:!0})}}var $=0;window.addEventListener("scroll",()=>{let t=window.scrollY,o=t-$,a=e.barsHidden;if(t<40?a=!1:o>12&&t>80?a=!0:o<-6&&(a=!1),$=t,a!==e.barsHidden){e.barsHidden=a;let n=document.querySelector(".app-shell");n&&n.classList.toggle("bars-hidden",a)}},{passive:!0});g&&chrome.runtime.onMessage.addListener(t=>{t?.type==="SESSION_UPDATED"&&S()});S();
