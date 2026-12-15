/* 現場作業予定 (Site Work Planner)
   Data (unchanged from the first version, so existing records keep working):
     config/team            {members:[{id,name,role:'manager'|'member',level?,color,pin?}], sysAdmin?, dayOn?}
     tasks/{id}             {title,note,owner,createdBy,due|null,done,doneAt,doneTs,images:[ref],createdAt,updatedAt,updatedBy}
     days/{date}_{memberId} {date,member,entries:[{id,s,e,text,done}],note}
   Routes: #/home  #/calendar  #/plan/tasks|day|report  #/export  #/settings/profile|team|display|app */
(() => {
"use strict";
const VERSION = "3.2.0";
const I18N = window.GY_I18N;
{ const nm = (window.DANDORI_CONFIG || window.GY_CONFIG)?.appName; if (nm) Object.values(I18N).forEach(L => { L.app = nm; }); }
const LOCALE = { ja:"ja-JP", zh:"zh-CN", en:"en-US" };
const COLORS = ["#e8590c","#2563a8","#2f7d4f","#7c3aed","#b45309","#be185d","#0e7490","#4b5563"];
const BUCKETS = ["overdue","today","3d","1w","later"];

/* ================= helpers ================= */
const ls = {
  get(k, d){ try{ const v = localStorage.getItem(k); return v == null ? d : v; }catch{ return d; } },
  set(k, v){ try{ localStorage.setItem(k, v); }catch{} },
};
function h(tag, props, ...kids){
  const el = document.createElement(tag);
  if (props) for (const [k, v] of Object.entries(props)){
    if (v == null || v === false) continue;
    if (k === "class") el.className = v;
    else if (k === "text") el.textContent = v;
    else if (k.startsWith("on") && typeof v === "function") el.addEventListener(k.slice(2), v);
    else if (k === "style") el.style.cssText = v;
    else if (k === "value") el.value = v;
    else el.setAttribute(k, v === true ? "" : v);
  }
  for (const c of kids.flat(9)){
    if (c == null || c === false) continue;
    el.append(c.nodeType ? c : document.createTextNode(String(c)));
  }
  return el;
}
const ICONS = {
  plus:'<path d="M12 5v14M5 12h14"/>',
  check:'<path d="M5 12.5l4.5 4.5L19 7.5"/>',
  left:'<path d="M15 18l-6-6 6-6"/>', right:'<path d="M9 18l6-6-6-6"/>',
  home:'<path d="M4 10.5L12 4l8 6.5V20a1 1 0 0 1-1 1h-5v-6h-4v6H5a1 1 0 0 1-1-1z"/>',
  calendar:'<rect x="3.5" y="5" width="17" height="15.5" rx="2"/><path d="M3.5 10h17M8 3v4M16 3v4"/>',
  list:'<path d="M10 6h10M10 12h10M10 18h10"/><path d="M4 6l1.5 1.5L8 5M4 12l1.5 1.5L8 11M4 18l1.5 1.5L8 17"/>',
  clock:'<circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/>',
  file:'<path d="M14 3H6.5A1.5 1.5 0 0 0 5 4.5v15A1.5 1.5 0 0 0 6.5 21h11a1.5 1.5 0 0 0 1.5-1.5V8z"/><path d="M14 3v5h5M8.5 13h7M8.5 17h4.5"/>',
  sheet:'<rect x="3.5" y="4" width="17" height="16" rx="1.5"/><path d="M3.5 9h17M3.5 14.5h17M9 9v11"/>',
  download:'<path d="M12 4v11M7 10.5l5 5 5-5M5 20h14"/>',
  printer:'<path d="M7 9V3.5h10V9"/><rect x="3.5" y="9" width="17" height="8" rx="1.5"/><path d="M7 14h10v6.5H7z"/>',
  xls:'<path d="M14 3H6.5A1.5 1.5 0 0 0 5 4.5v15A1.5 1.5 0 0 0 6.5 21h11a1.5 1.5 0 0 0 1.5-1.5V8z"/><path d="M14 3v5h5M9 12l5 5M14 12l-5 5"/>',
  pdf:'<path d="M14 3H6.5A1.5 1.5 0 0 0 5 4.5v15A1.5 1.5 0 0 0 6.5 21h11a1.5 1.5 0 0 0 1.5-1.5V8z"/><path d="M14 3v5h5M8.5 17v-4h1.5a1.2 1.2 0 0 1 0 2.4H8.5M13 13v4h1a2 2 0 0 0 0-4z"/>',
  gear:'<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/>',
  image:'<rect x="3" y="4" width="18" height="16" rx="2"/><circle cx="9" cy="10" r="2"/><path d="M21 16l-5-5-9 9"/>',
  camera:'<path d="M4 8h3l2-3h6l2 3h3a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V9a1 1 0 0 1 1-1z"/><circle cx="12" cy="13.5" r="3.5"/>',
  x:'<path d="M6 6l12 12M18 6L6 18"/>',
  copy:'<rect x="9" y="9" width="11" height="11" rx="2"/><path d="M5 15V5a2 2 0 0 1 2-2h8"/>',
  note:'<path d="M4 5h16M4 10h16M4 15h10"/>',
  arrow:'<path d="M5 12h14M13 6l6 6-6 6"/>',
  user:'<circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/>',
  users:'<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20a6.5 6.5 0 0 1 13 0"/><path d="M16 4.5a3.5 3.5 0 0 1 0 7M21.5 20a6.5 6.5 0 0 0-4-6"/>',
  globe:'<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c2.5 2.6 3.8 5.6 3.8 9s-1.3 6.4-3.8 9c-2.5-2.6-3.8-5.6-3.8-9S9.5 5.6 12 3z"/>',
  phone:'<rect x="6.5" y="2.5" width="11" height="19" rx="2.5"/><path d="M11 18.5h2"/>',
  info:'<circle cx="12" cy="12" r="9"/><path d="M12 11v5M12 8h.01"/>',
  shield:'<path d="M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6z"/>',
  bell:'<path d="M6 16V11a6 6 0 1 1 12 0v5l2 2H4z"/><path d="M10 20a2 2 0 0 0 4 0"/>',
  logout:'<path d="M15 4h3.5A1.5 1.5 0 0 1 20 5.5v13a1.5 1.5 0 0 1-1.5 1.5H15M10 16l-4-4 4-4M6 12h10"/>',
  refresh:'<path d="M20 11a8 8 0 0 0-14.3-4.9L4 8M4 4v4h4M4 13a8 8 0 0 0 14.3 4.9L20 16M20 20v-4h-4"/>',
  helmet:'<path d="M3 17h18M5 17v-3a7 7 0 0 1 14 0v3M10 7.5V5h4v2.5"/>',
};
const icon = (n, cls) => { const s = document.createElementNS("http://www.w3.org/2000/svg","svg"); s.setAttribute("viewBox","0 0 24 24"); s.setAttribute("class","icon"+(cls?" "+cls:"")); s.setAttribute("aria-hidden","true"); s.innerHTML = ICONS[n]; return s; };
const chkSvg = '<svg viewBox="0 0 24 24"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>';

const pad = n => String(n).padStart(2,"0");
const ymd = d => `${d.getFullYear()}-${pad(d.getMonth()+1)}-${pad(d.getDate())}`;
const parseD = s => { const [y,m,d] = s.split("-").map(Number); return new Date(y, m-1, d); };
const addDays = (s, n) => { const d = parseD(s); d.setDate(d.getDate()+n); return ymd(d); };
const today = () => ymd(new Date());
const diffDays = (a, b) => Math.round((parseD(a) - parseD(b)) / 864e5);
const nowHM = () => { const d = new Date(); return `${pad(d.getHours())}:${pad(d.getMinutes())}`; };
const rid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);

/* ================= state ================= */
const S = {
  lang: (() => { const s = ls.get("gy-lang"); return s && I18N[s] ? s : "ja"; })(),   // Japanese by default
  theme: ls.get("gy-theme","auto"),
  me: ls.get("gy-me", null) || ls.get("dandori-me", null) || null,
  planSub: ls.get("gy-plan","tasks"),
  focus: null,
  date: today(),        // planning day/report date
  homeDate: today(),
  team: null, teamFinal: false,
  tasks: new Map(), days: new Map(),
  got: { team:false, tasks:false, days:false },
  sync: "connecting", pending: 0, readonly: false,
  showDone: false, gatePin: null, gateAdd: false,
  fading: new Set(),
  seen: new Set(JSON.parse(ls.get("gy-seen", ls.get("dandori-seen","[]")) || "[]")),
  ex: { date: today(), mids: null, day:true, tasks:true, done:true, note:true },
  lastMain: "home",
};
const t = (k, vars) => { let s = (I18N[S.lang][k] ?? I18N.en[k] ?? k); if (vars) for (const [a,b] of Object.entries(vars)) s = s.split("{"+a+"}").join(b); return s; };
const members = () => (S.team?.members || []);
const mById = id => members().find(m => m.id === id);
const mName = id => mById(id)?.name || t("deletedMember");
const meM = () => mById(S.me);
// Roles: members (rank 0) and managers with a level 1, 2, 3 … (rank = level).
// A person manages everyone with a lower rank. The system administrator manages everyone and is the only one who changes roles and levels.
const sysAdminId = () => S.team?.sysAdmin || members().find(m => m.name === "倫")?.id || null;
const isSys = m => !!m && m.id === sysAdminId();
const lvlOf = m => m?.role === "manager" ? Math.max(1, parseInt(m.level, 10) || 1) : 0;
const rankOf = m => lvlOf(m);   // the sys admin is managed by role like anyone else, but manages everyone
const isPriv = m => isSys(m) || m?.role === "manager";
const sysBadge = () => h("span", { class:"badge mgr sys" }, icon("shield"), t("sysAdmin"));
const isMgr = () => isPriv(meM());
const amSys = () => isSys(meM()) && !S.readonly;
const canManage = mid => !S.readonly && (mid === S.me || isSys(meM()) || rankOf(meM()) > rankOf(mById(mid)));
const canEditMember = mid => canManage(mid);
const canAssign = () => !S.readonly;   // anyone may add a task for anyone; the card shows who added it
const canEditTask = tk => !S.readonly && (tk.owner === S.me || tk.createdBy === S.me || canManage(tk.owner));
const roleText = m => isSys(m) ? t("sysAdmin") : m?.role === "manager" ? `${t("manager")} ${t("lv", { n: lvlOf(m) })}` : t("member");
const roleBadge = m => isPriv(m) ? h("span", { class:"badge mgr" + (isSys(m) ? " sys" : "") }, icon("shield"), roleText(m)) : h("span", { class:"badge", text: t("member") });
const dayOn = () => S.team?.dayOn !== false;
const markEl = big => h("span", { class:"mark" + (big ? " lg" : ""), text:"予" });
const coLogo = cls => h("div", { class:"co-logo" + (cls ? " " + cls : "") }, h("img", { src:"logo.jpg", alt:"Asanuma" }));
const wideMQ = matchMedia("(min-width: 960px)");
const isWide = () => wideMQ.matches;

function applyTheme(){
  const r = document.documentElement;
  if (S.theme === "auto") r.removeAttribute("data-theme"); else r.setAttribute("data-theme", S.theme);
  r.lang = S.lang === "zh" ? "zh-CN" : S.lang;
}

/* ================= routing ================= */
// The current route lives in memory; the URL hash mirrors it (when the browser allows) so Back works and links can be shared.
let curPath = (location.hash || "").replace(/^#\/?/, "");
function route(){
  const p = curPath.split("/");
  const page = ["home","calendar","plan","export","settings"].includes(p[0]) ? p[0] : "home";
  let sub = p[1] || "";
  if (page === "plan" && !["tasks","day","report"].includes(sub)) sub = S.planSub;
  if (page === "plan" && sub === "day" && !dayOn()) sub = "tasks";
  return { page, sub };
}
function onRoute(){
  S.fading.clear();
  const r = route();
  if (r.page !== "settings") S.lastMain = r.page + (r.page === "plan" ? "/" + r.sub : "");
  if (r.page === "plan"){ S.planSub = r.sub; ls.set("gy-plan", r.sub); }
  render(true); scrollTo(0, 0);
}
function go(path){
  if (curPath === path){ render(true); return; }
  curPath = path;
  try { history.pushState(null, "", "#/" + path); } catch {}
  onRoute();
}
const navLink = (path, props, ...kids) => h("a", { ...props, href:"#/" + path, onclick: e => { if (e.metaKey || e.ctrlKey || e.shiftKey) return; e.preventDefault(); go(path); } }, ...kids);
addEventListener("popstate", () => { const p = (location.hash || "").replace(/^#\/?/, ""); if (p !== curPath){ curPath = p; onRoute(); } });
addEventListener("hashchange", () => { const p = (location.hash || "").replace(/^#\/?/, ""); if (p !== curPath){ curPath = p; onRoute(); } });

/* ================= stores ================= */
let store = null;
function localStore(){
  const KEY = "dandori-local-v1";
  let data = {}; const load = () => { try { data = JSON.parse(localStorage.getItem(KEY) || "{}"); } catch { data = {}; } }; load();
  const subs = new Set(); const meta = { fromCache:false, hasPendingWrites:false };
  const save = () => { try { localStorage.setItem(KEY, JSON.stringify(data)); } catch {} };
  const emit = () => subs.forEach(f => f());
  addEventListener("storage", e => { if (e.key === KEY){ load(); emit(); } });
  const clone = o => JSON.parse(JSON.stringify(o));
  return {
    mode: "local",
    watchCol(name, cb){ const f = () => cb(Object.keys(data).filter(k => k.split("/").length === 2 && k.startsWith(name + "/")).map(k => ({ id:k.split("/")[1], data:clone(data[k]) })), meta); subs.add(f); setTimeout(f); return () => subs.delete(f); },
    watchDoc(path, cb){ const f = () => cb(data[path] ? clone(data[path]) : null, meta); subs.add(f); setTimeout(f); return () => subs.delete(f); },
    async set(p, d){ data[p] = clone(d); save(); emit(); },
    async del(p){ delete data[p]; save(); emit(); },
    async get(p){ return data[p] ? clone(data[p]) : null; },
    async refresh(){ load(); emit(); },
  };
}

/* Azure Table Storage deployment (no server, nothing to fall asleep): the browser talks straight to
   Azure Storage with a SAS token. Records live in the table "docs", pictures in the blob container "photos".
   This plays the same /data and /photos API the server used to answer, so pagedStore works unchanged.
   _updatedAt is the table's own Timestamp (set by Azure, not by a phone's clock), so polling by it is safe. */
let gyFetch = (url, opt) => fetch(url, opt);
function tableBackend(cfg){
  const sas = String(cfg.sas || "").replace(/^\?/, "");
  const T = `https://${cfg.account}.table.core.windows.net/${cfg.table || "docs"}`;
  const B = `https://${cfg.account}.blob.core.windows.net/${cfg.container || "photos"}`;
  const TH = { "Accept":"application/json;odata=nometadata", "x-ms-version":"2019-02-02", "DataServiceVersion":"3.0;NetFx", "MaxDataServiceVersion":"3.0;NetFx" };
  const BH = { "x-ms-version":"2021-08-06" };
  const reply = (status, body) => new Response(status === 204 || body === undefined ? null : JSON.stringify(body), { status, headers:{ "Content-Type":"application/json" } });
  const fail = (status, code, message) => reply(status, { error:{ code, message } });
  const enc = v => encodeURIComponent(v).replace(/'/g, "%27");
  const norm = ts => { const m = /^(.*?)(?:\.(\d+))?Z$/.exec(ts || ""); return m ? `${m[1]}.${(m[2] || "").padEnd(7, "0").slice(0, 7)}Z` : ""; };
  const etagTime = r => { const m = /datetime'([^']+)'/.exec(decodeURIComponent(r.headers.get("ETag") || "")); return norm(m ? m[1] : new Date().toISOString()); };
  const key = id => `${T}(PartitionKey='d',RowKey='${enc(id)}')?${sas}`;
  const CHUNK = 30000;                         // a table string property holds up to 32K characters
  const toDoc = e => {
    let raw = ""; const n = +e.chunks || 0;
    for (let i = 0; i < n; i++) raw += e["data" + i] || "";
    return { _id: e.RowKey, _createdAt: e.created || "", _updatedAt: norm(e.Timestamp), path: e.path || "", data: n ? JSON.parse(raw) : null, deleted: !!e.deleted };
  };
  const toEnt = (id, body, created) => {
    const raw = JSON.stringify(body.data === undefined ? null : body.data);
    const ent = { PartitionKey:"d", RowKey:id, path: String(body.path || ""), deleted: !!body.deleted, chunks: 0 };
    if (created) ent.created = created;
    for (let i = 0; i < raw.length; i += CHUNK) ent["data" + (ent.chunks++)] = raw.slice(i, i + CHUNK);
    return ent;
  };
  async function query(filter){
    const out = []; let next = null;
    do {
      let q = `${sas}&$filter=${enc(filter)}`;
      if (next) q += `&NextPartitionKey=${enc(next[0])}` + (next[1] ? `&NextRowKey=${enc(next[1])}` : "");
      const r = await fetch(`${T}()?${q}`, { headers: TH, cache:"no-store" });
      if (!r.ok) throw Object.assign(new Error("table " + r.status), { status: r.status });
      out.push(...((await r.json()).value || []));
      const np = r.headers.get("x-ms-continuation-NextPartitionKey");
      next = np ? [np, r.headers.get("x-ms-continuation-NextRowKey")] : null;
    } while (next);
    return out;
  }
  const newId = () => (crypto.randomUUID ? crypto.randomUUID() : Date.now().toString(36) + Math.random().toString(36).slice(2));
  async function body(opt){ try { return JSON.parse(opt.body || "{}"); } catch { return {}; } }
  return async function(url, opt = {}){
    const u = new URL(url, location.href), m = (opt.method || "GET").toUpperCase();
    const [kind, id] = u.pathname.split("/").filter(Boolean);
    if (kind !== "data" && kind !== "photos") return fetch(url, opt);
    try {
      if (kind === "data"){
        if (!id && m === "GET"){
          const since = u.searchParams.get("since");
          let items = (await query("PartitionKey eq 'd'" + (since ? ` and Timestamp ge datetime'${since}'` : ""))).map(toDoc);
          if (u.searchParams.get("sort") === "_updatedAt"){
            items.sort((a, b) => a._updatedAt < b._updatedAt ? 1 : -1);
            items = items.slice(0, +u.searchParams.get("limit") || 40);
          }
          return reply(200, { items, nextCursor: null });
        }
        if (!id && m === "POST"){
          const b = await body(opt), _id = newId(), created = new Date().toISOString();
          const r = await fetch(`${T}?${sas}`, { method:"POST", headers:{ ...TH, "Content-Type":"application/json", "Prefer":"return-no-content" }, body: JSON.stringify(toEnt(_id, b, created)) });
          if (!r.ok) return fail(r.status, "http_" + r.status, "table insert failed");
          return reply(201, { _id, _createdAt: created, _updatedAt: etagTime(r), path: String(b.path || ""), data: b.data ?? null, deleted: !!b.deleted });
        }
        if (id && m === "PUT"){
          const b = await body(opt);
          const r = await fetch(key(id), { method:"MERGE", headers:{ ...TH, "Content-Type":"application/json", "If-Match":"*" }, body: JSON.stringify(toEnt(id, b)) });
          if (r.status === 404) return fail(404, "not_found", "not found");
          if (!r.ok) return fail(r.status, "http_" + r.status, "table update failed");
          return reply(200, { _id: id, _createdAt: "", _updatedAt: etagTime(r), path: String(b.path || ""), data: b.data ?? null, deleted: !!b.deleted });
        }
        if (id && m === "DELETE"){
          const r = await fetch(key(id), { method:"DELETE", headers:{ ...TH, "If-Match":"*" } });
          return r.ok || r.status === 404 ? reply(204) : fail(r.status, "http_" + r.status, "table delete failed");
        }
        return fail(405, "invalid_argument", "unsupported");
      }
      // photos: one JSON blob per picture, {data: "data:image/jpeg;base64,..."}
      if (!id && m === "POST"){ const _id = newId().replace(/-/g, "").slice(0, 20); return putPhoto(_id, await body(opt), 201); }
      if (id && m === "PUT") return putPhoto(id, await body(opt), 200);
      if (id && (m === "GET" || m === "HEAD")){
        const r = await fetch(`${B}/${enc(id)}.json?${sas}`, { method: m, headers: BH });
        if (r.status === 404) return fail(404, "not_found", "not found");
        if (!r.ok) return fail(r.status, "http_" + r.status, "blob read failed");
        return m === "HEAD" ? new Response(null, { status: 200 }) : new Response(await r.text(), { status: 200, headers:{ "Content-Type":"application/json" } });
      }
      if (id && m === "DELETE"){ const r = await fetch(`${B}/${enc(id)}.json?${sas}`, { method:"DELETE", headers: BH }); return r.ok || r.status === 404 ? reply(204) : fail(r.status, "http_" + r.status, "blob delete failed"); }
      return fail(405, "invalid_argument", "unsupported");
    } catch (e){
      if (e && e.status) return fail(e.status, "http_" + e.status, e.message);
      throw e;                                  // network down: callers treat it as offline
    }
  };
  async function putPhoto(_id, b, status){
    if (!String(b.data || "").startsWith("data:image/")) return fail(400, "invalid_argument", "data must be an image data URL");
    const r = await fetch(`${B}/${enc(_id)}.json?${sas}`, { method:"PUT", headers:{ ...BH, "x-ms-blob-type":"BlockBlob", "Content-Type":"application/json" }, body: JSON.stringify({ data: b.data, by: b.by, at: b.at }) });
    return r.ok ? reply(status, { _id }) : fail(r.status, "http_" + r.status, "blob write failed");
  }
}

/* paged.net deployment: the site's own same-origin JSON database (no push, so poll by _updatedAt). */
let pagedCfg = null;
function pagedStore(cfg){
  pagedCfg = cfg;
  const base = cfg.dataPath || "/data";
  const cache = new Map(), ids = new Map(), subs = new Set(), errSubs = new Set();
  let loaded = false, lastAt = "", polling = null;
  const meta = () => ({ fromCache: !loaded, hasPendingWrites: false });
  const emit = () => subs.forEach(f => { try { f(); } catch (e) { console.error(e); } });
  async function api(url, opt){
    const r = await gyFetch(url, { cache:"no-store", ...opt });
    if (r.status === 204) return null;
    const j = await r.json().catch(() => null);
    if (!r.ok){ const e = new Error(j?.error?.message || ("HTTP " + r.status)); e.code = j?.error?.code || ("http_" + r.status); e.status = r.status; throw e; }
    return j;
  }
  const dupes = new Set();
  function apply(doc){
    if (!doc || typeof doc.path !== "string" || !doc._id) return false;
    const cur = ids.get(doc.path);
    if (cur && cur._id !== doc._id){
      if (cur.at > doc._updatedAt){ dupes.add(doc._id); return false; }
      dupes.add(cur._id);
    } else if (cur && cur.at >= doc._updatedAt) return false;   // already have this version (or newer)
    ids.set(doc.path, { _id: doc._id, at: doc._updatedAt });
    if (doc.deleted) cache.delete(doc.path); else cache.set(doc.path, doc.data);
    return true;
  }
  function sweepDupes(){ for (const id of dupes){ dupes.delete(id); api(`${base}/${id}`, { method:"DELETE" }).catch(() => {}); } }
  async function full(){
    const docs = []; let cursor = null;
    do {
      const j = await api(`${base}?limit=100${cursor ? "&cursor=" + encodeURIComponent(cursor) : ""}`);
      docs.push(...(j.items || [])); cursor = j.nextCursor;
    } while (cursor);
    cache.clear(); ids.clear();
    docs.sort((a, b) => (a._updatedAt < b._updatedAt ? -1 : 1)).forEach(apply);
    lastAt = docs.reduce((m, d) => d._updatedAt > m ? d._updatedAt : m, "");
    loaded = true;
  }
  async function delta(){
    const j = await api(`${base}?sort=_updatedAt&order=desc&limit=40${lastAt ? "&since=" + encodeURIComponent(lastAt) : ""}`);
    const items = (j.items || []).filter(d => d._updatedAt >= lastAt);
    if (items.length === 40){ await full(); return true; }
    let changed = false;
    items.reverse().forEach(d => { if (apply(d)) changed = true; if (d._updatedAt > lastAt) lastAt = d._updatedAt; });
    return changed;
  }
  let lastFull = 0;
  function sync(forceFull){
    if (polling) return polling;
    polling = (async () => {
      const wasLoaded = loaded;
      if (!loaded || forceFull || Date.now() - lastFull > (cfg.fullMs || 600000)){ await full(); lastFull = Date.now(); emit(); }
      else if (await delta()) emit();
      sweepDupes();
      if (S.sync !== "synced" || !wasLoaded){ S.sync = "synced"; render(); }
    })().catch(e => { console.error(e); S.sync = "offline"; render(); if (!loaded) errSubs.forEach(f => f(e)); })
       .finally(() => { polling = null; });
    return polling;
  }
  sync(true);
  setInterval(() => { if (document.visibilityState === "visible") sync(); }, cfg.pollMs || 4000);
  document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") sync(); });
  addEventListener("online", () => sync(true));
  async function put(p, body){
    const known = ids.get(p);
    let doc;
    if (known){
      try { doc = await api(`${base}/${known._id}`, { method:"PUT", headers:{ "Content-Type":"application/json" }, body: JSON.stringify(body) }); }
      catch (e) { if (e.status !== 404) throw e; ids.delete(p); }
    }
    if (!doc) doc = await api(base, { method:"POST", headers:{ "Content-Type":"application/json" }, body: JSON.stringify(body) });
    apply(doc);
  }
  const listCol = name => [...cache.keys()].filter(k => k.startsWith(name + "/") && k.split("/").length === 2).map(k => ({ id: k.split("/")[1], data: cache.get(k) }));
  return {
    mode: "remote",
    watchCol(name, cb, err){ const f = () => loaded && cb(listCol(name), meta()); subs.add(f); if (err) errSubs.add(err); if (loaded) setTimeout(f); return () => subs.delete(f); },
    watchDoc(path, cb, err){ const f = () => loaded && cb(cache.has(path) ? cache.get(path) : null, meta()); subs.add(f); if (err) errSubs.add(err); if (loaded) setTimeout(f); return () => subs.delete(f); },
    async set(p, d){
      const had = cache.has(p), prev = cache.get(p);
      cache.set(p, d); emit();
      try { await put(p, { path: p, data: d }); }
      catch (e) { had ? cache.set(p, prev) : cache.delete(p); emit(); throw e; }
    },
    async del(p){
      const had = cache.has(p), prev = cache.get(p);
      cache.delete(p); emit();
      if (!ids.has(p)) return;
      try { await put(p, { path: p, deleted: true, data: null }); }   // tombstone so other devices notice
      catch (e) { if (had){ cache.set(p, prev); emit(); } throw e; }
    },
    async get(p){ return cache.has(p) ? cache.get(p) : null; },
    refresh: () => sync(true),
  };
}

async function write(path, doc){
  S.pending++; renderSync();
  try { await store.set(path, doc); }
  catch (e) { handleWriteErr(e); throw e; }
  finally { S.pending--; renderSync(); }
}
async function remove(path){
  S.pending++; renderSync();
  try { await store.del(path); }
  catch (e) { handleWriteErr(e); throw e; }
  finally { S.pending--; renderSync(); }
}
function handleWriteErr(e){
  if (e && e.code === "invalid_argument" && store.mode === "remote"){ S.readonly = true; render(); }
  toast(t("errSave"), true);
}

/* ================= images ================= */
const imgCache = new Map();
async function loadBitmap(file){
  if ("createImageBitmap" in window){ try { return await createImageBitmap(file, { imageOrientation:"from-image" }); } catch {} }
  return await new Promise((res, rej) => { const u = URL.createObjectURL(file); const im = new Image(); im.onload = () => res(im); im.onerror = rej; im.src = u; });
}
async function compress(file, max, q){
  const bmp = await loadBitmap(file);
  const w = bmp.width, hh = bmp.height, sc = Math.min(1, max / Math.max(w, hh));
  const c = document.createElement("canvas"); c.width = Math.round(w*sc); c.height = Math.round(hh*sc);
  const ctx = c.getContext("2d"); ctx.fillStyle = "#fff"; ctx.fillRect(0,0,c.width,c.height); ctx.drawImage(bmp, 0, 0, c.width, c.height);
  return await new Promise(r => c.toBlob(r, "image/jpeg", q));
}
const blobToDataURL = b => new Promise(r => { const fr = new FileReader(); fr.onload = () => r(fr.result); fr.readAsDataURL(b); });
async function saveImage(file){
  if (pagedCfg){
    let blob = await compress(file, 1400, 0.78);
    if (blob.size > 300000) blob = await compress(file, 1100, 0.7);
    if (blob.size > 300000) blob = await compress(file, 900, 0.6);
    const url = await blobToDataURL(blob);
    const r = await gyFetch(pagedCfg.photoPath || "/photos", { method:"POST", headers:{ "Content-Type":"application/json" }, body: JSON.stringify({ data: url, by: S.me, at: Date.now() }) });
    const j = await r.json().catch(() => null);
    if (!r.ok || !j?._id) throw new Error(j?.error?.message || ("HTTP " + r.status));
    imgCache.set("g:" + j._id, url);
    return { g: j._id };
  }
  let blob = await compress(file, 1100, 0.72);
  if (blob.size > 180000) blob = await compress(file, 820, 0.62);
  if (blob.size > 180000) blob = await compress(file, 640, 0.55);
  const url = await blobToDataURL(blob);
  const id = rid();
  await write("imgs/" + id, { data:url, by:S.me, at:Date.now() });
  imgCache.set("d:" + id, url);
  return { d: id };
}
async function imgSrc(ref){
  if (ref.g){
    const kg = "g:" + ref.g;
    if (imgCache.has(kg)) return imgCache.get(kg);
    const pg = gyFetch(`${pagedCfg?.photoPath || "/photos"}/${ref.g}`).then(r => r.ok ? r.json() : null)
      .then(d => { const u = d?.data && String(d.data).startsWith("data:image/") ? d.data : ""; imgCache.set(kg, u); return u; }).catch(() => "");
    imgCache.set(kg, pg); return pg;
  }
  const k = "d:" + ref.d;
  if (imgCache.has(k)) return imgCache.get(k);
  const p = store.get("imgs/" + ref.d).then(d => { const u = d?.data && String(d.data).startsWith("data:image/") ? d.data : ""; imgCache.set(k, u); return u; }).catch(() => "");
  imgCache.set(k, p); return p;
}
function imgEl(ref, cls){
  const im = h("img", { class: cls || "", alt:"", loading:"lazy", decoding:"async" });
  Promise.resolve(imgSrc(ref)).then(u => { if (u) im.src = u; });
  return im;
}
async function dropImage(ref){
  try {
    if (ref.d) await remove("imgs/" + ref.d);
    else if (ref.g && pagedCfg) await gyFetch(`${pagedCfg.photoPath || "/photos"}/${ref.g}`, { method:"DELETE" });
  } catch {}
}
const refKey = r => r.a || r.d || r.s || r.g || r.x;
function lightbox(ref){
  const lb = h("div", { class:"lightbox", role:"dialog", "aria-modal":"true", onclick:() => lb.remove() }, imgEl(ref), h("button", { "aria-label": t("close") }, icon("x")));
  document.body.append(lb);
}

/* ================= task / day logic ================= */
function bucketOf(tk, ref = today()){
  if (!tk.due) return "later";
  const d = diffDays(tk.due, ref);
  if (d < 0) return "overdue";
  if (d === 0) return "today";
  if (d <= 3) return "3d";
  if (d <= 7) return "1w";
  return "later";
}
function taskSort(a, b){
  const ad = a.due || "9999", bd = b.due || "9999";
  if (ad !== bd) return ad < bd ? -1 : 1;
  return (a.createdAt||0) - (b.createdAt||0);
}
// A finished task stays in its due bucket (struck through) while that bucket is still on screen:
// due today or later -> its bucket; no due / already past due -> only on the day it was finished.
function doneBucket(tk, ref = today()){
  if (!tk.done) return null;
  if (tk.due && tk.due >= ref) return bucketOf(tk, ref);
  return tk.doneAt === ref ? (tk.due ? "today" : "later") : null;
}
const tasksOf = mid => [...S.tasks.values()].filter(x => x.owner === mid);
// "NEW" = a task someone else added for me that I have not looked at yet.
// Seen state lives on the task itself (seenAt) so it is shared by all my devices.
const isNewForMe = x => !!x && x.owner === S.me && !!x.createdBy && x.createdBy !== S.me && !x.done && !x.seenAt && !S.seen.has(x.id);
const showNew = x => isNewForMe(x) || (S.fading.has(x.id) && x.owner === S.me && !x.done);
const newAssigned = () => [...S.tasks.values()].filter(showNew);
function markTaskSeen(id){
  const tk = S.tasks.get(id); if (!tk || !isNewForMe(tk)) return;
  S.seen.add(id); saveSeen(); S.fading.add(id);           // keeps its tag until I leave this screen
  const next = { ...tk, seenAt: Date.now() }; delete next.id;
  S.tasks.set(id, { ...next, id });
  if (!S.readonly) write("tasks/" + id, next).catch(() => {});
}
// A NEW card that has been on screen for a moment counts as seen.
let newIO = null; const newTimers = new Map();
function observeNew(){
  if (!("IntersectionObserver" in window)) return;
  newIO?.disconnect();                       // timers survive re-renders (the list redraws on every sync)
  const onScreen = id => [...document.querySelectorAll("[data-newid]")].some(el => {
    if (el.dataset.newid !== id) return false;
    const r = el.getBoundingClientRect();
    return r.height > 0 && r.top < innerHeight && r.bottom > 0 && document.visibilityState === "visible";
  });
  newIO = new IntersectionObserver(es => es.forEach(e => {
    const id = e.target.dataset.newid;
    if (e.isIntersecting){
      if (!newTimers.has(id)) newTimers.set(id, setTimeout(() => { newTimers.delete(id); if (onScreen(id)) markTaskSeen(id); }, 1500));
    } else if (!onScreen(id)){ clearTimeout(newTimers.get(id)); newTimers.delete(id); }
  }), { threshold: 0.6 });
  document.querySelectorAll("[data-newid]").forEach(el => newIO.observe(el));
}
const saveSeen = () => ls.set("gy-seen", JSON.stringify([...S.seen].slice(-500)));
function markSeen(){ newAssigned().forEach(x => markTaskSeen(x.id)); S.fading.clear(); render(); }
async function toggleDone(tk){
  if (!canEditTask(tk)) return toast(t("noPerm"), true);
  const done = !tk.done;
  const next = { ...tk, done, doneAt: done ? today() : null, doneTs: done ? Date.now() : null, updatedAt: Date.now(), updatedBy: S.me };
  delete next.id;
  S.tasks.set(tk.id, { ...next, id: tk.id }); render();
  try { await write("tasks/" + tk.id, next); } catch {}
}
const dayKey = (date, mid) => `${date}_${mid}`;
const getDay = (date, mid) => S.days.get(dayKey(date, mid)) || { date, member:mid, entries:[], note:"" };
async function writeDay(date, mid, patch){
  const cur = getDay(date, mid);
  const next = { ...cur, ...patch, date, member: mid, updatedAt: Date.now(), updatedBy: S.me };
  delete next.id;
  S.days.set(dayKey(date, mid), next); render();
  try { await write("days/" + dayKey(date, mid), next); } catch {}
}
const sortEntries = es => [...es].sort((a, b) => (a.s||"99") < (b.s||"99") ? -1 : (a.s||"99") > (b.s||"99") ? 1 : 0);

/* ================= formatting ================= */
const fmtDate = (s, opts) => new Intl.DateTimeFormat(LOCALE[S.lang], opts).format(parseD(s));
const fmtShort = s => fmtDate(s, { month:"numeric", day:"numeric" });
const fmtLong = s => fmtDate(s, { month:"long", day:"numeric", weekday:"short" });
const fmtFull = s => fmtDate(s, { year:"numeric", month:"long", day:"numeric", weekday:"short" });
const fmtTime = ts => new Intl.DateTimeFormat(LOCALE[S.lang], { month:"numeric", day:"numeric", hour:"2-digit", minute:"2-digit" }).format(new Date(ts));
function relDue(due){
  const d = diffDays(due, today());
  if (d === 0) return t("qToday");
  if (d === 1) return t("qTomorrow");
  return fmtShort(due);
}

/* ================= ui primitives ================= */
let toastTimer;
function toast(msg, bad){
  document.querySelectorAll(".toast").forEach(x => x.remove());
  const el = h("div", { class:"toast" + (bad ? " bad" : ""), role:"status", text: msg });
  document.body.append(el); clearTimeout(toastTimer); toastTimer = setTimeout(() => el.remove(), bad ? 4200 : 1900);
}
function avatar(m, size){
  const name = m?.name || "?";
  return h("span", { class:"av" + (size ? " " + size : ""), style:`background:${m?.color || "#8c9199"}`, "aria-hidden":"true", text: [...name][0] });
}
let sheetEl = null, sheetOnClose = null;
function closeSheet(){ if (!sheetEl) return; const s = sheetEl; sheetEl = null; s.classList.remove("in"); setTimeout(() => s.remove(), 160); document.removeEventListener("keydown", escSheet); const f = sheetOnClose; sheetOnClose = null; f && f(); render(); }
function escSheet(e){ if (e.key === "Escape") closeSheet(); }
function openSheet(title, body, footer, onClose){
  if (sheetEl){ sheetEl.remove(); sheetEl = null; }
  sheetOnClose = onClose || null;
  const scrim = h("div", { class:"scrim", onclick: e => { if (e.target === scrim) closeSheet(); } },
    h("div", { class:"sheet", role:"dialog", "aria-modal":"true", "aria-label": title },
      h("div", { class:"sh-h" }, h("h2", { text:title }), h("button", { class:"iconbtn", "aria-label":t("close"), onclick: closeSheet }, icon("x"))),
      h("div", { class:"sh-b" }, body),
      footer ? h("div", { class:"sh-f" }, footer) : null));
  document.body.append(scrim); sheetEl = scrim;
  requestAnimationFrame(() => scrim.classList.add("in"));
  document.addEventListener("keydown", escSheet);
  return scrim;
}
function confirmBtn(label, armedLabel, onConfirm, cls = "btn danger"){
  let armed = false, tm;
  const b = h("button", { class: cls, type:"button", text: label, onclick: () => {
    if (!armed){ armed = true; b.textContent = armedLabel; b.classList.add("armed"); tm = setTimeout(() => { armed = false; b.textContent = label; b.classList.remove("armed"); }, 3500); return; }
    clearTimeout(tm); onConfirm();
  }});
  return b;
}
const checkBtn = (checked, label, onClick, disabled) => { const b = h("button", { class:"chk", type:"button", role:"checkbox", "aria-checked": String(!!checked), "aria-label": label, disabled: !!disabled, onclick: onClick }); b.innerHTML = chkSvg; return b; };
function setLang(k){ S.lang = k; ls.set("gy-lang", k); applyTheme(); render(true); }
function pageHead(eyebrow, title, acts){
  return h("div", { class:"ph" }, h("div", {}, eyebrow ? h("div", { class:"eyebrow", text: eyebrow }) : null, h("h1", { text: title })), acts ? h("div", { class:"acts" }, acts) : null);
}
function card(title, ic, acts, body, cls){
  return h("section", { class:"card" + (cls ? " " + cls : "") },
    title ? h("div", { class:"card-h" }, ic ? icon(ic) : null, h("h2", {}, title), acts ? h("div", { class:"acts" }, acts) : null) : null,
    body);
}

/* ================= render ================= */
let raf = 0, deferred = false, forceNext = false;
const app = document.getElementById("app");
function render(force){
  if (force) forceNext = true;
  if (raf) return;
  let fired = false;
  const run = () => {
    if (fired) return; fired = true; raf = 0;
    force = forceNext; forceNext = false;
    const a = document.activeElement;
    if (!force && a && app.contains(a) && a.matches("textarea, input[type=text], input[type=password], input:not([type])")){ deferred = true; return; }
    deferred = false; draw(); observeNew();
  };
  raf = requestAnimationFrame(run);
  setTimeout(run, 60); // rAF pauses in background tabs
}
app.addEventListener("focusout", () => { if (deferred) setTimeout(() => render(), 0); });
wideMQ.addEventListener?.("change", () => render(true));
addEventListener("resize", () => fitPreview());

function syncState(){
  if (store?.mode === "local") return "local";
  if (S.pending > 0) return "saving";
  return S.sync;
}
function syncEl(cls){ const s = syncState(); return h("span", { class:"sync " + (cls||""), "data-s": s, role:"status" }, h("i"), t("s_" + s)); }
function renderSync(){ document.querySelectorAll(".sync").forEach(el => { const s = syncState(); el.dataset.s = s; el.lastChild.textContent = t("s_" + s); }); }

function draw(){
  document.title = t("app");
  const y = scrollY;
  app.replaceChildren();
  if (!store || !S.got.team || (!members().length && !S.teamFinal)){ app.append(gateLoading()); return; }
  if (!meM()){ app.append(gate()); return; }
  if (!S.focus || !mById(S.focus)) S.focus = S.me;
  const r = route();
  if (r.page === "settings"){ app.append(settingsPage(r.sub)); if (Math.abs(scrollY - y) > 2) scrollTo(0, y); return; }
  app.append(h("div", { class:"shell" },
    railEl(r),
    h("div", { class:"content" },
      topbarEl(r),
      h("main", { class:"main", id:"main" }, banners(), pageBody(r)),
      bnavEl(r))));
  if (r.page === "export") requestAnimationFrame(fitPreview);
  if (Math.abs(scrollY - y) > 2) scrollTo(0, y);
  maybeNews();
}
function pageBody(r){
  if (r.page === "calendar") return calendarPage();
  if (r.page === "plan") return planPage(r.sub);
  if (r.page === "export") return exportPage();
  return homePage();
}
function pageTitle(r){
  if (r.page === "plan") return t("plan_" + r.sub);
  if (r.page === "export") return t("exportTitle");
  if (r.page === "calendar") return t("nav_calendar");
  return t("app");
}
function railEl(r){
  const me = meM(); const na = newAssigned().length;
  const link = (href, ic, label, cur, cls, extra) => navLink(href, { class: cls || null, "aria-current": cur ? "page" : null }, ic ? icon(ic) : null, h("span", { text: label }), extra);
  return h("aside", { class:"rail", "aria-label": t("app") },
    h("div", { class:"brand" }, markEl(), h("div", {}, h("b", { text: t("app") }), h("small", { text: t("tagline") }))),
    h("div", { class:"me" }, avatar(me), h("div", { style:"min-width:0" }, h("b", { text: me.name }), h("small", { text: roleText(me) }))),
    h("div", { class:"grp", text: t("grp_main") }),
    link("home", "home", t("nav_home"), r.page === "home", null, na ? h("span", { class:"pill", text:String(na) }) : null),
    link("calendar", "calendar", t("nav_calendar"), r.page === "calendar"),
    h("div", { class:"grp", text: t("grp_plan") }),
    link("plan/tasks", "list", t("plan_tasks"), r.page === "plan" && r.sub === "tasks"),
    dayOn() ? link("plan/day", "calendar", t("plan_day"), r.page === "plan" && r.sub === "day") : null,
    link("plan/report", "file", t("plan_report"), r.page === "plan" && r.sub === "report"),
    h("div", { class:"grp", text: t("exportEyebrow") }),
    link("export", "sheet", t("nav_export"), r.page === "export"),
    h("div", { class:"foot" },
      coLogo("rail-logo"),
      link("settings/profile", "gear", t("nav_settings"), false),
      syncEl()));
}
function topbarEl(r){
  return h("header", { class:"topbar" }, h("div", { class:"topbar-in" },
    markEl(),
    h("span", { class:"ttl", text: pageTitle(r) }),
    h("span", { class:"spacer" }),
    syncEl(),
    h("button", { class:"iconbtn", "aria-label": t("nav_settings"), onclick: () => go("settings/profile") }, icon("gear"))));
}
function bnavEl(r){
  const na = newAssigned().length;
  const b = (path, ic, label, cur, dot) => h("button", { class: dot ? "dot-badge" : null, "aria-current": cur ? "page" : null, onclick: () => go(path) }, icon(ic), label);
  return h("nav", { class:"bnav", "aria-label":"Main" },
    b("home", "home", t("nav_home"), r.page === "home", na > 0),
    b("calendar", "calendar", t("nav_calendar"), r.page === "calendar"),
    b("plan/" + S.planSub, "list", t("nav_plan"), r.page === "plan"),
    b("export", "sheet", t("nav_export"), r.page === "export"));
}
function banners(){
  const out = [];
  if (store.mode === "local") out.push(h("div", { class:"banner" }, icon("info"), h("span", { text: t("localBanner") })));
  else if (S.sync === "offline") out.push(h("div", { class:"banner" }, icon("info"), h("span", { text: t("offlineBanner") })));
  if (S.readonly) out.push(h("div", { class:"banner" }, icon("shield"), h("span", { text: t("readonly") })));
  return out;
}

/* ================= sign-in ================= */
function langSeg(){
  return h("div", { class:"seg", role:"group", "aria-label": t("language") },
    [["ja","日本語"],["zh","中文"],["en","EN"]].map(([k, l]) => h("button", { type:"button", "aria-pressed": String(S.lang === k), onclick: () => setLang(k), text: l })));
}
function gateArt(){
  return h("div", { class:"gate-art" },
    coLogo("gate-logo"),
    h("h1", { text: t("app") }),
    h("p", { text: t("gateLead") }),
    h("div", { class:"feat" },
      h("div", {}, icon("home"), t("feat1")), h("div", {}, icon("users"), t("feat2")), h("div", {}, icon("sheet"), t("feat3"))));
}
function mobileBrand(){ return h("div", { class:"gate-mobile-brand" }, coLogo("m-logo"), markEl(true), h("div", {}, h("b", { text: t("app") }), h("small", { text: t("tagline") }))); }
function gateLoading(){
  return h("div", { class:"gate" }, gateArt(), h("div", { class:"gate-main" }, h("div", { class:"gate-box" }, mobileBrand(),
    S.sync === "offline" ? h("div", { class:"banner" }, icon("info"), h("span", { text: t("cantReach") })) : h("div", { class:"loading" }, h("span", { class:"spin" }), t("connectWait")))));
}
function gate(){
  const ms = members();
  const box = h("div", { class:"gate-box" }, mobileBrand());
  const wrap = h("div", { class:"gate" }, gateArt(), h("div", { class:"gate-main" }, box));
  if (store.mode === "local") box.append(h("div", { class:"banner" }, icon("info"), h("span", { text: t("localBanner") })));
  if (S.gatePin){
    const m = mById(S.gatePin);
    const inp = h("input", { class:"in", id:"pin", type:"password", inputmode:"numeric", maxlength:"8", autocomplete:"off", "aria-label": t("pin") });
    const err = h("div", { class:"err", role:"alert" });
    const tryPin = () => { if (inp.value === String(m.pin)) enter(m.id); else { err.textContent = t("pinWrong"); inp.select(); } };
    inp.addEventListener("keydown", e => { if (e.key === "Enter") tryPin(); });
    box.append(
      h("div", { style:"display:flex;align-items:center;gap:12px" }, avatar(m, "lg"), h("h2", { text: t("enterPin", { n: m.name }) })),
      h("div", { class:"pinrow" }, inp, h("button", { class:"btn primary", onclick: tryPin, text: t("go") })),
      err,
      h("div", {}, h("button", { class:"btn ghost", onclick: () => { S.gatePin = null; render(true); } }, icon("left"), t("back"))));
    setTimeout(() => inp.focus(), 50);
    return wrap;
  }
  box.append(h("div", {}, h("h2", { text: t("signinTitle") }), h("p", { class:"muted", style:"margin:6px 0 0", text: ms.length ? t("signinSub") : t("firstMember") })));
  if (ms.length){
    box.append(h("div", { class:"who" }, ms.map(m => h("button", { type:"button", onclick: () => { if (isPriv(m) && m.pin){ S.gatePin = m.id; render(true); } else enter(m.id); } },
      avatar(m), h("b", { text: m.name }),
      roleBadge(m),
      icon("right", "chev")))));
  }
  if (!S.readonly && (S.gateAdd || !ms.length)) box.append(memberForm(!ms.length));
  else if (!S.readonly) box.append(h("div", {}, h("button", { class:"btn ghost", onclick: () => { S.gateAdd = true; render(true); } }, icon("plus"), t("newcomer"))));
  box.append(h("div", { class:"gate-foot" }, h("div", { style:"display:flex;align-items:center;gap:10px;flex-wrap:wrap" }, langSeg(), h("span", { class:"spacer" }), syncEl()), installHintEl()));
  return wrap;
}
function memberForm(first){
  const name = h("input", { class:"in", id:"nm-new", placeholder: t("namePh"), maxlength:"20", autocomplete:"off" });
  const err = h("div", { class:"err", role:"alert" });
  const submit = async e => {
    e.preventDefault();
    const n = name.value.trim(); if (!n){ err.textContent = t("titleReq"); name.focus(); return; }
    const ms = members();
    const m = { id: "m" + rid(), name: n, role: first ? "manager" : "member", color: COLORS[ms.length % COLORS.length] };
    const next = { ...(S.team || {}), members: [...ms, m], updatedAt: Date.now() };
    S.team = next;
    try { await write("config/team", next); S.gateAdd = false; enter(m.id); } catch {}
  };
  return h("form", { class:"card", onsubmit: submit }, h("div", { class:"card-b" },
    h("h3", { text: t("newcomer") }),
    h("div", { class:"field" }, h("label", { for:"nm-new", text: t("name") }), name),
    first ? h("p", { class:"hint" }, icon("shield"), t("manager")) : null,
    err,
    h("div", { style:"display:flex;gap:8px" }, h("button", { class:"btn primary", type:"submit", text: t("register") }), !first ? h("button", { class:"btn ghost", type:"button", onclick: () => { S.gateAdd = false; render(true); }, text: t("cancel") }) : null)));
}
function enter(id){ S.me = id; S.focus = id; S.gatePin = null; S.homeDate = today(); ls.set("gy-me", id); render(true); scrollTo(0,0); }
function logout(){ S.me = null; ls.set("gy-me",""); ls.set("dandori-me",""); go("home"); }
let installEvt = null;
addEventListener("beforeinstallprompt", e => { e.preventDefault(); installEvt = e; render(); });
addEventListener("appinstalled", () => { installEvt = null; render(); });
const isStandalone = () => matchMedia("(display-mode: standalone)").matches || navigator.standalone;
function installHintEl(){ return isStandalone() ? null : h("p", { class:"hint" }, icon("phone"), t("installHint")); }

/* ================= task card & editor ================= */
function taskCard(tk, opts = {}){
  const ref = opts.ref || today();
  const b = tk.done ? "done" : bucketOf(tk, ref);
  const editable = canEditTask(tk);
  const meta = [];
  if (tk.due && !tk.done) meta.push(h("span", { class:"tag" + (b === "overdue" ? " over" : b === "today" ? " tdy" : "") }, icon("clock"), b === "overdue" ? `${t("b_overdue")} · ${fmtShort(tk.due)}` : relDue(tk.due)));
  if (tk.done && tk.doneAt) meta.push(h("span", { class:"tag" }, icon("check"), fmtShort(tk.doneAt)));
  if (opts.owner) meta.push(h("span", { class:"tag" }, avatar(mById(tk.owner), "sm"), mName(tk.owner)));
  if (tk.createdBy && tk.createdBy !== tk.owner) meta.push(h("span", { class:"tag from" }, icon("arrow"), t("from", { n: mName(tk.createdBy) })));
  const isNew = showNew(tk);
  if (isNew) meta.push(h("span", { class:"tag new", text: t("newTag") }));
  if (tk.images?.length) meta.push(h("span", { class:"tag" }, icon("image"), String(tk.images.length)));
  return h("div", { class:"task" + (tk.done ? " is-done" : "") + (isNew ? " is-new" : ""), "data-b": b, "data-newid": isNewForMe(tk) ? tk.id : null, tabindex:"0", role:"button", onclick: () => openTask(tk), onkeydown: e => { if (e.key === "Enter") openTask(tk); } },
    checkBtn(tk.done, t("markDone"), e => { e.stopPropagation(); toggleDone(tk); }, !editable),
    h("div", { class:"tb" },
      h("div", { class:"tt", text: tk.title }),
      tk.note && opts.note !== false ? h("div", { class:"tn", text: tk.note }) : null,
      meta.length ? h("div", { class:"meta" }, meta) : null),
    tk.images?.length ? imgEl(tk.images[0], "thumb") : null);
}
function openTask(tk, preset){
  const isNew = !tk;
  const editable = isNew ? !S.readonly : canEditTask(tk);
  const d = isNew
    ? { title:"", note:"", owner: preset?.owner || S.me, due: preset && "due" in preset ? preset.due : today(), done:false, images:[] }
    : JSON.parse(JSON.stringify(tk));
  d.images = d.images || [];
  if (!isNew) markTaskSeen(tk.id);
  const origImages = [...d.images];
  const added = [];
  let busy = 0, saved = false;

  const title = h("textarea", { class:"in", id:"tk-title", rows:"2", style:"min-height:56px", placeholder: t("titlePh"), maxlength:"200", disabled: !editable, value: d.title });
  const titleErr = h("div", { class:"err", role:"alert" });
  const note = h("textarea", { class:"in", id:"tk-note", rows:"4", placeholder: t("notePh"), maxlength:"4000", disabled: !editable, value: d.note || "" });
  const assignable = isNew || tk.createdBy === S.me ? members() : members().filter(m => canManage(m.id) || m.id === d.owner);
  const owner = h("select", { class:"in", id:"tk-owner", disabled: !editable || assignable.length < 2 }, assignable.map(m => h("option", { value: m.id, text: m.name + (m.id === S.me ? ` (${t("you")})` : "") })));
  owner.value = d.owner;
  if (!mById(d.owner)){ owner.append(h("option", { value:d.owner, text:t("deletedMember") })); owner.value = d.owner; }

  const dateIn = h("input", { class:"in", type:"date", id:"tk-due", disabled: !editable, value: d.due || "" });
  const quick = [["qToday",0],["qTomorrow",1],["q3",3],["q7",7],["qNone",null]];
  const qwrap = h("div", { class:"qd" });
  const drawQuick = () => qwrap.replaceChildren(...quick.map(([k, n]) => h("button", { type:"button", disabled: !editable, "aria-pressed": String(n === null ? !d.due : d.due === addDays(today(), n)), onclick: () => { d.due = n === null ? null : addDays(today(), n); dateIn.value = d.due || ""; drawQuick(); }, text: t(k) })), dateIn);
  dateIn.addEventListener("change", () => { d.due = dateIn.value || null; drawQuick(); });
  drawQuick();

  const photos = h("div", { class:"photos" });
  const drawPhotos = () => {
    photos.replaceChildren(
      ...d.images.map((ref, i) => h("div", { class:"ph-i" },
        (() => { const im = imgEl(ref); im.addEventListener("click", () => lightbox(ref)); return im; })(),
        editable ? h("button", { class:"x", type:"button", "aria-label": t("del"), onclick: () => { d.images.splice(i, 1); drawPhotos(); } }, icon("x")) : null)),
      ...Array.from({ length: busy }, () => h("div", { class:"ph-i busy" }, h("span", { class:"spin" }))),
      editable ? h("label", { class:"ph-i add" }, icon("camera"), t("addPhoto"),
        h("input", { type:"file", accept:"image/*", multiple:true, "aria-label": t("addPhoto"), onchange: async e => {
          const files = [...e.target.files]; e.target.value = "";
          for (const f of files){
            busy++; drawPhotos(); updateSave();
            try { const ref = await saveImage(f); d.images.push(ref); added.push(ref); }
            catch (err) { toast(t("errPhoto", { e: err?.message || err?.code || "" }), true); }
            busy--; drawPhotos(); updateSave();
          }
        }})) : null);
    if (!editable && !d.images.length) photos.replaceChildren(h("div", { class:"empty", text: t("empty") }));
  };
  drawPhotos();

  const doneChk = checkBtn(d.done, t("markDone"), () => { d.done = !d.done; doneChk.setAttribute("aria-checked", String(d.done)); }, !editable);
  const saveBtn = h("button", { class:"btn primary", type:"button", text: t("save") });
  const updateSave = () => { saveBtn.disabled = busy > 0; saveBtn.textContent = busy ? t("photoBusy") : t("save"); };
  saveBtn.addEventListener("click", async () => {
    const tt = title.value.trim();
    if (!tt){ titleErr.textContent = t("titleReq"); title.focus(); return; }
    const id = isNew ? rid() : tk.id;
    const wasDone = !isNew && tk.done;
    const doc = {
      title: tt, note: note.value.trim(), owner: owner.value, due: d.due || null,
      done: !!d.done, doneAt: d.done ? (wasDone ? tk.doneAt : today()) : null, doneTs: d.done ? (wasDone ? tk.doneTs : Date.now()) : null,
      images: d.images, createdAt: isNew ? Date.now() : (tk.createdAt || Date.now()), createdBy: isNew ? S.me : (tk.createdBy || S.me),
      updatedAt: Date.now(), updatedBy: S.me,
      // the owner has seen it if they saved it themselves; a new owner gets the NEW mark again
      seenAt: owner.value === S.me ? (tk?.seenAt || Date.now()) : (!isNew && tk.owner === owner.value ? (tk.seenAt || null) : null),
    };
    saved = true;
    S.tasks.set(id, { ...doc, id });
    closeSheet();
    try {
      await write("tasks/" + id, doc);
      toast(t("saved"));
      const keep = new Set(doc.images.map(refKey));
      origImages.filter(r => !keep.has(refKey(r))).forEach(dropImage);
    } catch {}
  });
  updateSave();

  const body = [
    !editable ? h("div", { class:"banner" }, icon("shield"), h("span", { text: S.readonly ? t("readonly") : t("noPerm") })) : null,
    h("div", { class:"field" }, h("label", { for:"tk-title", text: t("title") }), title, titleErr),
    h("div", { class:"field" }, h("label", { for:"tk-owner", text: t("owner") }), owner),
    h("div", { class:"field" }, h("span", { class:"lbl", text: t("due") }), qwrap),
    h("div", { class:"field" }, h("label", { for:"tk-note", text: t("note") }), note),
    h("div", { class:"field" }, h("span", { class:"lbl", text: t("photos") }), photos),
    h("div", { class:"switch-row" }, doneChk, h("span", { text: t("markDone") })),
    !isNew ? h("div", { class:"small-meta" }, t("createdBy", { n: mName(tk.createdBy) }), tk.updatedAt ? " · " + t("updated", { t: fmtTime(tk.updatedAt) }) + (tk.updatedBy ? ` (${mName(tk.updatedBy)})` : "") : "") : null,
  ];
  const footer = editable ? [
    !isNew ? confirmBtn(t("del"), t("confirmDel"), async () => {
      saved = true; S.tasks.delete(tk.id); closeSheet();
      try { await remove("tasks/" + tk.id); toast(t("deleted")); (tk.images || []).forEach(dropImage); } catch {}
    }) : null,
    h("span", { class:"grow" }),
    h("button", { class:"btn ghost", type:"button", onclick: closeSheet, text: t("cancel") }),
    saveBtn,
  ] : [h("span", { class:"grow" }), h("button", { class:"btn", type:"button", onclick: closeSheet, text: t("close") })];
  openSheet(isNew ? preset?.heading || t("newTask") : t("editTask"), body, footer, () => { if (!saved) added.forEach(dropImage); });
  if (isNew) setTimeout(() => title.focus(), 60);
}

/* ================= agenda (one member, one day) ================= */
function agenda(m, date){
  const day = getDay(date, m.id);
  const entries = sortEntries(day.entries || []);
  const editable = canEditMember(m.id);
  const isToday = date === today();
  const ag = h("div", { class:"agenda" });
  const nowS = nowHM();
  let nowPlaced = !isToday;
  const nowLine = () => h("div", { class:"nowline", "aria-label": t("now") }, h("span", { text: nowS }), h("i"), h("hr"));
  entries.forEach(en => {
    if (!nowPlaced && (en.s || "99") > nowS){ ag.append(nowLine()); nowPlaced = true; }
    ag.append(h("div", { class:"ent" + (en.done ? " done" : ""), role:"button", tabindex:"0", onclick: () => editable && openEntry(m, date, en), onkeydown: e => { if (e.key === "Enter" && editable) openEntry(m, date, en); } },
      h("div", { class:"tm" }, en.s || "—", en.e ? h("small", { text: "– " + en.e }) : null),
      h("span", { class:"pt" }),
      h("div", { class:"tx", text: en.text }),
      checkBtn(en.done, t("markDone"), e => { e.stopPropagation(); writeDay(date, m.id, { entries: (getDay(date, m.id).entries || []).map(x => x.id === en.id ? { ...x, done: !x.done } : x) }); }, !editable)));
  });
  if (!nowPlaced && entries.length) ag.append(nowLine());
  if (!entries.length) ag.append(h("div", { class:"empty", text: t("noEntries") }));
  const out = [ag];
  if (editable){
    const defS = isToday ? (() => { const d = new Date(); d.setMinutes(d.getMinutes() < 30 ? 30 : 60, 0); return `${pad(d.getHours() % 24)}:${pad(d.getMinutes())}`; })() : "08:00";
    const s = h("input", { class:"in", type:"time", step:"300", value: defS, "aria-label": t("start"), id:`ent-s-${m.id}` });
    const e = h("input", { class:"in", type:"time", step:"300", "aria-label": t("end"), id:`ent-e-${m.id}` });
    const txt = h("input", { class:"in txt", type:"text", placeholder: t("entryPh"), maxlength:"200", "aria-label": t("entryPh"), id:`ent-t-${m.id}` });
    const add = () => {
      const v = txt.value.trim(); if (!v){ txt.focus(); return; }
      txt.value = "";
      writeDay(date, m.id, { entries: [...(getDay(date, m.id).entries || []), { id: rid(), s: s.value || "", e: e.value || "", text: v, done:false }] });
    };
    txt.addEventListener("keydown", ev => { if (ev.key === "Enter" && !ev.isComposing){ ev.preventDefault(); add(); } });
    out.push(h("div", { class:"add-ent" }, s, e, txt, h("button", { class:"btn primary", type:"button", "aria-label": t("addEntry"), onclick: add }, icon("plus"))));
  }
  return out;
}
function openEntry(m, date, en){
  const s = h("input", { class:"in", type:"time", step:"300", id:"ee-s", value: en.s || "" });
  const e = h("input", { class:"in", type:"time", step:"300", id:"ee-e", value: en.e || "" });
  const txt = h("textarea", { class:"in", id:"ee-t", rows:"3", maxlength:"200", value: en.text });
  const err = h("div", { class:"err", role:"alert" });
  let done = !!en.done;
  const chk = checkBtn(done, t("markDone"), () => { done = !done; chk.setAttribute("aria-checked", String(done)); });
  const entries = () => getDay(date, m.id).entries || [];
  openSheet(t("editEntry") + " · " + m.name, [
    h("div", { style:"display:grid;grid-template-columns:1fr 1fr;gap:12px" },
      h("div", { class:"field" }, h("label", { for:"ee-s", text: t("start") }), s),
      h("div", { class:"field" }, h("label", { for:"ee-e", text: t("end") }), e)),
    h("div", { class:"field" }, h("label", { for:"ee-t", text: t("entryPh") }), txt, err),
    h("div", { class:"switch-row" }, chk, h("span", { text: t("markDone") })),
  ], [
    confirmBtn(t("del"), t("confirmDel"), () => { closeSheet(); writeDay(date, m.id, { entries: entries().filter(x => x.id !== en.id) }); }),
    h("span", { class:"grow" }),
    h("button", { class:"btn ghost", type:"button", onclick: closeSheet, text: t("cancel") }),
    h("button", { class:"btn primary", type:"button", text: t("save"), onclick: () => {
      const v = txt.value.trim(); if (!v){ err.textContent = t("entryReq"); return; }
      closeSheet();
      writeDay(date, m.id, { entries: entries().map(x => x.id === en.id ? { ...x, s: s.value, e: e.value, text: v, done } : x) });
    }}),
  ]);
}
const noteTimers = new Map();
function noteBox(m, date, rows){
  const day = getDay(date, m.id);
  if (!canEditMember(m.id)) return h("div", { class:"note-ro", text: day.note || t("none") });
  const ta = h("textarea", { class:"in", id:`note-${m.id}-${date}`, rows: rows || "4", placeholder: t("reportPh"), maxlength:"4000", value: day.note || "" });
  const key = dayKey(date, m.id);
  const flush = () => { clearTimeout(noteTimers.get(key)); noteTimers.delete(key); if ((getDay(date, m.id).note || "") !== ta.value) writeDay(date, m.id, { note: ta.value }); };
  ta.addEventListener("input", () => { clearTimeout(noteTimers.get(key)); noteTimers.set(key, setTimeout(flush, 900)); });
  ta.addEventListener("blur", flush);
  return ta;
}
function reportData(m, date){
  const day = getDay(date, m.id);
  const entries = sortEntries(day.entries || []);
  const done = tasksOf(m.id).filter(x => x.done && x.doneAt === date);
  const open = tasksOf(m.id).filter(x => !x.done && x.due && x.due <= date).sort(taskSort);
  return { day, entries, done, open };
}
function reportText(ms, date){
  const lines = [`【${t("reportTitle")}】${fmtLong(date)}`];
  ms.forEach(m => {
    const r = reportData(m, date);
    lines.push("", `■ ${m.name}`);
    if (dayOn()){ lines.push(`${t("plans")}:`); if (r.entries.length) r.entries.forEach(en => lines.push(`  ${en.done ? "✓" : "・"} ${en.s || ""}${en.e ? "–" + en.e : ""} ${en.text}`)); else lines.push("  " + t("none")); }
    lines.push(`${t("doneTasks")}:`); if (r.done.length) r.done.forEach(x => lines.push(`  ✓ ${x.title}`)); else lines.push("  " + t("none"));
    if (r.open.length){ lines.push(`${t("openTasks")}:`); r.open.forEach(x => lines.push(`  ・${x.title}（${fmtShort(x.due)}）`)); }
    if (r.day.note){ lines.push(`${t("reportNote")}:`); r.day.note.split("\n").forEach(l => lines.push("  " + l)); }
  });
  return lines.join("\n");
}
async function copyText(txt){
  try { await navigator.clipboard.writeText(txt); toast(t("copied")); }
  catch {
    const ta = h("textarea", { class:"in", rows:"10", readonly:true, value: txt });
    openSheet(t("copyReport"), [h("p", { class:"hint" }, icon("info"), t("copyFail")), ta], [h("span", { class:"grow" }), h("button", { class:"btn", onclick: closeSheet, text: t("close") })]);
    setTimeout(() => { ta.focus(); ta.select(); }, 80);
  }
}

/* ================= HOME (my own day) ================= */
function homePage(){
  const me = meM(); const d = S.homeDate; const isT = d === today();
  const hr = new Date().getHours();
  const greet = hr < 11 ? t("greet_m") : hr < 18 ? t("greet_d") : t("greet_e");
  const mine = tasksOf(me.id);
  const open = mine.filter(x => !x.done);
  const dueNow = open.filter(x => x.due && x.due <= d).sort(taskSort);
  const overN = open.filter(x => x.due && x.due < today()).length;
  const dueOn = open.filter(x => x.due === d).length;
  const doneOn = mine.filter(x => x.done && x.doneAt === d).sort((a, b) => (b.doneTs||0) - (a.doneTs||0));
  const next3 = mine.filter(x => x.due && x.due > d && diffDays(x.due, d) <= 3).sort((a, b) => (a.done - b.done) || taskSort(a, b));
  const doneOnList = doneOn.filter(x => !next3.includes(x));
  const entries = getDay(d, me.id).entries || [];
  const na = newAssigned();
  const setD = v => { S.homeDate = v; render(true); };

  const hero = h("div", { class:"hero" },
    avatar(me, "lg"),
    h("div", { class:"hi" }, h("small", { text: `${greet}` }), h("b", { text: t("greetName", { n: me.name }) })),
    h("div", { class:"dstep" },
      h("button", { "aria-label":"‹", onclick: () => setD(addDays(d, -1)) }, icon("left")),
      h("div", { class:"d" }, isT ? h("small", { text: t("todayBtn") }) : h("small", { text: " " }), fmtLong(d)),
      h("button", { "aria-label":"›", onclick: () => setD(addDays(d, 1)) }, icon("right")),
      !isT ? h("button", { "aria-label": t("todayBtn"), title: t("todayBtn"), onclick: () => setD(today()) }, icon("home")) : null));

  const kpis = h("div", { class:"kpis", style: dayOn() ? null : "grid-template-columns:repeat(3,minmax(0,1fr))" },
    dayOn() ? h("div", { class:"kpi" }, h("b", { text: `${entries.filter(x => x.done).length}/${entries.length}` }), h("small", { text: t("kpi_plans") })) : null,
    h("div", { class:"kpi" + (dueOn ? " new" : "") }, h("b", { text: String(dueOn) }), h("small", { text: t("kpi_due") })),
    h("div", { class:"kpi" + (overN ? " over" : "") }, h("b", { text: String(overN) }), h("small", { text: t("kpi_over") })),
    h("div", { class:"kpi ok" }, h("b", { text: String(doneOn.length) }), h("small", { text: t("kpi_done") })));

  const newCard = na.length ? card(t("newForMe"), "bell", [h("button", { class:"btn sm", onclick: markSeen, text: t("seen") })],
    h("div", { class:"card-b" }, h("div", { class:"tlist" }, na.sort(taskSort).map(x => taskCard(x, { ref:d }))))) : null;

  const dayCard = !dayOn() ? null : card(isT ? t("myDay") : t("myDayOn", { d: fmtShort(d) }), "clock", [h("span", { class:"cnt", text: `${entries.filter(x => x.done).length}/${entries.length}` })],
    h("div", { class:"card-b" }, agenda(me, d)));

  const taskCardEl = card(isT ? t("myTasks") : t("myTasksOn", { d: fmtShort(d) }), "list",
    [!S.readonly ? h("button", { class:"btn sm", onclick: () => openTask(null, { owner: me.id, due: d }) }, icon("plus"), t("addTask")) : null],
    h("div", { class:"card-b" },
      dueNow.length ? h("div", { class:"tlist" }, dueNow.map(x => taskCard(x, { ref:d }))) : h("div", { class:"empty", text: t("allClear") }),
      doneOnList.length ? h("div", {}, h("div", { class:"bucket-h", "data-b":"done" }, h("i"), t("doneThatDay"), h("span", { class:"num faint", text: String(doneOnList.length) })), h("div", { class:"tlist" }, doneOnList.map(x => taskCard(x, { ref:d, note:false })))) : null,
      next3.length ? h("div", {}, h("div", { class:"bucket-h", "data-b":"3d" }, h("i"), t("upcoming"), h("span", { class:"num faint", text: String(next3.filter(x => !x.done).length) })), h("div", { class:"tlist" }, next3.map(x => taskCard(x, { ref:d, note:false })))) : null,
      h("div", {}, h("button", { class:"linkbtn", onclick: () => go("plan/tasks") }, t("seeAll"), icon("arrow")))));

  const repCard = card(isT ? t("myReport") : t("myReportOn", { d: fmtShort(d) }), "file",
    [h("button", { class:"btn sm", onclick: () => copyText(reportText([me], d)) }, icon("copy"), t("copyMine"))],
    h("div", { class:"card-b" }, noteBox(me, d, "5")));

  return h("div", {},
    hero, kpis,
    h("div", { class:"home-grid" },
      dayOn() ? h("div", { class:"home-col" }, newCard, dayCard) : h("div", { class:"home-col" }, newCard, taskCardEl),
      dayOn() ? h("div", { class:"home-col" }, taskCardEl, repCard) : h("div", { class:"home-col" }, repCard)));
}

/* ================= CALENDAR (tasks and day plans on a month grid) ================= */
// Nothing is copied: the calendar reads the same tasks and day records, so it is always in step.
const calMonthOf = d => d.slice(0, 7);
const addMonths = (ym, n) => { const [y, m] = ym.split("-").map(Number); const d = new Date(y, m - 1 + n, 1); return `${d.getFullYear()}-${pad(d.getMonth()+1)}`; };
// Whose items are shown: myself only until I tick others. Kept per signed-in member on this device.
function calMids(){
  if (S.calFor !== S.me){
    let saved = null; try { saved = JSON.parse(ls.get("gy-cal-" + S.me, "null")); } catch {}
    S.calSet = new Set(Array.isArray(saved) ? saved : [S.me]); S.calFor = S.me;
  }
  return members().filter(m => S.calSet.has(m.id)).sort((a, b) => (b.id === S.me) - (a.id === S.me));
}
function setCalMids(ids){ S.calSet = new Set(ids); ls.set("gy-cal-" + S.me, JSON.stringify([...ids])); render(true); }
function calItems(ms){
  const byDay = new Map();
  const add = (date, it) => { if (!byDay.has(date)) byDay.set(date, []); byDay.get(date).push(it); };
  ms.forEach(m => tasksOf(m.id).forEach(x => {
    const date = x.due || (x.done ? x.doneAt : null);
    if (date) add(date, { kind:"task", m, task:x, text:x.title, done:x.done });
  }));
  if (dayOn()){
    const ids = new Map(ms.map(m => [m.id, m]));
    S.days.forEach(day => { const m = ids.get(day.member); if (m) (day.entries || []).forEach(en => add(day.date, { kind:"plan", m, entry:en, text:en.text, done:en.done })); });
  }
  const rank = it => (it.done ? 2 : 0) + (it.kind === "plan" ? 1 : 0);
  byDay.forEach(list => list.sort((a, b) => rank(a) - rank(b) || (a.kind === "plan" && b.kind === "plan" ? ((a.entry.s || "99") < (b.entry.s || "99") ? -1 : 1) : 0)));
  return byDay;
}
// New instruction from the calendar: for the one other person I am looking at, otherwise for myself.
function addInstruction(date){
  const others = calMids().filter(m => m.id !== S.me);
  openTask(null, { owner: others.length === 1 && calMids().length === 1 ? others[0].id : S.me, due: date, heading: t("newOrder") });
}
function calendarPage(){
  const ms = calMids();
  const sel = S.calDate || (S.calDate = today());
  const ym = calMonthOf(sel);
  const byDay = calItems(ms);
  const go2 = d => { S.calDate = d; render(true); };
  const goMonth = n => { const next = addMonths(ym, n); go2(next === calMonthOf(today()) ? today() : next + "-01"); };
  const first = ym + "-01";
  const start = addDays(first, -((parseD(first).getDay() + 6) % 7));
  const last = addDays(addMonths(ym, 1) + "-01", -1);
  const weeks = Math.ceil((diffDays(last, start) + 1) / 7);
  const wd = I18N[S.lang].weekday;
  const cls = d => { const n = parseD(d).getDay(); return n === 6 ? " sat" : n === 0 ? " sun" : ""; };

  const people = h("div", { class:"cal-people", role:"group", "aria-label": t("calWho") },
    members().slice().sort((a, b) => (b.id === S.me) - (a.id === S.me)).map(m => h("label", { class:"cal-person" + (S.calSet.has(m.id) ? " on" : "") },
      h("input", { type:"checkbox", checked: S.calSet.has(m.id) || null, onchange: e => { const s = new Set(S.calSet); e.target.checked ? s.add(m.id) : s.delete(m.id); setCalMids([...s]); } }),
      avatar(m, "sm"), h("span", { text: m.name + (m.id === S.me ? ` (${t("you")})` : "") }))),
    members().length > 1 ? h("button", { class:"linkbtn", onclick: () => setCalMids(ms.length === members().length ? [S.me] : members().map(m => m.id)), text: ms.length === members().length ? t("calOnlyMe") : t("calAll") }) : null);

  const nav = h("div", { class:"datebar" },
    h("button", { class:"iconbtn", "aria-label": t("calPrev"), onclick: () => goMonth(-1) }, icon("left")),
    h("span", { class:"cur", text: fmtDate(first, { year:"numeric", month:"long" }) }),
    h("button", { class:"iconbtn", "aria-label": t("calNext"), onclick: () => goMonth(1) }, icon("right")),
    sel !== today() ? h("button", { class:"btn sm", onclick: () => go2(today()), text: t("todayBtn") }) : null);

  const grid = h("div", { class:"cal-grid" },
    [1,2,3,4,5,6,0].map(n => h("div", { class:"cal-wd" + (n === 6 ? " sat" : n === 0 ? " sun" : ""), text: wd[n] })),
    Array.from({ length: weeks * 7 }, (_, i) => {
      const d = addDays(start, i), list = byDay.get(d) || [];
      return h("button", { type:"button", class:"cal-day" + cls(d) + (calMonthOf(d) !== ym ? " out" : "") + (d === today() ? " is-today" : ""), "data-d": d, "aria-pressed": String(d === sel), "aria-label": `${fmtLong(d)} ${t("calCount", { n: list.length })}`, onclick: () => go2(d) },
        h("b", { text: String(parseD(d).getDate()) }),
        h("span", { class:"cal-chips" }, list.slice(0, 3).map(it => h("span", { class:"cal-chip" + (it.done ? " done" : "") + (it.kind === "task" && !it.done && d < today() ? " over" : "") + (it.kind === "plan" ? " plan" : ""), style:`--c:${it.m.color}`, text: (it.kind === "plan" && it.entry.s ? it.entry.s + " " : "") + it.text })),
          list.length > 3 ? h("span", { class:"cal-more", text:"+" + (list.length - 3) }) : null),
        h("span", { class:"cal-dots" }, list.slice(0, 4).map(it => h("i", { class: it.done ? "done" : "", style:`background:${it.m.color}` }))));
    }));

  const list = byDay.get(sel) || [];
  const groups = ms.map(m => {
    const tasks = list.filter(x => x.m.id === m.id && x.kind === "task").map(x => x.task);
    const plans = list.filter(x => x.m.id === m.id && x.kind === "plan").map(x => x.entry);
    if (!tasks.length && !plans.length) return null;
    return h("div", { class:"cal-group" },
      h("div", { class:"mini-h" }, avatar(m, "sm"), m.name),
      plans.length ? h("ul", { class:"cal-plans" }, sortEntries(plans).map(en => h("li", { class: en.done ? "ok" : "" }, h("span", { class:"num", text: (en.s || "—") + (en.e ? "–" + en.e : "") }), h("span", { text: en.text })))) : null,
      tasks.length ? h("div", { class:"tlist" }, tasks.map(x => taskCard(x, { ref: today() }))) : null);
  }).filter(Boolean);
  const side = card(fmtLong(sel), "calendar",
    [!S.readonly ? h("button", { class:"btn sm primary", onclick: () => addInstruction(sel) }, icon("plus"), t("addOrder")) : null],
    h("div", { class:"card-b" }, !ms.length ? h("div", { class:"empty", text: t("pickOne") }) : groups.length ? groups : h("div", { class:"empty", text: t("calNone") })), "cal-side");

  const undated = ms.flatMap(m => tasksOf(m.id).filter(x => !x.done && !x.due)).sort(taskSort);
  return h("div", {},
    pageHead(t("grp_plan"), t("nav_calendar")),
    people,
    h("div", { class:"cal-layout" },
      h("div", { class:"cal-main" }, nav, grid),
      side,
      undated.length ? card(t("calNoDue"), "list", [h("span", { class:"cnt", text: String(undated.length) })], h("div", { class:"card-b" }, h("div", { class:"tlist" }, undated.map(x => taskCard(x, { owner: ms.length > 1 })))), "cal-undated") : null));
}

/* ================= what's new (shown once per device after an update) ================= */
const NEWS = "3.2.0";
let newsShown = false;
function openNews(){
  newsShown = true;
  const items = [["calendar","news1"],["users","news2"],["plus","news3"]];
  openSheet(t("newsTitle"), [
    h("ul", { class:"news" }, items.map(([ic, k]) => h("li", {}, icon(ic), h("div", {}, h("b", { text: t(k + "t") }), h("span", { text: t(k) }))))),
  ], [
    h("span", { class:"grow" }),
    h("button", { class:"btn ghost", type:"button", onclick: closeSheet, text: t("close") }),
    h("button", { class:"btn primary", type:"button", text: t("newsOpen"), onclick: () => { closeSheet(); go("calendar"); } }),
  ], () => ls.set("gy-news", NEWS));
}
function maybeNews(){
  if (newsShown || sheetEl || ls.get("gy-news","") === NEWS) return;
  newsShown = true; setTimeout(() => { if (!sheetEl && meM()) openNews(); else newsShown = false; }, 500);
}

/* ================= PLANNING ================= */
function planPage(sub){
  const subs = dayOn() ? ["tasks","day","report"] : ["tasks","report"];
  let acts = null;
  if (sub === "tasks" && !S.readonly) acts = h("button", { class:"btn primary", onclick: () => openTask(null, { owner: isWide() ? S.me : S.focus, due: today() }) }, icon("plus"), t("addTask"));
  if (sub === "report") acts = h("button", { class:"btn", onclick: () => copyText(reportText(members(), S.date)) }, icon("copy"), t("copyReport"));
  return h("div", {},
    pageHead(t("nav_plan"), t("plan_" + sub), acts),
    h("div", { class:"subnav" }, h("div", { class:"seg full" }, subs.map(s => h("button", { "aria-current": s === sub ? "page" : null, onclick: () => go("plan/" + s), text: t("plan_" + s) })))),
    sub === "day" ? dayView() : sub === "report" ? reportView() : tasksView());
}
function memberChips(){
  return h("div", { class:"chips", role:"group" }, members().map(m => h("button", { class:"chip", type:"button", "aria-pressed": String(S.focus === m.id), onclick: () => { S.focus = m.id; render(true); } }, avatar(m, "sm"), m.name)));
}
const shownMembers = () => isWide() ? members() : [mById(S.focus) || meM()];
const dueForBucket = b => b === "today" || b === "overdue" ? today() : b === "3d" ? addDays(today(), 3) : b === "1w" ? addDays(today(), 7) : null;
function tasksView(){
  const ms = shownMembers();
  const all = ms.map(m => tasksOf(m.id));
  const open = all.map(list => list.filter(x => !x.done).sort(taskSort));
  const inPlace = all.map(list => list.filter(x => doneBucket(x)));
  const done = all.map(list => list.filter(x => x.done && !doneBucket(x) && x.doneAt && diffDays(today(), x.doneAt) <= 14).sort((a,b) => (b.doneTs||0) - (a.doneTs||0)));
  const inB = (i, b) => [...open[i].filter(x => bucketOf(x) === b), ...inPlace[i].filter(x => doneBucket(x) === b).sort((a, c) => (a.doneTs||0) - (c.doneTs||0))];
  const anyOverdue = open.some(l => l.some(x => bucketOf(x) === "overdue"));
  const buckets = BUCKETS.filter(b => b !== "overdue" || anyOverdue);
  const canAddFor = () => canAssign();
  const wrap = h("div");
  if (isWide()){
    const vertical = S.lang !== "en";
    const mx = h("div", { class:"matrix", style:`grid-template-columns:${vertical ? "50px" : "96px"} repeat(${ms.length}, minmax(0,1fr))` });
    mx.append(h("div", { class:"mx-corner" }));
    ms.forEach((m, i) => mx.append(h("div", { class:"mx-head" + (m.id === S.me ? " me" : "") }, avatar(m, "sm"), h("span", { text: m.name }), isPriv(m) ? h("span", { class:"badge mgr", title: roleText(m) }, icon("shield"), isSys(m) ? "SYS" : "Lv" + lvlOf(m)) : null, h("span", { class:"cnt", text: String(open[i].length) }))));
    [...buckets, "done"].forEach(b => {
      const label = t("b_" + b);
      mx.append(h("div", { class:"rail-l", "data-b": b }, h("span", { class: vertical ? "vt" : "", text: label })));
      ms.forEach((m, i) => {
        const cell = h("div", { class:"cell" + (m.id === S.me ? " me" : "") });
        if (b === "done"){
          if (!done[i].length) cell.append(h("div", { class:"empty", text: t("empty") }));
          else if (!S.showDone) cell.append(h("button", { class:"linkbtn", onclick: () => { S.showDone = true; render(true); }, text: t("showDone", { n: done[i].length }) }));
          else done[i].forEach(x => cell.append(taskCard(x, { note:false })));
        } else {
          inB(i, b).forEach(x => cell.append(taskCard(x, { note:false })));
          if (b !== "overdue" && canAddFor(m.id)) cell.append(h("button", { class:"add-inline", "aria-label": `${t("addTask")} (${m.name} / ${label})`, onclick: () => openTask(null, { owner: m.id, due: dueForBucket(b) }) }, icon("plus"), t("addTask")));
        }
        mx.append(cell);
      });
    });
    wrap.append(mx);
    if (S.showDone && done.some(l => l.length)) wrap.append(h("div", { style:"margin-top:8px" }, h("button", { class:"linkbtn", onclick: () => { S.showDone = false; render(true); }, text: t("hideDone") })));
  } else {
    wrap.append(memberChips());
    const m = ms[0];
    buckets.forEach(b => {
      const list = inB(0, b);
      if (b === "overdue" && !list.length) return;
      wrap.append(h("section", { class:"sec" },
        h("div", { class:"sec-h", "data-b": b }, t("b_" + b), h("span", { class:"cnt", text: String(list.filter(x => !x.done).length) }),
          b !== "overdue" && canAddFor(m.id) ? h("button", { class:"btn sm ghost", "aria-label": `${t("addTask")} (${t("b_" + b)})`, onclick: () => openTask(null, { owner: m.id, due: dueForBucket(b) }) }, icon("plus")) : null),
        h("div", { class:"tlist" }, list.length ? list.map(x => taskCard(x)) : h("div", { class:"empty", text: t("empty") }))));
    });
    wrap.append(h("section", { class:"sec" },
      h("div", { class:"sec-h" }, t("b_done"), h("span", { class:"cnt", text: String(done[0].length) }),
        done[0].length ? h("button", { class:"btn sm ghost", onclick: () => { S.showDone = !S.showDone; render(true); }, text: S.showDone ? t("hideDone") : t("showDone", { n: done[0].length }) }) : null),
      S.showDone ? h("div", { class:"tlist" }, done[0].map(x => taskCard(x))) : null));
  }
  return wrap;
}
function dateBar(){
  const setD = d => { S.date = d; render(true); };
  return h("div", { class:"datebar" },
    h("button", { class:"iconbtn", "aria-label":"‹", onclick: () => setD(addDays(S.date, -1)) }, icon("left")),
    h("span", { class:"cur", text: fmtLong(S.date) }),
    h("button", { class:"iconbtn", "aria-label":"›", onclick: () => setD(addDays(S.date, 1)) }, icon("right")),
    S.date !== today() ? h("button", { class:"btn sm", onclick: () => setD(today()), text: t("todayBtn") }) : null,
    h("span", { class:"spacer" }),
    h("input", { class:"in", type:"date", value: S.date, "aria-label": t("exDate"), onchange: e => e.target.value && setD(e.target.value) }));
}
function weekStrip(ms){
  const d0 = parseD(S.date); const dow = (d0.getDay() + 6) % 7; const mon = addDays(S.date, -dow);
  const wd = I18N[S.lang].weekday;
  return h("div", { class:"week" }, Array.from({ length:7 }, (_, i) => {
    const ds = addDays(mon, i); const day = parseD(ds).getDay();
    const dots = ms.filter(m => getDay(ds, m.id).entries?.length).map(m => h("i", { style:`background:${m.color}` }));
    return h("button", { class:"wd" + (day === 6 ? " sat" : day === 0 ? " sun" : "") + (ds === today() ? " is-today" : ""), "aria-pressed": String(ds === S.date), onclick: () => { S.date = ds; render(true); } },
      h("small", { text: wd[day] }), h("b", { text: String(parseD(ds).getDate()) }), h("span", { class:"dots" }, dots));
  }));
}
function dayView(){
  const ms = shownMembers();
  const wrap = h("div");
  if (!isWide()) wrap.append(memberChips());
  wrap.append(dateBar(), weekStrip(members()));
  wrap.append(h("div", { class:"cols", style:`grid-template-columns:repeat(${ms.length}, minmax(0,1fr))` }, ms.map(m => {
    const entries = getDay(S.date, m.id).entries || [];
    const dueList = tasksOf(m.id).filter(x => !x.done && x.due === S.date).sort(taskSort);
    const doneList = tasksOf(m.id).filter(x => x.done && x.doneAt === S.date);
    return h("section", { class:"card" },
      h("div", { class:"col-h" }, avatar(m), h("b", { text: m.name }), m.id === S.me ? h("span", { class:"badge", text: t("you") }) : null, h("span", { class:"cnt", text: `${entries.filter(x => x.done).length}/${entries.length}` })),
      h("div", { class:"card-b" }, agenda(m, S.date),
        dueList.length ? h("div", {}, h("div", { class:"mini-h" }, icon("clock"), t("dueThatDay")), h("div", { class:"tlist" }, dueList.map(x => taskCard(x, { ref:S.date, note:false })))) : null,
        doneList.length ? h("div", {}, h("div", { class:"mini-h" }, icon("check"), t("doneThatDay")), h("div", { class:"tlist" }, doneList.map(x => taskCard(x, { ref:S.date, note:false })))) : null));
  })));
  return wrap;
}
function reportView(){
  const wrap = h("div");
  wrap.append(dateBar());
  const ms = [...members()].sort((a, b) => (a.id === S.me ? -1 : b.id === S.me ? 1 : 0));
  wrap.append(h("div", { class:"rep-grid" }, ms.map(m => {
    const r = reportData(m, S.date);
    const overN = r.open.filter(x => x.due < today()).length;
    return h("section", { class:"card rep" },
      h("div", { class:"col-h" }, avatar(m), h("b", { text: m.name }), m.id === S.me ? h("span", { class:"badge", text: t("you") }) : null),
      h("div", { class:"card-b" },
        h("div", { class:"stat-row" },
          dayOn() ? h("div", { class:"stat" }, h("b", { text: `${r.entries.filter(x => x.done).length}/${r.entries.length}` }), h("small", { text: t("st_plans") })) : null,
          h("div", { class:"stat ok" }, h("b", { text: String(r.done.length) }), h("small", { text: t("st_done") })),
          h("div", { class:"stat" + (overN ? " over" : "") }, h("b", { text: String(r.open.length) }), h("small", { text: overN ? `${t("st_open")} · ${t("st_over")} ${overN}` : t("st_open") }))),
        !dayOn() ? null : h("div", {}, h("div", { class:"mini-h" }, icon("clock"), t("plans")),
          r.entries.length ? h("ul", {}, r.entries.map(en => h("li", { class: en.done ? "ok" : "" }, h("span", { class:"mk", text: en.done ? "✓" : "・" }), h("span", { class:"num muted", style:"font-size:12px;flex:none", text: (en.s || "") + (en.e ? "–" + en.e : "") }), h("span", { text: en.text })))) : h("div", { class:"empty", text: t("none") })),
        h("div", {}, h("div", { class:"mini-h" }, icon("check"), t("doneTasks")),
          r.done.length ? h("ul", {}, r.done.map(x => h("li", { class:"ok" }, h("span", { class:"mk", text:"✓" }), h("span", { text: x.title })))) : h("div", { class:"empty", text: t("none") })),
        r.open.length ? h("div", {}, h("div", { class:"mini-h" }, icon("list"), t("openTasks")),
          h("ul", {}, r.open.map(x => h("li", { class: x.due < today() ? "over" : "" }, h("span", { class:"mk", text:"・" }), h("span", { text: x.title }), h("span", { class:"num muted", style:"font-size:12px;margin-left:auto;flex:none", text: fmtShort(x.due) }))))) : null,
        h("div", { class:"field" }, h("span", { class:"lbl", text: t("reportNote") }), noteBox(m, S.date))));
  })));
  return wrap;
}

/* ================= EXPORT (paper-sheet layout) ================= */
const HOURS = Array.from({ length: 15 }, (_, i) => i + 6);   // 6:00 … 20:00
function sheetModel(){
  const o = S.ex, date = o.date;
  const ms = members().filter(m => o.mids.has(m.id));
  const slot = s => { if (!s) return null; const hh = parseInt(s, 10); return isNaN(hh) ? null : Math.min(20, Math.max(6, hh)); };
  const ents = ms.map(m => sortEntries(getDay(date, m.id).entries || []));
  const model = { date, ms, sections: [] };
  if (o.day && dayOn()){
    const rows = HOURS.map(hh => ({ label: `${hh}:00`, cells: ents.map(list => list.filter(en => slot(en.s) === hh).map(en => ({ time: en.s + (en.e ? "–" + en.e : ""), text: en.text, cls: en.done ? "ok" : "" }))) }));
    const untimed = ents.map(list => list.filter(en => slot(en.s) === null).map(en => ({ time:"", text: en.text, cls: en.done ? "ok" : "" })));
    if (untimed.some(l => l.length)) rows.push({ label: t("sheetNoTime"), cells: untimed });
    model.sections.push({ kind:"day", title: t("sheetDay"), head: t("sheetTime"), rows });
  }
  if (o.tasks || o.done || o.note){
    const rows = [];
    if (o.tasks){
      const noteLines = x => (x.note || "").split("\n").map(s => s.trim()).filter(Boolean).slice(0, 4);
      const item = (x, b) => ({ time:"", text: x.title + (x.due && b !== "today" && b !== "overdue" ? `（${fmtShort(x.due)}）` : "") + (b === "overdue" ? `（${fmtShort(x.due)}〆）` : ""), sub: noteLines(x), cls: b === "overdue" ? "ov" : "", mark: b === "overdue" ? t("overdueMark") : "" });
      ["today","3d","1w","later"].forEach(b => rows.push({ key:b, label: t("b_" + b), cells: ms.map(m => tasksOf(m.id).filter(x => !x.done).sort(taskSort)
        .map(x => [x, bucketOf(x, date)]).filter(([, xb]) => xb === b || (b === "today" && xb === "overdue")).sort((p, q) => (p[1] === "overdue" ? 0 : 1) - (q[1] === "overdue" ? 0 : 1))
        .map(([x, xb]) => item(x, xb))) }));
    }
    if (o.done) rows.push({ key:"done", label: t("sheetDone"), cells: ms.map(m => tasksOf(m.id).filter(x => x.done && x.doneAt === date).map(x => ({ time:"", text: "✓ " + x.title, cls:"" }))) });
    if (o.note) rows.push({ key:"note", label: t("sheetMemo"), cells: ms.map(m => { const n = (getDay(date, m.id).note || "").trim(); return n ? [{ time:"", text: n, cls:"" }] : []; }) });
    model.sections.push({ kind:"tasks", title: t("sheetTasks"), head: t("sheetDue"), rows });
  }
  return model;
}
const exFileBase = () => `${t("app")}_${S.ex.date}`;
const sheetTitleOf = model => model.sections.some(x => x.kind === "day") ? t("sheetTitle") : t("sheetTasks");
function paperEl(model){
  const now = new Date();
  const stamp = new Intl.DateTimeFormat(LOCALE[S.lang], { year:"numeric", month:"numeric", day:"numeric", hour:"2-digit", minute:"2-digit" }).format(now);
  const p = h("div", { class:"paper" },
    h("div", { class:"pp-h" },
      h("div", {}, h("h1", { text: sheetTitleOf(model) }), h("div", { class:"sub", text: `${t("app")} · ${model.ms.map(m => m.name).join("・")}` })),
      h("div", { class:"dt" }, h("b", { text: fmtFull(model.date) }), h("small", { text: t("printedAt", { t: stamp }) }))));
  model.sections.forEach(sec => {
    const n = model.ms.length;
    const labelW = sec.kind === "day" ? 64 : 84;
    const table = h("table", {},
      h("colgroup", {}, h("col", { style:`width:${labelW}px` }), model.ms.map(() => h("col", {}))),
      h("thead", {},
        h("tr", { class:"cap" }, h("th", { colspan: String(n + 1), text: "■ " + sec.title })),
        h("tr", {}, h("th", { text: sec.head }), model.ms.map(m => h("th", { text: m.name })))),
      h("tbody", {}, sec.rows.map(r => h("tr", { class: sec.kind === "day" ? "hr" : "" },
        h("th", { class: r.key === "today" ? "b-today" : "", text: r.label }),
        r.cells.map(items => h("td", {}, items.map(it => h("span", { class:"it" + (it.cls ? " " + it.cls : "") },
          it.mark ? h("span", { class:"ov", text: it.mark }) : null,
          it.time ? h("span", { class:"tm", text: it.time }) : null,
          it.text,
          it.sub?.length ? h("span", { style:"display:block;color:#555;font-size:11.5px", text: it.sub.map(s => "・" + s).join("\n") }) : null))))))));
    p.append(h("div", { class:"pp-sec" }, table));
  });
  p.append(h("div", { class:"pp-foot" }, h("span", { text: t("app") }), h("span", { text: model.date })));
  return p;
}
function fitPreview(){
  const wrap = document.querySelector(".preview-wrap"); const sc = document.querySelector(".preview-scale");
  if (!wrap || !sc) return;
  const paper = sc.firstElementChild; if (!paper) return;
  const avail = wrap.clientWidth - (isWide() ? 32 : 16);
  const k = Math.min(1, avail / 1000);
  sc.style.transform = `scale(${k})`;
  sc.style.width = "1000px";
  sc.style.height = (paper.offsetHeight * k) + "px";
}
function downloadBlob(blob, name){
  const url = URL.createObjectURL(blob);
  const a = h("a", { href:url, download:name, style:"display:none" });
  document.body.append(a); a.click();
  setTimeout(() => { a.remove(); URL.revokeObjectURL(url); }, 4000);
}
/* ---- minimal XLSX writer (stored zip, inline strings) ---- */
const CRC_T = (() => { const tb = new Uint32Array(256); for (let n = 0; n < 256; n++){ let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; tb[n] = c >>> 0; } return tb; })();
function crc32(buf){ let c = 0xFFFFFFFF; for (let i = 0; i < buf.length; i++) c = CRC_T[(c ^ buf[i]) & 0xFF] ^ (c >>> 8); return (c ^ 0xFFFFFFFF) >>> 0; }
function zipStore(files, type){
  const enc = new TextEncoder(); const parts = [], central = []; let off = 0;
  for (const f of files){
    const nm = enc.encode(f.name), data = typeof f.data === "string" ? enc.encode(f.data) : f.data;
    const crc = crc32(data), sz = data.length;
    const lh = new DataView(new ArrayBuffer(30));
    lh.setUint32(0, 0x04034b50, true); lh.setUint16(4, 20, true); lh.setUint16(6, 0x0800, true); lh.setUint16(8, 0, true);
    lh.setUint16(10, 0, true); lh.setUint16(12, 0x21, true); lh.setUint32(14, crc, true); lh.setUint32(18, sz, true); lh.setUint32(22, sz, true);
    lh.setUint16(26, nm.length, true); lh.setUint16(28, 0, true);
    parts.push(new Uint8Array(lh.buffer), nm, data);
    const ch = new DataView(new ArrayBuffer(46));
    ch.setUint32(0, 0x02014b50, true); ch.setUint16(4, 20, true); ch.setUint16(6, 20, true); ch.setUint16(8, 0x0800, true); ch.setUint16(10, 0, true);
    ch.setUint16(12, 0, true); ch.setUint16(14, 0x21, true); ch.setUint32(16, crc, true); ch.setUint32(20, sz, true); ch.setUint32(24, sz, true);
    ch.setUint16(28, nm.length, true); ch.setUint32(42, off, true);
    central.push(new Uint8Array(ch.buffer), nm);
    off += 30 + nm.length + sz;
  }
  const csz = central.reduce((s, a) => s + a.length, 0);
  const end = new DataView(new ArrayBuffer(22));
  end.setUint32(0, 0x06054b50, true); end.setUint16(8, files.length, true); end.setUint16(10, files.length, true); end.setUint32(12, csz, true); end.setUint32(16, off, true);
  return new Blob([...parts, ...central, new Uint8Array(end.buffer)], { type });
}
const xesc = s => String(s).replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, "").replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;").replace(/"/g,"&quot;");
const colL = i => { let s = ""; i++; while (i){ const m = (i - 1) % 26; s = String.fromCharCode(65 + m) + s; i = Math.floor((i - 1) / 26); } return s; };
function buildXlsx(model){
  const n = model.ms.length, last = n;                  // columns 0..n
  const memberW = Math.max(22, Math.min(40, Math.round(96 / Math.max(1, n))));
  const widths = [11, ...model.ms.map(() => memberW)];
  const rows = [];                                       // {cells:[{v,s}], ht}
  const merges = [];
  const full = (v, s, ht) => { rows.push({ cells: Array.from({ length: n + 1 }, (_, i) => ({ v: i ? "" : v, s })), ht }); merges.push(`A${rows.length}:${colL(last)}${rows.length}`); };
  const units = str => [...str].reduce((a, c) => a + (c.charCodeAt(0) > 255 ? 2 : 1), 0);
  const fitLines = (txt, w) => txt.split("\n").reduce((a, line) => a + Math.max(1, Math.ceil(units(line) / Math.max(4, w - 1))), 0);
  const stamp = new Intl.DateTimeFormat(LOCALE[S.lang], { year:"numeric", month:"numeric", day:"numeric", hour:"2-digit", minute:"2-digit" }).format(new Date());
  full(sheetTitleOf(model), 1, 28);
  full(`${fmtFull(model.date)}　　${t("app")} · ${model.ms.map(m => m.name).join("・")}　　${t("printedAt", { t: stamp })}`, 2, 18);
  model.sections.forEach(sec => {
    rows.push({ cells: [], ht: 10 });
    full("■ " + sec.title, 3, 22);
    rows.push({ cells: [{ v: sec.head, s: 4 }, ...model.ms.map(m => ({ v: m.name, s: 4 }))], ht: 20 });
    sec.rows.forEach(r => {
      const texts = r.cells.map(items => items.map(it => (it.mark || "") + (it.time ? it.time + " " : "") + it.text + (it.sub?.length ? "\n" + it.sub.map(s => "  ・" + s).join("\n") : "")).join("\n"));
      const lines = Math.max(1, ...texts.map((tx, i) => tx ? fitLines(tx, widths[i + 1]) : 1));
      const minH = sec.kind === "day" ? 20 : 34;
      rows.push({ cells: [{ v: r.label, s: r.key === "today" ? 7 : 5 }, ...texts.map(tx => ({ v: tx, s: 6 }))], ht: Math.max(minH, lines * 14 + 6) });
    });
  });
  const sheetRows = rows.map((r, ri) => {
    const cells = r.cells.map((c, ci) => c.v === "" || c.v == null
      ? `<c r="${colL(ci)}${ri + 1}" s="${c.s}"/>`
      : `<c r="${colL(ci)}${ri + 1}" s="${c.s}" t="inlineStr"><is><t xml:space="preserve">${xesc(c.v)}</t></is></c>`).join("");
    return `<row r="${ri + 1}" ht="${r.ht}" customHeight="1">${cells}</row>`;
  }).join("");
  const sheet = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheetPr><pageSetUpPr fitToPage="1"/></sheetPr><dimension ref="A1:${colL(last)}${rows.length}"/><sheetViews><sheetView workbookViewId="0" showGridLines="0" zoomScale="100"/></sheetViews><sheetFormatPr defaultRowHeight="15"/><cols>${widths.map((w, i) => `<col min="${i + 1}" max="${i + 1}" width="${w}" customWidth="1"/>`).join("")}</cols><sheetData>${sheetRows}</sheetData><mergeCells count="${merges.length}">${merges.map(m => `<mergeCell ref="${m}"/>`).join("")}</mergeCells><printOptions horizontalCentered="1"/><pageMargins left="0.4" right="0.4" top="0.5" bottom="0.5" header="0.2" footer="0.2"/><pageSetup paperSize="9" orientation="portrait" fitToWidth="1" fitToHeight="0"/></worksheet>`;
  const F = (b, sz, color) => `<font>${b ? "<b/>" : ""}<sz val="${sz}"/>${color ? `<color rgb="${color}"/>` : ""}<name val="Yu Gothic"/><family val="3"/><charset val="128"/></font>`;
  const thin = c => `<left style="thin"><color rgb="${c}"/></left><right style="thin"><color rgb="${c}"/></right><top style="thin"><color rgb="${c}"/></top><bottom style="thin"><color rgb="${c}"/></bottom><diagonal/>`;
  const styles = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
<fonts count="7">${F(false,10)}${F(true,16)}${F(false,9,"FF555555")}${F(true,12)}${F(true,10,"FFFFFFFF")}${F(true,10)}${F(true,10,"FFA23C00")}</fonts>
<fills count="5"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FFF1F0EC"/><bgColor indexed="64"/></patternFill></fill><fill><patternFill patternType="solid"><fgColor rgb="FF2B2F36"/><bgColor indexed="64"/></patternFill></fill><fill><patternFill patternType="solid"><fgColor rgb="FFFDE4D3"/><bgColor indexed="64"/></patternFill></fill></fills>
<borders count="3"><border><left/><right/><top/><bottom/><diagonal/></border><border>${thin("FF777777")}</border><border><left/><right/><top/><bottom style="medium"><color rgb="FF111111"/></bottom><diagonal/></border></borders>
<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>
<cellXfs count="8">
<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>
<xf numFmtId="0" fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1" applyAlignment="1"><alignment vertical="center"/></xf>
<xf numFmtId="0" fontId="2" fillId="0" borderId="0" xfId="0" applyFont="1" applyAlignment="1"><alignment vertical="center"/></xf>
<xf numFmtId="0" fontId="3" fillId="0" borderId="2" xfId="0" applyFont="1" applyBorder="1" applyAlignment="1"><alignment vertical="bottom"/></xf>
<xf numFmtId="0" fontId="4" fillId="3" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf>
<xf numFmtId="0" fontId="5" fillId="2" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center" wrapText="1"/></xf>
<xf numFmtId="0" fontId="0" fillId="0" borderId="1" xfId="0" applyBorder="1" applyAlignment="1"><alignment vertical="top" wrapText="1"/></xf>
<xf numFmtId="0" fontId="6" fillId="4" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center" wrapText="1"/></xf>
</cellXfs>
<cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles>
</styleSheet>`;
  const sheetName = xesc(model.date);
  const files = [
    { name:"[Content_Types].xml", data:`<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/></Types>` },
    { name:"_rels/.rels", data:`<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>` },
    { name:"xl/workbook.xml", data:`<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="${sheetName}" sheetId="1" r:id="rId1"/></sheets><definedNames><definedName name="_xlnm.Print_Area" localSheetId="0">'${sheetName}'!$A$1:$${colL(last)}$${rows.length}</definedName></definedNames></workbook>` },
    { name:"xl/_rels/workbook.xml.rels", data:`<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>` },
    { name:"xl/styles.xml", data: styles },
    { name:"xl/worksheets/sheet1.xml", data: sheet },
  ];
  return zipStore(files, "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
}
/* ---- PDF: html2canvas + jsPDF (loaded only when needed), page breaks between table rows ---- */
const loadScript = src => new Promise((res, rej) => {
  const s = document.createElement("script"); s.src = src;
  const tm = setTimeout(() => rej(new Error("timeout " + src)), 20000);
  s.onload = () => { clearTimeout(tm); res(); }; s.onerror = () => { clearTimeout(tm); s.remove(); rej(new Error("load " + src)); };
  document.head.append(s);
});
async function ensurePdfLibs(){
  if (!window.html2canvas) await loadScript("https://cdn.jsdelivr.net/npm/html2canvas@1.4.1/dist/html2canvas.min.js");
  if (!window.jspdf) await loadScript("https://cdn.jsdelivr.net/npm/jspdf@2.5.1/dist/jspdf.umd.min.js");
}
async function buildPdf(model){
  await ensurePdfLibs();
  const host = h("div", { style:"position:fixed;left:-12000px;top:0;width:1000px;background:#fff" });
  const paper = paperEl(model); paper.style.boxShadow = "none"; host.append(paper); document.body.append(host);
  try {
    if (document.fonts?.ready) await document.fonts.ready;
    const canvas = await window.html2canvas(paper, { scale: 2, backgroundColor:"#ffffff", logging:false });
    const scale = canvas.width / paper.offsetWidth;
    const top0 = paper.getBoundingClientRect().top;
    const breaks = [...paper.querySelectorAll(".pp-sec, tbody tr, .pp-foot")].map(el => Math.round((el.getBoundingClientRect().top - top0) * scale));
    breaks.push(canvas.height);
    const pdf = new window.jspdf.jsPDF({ unit:"mm", format:"a4", orientation:"portrait", compress:true });
    const M = 8, cw = 210 - 2 * M, chMax = 297 - 2 * M, pxPerMm = canvas.width / cw, pageH = chMax * pxPerMm;
    const slices = []; let y = 0;
    while (y < canvas.height - 2){
      const end = y + pageH;
      if (end >= canvas.height){ slices.push([y, canvas.height]); break; }
      const cand = breaks.filter(b => b > y + 40 && b <= end);
      const cut = cand.length ? Math.max(...cand) : end;
      slices.push([y, cut]); y = cut;
    }
    slices.forEach(([a, b], i) => {
      if (i) pdf.addPage();
      const c = document.createElement("canvas"); c.width = canvas.width; c.height = b - a;
      const cx = c.getContext("2d"); cx.fillStyle = "#fff"; cx.fillRect(0, 0, c.width, c.height);
      cx.drawImage(canvas, 0, a, canvas.width, b - a, 0, 0, canvas.width, b - a);
      pdf.addImage(c.toDataURL("image/jpeg", 0.92), "JPEG", M, M, cw, (b - a) / pxPerMm);
      if (slices.length > 1){ pdf.setFontSize(8); pdf.setTextColor(120); pdf.text(`${i + 1} / ${slices.length}`, 210 - M, 297 - 4, { align:"right" }); }
    });
    return pdf.output("blob");
  } finally { host.remove(); }
}
function printSheet(model){
  let root = document.getElementById("print-root");
  if (!root){ root = h("div", { id:"print-root" }); document.body.append(root); }
  root.replaceChildren(paperEl(model));
  setTimeout(() => window.print(), 80);
}
let exBusy = "";
async function runExport(kind){
  if (!S.ex.mids.size) return toast(t("pickOne"), true);
  const model = sheetModel();
  if (kind === "print") return printSheet(model);
  exBusy = kind; render(true);
  try {
    if (kind === "xlsx"){ const name = exFileBase() + ".xlsx"; downloadBlob(buildXlsx(model), name); toast(t("made", { f: name })); }
    else {
      const name = exFileBase() + ".pdf";
      try { downloadBlob(await buildPdf(model), name); toast(t("made", { f: name })); }
      catch (e) { console.error(e); toast(t("pdfFail"), true); printSheet(model); }
    }
  } finally { exBusy = ""; render(true); }
}
function exportPage(){
  const o = S.ex;
  if (!o.mids) o.mids = new Set(members().map(m => m.id));
  [...o.mids].forEach(id => { if (!mById(id)) o.mids.delete(id); });
  const setD = d => { o.date = d; render(true); };
  const opt = (label, checked, onChange) => h("label", { class:"opt" }, h("input", { type:"checkbox", checked: checked || null, onchange: onChange }), h("span", {}, label));
  const busyIc = k => exBusy === k ? h("span", { class:"spin", style:"width:18px;height:18px" }) : null;
  const left = h("div", { style:"display:flex;flex-direction:column;gap:14px" },
    card(t("exDate"), "calendar", null, h("div", { class:"card-b" },
      h("div", { class:"datebar", style:"margin:0" },
        h("button", { class:"iconbtn", "aria-label":"‹", onclick: () => setD(addDays(o.date, -1)) }, icon("left")),
        h("span", { class:"cur", style:"flex:1", text: fmtLong(o.date) }),
        h("button", { class:"iconbtn", "aria-label":"›", onclick: () => setD(addDays(o.date, 1)) }, icon("right"))),
      h("div", { style:"display:flex;gap:6px" },
        h("input", { class:"in", type:"date", value: o.date, "aria-label": t("exDate"), onchange: e => e.target.value && setD(e.target.value) }),
        h("button", { class:"btn", onclick: () => setD(today()), text: t("todayBtn") })))),
    card(t("exMembers"), "users", null, h("div", { class:"card-b" }, h("div", { class:"opt-list" },
      members().map(m => opt(h("span", { style:"display:inline-flex;align-items:center;gap:8px" }, avatar(m, "sm"), m.name), o.mids.has(m.id), e => { e.target.checked ? o.mids.add(m.id) : o.mids.delete(m.id); render(true); }))))),
    card(t("exContents"), "list", null, h("div", { class:"card-b" }, h("div", { class:"opt-list" },
      [["day","inc_day"],["tasks","inc_tasks"],["done","inc_done"],["note","inc_note"]].filter(([k]) => k !== "day" || dayOn()).map(([k, l]) => opt(t(l), o[k], e => { o[k] = e.target.checked; render(true); }))))),
    card(t("exFormat"), "download", null, h("div", { class:"card-b ex-actions" },
      h("button", { class:"btn primary lg", disabled: !!exBusy, onclick: () => runExport("xlsx") }, busyIc("xlsx") || icon("xls"), exBusy === "xlsx" ? t("generating") : t("dlExcel"), h("small", { text:".xlsx" })),
      h("button", { class:"btn dark lg", disabled: !!exBusy, onclick: () => runExport("pdf") }, busyIc("pdf") || icon("pdf"), exBusy === "pdf" ? t("generating") : t("dlPdf"), h("small", { text:".pdf" })),
      h("button", { class:"btn lg", onclick: () => runExport("print") }, icon("printer"), t("doPrint")))));
  const model = o.mids.size ? sheetModel() : null;
  const right = card(t("preview"), "file", null,
    h("div", { class:"card-b", style:"padding:0" }, h("div", { class:"preview-wrap", style:"border:0;border-radius:0 0 8px 8px" },
      model ? h("div", { class:"preview-scale" }, paperEl(model)) : h("div", { class:"empty", text: t("pickOne") }))));
  return h("div", {},
    pageHead(t("exportEyebrow"), t("exportTitle")),
    h("p", { class:"muted", style:"margin:-8px 0 16px", text: t("exportLead") }),
    h("div", { class:"ex-grid" }, left, right));
}

/* ================= SETTINGS (own full page) ================= */
function saveTeam(fn){
  const next = { ...(S.team || {}), members: fn(members()), updatedAt: Date.now() };
  S.team = next; render(true);
  return write("config/team", next).then(() => toast(t("saved"))).catch(() => {});
}
function saveTeamField(patch){
  const next = { ...(S.team || {}), ...patch, updatedAt: Date.now() };
  S.team = next; render(true);
  return write("config/team", next).then(() => toast(t("saved"))).catch(() => {});
}
function settingsPage(sub){
  const secs = [["profile","user"],["team","users"],["display","globe"],["app","phone"]];
  if (!secs.some(s => s[0] === sub)) sub = "profile";
  const body = sub === "team" ? setTeam() : sub === "display" ? setDisplay() : sub === "app" ? setApp() : setProfile();
  return h("div", { class:"set-page" },
    h("header", { class:"set-top" }, h("div", { class:"set-top-in" },
      h("button", { class:"btn ghost", onclick: () => go(S.lastMain || "home"), "aria-label": t("backHome") }, icon("left"), h("span", { text: t("back") })),
      h("h1", { text: t("settingsTitle") }),
      h("span", { class:"spacer" }), syncEl())),
    h("div", { class:"set-body" },
      h("nav", { class:"set-nav", "aria-label": t("settingsTitle") }, secs.map(([k, ic]) => navLink("settings/" + k, { "aria-current": k === sub ? "page" : null }, icon(ic), t("set_" + k)))),
      h("section", { class:"set-sec" }, h("h2", { text: t("set_" + sub) }), h("p", { class:"lead", text: t(sub + "Lead") }), body)));
}
function setProfile(){
  const me = meM();
  const nm = h("input", { class:"in", id:"pf-name", value: me.name, maxlength:"20", disabled: S.readonly, style:"max-width:260px" });
  nm.addEventListener("change", () => { const v = nm.value.trim(); if (v && v !== me.name) saveTeam(L => L.map(x => x.id === me.id ? { ...x, name: v } : x)); else nm.value = me.name; });
  const sw = h("div", { class:"swatches", role:"group", "aria-label": t("myColor") }, COLORS.map(c => h("button", { class:"sw", type:"button", style:`background:${c}`, "aria-pressed": String(me.color === c), "aria-label": c, disabled: S.readonly, onclick: () => saveTeam(L => L.map(x => x.id === me.id ? { ...x, color: c } : x)) })));
  let pinRow = null;
  if (isPriv(me)){
    const p = h("input", { class:"in", type:"password", inputmode:"numeric", maxlength:"8", id:"pf-pin", placeholder: me.pin ? "••••" : t("pinPh"), autocomplete:"new-password", style:"max-width:140px", disabled: S.readonly });
    p.addEventListener("change", () => { const v = p.value.trim(); if (v) saveTeam(L => L.map(x => x.id === me.id ? { ...x, pin: v } : x)); });
    pinRow = h("div", { class:"set-row" }, h("div", { class:"lab" }, h("b", { text: t("pin") }), h("small", { text: t("pinSub") })),
      h("div", { class:"ctl" }, me.pin ? h("span", { class:"badge mgr" }, icon("shield"), t("pinSet")) : null, p,
        me.pin ? h("button", { class:"btn sm ghost", onclick: () => saveTeam(L => L.map(x => x.id === me.id ? { ...x, pin: null } : x)), text: t("clearPin") }) : null));
  }
  return [
    h("div", { class:"card" },
      h("div", { class:"profile-head" }, avatar(me, "xl"), h("div", {}, h("b", { text: me.name }), roleBadge(me))),
      h("div", { class:"set-row", style:"border-top:1px solid var(--line-2)" }, h("div", { class:"lab" }, h("label", { for:"pf-name" }, h("b", { text: t("myName") })), h("small", { text: t("myNameSub") })), h("div", { class:"ctl" }, nm)),
      h("div", { class:"set-row" }, h("div", { class:"lab" }, h("b", { text: t("myColor") }), h("small", { text: t("myColorSub") })), h("div", { class:"ctl" }, sw)),
      pinRow),
    h("div", { class:"card" }, h("div", { class:"set-row" }, h("div", { class:"lab" }, h("b", { text: t("logout") }), h("small", { text: t("logoutSub") })),
      h("div", { class:"ctl" }, h("button", { class:"btn", onclick: logout }, icon("logout"), t("logout"))))),
  ];
}
function setTeam(){
  const sys = amSys();
  const ms = [...members()].sort((x, y) => (isSys(y) - isSys(x)) || (rankOf(y) - rankOf(x)));
  const mgrCount = members().filter(x => x.role === "manager").length;
  const rows = ms.map(m => {
    const mine = canManage(m.id);
    const nm = h("input", { class:"in", value: m.name, maxlength:"20", disabled: !mine, "aria-label": t("name") });
    nm.addEventListener("change", () => { const v = nm.value.trim(); if (v && v !== m.name) saveTeam(L => L.map(x => x.id === m.id ? { ...x, name: v } : x)); else nm.value = m.name; });
    let roleCtl;
    if (!sys) roleCtl = h("div", { class:"role-ctl" }, roleBadge(m));
    else {
      const role = h("select", { class:"in", "aria-label": t("role") }, h("option", { value:"manager", text: t("manager") }), h("option", { value:"member", text: t("member") }));
      role.value = m.role === "manager" ? "manager" : "member";
      role.addEventListener("change", () => {
        if (role.value === "member" && m.role === "manager" && mgrCount <= 1){ role.value = "manager"; toast(t("lastMgr"), true); return; }
        saveTeam(L => L.map(x => x.id === m.id ? (role.value === "manager" ? { ...x, role:"manager", level: x.level || 1 } : { ...x, role:"member", level: null, pin: null }) : x));
      });
      const lv = lvlOf(m);
      const setLv = n => saveTeam(L => L.map(x => x.id === m.id ? { ...x, level: n } : x));
      roleCtl = h("div", { class:"role-ctl" }, isSys(m) ? sysBadge() : null, role,
        m.role === "manager" ? h("div", { class:"lvstep", role:"group", "aria-label": t("level") },
          h("button", { type:"button", "aria-label": t("lvDown"), disabled: lv <= 1, onclick: () => setLv(lv - 1) }, "−"),
          h("b", { class:"num", text: t("lv", { n: lv }) }),
          h("button", { type:"button", "aria-label": t("lvUp"), onclick: () => setLv(lv + 1) }, "+")) : null);
    }
    const del = m.id !== S.me && !isSys(m) && (sys || (mine && isMgr())) ? confirmBtn(t("remove"), t("removeQ"), () => saveTeam(L => L.filter(x => x.id !== m.id)), "btn sm danger") : h("span");
    return h("div", { class:"mrow" }, avatar(m), nm, roleCtl, del);
  });
  const add = (() => {
    const nm = h("input", { class:"in", id:"add-mn", placeholder: t("namePh"), maxlength:"20" });
    return h("form", { class:"set-row", style:"border-top:1px solid var(--line-2)", onsubmit: e => { e.preventDefault(); const v = nm.value.trim(); if (!v) return; saveTeam(L => [...L, { id:"m" + rid(), name: v, role:"member", color: COLORS[L.length % COLORS.length] }]); nm.value = ""; } },
      h("div", { style:"flex:1;min-width:180px" }, nm), h("button", { class:"btn primary", type:"submit" }, icon("plus"), t("addMember")));
  })();
  let transfer = null;
  if (sys){
    const others = members().filter(x => x.id !== S.me);
    const sel = h("select", { class:"in", style:"max-width:200px", "aria-label": t("sysTransfer") }, others.map(x => h("option", { value: x.id, text: x.name })));
    transfer = others.length ? h("div", { class:"card" }, h("div", { class:"set-row" },
      h("div", { class:"lab" }, h("b", { text: t("sysTransfer") }), h("small", { text: t("sysTransferSub") })),
      h("div", { class:"ctl" }, sel, confirmBtn(t("transfer"), t("transferQ"), () => saveTeamField({ sysAdmin: sel.value }), "btn sm")))) : null;
  }
  return [
    h("div", { class:"banner info" }, icon("shield"), h("span", { text: sys ? t("levelHintSys") : isMgr() ? t("levelHint", { n: roleText(meM()) }) : t("teamReadOnly") })),
    h("div", { class:"card" }, rows, isMgr() && !S.readonly ? add : null),
    transfer,
  ];
}
function setFeatures(){
  const can = isMgr() && !S.readonly;
  const sw = h("label", { class:"switch" + (can ? "" : " off") },
    h("input", { type:"checkbox", role:"switch", checked: dayOn() || null, disabled: !can || null, onchange: e => saveTeamField({ dayOn: e.target.checked }) }), h("i"));
  return h("div", { class:"card" }, h("div", { class:"card-h" }, icon("list"), h("h2", { text: t("features") })),
    h("div", { class:"set-row" }, h("div", { class:"lab" }, h("b", { text: t("plan_day") }), h("small", { text: t("dayFeatureSub") }), !can ? h("small", { style:"display:block", text: t("featLocked") }) : null), h("div", { class:"ctl" }, sw)));
}
function setDisplay(){
  const langs = [["ja","日本語","Japanese"],["zh","中文（简体）","Chinese"],["en","English","英語"]];
  return [
    setFeatures(),
    h("div", { class:"card" }, h("div", { class:"card-h" }, icon("globe"), h("h2", { text: t("language") })), h("div", { class:"card-b" },
      h("div", { class:"lang-cards" }, langs.map(([k, a, b]) => h("button", { class:"lang-card", "aria-pressed": String(S.lang === k), onclick: () => setLang(k) }, h("b", { text: a }), h("small", { text: b })))))),
    h("div", { class:"card" }, h("div", { class:"card-h" }, icon("phone"), h("h2", { text: t("appearance") })), h("div", { class:"card-b" },
      h("div", { class:"seg" }, [["auto","themeAuto"],["light","themeLight"],["dark","themeDark"]].map(([v, k]) => h("button", { type:"button", "aria-pressed": String(S.theme === v), onclick: () => { S.theme = v; ls.set("gy-theme", v); applyTheme(); render(true); }, text: t(k) }))))),
  ];
}
function setApp(){
  const standalone = isStandalone();
  return [
    h("div", { class:"card" }, h("div", { class:"set-row" }, h("div", { class:"lab" }, h("b", { text: t("install") }), h("small", { text: t("installSub") })),
      h("div", { class:"ctl" }, standalone ? h("span", { class:"badge", text: t("installed") })
        : installEvt ? h("button", { class:"btn primary", onclick: async () => { const e = installEvt; installEvt = null; try { await e.prompt(); } catch {} render(); } }, icon("download"), t("installBtn")) : null)),
      !standalone && !installEvt ? h("div", { class:"set-row" }, installHintEl()) : null),
    h("div", { class:"card" }, h("div", { class:"card-h" }, icon("refresh"), h("h2", { text: t("conn") })), h("div", { class:"card-b" },
      h("dl", { class:"kv" },
        h("dt", { text: t("connType") }), h("dd", { text: store.mode === "local" ? t("conn_local") : t("conn_remote") + (pagedCfg ? ` (${location.host})` : "") }),
        h("dt", { text: t("status") }), h("dd", {}, syncEl()),
        h("dt", { text: t("counts") }), h("dd", { text: t("countsVal", { a: S.tasks.size, b: S.days.size }) }),
        h("dt", { text: t("version") }), h("dd", { class:"num", text: VERSION }),
        h("dt", { text: t("developer") }), h("dd", { text: "YULUN copilot" })),
      h("div", { class:"row-btns" }, h("button", { class:"btn", onclick: openNews }, icon("bell"), t("newsTitle")), h("button", { class:"btn", onclick: async () => { try { await store.refresh?.(); toast(t("reloaded")); } catch {} } }, icon("refresh"), t("reload"))))),
    backupCard(),
    folderCard(),
  ];
}

/* ================= backup & restore ================= */
// One JSON file with every record (team, tasks, day records). Photos stay where they are stored.
function backupDocs(){
  const docs = {};
  if (S.team) docs["config/team"] = S.team;
  S.tasks.forEach((v, id) => { const d = { ...v }; delete d.id; docs["tasks/" + id] = d; });
  S.days.forEach((v, id) => { const d = { ...v }; delete d.id; docs["days/" + id] = d; });
  return docs;
}
const backupBody = () => ({ kind: "yotei-backup", v: 1, app: t("app"), version: VERSION, exportedAt: new Date().toISOString(), by: mName(S.me), docs: backupDocs() });
function downloadBackup(prefix){
  const stamp = new Date().toISOString().slice(0, 16).replace(/[-:T]/g, "");
  const body = backupBody();
  const name = `${prefix || t("app")}_backup_${stamp}.json`.replace(/\s+/g, "_");
  downloadBlob(new Blob([JSON.stringify(body, null, 1)], { type: "application/json" }), name);
  return name;
}
const canRestore = () => !S.readonly && (amSys() || (!sysAdminId() && isMgr()));
let restoreDraft = null;   // { name, data, counts }
async function pickBackup(file){
  try {
    const j = JSON.parse(await file.text());
    if (j?.kind !== "yotei-backup" || !j.docs || typeof j.docs !== "object") throw new Error("format");
    const keys = Object.keys(j.docs).filter(k => /^(config\/team|tasks\/[^/]+|days\/[^/]+)$/.test(k));
    if (!keys.length) throw new Error("empty");
    restoreDraft = { name: file.name, data: j, keys,
      tasks: keys.filter(k => k.startsWith("tasks/")).length, days: keys.filter(k => k.startsWith("days/")).length };
  } catch { restoreDraft = null; toast(t("bkBad"), true); }
  render(true);
}
async function runRestore(){
  const d = restoreDraft; if (!d) return;
  restoreDraft = null;
  downloadBackup(t("app") + "_before-restore");          // safety copy of the current state first
  const want = new Set(d.keys);
  const ops = d.keys.map(k => () => write(k, d.data.docs[k]));
  S.tasks.forEach((_, id) => { if (!want.has("tasks/" + id)) ops.push(() => remove("tasks/" + id)); });
  S.days.forEach((_, id) => { if (!want.has("days/" + id)) ops.push(() => remove("days/" + id)); });
  let done = 0, failed = 0;
  S.restoring = { done, total: ops.length }; render(true);
  for (let i = 0; i < ops.length; i += 5){
    const r = await Promise.allSettled(ops.slice(i, i + 5).map(f => f()));
    failed += r.filter(x => x.status === "rejected").length; done += r.length;
    S.restoring = { done, total: ops.length }; render();
  }
  S.restoring = null;
  await store.refresh?.().catch(() => {});
  if (FS.fromFolder){ FS.fromFolder = false; const n = await fsRestorePhotos(); if (n) toast(t("fsPhotosBack", { n })); }
  toast(failed ? t("bkPartial", { n: failed }) : t("bkDone"), !!failed);
  render(true);
}
function backupCard(){
  const file = h("input", { type:"file", accept:".json,application/json", style:"display:none", onchange: e => { const f = e.target.files?.[0]; e.target.value = ""; if (f) pickBackup(f); } });
  const d = restoreDraft;
  return h("div", { class:"card" }, h("div", { class:"card-h" }, icon("download"), h("h2", { text: t("bkTitle") })), h("div", { class:"card-b" },
    h("p", { class:"muted", style:"margin:0", text: t("bkLead") }),
    h("div", { class:"row-btns" },
      h("button", { class:"btn primary", onclick: () => { const n = downloadBackup(); toast(t("made", { f: n })); } }, icon("download"), t("bkSave")),
      canRestore() ? h("button", { class:"btn", disabled: S.restoring ? true : null, onclick: () => file.click() }, icon("refresh"), t("bkPick")) : null, file),
    !canRestore() ? h("p", { class:"hint", text: t("bkOnlySys") }) : null,
    S.restoring ? h("div", { class:"banner" }, h("span", { class:"spin" }), h("span", { text: t("bkRunning", { a: S.restoring.done, b: S.restoring.total }) })) : null,
    d ? h("div", { class:"banner warn bk-confirm" },
      h("div", {},
        h("b", { text: t("bkConfirmQ") }),
        h("div", { text: t("bkFileInfo", { f: d.name, at: d.data.exportedAt ? new Date(d.data.exportedAt).toLocaleString(LOCALE[S.lang]) : "—", by: d.data.by || "—", a: d.tasks, b: d.days }) }),
        h("small", { text: t("bkWarn") })),
      h("div", { class:"row-btns" },
        confirmBtn(t("bkRestore"), t("bkRestoreQ"), runRestore),
        h("button", { class:"btn", onclick: () => { restoreDraft = null; FS.fromFolder = false; render(true); }, text: t("cancel") }))) : null));
}

/* ================= local folder sync (Chrome / Edge on a PC) =================
   The chosen folder always holds a full copy:  yotei-latest.json, history/yotei-<date>.json (60 days)
   and photos/<id>.json. It is written a few seconds after every change and can be restored from. */
const FS = { ok: typeof window.showDirectoryPicker === "function", dir: null, perm: "none", last: +ls.get("gy-fs-last", "0") || 0, busy: false, err: "", files: null, fromFolder: false };
const idb = (() => {
  let p = null;
  const open = () => p || (p = new Promise((res, rej) => { const r = indexedDB.open("yotei-fs", 1); r.onupgradeneeded = () => r.result.createObjectStore("kv"); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); }));
  const tx = (mode, fn) => open().then(db => new Promise((res, rej) => { const t = db.transaction("kv", mode); const q = fn(t.objectStore("kv")); t.oncomplete = () => res(q?.result); t.onerror = () => rej(t.error); }));
  return { get: k => tx("readonly", s => s.get(k)), set: (k, v) => tx("readwrite", s => s.put(v, k)), del: k => tx("readwrite", s => s.delete(k)) };
})();
async function fsInit(){
  if (!FS.ok) return;
  try {
    const d = await idb.get("dir");
    if (!d) return;
    FS.dir = d; FS.perm = await d.queryPermission({ mode:"readwrite" });
    render();
    if (FS.perm === "granted") fsSchedule(1000);
  } catch {}
}
async function fsPick(){
  try {
    const d = await window.showDirectoryPicker({ id:"yotei-list", mode:"readwrite" });
    await idb.set("dir", d);
    FS.dir = d; FS.perm = "granted"; FS.files = null; FS.err = "";
    render(true); await fsSyncNow(); toast(t("fsDone"));
  } catch (e){ if (e?.name !== "AbortError"){ FS.err = e?.message || String(e); render(true); } }
}
async function fsReconnect(){
  try { FS.perm = await FS.dir.requestPermission({ mode:"readwrite" }); } catch {}
  render(true);
  if (FS.perm === "granted") fsSyncNow();
}
async function fsStop(){ await idb.del("dir").catch(() => {}); FS.dir = null; FS.perm = "none"; FS.files = null; render(true); }
let fsTimer = 0;
function fsSchedule(ms){ if (!FS.dir || FS.perm !== "granted") return; clearTimeout(fsTimer); fsTimer = setTimeout(fsSyncNow, ms ?? 6000); }
async function fsWrite(dir, name, text){ const fh = await dir.getFileHandle(name, { create:true }); const w = await fh.createWritable(); await w.write(text); await w.close(); }
const allPhotoRefs = () => [...S.tasks.values()].flatMap(x => Array.isArray(x.images) ? x.images : []).filter(r => r && (r.g || r.d));
async function fsSyncNow(){
  if (FS.busy || !FS.dir || FS.perm !== "granted" || !S.got.tasks || !S.got.team) return;
  FS.busy = true; renderFs();
  try {
    const txt = JSON.stringify(backupBody(), null, 1);
    await fsWrite(FS.dir, "yotei-latest.json", txt);
    const hist = await FS.dir.getDirectoryHandle("history", { create:true });
    await fsWrite(hist, `yotei-${today()}.json`, txt);
    const names = [];
    for await (const [n, hd] of hist.entries()) if (hd.kind === "file" && /^yotei-\d{4}-\d{2}-\d{2}\.json$/.test(n)) names.push(n);
    names.sort();
    for (const n of names.slice(0, Math.max(0, names.length - 60))) await hist.removeEntry(n).catch(() => {});
    const ph = await FS.dir.getDirectoryHandle("photos", { create:true });
    const have = new Set(); for await (const [n] of ph.entries()) have.add(n);
    for (const ref of allPhotoRefs()){
      const name = refKey(ref) + ".json";
      if (have.has(name)) continue;
      const src = await imgSrc(ref);
      if (typeof src === "string" && src.startsWith("data:image/")){ await fsWrite(ph, name, JSON.stringify({ data: src })); have.add(name); }
    }
    FS.last = Date.now(); ls.set("gy-fs-last", String(FS.last)); FS.err = "";
  } catch (e){
    FS.err = e?.message || String(e);
    if (e?.name === "NotAllowedError" || e?.name === "SecurityError") FS.perm = "prompt";
  } finally { FS.busy = false; renderFs(); }
}
function renderFs(){ const el = document.getElementById("fs-status"); if (el) el.replaceWith(fsStatusEl()); }
function fsStatusEl(){
  const txt = !FS.dir ? "" : FS.perm !== "granted" ? t("fsNeedPerm") : FS.busy ? t("fsSyncing")
    : FS.err ? t("fsErr", { e: FS.err }) : FS.last ? t("fsLast", { t: new Date(FS.last).toLocaleString(LOCALE[S.lang]) }) : t("fsNever");
  return h("div", { id:"fs-status", class:"fs-status" + (FS.err || FS.perm !== "granted" ? " bad" : ""), role:"status" }, FS.busy ? h("span", { class:"spin" }) : icon(FS.err || FS.perm !== "granted" ? "info" : "check"), h("span", { text: txt }));
}
async function fsListBackups(){
  const out = [];
  try { const fh = await FS.dir.getFileHandle("yotei-latest.json"); out.push({ label: t("fsLatest"), fh }); } catch {}
  try {
    const hist = await FS.dir.getDirectoryHandle("history");
    const names = []; for await (const [n, hd] of hist.entries()) if (hd.kind === "file" && n.endsWith(".json")) names.push([n, hd]);
    names.sort((a, b) => a[0] < b[0] ? 1 : -1).forEach(([n, hd]) => out.push({ label: n.replace(/^yotei-|\.json$/g, ""), fh: hd }));
  } catch {}
  FS.files = out; render(true);
}
async function fsChoose(item){
  const f = await item.fh.getFile();
  FS.fromFolder = true;
  await pickBackup(f);
  FS.files = null; render(true);
}
// after a restore from the folder: put back any photo the server no longer has
async function fsRestorePhotos(){
  if (!FS.dir || !pagedCfg) return 0;
  let n = 0, ph;
  try { ph = await FS.dir.getDirectoryHandle("photos"); } catch { return 0; }
  for (const ref of allPhotoRefs()){
    if (!ref.g) continue;
    const base = pagedCfg.photoPath || "/photos";
    const r = await gyFetch(`${base}/${ref.g}`, { method:"HEAD" }).catch(() => null);
    if (!r || r.status !== 404) continue;
    try {
      const j = JSON.parse(await (await (await ph.getFileHandle(ref.g + ".json")).getFile()).text());
      const put = await gyFetch(`${base}/${ref.g}`, { method:"PUT", headers:{ "Content-Type":"application/json" }, body: JSON.stringify({ data: j.data, by: S.me, at: Date.now() }) });
      if (put.ok){ n++; imgCache.delete("g:" + ref.g); }
    } catch {}
  }
  return n;
}
function folderCard(){
  const head = h("div", { class:"card-h" }, icon("copy"), h("h2", { text: t("fsTitle") }));
  if (!FS.ok) return h("div", { class:"card" }, head, h("div", { class:"card-b" }, h("p", { class:"muted", style:"margin:0", text: t("fsUnsupported") })));
  const body = h("div", { class:"card-b" }, h("p", { class:"muted", style:"margin:0", text: t("fsLead") }));
  if (!FS.dir){
    body.append(h("div", { class:"row-btns" }, h("button", { class:"btn primary", onclick: fsPick }, icon("download"), t("fsPick"))));
  } else {
    body.append(
      h("dl", { class:"kv" }, h("dt", { text: t("fsFolder") }), h("dd", { text: FS.dir.name })),
      fsStatusEl(),
      FS.perm !== "granted"
        ? h("div", { class:"row-btns" }, h("button", { class:"btn primary", onclick: fsReconnect }, icon("refresh"), t("fsReconnect")))
        : h("div", { class:"row-btns" },
            h("button", { class:"btn", disabled: FS.busy || null, onclick: fsSyncNow }, icon("refresh"), t("fsNow")),
            canRestore() ? h("button", { class:"btn", onclick: fsListBackups }, icon("download"), t("fsRestore")) : null,
            h("button", { class:"btn", onclick: fsPick, text: t("fsChange") }),
            confirmBtn(t("fsStop"), t("fsStopQ"), fsStop, "btn")));
    if (FS.files){
      body.append(h("div", { class:"fs-files" },
        h("b", { text: t("fsChooseFile") }),
        FS.files.length ? FS.files.map(it => h("button", { type:"button", class:"fs-file", onclick: () => fsChoose(it) }, icon("file"), h("span", { text: it.label }), icon("right")))
          : h("div", { class:"empty", text: t("fsNoFiles") }),
        h("button", { class:"btn sm ghost", onclick: () => { FS.files = null; render(true); }, text: t("cancel") })));
    }
  }
  return h("div", { class:"card" }, head, body);
}

/* ================= boot ================= */
async function boot(){
  applyTheme();
  if (!curPath){ curPath = "home"; try { history.replaceState(null, "", "#/home"); } catch {} }
  { const r = route(); if (r.page !== "settings") S.lastMain = r.page + (r.page === "plan" ? "/" + r.sub : ""); }
  draw();
  const cfg = window.DANDORI_CONFIG || window.GY_CONFIG;
  if (cfg?.backend === "table"){
    gyFetch = tableBackend(cfg);          // Azure Table + Blob storage, straight from the browser
    store = pagedStore(cfg);
  } else if (cfg?.backend === "server" || cfg?.backend === "paged"){
    store = pagedStore(cfg);              // a server of our own: /data (records) and /photos (pictures)
  } else {
    store = localStore(); S.sync = "local";
  }
  fsInit();
  if ("serviceWorker" in navigator && location.protocol === "https:") navigator.serviceWorker.register("sw.js").catch(() => {});
  const final = { team:false, tasks:false, days:false };
  const timer = setTimeout(() => { if (!(final.team && final.tasks && final.days) && store.mode === "remote"){ S.sync = "offline"; render(); } }, 10000);
  const mark = (k, meta) => {
    S.got[k] = true; fsSchedule();
    if (!meta?.fromCache){ final[k] = true; if (final.team && final.tasks && final.days){ clearTimeout(timer); if (S.sync !== "local") S.sync = "synced"; } }
    render();
  };
  const onErr = e => { clearTimeout(timer); S.sync = "offline"; toast(t("s_offline") + (e?.code ? ` (${e.code})` : ""), true); render(); };
  store.watchDoc("config/team", (d, meta) => {
    S.team = d || { members: [] }; S.teamFinal = !meta?.fromCache; mark("team", meta);
    if (d && !meta?.fromCache && !d.sysAdmin && !S.readonly){ const r = (d.members || []).find(m => m.name === "倫"); if (r) write("config/team", { ...d, sysAdmin: r.id, updatedAt: Date.now() }).catch(() => {}); }
  }, onErr);
  store.watchCol("tasks", (list, meta) => { S.tasks = new Map(list.map(x => [x.id, { ...x.data, id: x.id }])); mark("tasks", meta); }, onErr);
  store.watchCol("days", (list, meta) => { S.days = new Map(list.map(x => [x.id, x.data])); mark("days", meta); }, onErr);
  setInterval(() => { if (route().page !== "export") render(); }, 60000);   // keep "now" line and relative dates fresh
}
boot();
})();
