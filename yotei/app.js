/* 現場作業予定 (Site Work Planner)
   Data (unchanged from the first version, so existing records keep working):
     config/team            {members:[{id,name,role:'manager'|'member',level?,color,pin?}], sysAdmin?}
     tasks/{id}             {title,note,owner,createdBy,due|null,done,doneAt,doneTs,images:[ref],createdAt,updatedAt,updatedBy}
     days/{date}_{memberId} {date,member,entries:[{id,s,e,text,done,slot?}],note}   (schedule)
   Routes: #/home  #/schedule/day|week|month  #/plan/tasks|report  #/export  #/settings/profile|team|display|app */
(() => {
"use strict";
const VERSION = "4.0.0";
const I18N = window.GY_I18N;
{ const nm = (window.DANDORI_CONFIG || window.GY_CONFIG)?.appName; if (nm) Object.values(I18N).forEach(L => { L.app = nm; }); }
const LOCALE = { ja:"ja-JP", zh:"zh-CN", en:"en-US" };
const COLORS = ["#e8590c","#2563a8","#2f7d4f","#7c3aed","#b45309","#be185d","#0e7490","#4b5563"];
const BUCKETS = ["overdue","today","3d","1w","later"];
const KEEP_DAYS = 30;            // finished to-dos and pictures are kept this long
const PHOTO_LIMIT = 500 * 1000;  // largest stored picture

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
  trash:'<path d="M4 7h16M9 7V4.5h6V7M6.5 7l1 13h9l1-13M10 11v5M14 11v5"/>',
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
  schedDate: null, schedView: ls.get("gy-sched","day"),
  ex: { period:"day", sched:true, tasks:true, done:true, note:true, detail:true, doneSched:true, weekend:true, write:false, fit:true, layout:"timeline", orient:"auto",
    ...(() => { try { return JSON.parse(ls.get("gy-ex","{}")) || {}; } catch { return {}; } })(), date: today(), mids: null },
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
  let page = p[0], sub = p[1] || "";
  if (page === "calendar"){ page = "schedule"; sub = "month"; }             // links from 3.x
  if (page === "plan" && sub === "day"){ page = "schedule"; sub = "day"; }
  if (!["home","schedule","plan","export","settings"].includes(page)) page = "home";
  if (page === "plan" && !["tasks","report"].includes(sub)) sub = ["tasks","report"].includes(S.planSub) ? S.planSub : "tasks";
  if (page === "schedule" && !["day","week","month"].includes(sub)) sub = S.schedView;
  return { page, sub };
}
function onRoute(){
  S.fading.clear();
  const r = route();
  if (r.page !== "settings") S.lastMain = r.page + (r.sub ? "/" + r.sub : "");
  if (r.page === "plan"){ S.planSub = r.sub; ls.set("gy-plan", r.sub); }
  if (r.page === "schedule"){ S.schedView = r.sub; ls.set("gy-sched", r.sub); }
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
    serverTime: () => Date.parse([...ids.values()].reduce((m, x) => x.at > m ? x.at : m, "")) || 0,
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
// Re-encodes a picture until its stored form (a data URL) is within the limit.
async function shrink(file, limit, steps){
  let url = "";
  for (const [max, q] of steps){
    url = await blobToDataURL(await compress(file, max, q));
    if (url.length <= limit) return url;
  }
  for (let max = 600; max >= 200; max -= 100){ url = await blobToDataURL(await compress(file, max, 0.5)); if (url.length <= limit) break; }
  return url;
}
async function saveImage(file){
  const at = Date.now();                       // kept on the reference: pictures are cleared after KEEP_DAYS
  if (pagedCfg){
    const url = await shrink(file, PHOTO_LIMIT, [[1800, 0.82], [1600, 0.78], [1400, 0.76], [1200, 0.72], [1000, 0.68], [850, 0.62]]);
    const r = await gyFetch(pagedCfg.photoPath || "/photos", { method:"POST", headers:{ "Content-Type":"application/json" }, body: JSON.stringify({ data: url, by: S.me, at }) });
    const j = await r.json().catch(() => null);
    if (!r.ok || !j?._id) throw new Error(j?.error?.message || ("HTTP " + r.status));
    imgCache.set("g:" + j._id, url);
    return { g: j._id, at };
  }
  const url = await shrink(file, 250000, [[1100, 0.72], [820, 0.62], [640, 0.55]]);   // browser storage is small
  const id = rid();
  await write("imgs/" + id, { data:url, by:S.me, at });
  imgCache.set("d:" + id, url);
  return { d: id, at };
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
/* ================= automatic cleanup =================
   Finished to-dos and pictures are removed KEEP_DAYS after they were finished / added. The schedule is not touched. */
let purging = false;
// server time when there is one; a device clock running ahead must not delete anything early
const purgeNow = () => { const srv = store.serverTime?.() || 0; return srv ? Math.min(Date.now(), srv) : Date.now(); };
async function photoTime(ref, fallback){
  if (ref.at) return ref.at;
  try {                                        // pictures added before 4.0.0 carry their date in the file itself
    if (ref.d) return (await store.get("imgs/" + ref.d))?.at || fallback;
    const r = await gyFetch(`${pagedCfg?.photoPath || "/photos"}/${ref.g}`);
    if (r.status === 404) return 0;            // the file is already gone: drop the dead reference
    if (!r.ok) return null;
    return (await r.json())?.at || fallback;
  } catch { return null; }                     // cannot tell right now: keep it
}
async function purgeOld(){
  if (purging || S.readonly || ls.get("gy-purge", "") === today()) return;
  purging = true;
  try {
    const cut = purgeNow() - KEEP_DAYS * 864e5, cutDay = ymd(new Date(cut));
    for (const id of [...S.tasks.keys()]){
      const tk = S.tasks.get(id); if (!tk) continue;
      const doneDay = tk.doneAt || (tk.doneTs ? ymd(new Date(tk.doneTs)) : "");
      if (tk.done && doneDay && doneDay < cutDay){
        await remove("tasks/" + id); S.tasks.delete(id);
        for (const ref of tk.images || []) await dropImage(ref);
        continue;
      }
      if (!tk.images?.length) continue;
      const keep = [], old = []; let stamped = false;
      for (const ref of tk.images){
        if (!ref.g && !ref.d){ keep.push(ref); continue; }
        const at = await photoTime(ref, tk.createdAt || tk.updatedAt || null);
        if (at === null) keep.push(ref);
        else if (at < cut) old.push(ref);
        else { if (!ref.at) stamped = true; keep.push({ ...ref, at }); }
      }
      if (!old.length && !stamped) continue;
      const cur = S.tasks.get(id); if (!cur) continue;
      const gone = new Set(old.map(refKey)), at = new Map(keep.map(r => [refKey(r), r.at]));
      const next = { ...cur, images: (cur.images || []).filter(r => !gone.has(refKey(r))).map(r => !r.at && at.get(refKey(r)) ? { ...r, at: at.get(refKey(r)) } : r) };
      delete next.id;                          // updatedAt / updatedBy stay: nobody edited the task
      await write("tasks/" + id, next); S.tasks.set(id, { ...next, id });
      for (const ref of old) await dropImage(ref);
    }
    ls.set("gy-purge", today());
    render();
  } catch (e) { console.error(e); }            // offline or refused: try again next time
  finally { purging = false; }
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
  const box = app.querySelector("[data-scroll]"), keep = box && [box.dataset.scroll, box.scrollLeft];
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
  if (keep){ const nb = app.querySelector(`[data-scroll="${keep[0]}"]`); if (nb) nb.scrollLeft = keep[1]; }
  if (Math.abs(scrollY - y) > 2) scrollTo(0, y);
  maybeNews();
}
function pageBody(r){
  if (r.page === "schedule") return schedulePage(r.sub);
  if (r.page === "plan") return planPage(r.sub);
  if (r.page === "export") return exportPage();
  return homePage();
}
function pageTitle(r){
  if (r.page === "plan") return t("plan_" + r.sub);
  if (r.page === "export") return t("exportTitle");
  if (r.page === "schedule") return t("nav_schedule");
  return t("app");
}
function railEl(r){
  const me = meM(); const na = newAssigned().length;
  const link = (href, ic, label, cur, cls, extra) => navLink(href, { class: cls || null, "aria-current": cur ? "page" : null }, ic ? icon(ic) : null, h("span", { text: label }), extra);
  return h("aside", { class:"rail", "aria-label": t("app") },
    h("div", { class:"brand" }, markEl(), h("div", {}, h("b", { text: t("app") }), h("small", { text: t("tagline") }))),
    h("div", { class:"me" }, avatar(me), h("div", { style:"min-width:0" }, h("b", { text: me.name }), h("small", { text: roleText(me) }))),
    link("home", "home", t("nav_home"), r.page === "home", "solo", na ? h("span", { class:"pill", text:String(na) }) : null),
    h("div", { class:"grp", text: t("nav_schedule") }),
    ["day","week","month"].map(v => link("schedule/" + v, v === "day" ? "clock" : "calendar", t("nv_" + v), r.page === "schedule" && r.sub === v)),
    h("div", { class:"grp", text: t("grp_plan") }),
    link("plan/tasks", "list", t("plan_tasks"), r.page === "plan" && r.sub === "tasks"),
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
    b("schedule", "calendar", t("nav_schedule"), r.page === "schedule"),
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
    h("div", { class:"field" }, h("span", { class:"lbl", text: t("photos") }), photos, h("small", { class:"muted", text: t("photoKeep") })),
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

/* ================= schedule (who spends which hours on what) ================= */
// Kept apart from the to-do list: entries live in days/{date}_{member} (the records the earlier day plan used, so nothing is lost).
// An entry is {id, s, e, text, done, slot?}; slot "am" | "pm" | "all" marks a rough time instead of s/e.
const SLOT_SPAN = { am:[480, 720], pm:[780, 1020] };
const mins = v => { const [a, b] = String(v).split(":").map(Number); return a * 60 + (b || 0); };
const hm = n => `${pad(Math.floor(n / 60))}:${pad(n % 60)}`;
const isStrip = en => en.slot === "all" || (!en.slot && !en.s);      // all day, or no time given
function spanOf(en){
  if (SLOT_SPAN[en.slot]) return { a: SLOT_SPAN[en.slot][0], b: SLOT_SPAN[en.slot][1] };
  if (isStrip(en)) return null;
  const a = mins(en.s); let b = en.e ? mins(en.e) : a + 60; if (b <= a) b = a + 30;
  return { a, b };
}
const sortKey = en => en.slot === "all" ? -1 : spanOf(en)?.a ?? 9999;
const sortEntries = es => [...es].sort((a, b) => sortKey(a) - sortKey(b));
const whenLabel = en => en.slot ? t("slot_" + en.slot) : en.s ? en.s + (en.e ? "–" + en.e : "") : t("sheetNoTime");
const tint = (hex, a) => { const n = parseInt(String(hex || "#4b5563").slice(1), 16); return `rgba(${n >> 16 & 255},${n >> 8 & 255},${n & 255},${a})`; };
const mondayOf = d => addDays(d, -((parseD(d).getDay() + 6) % 7));
const calMonthOf = d => d.slice(0, 7);
const addMonths = (ym, n) => { const [y, m] = ym.split("-").map(Number); const d = new Date(y, m - 1 + n, 1); return `${d.getFullYear()}-${pad(d.getMonth()+1)}`; };
const dayCls = d => { const n = parseD(d).getDay(); return n === 6 ? " sat" : n === 0 ? " sun" : ""; };
function monthDays(d){
  const first = calMonthOf(d) + "-01";
  const start = mondayOf(first);
  const last = addDays(addMonths(calMonthOf(d), 1) + "-01", -1);
  return Array.from({ length: Math.ceil((diffDays(last, start) + 1) / 7) * 7 }, (_, i) => addDays(start, i));
}
// Whose schedule is shown: myself only until I tick others. Kept per signed-in member on this device.
function calMids(){
  if (S.calFor !== S.me){
    let saved = null; try { saved = JSON.parse(ls.get("gy-cal-" + S.me, "null")); } catch {}
    S.calSet = new Set(Array.isArray(saved) ? saved : [S.me]); S.calFor = S.me;
  }
  return members().filter(m => S.calSet.has(m.id)).sort((a, b) => (b.id === S.me) - (a.id === S.me));
}
function setCalMids(ids){ S.calSet = new Set(ids); ls.set("gy-cal-" + S.me, JSON.stringify([...ids])); render(true); }

function toggleEntry(mid, date, id){
  writeDay(date, mid, { entries: (getDay(date, mid).entries || []).map(x => x.id === id ? { ...x, done: !x.done } : x) });
}
// New and existing entries share one sheet. A new one offers the person's coming to-dos as suggestions.
function openSched({ mid, date, entry, start } = {}){
  const isNew = !entry;
  const people = members().filter(m => canEditMember(m.id));
  if (!people.length) return toast(t("noPerm"), true);
  let who = mid && canEditMember(mid) ? mid : S.me;
  if (!isNew && !canEditMember(mid)) return;
  const fromDate = date || today();
  let mode = entry ? (entry.slot || (entry.s ? "time" : "none")) : "time";
  let done = !!entry?.done;

  const owner = h("select", { class:"in", id:"sc-who", disabled: !isNew || people.length < 2 }, people.map(m => h("option", { value:m.id, text: m.name + (m.id === S.me ? ` (${t("you")})` : "") })));
  owner.value = who;
  const dateIn = h("input", { class:"in", type:"date", id:"sc-date", value: fromDate });
  const s = h("input", { class:"in", type:"time", step:"300", id:"sc-s", value: entry ? entry.s || "" : start || "09:00" });
  const e = h("input", { class:"in", type:"time", step:"300", id:"sc-e", value: entry ? entry.e || "" : hm(Math.min(mins(start || "09:00") + 60, 1435)) });
  s.addEventListener("change", () => { if (s.value && (!e.value || mins(e.value) <= mins(s.value))) e.value = hm(Math.min(mins(s.value) + 60, 1435)); });
  const times = h("div", { class:"sc-times" },
    h("div", { class:"field" }, h("label", { for:"sc-s", text: t("start") }), s),
    h("div", { class:"field" }, h("label", { for:"sc-e", text: t("end") }), e));
  const modeSeg = h("div", { class:"seg full", role:"group", "aria-label": t("sheetTime") });
  const drawMode = () => {
    const keys = ["time","am","pm","all"].concat(mode === "none" ? ["none"] : []);
    modeSeg.replaceChildren(...keys.map(k => h("button", { type:"button", "data-k": k, "aria-pressed": String(mode === k), onclick: () => { mode = k; drawMode(); }, text: k === "none" ? t("sheetNoTime") : t("slot_" + k) })));
    times.hidden = mode !== "time";
  };
  drawMode();
  const txt = h("textarea", { class:"in", id:"sc-t", rows:"2", maxlength:"200", placeholder: t("entryPh"), value: entry?.text || "" });
  const err = h("div", { class:"err", role:"alert" });

  const sug = h("div", { class:"sugs" });
  const drawSugs = () => {
    const limit = addDays(dateIn.value || today(), 7);
    const open = tasksOf(owner.value).filter(x => !x.done);
    const list = [...open.filter(x => x.due && x.due <= limit).sort(taskSort), ...open.filter(x => !x.due).sort(taskSort)].slice(0, 8);
    sug.hidden = !list.length;
    sug.replaceChildren(h("div", { class:"mini-h" }, icon("list"), t("suggestTitle")),
      h("div", { class:"sug-list" }, list.map(x => h("button", { type:"button", class:"sug", onclick: () => { txt.value = x.title; err.textContent = ""; } },
        h("span", { text: x.title }), h("small", { class: x.due && x.due < today() ? "over" : "", text: x.due ? relDue(x.due) : t("qNone") })))));
  };
  if (isNew){ drawSugs(); owner.addEventListener("change", drawSugs); dateIn.addEventListener("change", drawSugs); }

  const chk = checkBtn(done, t("markDone"), () => { done = !done; chk.setAttribute("aria-checked", String(done)); });
  const save = () => {
    const v = txt.value.trim(); if (!v){ err.textContent = t("entryReq"); txt.focus(); return; }
    if (mode === "time" && !s.value){ err.textContent = t("timeReq"); return; }
    if (mode === "time" && e.value && mins(e.value) <= mins(s.value)){ err.textContent = t("timeErr"); return; }
    const d = dateIn.value || fromDate, m = owner.value;
    const next = { ...(entry || {}), id: entry?.id || rid(), s: mode === "time" ? s.value : "", e: mode === "time" ? e.value : "", text: v, done };
    if (mode === "am" || mode === "pm" || mode === "all") next.slot = mode; else delete next.slot;
    closeSheet();
    const list = getDay(d, m).entries || [];
    const has = list.some(x => x.id === next.id);
    writeDay(d, m, { entries: has ? list.map(x => x.id === next.id ? next : x) : [...list, next] });
    if (entry && d !== fromDate) writeDay(fromDate, m, { entries: (getDay(fromDate, m).entries || []).filter(x => x.id !== entry.id) });
    toast(t("saved"));
  };

  openSheet(isNew ? t("addEntry") : t("editEntry"), [
    h("div", { class:"sc-times" },
      h("div", { class:"field" }, h("label", { for:"sc-who", text: t("who") }), owner),
      h("div", { class:"field" }, h("label", { for:"sc-date", text: t("exDate") }), dateIn)),
    h("div", { class:"field" }, h("span", { class:"lbl", text: t("sheetTime") }), modeSeg),
    times,
    h("div", { class:"field" }, h("label", { for:"sc-t", text: t("entryPh") }), txt, err),
    isNew ? sug : h("div", { class:"switch-row" }, chk, h("span", { text: t("markDone") })),
  ], [
    !isNew ? confirmBtn(t("del"), t("confirmDel"), () => { closeSheet(); writeDay(fromDate, owner.value, { entries: (getDay(fromDate, owner.value).entries || []).filter(x => x.id !== entry.id) }); }) : null,
    h("span", { class:"grow" }),
    h("button", { class:"btn ghost", type:"button", onclick: closeSheet, text: t("cancel") }),
    h("button", { class:"btn primary", type:"button", text: t("save"), onclick: save }),
  ]);
}

/* ---- list of one person's day (home page) ---- */
function agenda(m, date){
  const entries = sortEntries(getDay(date, m.id).entries || []);
  const editable = canEditMember(m.id);
  const ag = h("div", { class:"agenda" });
  const now = nowHM(); let placed = date !== today();
  const nowLine = () => h("div", { class:"nowline", "aria-label": t("now") }, h("span", { text: now }), h("i"), h("hr"));
  entries.forEach(en => {
    const sp = spanOf(en);
    if (!placed && sp && !en.slot && sp.a > mins(now)){ ag.append(nowLine()); placed = true; }
    const open = () => editable && openSched({ mid:m.id, date, entry:en });
    ag.append(h("div", { class:"ent" + (en.done ? " done" : ""), role:"button", tabindex:"0", onclick: open, onkeydown: e => { if (e.key === "Enter") open(); } },
      h("div", { class:"tm" }, en.slot ? t("slot_" + en.slot) : en.s || "—", !en.slot && en.e ? h("small", { text: "– " + en.e }) : null),
      h("span", { class:"pt" }),
      h("div", { class:"tx", text: en.text }),
      checkBtn(en.done, t("markDone"), e => { e.stopPropagation(); toggleEntry(m.id, date, en.id); }, !editable)));
  });
  if (!placed && entries.length) ag.append(nowLine());
  if (!entries.length) ag.append(h("div", { class:"empty", text: t("noEntries") }));
  return ag;
}

/* ---- time grid: one column per person (day) or per day (week); people inside a day column sit side by side ---- */
function packLanes(items){
  let group = [], ends = [], until = -1;
  const close = () => { group.forEach(x => x.n = ends.length); group = []; ends = []; };
  items.sort((p, q) => p.a - q.a || p.b - q.b).forEach(it => {
    if (it.a >= until) close();
    let i = ends.findIndex(end => end <= it.a); if (i < 0) i = ends.length;
    ends[i] = it.b; it.lane = i; group.push(it); until = Math.max(until, it.b);
  });
  close(); return items;
}
function timeGrid(cols, { hourPx, minCol, lo = 7, hi = 19, paper = false, showDone = true }){
  const listOf = (date, m) => sortEntries(getDay(date, m.id).entries || []).filter(en => showDone || !en.done);
  const all = cols.flatMap(c => c.members.flatMap(m => listOf(c.date, m)));
  const spans = all.map(spanOf).filter(Boolean);
  const h0 = Math.min(lo, ...spans.map(x => Math.floor(x.a / 60)));
  const h1 = Math.max(hi, ...spans.map(x => Math.ceil(x.b / 60)));
  const hours = Array.from({ length: h1 - h0 }, (_, i) => h0 + i);
  const open = (c, m, en) => e => { e.stopPropagation(); if (!paper && canEditMember(m.id)) openSched({ mid:m.id, date:c.date, entry:en }); };
  const block = (c, m, en, props) => h(paper ? "div" : "button", { ...props, type: paper ? null : "button", title: paper ? null : `${m.name} ${whenLabel(en)} ${en.text}`, onclick: open(c, m, en) },
    h("small", { text: (cols.length && c.members.length > 1 ? m.name + " " : "") + whenLabel(en) }), h("span", { text: en.text }));
  const grid = h("div", { class:"tg", style:`grid-template-columns:44px repeat(${cols.length}, minmax(${paper ? 0 : minCol}px,1fr))` });
  grid.append(h("div", { class:"tg-corner" }), ...cols.map(c => h("div", { class:"tg-head" + (c.cls || "") }, c.head)));
  if (all.some(isStrip)){
    grid.append(h("div", { class:"tg-lbl", text: t("slot_all") }), ...cols.map(c => h("div", { class:"tg-strip" },
      c.members.flatMap(m => listOf(c.date, m).filter(isStrip).map(en => block(c, m, en, { class:"tg-pill" + (en.done ? " done" : ""), style:`border-left-color:${m.color};background:${tint(m.color, .14)}` }))))));
  }
  const height = hours.length * hourPx;
  grid.append(h("div", { class:"tg-axis", style:`height:${height}px` }, hours.map((hh, i) => h("span", { style:`top:${i * hourPx}px`, text: `${hh}:00` }))));
  cols.forEach(c => {
    const k = c.members.length;
    const col = h("div", { class:"tg-col" + (c.cls || ""), style:`height:${height}px`, onclick: e => {
      if (paper) return;
      const r = col.getBoundingClientRect();
      const m = c.members[Math.min(k - 1, Math.floor((e.clientX - r.left) / r.width * k))];
      if (m && canEditMember(m.id)) openSched({ mid:m.id, date:c.date, start: hm(h0 * 60 + Math.floor((e.clientY - r.top) / hourPx * 2) * 30) });
    } },
      hours.map((_, i) => i ? h("i", { class:"tg-line", style:`top:${i * hourPx}px` }) : null),
      c.members.map((m, mi) => {
        const items = packLanes(listOf(c.date, m).filter(en => !isStrip(en)).map(en => ({ ...spanOf(en), en })));
        return items.map(it => block(c, m, it.en, {
          class: "tg-ev" + (it.en.slot ? " rough" : "") + (it.en.done ? " done" : ""),
          style: `top:${(it.a - h0 * 60) / 60 * hourPx}px;height:${Math.max((it.b - it.a) / 60 * hourPx - 2, 18)}px;left:${(mi + it.lane / it.n) / k * 100}%;width:${100 / (k * it.n)}%;border-left-color:${m.color};background:${tint(m.color, it.en.slot ? .1 : .2)}`,
        }));
      }),
      !paper && c.date === today() && mins(nowHM()) >= h0 * 60 && mins(nowHM()) < h1 * 60 ? h("i", { class:"tg-now", style:`top:${(mins(nowHM()) - h0 * 60) / 60 * hourPx}px` }) : null);
    grid.append(col);
  });
  return grid;
}

/* ---- week for several people: one row per person, the days side by side ---- */
function weekMatrix(ms, days){
  const wd = I18N[S.lang].weekday;
  const grid = h("div", { class:"wm" }, h("div", { class:"tg-corner" }),
    days.map(d => h("div", { class:"tg-head" + dayCls(d) + (d === today() ? " is-today" : "") }, h("button", { type:"button", class:"tg-day", onclick: () => { S.schedDate = d; go("schedule/day"); } }, h("small", { text: wd[parseD(d).getDay()] }), h("b", { text: String(parseD(d).getDate()) })))));
  ms.forEach(m => {
    grid.append(h("div", { class:"wm-who" }, avatar(m, "sm"), h("span", { text: m.name })));
    days.forEach(d => {
      const can = canEditMember(m.id);
      grid.append(h("div", { class:"wm-cell" + (can ? " can" : "") + (d === today() ? " is-today" : ""), "data-d": d, "data-m": m.id, onclick: () => can && openSched({ mid:m.id, date:d }) },
        sortEntries(getDay(d, m.id).entries || []).map(en => h("button", { type:"button", class:"tg-pill" + (en.done ? " done" : ""), style:`border-left-color:${m.color};background:${tint(m.color, .14)}`, onclick: e => { e.stopPropagation(); if (can) openSched({ mid:m.id, date:d, entry:en }); } },
          h("small", { text: whenLabel(en) }), h("span", { text: en.text })))));
    });
  });
  return grid;
}

/* ---- the schedule page ---- */
function peopleBar(ms){
  return h("div", { class:"cal-people", role:"group", "aria-label": t("calWho") },
    members().slice().sort((a, b) => (b.id === S.me) - (a.id === S.me)).map(m => h("label", { class:"cal-person" + (S.calSet.has(m.id) ? " on" : ""), style: S.calSet.has(m.id) ? `border-color:${m.color}` : null },
      h("input", { type:"checkbox", checked: S.calSet.has(m.id) || null, style:`accent-color:${m.color}`, onchange: e => { const s = new Set(S.calSet); e.target.checked ? s.add(m.id) : s.delete(m.id); setCalMids([...s]); } }),
      avatar(m, "sm"), h("span", { text: m.name + (m.id === S.me ? ` (${t("you")})` : "") }))),
    members().length > 1 ? h("button", { class:"linkbtn", onclick: () => setCalMids(ms.length === members().length ? [S.me] : members().map(m => m.id)), text: ms.length === members().length ? t("calOnlyMe") : t("calAll") }) : null);
}
const periodLabel = (view, d) => view === "day" ? fmtLong(d) : view === "week" ? `${fmtShort(mondayOf(d))} – ${fmtShort(addDays(mondayOf(d), 6))}` : fmtDate(calMonthOf(d) + "-01", { year:"numeric", month:"long" });
function stepPeriod(view, d, n){
  if (view === "day") return addDays(d, n);
  if (view === "week") return addDays(d, 7 * n);
  const next = addMonths(calMonthOf(d), n);
  return next === calMonthOf(today()) ? today() : next + "-01";
}
function schedulePage(view){
  const ms = calMids();
  const d = S.schedDate || (S.schedDate = today());
  const setD = v => { S.schedDate = v; render(true); };
  const newFor = () => ms.length === 1 && canEditMember(ms[0].id) ? ms[0].id : S.me;
  const bar = h("div", { class:"sc-bar" },
    h("div", { class:"seg", role:"group" }, ["day","week","month"].map(v => h("button", { type:"button", "aria-pressed": String(view === v), onclick: () => go("schedule/" + v), text: t("v_" + v) }))),
    h("div", { class:"datebar" },
      h("button", { class:"iconbtn", "aria-label": t("prev"), onclick: () => setD(stepPeriod(view, d, -1)) }, icon("left")),
      h("span", { class:"cur", text: periodLabel(view, d) }),
      h("button", { class:"iconbtn", "aria-label": t("next"), onclick: () => setD(stepPeriod(view, d, 1)) }, icon("right")),
      d !== today() ? h("button", { class:"btn sm", onclick: () => setD(today()), text: t("todayBtn") }) : null,
      h("input", { class:"in", type:"date", value: d, "aria-label": t("exDate"), onchange: e => e.target.value && setD(e.target.value) })));
  let body;
  if (!ms.length) body = h("div", { class:"empty", text: t("pickOne") });
  else if (view === "day"){
    body = h("div", { class:"tg-wrap", "data-scroll":"day" }, timeGrid(ms.map(m => ({ date:d, members:[m], head: h("span", { class:"tg-who" }, avatar(m, "sm"), h("b", { text: m.name })) })), { hourPx: 48, minCol: 128 }));
  } else if (view === "week"){
    const wd = I18N[S.lang].weekday;
    const days = Array.from({ length: 7 }, (_, i) => addDays(mondayOf(d), i));
    body = h("div", { class:"tg-wrap week-view", "data-scroll":"week" }, ms.length > 1 ? weekMatrix(ms, days) : timeGrid(days.map(x => ({ date:x, members: ms, cls: dayCls(x) + (x === today() ? " is-today" : ""),
      head: h("button", { type:"button", class:"tg-day", onclick: () => { S.schedDate = x; go("schedule/day"); } }, h("small", { text: wd[parseD(x).getDay()] }), h("b", { text: String(parseD(x).getDate()) })) })),
      { hourPx: 44, minCol: 96 }));
  } else body = monthView(ms, d);
  return h("div", { class:"sched" },
    pageHead("", t("nav_schedule"), S.readonly ? null : h("button", { class:"btn primary", onclick: () => openSched({ mid: newFor(), date: d }) }, icon("plus"), t("addEntry"))),
    peopleBar(ms), bar, body);
}
function monthView(ms, sel){
  const wd = I18N[S.lang].weekday, ym = calMonthOf(sel);
  return h("div", { class:"cal-grid" },
    [1,2,3,4,5,6,0].map(n => h("div", { class:"cal-wd" + (n === 6 ? " sat" : n === 0 ? " sun" : ""), text: wd[n] })),
    monthDays(sel).map(d => {
      const list = ms.flatMap(m => (getDay(d, m.id).entries || []).map(en => ({ m, en }))).sort((p, q) => sortKey(p.en) - sortKey(q.en));
      return h("button", { type:"button", class:"cal-day" + dayCls(d) + (calMonthOf(d) !== ym ? " out" : "") + (d === today() ? " is-today" : ""), "data-d": d, "aria-label": `${fmtLong(d)} ${t("calCount", { n: list.length })}`, onclick: () => { S.schedDate = d; go("schedule/day"); } },
        h("b", { text: String(parseD(d).getDate()) }),
        h("span", { class:"cal-chips" },
          list.slice(0, 4).map(({ m, en }) => h("span", { class:"cal-chip" + (en.done ? " done" : ""), style:`--c:${m.color}`, text: `${en.slot ? t("slot_" + en.slot) : en.s || ""} ${en.text}`.trim() })),
          list.length > 4 ? h("span", { class:"cal-more", text: "+" + (list.length - 4) }) : null),
        h("span", { class:"cal-dots" }, list.slice(0, 6).map(({ m, en }) => h("i", { class: en.done ? "done" : "", style:`background:${m.color}` }))));
    }));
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
    lines.push(`${t("plans")}:`); if (r.entries.length) r.entries.forEach(en => lines.push(`  ${en.done ? "✓" : "・"} ${whenLabel(en)} ${en.text}`)); else lines.push("  " + t("none"));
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

  const kpis = h("div", { class:"kpis" },
    h("div", { class:"kpi" }, h("b", { text: String(entries.length) }), h("small", { text: t("kpi_plans") })),
    h("div", { class:"kpi" + (dueOn ? " new" : "") }, h("b", { text: String(dueOn) }), h("small", { text: t("kpi_due") })),
    h("div", { class:"kpi" + (overN ? " over" : "") }, h("b", { text: String(overN) }), h("small", { text: t("kpi_over") })),
    h("div", { class:"kpi ok" }, h("b", { text: String(doneOn.length) }), h("small", { text: t("kpi_done") })));

  const newCard = na.length ? card(t("newForMe"), "bell", [h("button", { class:"btn sm", onclick: markSeen, text: t("seen") })],
    h("div", { class:"card-b" }, h("div", { class:"tlist" }, na.sort(taskSort).map(x => taskCard(x, { ref:d }))))) : null;

  const schedCard = card(isT ? t("myDay") : t("myDayOn", { d: fmtShort(d) }), "clock",
    [!S.readonly ? h("button", { class:"btn sm", onclick: () => openSched({ mid: me.id, date: d }) }, icon("plus"), t("addEntry")) : null],
    h("div", { class:"card-b" }, agenda(me, d),
      h("div", {}, h("button", { class:"linkbtn", onclick: () => { S.schedDate = d; go("schedule/day"); } }, t("openSchedule"), icon("arrow")))));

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
      h("div", { class:"home-col" }, newCard, schedCard),
      h("div", { class:"home-col" }, taskCardEl, repCard)));
}

/* ================= what's new (shown once per device after an update) ================= */
const NEWS = "4.0.0";
let newsShown = false;
function openNews(){
  newsShown = true;
  const items = [["calendar","news1"],["list","news2"],["pdf","news3"],["trash","news4"]];
  openSheet(t("newsTitle"), [
    h("ul", { class:"news" }, items.map(([ic, k]) => h("li", {}, icon(ic), h("div", {}, h("b", { text: t(k + "t") }), h("span", { text: t(k) }))))),
  ], [
    h("span", { class:"grow" }),
    h("button", { class:"btn ghost", type:"button", onclick: closeSheet, text: t("close") }),
    h("button", { class:"btn primary", type:"button", text: t("newsOpen"), onclick: () => { closeSheet(); go("schedule/day"); } }),
  ], () => ls.set("gy-news", NEWS));
}
function maybeNews(){
  if (newsShown || sheetEl || ls.get("gy-news","") === NEWS) return;
  newsShown = true; setTimeout(() => { if (!sheetEl && meM()) openNews(); else newsShown = false; }, 500);
}

/* ================= PLANNING ================= */
function planPage(sub){
  const subs = ["tasks","report"];
  let acts = null;
  if (sub === "tasks" && !S.readonly) acts = h("button", { class:"btn primary", onclick: () => openTask(null, { owner: isWide() ? S.me : S.focus, due: today() }) }, icon("plus"), t("addTask"));
  if (sub === "report") acts = h("button", { class:"btn", onclick: () => copyText(reportText(members(), S.date)) }, icon("copy"), t("copyReport"));
  return h("div", {},
    pageHead(t("nav_plan"), t("plan_" + sub), acts),
    h("div", { class:"subnav" }, h("div", { class:"seg full" }, subs.map(s => h("button", { "aria-current": s === sub ? "page" : null, onclick: () => go("plan/" + s), text: t("plan_" + s) })))),
    sub === "report" ? reportView() : tasksView(),
    sub === "tasks" ? h("p", { class:"muted keep-note", text: t("keepNote") }) : null);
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
          h("div", { class:"stat" }, h("b", { text: String(r.entries.length) }), h("small", { text: t("st_plans") })),
          h("div", { class:"stat ok" }, h("b", { text: String(r.done.length) }), h("small", { text: t("st_done") })),
          h("div", { class:"stat" + (overN ? " over" : "") }, h("b", { text: String(r.open.length) }), h("small", { text: overN ? `${t("st_open")} · ${t("st_over")} ${overN}` : t("st_open") }))),
        h("div", {}, h("div", { class:"mini-h" }, icon("clock"), t("plans")),
          r.entries.length ? h("ul", {}, r.entries.map(en => h("li", { class: en.done ? "ok" : "" }, h("span", { class:"mk", text: en.done ? "✓" : "・" }), h("span", { class:"num muted", style:"font-size:12px;flex:none", text: whenLabel(en) }), h("span", { text: en.text })))) : h("div", { class:"empty", text: t("none") })),
        h("div", {}, h("div", { class:"mini-h" }, icon("check"), t("doneTasks")),
          r.done.length ? h("ul", {}, r.done.map(x => h("li", { class:"ok" }, h("span", { class:"mk", text:"✓" }), h("span", { text: x.title })))) : h("div", { class:"empty", text: t("none") })),
        r.open.length ? h("div", {}, h("div", { class:"mini-h" }, icon("list"), t("openTasks")),
          h("ul", {}, r.open.map(x => h("li", { class: x.due < today() ? "over" : "" }, h("span", { class:"mk", text:"・" }), h("span", { text: x.title }), h("span", { class:"num muted", style:"font-size:12px;margin-left:auto;flex:none", text: fmtShort(x.due) }))))) : null,
        h("div", { class:"field" }, h("span", { class:"lbl", text: t("reportNote") }), noteBox(m, S.date))));
  })));
  return wrap;
}

