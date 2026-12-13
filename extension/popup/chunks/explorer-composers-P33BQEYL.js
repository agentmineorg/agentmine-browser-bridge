import{a as h,b as g,c as x,h as w,i as k,l as A,v as I,x as C,y as F}from"./chunk-PDNNJAVV.js";function M(l){let a=C(l);return a.clean?`
      <div class="exp-composer-head">
        <strong>Directory Tree is Clean</strong>
        <button type="button" class="sm" data-close-tidy="1">Close</button>
      </div>
      <div class="muted small">All folders follow the protected standard layout (/projects, /sites, /ai, /templates) with zero misplaced items, duplicates, or expired active rules.</div>`:`
    <div class="exp-composer-head">
      <strong>Auto-Organizer (${a.issues.length} suggestion${a.issues.length===1?"":"s"})</strong>
      <button type="button" class="sm" data-close-tidy="1">Close</button>
    </div>
    <div class="stack" style="gap:5px;">
      ${a.issues.slice(0,8).map(u=>`<div class="v3-kv-row"><span>${t(u.message)}</span><span class="status-tag ${u.severity==="warn"?"warn":"info"}">${t(u.code.replaceAll("_"," ").toLowerCase())}</span></div>`).join("")}
    </div>
    <div class="row" style="justify-content:space-between;flex-wrap:wrap;gap:8px;margin-top:4px;">
      <label class="check-row"><input type="checkbox" id="exp-tidy-prune" /> Also remove empty folders</label>
      <button type="button" id="exp-tidy-apply-btn" class="primary sm">Auto-Organize Now ($0)</button>
    </div>`}var $={gemini_decisions:{label:"Gemini Decisions (L2)",baseUrl:"https://generativelanguage.googleapis.com/v1beta",layer:"L2",requiresKey:!0,models:[{id:"decisions-v1",label:"decisions-v1 (Non-autoregressive L2)"}]},gemini:{label:"Google Gemini",baseUrl:"https://generativelanguage.googleapis.com/v1beta",layer:"L3",requiresKey:!0,models:[{id:"gemini-4-neon",label:"Gemini 4 Neon (Fast \xB7 Cost-Efficient)"},{id:"gemini-4-hydrogen",label:"Gemini 4 Hydrogen (Balanced)"},{id:"gemini-4-carbon",label:"Gemini 4 Carbon (Deep Reasoning)"},{id:"gemini-2.5-flash",label:"Gemini 2.5 Flash (Legacy)"}]},openai:{label:"OpenAI",baseUrl:"https://api.openai.com/v1",layer:"L3",requiresKey:!0,models:[{id:"gpt-4.1-mini",label:"GPT-4.1 Mini (Cost-Efficient)"},{id:"gpt-4.1",label:"GPT-4.1 (Reasoning)"},{id:"gpt-4o-mini",label:"GPT-4o Mini"}]},anthropic:{label:"Anthropic Claude",baseUrl:"https://api.anthropic.com/v1",layer:"L3",requiresKey:!0,models:[{id:"claude-sonnet-4-5",label:"Claude Sonnet 4.5"},{id:"claude-haiku-4-5",label:"Claude Haiku 4.5 (Fast)"}]},ollama:{label:"Local Ollama ($0)",baseUrl:"http://127.0.0.1:11434/v1",layer:"L3",requiresKey:!1,models:[{id:"llama3.2",label:"Llama 3.2 (Local $0)"},{id:"qwen2.5:7b",label:"Qwen 2.5 7B (Local $0)"}]},custom:{label:"Custom HTTP Endpoint",baseUrl:"",layer:"L3",requiresKey:!0,models:[]}},S=[{id:"assistant",kind:"assistant",label:"Assistant"},{id:"claude",kind:"app",label:"Claude"},{id:"chatgpt",kind:"app",label:"ChatGPT"},{id:"antigravity",kind:"app",label:"Antigravity"}],P=[{id:g.READ,label:"Read"},{id:g.DRAFT,label:"Draft"},{id:g.ACT,label:"Click & Automate"},{id:g.PUBLISH,label:"Schedule & Publish"}];function t(l){return String(l??"").replaceAll("&","&amp;").replaceAll("<","&lt;").replaceAll(">","&gt;").replaceAll('"',"&quot;").replaceAll("'","&#39;")}var L=null;async function U(){if(L)return L;try{let l=new AbortController,a=setTimeout(()=>l.abort(),3500),u=await fetch("https://models.agentmine.org/api/models",{signal:l.signal});if(clearTimeout(a),u.ok){let c=await u.json(),s=Array.isArray(c?.models)?c.models:Array.isArray(c)?c:[];if(s.length)return L=s,s}}catch{}return[]}async function O(l,a,u){let c=String(a||$[l]?.baseUrl||"").replace(/\/$/,"");if(!c)return[];try{if(l==="gemini"||l==="gemini_decisions"){if(!u)return[];let d=await fetch(`${c}/models?key=${encodeURIComponent(u)}`);return d.ok?((await d.json()).models||[]).map(r=>String(r.name||"").replace(/^models\//,"")).filter(r=>/gemini|decision/i.test(r)).slice(0,30).map(r=>({id:r,label:r})):[]}if(l==="ollama"){let d=c.replace(/\/v1$/,""),o=await fetch(`${d}/api/tags`);return o.ok?((await o.json()).models||[]).map(i=>({id:i.name,label:`${i.name} (Local $0)`})):[]}let s={};u&&(l==="anthropic"?(s["x-api-key"]=u,s["anthropic-version"]="2023-06-01"):s.Authorization=`Bearer ${u}`);let n=await fetch(`${c}/models`,{headers:s});if(!n.ok)return[];let b=await n.json();return(Array.isArray(b?.data)?b.data:Array.isArray(b?.models)?b.models:[]).map(d=>{let o=typeof d=="string"?d:d.id||d.name||"";return o?{id:o,label:d.display_name?`${d.display_name} (${o})`:o}:null}).filter(Boolean).slice(0,40)}catch{return[]}}function _(l,a={},u=[]){let c=new Set,s=[],n=(p,d)=>{let o=String(p||"").trim();!o||c.has(o)||(c.add(o),s.push({id:o,label:d||o}))};for(let p of a[l]||[])n(p.id,p.label);for(let p of $[l]?.models||[])n(p.id,p.label);let b=l==="gemini"?"google":l;for(let p of u||[]){let d=String(p.provider||p.vendor||"").toLowerCase(),o=p.id||p.model_id||p.modelId||"";o&&(d.includes(b)||l==="gemini"&&/gemini/i.test(o))&&n(o,p.name?`${p.name} (${o})`:o)}return s}function E({kind:l,graph:a,currentFolderId:u,activeDomain:c,ruleDraft:s,aiDraft:n,dynamicModelsByProvider:b,catalogRows:p}){let d=A(a,u)||A(a,a.rootFolderId),o=k(a,d?.id).map((r,i)=>i===0?"":r.name).join("/")||"/";if(l==="folder")return`
      <div class="exp-composer-head">
        <strong>New Folder in <code>${t(o)}</code></strong>
        <button type="button" class="sm" data-close-composer="1">Close</button>
      </div>
      <form id="v3-folder-form" class="stack" style="gap:8px;">
        <input id="v3-folder-name" placeholder="Folder name (e.g. Weekly Content, Social Sites)" required autocomplete="off" />
        <div class="muted small">To share this folder with teammates, open it and tap Share anytime.</div>
        <div class="row"><button type="submit" class="primary sm">Create Folder</button></div>
      </form>`;if(l==="site"){let r=d?.id===a.rootFolderId?"/sites":o;return`
      <div class="exp-composer-head">
        <strong>Add Website to <code>${t(r)}</code></strong>
        <button type="button" class="sm" data-close-composer="1">Close</button>
      </div>
      <form id="exp-site-form" class="stack" style="gap:8px;">
        <div class="v3-limits-grid">
          <input id="exp-site-domain" placeholder="e.g. business.facebook.com" value="${t(c||"")}" required autocomplete="off" />
          <select id="exp-site-level">
            <option value="confirm">Ask First</option>
            <option value="autonomous">Auto</option>
          </select>
        </div>
        <div class="row"><button type="submit" class="primary sm">Save Website</button></div>
      </form>`}if(l==="rule"){let r=d?.id===a.rootFolderId?"/projects":o,i=(a.folders||[]).filter(e=>e.id!==a.rootFolderId&&(e.slug==="sites"||e.parentId===w(a,"sites")?.id||a.items.some(m=>m.folderId===e.id&&m.type===h.SITE))),y=[...new Set([...c?[c]:[],...(a.items||[]).filter(e=>e.type===h.SITE).map(e=>e.meta?.domain||e.name)])].filter(Boolean).slice(0,8);return`
      <div class="exp-composer-head">
        <strong>New Permission Rule in <code>${t(r)}</code></strong>
        <button type="button" class="sm" data-close-composer="1">Close</button>
      </div>
      <form id="v3-sentence-form" class="stack" style="gap:8px;">
        <div class="v3-field">
          <span class="exp-sec-label">Who (Select one or more)</span>
          <div class="chip-group">
            ${S.map(e=>`<button type="button" class="chip-btn ${s.actors.some(f=>f.id===e.id)?"selected":""}" data-rule-toggle-actor="${t(e.id)}">${t(e.label)}</button>`).join("")}
            ${s.actors.filter(e=>!S.some(m=>m.id===e.id)).map(e=>`<button type="button" class="chip-btn selected" data-rule-toggle-actor="${t(e.id)}">${t(e.label)} \xD7</button>`).join("")}
          </div>
          <div class="row" style="margin-top:4px;">
            <input id="rule-custom-actor-input" placeholder="Add custom app or agent name..." autocomplete="off" />
            <button type="button" id="rule-add-custom-actor-btn" class="sm">Add</button>
          </div>
        </div>

        <div class="v3-field">
          <span class="exp-sec-label">Allowed Actions (Multi-select)</span>
          <div class="chip-group">
            ${P.map(e=>`<button type="button" class="chip-btn ${s.actions.includes(e.id)?"selected":""}" data-rule-toggle-action="${t(e.id)}">${t(e.label)}</button>`).join("")}
          </div>
        </div>

        <div class="v3-field">
          <span class="exp-sec-label">Confirmation Mode</span>
          <div class="seg-row">
            <button type="button" class="seg-btn ${s.oversight===x.ASK?"active":""}" data-rule-oversight="ask">Ask First</button>
            <button type="button" class="seg-btn ${s.oversight===x.AUTO?"active":""}" data-rule-oversight="auto">Auto</button>
          </div>
        </div>

        <div class="v3-field">
          <span class="exp-sec-label">Target Websites</span>
          ${s.sites.length?`<div class="chip-group">${s.sites.map(e=>`<span class="site-chip">${t(e)}<button type="button" data-rule-rm-site="${t(e)}" aria-label="Remove">\xD7</button></span>`).join("")}</div>`:""}
          <div class="row" style="margin-top:4px;">
            <input id="v3-rule-domain" placeholder="${t(c||"business.facebook.com, x.com")}" autocomplete="off" />
            <button type="button" id="rule-add-site-chip-btn" class="sm">Add</button>
          </div>
          ${y.length?`<div class="chip-group" style="margin-top:4px;">${y.map(e=>`<button type="button" class="chip-btn ${s.sites.includes(e)?"selected":""}" data-rule-quick-site="${t(e)}">+ ${t(e)}</button>`).join("")}</div>`:""}
        </div>

        <div class="v3-limits-grid">
          <label class="v3-field">
            <span class="muted small">Include Site Folder</span>
            <select id="v3-rule-site-folder">
              <option value="">None (use websites above)</option>
              ${i.map(e=>`<option value="${t(e.id)}" ${s.siteFolderId===e.id?"selected":""}>/${t(e.name)}</option>`).join("")}
            </select>
          </label>
          <label class="v3-field">
            <span class="muted small">Engine Layer</span>
            <select id="v3-rule-layer">
              <option value="" ${s.preferredLayer?"":"selected"}>Auto (L1 \u2192 L2 \u2192 L3)</option>
              <option value="L1" ${s.preferredLayer==="L1"?"selected":""}>L1 Script ($0 \xB7 instant)</option>
              <option value="L2" ${s.preferredLayer==="L2"?"selected":""}>L2 Decision (non-autoregressive)</option>
              <option value="L3" ${s.preferredLayer==="L3"?"selected":""}>L3 LLM (autoregressive)</option>
            </select>
          </label>
        </div>

        <div class="v3-field">
          <span class="exp-sec-label">Auto-Expire</span>
          <div class="chip-group">
            <button type="button" class="chip-btn ${s.expiryMode==="none"?"selected":""}" data-rule-expiry-mode="none">No expiry</button>
            <button type="button" class="chip-btn ${s.expiryMode==="duration"?"selected":""}" data-rule-expiry-mode="duration">Duration</button>
            <button type="button" class="chip-btn ${s.expiryMode==="datetime"?"selected":""}" data-rule-expiry-mode="datetime">Exact Date &amp; Time</button>
          </div>
          ${s.expiryMode==="duration"?`
            <div class="v3-limits-grid" style="margin-top:6px;">
              <input id="rule-expiry-amount" type="number" min="1" max="999" value="${t(s.expiryAmount||24)}" />
              <select id="rule-expiry-unit">
                <option value="hours" ${s.expiryUnit==="hours"?"selected":""}>Hours</option>
                <option value="days" ${s.expiryUnit==="days"?"selected":""}>Days</option>
                <option value="weeks" ${s.expiryUnit==="weeks"?"selected":""}>Weeks</option>
              </select>
            </div>`:""}
          ${s.expiryMode==="datetime"?`<input id="rule-expiry-datetime" type="datetime-local" value="${t(s.expiryDatetime||"")}" style="margin-top:6px;" />`:""}
        </div>

        <div class="row" style="justify-content:flex-end;">
          <button type="submit" id="v3-rule-save-btn" class="primary">Save Permission Rule</button>
        </div>
      </form>`}if(l==="ai"){let r=d?.id===a.rootFolderId?"/ai":o,i=$[n.provider]||$.gemini,y=_(n.provider,b,p),e=n.provider==="custom",m=n.modelId==="__custom__"||e||n.modelId&&!y.some(v=>v.id===n.modelId),f=m?"__custom__":n.modelId||y[0]?.id||"";return`
      <div class="exp-composer-head">
        <strong>Add AI Model to <code>${t(r)}</code></strong>
        <button type="button" class="sm" data-close-composer="1">Close</button>
      </div>
      <form id="v3-key-form" class="stack" style="gap:8px;">
        <div class="v3-limits-grid">
          <label class="v3-field">
            <span class="muted small">AI / Inference Provider</span>
            <select id="v3-key-provider">
              ${Object.entries($).map(([v,T])=>`<option value="${t(v)}" ${n.provider===v?"selected":""}>${t(T.label)}</option>`).join("")}
            </select>
          </label>
          <label class="v3-field">
            <span class="muted small">Model (${t(i.layer)} \xB7 Auto-assigned)</span>
            <select id="v3-key-model-select" ${e?'class="hidden"':""}>
              ${y.map(v=>`<option value="${t(v.id)}" ${f===v.id?"selected":""}>${t(v.label)}</option>`).join("")}
              <option value="__custom__" ${m?"selected":""}>Custom model ID...</option>
            </select>
          </label>
        </div>
        ${m?`<input id="v3-key-model-custom" placeholder="Enter custom model ID (e.g. gemini-4-neon)" value="${t(n.customModelId||"")}" autocomplete="off" />`:""}
        <div class="row" style="gap:6px;">
          <input id="v3-key-secret" type="password" placeholder="${i.requiresKey?"Provider API Key (encrypted at rest)":"API Key (optional for local Ollama)"}" autocomplete="off" style="flex:1;" />
          <button type="button" id="ai-fetch-models-btn" class="sm" title="Fetch available models directly from provider API">Fetch Models</button>
        </div>
        <input id="v3-key-label" placeholder="Nickname (optional \u2014 auto-named from provider & model)" value="${t(n.label||"")}" autocomplete="off" />
        <details class="adv-details" ${e?"open":""}>
          <summary class="muted small">Advanced (API Base URL &amp; Layer Override)</summary>
          <div class="v3-limits-grid" style="margin-top:8px;">
            <label class="v3-field">
              <span class="muted small">API Base URL</span>
              <input id="v3-key-url" placeholder="https://api.example.com/v1" value="${t(n.apiUrl??i.baseUrl)}" autocomplete="off" />
            </label>
            <label class="v3-field">
              <span class="muted small">Engine Layer</span>
              <select id="v3-key-layer">
                <option value="L2" ${(n.layer||i.layer)==="L2"?"selected":""}>L2 Decision (non-autoregressive)</option>
                <option value="L3" ${(n.layer||i.layer)==="L3"?"selected":""}>L3 LLM (autoregressive)</option>
              </select>
            </label>
          </div>
        </details>
        <div class="row" style="justify-content:flex-end;">
          <button type="submit" class="primary sm">Save AI Model</button>
        </div>
      </form>`}if(l==="shortcut"){let r=(a.folders||[]).filter(i=>i.id!==u&&i.id!==a.rootFolderId);return`
      <div class="exp-composer-head">
        <strong>Add Folder Shortcut inside <code>${t(o)}</code></strong>
        <button type="button" class="sm" data-close-composer="1">Close</button>
      </div>
      <form id="v3-link-form" class="stack" style="gap:8px;">
        ${r.length===0?'<div class="muted small">No other folders available to shortcut yet.</div>':`<label class="v3-field">
               <span class="muted small">Target Folder (live reference)</span>
               <select id="v3-link-dst-folder">
                 ${r.map(i=>`<option value="${t(i.id)}">/${t(i.name)}</option>`).join("")}
               </select>
             </label>`}
        <div class="row" style="justify-content:flex-end;">
          <button type="submit" id="v3-link-submit-btn" class="primary sm" ${r.length===0?"disabled":""}>Create Shortcut</button>
        </div>
      </form>`}return l==="templates"?`
      <div class="exp-composer-head">
        <strong>Starter Templates</strong>
        <button type="button" class="sm" data-close-composer="1">Close</button>
      </div>
      <div class="v3-template-grid">
        ${I(c).map(i=>`
            <div class="item-card">
              <div class="item-head">
                <strong>${t(i.name)}</strong>
                ${i.recommended?'<span class="status-tag info">Suggested</span>':i.shared?'<span class="status-tag warn">Shared</span>':""}
              </div>
              <div class="muted small">${t(i.tagline)}</div>
              <div class="item-actions">
                <button type="button" class="primary sm" data-v3-apply-tpl="${t(i.id)}">Use Template</button>
              </div>
            </div>`).join("")}
      </div>`:""}export{P as ACTION_OPTIONS,$ as AI_PROVIDERS,S as BUILTIN_ACTORS,F as autoOrganizeGraph,U as fetchCatalogModels,O as fetchLiveProviderModels,_ as getModelsForProvider,E as renderComposerHtml,M as renderTidyPanelHtml};