/* ================= EXPORT (PDF only; one sheet by default) ================= */
const PAPER_MM = { a4:[210, 297], a3:[297, 420] };
const PAPER_PX = { a4p:820, a4l:1180, a3p:1160, a3l:1650 };     // layout width that prints at about 8–9 pt
const PDF_M = 7;
function periodDays(){
  const o = S.ex;
  if (o.period === "day") return [o.date];
  if (o.period === "week") return Array.from({ length: 7 }, (_, i) => addDays(mondayOf(o.date), i));
  return monthDays(o.date).filter(d => calMonthOf(d) === calMonthOf(o.date));
}
function pageSpec(ms){
  const o = S.ex;
  const size = o.period === "month" && o.sched ? "a3" : "a4";      // a month of schedules needs the large sheet
  const orient = o.orient !== "auto" ? o.orient : (o.sched && o.period !== "day") || ms.length > 4 ? "l" : "p";
  const [a, b] = PAPER_MM[size];
  return { size, orient, w: orient === "l" ? b : a, h: orient === "l" ? a : b, base: PAPER_PX[size + orient] };
}
const exMembers = () => members().filter(m => S.ex.mids.has(m.id));
const periodText = () => S.ex.period === "day" ? fmtFull(S.ex.date) : periodLabel(S.ex.period, S.ex.date);

const item = (cls, ...kids) => h("span", { class:"it" + (cls ? " " + cls : "") }, ...kids);
const entryItem = (en, who) => h("span", { class:"it" + (en.done ? " ok" : ""), style: who ? `border-left:3px solid ${who.color};padding-left:4px` : null },
  h("span", { class:"tm", text: en.slot ? t("slot_" + en.slot) : en.s ? en.s + (en.e ? "–" + en.e : "") : "" }), en.text);
function paperTable(title, headRow, rows, widths, cls){
  const n = headRow.length;
  return h("div", { class:"pp-sec" }, h("table", { class: cls || null },
    h("colgroup", {}, widths.map(w => h("col", { style: w ? `width:${w}px` : null }))),
    h("thead", {}, h("tr", { class:"cap" }, h("th", { colspan: String(n), text: "■ " + title })), h("tr", {}, headRow.map(x => h("th", { class: x.cls || null, text: x.text })))),
    h("tbody", {}, rows)));
}
const entriesFor = (date, m) => sortEntries(getDay(date, m.id).entries || []).filter(en => S.ex.doneSched || !en.done);
function schedSection(ms){
  const o = S.ex, wd = I18N[S.lang].weekday;
  const weekdayOk = d => o.weekend || (parseD(d).getDay() % 6 !== 0);
  if (o.period === "day"){
    if (o.layout === "timeline") return h("div", { class:"pp-sec" },
      h("div", { class:"pp-cap", text: "■ " + t("nav_schedule") }),
      timeGrid(ms.map(m => ({ date:o.date, members:[m], head: h("b", { text: m.name }) })), { hourPx: 50, lo: 8, hi: 18, paper: true, showDone: o.doneSched }));
    return paperTable(t("nav_schedule"), ms.map(m => ({ text: m.name })),
      [h("tr", { class:"tall" }, ms.map(m => h("td", {}, entriesFor(o.date, m).map(en => entryItem(en)))))], ms.map(() => 0));
  }
  if (o.period === "week"){
    const days = periodDays().filter(weekdayOk);
    return paperTable(t("nav_schedule"), [{ text: t("who") }, ...days.map(d => ({ text: `${fmtShort(d)}（${wd[parseD(d).getDay()]}）` }))],
      ms.map(m => h("tr", { class:"tall" }, h("th", { text: m.name }), days.map(d => h("td", {}, entriesFor(d, m).map(en => entryItem(en)))))), [86, ...days.map(() => 0)]);
  }
  const ym = calMonthOf(o.date);
  const cols = [1,2,3,4,5,6,0].filter(n => o.weekend || n % 6 !== 0);
  const days = monthDays(o.date).filter(weekdayOk);
  const rows = [];
  for (let i = 0; i < days.length; i += cols.length){
    const week = days.slice(i, i + cols.length);
    if (!week.some(d => calMonthOf(d) === ym)) continue;
    rows.push(h("tr", { class:"tall" }, week.map(d => h("td", { class: calMonthOf(d) !== ym ? "out" : "" },
      h("b", { class:"dn" + dayCls(d), text: String(parseD(d).getDate()) }),
      calMonthOf(d) !== ym ? null : ms.flatMap(m => entriesFor(d, m).map(en => ({ m, en }))).sort((p, q) => sortKey(p.en) - sortKey(q.en))
        .map(({ m, en }) => entryItem(ms.length > 1 ? { ...en, text: `${m.name}：${en.text}` } : en, m))))));
  }
  return paperTable(t("nav_schedule"), cols.map(n => ({ text: wd[n] })), rows, cols.map(() => 0), "month");
}
function taskSection(ms){
  const o = S.ex, days = periodDays(), from = days[0], to = days[days.length - 1];
  const lines = x => o.detail ? (x.note || "").split("\n").map(s => s.trim()).filter(Boolean).slice(0, 4) : [];
  const row = (label, cells, cls) => h("tr", {}, h("th", { class: cls || null, text: label }), cells.map(items => h("td", {}, items)));
  const taskItem = (x, overdue, showDue) => { const sub = lines(x); return item(overdue ? "ov" : "",
    overdue ? h("span", { class:"ov", text: t("overdueMark") }) : null,
    x.title + (showDue && x.due ? `（${fmtShort(x.due)}）` : ""),
    sub.length ? h("span", { class:"sub", text: sub.map(s => "・" + s).join("\n") }) : null); };
  const openOf = m => tasksOf(m.id).filter(x => !x.done).sort(taskSort);
  const rows = [];
  if (o.tasks){
    if (o.period === "day"){
      ["today","3d","1w","later"].forEach(b => rows.push(row(t("b_" + b), ms.map(m => openOf(m)
        .map(x => [x, bucketOf(x, o.date)]).filter(([, xb]) => xb === b || (b === "today" && xb === "overdue"))
        .map(([x, xb]) => taskItem(x, xb === "overdue", b !== "today" || xb === "overdue"))), b === "today" ? "b-today" : "")));
    } else {
      [["b_overdue", x => x.due && x.due < from], ["b_in", x => x.due && x.due >= from && x.due <= to], ["b_after", x => x.due && x.due > to], ["qNone", x => !x.due]]
        .forEach(([k, f]) => rows.push(row(t(k), ms.map(m => openOf(m).filter(f).map(x => taskItem(x, k === "b_overdue", true))), k === "b_in" ? "b-today" : "")));
    }
  }
  if (o.done) rows.push(row(t("sheetDone2"), ms.map(m => tasksOf(m.id).filter(x => x.done && x.doneAt >= from && x.doneAt <= to).map(x => item("", "✓ " + x.title + (o.period === "day" ? "" : `（${fmtShort(x.doneAt)}）`))))));
  if (o.note) rows.push(row(t("sheetMemo"), ms.map(m => days.map(d => { const n = (getDay(d, m.id).note || "").trim(); return n ? item("", o.period === "day" ? n : `${fmtShort(d)} ${n}`) : null; }))));
  if (!rows.length) return null;
  return paperTable(t("plan_tasks"), [{ text: t("sheetDue") }, ...ms.map(m => ({ text: m.name }))], rows, [84, ...ms.map(() => 0)]);
}
function paperEl(){
  const o = S.ex, ms = exMembers();
  const stamp = new Intl.DateTimeFormat(LOCALE[S.lang], { year:"numeric", month:"numeric", day:"numeric", hour:"2-digit", minute:"2-digit" }).format(new Date());
  const listOn = o.tasks || o.done || o.note;
  const title = [o.sched ? t("nav_schedule") : null, listOn ? t("plan_tasks") : null].filter(Boolean).join(" ／ ");
  const p = h("div", { class:"paper" },
    h("div", { class:"pp-h" },
      h("div", {}, h("h1", { text: title }), h("div", { class:"sub", text: `${t("app")} · ${ms.map(m => m.name).join("・")}` })),
      h("div", { class:"dt" }, h("b", { text: periodText() }), h("small", { text: t("printedAt", { t: stamp }) }))),
    o.sched ? schedSection(ms) : null,
    listOn ? taskSection(ms) : null,
    o.write ? h("div", { class:"pp-sec" }, h("div", { class:"pp-cap", text: "■ " + t("sheetWrite") }), h("div", { class:"pp-write" }, Array.from({ length: 5 }, () => h("i")))) : null,
    h("div", { class:"pp-foot" }, h("span", { text: t("app") }), h("span", { text: periodText() })));
  return p;
}
// For one sheet: make the layout wider (so it wraps less) until it has the shape of the page.
function fitPaper(paper, pg){
  let w = pg.base; paper.style.width = w + "px"; paper.style.minHeight = "";
  if (!S.ex.fit) return w;
  const ratio = (pg.h - 2 * PDF_M) / (pg.w - 2 * PDF_M);
  while (paper.offsetHeight > w * ratio && w < pg.base * 2.2){ w = Math.round(w * 1.06); paper.style.width = w + "px"; }
  return w;
}
function fitPreview(){
  const wrap = document.querySelector(".preview-wrap"); const sc = document.querySelector(".preview-scale");
  if (!wrap || !sc) return;
  const paper = sc.firstElementChild; if (!paper) return;
  const pg = pageSpec(exMembers());
  const w = fitPaper(paper, pg);
  const tall = paper.offsetHeight;
  const pageH = w * (pg.h - 2 * PDF_M) / (pg.w - 2 * PDF_M);
  if (S.ex.fit && tall < pageH) paper.style.minHeight = Math.floor(pageH) + "px";
  const k = Math.min(1, (wrap.clientWidth - (isWide() ? 32 : 16)) / w);
  sc.style.transform = `scale(${k})`;
  sc.style.width = w + "px";
  sc.style.height = (paper.offsetHeight * k) + "px";
  const info = document.getElementById("ex-info");
  if (info){
    const pages = S.ex.fit ? 1 : Math.max(1, Math.ceil(tall / pageH - 0.01));
    info.textContent = `${pg.size.toUpperCase()} ${t(pg.orient === "l" ? "or_l" : "or_p")} · ${t("pages", { n: pages })}` + (S.ex.fit && (w > pg.base * 1.45 || tall > pageH + 2) ? " · " + t("tinyWarn") : "");
  }
}
function downloadBlob(blob, name){
  const url = URL.createObjectURL(blob);
  const a = h("a", { href:url, download:name, style:"display:none" });
  document.body.append(a); a.click();
  setTimeout(() => { a.remove(); URL.revokeObjectURL(url); }, 4000);
}
/* ---- PDF: html2canvas + jsPDF (loaded only when needed) ---- */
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
async function buildPdf(){
  await ensurePdfLibs();
  const pg = pageSpec(exMembers());
  const host = h("div", { style:"position:fixed;left:-20000px;top:0;background:#fff" });
  const paper = paperEl(); paper.style.boxShadow = "none"; host.append(paper); document.body.append(host);
  try {
    if (document.fonts?.ready) await document.fonts.ready;
    const w = fitPaper(paper, pg);
    const cw = pg.w - 2 * PDF_M, chMax = pg.h - 2 * PDF_M;
    const scale = Math.min(2.5, Math.max(1.3, cw / 25.4 * 200 / w));          // about 200 dpi on paper
    const canvas = await window.html2canvas(paper, { scale, backgroundColor:"#ffffff", logging:false, windowWidth: Math.max(innerWidth, w + 40) });
    const pdf = new window.jspdf.jsPDF({ unit:"mm", format: pg.size, orientation: pg.orient === "l" ? "landscape" : "portrait", compress:true });
    if (S.ex.fit){
      const k = Math.min(cw / canvas.width, chMax / canvas.height);
      const iw = canvas.width * k, ih = canvas.height * k;
      pdf.addImage(canvas.toDataURL("image/jpeg", 0.92), "JPEG", PDF_M + (cw - iw) / 2, PDF_M, iw, ih);
      return pdf.output("blob");
    }
    const rs = canvas.width / paper.offsetWidth, top0 = paper.getBoundingClientRect().top;
    const breaks = [...paper.querySelectorAll(".pp-sec, tbody tr, .pp-foot")].map(el => Math.round((el.getBoundingClientRect().top - top0) * rs));
    const pxPerMm = canvas.width / cw, pageH = chMax * pxPerMm;
    const slices = []; let y = 0;
    while (y < canvas.height - 2){
      const end = y + pageH;
      if (end >= canvas.height){ slices.push([y, canvas.height]); break; }
      const cand = breaks.filter(b => b > y + 40 && b <= end);
      const cut = cand.length ? Math.max(...cand) : Math.floor(end);
      slices.push([y, cut]); y = cut;
    }
    slices.forEach(([a, b], i) => {
      if (i) pdf.addPage();
      const c = document.createElement("canvas"); c.width = canvas.width; c.height = b - a;
      const cx = c.getContext("2d"); cx.fillStyle = "#fff"; cx.fillRect(0, 0, c.width, c.height);
      cx.drawImage(canvas, 0, a, canvas.width, b - a, 0, 0, canvas.width, b - a);
      pdf.addImage(c.toDataURL("image/jpeg", 0.92), "JPEG", PDF_M, PDF_M, cw, (b - a) / pxPerMm);
      if (slices.length > 1){ pdf.setFontSize(8); pdf.setTextColor(120); pdf.text(`${i + 1} / ${slices.length}`, pg.w - PDF_M, pg.h - 3, { align:"right" }); }
    });
    return pdf.output("blob");
  } finally { host.remove(); }
}
// Fallback when the PDF libraries cannot be loaded: the browser's own "save as PDF".
function printSheet(){
  let root = document.getElementById("print-root");
  if (!root){ root = h("div", { id:"print-root" }); document.body.append(root); }
  const pg = pageSpec(exMembers());
  let st = document.getElementById("print-page");
  if (!st){ st = h("style", { id:"print-page" }); document.head.append(st); }
  st.textContent = `@media print{@page{size:${pg.size.toUpperCase()} ${pg.orient === "l" ? "landscape" : "portrait"};margin:${PDF_M}mm}}`;
  root.replaceChildren(paperEl());
  setTimeout(() => window.print(), 80);
}
let exBusy = false;
const exReady = () => S.ex.mids.size && (S.ex.sched || S.ex.tasks || S.ex.done || S.ex.note);
async function runExport(){
  if (!S.ex.mids.size) return toast(t("pickOne"), true);
  if (!exReady()) return toast(t("pickContent"), true);
  exBusy = true; render(true);
  const name = `${t("app")}_${S.ex.date}_${t("v_" + S.ex.period)}.pdf`;
  try { downloadBlob(await buildPdf(), name); toast(t("made", { f: name })); }
  catch (e) { console.error(e); toast(t("pdfFail"), true); printSheet(); }
  finally { exBusy = false; render(true); }
}
function exportPage(){
  const o = S.ex;
  if (!o.mids) o.mids = new Set([S.me]);
  [...o.mids].forEach(id => { if (!mById(id)) o.mids.delete(id); });
  const set = (k, v) => { o[k] = v; if (k !== "date" && k !== "mids") ls.set("gy-ex", JSON.stringify({ ...o, date: undefined, mids: undefined })); render(true); };
  const opt = (label, checked, onChange) => h("label", { class:"opt" }, h("input", { type:"checkbox", checked: checked || null, onchange: onChange }), h("span", {}, label));
  const check = (k, l) => opt(t(l), o[k], e => set(k, e.target.checked));
  const seg = (k, list) => h("div", { class:"seg full", role:"group" }, list.map(([v, l]) => h("button", { type:"button", "data-v": v, "aria-pressed": String(o[k] === v), onclick: () => set(k, v), text: t(l) })));
  const allOn = o.mids.size === members().length;
  const left = h("div", { style:"display:flex;flex-direction:column;gap:14px" },
    card(t("exPeriod"), "calendar", null, h("div", { class:"card-b" },
      seg("period", [["day","v_day"],["week","v_week"],["month","v_month"]]),
      h("div", { class:"datebar", style:"margin:0" },
        h("button", { class:"iconbtn", "aria-label": t("prev"), onclick: () => set("date", stepPeriod(o.period, o.date, -1)) }, icon("left")),
        h("span", { class:"cur", style:"flex:1", text: periodLabel(o.period, o.date) }),
        h("button", { class:"iconbtn", "aria-label": t("next"), onclick: () => set("date", stepPeriod(o.period, o.date, 1)) }, icon("right"))),
      h("div", { style:"display:flex;gap:6px" },
        h("input", { class:"in", type:"date", value: o.date, "aria-label": t("exDate"), onchange: e => e.target.value && set("date", e.target.value) }),
        h("button", { class:"btn", onclick: () => set("date", today()), text: t("todayBtn") })))),
    card(t("exMembers"), "users", members().length > 1 ? [h("button", { class:"linkbtn", onclick: () => { o.mids = new Set(allOn ? [S.me] : members().map(m => m.id)); render(true); }, text: allOn ? t("calOnlyMe") : t("calAll") })] : null,
      h("div", { class:"card-b" }, h("div", { class:"opt-list" },
        members().map(m => opt(h("span", { style:"display:inline-flex;align-items:center;gap:8px" }, avatar(m, "sm"), m.name), o.mids.has(m.id), e => { e.target.checked ? o.mids.add(m.id) : o.mids.delete(m.id); render(true); }))))),
    card(t("exContents"), "list", null, h("div", { class:"card-b" }, h("div", { class:"opt-list" },
      check("sched", "nav_schedule"), check("tasks", "inc_tasks"), check("done", "inc_done2"), check("note", "inc_note")))),
    card(t("exOptions"), "gear", null, h("div", { class:"card-b" },
      h("div", { class:"opt-list" },
        check("fit", "opt_fit"), check("detail", "opt_detail"), check("doneSched", "opt_doneSched"),
        o.period !== "day" ? check("weekend", "opt_weekend") : null, check("write", "opt_write")),
      o.period === "day" && o.sched ? h("div", { class:"field" }, h("span", { class:"lbl", text: t("exLayout") }), seg("layout", [["timeline","lay_timeline"],["list","lay_list"]])) : null,
      h("div", { class:"field" }, h("span", { class:"lbl", text: t("exOrient") }), seg("orient", [["auto","or_auto"],["p","or_p"],["l","or_l"]])))),
    h("button", { class:"btn primary lg", disabled: exBusy || null, onclick: runExport }, exBusy ? h("span", { class:"spin", style:"width:18px;height:18px" }) : icon("pdf"), exBusy ? t("generating") : t("dlPdf")));
  const right = card(t("preview"), "file", [h("span", { class:"cnt", id:"ex-info" })],
    h("div", { class:"card-b", style:"padding:0" }, h("div", { class:"preview-wrap", style:"border:0;border-radius:0 0 8px 8px" },
      exReady() ? h("div", { class:"preview-scale" }, paperEl()) : h("div", { class:"empty", text: t(o.mids.size ? "pickContent" : "pickOne") }))));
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
function setDisplay(){
  const langs = [["ja","日本語","Japanese"],["zh","中文（简体）","Chinese"],["en","English","英語"]];
  return [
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
  { const r = route(); if (r.page !== "settings") S.lastMain = r.page + (r.sub ? "/" + r.sub : ""); }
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
    if (!meta?.fromCache){ final[k] = true; if (final.team && final.tasks && final.days){ clearTimeout(timer); if (S.sync !== "local") S.sync = "synced"; setTimeout(purgeOld, 1500); } }
    render();
  };
  const onErr = e => { clearTimeout(timer); S.sync = "offline"; toast(t("s_offline") + (e?.code ? ` (${e.code})` : ""), true); render(); };
  store.watchDoc("config/team", (d, meta) => {
    S.team = d || { members: [] }; S.teamFinal = !meta?.fromCache; mark("team", meta);
    if (d && !meta?.fromCache && !d.sysAdmin && !S.readonly){ const r = (d.members || []).find(m => m.name === "倫"); if (r) write("config/team", { ...d, sysAdmin: r.id, updatedAt: Date.now() }).catch(() => {}); }
  }, onErr);
  store.watchCol("tasks", (list, meta) => { S.tasks = new Map(list.map(x => [x.id, { ...x.data, id: x.id }])); mark("tasks", meta); }, onErr);
  store.watchCol("days", (list, meta) => { S.days = new Map(list.map(x => [x.id, x.data])); mark("days", meta); }, onErr);
  setInterval(() => { if (final.tasks && S.sync !== "offline") purgeOld(); }, 3600000);
  setInterval(() => { if (route().page !== "export") render(); }, 60000);   // keep "now" line and relative dates fresh
}
boot();
})();
