(() => {
"use strict";
/* 現場工程表 — core: helpers, state, i18n, holidays
   Data (all paths are prefixed "kt" so the app can share a backend with other apps):
     ktconfig/project   {name, period:{start,end}, company, sections:{month:{goals,legend,near,events,duty,remarks,list}, week:{…}}, updatedAt, updatedBy}
     ktconfig/team      {members:[{id,name,role:'admin'|'editor'}]}
     ktconfig/security  {salt, hash, iter}                     (PBKDF2-SHA256 of the edit key)
     ktconfig/bottom    {order:[keys], rows:[{id,name,lines:[label…],flag:bool}], h:{events,witness:min px}}   (下部の欄: order + custom rows)
     ktconfig/rv_{rowId} {v:{"YYYY-MM-DD":[line values]}}      (custom row values)
     ktconfig/holidays  {jp:true, sat:true, sun:true, custom:[{id,start,end,name,type:'off'|'work'}]}
     ktconfig/near      {days:{'YYYY-MM-DD':true}}             (近接作業の有無)
     ktareas/{id}       {name, parent|null, order, note, minLanes}
     ktvendors/{id}     {name, color, style, thick, cap, textColor, contact, order}
     kttrades/{id}      {name, color, style, thick, cap, order}
     kttasks/{id}       {area, name, sub, trade, vendor, start, end, kind:'work'|'ms', important, note, qty, done,
                         color?, style?, thick?, cap?, createdBy, createdAt, updatedBy, updatedAt}
     ktevents/{id}      {start, end, name, color}
     ktduty/{id}        {start, end, person, vendor, hazards:[3], measures:[3]}
     ktmonths/{YYYY-MM} {goals:[3], wire, note}                 (月間目標・点検色)
     ktnotes/{id}       {date, fx, area, ly, text, color}       (批注: sticky note pinned to a day + row)
     ktwit/{id}         {date, time:"HH:MM", place, text, kind:""|"remote"|"nexco"}   (立会一覧: one entry per attendance)
     ktmarks/{id}       {color, text, cells:{"area|day":true}}   (セルの色分け: one doc per meaning)   */
const VERSION = "1.0.0";
const I18N = window.KT_I18N;
const LOCALE = { ja:"ja-JP", zh:"zh-CN", en:"en-US" };
const COL = { areas:"ktareas", vendors:"ktvendors", trades:"kttrades", tasks:"kttasks", events:"ktevents", duty:"ktduty", months:"ktmonths", config:"ktconfig", notes:"ktnotes", marks:"ktmarks", witness:"ktwit" };
const PALETTE = ["#0aa3e0","#7b3fa0","#2fae4e","#f5b800","#c58ce8","#e8590c","#d7262b","#1f4e9c","#00a8b0","#8d6e63","#ec4899","#1f2328"];
const STYLES = ["line","dashed","dotted","double"];          // 作業の線種（色は業者で決まる）
const STYLES_ALL = ["line","dashed","dotted","double","bar","outline","hatch"];
const CAPS = ["dot","none","arrow","diamond","bar"];

/* ---------- helpers ---------- */
/* ローカル版 (single HTML): logo / icon are inlined, data lives in a shared file */
const KTC = window.KT_CONFIG || {};
const IS_FILE = false;   // single Azure edition (no file/Dropbox store)
const LOGO = window.KT_LOGO || "logo.png", APP_ICON = window.KT_ICON || "icon.svg";
const ls = {
  get(k, d){ try{ const v = localStorage.getItem(k); return v == null ? d : v; }catch{ return d; } },
  set(k, v){ try{ localStorage.setItem(k, v); }catch{} },
  del(k){ try{ localStorage.removeItem(k); }catch{} },
};
function h(tag, props, ...kids){
  const el = document.createElement(tag);
  if (props) for (const [k, v] of Object.entries(props)){
    if (v == null || v === false) continue;
    if (k === "class") el.className = v;
    else if (k === "text") el.textContent = v;
    else if (k === "html") el.innerHTML = v;
    else if (k.startsWith("on") && typeof v === "function") el.addEventListener(k.slice(2), v);
    else if (k === "style") el.style.cssText = v;
    else if (k === "value") el.value = v;
    else if (k === "checked" || k === "disabled" || k === "selected") el[k] = !!v;
    else el.setAttribute(k, v === true ? "" : v);
  }
  for (const c of kids.flat(9)){
    if (c == null || c === false) continue;
    el.append(c.nodeType ? c : document.createTextNode(String(c)));
  }
  return el;
}
const ICONS = {
  cloud:'<path d="M7 18.5h10.5a4 4 0 0 0 .6-7.95A6 6 0 0 0 6.6 9.2 4.7 4.7 0 0 0 7 18.5z"/>',
  install:'<rect x="6" y="2.5" width="12" height="19" rx="2.5"/><path d="M12 7v7M9 11.2l3 3 3-3M10.5 18.5h3"/>',
  plus:'<path d="M12 5v14M5 12h14"/>',
  sticky:'<path d="M4.5 4.5h15v9.5l-5.5 5.5h-9.5z"/><path d="M14 19.5V14h5.5"/><path d="M8 9h8M8 12h4.5"/>',
  hand:'<path d="M8 12.5V6.2a1.5 1.5 0 0 1 3 0V11M11 10.5V4.7a1.5 1.5 0 0 1 3 0V11M14 10.8V6.2a1.5 1.5 0 0 1 3 0v6.3M8 12.5V10a1.5 1.5 0 0 0-3 0v3.6c0 4.1 2.8 7.4 6.8 7.4h.7c3.1 0 5.5-2.5 5.5-5.6V12.5"/>',
  check:'<path d="M5 12.5l4.5 4.5L19 7.5"/>',
  left:'<path d="M15 18l-6-6 6-6"/>', right:'<path d="M9 18l6-6-6-6"/>',
  up:'<path d="M6 15l6-6 6 6"/>', down:'<path d="M6 9l6 6 6-6"/>',
  calendar:'<rect x="3.5" y="5" width="17" height="15.5" rx="2"/><path d="M3.5 10h17M8 3v4M16 3v4"/>',
  gantt:'<path d="M4 4v16h16"/><path d="M7 8h6M10 12h8M8 16h5" stroke-width="2.6"/>',
  filter:'<path d="M4 5h16l-6 7.5V19l-4 1.5v-8z"/>',
  search:'<circle cx="11" cy="11" r="6.5"/><path d="M20 20l-4.2-4.2"/>',
  folder:'<path d="M3.5 6.5A1.5 1.5 0 0 1 5 5h4.2l2 2.2H19a1.5 1.5 0 0 1 1.5 1.5v8.8A1.5 1.5 0 0 1 19 19H5a1.5 1.5 0 0 1-1.5-1.5z"/>',
  download:'<path d="M12 4v11M7 10.5l5 5 5-5M5 20h14"/>',
  upload:'<path d="M12 16V5M7 9.5l5-5 5 5M5 20h14"/>',
  printer:'<path d="M7 9V3.5h10V9"/><rect x="3.5" y="9" width="17" height="8" rx="1.5"/><path d="M7 14h10v6.5H7z"/>',
  xls:'<path d="M14 3H6.5A1.5 1.5 0 0 0 5 4.5v15A1.5 1.5 0 0 0 6.5 21h11a1.5 1.5 0 0 0 1.5-1.5V8z"/><path d="M14 3v5h5M9 12l5 5M14 12l-5 5"/>',
  pdf:'<path d="M14 3H6.5A1.5 1.5 0 0 0 5 4.5v15A1.5 1.5 0 0 0 6.5 21h11a1.5 1.5 0 0 0 1.5-1.5V8z"/><path d="M14 3v5h5M8.5 17v-4h1.5a1.2 1.2 0 0 1 0 2.4H8.5M13 13v4h1a2 2 0 0 0 0-4z"/>',
  gear:'<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/>',
  x:'<path d="M6 6l12 12M18 6L6 18"/>',
  copy:'<rect x="9" y="9" width="11" height="11" rx="2"/><path d="M5 15V5a2 2 0 0 1 2-2h8"/>',
  trash:'<path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3"/>',
  edit:'<path d="M4 20h4L19 9l-4-4L4 16z"/><path d="M13.5 6.5l4 4"/>',
  lock:'<rect x="5" y="10.5" width="14" height="10" rx="2"/><path d="M8 10.5V7.5a4 4 0 0 1 8 0v3"/>',
  unlock:'<rect x="5" y="10.5" width="14" height="10" rx="2"/><path d="M8 10.5V7.5a4 4 0 0 1 7.7-1.5"/>',
  eye:'<path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12z"/><circle cx="12" cy="12" r="3"/>',
  user:'<circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/>',
  users:'<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20a6.5 6.5 0 0 1 13 0"/><path d="M16 4.5a3.5 3.5 0 0 1 0 7M21.5 20a6.5 6.5 0 0 0-4-6"/>',
  globe:'<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c2.5 2.6 3.8 5.6 3.8 9s-1.3 6.4-3.8 9c-2.5-2.6-3.8-5.6-3.8-9S9.5 5.6 12 3z"/>',
  help:'<circle cx="12" cy="12" r="9"/><path d="M9.2 9.3a2.9 2.9 0 0 1 5.6.9c0 1.9-2.8 2.5-2.8 4.1M12 17.6h.01"/>',
  info:'<circle cx="12" cy="12" r="9"/><path d="M12 11v5M12 8h.01"/>',
  alert:'<path d="M12 3.5l9.5 16.5h-19z"/><path d="M12 10v4.5M12 17.5h.01"/>',
  shield:'<path d="M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6z"/>',
  key:'<circle cx="8" cy="15" r="4"/><path d="M11 12l9-9M16 7l3 3M14 9l2 2"/>',
  refresh:'<path d="M20 11a8 8 0 0 0-14.3-4.9L4 8M4 4v4h4M4 13a8 8 0 0 0 14.3 4.9L20 16M20 20v-4h-4"/>',
  layers:'<path d="M12 3l9 5-9 5-9-5z"/><path d="M3 13l9 5 9-5"/>',
  truck:'<path d="M3 6h11v10H3zM14 10h4l3 3v3h-7"/><circle cx="7" cy="17.5" r="1.8"/><circle cx="17" cy="17.5" r="1.8"/>',
  tool:'<path d="M14.5 6.5a4 4 0 0 0 5 5L12 19a2.1 2.1 0 0 1-3-3z"/><path d="M14.5 6.5L17 4l3 3-2.5 2.5"/>',
  sun:'<circle cx="12" cy="12" r="4"/><path d="M12 2.5v2M12 19.5v2M2.5 12h2M19.5 12h2M5.2 5.2l1.4 1.4M17.4 17.4l1.4 1.4M5.2 18.8l1.4-1.4M17.4 6.6l1.4-1.4"/>',
  flag:'<path d="M5 21V4M5 4h11l-2 4 2 4H5"/>',
  pin:'<path d="M12 21s-6-5.6-6-11a6 6 0 0 1 12 0c0 5.4-6 11-6 11z"/><circle cx="12" cy="10" r="2.2"/>',
  note:'<path d="M5 4h14v16H5z"/><path d="M8.5 9h7M8.5 13h7M8.5 17h4"/>',
  list:'<path d="M9 6h11M9 12h11M9 18h11"/><circle cx="4.5" cy="6" r="1"/><circle cx="4.5" cy="12" r="1"/><circle cx="4.5" cy="18" r="1"/>',
  link:'<path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1"/><path d="M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1"/>',
  db:'<ellipse cx="12" cy="6" rx="7.5" ry="3"/><path d="M4.5 6v12c0 1.7 3.4 3 7.5 3s7.5-1.3 7.5-3V6M4.5 12c0 1.7 3.4 3 7.5 3s7.5-1.3 7.5-3"/>',
  clock:'<circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/>',
  palette:'<path d="M12 3a9 9 0 1 0 0 18c1.2 0 1.8-.8 1.8-1.7 0-1.3-1-1.6-1-2.8 0-1 .8-1.6 1.8-1.6H17a4 4 0 0 0 4-4C21 6.4 17 3 12 3z"/><circle cx="7.5" cy="11" r="1.2"/><circle cx="10" cy="7" r="1.2"/><circle cx="14.5" cy="7" r="1.2"/>',
  menu:'<path d="M4 6h16M4 12h16M4 18h16"/>',
  drag:'<circle cx="9" cy="6" r="1.2"/><circle cx="15" cy="6" r="1.2"/><circle cx="9" cy="12" r="1.2"/><circle cx="15" cy="12" r="1.2"/><circle cx="9" cy="18" r="1.2"/><circle cx="15" cy="18" r="1.2"/>',
  zoomin:'<circle cx="11" cy="11" r="6.5"/><path d="M20 20l-4.2-4.2M8 11h6M11 8v6"/>',
  zoomout:'<circle cx="11" cy="11" r="6.5"/><path d="M20 20l-4.2-4.2M8 11h6"/>',
  undo:'<path d="M9 14L4 9l5-5"/><path d="M4 9h10.5a5.5 5.5 0 010 11H11"/>',
  redo:'<path d="M15 14l5-5-5-5"/><path d="M20 9H9.5a5.5 5.5 0 000 11H13"/>',
  qr:'<rect x="4" y="4" width="6" height="6" rx="1"/><rect x="14" y="4" width="6" height="6" rx="1"/><rect x="4" y="14" width="6" height="6" rx="1"/><path d="M14 14h2v2h-2zM18 18h2v2h-2zM14 18h2M18 14h2"/>',
  bolt:'<path d="M13 3L5 13.5h6L10 21l8-10.5h-6z"/>',
  more:'<circle cx="5.5" cy="12" r="1.3"/><circle cx="12" cy="12" r="1.3"/><circle cx="18.5" cy="12" r="1.3"/>',
  paste:'<rect x="6" y="5" width="12" height="16" rx="2"/><path d="M9 5V3.5h6V5M9.5 11h5M9.5 15h5"/>',
  phone:'<rect x="7" y="3" width="10" height="18" rx="2"/><path d="M11 18h2"/>',
  bars:'<rect x="4" y="6" width="11" height="4" rx="1"/><rect x="8" y="14" width="12" height="4" rx="1"/>',
  lines:'<path d="M4 8h11M9 16h11"/><circle cx="4" cy="8" r="1.5"/><circle cx="15" cy="8" r="1.5"/><circle cx="9" cy="16" r="1.5"/><circle cx="20" cy="16" r="1.5"/>',
  swap:'<path d="M7 4L4 7l3 3M4 7h13M17 20l3-3-3-3M20 17H7"/>',
};
const icon = (n, cls) => { const s = document.createElementNS("http://www.w3.org/2000/svg","svg"); s.setAttribute("viewBox","0 0 24 24"); s.setAttribute("class","icon"+(cls?" "+cls:"")); s.setAttribute("aria-hidden","true"); s.innerHTML = ICONS[n] || ""; return s; };

const pad = n => String(n).padStart(2,"0");
const ymd = d => `${d.getFullYear()}-${pad(d.getMonth()+1)}-${pad(d.getDate())}`;
const parseD = s => { const [y,m,d] = String(s).split("-").map(Number); return new Date(y, (m||1)-1, d||1); };
const addDays = (s, n) => { const d = parseD(s); d.setDate(d.getDate()+n); return ymd(d); };
const today = () => ymd(new Date());
const diffDays = (a, b) => Math.round((parseD(a) - parseD(b)) / 864e5);
const dow = s => parseD(s).getDay();
const rid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
const ym = s => s.slice(0, 7);
const monthStart = m => m + "-01";
const monthEnd = m => { const d = parseD(m + "-01"); d.setMonth(d.getMonth()+1); d.setDate(0); return ymd(d); };
const addMonths = (m, n) => { const d = parseD(m + "-01"); d.setMonth(d.getMonth()+n); return ymd(d).slice(0,7); };
const mondayOf = s => addDays(s, -((dow(s) + 6) % 7));
const daysBetween = (a, b) => { const out = []; for (let d = a; d <= b; d = addDays(d, 1)) out.push(d); return out; };
const isValidDate = s => /^\d{4}-\d{2}-\d{2}$/.test(s || "") && !isNaN(parseD(s));
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&":"&amp;", "<":"&lt;", ">":"&gt;", '"':"&quot;", "'":"&#39;" }[c]));
function hexToRgb(hex){ const m = /^#?([0-9a-f]{6})$/i.exec(hex || ""); if (!m) return [91,102,117]; const n = parseInt(m[1], 16); return [n >> 16, (n >> 8) & 255, n & 255]; }
function contrastText(hex){ const [r,g,b] = hexToRgb(hex); return (0.299*r + 0.587*g + 0.114*b) > 160 ? "#1c2430" : "#ffffff"; }
/* on dark screens, near-black line colours (e.g. 鉄筋・検査) are lifted to light grey so they stay visible; exports keep the real colour */
function isDarkUI(){ const a = document.documentElement.getAttribute("data-theme"); return a ? a === "dark" : matchMedia("(prefers-color-scheme: dark)").matches; }
function scrC(hex){ if (!hex || !isDarkUI()) return hex; try { const [r,g,b] = hexToRgb(hex); return (0.299*r + 0.587*g + 0.114*b) < 64 ? "#c9d1d9" : hex; } catch { return hex; } }
function rgba(hex, a){ const [r,g,b] = hexToRgb(hex); return `rgba(${r},${g},${b},${a})`; }
function debounce(fn, ms){ let tm; return (...a) => { clearTimeout(tm); tm = setTimeout(() => fn(...a), ms); }; }
function loadScript(src){
  return new Promise((res, rej) => {
    if ([...document.scripts].some(s => s.src === src && s.dataset.ok)) return res();
    const s = document.createElement("script"); s.src = src; s.async = true;
    s.onload = () => { s.dataset.ok = "1"; res(); }; s.onerror = () => rej(new Error("load " + src));
    document.head.append(s);
  });
}
function download(blob, name){
  const u = URL.createObjectURL(blob); const a = h("a", { href:u, download:name }); document.body.append(a); a.click();
  setTimeout(() => { URL.revokeObjectURL(u); a.remove(); }, 1500);
}

/* ---------- state ---------- */
const S = {
  lang: (() => { const s = ls.get("kt-lang"); return s && I18N[s] ? s : "ja"; })(),
  theme: ls.get("kt-theme", "light"),
  view: ls.get("kt-view", "month"),
  month: ym(today()),
  weekStart: mondayOf(today()),
  weekSpan: Number(ls.get("kt-wspan", "2")) || 2,
  density: ls.get("kt-density", "normal"),
  fit: ls.get("kt-fit", "1") === "1",
  flt: (() => { try { const f = JSON.parse(ls.get("kt-flt", "{}")); return { vendors:new Set(f.vendors||[]), trades:new Set(f.trades||[]), areas:new Set(f.areas||[]), q:f.q||"", mode:f.mode||"dim" }; } catch { return { vendors:new Set(), trades:new Set(), areas:new Set(), q:"", mode:"dim" }; } })(),
  showFilter: false,
  auth: null,
  D: { areas:new Map(), vendors:new Map(), trades:new Map(), tasks:new Map(), events:new Map(), duty:new Map(), months:new Map(), notes:new Map(), marks:new Map(), witness:new Map(),
       project:null, team:null, security:null, holidays:null, near:null, bottom:null, rv:new Map() },
  got: {}, loaded: false,
  sync: "connecting", pending: 0,
  drag: null, portal: null,
  barMode: ls.get("kt-barmode", "line") === "bar" ? "bar" : "line",   // 線状 / 柱状（端末ごと）
  quick: ls.get("kt-quick", "1") === "1",                            // 簡易追加モード
  clip: null, sel: null, flash: null,
  showNotes: ls.get("kt-notes", "1") === "1",                       // 批注の表示（端末ごと）
  read: false,                                                       // 閲覧モード（編集できる人も一時的に閲覧専用・手のひらで移動）
  placing: null,                                                     // 批注を置く場所を選択中
  paint: null,                                                       // 色を付けるセルを選択中 (mark id)
};
const saveFlt = () => ls.set("kt-flt", JSON.stringify({ vendors:[...S.flt.vendors], trades:[...S.flt.trades], areas:[...S.flt.areas], q:S.flt.q, mode:S.flt.mode }));
const t = (k, vars) => { let s = (I18N[S.lang][k] ?? I18N.ja[k] ?? k); if (vars) for (const [a,b] of Object.entries(vars)) s = s.split("{"+a+"}").join(b); return s; };
const L = () => LOCALE[S.lang];
const WD = () => I18N[S.lang].wd;   // ["日","月",...]
function fmtMD(s){ const d = parseD(s); return S.lang === "en" ? d.toLocaleDateString("en-US", { month:"short", day:"numeric" }) : `${d.getMonth()+1}/${d.getDate()}`; }
function fmtYMD(s){ const d = parseD(s); return S.lang === "en" ? d.toLocaleDateString("en-US", { year:"numeric", month:"short", day:"numeric" }) : `${d.getFullYear()}/${d.getMonth()+1}/${d.getDate()}`; }
function fmtMonth(m){ const d = parseD(m + "-01"); return S.lang === "en" ? d.toLocaleDateString("en-US", { year:"numeric", month:"long" }) : t("ymFmt", { y:d.getFullYear(), m:d.getMonth()+1 }); }
function fmtTime(ts){ if (!ts) return ""; const d = new Date(ts); return `${fmtYMD(ymd(d))} ${pad(d.getHours())}:${pad(d.getMinutes())}`; }
function relTime(ts){
  if (!ts) return ""; const s = Math.round((Date.now() - ts) / 1000);
  if (s < 60) return t("justNow"); if (s < 3600) return t("minAgo", { n: Math.floor(s/60) });
  if (s < 86400) return t("hrAgo", { n: Math.floor(s/3600) }); return fmtTime(ts);
}

/* ---------- roles ---------- */
const members = () => S.D.team?.members || [];
const memberById = id => members().find(m => m.id === id);
/* phones are for reading only: no editing, a reduced screen */
const isPhone = () => matchMedia("(max-width:680px), (pointer:coarse) and (max-height:500px)").matches;
const hasEdit = () => !!S.auth && S.portal == null && store?.mode !== "readonly" && !isPhone();
const canEdit = () => hasEdit() && !S.read;
const isAdmin = () => canEdit() && memberById(S.auth.mid)?.role === "admin";
const meName = () => memberById(S.auth?.mid)?.name || S.auth?.name || "";

/* ---------- Japanese public holidays (computed, 2000–2099) ---------- */
const HOL = {
  gantan:["元日","元旦","New Year's Day"], seijin:["成人の日","成人节","Coming of Age Day"], kenkoku:["建国記念の日","建国纪念日","National Foundation Day"],
  tenno:["天皇誕生日","天皇诞辰","Emperor's Birthday"], shunbun:["春分の日","春分","Vernal Equinox Day"], showa:["昭和の日","昭和之日","Showa Day"],
  kenpo:["憲法記念日","宪法纪念日","Constitution Day"], midori:["みどりの日","绿之日","Greenery Day"], kodomo:["こどもの日","儿童节","Children's Day"],
  umi:["海の日","海之日","Marine Day"], yama:["山の日","山之日","Mountain Day"], keiro:["敬老の日","敬老节","Respect for the Aged Day"],
  shubun:["秋分の日","秋分","Autumnal Equinox Day"], sports:["スポーツの日","体育节","Sports Day"], bunka:["文化の日","文化节","Culture Day"],
  kinro:["勤労感謝の日","勤劳感谢日","Labor Thanksgiving Day"], furikae:["振替休日","调休","Substitute Holiday"], kokumin:["国民の休日","国民休息日","Citizens' Holiday"],
};
const holName = k => HOL[k] ? HOL[k][{ ja:0, zh:1, en:2 }[S.lang]] : k;
const jpCache = new Map();
function jpHolidays(y){
  if (jpCache.has(y)) return jpCache.get(y);
  const m = new Map();
  const add = (mo, d, k) => m.set(`${y}-${pad(mo)}-${pad(d)}`, k);
  const nthMon = (mo, n) => { const f = new Date(y, mo-1, 1).getDay(); return 1 + ((8 - f) % 7) + (n - 1) * 7; };
  const base = y - 1980, leap = Math.floor(base / 4);
  add(1,1,"gantan"); add(1,nthMon(1,2),"seijin"); add(2,11,"kenkoku"); if (y >= 2020) add(2,23,"tenno");
  add(3, Math.floor(20.8431 + 0.242194*base - leap), "shunbun"); add(4,29,"showa"); add(5,3,"kenpo"); add(5,4,"midori"); add(5,5,"kodomo");
  add(7, nthMon(7,3), "umi"); if (y >= 2016) add(8,11,"yama"); add(9, nthMon(9,3), "keiro");
  add(9, Math.floor(23.2488 + 0.242194*base - leap), "shubun"); add(10, nthMon(10,2), "sports"); add(11,3,"bunka"); add(11,23,"kinro");
  for (const k of [...m.keys()]){ const mid = addDays(k, 1); if (m.has(addDays(k, 2)) && !m.has(mid) && dow(mid) !== 0) m.set(mid, "kokumin"); }
  for (const k of [...m.keys()].sort()){ if (dow(k) === 0){ let d = addDays(k, 1); while (m.has(d)) d = addDays(d, 1); m.set(d, "furikae"); } }
  jpCache.set(y, m); return m;
}
let dayCache = new Map();
const resetDayCache = () => { dayCache = new Map(); };
/* {off, kind:'sat'|'sun'|'hol'|'custom'|'work'|'', name} */
function dayInfo(s){
  if (dayCache.has(s)) return dayCache.get(s);
  const cfg = S.D.holidays || {};
  const w = dow(s); let r = { off:false, kind:"", name:"" };
  if (w === 6 && cfg.sat !== false) r = { off:true, kind:"sat", name:"" };
  if (w === 0 && cfg.sun !== false) r = { off:true, kind:"sun", name:"" };
  if (cfg.jp !== false){ const k = jpHolidays(+s.slice(0,4)).get(s); if (k) r = { off:true, kind:"hol", name: holName(k) }; }
  for (const c of cfg.custom || []){
    if (c.start && s >= c.start && s <= (c.end || c.start)){
      r = c.type === "work" ? { off:false, kind:"work", name:c.name || t("workday") } : { off:true, kind:"custom", name:c.name || t("holiday") };
    }
  }
  dayCache.set(s, r); return r;
}
const workdays = (a, b) => daysBetween(a, b).filter(d => !dayInfo(d).off).length;

/* ---------- stores: Azure (this site's /api) / Claude db / local preview ---------- */
let store = null;
function remoteStore(db){
  const q = new Map();
  const queue = (p, fn) => { const prev = q.get(p) || Promise.resolve(); const next = prev.catch(()=>{}).then(fn); q.set(p, next); return next; };
  const retry = async fn => { try { return await fn(); } catch (e) { if (e && e.code === "unavailable"){ await new Promise(r => setTimeout(r, 500 + Math.random()*700)); return fn(); } throw e; } };
  return {
    mode: "remote", label: "Claude",
    watchCol: (name, cb, err) => db.collection(name).onSnapshot(s => cb(s.docs.map(d => ({ id:d.id, data:d.data() })), s.metadata), err),
    watchDoc: (path, cb, err) => db.doc(path).onSnapshot(s => cb(s.exists ? s.data() : null, s.metadata), err),
    set: (p, d) => queue(p, () => retry(() => db.doc(p).set(d))),
    del: p => queue(p, () => retry(() => db.doc(p).delete())),
    refresh: async () => {},
  };
}
function localStore(){
  const KEY = "kotei-local-v1";
  let data = {}; const load = () => { try { data = JSON.parse(localStorage.getItem(KEY) || "{}"); } catch { data = {}; } }; load();
  const subs = new Set(); const meta = { fromCache:false };
  const save = () => { try { localStorage.setItem(KEY, JSON.stringify(data)); } catch {} };
  const emit = () => subs.forEach(f => f());
  addEventListener("storage", e => { if (e.key === KEY){ load(); emit(); } });
  const clone = o => JSON.parse(JSON.stringify(o));
  return {
    mode: "local", label: "local",
    watchCol(name, cb){ const f = () => cb(Object.keys(data).filter(k => k.split("/").length === 2 && k.startsWith(name + "/")).map(k => ({ id:k.split("/")[1], data:clone(data[k]) })), meta); subs.add(f); setTimeout(f); return () => subs.delete(f); },
    watchDoc(path, cb){ const f = () => cb(data[path] ? clone(data[path]) : null, meta); subs.add(f); setTimeout(f); return () => subs.delete(f); },
    async set(p, d){ data[p] = clone(d); save(); emit(); },
    async del(p){ delete data[p]; save(); emit(); },
    async refresh(){ load(); emit(); },
  };
}

/* Azure: the page talks straight to Azure Table Storage with a SAS token (no server in between,
   so nothing has to wake up). One table row per document path:
     PartitionKey "kt", RowKey base64url(path), path, d0..dN (JSON text in 30000-char chunks), deleted
   Table's own Timestamp (server clock) orders the changes: the page polls for rows newer than the
   last one it saw, deletions stay as tombstone rows so every page notices them. */
function tableApi(cfg){
  const T = cfg.table || {};
  const base = String(T.url || "").replace(/\/+$/, ""), name = T.name || "ktdocs", sas = String(T.sas || "").replace(/^\?/, "");
  const CHUNK = 30000, MAXCH = 30;
  const rk = p => btoa(String.fromCharCode(...new TextEncoder().encode(p))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  const H = { Accept: "application/json;odata=nometadata", "x-ms-version": "2019-02-02", DataServiceVersion: "3.0;NetFx", MaxDataServiceVersion: "3.0;NetFx" };
  async function call(method, path, query, body, extra){
    const url = `${base}/${path}?${query ? query + "&" : ""}${sas}`;
    let r;
    try { r = await fetch(url, { method, cache:"no-store", headers: { ...H, ...(body ? { "Content-Type":"application/json" } : {}), ...(extra || {}) }, body: body ? JSON.stringify(body) : undefined }); }
    catch (e0){ const e = new Error(String(e0?.message || e0)); e.code = "network"; e.url = `${base}/${path}`; throw e; }
    if (!r.ok){
      const txt = await r.text().catch(() => "");
      const e = new Error("HTTP " + r.status); e.status = r.status; e.url = `${base}/${path}`; e.body = txt.slice(0, 300);
      e.code = (/"code"\s*:\s*"([^"]+)"/.exec(txt) || [])[1] || ("http_" + r.status); throw e;
    }
    return r;
  }
  const ms = t => Date.parse(String(t || "").replace(/(\.\d{3})\d+/, "$1")) || 0;   // Timestamp has 7 decimals; keep 3 for every browser
  const tsOf = r => { const m = /datetime'([^']+)'/.exec(decodeURIComponent(r.headers.get("ETag") || "")); return m ? ms(m[1]) || Date.now() : Date.now(); };
  return {
    /* since 0: every live row; otherwise rows changed at/after since (server ms), deletions included */
    async list(since){
      const filter = since > 0 ? `PartitionKey eq 'kt' and Timestamp ge datetime'${new Date(since).toISOString()}'` : `PartitionKey eq 'kt' and deleted eq false`;
      const items = []; let np = "", nr = "", now = 0;
      do {
        let q = "$filter=" + encodeURIComponent(filter);
        if (np) q += "&NextPartitionKey=" + encodeURIComponent(np) + "&NextRowKey=" + encodeURIComponent(nr);
        const r = await call("GET", `${name}()`, q);
        if (!now) now = Date.parse(r.headers.get("Date") || "") || 0;
        const j = await r.json();
        for (const e of j.value || []){
          if (typeof e.path !== "string") continue;
          const at = ms(e.Timestamp);
          if (e.deleted){ items.push({ path: e.path, at, deleted: true }); continue; }
          let s = ""; for (let n = 0; e["d" + n] != null; n++) s += e["d" + n];
          let data = null; try { data = s ? JSON.parse(s) : null; } catch { continue; }
          items.push({ path: e.path, at, data });
        }
        np = r.headers.get("x-ms-continuation-NextPartitionKey") || ""; nr = r.headers.get("x-ms-continuation-NextRowKey") || "";
      } while (np);
      const newest = items.reduce((m, x) => Math.max(m, x.at), 0);
      return { items, now: Math.max(now - 2000, newest) };   // Date header has whole seconds only
    },
    async put(path, data, deleted){
      const key = rk(path);
      const row = { PartitionKey: "kt", RowKey: key, path, deleted: !!deleted };
      if (!deleted){
        const s = JSON.stringify(data ?? null);
        if (s.length > CHUNK * MAXCH){ const e = new Error("document too large"); e.code = "too_large"; throw e; }
        for (let i = 0, n = 0; i < s.length || n === 0; i += CHUNK, n++) row["d" + n] = s.slice(i, i + CHUNK);
      }
      // PUT without If-Match = insert or replace (columns not sent, e.g. old extra chunks, are dropped)
      return tsOf(await call("PUT", `${name}(PartitionKey='kt',RowKey='${key}')`, "", row));
    },
  };
}
function azureStore(cfg){
  const T = tableApi(cfg);
  const cache = new Map(), at = new Map(), subs = new Set(), errSubs = new Set();
  let loaded = false, since = 0, running = null, lastFull = 0;
  const meta = () => ({ fromCache: !loaded });
  const emit = () => subs.forEach(f => { try { f(); } catch (e) { console.error(e); } });
  function apply(it){
    if (!it || typeof it.path !== "string") return false;
    const cur = at.get(it.path);
    if (cur != null && cur >= it.at) return false;
    at.set(it.path, it.at);
    if (it.deleted){ if (!cache.has(it.path)) return false; cache.delete(it.path); }
    else cache.set(it.path, it.data);
    return true;
  }
  async function full(){
    const j = await T.list(0);
    cache.clear(); at.clear();
    j.items.forEach(apply);
    since = j.now || 0; loaded = true; lastFull = Date.now();
  }
  async function delta(){
    const j = await T.list(Math.max(1, since - 5000));   // small look-back; apply() skips what we already have
    let changed = false;
    j.items.forEach(it => { if (apply(it)) changed = true; });
    if (j.now > since) since = j.now;
    return changed;
  }
  function sync(forceFull){
    if (running) return running;
    running = (async () => {
      if (!loaded || forceFull || Date.now() - lastFull > 300000){ await full(); emit(); }
      else if (await delta()) emit();
      setSync("synced");
    })().catch(e => { console.error(e); setSync("offline"); if (!loaded) errSubs.forEach(f => f(e)); })
       .finally(() => { running = null; });
    return running;
  }
  sync(true);
  setInterval(() => { if (document.visibilityState === "visible" && !S.drag) sync(); }, cfg.pollMs || 4000);
  document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") sync(); });
  addEventListener("online", () => sync(true));
  const listCol = name => [...cache.keys()].filter(k => k.startsWith(name + "/") && k.split("/").length === 2).map(k => ({ id: k.split("/")[1], data: cache.get(k) }));
  const mark = (p, t) => at.set(p, Math.max(at.get(p) || 0, t));
  return {
    mode: "remote", label: "Azure Table",
    watchCol(name, cb, err){ const f = () => loaded && cb(listCol(name), meta()); subs.add(f); if (err) errSubs.add(err); if (loaded) setTimeout(f); return () => subs.delete(f); },
    watchDoc(path, cb, err){ const f = () => loaded && cb(cache.has(path) ? cache.get(path) : null, meta()); subs.add(f); if (err) errSubs.add(err); if (loaded) setTimeout(f); return () => subs.delete(f); },
    async set(p, d){
      const had = cache.has(p), prev = cache.get(p);
      cache.set(p, d); emit();
      try { mark(p, await T.put(p, d, false)); }
      catch (e) { had ? cache.set(p, prev) : cache.delete(p); emit(); throw e; }
    },
    async del(p){
      const had = cache.has(p), prev = cache.get(p);
      cache.delete(p); emit();
      try { mark(p, await T.put(p, null, true)); }
      catch (e) { if (had){ cache.set(p, prev); emit(); } throw e; }
    },
    /* many writes at once (restore): 8 at a time, then everything is reloaded */
    async bulk(sets, dels, onProgress){
      const ops = [...sets.map(([path, data]) => [path, data, false]), ...dels.map(path => [path, null, true])];
      let i = 0, done = 0;
      const worker = async () => { while (i < ops.length){ const [p, d, x] = ops[i++]; await T.put(p, d, x); onProgress?.(++done, ops.length); } };
      await Promise.all(Array.from({ length: Math.min(8, ops.length) }, worker));
      await sync(true);
    },
    refresh: () => sync(true),
  };
}

function setSync(s){ if (S.sync !== s){ S.sync = s; renderSync(); } }
/* ---------- undo / redo ----------
   MIRROR keeps the last known server copy of every doc, so each write can remember
   what it replaced. Writes made within 700 ms form one step. */
const MIRROR = new Map();
const H = { undo:[], redo:[], last:0, busy:false };
const KEY_OF = Object.fromEntries(Object.entries(COL).map(([k, v]) => [v, k]));
const noHist = path => S.settingUp || path === `${COL.config}/security` || path === `${COL.config}/team`;
const clone = o => o == null ? undefined : JSON.parse(JSON.stringify(o));
function mirrorCol(col, rows){
  bkDirty();
  for (const k of [...MIRROR.keys()]) if (k.startsWith(col + "/")) MIRROR.delete(k);
  for (const r of rows) MIRROR.set(`${col}/${r.id}`, clone(r.data));
}
function record(path, after){
  const before = clone(MIRROR.get(path));
  if (after === undefined) MIRROR.delete(path); else MIRROR.set(path, clone(after));
  if (H.busy || noHist(path)) return;
  const now = Date.now(), top = H.undo[H.undo.length - 1];
  if (top && now - H.last < 700){ if (!top.some(e => e.path === path)) top.push({ path, before }); }
  else { H.undo.push([{ path, before }]); if (H.undo.length > 80) H.undo.shift(); }
  H.last = now; H.redo.length = 0; renderHist();
}
function applyLocal(path, data){
  const [col, id] = path.split("/"), k = KEY_OF[col];
  if (!k) return;
  if (k === "config"){ if (["project","team","security","holidays","near","bottom"].includes(id)){ S.D[id] = data || null; resetDayCache(); } else if (id.startsWith("rv_")){ if (data) S.D.rv.set(id.slice(3), data); else S.D.rv.delete(id.slice(3)); } return; }
  if (data === undefined) S.D[k].delete(id);
  else S.D[k].set(id, k === "months" ? data : { ...data, id });
}
async function stepHist(from, to){
  if (H.busy || !from.length || !canEdit()) return;
  const group = from.pop(), back = [];
  H.busy = true;
  try {
    for (const e of [...group].reverse()){
      back.push({ path: e.path, before: clone(MIRROR.get(e.path)) });
      applyLocal(e.path, clone(e.before));
    }
    render();
    for (const e of [...group].reverse()){
      if (e.before === undefined){ MIRROR.delete(e.path); await remove(e.path); }
      else { MIRROR.set(e.path, clone(e.before)); await write(e.path, e.before); }
    }
    to.push(back);
    toast(t(from === H.undo ? "undone" : "redone"));
  } catch { from.push(group); }
  finally { H.busy = false; H.last = 0; renderHist(); }
}
const undo = () => stepHist(H.undo, H.redo);
const redo = () => stepHist(H.redo, H.undo);
function renderHist(){
  const u = $(".hist-undo"), r = $(".hist-redo");
  if (u) u.disabled = !H.undo.length; if (r) r.disabled = !H.redo.length;
}
document.addEventListener("keydown", e => {
  if (!(e.metaKey || e.ctrlKey) || e.altKey) return;
  const k = e.key.toLowerCase();
  if (k !== "z" && k !== "y") return;
  const el = document.activeElement;
  if (el && (el.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName))) return;
  if (document.querySelector(".overlay") || S.drag || S.portal !== null) return;
  e.preventDefault();
  if (k === "y" || e.shiftKey) redo(); else undo();
});

async function write(path, doc){
  if (!canEdit()){ toast(t("readOnlyMsg"), true); throw new Error("readonly"); }
  if (!H.busy) record(path, doc);
  S.pending++; renderSync();
  try { await store.set(path, doc); }
  catch (e) { toast(t("errSave"), true); throw e; }
  finally { S.pending--; renderSync(); }
}
async function remove(path){
  if (!canEdit()){ toast(t("readOnlyMsg"), true); throw new Error("readonly"); }
  if (!H.busy) record(path, undefined);
  S.pending++; renderSync();
  try { await store.del(path); }
  catch (e) { toast(t("errSave"), true); throw e; }
  finally { S.pending--; renderSync(); }
}
const stamp = (d, isNew) => {
  const o = { ...d, updatedAt: Date.now(), updatedBy: meName() };
  if (isNew){ o.createdAt = o.updatedAt; o.createdBy = o.updatedBy; }
  delete o.id; return o;
};
const saveDoc = (col, id, d, isNew) => write(`${col}/${id}`, stamp(d, isNew));
const delDoc = (col, id) => remove(`${col}/${id}`);

/* ---------- security key: PBKDF2-SHA256 ---------- */
const b64 = buf => btoa(String.fromCharCode(...new Uint8Array(buf)));
/* pure-JS PBKDF2-HMAC-SHA256 for non-secure contexts (plain http), same result as WebCrypto */
function pbkdf2js(passBytes, saltBytes, iter){
  const K = new Uint32Array([0x428a2f98,0x71374491,0xb5c0fbcf,0xe9b5dba5,0x3956c25b,0x59f111f1,0x923f82a4,0xab1c5ed5,0xd807aa98,0x12835b01,0x243185be,0x550c7dc3,0x72be5d74,0x80deb1fe,0x9bdc06a7,0xc19bf174,0xe49b69c1,0xefbe4786,0x0fc19dc6,0x240ca1cc,0x2de92c6f,0x4a7484aa,0x5cb0a9dc,0x76f988da,0x983e5152,0xa831c66d,0xb00327c8,0xbf597fc7,0xc6e00bf3,0xd5a79147,0x06ca6351,0x14292967,0x27b70a85,0x2e1b2138,0x4d2c6dfc,0x53380d13,0x650a7354,0x766a0abb,0x81c2c92e,0x92722c85,0xa2bfe8a1,0xa81a664b,0xc24b8b70,0xc76c51a3,0xd192e819,0xd6990624,0xf40e3585,0x106aa070,0x19a4c116,0x1e376c08,0x2748774c,0x34b0bcb5,0x391c0cb3,0x4ed8aa4a,0x5b9cca4f,0x682e6ff3,0x748f82ee,0x78a5636f,0x84c87814,0x8cc70208,0x90befffa,0xa4506ceb,0xbef9a3f7,0xc67178f2]);
  const IV = [0x6a09e667,0xbb67ae85,0x3c6ef372,0xa54ff53a,0x510e527f,0x9b05688c,0x1f83d9ab,0x5be0cd19];
  const W = new Uint32Array(64);
  const rot = (x, n) => (x >>> n) | (x << (32 - n));
  function compress(st, blk){            // st: Uint32Array(8), blk: Uint32Array(16)
    for (let i = 0; i < 16; i++) W[i] = blk[i];
    for (let i = 16; i < 64; i++){ const a = W[i-15], b = W[i-2]; W[i] = (W[i-16] + (rot(a,7) ^ rot(a,18) ^ (a >>> 3)) + W[i-7] + (rot(b,17) ^ rot(b,19) ^ (b >>> 10))) | 0; }
    let [a,b,c,d,e,f,g,hh] = st;
    for (let i = 0; i < 64; i++){
      const t1 = (hh + (rot(e,6) ^ rot(e,11) ^ rot(e,25)) + ((e & f) ^ (~e & g)) + K[i] + W[i]) | 0;
      const t2 = ((rot(a,2) ^ rot(a,13) ^ rot(a,22)) + ((a & b) ^ (a & c) ^ (b & c))) | 0;
      hh = g; g = f; f = e; e = (d + t1) | 0; d = c; c = b; b = a; a = (t1 + t2) | 0;
    }
    st[0]+=a; st[1]+=b; st[2]+=c; st[3]+=d; st[4]+=e; st[5]+=f; st[6]+=g; st[7]+=hh;
  }
  function sha(bytes){
    const st = new Uint32Array(IV), l = bytes.length, n = ((l + 9 + 63) >> 6) << 6, buf = new Uint8Array(n);
    buf.set(bytes); buf[l] = 0x80; const bits = l * 8; buf[n-4] = bits >>> 24; buf[n-3] = bits >>> 16; buf[n-2] = bits >>> 8; buf[n-1] = bits;
    const blk = new Uint32Array(16);
    for (let o = 0; o < n; o += 64){ for (let i = 0; i < 16; i++) blk[i] = (buf[o+4*i] << 24) | (buf[o+4*i+1] << 16) | (buf[o+4*i+2] << 8) | buf[o+4*i+3]; compress(st, blk); }
    return st;
  }
  const key = passBytes.length > 64 ? words2bytes(sha(passBytes)) : passBytes;
  const k = new Uint8Array(64); k.set(key);
  const ipad = new Uint32Array(IV), opad = new Uint32Array(IV), b1 = new Uint32Array(16), b2 = new Uint32Array(16);
  for (let i = 0; i < 16; i++){ const w = (k[4*i] << 24) | (k[4*i+1] << 16) | (k[4*i+2] << 8) | k[4*i+3]; b1[i] = w ^ 0x36363636; b2[i] = w ^ 0x5c5c5c5c; }
  compress(ipad, b1); compress(opad, b2);
  function words2bytes(ws){ const o = new Uint8Array(ws.length * 4); ws.forEach((w, i) => { o[4*i] = w >>> 24; o[4*i+1] = w >>> 16; o[4*i+2] = w >>> 8; o[4*i+3] = w; }); return o; }
  function hmac32(msgWords){              // HMAC of a 32-byte message (fast path, used for iterations)
    const s = new Uint32Array(ipad), blk = new Uint32Array(16);
    blk.set(msgWords); blk[8] = 0x80000000; blk[15] = (64 + 32) * 8; compress(s, blk);
    const s2 = new Uint32Array(opad); const b = new Uint32Array(16); b.set(s); b[8] = 0x80000000; b[15] = (64 + 32) * 8; compress(s2, b);
    return s2;
  }
  function hmacAny(msg){                  // general HMAC for the first round (salt || INT(1))
    const inner = new Uint8Array(64 + msg.length); inner.set(k.map(x => x ^ 0x36)); inner.set(msg, 64);
    const ih = words2bytes(sha(inner)); const outer = new Uint8Array(96); outer.set(k.map(x => x ^ 0x5c)); outer.set(ih, 64);
    return sha(outer);
  }
  const first = new Uint8Array(saltBytes.length + 4); first.set(saltBytes); first[first.length-1] = 1;
  let u = hmacAny(first); const out = new Uint32Array(u);
  for (let i = 1; i < iter; i++){ u = hmac32(u); for (let j = 0; j < 8; j++) out[j] ^= u[j]; }
  return words2bytes(out).buffer;
}
async function deriveKey(pass, salt, iter){
  const enc = new TextEncoder();
  if (!window.crypto?.subtle) return b64(pbkdf2js(enc.encode(pass), enc.encode(salt), iter));
  const k = await crypto.subtle.importKey("raw", enc.encode(pass), "PBKDF2", false, ["deriveBits"]);
  const bits = await crypto.subtle.deriveBits({ name:"PBKDF2", hash:"SHA-256", salt: enc.encode(salt), iterations: iter }, k, 256);
  return b64(bits);
}
async function makeSecurity(pass){
  const salt = b64(crypto.getRandomValues(new Uint8Array(16))), iter = 150000;
  return { salt, iter, hash: await deriveKey(pass, salt, iter), updatedAt: Date.now() };
}
async function checkKey(pass){
  const sec = S.D.security; if (!sec) return false;
  return (await deriveKey(pass, sec.salt, sec.iter || 150000)) === sec.hash;
}
function restoreAuth(){
  try {
    const a = JSON.parse(ls.get("kt-auth", "null")) || S.auth;
    if (a && S.D.security && a.h === S.D.security.hash && (memberById(a.mid))) S.auth = a; else S.auth = null;
  } catch { S.auth = null; }
}
function setAuth(mid){
  const m = memberById(mid);
  S.auth = { mid, name: m?.name || "", h: S.D.security.hash };
  ls.set("kt-auth", JSON.stringify(S.auth));
}
function logout(){ S.auth = null; ls.del("kt-auth"); render(); toast(t("lockedMsg")); }

/* ---------- local folder backup (Chrome / Edge on a PC) ----------
   The user picks a folder once. While the page is open, every change is copied there
   (a few seconds later):
     kotei-hyo-latest.json                 always the newest copy
     history/kotei-hyo-YYYY-MM-DD-HH00.json  the first copy made in each hour, never overwritten
                                           (so a mistake can't replace older copies), newest 300 kept
     history/kotei-hyo-before-restore-….json   what was there just before each restore
   Any of these files (or a downloaded backup, or a data file of the older Dropbox edition)
   can be restored. Restoring replaces all schedule data; the security key is never touched. */
const BK_LATEST = "kotei-hyo-latest.json", BK_DIR = "history", BK_KEEP = 300, BK_HIST_RE = /^kotei-hyo-\d{4}-\d\d-\d\d-\d{4}\.json$/;
const BK = { h: null, state: "off", name: "", last: +ls.get("kt-bk-last", 0) || 0, err: "", tm: 0, busy: false, sig: "" };
const bkSupported = () => typeof window.showDirectoryPicker === "function" && window.isSecureContext;
function bkDb(){ return new Promise((res, rej) => { const r = indexedDB.open("kotei-hyo-backup", 1); r.onupgradeneeded = () => r.result.createObjectStore("kv"); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); }); }
async function bkGet(k){ try { const db = await bkDb(); return await new Promise(res => { const q = db.transaction("kv").objectStore("kv").get(k); q.onsuccess = () => res(q.result); q.onerror = () => res(undefined); }); } catch { return undefined; } }
async function bkPut(k, v){ try { const db = await bkDb(); await new Promise(res => { const tx = db.transaction("kv", "readwrite"); tx.objectStore("kv").put(v, k); tx.oncomplete = res; tx.onerror = res; }); } catch (e){ console.warn("backup handle not stored", e); } }
const bkRefresh = () => { try { if (document.activeElement?.closest?.(".s-card") && document.activeElement.tagName === "BUTTON") document.activeElement.blur(); refreshSettings(); } catch {} const b = $(".bk-badge"); if (b) b.replaceWith(bkBadge() || h("span", { class:"bk-badge", hidden:true })); };

async function bkInit(){
  if (!bkSupported()){ BK.state = "unsupported"; return; }
  const hd = await bkGet("dir");
  if (!hd){ BK.state = "off"; bkRefresh(); return; }
  BK.h = hd; BK.name = hd.name;
  let p = "prompt"; try { p = await hd.queryPermission({ mode:"readwrite" }); } catch {}
  BK.state = p === "granted" ? "on" : "need";
  bkRefresh();
  if (BK.state === "on") bkDirty();
}
function bkDirty(){
  if (BK.state !== "on" || !S.loaded) return;
  clearTimeout(BK.tm); BK.tm = setTimeout(() => bkSave(false), 8000);
}
addEventListener("pagehide", () => { if (BK.state === "on" && BK.tm){ clearTimeout(BK.tm); bkSave(false); } });

/* everything the server has, as last seen (MIRROR), without the security key */
function bkSnapshot(){
  const docs = {};
  for (const [p, d] of [...MIRROR.entries()].sort((a, b) => a[0] < b[0] ? -1 : 1)){
    if (p === `${COL.config}/security` || d === undefined) continue;
    docs[p] = d;
  }
  return { app:"kotei-hyo", format:3, version: VERSION, savedAt: new Date().toISOString(), savedBy: meName() || "", project: S.D.project?.name || "", docs };
}
async function bkWrite(dir, name, text){
  const fh = await dir.getFileHandle(name, { create:true });
  const w = await fh.createWritable(); await w.write(new Blob([text], { type:"application/json" })); await w.close();
}
async function bkSave(manual){
  clearTimeout(BK.tm); BK.tm = 0;
  if (!BK.h || BK.busy || !S.loaded) return;
  if (BK.state !== "on"){ if (manual) await bkReconnect(); if (BK.state !== "on") return; }
  const snap = bkSnapshot(), sig = JSON.stringify(snap.docs);
  if (!manual && sig === BK.sig) return;
  BK.busy = true;
  try {
    const text = JSON.stringify(snap, null, 1);
    await bkWrite(BK.h, BK_LATEST, text);
    const hist = await BK.h.getDirectoryHandle(BK_DIR, { create:true });
    const hn = `kotei-hyo-${today()}-${pad(new Date().getHours())}00.json`;
    let exists = true; try { await hist.getFileHandle(hn); } catch { exists = false; }
    if (!exists){
      await bkWrite(hist, hn, text);
      const old = []; for await (const [n, e] of hist.entries()) if (e.kind === "file" && BK_HIST_RE.test(n)) old.push(n);
      old.sort().reverse().slice(BK_KEEP).forEach(n => hist.removeEntry(n).catch(() => {}));
    }
    BK.sig = sig; BK.last = Date.now(); BK.err = ""; ls.set("kt-bk-last", String(BK.last));
    if (manual) toast(t("bkSaved", { name: BK.name }));
  } catch (e){
    console.warn("backup", e);
    if (e?.name === "NotAllowedError" || e?.name === "SecurityError") BK.state = "need";
    else if (e?.name === "NotFoundError"){ BK.state = "off"; BK.h = null; bkPut("dir", null); }
    BK.err = String(e?.message || e);
    if (manual) toast(t("bkFail"), true);
  } finally { BK.busy = false; bkRefresh(); }
}
async function bkPick(){
  let hd;
  try { hd = await window.showDirectoryPicker({ id:"kotei-hyo-backup", mode:"readwrite" }); }
  catch (e){ if (e?.name !== "AbortError") toast(t("bkFail"), true); return; }
  BK.h = hd; BK.name = hd.name; BK.state = "on"; BK.sig = "";
  await bkPut("dir", hd);
  await bkSave(true);
}
async function bkReconnect(){
  if (!BK.h) return bkPick();
  try { BK.state = (await BK.h.requestPermission({ mode:"readwrite" })) === "granted" ? "on" : "need"; }
  catch { BK.state = "need"; }
  bkRefresh(); if (BK.state === "on") bkDirty();
}
async function bkStop(){
  if (!await confirmBox(t("bkStopQ", { name: BK.name }), t("bkStop"))) return;
  clearTimeout(BK.tm); BK.h = null; BK.name = ""; BK.state = "off"; BK.sig = "";
  await bkPut("dir", null); bkRefresh();
}
/* the appbar shows a small warning while the folder needs one click to reconnect */
function bkBadge(){
  if (BK.state !== "need" || !S.auth) return null;
  return h("button", { class:"icon-btn bk-badge hide-xs", title: t("bkNeed", { name: BK.name }), "aria-label": t("bkNeed", { name: BK.name }), onclick: bkReconnect }, icon("folder"), h("i"));
}

/* ---------- restore ---------- */
const BK_PATH_RE = /^kt[a-z]+\/[^/]+$/;
function bkParse(text){
  const j = JSON.parse(text);
  if (!j || j.app !== "kotei-hyo" || !j.docs || typeof j.docs !== "object") throw new Error("format");
  const docs = {};
  for (const [p, v] of Object.entries(j.docs)){
    if (!BK_PATH_RE.test(p) || p === `${COL.config}/security` || v == null) continue;
    if (j.format === 2 || (typeof v.t === "number" && ("d" in v || v.x))){ if (!v.x && v.d != null) docs[p] = v.d; }   // older Dropbox edition data file
    else docs[p] = v;
  }
  return { docs, savedAt: j.savedAt || j.at || "", savedBy: j.savedBy || "" };
}
function bkCounts(docs){
  const n = {};
  for (const p of Object.keys(docs)){ const k = KEY_OF[p.split("/")[0]]; if (k) n[k] = (n[k] || 0) + 1; }
  return ["tasks","areas","vendors","trades","events","duty","notes","marks","witness"].filter(k => n[k]).map(k => `${t("cnt_" + k)} ${n[k]}`).join(" · ");
}
async function bkRestore(b, label){
  if (!isAdmin()){ toast(t("readOnlyMsg"), true); return; }
  if (!Object.keys(b.docs).length){ toast(t("importErr"), true); return; }
  const when = b.savedAt ? fmtTime(Date.parse(b.savedAt)) : label;
  if (!await confirmBox(t("bkRestoreQ", { when, by: b.savedBy || "—", what: bkCounts(b.docs) }), t("bkRestore"), true)) return;
  if (BK.state === "on"){
    try { const hist = await BK.h.getDirectoryHandle(BK_DIR, { create:true }); await bkWrite(hist, `kotei-hyo-before-restore-${today()}-${Date.now().toString(36)}.json`, JSON.stringify(bkSnapshot(), null, 1)); }
    catch (e){ console.warn("pre-restore copy", e); }
  }
  const sets = Object.entries(b.docs);
  const dels = [...MIRROR.keys()].filter(p => !(p in b.docs) && p !== `${COL.config}/security` && BK_PATH_RE.test(p));
  const close = modal({ title: t("bkRestore"), icon:"refresh", cls:"sm", body: h("p", { class:"confirm-msg bk-prog", text: t("bkRestoring", { a: 0, b: sets.length + dels.length }) }) });
  const prog = (a, n) => { const el = $(".bk-prog"); if (el) el.textContent = t("bkRestoring", { a, b: n }); };
  S.pending++; renderSync(); H.busy = true;
  try {
    if (store.bulk) await store.bulk(sets, dels, prog);
    else {
      let i = 0; const n = sets.length + dels.length;
      for (const [p, d] of sets){ await write(p, d); prog(++i, n); }
      for (const p of dels){ await remove(p); prog(++i, n); }
    }
    H.undo.length = 0; H.redo.length = 0;
    toast(t("bkRestored"));
  } catch (e){ console.error(e); toast(t("bkRestoreErr"), true); }
  finally { H.busy = false; S.pending--; renderSync(); renderHist(); close(); render(); }
}
async function bkRestoreFile(file){
  if (!file) return;
  let b; try { b = bkParse(await file.text()); } catch (e){ console.error(e); toast(t("importErr"), true); return; }
  await bkRestore(b, file.name);
}
async function bkList(){
  const out = [];
  const add = async (dir, sub) => { for await (const [n, e] of dir.entries()) if (e.kind === "file" && /^kotei-hyo-.*\.json$/i.test(n)){ const f = await e.getFile(); out.push({ name: (sub ? sub + "/" : "") + n, f, m: f.lastModified, size: f.size }); } };
  await add(BK.h, "");
  try { await add(await BK.h.getDirectoryHandle(BK_DIR), BK_DIR); } catch {}
  return out.sort((a, b) => b.m - a.m);
}
async function bkOpenList(){
  if (BK.state !== "on"){ await bkReconnect(); if (BK.state !== "on") return; }
  let list; try { list = await bkList(); } catch (e){ console.error(e); toast(t("bkFail"), true); return; }
  const close = modal({ title: t("bkPickTitle"), icon:"folder", body: h("div", { class:"bk-list" },
    h("p", { class:"muted small", text: t("bkPickLead", { name: BK.name }) }),
    list.length ? list.map(x => h("button", { class:"bk-item", onclick: async () => { close(); await bkRestoreFile(x.f); } },
      icon(/before-restore/.test(x.name) ? "undo" : /latest/.test(x.name) ? "clock" : "calendar"),
      h("span", { class:"bk-n", text: x.name }), h("small", { class:"muted num", text: `${fmtTime(x.m)} · ${Math.max(1, Math.round(x.size / 1024))} KB` })))
    : h("p", { class:"muted", text: t("bkNone") })),
    foot: [h("button", { class:"btn ghost", onclick: () => close() }, t("close"))] });
}

/* settings → data: the folder card */
function bkCard(){
  const admin = isAdmin(), st = BK.state;
  const kids = [h("p", { class:"muted small", text: t("bkLead") })];
  if (st === "unsupported") kids.push(h("div", { class:"fs-off" }, icon("info"), h("span", { text: t("bkUnsupported") })));
  else if (st === "off") kids.push(h("div", { class:"btn-row" }, h("button", { class:"btn primary", onclick: bkPick }, icon("folder"), t("bkPick"))));
  else {
    kids.push(h("dl", { class:"kv" },
      h("dt", { text: t("fsFolder") }), h("dd", {}, h("b", { text: BK.name }), " ", h("span", { class:"bk-st " + st, text: t(st === "on" ? "bkOn" : "bkNeedShort") })),
      h("dt", { text: t("bkLast") }), h("dd", { class:"num", text: BK.last ? fmtTime(BK.last) : "—" }),
      BK.err ? h("dt", { text: t("status") }) : null, BK.err ? h("dd", { class:"danger-t", text: BK.err }) : null));
    kids.push(h("div", { class:"btn-row" },
      st === "need" ? h("button", { class:"btn primary", onclick: bkReconnect }, icon("refresh"), t("bkReconnect")) : h("button", { class:"btn", onclick: () => bkSave(true) }, icon("download"), t("bkNow")),
      admin ? h("button", { class:"btn", onclick: bkOpenList }, icon("undo"), t("bkRestoreFrom")) : null,
      h("button", { class:"btn ghost", onclick: bkPick }, t("fsChange")),
      h("button", { class:"btn ghost", onclick: bkStop }, t("bkStop"))));
    kids.push(h("p", { class:"muted small", text: t("bkHow") }));
  }
  return card(t("bkTitle"), "folder", ...kids);
}

/* ---------- add to home screen / desktop ----------
   online: real PWA install (Chrome/Edge/Android prompt, or platform steps for iOS / Mac Safari)
   local (file://): browsers can't install a file page, so offer a desktop shortcut file instead */
let installEvt = null;
addEventListener("beforeinstallprompt", e => { e.preventDefault(); installEvt = e; });
addEventListener("appinstalled", () => { installEvt = null; toast(t("instDone")); });
const UA = navigator.userAgent;
const isIOS = () => /iPad|iPhone|iPod/.test(UA) || (!/Android/.test(UA) && navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
const isStandalone = () => navigator.standalone === true || ["standalone", "window-controls-overlay", "minimal-ui"].some(m => matchMedia(`(display-mode: ${m})`).matches);
function instPlatform(){
  if (/Android/.test(UA)) return "Android";
  if (isIOS()) return "IOS";
  if (/Edg\//.test(UA)) return "Edge";
  if (/Chrome\//.test(UA) && !/OPR\//.test(UA)) return "Chrome";
  if (/Macintosh/.test(UA) && /Safari\//.test(UA)) return "MacSafari";
  return "";
}
function installBtn(cls = ""){
  if (isStandalone()) return null;
  return h("button", { class:"icon-btn inst-btn " + cls, title: t("instBtn"), "aria-label": t("instBtn"), onclick: doInstall }, icon("install"));
}
async function doInstall(){
  if (installEvt && !IS_FILE){
    const e = installEvt; installEvt = null;
    try { await e.prompt(); const r = await e.userChoice; if (r?.outcome === "dismissed") installEvt = null; } catch { openInstallHelp(); }
    return;
  }
  openInstallHelp();
}
const steps = k => h("ol", { class:"inst-steps" }, t(k).split("|").map(s => h("li", { text: s })));
function openInstallHelp(){
  const pf = instPlatform();
  let body;
  if (IS_FILE){
    const url = location.href.split("#")[0];
    const name = (t("appName") + (S.D.project?.name ? "_" + S.D.project.name : "")).replace(/[\\/:*?"<>|\s　]+/g, "").slice(0, 40);
    const winFile = () => download(new Blob([`[InternetShortcut]\r\nURL=${url}\r\n`], { type:"application/octet-stream" }), name + ".url");
    const macFile = () => download(new Blob([`<?xml version="1.0" encoding="UTF-8"?>\n<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">\n<plist version="1.0"><dict><key>URL</key><string>${url.replace(/&/g, "&amp;")}</string></dict></plist>\n`], { type:"application/octet-stream" }), name + ".webloc");
    const mac = /Macintosh/.test(UA);
    body = [
      h("p", { class:"muted", text: t("instFileLead") }),
      h("div", { class:"inst-card" }, h("b", { text: t("instFileA") }), h("p", { text: t("instFileAD") }),
        h("div", { class:"inst-btns" },
          h("button", { class:"btn " + (mac ? "ghost" : "primary"), onclick: winFile }, icon("download"), h("span", { text: t("instFileWin") })),
          h("button", { class:"btn " + (mac ? "primary" : "ghost"), onclick: macFile }, icon("download"), h("span", { text: t("instFileMac") })))),
      h("div", { class:"inst-card" }, h("b", { text: t("instFileB") }), steps("instFileChrome")),
      h("p", { class:"inst-note", text: t("instFileNote") }) ];
  } else {
    const others = ["IOS", "Android", "Chrome", "Edge", "MacSafari"].filter(k => k !== pf);
    body = [
      h("p", { class:"muted", text: t("instLead") }),
      pf ? h("div", { class:"inst-card main" }, h("b", { text: t("inst" + pf + "T") }), steps("inst" + pf)) : h("p", { class:"inst-note", text: t("instOther") }),
      h("details", { class:"inst-more" }, h("summary", { text: t("instMore") }),
        others.map(k => h("div", { class:"inst-card" }, h("b", { text: t("inst" + k + "T") }), steps("inst" + k)))) ];
  }
  modal({ title: t("instTitle"), icon:"install", cls:"sm inst", body });
}
/* the vendor page installs as its own app that opens straight onto that vendor */
let mfDefault = null, mfBlob = null;
function setPortalManifest(on){
  const link = document.querySelector('link[rel="manifest"]');
  if (!link) return;
  if (mfDefault === null) mfDefault = link.getAttribute("href");
  if (mfBlob){ URL.revokeObjectURL(mfBlob); mfBlob = null; }
  if (!on){ if (link.getAttribute("href") !== mfDefault) link.setAttribute("href", mfDefault); return; }
  const abs = p => new URL(p, location.href).href;
  const base = abs("./");
  const mf = { id: base + "#/vendor", name: `${t("appName")}（${t("vendorPortal")}）`, short_name: t("appName"), start_url: location.href, scope: base,
    display:"standalone", background_color:"#eef0f3", theme_color:"#12304d",
    icons: [{ src: abs("icon-192.png"), sizes:"192x192", type:"image/png" }, { src: abs("icon-512.png"), sizes:"512x512", type:"image/png" }, { src: abs("icon-maskable-512.png"), sizes:"512x512", type:"image/png", purpose:"maskable" }] };
  mfBlob = URL.createObjectURL(new Blob([JSON.stringify(mf)], { type:"application/manifest+json" }));
  link.setAttribute("href", mfBlob);
}

/* ---------- model helpers ---------- */
const byOrder = (a, b) => (a.order ?? 0) - (b.order ?? 0) || String(a.name).localeCompare(String(b.name), "ja");
const list = name => [...S.D[name].values()];
const vendorsSorted = () => list("vendors").sort(byOrder);
const tradesSorted = () => list("trades").sort(byOrder);
const groupsSorted = () => list("areas").filter(a => !a.parent || !S.D.areas.has(a.parent)).sort(byOrder);
const childrenOf = gid => list("areas").filter(a => a.parent === gid).sort(byOrder);
/* every schedulable row: [{group, area}] — a group with no children is its own row */
function leafRows(){
  const out = [];
  for (const g of groupsSorted()){
    const kids = childrenOf(g.id);
    if (kids.length) kids.forEach(a => out.push({ group:g, area:a })); else out.push({ group:g, area:g });
  }
  return out;
}
const areaLabel = id => { const a = S.D.areas.get(id); if (!a) return t("noArea"); const g = a.parent && S.D.areas.get(a.parent); return g ? `${g.name} / ${a.name}` : a.name; };
const vName = id => S.D.vendors.get(id)?.name || "";
const trName = id => S.D.trades.get(id)?.name || "";
/* sections shown per view (shared project setting). Old flat format {near,events,...} applies to the monthly view. */
const SEC_KEYS = ["goals","legend","near","events","witness","duty","remarks","list"];
const SEC_DEF = {
  month: { goals:true, legend:true, near:true, events:true, witness:false, duty:true, remarks:true, list:false },
  week:  { goals:false, legend:true, near:true, events:true, witness:true, duty:false, remarks:true, list:true },
};
function sections(view = S.view){
  const raw = S.D.project?.sections || {};
  const own = raw.month || raw.week ? (raw[view] || {}) : (view === "month" ? raw : {});
  return { ...SEC_DEF[view], ...own };
}
/* legacy bar-type styles map onto line patterns; the 線状/柱状 switch decides how they are drawn */
const LEGACY = { bar:"line", outline:"dotted", hatch:"dashed" };
const linePat = s => STYLES.includes(s) ? s : LEGACY[s] || "line";
const BAR_OF = { line:"bar", double:"bar", dashed:"hatch", dotted:"outline" };
const NEUTRAL = "#5b6675";
/* colour = 業者 (or a per-task override); pattern / thickness / ends = 作業 (or override) */
function styleOf(tk, mode = S.barMode){
  const v = S.D.vendors.get(tk.vendor), tr = S.D.trades.get(tk.trade) || {};
  const color = tk.color || v?.color || NEUTRAL;
  const pat = linePat(tk.style || tr.style);
  return {
    color, pattern: pat, style: mode === "bar" ? BAR_OF[pat] : pat, thick: Number(tk.thick || tr.thick || 4),
    cap: tk.cap || tr.cap || "dot", textColor: contrastText(color),
  };
}
function fltActive(){ if (isPhone()) return 0; const f = S.flt; return f.vendors.size + f.trades.size + f.areas.size + (f.q ? 1 : 0); }
function matchTask(tk){
  if (isPhone()) return true;   // phones have no filter controls: always show everything
  const f = S.flt;
  if (f.vendors.size && !f.vendors.has(tk.vendor || "_none")) return false;
  if (f.trades.size && !f.trades.has(tk.trade || "_none")) return false;
  if (f.q){
    const q = f.q.toLowerCase();
    const hay = [tk.name, tk.sub, tk.note, tk.qty, vName(tk.vendor), trName(tk.trade), tk.updatedBy].join(" ").toLowerCase();
    if (!hay.includes(q)) return false;
  }
  return true;
}
function rowVisible(r){
  const f = S.flt; if (!f.areas.size || isPhone()) return true;
  return f.areas.has(r.area.id) || f.areas.has(r.group.id);
}
/* opts: {filter:true, hideMode} → [{group, area, lanes, items:[{tk, lane, s, e, clipL, clipR, dim}]}] */
function textW(str, fs){ let w = 0; for (const ch of str){ const c = ch.codePointAt(0); w += c > 0x2e80 ? fs : c > 0x7f ? fs * .8 : fs * .58; } return w; }
function buildLayout(days, opts = {}){
  const d0 = days[0], d1 = days[days.length - 1];
  const useFilter = opts.filter !== false;
  const hide = useFilter && (opts.hideMode ?? S.flt.mode === "hide");
  const byArea = new Map();
  for (const tk of S.D.tasks.values()){
    if (!tk.start) continue;
    const end = tk.kind === "ms" ? tk.start : (tk.end && tk.end >= tk.start ? tk.end : tk.start);
    if (end < d0 || tk.start > d1) continue;
    if (opts.vendor && tk.vendor !== opts.vendor) continue;
    const m = !useFilter || matchTask(tk);
    if (!m && hide) continue;
    if (!byArea.has(tk.area)) byArea.set(tk.area, []);
    byArea.get(tk.area).push({ tk, s: tk.start < d0 ? d0 : tk.start, e: end > d1 ? d1 : end, clipL: tk.start < d0, clipR: end > d1, dim: !m });
  }
  const dIdx = new Map(days.map((d, i) => [d, i]));
  /* labels of line-type bars and milestones sit outside / beside the bar: reserve their width so text never collides */
  const occEnd = (it, si, ei) => {
    if (!opts.dw || !opts.fs) return ei;
    const tk = it.tk, st = styleOf(tk);
    const outside = tk.kind === "ms" || ["line","dashed","dotted","double"].includes(st.style);
    if (!outside) return ei;
    const tw = Math.max(textW((tk.done ? "✓ " : "") + (tk.name || "") + (tk.note ? " !" : ""), opts.fs), textW(tk.sub || "", opts.fs * .92)) + opts.fs * .8;
    const lead = tk.kind === "ms" ? opts.dw / 2 + opts.fs : opts.fs * .5;
    return Math.max(ei, si + Math.ceil((tw + lead) / opts.dw) - 1);
  };
  const rows = [];
  for (const r of leafRows()){
    if (useFilter && !rowVisible(r)) continue;
    const items = (byArea.get(r.area.id) || []).sort((a, b) => a.s < b.s ? -1 : a.s > b.s ? 1 : (b.e > a.e ? 1 : b.e < a.e ? -1 : (a.tk.createdAt || 0) - (b.tk.createdAt || 0)));
    const laneEnd = [];
    for (const it of items){
      const si = dIdx.get(it.s), ei = occEnd(it, si, dIdx.get(it.e));
      if (Number.isInteger(it.tk.lane) && it.tk.lane >= 0 && it.tk.lane < 12 && !(laneEnd[it.tk.lane] >= si)){ it.lane = it.tk.lane; }
      else { let l = 0; while (laneEnd[l] != null && laneEnd[l] >= si) l++; it.lane = l; }
      if (laneEnd[it.lane] == null || laneEnd[it.lane] < ei) laneEnd[it.lane] = ei;
    }
    const lanes = Math.max(Number(r.area.minLanes) || 1, laneEnd.length || 0, 1);
    rows.push({ ...r, items, lanes });
  }
  if (opts.vendor) return rows.filter(r => r.items.length);
  if (useFilter && hide && fltActive() && (S.flt.vendors.size || S.flt.trades.size || S.flt.q)) return rows.filter(r => r.items.length);
  return rows;
}
function eventsIn(d0, d1){ return list("events").filter(e => e.start && (e.end || e.start) >= d0 && e.start <= d1).sort((a, b) => a.start < b.start ? -1 : 1); }
/* ---- 下部の欄 (bottom rows): built-ins + user-defined rows, in a user-defined order ---- */
const BOTTOM_BUILTIN = ["near","events","witness","duty"];
const bottomRowDefs = () => (S.D.bottom?.rows || []).filter(r => r && r.id);
const bottomKey = id => "r_" + id;
function bottomOrder(){
  const defs = bottomRowDefs(), all = [...BOTTOM_BUILTIN, ...defs.map(r => bottomKey(r.id))];
  const ord = (S.D.bottom?.order || []).filter(k => all.includes(k));
  return [...ord, ...all.filter(k => !ord.includes(k))];
}
const bottomDef = key => bottomRowDefs().find(r => bottomKey(r.id) === key);
const bottomMinH = (key, def) => { const v = Number(S.D.bottom?.h?.[key]); return v > 0 ? v : def; };
const rowVal = (id, d) => S.D.rv.get(id)?.v?.[d] || null;
async function saveBottom(patch){
  const cur = S.D.bottom || {}; const next = { ...cur, ...patch }; delete next.id;
  S.D.bottom = next; render();
  try { await write(`${COL.config}/bottom`, stamp(next)); } catch {}
}
async function saveRowVals(id, v){
  const doc = { v }; S.D.rv.set(id, doc); render();
  try { await write(`${COL.config}/rv_${id}`, stamp(doc)); } catch {}
}
function witnessIn(d0, d1){ return list("witness").filter(e => e.date && e.date >= d0 && e.date <= d1).sort((a, b) => a.date < b.date ? -1 : a.date > b.date ? 1 : String(a.time || "") < String(b.time || "") ? -1 : 1); }
function dutyIn(d0, d1){ return list("duty").filter(e => e.start && (e.end || e.start) >= d0 && e.start <= d1).sort((a, b) => a.start < b.start ? -1 : 1); }
const nearOn = d => !!S.D.near?.days?.[d];

/* ---------- sample data (from the 2026年12月 月間工程表) ---------- */
function sampleData(adminName){
  const ids = {}; const id = k => (ids[k] ||= "s" + rid());
  const docs = {};
  const put = (col, k, d) => { docs[`${col}/${id(k)}`] = { ...d, createdAt: Date.now(), updatedAt: Date.now(), createdBy: adminName, updatedBy: adminName }; };
  // trades (作業): name + line style only. Colour comes from the vendor.
  const trades = [
    ["scaf","足場","line","dot"],["anc","アンカー・削孔","line","dot"],["con","コンクリート・土工","line","dot"],
    ["form","型枠","line","dot"],["mor","モルタル・炭素繊維","line","dot"],["reb","鉄筋","line","dot"],
    ["insp","検査・立会","double","bar"],["fab","製作（工場）","dashed","none"],
  ];
  trades.forEach(([k, name, style, cap], i) => put(COL.trades, "t_" + k, { name, style, thick:4, cap, order:i }));
  const vendors = [["nk","中橋商会","#2fae4e"],["bd","ボンドエンジニアリング","#7b3fa0"],["tk","高山組","#0aa3e0"],["yt","豊開発","#f5b800"],["as","淺沼組（直営）","#d7262b"]];
  vendors.forEach(([k, name, color], i) => put(COL.vendors, "v_" + k, { name, color, order:i, contact:"" }));
  const vOf = { scaf:"nk", anc:"bd", con:"tk", form:"tk", mor:"bd", reb:"yt", insp:"as", fab:"bd" };
  // areas
  const groups = [["yamada","山田高架橋",["A1","P2","P4","P5","A2","P7","A4"]],["senri","千里山高架橋",["P1"]],["kurando","蔵人高架橋",["A11'","A2","P41"]]];
  const notes = { "senri/P1":"施工期間　～2027.6.30", "kurando/A11'":"施工期間　～2026.12.31", "kurando/A2":"施工期間　～2027.3.31", "kurando/P41":"施工期間　～2025.3.31" };
  groups.forEach(([gk, gname, subs], gi) => {
    put(COL.areas, "g_" + gk, { name:gname, parent:null, order:gi, note:"" });
    subs.forEach((s, si) => put(COL.areas, `a_${gk}_${s}`, { name:s, parent:id("g_" + gk), order:si, note: notes[`${gk}/${s}`] || "", minLanes: 1 }));
  });
  const T = (gk, s, tr, name, d0, d1, extra = {}) => put(COL.tasks, "k" + Object.keys(docs).length, {
    area: id(`a_${gk}_${s}`), trade: id("t_" + tr), vendor: id("v_" + vOf[tr]), name, sub: extra.sub || "", kind: extra.ms ? "ms" : "work",
    start: `2026-12-${pad(d0)}`, end: `2026-12-${pad(d1)}`, important: !!extra.imp, note: extra.note || "", qty: extra.qty || "", done:false,
  });
  T("yamada","A1","anc","水平力分担構造",1,1); T("yamada","A1","mor","",2,4,{ sub:"無収縮モルタル" });
  T("yamada","A1","mor","脱型・シール",9,10); T("yamada","A1","insp","足場解体前検査",11,11,{ imp:1, note:"検査員立会。前日までに足場点検表を提出" });
  T("yamada","A1","scaf","足場解体",17,18,{ note:"第三者通行に注意。誘導員2名配置" });
  T("yamada","P2","fab","アンカー製作",1,4); T("yamada","P2","anc","アンカー定着・計測",7,11); T("yamada","P2","fab","落橋防止制作",21,31);
  T("yamada","P4","form","3リフト目型枠組立",8,11); T("yamada","P4","con","2リフト",1,2,{ sub:"Con打設　レイタンス" });
  T("yamada","P4","con","3リフト",11,11,{ sub:"打設段取り" }); T("yamada","P4","con","",14,15,{ sub:"Con打設　レイタンス", note:"生コン 12/14 8:00 搬入予定" });
  T("yamada","P4","form","天端型枠",16,17); T("yamada","P4","mor","無収縮型枠",21,22); T("yamada","P4","mor","無収縮モルタル打設",23,24);
  T("yamada","P4","fab","",25,31,{ sub:"養生" });
  T("yamada","P5","fab","水平力分担ブラケット制作",1,31);
  T("yamada","A2","anc","テーパーワッシャー設置",9,10); T("yamada","A2","insp","",11,11,{ sub:"足場解体前検査", imp:1 }); T("yamada","A2","scaf","足場解体",14,16);
  T("yamada","P7","reb","柱鉄筋組立",1,4,{ sub:"検査" }); T("yamada","P7","mor","中間貫通設置",8,8); T("yamada","P7","form","1リフト目型枠組立",18,21);
  T("yamada","P7","con","",21,23,{ sub:"打設準備　Con打設　レイタンス" });
  T("yamada","A4","anc","アンカー定着・計測",14,18);
  T("senri","P1","form","底板型枠組立",1,1); T("senri","P1","con","",2,4,{ sub:"段取り　FCON打設　レイタンス" });
  T("senri","P1","scaf","",7,9,{ sub:"足場組立" }); T("senri","P1","mor","組立アンカー打設",10,11); T("senri","P1","form","",10,11,{ sub:"セパアンカー打設" });
  T("senri","P1","form","",14,15); T("senri","P1","scaf","足場組替",16,16); T("senri","P1","reb","",17,18,{ sub:"柱　鉄筋組立" });
  T("senri","P1","insp","フレア抜き取り試験",21,21,{ imp:1 }); T("senri","P1","insp","超音波",22,22,{ imp:1, sub:"検査" });
  T("senri","P1","mor","鋼製排水管部埋め戻し",23,23);
  T("kurando","A11'","con","側溝復旧",7,7); T("kurando","A11'","con","側溝復旧",11,11); T("kurando","A11'","con","埋戻し・規制撤去・フェンス復旧",15,17);
  T("kurando","A2","mor","炭素繊維巻き立て柱(終点側)",1,4,{ sub:"プライマー　パテ　炭素シート　モルタル" }); T("kurando","A2","mor","",7,7,{ sub:"塗装" });
  T("kurando","A2","con","",8,11,{ sub:"埋め戻し　　　　　基礎コン" }); T("kurando","A2","form","重力式擁壁型枠",22,22); T("kurando","A2","con","",23,23,{ sub:"Con打設" });
  T("kurando","A2","con","歩道フェンス盛替え",25,25); T("kurando","A2","form","",25,25,{ sub:"脱枠" });
  T("kurando","P41","reb","",4,4,{ sub:"フェンス復旧、A5共に" }); T("kurando","P41","con","",17,18,{ sub:"砕石鋤取り" });
  put(COL.events, "e1", { start:"2026-12-22", end:"2026-12-22", name:"安全衛生協議会", color:"#1c2430" });
  const H1 = ["墜落・転落災害の防止","公衆災害の防止","重機災害"], H2 = ["墜落・転落災害","公衆災害の防止","重機災害"], M = ["足場点検の実施","悪天候時の点検実施","周囲の確認"];
  [["2026-12-01","2026-12-06","余","nk",H1],["2026-12-07","2026-12-13","中谷","bd",H1],["2026-12-14","2026-12-20","内藤","tk",H2],["2026-12-21","2026-12-27","河本","nk",H2]]
    .forEach(([s, e, p, v, hz], i) => put(COL.duty, "d" + i, { start:s, end:e, person:p, vendor:id("v_" + v), hazards:hz, measures:M }));
  docs[`${COL.months}/2026-12`] = { goals:["建設機械災害の防止","墜落・転落災害の防止","はさまれ・巻き込まれ災害の防止"], wire:"赤", note:"", updatedAt:Date.now(), updatedBy:adminName };
  return docs;
}

/* ---------- chart (DOM) ---------- */
const DENS = { compact:{ lane:32, label:11 }, normal:{ lane:40, label:12 }, comfy:{ lane:48, label:13 } };
let LG = 44, LA = 92, RM = 168;             // group col, area col, remarks col (narrowed on phones)
/* period = what the toolbar shows (one month / N weeks). window = period ± one period, rendered for endless horizontal scrolling */
function viewDays(){
  if (S.view === "week"){ const s = S.weekStart; return daysBetween(s, addDays(s, 7 * S.weekSpan - 1)); }
  return daysBetween(monthStart(S.month), monthEnd(S.month));
}
function windowDays(){
  if (S.view === "week"){ const span = 7 * S.weekSpan; return daysBetween(addDays(S.weekStart, -span), addDays(S.weekStart, 2 * span - 1)); }
  return daysBetween(monthStart(addMonths(S.month, -1)), monthEnd(addMonths(S.month, 1)));
}
function periodLabel(){
  if (S.view === "week"){ const d = viewDays(); return `${fmtYMD(d[0])} – ${fmtMD(d[d.length-1])}`; }
  return fmtMonth(S.month);
}
function shiftPeriod(n){
  if (n === 0){ S.month = ym(today()); S.weekStart = mondayOf(today()); }
  else if (S.view === "week") S.weekStart = addDays(S.weekStart, 7 * n);
  else S.month = addMonths(S.month, n);
  S.jump = n === 0 ? "today" : "start";
  if (!refreshPeriod()) render();
}
let chartEls = null;   // {wrap, dw, days, idx, laneH}
function computeDW(n, wrapW){
  const avail = wrapW - LG - LA - RM - 2;
  if (S.view === "week"){ const base = Math.max(S.weekSpan === 1 ? 120 : 64, Math.floor(avail / n)); return S.fit ? base : Math.max(base, 96); }
  return S.fit ? Math.max(26, Math.floor(avail / n)) : 44;
}
/* where the user is looking: first visible day (+ fraction) and vertical offset */
function chartAnchor(){
  const ce = chartEls; if (!ce || !ce.wrap.isConnected) return null;
  const x = ce.wrap.scrollLeft / ce.dw, i = clamp(Math.floor(x), 0, ce.days.length - 1);
  return { d: ce.days[i], f: x - i, t: ce.wrap.scrollTop };
}

function renderChart(host, opts = {}){
  const narrow = innerWidth < 680;
  const sec = opts.vendor ? { remarks:false, near:false, events:true, duty:false } : sections();
  LG = narrow ? 30 : 44; LA = narrow ? 62 : 92; RM = sec.remarks && !isPhone() ? (narrow ? 120 : 168) : 0;
  const period = viewDays(), days = windowDays(), n = days.length;
  const idx = new Map(days.map((d, i) => [d, i]));
  let wrap = host.querySelector(".chart-wrap");
  const anchor = wrap ? chartAnchor() : S.scroll;
  if (wrap) wrap.innerHTML = "";
  else {
    wrap = h("div", { class:"chart-wrap" });
    wrap.addEventListener("scroll", onChartScroll, { passive:true });
    bindTouchScroll(wrap);
    wrap.addEventListener("wheel", onChartWheel, { passive:false });
    bindPan(wrap);
    host.append(wrap);
  }
  wrap.className = "chart-wrap" + (canEdit() ? " editable" : "") + (S.read ? " reading" : "");
  const dw = computeDW(period.length, host.clientWidth || innerWidth);
  const dn = DENS[S.density] || DENS.normal, laneH = dn.lane;
  const tlW = n * dw, totalW = LG + LA + tlW + RM;
  const chart = h("div", { class:"chart" + (RM ? "" : " no-rm"), style:`width:${totalW}px;--dw:${dw}px;--lane:${laneH}px;--lfs:${dn.label}px;--tlw:${tlW}px;--lg:${LG}px;--la:${LA}px;--rm:${RM}px` });
  wrap.append(chart);
  chartEls = { wrap, dw, days, idx, laneH, vendor: opts.vendor || null, lock: true };
  pendingSwap = false; clearTimeout(settleTm);
  const tdy = today();

  /* header */
  const months = []; days.forEach((d, i) => { const m = ym(d); if (!months.length || months[months.length-1].m !== m) months.push({ m, i, n:0 }); months[months.length-1].n++; });
  const head = h("div", { class:"ch-head" },
    h("div", { class:"hc-corner" }, h("div", { class:"hc-title", text: S.view === "week" ? t("weekly") : t("monthly") }), h("div", { class:"hc-sub" }, h("span", { text: t("tradeQty") }), h("span", { text: t("monthDay") }))),
    h("div", { class:"hc-days", style:`width:${tlW}px` },
      h("div", { class:"hc-months" }, months.map(m => h("div", { class:"hc-month", style:`width:${m.n*dw}px` }, h("span", { text: fmtMonth(m.m) })))),
      h("div", { class:"hc-dnums" }, days.map(d => {
        const di = dayInfo(d), w = dow(d);
        return h("div", { class:`hc-day${di.off ? " off" : ""}${di.kind === "hol" || di.kind === "custom" ? " hol" : ""}${w === 0 ? " sun" : w === 6 ? " sat" : ""}${d === tdy ? " today" : ""}${d.endsWith("-01") ? " m1" : ""}`, title: di.name || null },
          h("b", { text: String(parseD(d).getDate()) }), h("i", { text: WD()[w] }),
          S.view === "week" && di.name ? h("em", { text: di.name }) : null);
      }))),
    RM ? h("div", { class:"hc-rm", text: t("remarks") }) : null);
  chart.append(head);

  /* body */
  const body = h("div", { class:"ch-body" });
  chart.append(body);
  const off = h("div", { class:"offlayer", style:`left:${LG + LA}px;width:${tlW}px` });
  days.forEach((d, i) => {
    const di = dayInfo(d);
    if (di.off) off.append(h("div", { class:"offcol" + (di.kind === "hol" || di.kind === "custom" ? " hol" : ""), style:`left:${i*dw}px;width:${dw}px` }));
    if (i && (S.view === "month" ? d.endsWith("-01") : dow(d) === 1)) off.append(h("div", { class:"pline", style:`left:${i*dw}px` }));
  });
  if (idx.has(tdy)) off.append(h("div", { class:"todayline", style:`left:${idx.get(tdy)*dw + dw/2}px` }));
  body.append(off);

  const rows = buildLayout(days, { dw, fs: dn.label, vendor: opts.vendor });
  if (!rows.length){
    body.append(h("div", { class:"row empty-row" }, h("div", { class:"empty-msg", style:`left:${LG}px` }, icon("layers"),
      h("span", { text: opts.vendor ? t("noTasksPeriod") : S.D.areas.size ? t("noRowsFilter") : t("noAreas") }),
      !opts.vendor && !S.D.areas.size && canEdit() ? h("button", { class:"btn sm primary", onclick: () => openSettings("areas") }, icon("plus"), t("addArea")) : null)));
  }
  const cells = markCells();
  let gi = 0;
  while (gi < rows.length){
    const g = rows[gi].group; const grows = [];
    while (gi < rows.length && rows[gi].group.id === g.id) grows.push(rows[gi++]);
    const single = grows.length === 1 && grows[0].area.id === g.id;
    body.append(h("div", { class:"grp" },
      h("div", { class:"grp-lab" + (single ? " single" : ""), title: g.name }, h("span", { text: single ? "" : g.name })),
      h("div", { class:"grp-rows" }, grows.map(r => rowEl(r, dw, laneH, idx, single, markEls(r.area.id, dw, days, cells))))));
  }
  for (const k of bottomOrder()){
    if (!sec[k]) continue;
    if (k === "near") body.append(nearRow(days, dw));
    else if (k === "events") body.append(eventsRow(days, dw, idx));
    else if (k === "witness") body.append(witnessRow(days, dw, idx));
    else if (k === "duty") body.append(dutyBlock(days, dw, idx));
    else { const def = bottomDef(k); if (def) body.append(customRow(def, days, dw)); }
  }
  if (!opts.vendor) renderNotes(body, { dw, laneH, days, idx, tlW });

  /* horizontal position: jump to the period, else keep the day the user was looking at */
  let left;
  if (S.jump || !anchor || !idx.has(anchor.d)){
    left = idx.get(period[0]) * dw;
    if (S.jump === "today" && !S.fit && idx.has(tdy)) left = Math.max(0, (idx.get(tdy) - 2) * dw);
  } else left = (idx.get(anchor.d) + anchor.f) * dw;
  S.jump = null;
  wrap.scrollLeft = left;
  if (anchor && anchor.t != null && !wrap.scrollTop) wrap.scrollTop = anchor.t;
  requestAnimationFrame(() => { if (chartEls?.wrap === wrap) chartEls.lock = false; });
}
/* endless scroll: when the middle of the view crosses into another month / week, re-centre the window there.
   On touch screens the window is only swapped once the finger is up and the momentum has stopped —
   swapping during the fling makes iOS / Android carry the momentum on and the chart runs away. */
let scrollRaf = 0, settleTm = 0, touching = false, pendingSwap = false, lastTouchScroll = 0;
const flinging = () => touching || Date.now() - lastTouchScroll < 350;
const isTouchScroll = () => touching || matchMedia("(pointer:coarse)").matches;
/* set S.month / S.weekStart from what is in the middle of the view; true if it changed */
function detectPeriod(){
  const ce = chartEls; if (!ce || !ce.wrap.isConnected) return false;
  const visDays = Math.max(1, (ce.wrap.clientWidth - LG - LA - RM) / ce.dw);
  const x = ce.wrap.scrollLeft / ce.dw;
  if (S.view === "month"){
    const m = ym(ce.days[clamp(Math.floor(x + visDays / 2), 0, ce.days.length - 1)]);
    if (m === S.month) return false;
    S.month = m;
  } else {
    const ws = mondayOf(addDays(ce.days[clamp(Math.round(x), 0, ce.days.length - 1)], 3));
    if (ws === S.weekStart) return false;
    S.weekStart = ws;
  }
  return true;
}
function onChartScroll(){
  if (!chartEls || S.drag) return;
  const touch = isTouchScroll();
  if (touch){ lastTouchScroll = Date.now(); clearTimeout(settleTm); settleTm = setTimeout(settleScroll, 180); }
  if (chartEls.lock || scrollRaf) return;
  scrollRaf = requestAnimationFrame(() => {
    scrollRaf = 0;
    if (!chartEls || chartEls.lock || S.drag || !detectPeriod()) return;
    hideTip(); closeCtx();
    if (isTouchScroll()){ pendingSwap = true; const lab = $(".period > span"); if (lab) lab.textContent = periodLabel(); }
    else refreshPeriod();
  });
}
function settleScroll(){
  if (touching){ settleTm = setTimeout(settleScroll, 180); return; }
  if (!chartEls || S.drag) return;
  if (detectPeriod() || pendingSwap){ pendingSwap = false; hideTip(); closeCtx(); refreshPeriod(); }
}
/* one continuous vertical scroll: the page moves first until the chart sits right under the
   sticky app bar, then the chart scrolls, then the page continues to the legend (and back) */
function onChartWheel(e){
  if (e.ctrlKey || e.shiftKey) return;
  let dy = e.deltaY;
  if (!dy || Math.abs(e.deltaX) > Math.abs(dy)) return;
  if (e.deltaMode === 1) dy *= 16; else if (e.deltaMode === 2) dy *= innerHeight;
  const w = e.currentTarget, r = w.getBoundingClientRect();
  const top = document.querySelector(".appbar, .p-head")?.getBoundingClientRect().bottom || 0;
  const se = document.scrollingElement, pageMax = se.scrollHeight - innerHeight;
  const page = v => { e.preventDefault(); window.scrollBy(0, v); };
  if (dy > 0 && r.top > top + 1 && scrollY < pageMax - 1) return page(Math.min(dy, r.top - top));
  if (dy < 0 && r.top < top - 1 && scrollY > 0) return page(Math.max(dy, r.top - top));
  const can = dy > 0 ? w.scrollTop < w.scrollHeight - w.clientHeight - 1 : w.scrollTop > 0;
  if (!can) page(dy);
}
function bindTouchScroll(wrap){
  wrap.addEventListener("touchstart", () => { touching = true; clearTimeout(settleTm); }, { passive:true });
  const up = () => { touching = false; clearTimeout(settleTm); settleTm = setTimeout(settleScroll, 220); };
  wrap.addEventListener("touchend", up, { passive:true });
  wrap.addEventListener("touchcancel", up, { passive:true });
  wrap.addEventListener("scrollend", () => { if (!touching){ clearTimeout(settleTm); settleScroll(); } }, { passive:true });
}
/* swap only what depends on the period (label, goals, list, chart) — the scrolling element is kept */
function refreshPeriod(){
  const host = $(".chart-host");
  if (!host || !host.querySelector(".chart-wrap")) return false;
  const lab = $(".period > span"); if (lab) lab.textContent = periodLabel();
  const pin = $(".period input"); if (pin) pin.value = S.view === "month" ? S.month : S.weekStart;
  const thisBtn = $(".nav .btn"); if (thisBtn) thisBtn.textContent = S.view === "week" ? t("thisWeek") : t("thisMonth");
  if (S.portal){ renderChart(host, { vendor: S.portal }); return true; }
  const gs = $("#goals-slot"); if (gs){ gs.innerHTML = ""; if (sections().goals) gs.append(goalsStrip()); }
  const mks = $("#marks-slot"); if (mks) mks.replaceChildren(...[marksStrip()].filter(Boolean));
  const lsl = $("#list-slot"); if (lsl){ lsl.innerHTML = ""; if (sections().list && !isPhone()) renderList(lsl); }
  renderChart(host);
  return true;
}

function rowEl(r, dw, laneH, idx, single, marks){
  const H = r.lanes * laneH + 8;
  const tl = h("div", { class:"row-tl", style:`height:${H}px`, "data-area": r.area.id });
  tl.append(...(marks || []));
  for (const it of r.items) tl.append(barEl(it, dw, laneH, idx));
  if (canEdit()) bindCreate(tl, r.area.id);
  const rowLab = h("div", { class:"row-lab" + (single ? " single" : "") },
    single ? h("span", { class:"single-g", text: r.group.name }) : h("span", { text: r.area.name }),
    canEdit() ? h("button", { class:"row-add", title: t("addTask"), "aria-label": t("addTask"), onclick: e => { e.stopPropagation(); addTask({ area: r.area.id }); } }, icon("plus")) : null);
  return h("div", { class:"row", style:`height:${H}px` }, rowLab, tl,
    RM ? h("div", { class:"row-rm", title: r.area.note || "" }, h("span", { text: r.area.note || "" })) : null);
}

function barEl(it, dw, laneH, idx){
  const tk = it.tk, st = styleOf(tk);
  const x = idx.get(it.s) * dw, w = (idx.get(it.e) - idx.get(it.s) + 1) * dw;
  const top = 4 + it.lane * laneH;
  const lineStyle = ["line","dashed","dotted","double"].includes(st.style);
  const cls = ["bar", tk.kind === "ms" ? "ms" : lineStyle ? "ln" : "bx", "st-" + st.style, it.dim ? "dim" : "", tk.done ? "done" : "", tk.important ? "imp" : "", it.clipL ? "cl" : "", it.clipR ? "cr" : "", S.flash === tk.id ? "pop" : "", S.sel === tk.id ? "sel" : ""].filter(Boolean).join(" ");
  const el = h("div", { class: cls, "data-id": tk.id, style:`left:${x}px;width:${w}px;top:${top}px;height:${laneH}px;--c:${scrC(st.color)};--t:${st.thick}px;--tc:${scrC(st.color) !== st.color ? "#1c2430" : st.textColor}` });
  const noteDot = tk.note ? h("span", { class:"nd", title: t("hasNote") }, "!") : null;
  const label = (tk.done ? "✓ " : "") + (tk.name || "");
  if (tk.kind === "ms"){
    el.append(...[h("span", { class:"dia" }), h("span", { class:"lb" }, label, noteDot), tk.sub ? h("span", { class:"sb", text: tk.sub }) : null].filter(Boolean));
  } else if (lineStyle){
    const ln = h("span", { class:"line" });
    el.append(...[h("span", { class:"lb" }, label, noteDot), ln, tk.sub ? h("span", { class:"sb", text: tk.sub }) : null].filter(Boolean));
    if (st.cap && st.cap !== "none"){
      if (!it.clipL) el.append(h("span", { class:`cap l cap-${st.cap}` }));
      if (!it.clipR) el.append(h("span", { class:`cap r cap-${st.cap}` }));
    }
  } else {
    el.append(...[h("span", { class:"box" }, h("span", { class:"lb" }, label, tk.sub ? h("small", { text: " " + tk.sub }) : null), noteDot)].filter(Boolean));
  }
  if (canEdit()){ el.append(h("span", { class:"hdl l" }), h("span", { class:"hdl r" })); }
  el.addEventListener("pointerenter", e => { if (e.pointerType === "mouse" && !S.drag) showTip(tk, e); });
  el.addEventListener("pointermove", e => { if (e.pointerType === "mouse" && !S.drag) moveTip(e); });
  el.addEventListener("pointerleave", hideTip);
  bindBar(el, tk);
  el.addEventListener("contextmenu", e => { e.preventDefault(); e.stopPropagation(); hideTip(); openCtx(e.clientX, e.clientY, barMenu(tk)); });
  return el;
}

/* ---------- tooltip ---------- */
let tipEl = null;
function showTip(tk, e){
  hideTip();
  const st = styleOf(tk);
  const end = tk.kind === "ms" ? tk.start : tk.end || tk.start;
  tipEl = h("div", { class:"tip" },
    h("div", { class:"tip-h" }, h("i", { style:`background:${st.color}` }), h("b", { text: tk.name || tk.sub || t("untitled") })),
    tk.name && tk.sub ? h("div", { class:"tip-sub", text: tk.sub }) : null,
    h("dl", {},
      h("dt", { text: t("period") }), h("dd", { text: tk.kind === "ms" ? fmtYMD(tk.start) : `${fmtMD(tk.start)} – ${fmtMD(end)}  (${t("nDays", { n: diffDays(end, tk.start) + 1 })} / ${t("nWork", { n: workdays(tk.start, end) })})` }),
      h("dt", { text: t("area") }), h("dd", { text: areaLabel(tk.area) }),
      tk.trade ? [h("dt", { text: t("trade") }), h("dd", { text: trName(tk.trade) })] : null,
      tk.vendor ? [h("dt", { text: t("vendor") }), h("dd", { text: vName(tk.vendor) })] : null,
      tk.qty ? [h("dt", { text: t("qty") }), h("dd", { text: tk.qty })] : null),
    tk.note ? h("div", { class:"tip-note" }, icon("alert"), h("span", { text: tk.note })) : null,
    tk.updatedBy ? h("div", { class:"tip-foot", text: t("editedBy", { name: tk.updatedBy, time: relTime(tk.updatedAt) }) }) : null);
  document.body.append(tipEl); moveTip(e);
}
function moveTip(e){
  if (!tipEl) return;
  const r = tipEl.getBoundingClientRect();
  let x = e.clientX + 14, y = e.clientY + 16;
  if (x + r.width > innerWidth - 8) x = e.clientX - r.width - 14;
  if (y + r.height > innerHeight - 8) y = e.clientY - r.height - 12;
  tipEl.style.transform = `translate(${Math.max(8, x)}px, ${Math.max(8, y)}px)`;
}
function hideTip(){ tipEl?.remove(); tipEl = null; }

/* ---------- drag: move / resize / create ---------- */
function dayAt(clientX){
  const tl = chartEls.wrap.querySelector(".row-tl"); if (!tl) return null;
  const x = clientX - tl.getBoundingClientRect().left;
  return chartEls.days[clamp(Math.floor(x / chartEls.dw), 0, chartEls.days.length - 1)];
}
function rowAt(clientX, clientY){
  const el = document.elementsFromPoint(clientX, clientY).find(x => x.classList?.contains("row-tl"));
  return el?.dataset.area || null;
}
function bindBar(el, tk){
  el.addEventListener("pointerdown", e => {
    if (e.button !== 0) return;
    e.stopPropagation();
    const editable = canEdit() && e.pointerType === "mouse";
    const rect = el.getBoundingClientRect();
    const mode = !editable ? "tap" : e.target.classList.contains("hdl") ? (e.target.classList.contains("l") ? "l" : "r") : "move";
    const st = { x: e.clientX, y: e.clientY, moved: false, mode, dd: 0, area: tk.area };
    const dw = chartEls.dw;
    const origL = parseFloat(el.style.left), origW = parseFloat(el.style.width), origT = parseFloat(el.style.top);
    if (editable) el.setPointerCapture(e.pointerId);
    const onMove = ev => {
      const dx = ev.clientX - st.x, dy = ev.clientY - st.y;
      if (!st.moved && Math.hypot(dx, dy) < 4) return;
      if (mode === "tap") return;
      if (!st.moved){ st.moved = true; S.drag = true; hideTip(); el.classList.add("dragging"); document.body.classList.add("dragging"); }
      st.dd = Math.round(dx / dw);
      const ms = tk.kind === "ms";
      if (mode === "move" || ms){
        el.style.left = (origL + st.dd * dw) + "px";
        el.style.top = (origT + dy) + "px";
        const a = rowAt(ev.clientX, ev.clientY); st.area = a || st.area;
        chartEls.wrap.querySelectorAll(".row-tl.drop").forEach(x => x.classList.remove("drop"));
        if (a) chartEls.wrap.querySelector(`.row-tl[data-area="${CSS.escape(a)}"]`)?.classList.add("drop");
      } else if (mode === "l"){
        const d = Math.min(st.dd, Math.round(origW / dw) - 1); st.dd = d;
        el.style.left = (origL + d * dw) + "px"; el.style.width = (origW - d * dw) + "px";
      } else {
        const d = Math.max(st.dd, 1 - Math.round(origW / dw)); st.dd = d;
        el.style.width = (origW + d * dw) + "px";
      }
      showDragHint(ev, tk, mode, st.dd);
    };
    const onUp = async ev => {
      el.removeEventListener("pointermove", onMove); el.removeEventListener("pointerup", onUp); el.removeEventListener("pointercancel", onUp);
      hideDragHint();
      chartEls?.wrap.querySelectorAll(".row-tl.drop").forEach(x => x.classList.remove("drop"));
      document.body.classList.remove("dragging");
      if (!st.moved || mode === "tap"){ S.drag = false; if (ev.type === "pointerup") openTask(tk.id); return; }
      S.drag = false;
      const end = tk.kind === "ms" ? tk.start : tk.end || tk.start;
      let ns = tk.start, ne = end;
      if (mode === "move" || tk.kind === "ms"){ ns = addDays(tk.start, st.dd); ne = addDays(end, st.dd); }
      else if (mode === "l") ns = addDays(tk.start, st.dd);
      else ne = addDays(end, st.dd);
      const area = (mode === "move" || tk.kind === "ms") ? st.area : tk.area;
      if (ns === tk.start && ne === end && area === tk.area){ render(); return; }
      const next = { ...tk, start: ns, end: ne, area }; delete next.lane;
      S.D.tasks.set(tk.id, { ...next, id: tk.id }); render();
      try { await saveDoc(COL.tasks, tk.id, next); toast(t("moved", { name: tk.name || tk.sub || "" })); } catch { render(); }
    };
    if (editable){ el.addEventListener("pointermove", onMove); el.addEventListener("pointerup", onUp); el.addEventListener("pointercancel", onUp); }
    else {
      let pressed = false;
      const lp = e.pointerType !== "mouse" ? setTimeout(() => { pressed = true; navigator.vibrate?.(12); openCtx(st.x, st.y, barMenu(tk)); }, 520) : 0;
      const mv = ev => { if (Math.hypot(ev.clientX - st.x, ev.clientY - st.y) > 8) clearTimeout(lp); };
      const up = ev => { clearTimeout(lp); el.removeEventListener("pointerup", up); el.removeEventListener("pointermove", mv); el.removeEventListener("pointercancel", up);
        if (!pressed && ev.type === "pointerup" && Math.hypot(ev.clientX - st.x, ev.clientY - st.y) < 8) openTask(tk.id); };
      el.addEventListener("pointermove", mv); el.addEventListener("pointerup", up); el.addEventListener("pointercancel", up);
    }
  });
}
let hintEl = null;
function showDragHint(ev, tk, mode, dd){
  const end = tk.kind === "ms" ? tk.start : tk.end || tk.start;
  let s = tk.start, e = end;
  if (mode === "move" || tk.kind === "ms"){ s = addDays(s, dd); e = addDays(e, dd); } else if (mode === "l") s = addDays(s, dd); else e = addDays(e, dd);
  if (!hintEl){ hintEl = h("div", { class:"drag-hint" }); document.body.append(hintEl); }
  hintEl.textContent = tk.kind === "ms" ? fmtMD(s) : `${fmtMD(s)} – ${fmtMD(e)} · ${t("nDays", { n: diffDays(e, s) + 1 })}`;
  hintEl.style.transform = `translate(${ev.clientX + 14}px, ${ev.clientY - 34}px)`;
}
function hideDragHint(){ hintEl?.remove(); hintEl = null; }
function bindCreate(tl, areaId){
  tl.addEventListener("contextmenu", e => {
    if (e.target !== tl) return;
    e.preventDefault(); const d = dayAt(e.clientX); if (d) openCtx(e.clientX, e.clientY, emptyMenu(areaId, d, noteAnchorClient(e.clientX, e.clientY)));
  });
  tl.addEventListener("dblclick", e => { if (e.target !== tl || S.paint) return; const d = dayAt(e.clientX); if (d) addTask({ area: areaId, start: d }, true); });
  tl.addEventListener("pointerdown", e => {
    if (e.button !== 0 || e.target !== tl) return;
    const d0 = dayAt(e.clientX); if (!d0) return;
    if (e.pointerType !== "mouse"){
      const sx = e.clientX, sy = e.clientY; let pressed = false;
      const lp = setTimeout(() => { pressed = true; navigator.vibrate?.(12); openCtx(sx, sy, emptyMenu(areaId, d0, noteAnchorClient(sx, sy))); }, 520);
      const mv = ev => { if (Math.hypot(ev.clientX - sx, ev.clientY - sy) > 8) clearTimeout(lp); };
      const up = ev => { clearTimeout(lp); tl.removeEventListener("pointerup", up); tl.removeEventListener("pointermove", mv); tl.removeEventListener("pointercancel", up);
        if (!pressed && !S.quick && ev.type === "pointerup" && Math.hypot(ev.clientX - sx, ev.clientY - sy) < 8) openTask(null, { area: areaId, start: d0, end: d0 }); };
      tl.addEventListener("pointermove", mv); tl.addEventListener("pointerup", up); tl.addEventListener("pointercancel", up); return;
    }
    tl.setPointerCapture(e.pointerId);
    const dw = chartEls.dw, i0 = chartEls.idx.get(d0);
    const ghost = h("div", { class:"drag-ghost", style:`left:${i0*dw}px;width:${dw}px` }); tl.append(ghost);
    let d1 = d0, moved = false;
    const onMove = ev => {
      d1 = dayAt(ev.clientX) || d1; if (d1 !== d0) moved = true;
      const a = Math.min(i0, chartEls.idx.get(d1)), b = Math.max(i0, chartEls.idx.get(d1));
      ghost.style.left = a * dw + "px"; ghost.style.width = (b - a + 1) * dw + "px";
      ghost.textContent = t("nDays", { n: b - a + 1 });
    };
    const onUp = ev => {
      tl.removeEventListener("pointermove", onMove); tl.removeEventListener("pointerup", onUp); tl.removeEventListener("pointercancel", onUp);
      ghost.remove();
      if (ev.type !== "pointerup") return;
      const [s, en] = d0 <= d1 ? [d0, d1] : [d1, d0];
      if (S.quick){ if (moved) quickAdd({ area: areaId, start: s, end: en }); }   // 簡易: drag = draw a line at once; single click does nothing
      else openTask(null, { area: areaId, start: s, end: en });
    };
    tl.addEventListener("pointermove", onMove); tl.addEventListener("pointerup", onUp); tl.addEventListener("pointercancel", onUp);
  });
}

/* ---------- quick add / context menu / copy & paste ---------- */
function addTask(p = {}, quickOnly){
  if (!canEdit()) return;
  if (S.quick || quickOnly) quickAdd(p); else openTask(null, { area: p.area, start: p.start || defaultStart(), end: p.end });
}
const defaultStart = () => { const v = viewDays(); return v.includes(today()) ? today() : v[0]; };
function rememberPick(d){ ["area","trade","vendor"].forEach(k => { if (d[k]) ls.set("kt-last-" + k, d[k]); }); }
async function quickAdd(p = {}){
  if (!canEdit()) return;
  const lastA = ls.get("kt-last-area"), lastT = ls.get("kt-last-trade"), lastV = ls.get("kt-last-vendor");
  const area = p.area || (S.D.areas.has(lastA) ? lastA : leafRows()[0]?.area.id);
  if (!area) return toast(t("noAreas"), true);
  const start = p.start || defaultStart(), end = p.end || addDays(start, 2);
  const trade = S.D.trades.has(lastT) ? lastT : "";
  const vendor = S.D.vendors.has(lastV) ? lastV : (S.D.trades.get(trade)?.vendor || "");
  const d = { area, name: t("newTaskName"), sub:"", trade, vendor, kind:"work", start, end, important:false, note:"", qty:"", done:false };
  await placeTask(d, t("quickAdded"));
}
/* create a task, show it with a short "draw" animation and offer details */
async function placeTask(d, msg){
  const id = rid();
  S.D.tasks.set(id, { ...stamp(d, true), id });
  flashTask(id);
  toast(msg, false, { label: t("editDetails"), on: () => openTask(id) });
  try { await saveDoc(COL.tasks, id, d, true); } catch {}
  return id;
}
function flashTask(id){
  S.flash = id; S.sel = id;
  render();
  const el = $(`.bar[data-id="${CSS.escape(id)}"]`);
  if (el && chartEls){
    const w = chartEls.wrap, r = el.getBoundingClientRect(), wr = w.getBoundingClientRect();
    if (r.top < wr.top + 60 || r.bottom > wr.bottom - 10) w.scrollTop += r.top - wr.top - wr.height / 2;
  }
  setTimeout(() => { if (S.flash === id){ S.flash = null; $(`.bar[data-id="${CSS.escape(id)}"]`)?.classList.remove("pop"); } }, 1200);
  setTimeout(() => { if (S.sel === id){ S.sel = null; $(`.bar[data-id="${CSS.escape(id)}"]`)?.classList.remove("sel"); } }, 4000);
}
async function patchTask(tk, patch, msg){
  const next = { ...tk, ...patch }; delete next.id;
  S.D.tasks.set(tk.id, { ...next, id: tk.id }); render();
  try { await saveDoc(COL.tasks, tk.id, next); if (msg) toast(msg); } catch {}
}
async function deleteTask(tk){
  S.D.tasks.delete(tk.id); render();
  try { await delDoc(COL.tasks, tk.id); toast(t("deletedTask", { name: tk.name || tk.sub || "" }), false, { label: t("undo"), on: undo }); } catch {}
}
function copyTask(tk){ S.clip = { ...tk }; toast(t("copied", { name: tk.name || tk.sub || "" })); }
function pasteTask(areaId, day){
  const c = S.clip; if (!c) return;
  const len = diffDays(c.end || c.start, c.start);
  const d = { ...c, area: areaId, start: day, end: addDays(day, len), done:false };
  ["id","lane","createdAt","createdBy","updatedAt","updatedBy"].forEach(k => delete d[k]);
  placeTask(d, t("pasted"));
}
function barMenu(tk){
  const nm = tk.name || tk.sub || t("untitled");
  if (!canEdit()) return [{ head: nm }, { icon:"eye", label: t("details"), on: () => openTask(tk.id) }];
  return [
    { head: nm },
    { icon:"edit", label: t("editDetails"), on: () => openTask(tk.id) },
    { icon:"copy", label: t("duplicateNext"), on: () => dupTask(tk) },
    { icon:"paste", label: t("copy"), on: () => copyTask(tk) },
    { sep:true },
    { icon:"check", label: tk.done ? t("markUndone") : t("markDone"), on: () => patchTask(tk, { done: !tk.done }) },
    { icon:"alert", label: tk.important ? t("unmarkImportant") : t("markImportant"), on: () => patchTask(tk, { important: !tk.important }) },
    { sep:true },
    { icon:"trash", label: t("delete"), danger:true, on: () => deleteTask(tk) },
  ];
}
function emptyMenu(areaId, day, at){
  if (!canEdit()) return [];
  return [
    { head: `${areaLabel(areaId)} · ${fmtMD(day)}` },
    { icon:"bolt", label: t("quickAddHere"), on: () => quickAdd({ area: areaId, start: day }) },
    { icon:"edit", label: t("addWithForm"), on: () => openTask(null, { area: areaId, start: day, end: day }) },
    S.clip ? { icon:"paste", label: t("pasteHere", { name: S.clip.name || S.clip.sub || "" }), on: () => pasteTask(areaId, day) } : null,
    { sep:true },
    { icon:"sticky", label: t("noteHere"), on: () => openNote(null, at || { date: day, fx:.5, area: areaId, ly:.2 }) },
  ].filter(Boolean);
}
let ctxEl = null;
function openCtx(x, y, items){
  closeCtx(); if (!items.length) return;
  ctxEl = h("div", { class:"ctx", role:"menu" }, items.map(it => it.sep ? h("div", { class:"menu-sep" }) : it.head ? h("div", { class:"ctx-h", text: it.head }) :
    h("button", { role:"menuitem", class: it.danger ? "danger-t" : "", onclick: e => { e.stopPropagation(); closeCtx(); it.on(); } }, icon(it.icon), h("span", { text: it.label }))));
  document.body.append(ctxEl);
  const r = ctxEl.getBoundingClientRect();
  ctxEl.style.left = Math.max(6, Math.min(x, innerWidth - r.width - 6)) + "px";
  ctxEl.style.top = Math.max(6, Math.min(y, innerHeight - r.height - 6)) + "px";
}
function closeCtx(){ ctxEl?.remove(); ctxEl = null; }
document.addEventListener("pointerdown", e => { if (ctxEl && !ctxEl.contains(e.target)) closeCtx(); }, true);
addEventListener("keydown", e => { if (e.key === "Escape") closeCtx(); });
addEventListener("blur", closeCtx);

/* ---------- bottom sections ---------- */
function secRow(label, cls, H, tlKids, rm){
  return h("div", { class:"sec " + cls, style:`height:${H}px` },
    h("div", { class:"sec-lab" }, label),
    h("div", { class:"sec-tl", style:`height:${H}px` }, tlKids),
    RM ? h("div", { class:"row-rm" }, rm || null) : null);
}
function nearRow(days, dw){
  const cells = days.map((d, i) => h("div", { class:"near-c" + (nearOn(d) ? " on" : ""), style:`left:${i*dw}px;width:${dw}px`, title: d,
    onclick: canEdit() ? () => toggleNear(d) : null }, nearOn(d) ? t("nearYes") : ""));
  return secRow(h("span", { class:"red", text: t("near") }), "near" + (canEdit() ? " editable" : ""), 24, cells);
}
async function toggleNear(d){
  const cur = { days: { ...(S.D.near?.days || {}) } };
  if (cur.days[d]) delete cur.days[d]; else cur.days[d] = true;
  S.D.near = cur; render();
  try { await write(`${COL.config}/near`, stamp(cur)); } catch {}
}
function eventsRow(days, dw, idx){
  const d0 = days[0], d1 = days[days.length - 1], FS = 12, LH = 15;
  const kids = [], cpl = w => Math.max(2, Math.floor((w - 12) / FS));
  /* holiday / 休日作業 names: written horizontally at the top of the day when the column is wide enough */
  let holH = 0; const hols = [];
  days.forEach((d, i) => {
    const di = dayInfo(d);
    if (di.name && (di.kind === "hol" || di.kind === "custom" || di.kind === "work")){
      const wide = dw >= 46, txt = (di.kind === "work" ? t("holTypeWork") + "：" : "") + di.name;
      const hh = wide ? Math.ceil(txt.length / cpl(dw)) * LH + 6 : Math.min(txt.length, 9) * (FS + 1) + 8;
      holH = Math.max(holH, hh); hols.push({ i, di, txt, wide });
    }
  });
  hols.forEach(({ i, di, txt, wide }) => kids.push(h("div", { class:"ev-hol" + (di.kind === "work" ? " work" : "") + (wide ? " wide" : ""), style:`left:${i*dw}px;width:${dw}px;height:${holH}px`, title: txt }, h("span", { text: txt }))));
  if (canEdit()) days.forEach((d, i) => kids.push(h("div", { class:"ev-slot", style:`left:${i*dw}px;width:${dw}px`, title: t("addEvent"), onclick: () => openEvent(null, d) })));
  const laneEnd = [], laneH = [], items = [];
  for (const ev of eventsIn(d0, d1)){
    const s = ev.start < d0 ? d0 : ev.start, e = (ev.end || ev.start) > d1 ? d1 : (ev.end || ev.start);
    let l = 0; while (laneEnd[l] != null && laneEnd[l] >= s) l++; laneEnd[l] = e;
    const x = idx.get(s) * dw, w = (idx.get(e) - idx.get(s) + 1) * dw;
    const vertical = w < 44, lines = vertical ? 1 : Math.max(1, Math.ceil(String(ev.name).length / cpl(w)));
    const eh = vertical ? Math.min(String(ev.name).length, 12) * (FS + 1) + 10 : lines * LH + 8;
    laneH[l] = Math.max(laneH[l] || 0, eh); items.push({ ev, l, x, w, vertical, eh });
  }
  const y0 = (holH ? holH + 4 : 4), laneTop = []; let acc = y0; laneH.forEach((v, l) => { laneTop[l] = acc; acc += v + 4; });
  for (const { ev, l, x, w, vertical } of items)
    kids.push(h("button", { class:"ev" + (vertical ? " vert" : ""), style:`left:${x + 1}px;width:${w - 2}px;top:${laneTop[l]}px;height:${laneH[l]}px;--c:${ev.color || "#1c2430"}`, title: ev.name,
      onclick: () => openEvent(ev.id) }, h("span", { text: ev.name })));
  return secRow(h("b", { class:"big", text: t("events") }), "events", Math.max(bottomMinH("events", S.view === "week" ? 64 : 76), acc + 2), kids);
}
/* a user-defined row: one cell per day, one sub-line per label */
function customRow(def, days, dw){
  const lines = (def.lines && def.lines.length ? def.lines : [""]).slice(0, 8), cpl = Math.max(2, Math.floor((dw - 8) / 11.5));
  const lh = lines.map((_, li) => Math.max(24, ...days.map(d => { const v = rowVal(def.id, d); const s = String(v?.[li] ?? ""); return s ? Math.ceil(s.length / cpl) * 14 + 8 : 0; })));
  const top = []; let acc = 0; lh.forEach(v => { top.push(acc); acc += v; });
  const kids = [];
  days.forEach((d, i) => {
    const off = dayInfo(d).off, v = rowVal(def.id, d);
    if (off) kids.push(h("div", { class:"wit-off", style:`left:${i*dw}px;width:${dw}px` }));
    lines.forEach((_, li) => { const s = String(v?.[li] ?? "");
      const flag = def.flag && li === 0, cls = "rc" + (flag && s === "有" ? " yes" : flag && s === "無" ? " no" : "") + (canEdit() ? " editable" : "");
      kids.push(h("div", { class:cls, style:`left:${i*dw}px;width:${dw}px;top:${top[li]}px;height:${lh[li]}px`, title: s || (def.name + (lines[li] ? " · " + lines[li] : "")), onclick: canEdit() ? () => openRowCell(def.id, d) : null }, h("span", { text: s })));
    });
  });
  lines.forEach((_, li) => { if (li) kids.push(h("div", { class:"dt-line", style:`top:${top[li]}px` })); });
  const lab = h("div", { class:"rc-lab" }, h("b", { class:"rc-name", text: def.name }),
    lines.length > 1 || lines[0] ? h("div", { class:"rc-sub" }, lines.map((l, li) => h("span", { style:`height:${lh[li]}px`, title: l, text: l }))) : null);
  return h("div", { class:"sec rowc", style:`height:${acc}px` }, lab, h("div", { class:"sec-tl", style:`height:${acc}px` }, kids), RM ? h("div", { class:"row-rm" }) : null);
}
const WIT_COL = { "": "#14181f", remote: "#1f6fd1", nexco: "#d7262b" };
function witnessRow(days, dw, idx){
  const d0 = days[0], d1 = days[days.length - 1], narrow = dw < 58;
  const by = new Map(); for (const w of witnessIn(d0, d1)){ if (!by.has(w.date)) by.set(w.date, []); by.get(w.date).push(w); }
  const cpl = Math.max(3, Math.floor((dw - 12) / 11));                       // characters per line at 11px
  const hOf = w => narrow ? 32 : 17 + 14 * (Math.ceil(String(w.group || "").length / cpl) * (w.group ? 1 : 0) + Math.ceil(String(w.place || "").length / cpl) * (w.place ? 1 : 0) + Math.max(w.text ? 1 : 0, Math.ceil(String(w.text || "").length / cpl))) + 4;
  const tot = [...by.values()].map(a => a.reduce((s, w) => s + hOf(w) + 3, 0));
  const H = Math.max(bottomMinH("witness", 56), Math.max(0, ...tot) + 8), kids = [];
  days.forEach((d, i) => {
    if (dayInfo(d).off) kids.push(h("div", { class:"wit-off", style:`left:${i*dw}px;width:${dw}px` }));
    if (canEdit()) kids.push(h("div", { class:"ev-slot", style:`left:${i*dw}px;width:${dw}px`, title: t("addWitness"), onclick: () => openWitness(null, d) }));
    let y = 4;
    (by.get(d) || []).forEach(w => { const eh = hOf(w);
      kids.push(h("button", { class:"wit" + (narrow ? " nar" : ""), style:`left:${i*dw + 1}px;width:${dw - 2}px;top:${y}px;height:${eh}px;--wc:${WIT_COL[w.kind || ""] || WIT_COL[""]}`,
        title: [w.time, w.group, w.place, w.text].filter(Boolean).join(" "), onclick: e => { e.stopPropagation(); openWitness(w.id); } },
        h("b", { text: w.time || "" }), h("span", { text: narrow ? (w.place || w.group || "") : [w.group, w.place, w.text].filter(Boolean).join("\n") })));
      y += eh + 3; });
  });
  return secRow(h("b", { class:"big", text: t("witness") }), "witness", H, kids);
}
function dutyBlock(days, dw, idx){
  const d0 = days[0], d1 = days[days.length - 1];
  const rowsDef = [["person", t("dutyCo")], ["vendor", t("dutyVendor")], ["hz0", ""], ["hz1", ""], ["hz2", ""], ["ms0", ""], ["ms1", ""], ["ms2", ""]];
  const RH = 20, H = RH * rowsDef.length;
  const kids = [];
  rowsDef.forEach((_, ri) => kids.push(h("div", { class:"dt-line", style:`top:${(ri + 1) * RH}px` })));
  if (canEdit()) days.forEach((d, i) => kids.push(h("div", { class:"ev-slot", style:`left:${i*dw}px;width:${dw}px`, title: t("addDuty"), onclick: () => openDuty(null, d) })));
  for (const du of dutyIn(d0, d1)){
    const s = du.start < d0 ? d0 : du.start, e = (du.end || du.start) > d1 ? d1 : (du.end || du.start);
    const x = idx.get(s) * dw, w = (idx.get(e) - idx.get(s) + 1) * dw;
    const vals = [du.person, vName(du.vendor) || du.vendorText || "", ...(du.hazards || []).concat(["","",""]).slice(0,3), ...(du.measures || []).concat(["","",""]).slice(0,3)];
    kids.push(h("button", { class:"duty", style:`left:${x}px;width:${w}px;height:${H}px`, onclick: () => openDuty(du.id) },
      vals.map((v, ri) => h("span", { class:"dv" + (ri < 2 ? " strong" : ""), style:`top:${ri * RH}px;height:${RH}px`, title: v, text: v }))));
  }
  const lab = h("div", { class:"duty-lab" },
    h("div", { class:"dl-a", style:`height:${RH*2}px` }, h("span", { text: t("duty") }), h("div", { class:"dl-sub" }, h("span", { text: S.D.project?.company || t("ourCompany") }), h("span", { text: t("dutyVendor") }))),
    h("div", { class:"dl-b", style:`height:${RH*3}px`, text: t("hazards") }),
    h("div", { class:"dl-b", style:`height:${RH*3}px`, text: t("measures") }));
  return h("div", { class:"sec duty-sec", style:`height:${H}px` }, lab, h("div", { class:"sec-tl", style:`height:${H}px` }, kids), RM ? h("div", { class:"row-rm" }) : null);
}

/* ---------- list view (作業一覧) ---------- */
function renderList(host){
  const days = viewDays(), d0 = days[0], d1 = days[days.length - 1];
  const rows = buildLayout(days, { hideMode: true });
  const items = rows.flatMap(r => r.items.map(it => ({ ...it, r }))).sort((a, b) => a.tk.start < b.tk.start ? -1 : a.tk.start > b.tk.start ? 1 : 0);
  const box = h("section", { class:"list-card" },
    h("div", { class:"list-h" }, icon("list"), h("h2", { text: t("taskList") }), h("span", { class:"muted", text: `${periodLabel()} · ${t("nItems", { n: items.length })}` })));
  if (!items.length){ box.append(h("div", { class:"empty-msg static", text: t("noTasks") })); host.append(box); return; }
  const tb = h("tbody");
  for (const it of items){
    const tk = it.tk, st = styleOf(tk), end = tk.kind === "ms" ? tk.start : tk.end || tk.start;
    tb.append(h("tr", { onclick: () => openTask(tk.id), class: tk.done ? "done" : "" },
      h("td", { class:"nowrap" }, `${fmtMD(tk.start)}${end !== tk.start ? " – " + fmtMD(end) : ""}`),
      h("td", {}, h("span", { class:"muted", text: it.r.group.id === it.r.area.id ? "" : it.r.group.name + " " }), h("b", { text: it.r.area.name })),
      h("td", {}, h("span", { class:"sw", style:`background:${st.color}` }), h("span", { class: tk.important ? "red" : "", text: [tk.name, tk.sub].filter(Boolean).join(" / ") || t("untitled") }), tk.qty ? h("small", { class:"muted", text: " " + tk.qty }) : null),
      h("td", {}, trName(tk.trade)),
      h("td", {}, vName(tk.vendor)),
      h("td", { class:"note-cell" }, tk.note ? [icon("alert"), h("span", { text: tk.note })] : ""),
      h("td", { class:"muted nowrap" }, tk.updatedBy ? `${tk.updatedBy} · ${relTime(tk.updatedAt)}` : "")));
  }
  box.append(h("div", { class:"tbl-wrap" }, h("table", { class:"tbl" },
    h("thead", {}, h("tr", {}, [t("period"), t("area"), t("taskName"), t("trade"), t("vendor"), t("noteCaution"), t("lastEdit")].map(x => h("th", { text: x })))), tb)));
  host.append(box);
}

/* ---------- セルの色分け (cell colours with a meaning) ----------
   ktmarks/{id} {color, text, cells:{"areaId|YYYY-MM-DD": true}} — one document per meaning.
   新規 → セルの色分け: pick a colour + write what it means, then pick the cells on the chart. */
const MARK_COLORS = ["#ffe14d","#ff9f43","#ff6b6b","#f78fd0","#b58cf0","#6cb6ff","#4fd1c5","#7ed957"];
const marksSorted = () => list("marks").sort((a, b) => (a.createdAt || 0) - (b.createdAt || 0));
const cellKey = (area, d) => `${area}|${d}`;
/* "area|day" → mark */
function markCells(){
  const m = new Map();
  for (const mk of marksSorted()) for (const k in mk.cells || {}) m.set(k, mk);
  return m;
}
/* meanings that colour at least one cell of these days (and rows) */
function marksIn(days, areaIds){
  const d = new Set(days), a = areaIds ? new Set(areaIds) : null;
  return marksSorted().filter(mk => Object.keys(mk.cells || {}).some(k => { const [ar, day] = k.split("|"); return d.has(day) && (!a || a.has(ar)) && S.D.areas.has(ar); }));
}
/* cell backgrounds of one chart row (behind the bars, never catching the pointer) */
function markEls(areaId, dw, days, cells){
  const out = [];
  days.forEach((d, i) => {
    const mk = cells.get(cellKey(areaId, d));
    if (mk) out.push(h("div", { class:"cellmark", style:`left:${i*dw}px;width:${dw}px;--mc:${mk.color}`, title: mk.text }));
  });
  return out;
}
/* legend strip above the chart, separate from the 業者 / 作業 legend */
function marksStrip(){
  const items = marksIn(viewDays());
  if (!items.length) return null;
  return h("section", { class:"marks-strip" },
    h("b", { text: t("markLegend") }),
    items.map(mk => h(canEdit() ? "button" : "span", { class:"mk-item", onclick: canEdit() ? openMarks : null },
      h("i", { style:`--mc:${mk.color}` }), h("span", { text: mk.text }))));
}

/* 新規 → セルの色分け */
function openMarks(){
  if (!canEdit()) return;
  stopPaint();
  let editing = null;
  const used = () => new Set(marksSorted().map(m => m.color));
  const d = { color: MARK_COLORS.find(c => !used().has(c)) || MARK_COLORS[0], text:"" };
  const listBox = h("div", { class:"mk-list" }), colorBox = h("div", { class:"mk-colors" }), formT = h("b", { class:"f-l" });
  const input = h("input", { placeholder: t("markPh"), maxlength:"60", autofocus:true, oninput: e => d.text = e.target.value });
  const submit = h("button", { class:"btn primary", onclick: () => save() });
  const custom = h("input", { type:"color", "aria-label": t("color"), oninput: e => { d.color = e.target.value; drawColors(); } });
  function drawColors(){
    colorBox.innerHTML = "";
    colorBox.append(...MARK_COLORS.map(c => h("button", { type:"button", class:"mk-sw" + (d.color === c ? " on" : ""), style:`--mc:${c}`, "aria-label": c, onclick: () => { d.color = c; drawColors(); } })), custom);
    custom.value = d.color;
  }
  function drawForm(){
    formT.textContent = t(editing ? "markEdit" : "markNew");
    submit.innerHTML = ""; submit.append(icon("check"), t(editing ? "save" : "markPick"));
    input.value = d.text; drawColors();
  }
  function drawList(){
    listBox.innerHTML = "";
    listBox.append(...marksSorted().map(mk => h("div", { class:"mk-row" },
      h("i", { style:`--mc:${mk.color}` }),
      h("span", { class:"mk-name", text: mk.text }),
      h("small", { class:"muted", text: t("markCount", { n: Object.keys(mk.cells || {}).length }) }),
      h("button", { type:"button", class:"btn sm", onclick: () => { close(); startPaint(mk.id); } }, t("markPickShort")),
      h("button", { type:"button", class:"icon-btn sm", title: t("markEdit"), "aria-label": t("markEdit"), onclick: () => { editing = mk.id; d.color = mk.color; d.text = mk.text; drawForm(); input.focus(); } }, icon("edit")),
      h("button", { type:"button", class:"icon-btn sm danger-t", title: t("delete"), "aria-label": t("delete"), onclick: async () => {
        if (!await confirmBox(t("markDelQ", { name: mk.text }), t("delete"), true)) return;
        S.D.marks.delete(mk.id); if (editing === mk.id){ editing = null; d.text = ""; drawForm(); }
        drawList(); render();
        try { await delDoc(COL.marks, mk.id); } catch {}
      } }, icon("trash")))));
  }
  async function save(){
    const text = d.text.trim();
    if (!text){ toast(t("markNeedText"), true); input.focus(); return; }
    const isNew = !editing, id = editing || rid();
    const out = isNew ? { color: d.color, text, cells:{} } : { ...S.D.marks.get(id), color: d.color, text };
    S.D.marks.set(id, { ...stamp(out, isNew), id }); close(); render();
    if (isNew) startPaint(id);
    try { await saveDoc(COL.marks, id, out, isNew); } catch {}
  }
  drawForm(); drawList();
  const close = modal({ title: t("cellColor"), icon:"palette", cls:"sm", body: h("form", { class:"form", onsubmit: e => { e.preventDefault(); save(); } },
    h("p", { class:"muted small", text: t("markLead") }),
    listBox, formT, colorBox, field(t("markMeaning"), input),
    h("button", { type:"submit", hidden:true })),
    foot: [h("div", { class:"tb-space" }), h("button", { class:"btn ghost", onclick: () => close() }, t("cancel")), submit] });
}

/* cell picking: click a cell to colour it (click again to clear), drag for several days */
function startPaint(id){
  if (!canEdit() || !S.D.marks.has(id)) return;
  cancelPlace();
  S.paint = id; render();
  drawPaintBar();
  toast(t("markHint"));
}
function stopPaint(){
  if (!S.paint) return;
  S.paint = null; document.body.classList.remove("painting"); $(".paint-bar")?.remove();
}
function drawPaintBar(){
  $(".paint-bar")?.remove();
  const mk = S.D.marks.get(S.paint);
  if (!mk || !canEdit()) return stopPaint();
  document.body.classList.add("painting");
  document.body.append(h("div", { class:"paint-bar" },
    h("i", { style:`--mc:${mk.color}` }),
    h("span", { class:"pb-t" }, h("b", { text: mk.text }), h("small", { text: t("markHint") })),
    h("button", { class:"btn sm primary", onclick: () => { stopPaint(); render(); } }, icon("check"), t("markDone2"))));
}
async function paintCells(area, days){
  const id = S.paint, mk = S.D.marks.get(id);
  if (!mk) return stopPaint();
  const keys = days.map(d => cellKey(area, d));
  const erase = keys.length === 1 && !!mk.cells?.[keys[0]];
  const changed = [];
  for (const m of marksSorted()){
    const cells = { ...(m.cells || {}) }; let dirty = false;
    for (const k of keys){
      if (m.id === id){ if (erase){ delete cells[k]; dirty = true; } else if (!cells[k]){ cells[k] = true; dirty = true; } }
      else if (!erase && cells[k]){ delete cells[k]; dirty = true; }     // one colour per cell
    }
    if (dirty){ const next = { ...m, cells }; S.D.marks.set(m.id, next); changed.push(next); }
  }
  render();
  for (const m of changed){ try { await saveDoc(COL.marks, m.id, m); } catch {} }
}
document.addEventListener("keydown", e => { if (e.key === "Escape" && S.paint){ stopPaint(); render(); } });
document.addEventListener("pointerdown", e => {
  if (!S.paint || e.button !== 0) return;
  const tl = e.target.closest?.(".chart-wrap .row-tl[data-area]");
  if (!tl) return;
  e.preventDefault(); e.stopPropagation();
  const d0 = dayAt(e.clientX); if (!d0) return;
  const area = tl.dataset.area, { dw, days, idx } = chartEls;
  const color = S.D.marks.get(S.paint)?.color;
  const ghost = h("div", { class:"paint-ghost", style:`--mc:${color}` }); tl.append(ghost);
  let d1 = d0;
  const span = () => [Math.min(idx.get(d0), idx.get(d1)), Math.max(idx.get(d0), idx.get(d1))];
  const draw = () => { const [a, b] = span(); ghost.style.left = a * dw + "px"; ghost.style.width = (b - a + 1) * dw + "px"; };
  draw(); S.drag = true;
  const move = ev => { d1 = dayAt(ev.clientX) || d1; draw(); };
  const up = ev => {
    removeEventListener("pointermove", move, true); removeEventListener("pointerup", up, true); removeEventListener("pointercancel", up, true);
    S.drag = false; ghost.remove();
    if (ev.type !== "pointerup") return;
    const [a, b] = span();
    paintCells(area, days.slice(a, b + 1));
  };
  addEventListener("pointermove", move, true); addEventListener("pointerup", up, true); addEventListener("pointercancel", up, true);
}, true);

/* PDF: the colour legend as its own band at the top of the sheet. Returns its height; draws when y is given. */
function pdfMarkLegend(c, items, x0, x1, labelW, y){
  if (!items.length) return 0;
  const fs = 2.8, lh = 5, sw = 5.5;
  c.font = `400 ${fs}px ${PFONT}`;
  const pos = []; let x = x0 + labelW + 2, line = 0;
  for (const mk of items){
    const w = Math.min(sw + 1.5 + c.measureText(mk.text).width + 6, x1 - x0 - labelW - 3);
    if (x + w > x1 - 1 && x > x0 + labelW + 2){ line++; x = x0 + labelW + 2; }
    pos.push({ mk, x, line, w }); x += w;
  }
  const H = (line + 1) * lh + 1.6;
  if (y == null) return H;
  pRect(c, x0, y, x1 - x0, H, null, "#000", .3);
  pLine(c, x0 + labelW, y, x0 + labelW, y + H, .2, "#000");
  pText(c, t("markLegend"), x0 + labelW / 2, y + H / 2 + 1, 2.7, { bold:true, align:"center", max: labelW - 1 });
  for (const p of pos){
    const py = y + .8 + p.line * lh;
    pRect(c, p.x, py + .8, sw, 3.4, "#fff"); pRect(c, p.x, py + .8, sw, 3.4, rgba(p.mk.color, .55), "#555", .15);
    pText(c, p.mk.text, p.x + sw + 1.5, py + 3.6, fs, { max: p.w - sw - 3 });
  }
  return H;
}

/* ---------- 批注 (sticky notes) and 閲覧モード (hand / drag to pan) ----------
   A note is pinned to a day (+ fraction) on the timeline and to an area row (+ offset in lanes),
   so it stays at the same spot of the chart when the period, width or density changes. */
const NOTE_COLORS = { y:["#fff1a6","#d9a400"], p:["#ffd9e2","#d9486e"], b:["#d6ebff","#2f80c8"], g:["#daf3d2","#3a9a47"] };
const noteC = k => NOTE_COLORS[k] || NOTE_COLORS.y;
let noteGeo = null;   // {layer, rows:[{area, top, h}], dw, laneH, days}

function setShowNotes(on){
  S.showNotes = on; ls.set("kt-notes", on ? "1" : "0");
  if (!on) cancelPlace();
  toast(t(on ? "notesOn" : "notesOff")); render();
}
function setRead(on){
  S.read = on; cancelPlace(); stopPaint();
  toast(t(on ? "readOn" : "readOff")); render();
}
function notesToggle(cls){
  const n = S.D.notes.size;
  return h("button", { class:"tgl" + (S.showNotes ? " on" : "") + (cls ? " " + cls : ""), "aria-pressed": String(S.showNotes), title: t(S.showNotes ? "notesHide" : "notesShow"), onclick: () => setShowNotes(!S.showNotes) },
    icon("sticky"), h("span", { class:"tgl-t", text: t("notes") }), n ? h("span", { class:"count", text: String(n) }) : null);
}
function readToggle(cls){
  return h("button", { class:"tgl" + (S.read ? " on" : "") + (cls ? " " + cls : ""), "aria-pressed": String(S.read), title: t("readHint"), onclick: () => setRead(!S.read) },
    icon("hand"), h("span", { class:"tgl-t", text: t("readMode") }));
}

/* draw the notes of the visible window into the chart body (called by renderChart) */
function renderNotes(body, { dw, laneH, days, idx, tlW }){
  const layer = h("div", { class:"notes-layer", style:`left:${LG + LA}px;width:${tlW}px` });
  body.append(layer);
  const br = body.getBoundingClientRect();
  const rows = [...body.querySelectorAll(".row-tl[data-area]")].map(el => { const r = el.getBoundingClientRect(); return { area: el.dataset.area, top: r.top - br.top, h: r.height }; });
  noteGeo = { layer, rows, dw, laneH, days, idx };
  if (!S.showNotes || !rows.length) return;
  for (const nt of S.D.notes.values()){
    if (!idx.has(nt.date)) continue;
    let row = rows.find(r => r.area === nt.area);
    if (!row){ if (S.D.areas.has(nt.area)) continue; row = rows[0]; }   // row hidden by a filter → hide; row deleted → keep it visible at the top
    layer.append(noteEl(nt, (idx.get(nt.date) + clamp(nt.fx ?? .5, 0, .99)) * dw, row.top + Math.max(0, nt.ly ?? .2) * laneH));
  }
}
function noteEl(nt, x, y){
  const [bg, bd] = noteC(nt.color);
  const el = h("div", { class:"knote" + (canEdit() ? " movable" : ""), "data-id": nt.id, style:`left:${x}px;top:${y}px;--nb:${bg};--nd:${bd}` },
    h("div", { class:"kn-h" }, h("b", { text: nt.createdBy || "" }), h("small", { text: nt.updatedAt ? relTime(nt.updatedAt) : "" })),
    h("div", { class:"kn-t", text: nt.text || "" }));
  bindNote(el, nt);
  return el;
}
/* geometry → anchor */
function noteAnchorAt(x, y){
  const g = noteGeo; if (!g || !g.rows.length) return null;
  const i = clamp(Math.floor(x / g.dw), 0, g.days.length - 1);
  const fx = clamp(x / g.dw - i, 0, .99);
  let row = g.rows[0];
  for (const r of g.rows) if (r.top <= y) row = r;
  return { date: g.days[i], fx: Math.round(fx * 100) / 100, area: row.area, ly: Math.round(clamp((y - row.top) / g.laneH, 0, 40) * 100) / 100 };
}
function noteAnchorClient(cx, cy){
  const g = noteGeo; if (!g || !g.layer.isConnected) return null;
  const r = g.layer.getBoundingClientRect();
  return noteAnchorAt(cx - r.left, cy - r.top);
}
function bindNote(el, nt){
  el.addEventListener("contextmenu", e => { e.preventDefault(); e.stopPropagation(); openCtx(e.clientX, e.clientY, noteMenu(nt)); });
  el.addEventListener("pointerdown", e => {
    if (e.button !== 0 || S.read) return;      // 閲覧モード: let the hand pan through
    e.stopPropagation();
    const sx = e.clientX, sy = e.clientY, ox = parseFloat(el.style.left), oy = parseFloat(el.style.top);
    let moved = false;
    const move = ev => {
      if (!canEdit()) return;
      const dx = ev.clientX - sx, dy = ev.clientY - sy;
      if (!moved && Math.hypot(dx, dy) < 5) return;
      if (!moved){ moved = true; S.drag = true; el.setPointerCapture(e.pointerId); el.classList.add("dragging"); hideTip(); }
      el.style.left = (ox + dx) + "px"; el.style.top = Math.max(0, oy + dy) + "px";
    };
    const up = async ev => {
      el.removeEventListener("pointermove", move); el.removeEventListener("pointerup", up); el.removeEventListener("pointercancel", up);
      if (!moved){ if (ev.type === "pointerup") openNote(nt.id); return; }
      S.drag = false; el.classList.remove("dragging");
      const a = noteAnchorAt(parseFloat(el.style.left), parseFloat(el.style.top));
      if (!a || ev.type !== "pointerup") return render();
      const next = { ...nt, ...a }; delete next.id;
      S.D.notes.set(nt.id, { ...next, id: nt.id }); render();
      try { await saveDoc(COL.notes, nt.id, next); } catch { render(); }
    };
    el.addEventListener("pointermove", move); el.addEventListener("pointerup", up); el.addEventListener("pointercancel", up);
  });
}
function noteMenu(nt){
  if (!canEdit()) return [{ head: t("note") }, { icon:"eye", label: t("details"), on: () => openNote(nt.id) }];
  return [
    { head: t("note") },
    { icon:"edit", label: t("editNote"), on: () => openNote(nt.id) },
    { sep:true },
    { icon:"trash", label: t("delete"), danger:true, on: () => deleteNote(nt) },
  ];
}
async function deleteNote(nt){
  S.D.notes.delete(nt.id); render();
  try { await delDoc(COL.notes, nt.id); toast(t("noteDeleted"), false, { label: t("undo"), on: undo }); } catch {}
}
/* create (anchor given) or edit / view a note */
function openNote(id, anchor){
  const nt = id ? S.D.notes.get(id) : null;
  if (!nt && !anchor) return;
  const where = (a => `${areaLabel(a.area)} · ${fmtMD(a.date)}`)(nt || anchor);
  if (!canEdit()){
    if (!nt) return;
    modal({ title: t("note"), icon:"sticky", cls:"sm", body: h("div", { class:"kn-view", style:`--nb:${noteC(nt.color)[0]};--nd:${noteC(nt.color)[1]}` },
      h("div", { class:"kn-t", text: nt.text || "" }),
      h("small", { class:"muted", text: `${where}　${nt.createdBy || ""}${nt.updatedAt ? " · " + fmtTime(nt.updatedAt) : ""}` })) });
    return;
  }
  const d = nt ? { ...nt } : { ...anchor, text:"", color: ls.get("kt-note-color", "y") };
  delete d.id;
  const sw = h("div", { class:"kn-colors" });
  const drawSw = () => { sw.innerHTML = ""; sw.append(...Object.entries(NOTE_COLORS).map(([k, [bg, bd]]) => h("button", { type:"button", class:"kn-sw" + (d.color === k ? " on" : ""), style:`--nb:${bg};--nd:${bd}`, "aria-label": k, onclick: () => { d.color = k; drawSw(); } }))); };
  drawSw();
  const ta = h("textarea", { rows:5, placeholder: t("stickyPh"), oninput: e => d.text = e.target.value });
  ta.value = d.text || "";
  const save = async () => {
    const text = (d.text || "").trim();
    if (!text){ ta.focus(); return; }
    close();
    const nid = id || rid();
    const out = { ...d, text };
    ls.set("kt-note-color", d.color);
    if (!S.showNotes){ S.showNotes = true; ls.set("kt-notes", "1"); }
    S.D.notes.set(nid, { ...stamp(out, !id), id: nid }); render();
    try { await saveDoc(COL.notes, nid, out, !id); toast(t(id ? "saved" : "noteAdded")); } catch {}
  };
  const close = modal({ title: t(nt ? "editNote" : "addNote"), icon:"sticky", cls:"sm", body: h("form", { class:"form", onsubmit: e => { e.preventDefault(); save(); } },
      h("p", { class:"muted small", text: where }),
      ta,
      h("div", { class:"field" }, h("span", { class:"f-l", text: t("color") }), sw)),
    foot: [nt ? h("button", { class:"btn ghost danger-t", onclick: () => { close(); deleteNote({ ...nt, id }); } }, icon("trash"), t("delete")) : null,
      h("div", { class:"tb-space" }), h("button", { class:"btn ghost", onclick: () => close() }, t("cancel")),
      h("button", { class:"btn primary", onclick: save }, icon("check"), t("save"))] });
  setTimeout(() => ta.focus(), 30);
  ta.addEventListener("keydown", e => { if (e.key === "Enter" && (e.metaKey || e.ctrlKey)){ e.preventDefault(); save(); } });
}
/* 新規 → 批注: the next click on the chart decides where the note goes */
function startPlaceNote(){
  if (!canEdit()) return;
  if (!S.showNotes){ S.showNotes = true; ls.set("kt-notes", "1"); render(); }
  S.placing = true;
  document.body.classList.add("placing");
  toast(t("notePlaceHint"));
}
function cancelPlace(){ if (!S.placing) return; S.placing = null; document.body.classList.remove("placing"); }
document.addEventListener("keydown", e => { if (e.key === "Escape") cancelPlace(); });
document.addEventListener("pointerdown", e => {
  if (!S.placing) return;
  const inChart = e.target.closest?.(".chart-wrap .ch-body");
  if (!inChart){ if (!e.target.closest?.(".toast, .menu")) cancelPlace(); return; }
  e.preventDefault(); e.stopPropagation();
  const a = noteAnchorClient(e.clientX, e.clientY);
  cancelPlace();
  if (a) openNote(null, a);
}, true);

/* 閲覧モード: grab the chart with the mouse and drag it around (touch already pans natively).
   A short click still opens a task; a real drag never does. */
function bindPan(wrap){
  wrap.addEventListener("pointerdown", e => {
    if (!S.read || e.pointerType !== "mouse" || e.button !== 0 || S.placing) return;
    if (e.target.closest("input, textarea, select, .hc-corner button")) return;
    let lx = e.clientX, ly = e.clientY, moved = false;
    const sx = lx, sy = ly;
    const move = ev => {
      if (!(ev.buttons & 1)) return up();   // button released somewhere we got no pointerup (outside the window, menu…)
      if (!moved && Math.hypot(ev.clientX - sx, ev.clientY - sy) < 5) return;
      if (!moved){ moved = true; wrap.classList.add("panning"); hideTip(); closeCtx(); }
      ev.preventDefault();
      const dx = ev.clientX - lx, dy = ev.clientY - ly; lx = ev.clientX; ly = ev.clientY;
      wrap.scrollLeft -= dx;
      const before = wrap.scrollTop; wrap.scrollTop -= dy;
      const rest = -dy - (wrap.scrollTop - before);
      if (Math.abs(rest) >= 1) window.scrollBy(0, rest);
    };
    const swallow = ev => { if (moved){ ev.stopPropagation(); ev.preventDefault(); } };
    const up = () => {
      removeEventListener("pointermove", move, true); removeEventListener("pointerup", up, true); removeEventListener("pointercancel", up, true); removeEventListener("blur", up);
      wrap.classList.remove("panning");
      setTimeout(() => { wrap.removeEventListener("pointerup", swallow, true); wrap.removeEventListener("click", swallow, true); }, 0);
    };
    wrap.addEventListener("pointerup", swallow, true); wrap.addEventListener("click", swallow, true);
    // capture phase on window: runs before "swallow" stops the event at the chart
    addEventListener("pointermove", move, true); addEventListener("pointerup", up, true); addEventListener("pointercancel", up, true); addEventListener("blur", up);
    e.preventDefault();   // no text selection while dragging
  }, true);
}

/* ---------- PDF: notes drawn as sticky boxes over the sheet ---------- */
function drawPdfNotes(c, rowsY, days, XD, XE, dw, laneH, sizeK){
  const idx = new Map(days.map((d, i) => [d, i]));
  const W = 34 * sizeK, fs = 2.3 * sizeK, lh = fs * 1.3, padX = 1.4 * sizeK;
  for (const nt of S.D.notes.values()){
    if (!idx.has(nt.date)) continue;
    let row = rowsY.find(r => r.area === nt.area);
    if (!row){ if (S.D.areas.has(nt.area)) continue; row = rowsY[0]; }
    if (!row) continue;
    const ax = XD + (idx.get(nt.date) + clamp(nt.fx ?? .5, 0, .99)) * dw, ay = row.y + Math.max(0, nt.ly ?? .2) * laneH;
    const [bg, bd] = noteC(nt.color);
    const lines = wrapText(c, nt.text || "", W - padX * 2, fs).slice(0, 8);
    const H = 2.6 * sizeK + lines.length * lh + 1.6 * sizeK;
    const x = Math.min(ax, XE - W - .5), y = ay;
    c.save();
    c.shadowColor = "rgba(0,0,0,.18)"; c.shadowBlur = 1.2; c.shadowOffsetY = .4;
    pRect(c, x, y, W, H, bg);
    c.restore();
    pRect(c, x, y, W, H, null, bd, .25);
    pRect(c, x, y, W, .8 * sizeK, bd);
    pText(c, nt.createdBy || "", x + padX, y + 2.6 * sizeK, 1.8 * sizeK, { bold:true, color:"#333", max: W - padX * 2 });
    lines.forEach((ln, k) => pText(c, ln, x + padX, y + 2.6 * sizeK + (k + 1) * lh, fs, { color:"#1c2430" }));
    c.beginPath(); c.fillStyle = bd; c.arc(ax, ay, .9, 0, Math.PI * 2); c.fill();
  }
}

/* ---------- shell ---------- */
const $ = s => document.querySelector(s);
function toast(msg, err, action){
  const box = $("#toasts") || document.body.appendChild(h("div", { id:"toasts", role:"status", "aria-live":"polite" }));
  const el = h("div", { class:"toast" + (err ? " err" : "") + (action ? " act" : "") }, icon(err ? "alert" : "check"), h("span", { text: msg }),
    action ? h("button", { class:"toast-btn", onclick: () => { el.remove(); action.on(); } }, action.label) : null);
  const life = action ? 5200 : 2600;
  box.append(el); setTimeout(() => el.classList.add("out"), life); setTimeout(() => el.remove(), life + 400);
}
function syncPill(){
  const s = S.pending ? "saving" : store?.mode === "local" ? "local" : S.sync;
  return h("button", { class:"sync-pill s-" + s, title: t("recent"), onclick: openRecent }, h("i"), h("span", { text: t("sync_" + s) }));
}
function renderSync(){ const old = $(".sync-pill"); if (old) old.replaceWith(syncPill()); }
const coLogo = () => h("img", { class:"co-logo", src: LOGO, alt:"Asanuma" });

function applyTheme(){
  const r = document.documentElement;
  if (S.theme === "auto") r.removeAttribute("data-theme"); else r.setAttribute("data-theme", S.theme);
  r.lang = S.lang === "zh" ? "zh-CN" : S.lang;
  document.title = (S.D.project?.name ? S.D.project.name + " · " : "") + t("appName");
}
function setLang(l){ S.lang = l; ls.set("kt-lang", l); resetDayCache(); applyTheme(); render(); }

function render(){
  if (S.drag) return;
  if (S.paint && (!canEdit() || !S.D.marks.has(S.paint))) stopPaint();
  const a = chartAnchor(); if (a) S.scroll = a;
  hideTip(); closeCtx();
  applyTheme();
  // 安全キーを入力するまで中身は出さない（業者用 #/vendor は対象外）
  const gate = S.loaded && S.D.security && S.portal === null && !S.auth
    ? [S.lang, ...members().map(m => m.id + m.name + m.role)].join("|") : "";
  if (gate && $("#app > .setup.gate")?.dataset.k === gate) return;   // 入力中の画面は作り直さない
  const sf = document.activeElement?.matches?.(".search input");
  const app = $("#app"); app.innerHTML = "";
  if (!S.loaded){ app.append(loadingScreen()); return; }
  if (!S.D.security){ app.append(setupScreen()); return; }
  document.body.classList.toggle("portal", !!S.portal);
  setPortalManifest(S.portal !== null);
  if (S.portal !== null){ renderPortal(app); return; }
  if (!S.auth){ document.body.classList.remove("can-edit"); app.append(lockScreen(gate)); return; }
  document.body.classList.toggle("can-edit", canEdit());
  const phone = isPhone();
  document.body.classList.toggle("phone", phone);
  const tb = toolbar();
  app.append(appBar(), tb);
  watchToolbar(tb);
  if (S.showFilter && !phone) app.append(filterPanel());
  const sec = sections();
  const main = h("main", { class:"main" });
  app.append(main);
  const gs = h("div", { id:"goals-slot" }); if (sec.goals) gs.append(goalsStrip()); main.append(gs);
  const mks = h("div", { id:"marks-slot" }, marksStrip()); main.append(mks);
  const host = h("div", { class:"chart-host" });
  main.append(host);
  renderChart(host);
  if (sec.legend) main.append(legend());
  const lsl = h("div", { id:"list-slot" }); if (sec.list && !phone) renderList(lsl); main.append(lsl);
  if (sf){ const i = $(".search input"); if (i){ i.focus(); i.setSelectionRange(i.value.length, i.value.length); } }
  if (!phone) main.append(h("footer", { class:"foot" }, coLogo(), h("span", { text: `${t("appName")} v${VERSION}` }), h("span", { class:"muted", text: S.D.project?.name || "" })));
}

function loadingScreen(){
  const off = S.sync === "offline", e = S.loadErr;
  const hint = !e ? "" : e.code === "html" || e.status === 404 ? t("dbHintMissing") : e.code === "network" ? t("dbHintNetwork")
    : (e.status === 401 || e.status === 403) ? t("dbHintAuth") : t("dbHintOther");
  return h("div", { class:"splash" }, h("img", { src: LOGO, alt:"", class:"splash-logo" }), off ? null : h("div", { class:"spinner" }), h("p", { text: off ? t("s_offline") : t("loading") }),
    off && e ? h("div", { class:"conn-err" },
      h("p", { text: hint }),
      h("code", { text: [...new Set([`${e.url || ""}`, e.status ? `HTTP ${e.status}` : "", e.code && e.code !== "http_" + e.status ? e.code : "", e.message || ""].filter(Boolean))].join("  ·  ") }),
      e.body ? h("pre", { text: e.body }) : null) : null,
    off ? h("div", { class:"btn-row" },
      h("button", { class:"btn primary", onclick: () => location.reload() }, icon("refresh"), t("retry"))) : null);
}

/* link to the 使い方ガイド, with a first-time tip that stays until「今後表示しない」is pressed */
const GUIDE_URL = "guide/index.html";
let guideTipClosed = false;   // × only hides it until the next visit
function guideEntry(){
  const wrap = h("div", { class:"guide-wrap" });
  let tip = null;
  const hide = forever => { guideTipClosed = true; if (forever) ls.set("kt-guide-tip", "off"); tip?.remove(); };
  const link = (cls, ...kids) => h("a", { class: cls, href: GUIDE_URL, target:"_blank", rel:"noopener", onclick: () => hide(false) }, ...kids);
  wrap.append(link("btn ghost guide-btn", icon("help"), h("span", { text: t("guideBtn") })));
  if (!guideTipClosed && ls.get("kt-guide-tip") !== "off"){
    tip = h("div", { class:"guide-tip", role:"note" },
      h("button", { class:"gt-x", "aria-label": t("close"), onclick: () => hide(false) }, icon("x", "sm")),
      h("b", { text: t("guideTipTitle") }),
      h("p", { text: t("guideTipText") }),
      h("div", { class:"gt-row" },
        link("btn sm primary", t("guideOpen")),
        h("button", { class:"gt-never", onclick: () => hide(true) }, t("guideNever"))));
    wrap.append(tip);
  }
  return wrap;
}

/* phone: title, sync state and one small menu */
function phoneBar(){
  const proj = S.D.project || {};
  return h("header", { class:"appbar" },
    h("div", { class:"brand" }, coLogo(), h("div", { class:"brand-t" }, h("b", { text: proj.name || t("appName") }))),
    h("div", { class:"ab-right" }, syncPill(), guideEntry(),
      h("div", { class:"menu-wrap" }, h("button", { class:"icon-btn", title: t("more"), "aria-label": t("more"), onclick: e => toggleMenu(e, [
        { label: t("notesShow"), checked: S.showNotes, on: () => setShowNotes(!S.showNotes) },
        { sep:true },
        ...[["ja","日本語"],["zh","中文"],["en","English"]].map(([k, n]) => ({ label:n, checked: S.lang === k, on: () => setLang(k) }))]) }, icon("more")))));
}
function appBar(){
  if (isPhone()) return phoneBar();
  const proj = S.D.project || {};
  const modeChip = hasEdit() && S.read
    ? h("button", { class:"mode-chip read", onclick: () => setRead(false), title: t("readExit") }, icon("hand"), h("span", { class:"mc-t" }, h("b", { text: t("readMode") }), h("small", { text: t("readExit") })), icon("x", "sm"))
    : canEdit()
    ? h("div", { class:"menu-wrap" }, h("button", { class:"mode-chip edit", onclick: e => toggleMenu(e, [
        { icon:"user", label: `${meName()} · ${t(isAdmin() ? "role_admin" : "role_editor")}`, disabled:true },
        { icon:"lock", label: t("lockBtn"), on: logout } ]) }, icon("edit"), h("span", { class:"mc-t" }, h("b", { text: meName() }), h("small", { text: t("editing") })), icon("down", "sm")))
    : h("button", { class:"mode-chip view", onclick: openUnlock, title: t("unlockHint") }, icon("eye"), h("span", { class:"mc-t" }, h("b", { text: t("viewMode") }), h("small", { text: t("tapToEdit") })), icon("lock", "sm"));
  return h("header", { class:"appbar" },
    h("div", { class:"brand" }, coLogo(), h("div", { class:"brand-sep" }),
      h("div", { class:"brand-t" }, h("b", { text: proj.name || t("appName") }),
        h("small", {}, h("span", { text: t("appName") }), proj.period?.start ? h("span", { class:"muted", text: ` · ${t("projPeriod")} ${fmtYMD(proj.period.start)}〜${proj.period.end ? fmtYMD(proj.period.end) : ""}` }) : null))),
    h("div", { class:"ab-right" },
      canEdit() ? h("div", { class:"hist" },
        h("button", { class:"icon-btn hist-undo", title: t("undo") + " (⌘/Ctrl+Z)", "aria-label": t("undo"), disabled: !H.undo.length || null, onclick: undo }, icon("undo")),
        h("button", { class:"icon-btn hist-redo", title: t("redo") + " (⌘/Ctrl+Shift+Z)", "aria-label": t("redo"), disabled: !H.redo.length || null, onclick: redo }, icon("redo"))) : null,
      guideEntry(),
      h("div", { class:"tgls hide-xs" }, notesToggle(), readToggle()),
      bkBadge(),
      syncPill(),
      h("button", { class:"icon-btn hide-xs", title: IS_FILE ? t("qrLocalOff") : t("vendorQR"), "aria-label": t("vendorQR"), disabled: IS_FILE || null, onclick: () => openQR() }, icon("qr")),
      installBtn("hide-xs"),
      h("div", { class:"menu-wrap show-xs" }, h("button", { class:"icon-btn", title: t("more"), "aria-label": t("more"), onclick: e => toggleMenu(e, [
        { label: t("notesShow"), checked: S.showNotes, on: () => setShowNotes(!S.showNotes) },
        { label: t("readMode"), checked: S.read, on: () => setRead(!S.read) },
        { sep:true },
        IS_FILE ? null : { icon:"qr", label: t("vendorQR"), on: () => openQR() },
        isStandalone() ? null : { icon:"install", label: t("instBtn"), on: doInstall },
        { sep:true },
        ...[["ja","日本語"],["zh","中文"],["en","English"]].map(([k, n]) => ({ label:n, checked: S.lang === k, on: () => setLang(k) }))].filter(Boolean)) }, icon("more"))),
      h("div", { class:"menu-wrap hide-xs" }, h("button", { class:"icon-btn", title: t("language"), "aria-label": t("language"), onclick: e => toggleMenu(e, [["ja","日本語"],["zh","中文"],["en","English"]].map(([k, n]) => ({ label:n, checked: S.lang === k, on: () => setLang(k) }))) }, icon("globe"), h("span", { class:"lang-code", text: S.lang.toUpperCase() }))),
      h("button", { class:"btn ghost hide-sm", onclick: openExport }, icon("download"), h("span", { text: t("export") })),
      h("button", { class:"icon-btn", title: t("settings"), "aria-label": t("settings"), onclick: () => openSettings() }, icon("gear")),
      modeChip));
}

/* the toolbar stays on screen; the chart needs its height (it wraps on narrow windows) */
let tbWatch = null;
function watchToolbar(el){
  tbWatch?.disconnect();
  tbWatch = new ResizeObserver(() => { if (el.offsetHeight) document.documentElement.style.setProperty("--tbh", el.offsetHeight + "px"); });
  tbWatch.observe(el);
}

function toolbar(){
  const nf = fltActive(), phone = isPhone();
  const bar = h("div", { class:"toolbar" },
    h("div", { class:"seg", role:"tablist" },
      [["month","monthly"],["week","weekly"]].map(([v, k]) => h("button", { role:"tab", "aria-pressed": String(S.view === v), onclick: () => { S.view = v; ls.set("kt-view", v); S.jump = "start"; render(); } }, icon(v === "month" ? "calendar" : "gantt"), h("span", { text: t(k) })))),
    h("div", { class:"nav" },
      h("button", { class:"icon-btn", "aria-label": t("prev"), onclick: () => shiftPeriod(-1) }, icon("left")),
      h("button", { class:"btn sm", onclick: () => shiftPeriod(0), text: S.view === "week" ? t("thisWeek") : t("thisMonth") }),
      h("button", { class:"icon-btn", "aria-label": t("next"), onclick: () => shiftPeriod(1) }, icon("right")),
      h("label", { class:"period", onclick: e => { const i = e.currentTarget.querySelector("input"); if (e.target !== i){ e.preventDefault(); try { i.showPicker(); } catch { i.focus(); } } } }, h("span", { text: periodLabel() }), icon("down", "sm"),
        S.view === "month"
          ? h("input", { type:"month", value: S.month, onchange: e => { if (e.target.value){ S.month = e.target.value; S.jump = "start"; render(); } } })
          : h("input", { type:"date", value: S.weekStart, onchange: e => { if (e.target.value){ S.weekStart = mondayOf(e.target.value); S.jump = "start"; render(); } } }))),
    S.view === "week" ? h("div", { class:"seg sm" }, [1, 2].map(n => h("button", { "aria-pressed": String(S.weekSpan === n), onclick: () => { S.weekSpan = n; ls.set("kt-wspan", n); S.jump = "start"; render(); }, text: t("nWeeks", { n }) }))) : null,
    h("div", { class:"tb-space" }),
    h("label", { class:"search" }, icon("search"), h("input", { type:"search", placeholder: t("searchPh"), value: S.flt.q, oninput: debounce(e => { S.flt.q = e.target.value.trim(); saveFlt(); render(); }, 250) })),
    h("button", { class:"btn" + (S.showFilter || nf ? " active" : ""), onclick: () => { S.showFilter = !S.showFilter; render(); } }, icon("filter"), h("span", { text: t("filter") }), nf ? h("span", { class:"count", text: String(nf) }) : null),
    h("div", { class:"menu-wrap" }, h("button", { class:"icon-btn", title: t("viewOptions"), "aria-label": t("viewOptions"), onclick: e => toggleMenu(e, [
      { label: t("modeLine"), checked: S.barMode === "line", on: () => setBarMode("line") },
      { label: t("modeBar"), checked: S.barMode === "bar", on: () => setBarMode("bar") },
      { sep:true },
      { label: t("fitWidth"), checked: S.fit, on: () => { S.fit = !S.fit; ls.set("kt-fit", S.fit ? "1" : "0"); S.jump = "start"; render(); } },
      { sep:true },
      ...["compact","normal","comfy"].map(d => ({ label: t("dens_" + d), checked: S.density === d, on: () => { S.density = d; ls.set("kt-density", d); render(); } })),
    ]) }, icon("layers"))),
    h("button", { class:"btn ghost show-sm", onclick: openExport, "aria-label": t("export") }, icon("download")),
    canEdit() ? h("div", { class:"menu-wrap new-wrap" },
      h("button", { class:"btn primary", "aria-haspopup":"menu", onclick: e => toggleMenu(e, newMenu(), "new-menu") }, icon("plus"), h("span", { text: t("newBtn") }), icon("down", "sm"))) : null);
  // phone: only month/week and moving through time
  if (phone) [...bar.children].forEach(el => { if (!el.matches(".seg:not(.sm), .nav")) el.remove(); });
  return bar;
}
/* 新規: one button, every kind of thing you can add */
function newMenu(){
  const sec = sections(), day = defaultStart();
  const lastA = ls.get("kt-last-area"), pasteArea = lastA && S.D.areas.has(lastA) ? lastA : S.clip?.area;
  return [
    { title: t("newWork") },
    { icon:"bolt", label: t("newQuick"), sub: t("newQuickSub"), on: () => quickAdd() },
    { icon:"edit", label: t("addWithForm"), sub: t("newFormSub"), on: () => openTask(null, { start: day }) },
    S.clip ? { icon:"paste", label: t("pasteHere", { name: S.clip.name || S.clip.sub || "" }), on: () => pasteTask(pasteArea, day) } : null,
    { sep:true },
    { title: t("newOther") },
    { icon:"sticky", label: t("addNote"), sub: t("newNoteSub"), on: startPlaceNote },
    { icon:"palette", label: t("cellColor"), sub: t("cellColorSub"), on: openMarks },
    sec.events ? { icon:"calendar", label: t("addEvent"), on: () => openEvent(null, day) } : null,
    sec.witness ? { icon:"eye", label: t("addWitness"), on: () => openWitness(null, day) } : null,
    sec.duty ? { icon:"shield", label: t("addDuty"), on: () => openDuty(null, day) } : null,
    S.view === "month" ? { icon:"flag", label: t("monthGoals"), on: openMonth } : null,
    { sep:true },
    { label: t("quickMode"), sub: t("quickModeSub"), checked: S.quick, on: () => { S.quick = !S.quick; ls.set("kt-quick", S.quick ? "1" : "0"); render(); toast(S.quick ? t("quickOn") : t("quickOff")); } },
  ].filter(Boolean);
}

/* ---------- menus ---------- */
function toggleMenu(e, items, cls){
  e.stopPropagation();
  const wrap = e.currentTarget.closest(".menu-wrap");
  const open = wrap.querySelector(".menu");
  document.querySelectorAll(".menu").forEach(m => m.remove());
  if (open) return;
  const m = h("div", { class:"menu" + (cls ? " " + cls : ""), role:"menu" }, items.map(it => it.sep ? h("div", { class:"menu-sep" }) : it.title ? h("div", { class:"menu-t", text: it.title }) :
    h("button", { role:"menuitem", class: (it.disabled ? "disabled" : "") + (it.sub ? " has-sub" : ""), disabled: it.disabled || null, onclick: () => { m.remove(); it.on?.(); } },
      it.icon ? icon(it.icon) : h("span", { class:"mchk" }, it.checked ? icon("check") : null),
      it.sub ? h("span", { class:"mi-t" }, h("span", { text: it.label }), h("small", { text: it.sub })) : h("span", { text: it.label }))));
  wrap.append(m);
  let r = m.getBoundingClientRect(); if (r.right > innerWidth - 8){ m.style.left = "auto"; m.style.right = "0"; r = m.getBoundingClientRect(); }
  if (r.left < 8) m.style.right = ((parseFloat(getComputedStyle(m).right) || 0) + r.left - 8) + "px";
}
document.addEventListener("click", () => document.querySelectorAll(".menu").forEach(m => m.remove()));

/* ---------- filter panel ---------- */
function chip(on, label, color, onclick, title){
  return h("button", { class:"chip" + (on ? " on" : ""), "aria-pressed": String(on), onclick, title: title || null },
    color ? h("i", { class:"sw", style:`background:${color}` }) : null, h("span", { text: label }));
}
function toggleSet(set, v){ set.has(v) ? set.delete(v) : set.add(v); saveFlt(); render(); }
function filterPanel(){
  const f = S.flt;
  const groups = groupsSorted();
  return h("section", { class:"fpanel" },
    h("div", { class:"fp-col" }, h("h4", {}, icon("truck"), t("vendor")),
      h("div", { class:"chips" }, vendorsSorted().map(v => chip(f.vendors.has(v.id), v.name, v.color, () => toggleSet(f.vendors, v.id))), chip(f.vendors.has("_none"), t("unassigned"), null, () => toggleSet(f.vendors, "_none")))),
    h("div", { class:"fp-col" }, h("h4", {}, icon("tool"), t("trade")),
      h("div", { class:"chips" }, tradesSorted().map(v => chip(f.trades.has(v.id), v.name, null, () => toggleSet(f.trades, v.id))), chip(f.trades.has("_none"), t("unassigned"), null, () => toggleSet(f.trades, "_none")))),
    h("div", { class:"fp-col" }, h("h4", {}, icon("layers"), t("area")),
      h("div", { class:"chips" }, groups.map(g => [chip(f.areas.has(g.id), g.name, null, () => toggleSet(f.areas, g.id)),
        ...childrenOf(g.id).map(a => chip(f.areas.has(a.id), a.name, null, () => toggleSet(f.areas, a.id), `${g.name} / ${a.name}`))]))),
    h("div", { class:"fp-foot" },
      h("span", { class:"muted", text: t("fltMode") }),
      h("div", { class:"seg sm" }, [["dim","fltDim"],["hide","fltHide"]].map(([v, k]) => h("button", { "aria-pressed": String(f.mode === v), onclick: () => { f.mode = v; saveFlt(); render(); }, text: t(k) }))),
      h("div", { class:"tb-space" }),
      h("button", { class:"btn sm ghost", onclick: () => { f.vendors.clear(); f.trades.clear(); f.areas.clear(); f.q = ""; saveFlt(); render(); } }, icon("x"), t("clearFilter")),
      h("button", { class:"btn sm", onclick: () => { S.showFilter = false; render(); } }, t("close"))));
}
/* ---------- legend ---------- */
function setBarMode(m){ S.barMode = m; ls.set("kt-barmode", m); render(); if (setBody) drawSettings(); }
/* st: {color, style|pattern, thick, cap}; mode decides line or bar drawing */
function styleSample(st, mode = S.barMode){
  const pat = linePat(st.pattern || st.style);
  const style = mode === "bar" ? BAR_OF[pat] : pat;
  const ln = STYLES.includes(style), c = scrC(st.color || NEUTRAL);
  return h("span", { class:"lg-sample " + (ln ? "ln st-" + style : "bx st-" + style), style:`--c:${c};--t:${Math.min(st.thick || 4, 6)}px;--tc:${contrastText(c)}` },
    ln ? [h("span", { class:"line" }), st.cap && st.cap !== "none" ? [h("span", { class:`cap l cap-${st.cap}` }), h("span", { class:`cap r cap-${st.cap}` })] : null] : h("span", { class:"box" }));
}
function legend(){
  const vs = vendorsSorted(), trs = tradesSorted();
  return h("section", { class:"legend" },
    h("div", { class:"lg-t" }, h("b", { text: t("legend") }), h("small", { class:"muted", text: t("legendLead") })),
    vs.length ? h("div", { class:"lg-items" }, h("small", { class:"lg-cap", text: t("vendor") }),
      vs.map(x => h("button", { class:"lg-item" + (S.flt.vendors.has(x.id) ? " on" : ""), onclick: () => toggleSet(S.flt.vendors, x.id), title: t("clickToFilter") },
        h("i", { class:"vsw", style:`background:${scrC(x.color)}` }), h("span", { text: x.name })))) : null,
    trs.length ? h("div", { class:"lg-items" }, h("small", { class:"lg-cap", text: t("trade") }),
      trs.map(x => h("button", { class:"lg-item" + (S.flt.trades.has(x.id) ? " on" : ""), onclick: () => toggleSet(S.flt.trades, x.id), title: t("clickToFilter") },
        styleSample({ color: "#5b6675", style: x.style, thick: x.thick, cap: x.cap || "dot" }), h("span", { text: x.name })))) : null,
    h("div", { class:"lg-items sec2" }, h("span", { class:"lg-key" }, h("span", { class:"offsw" }), t("offDay")), h("span", { class:"lg-key" }, h("span", { class:"nd static" }, "!"), t("hasNote")),
      h("span", { class:"lg-key red" }, t("importantRed")), h("span", { class:"lg-key" }, h("span", { class:"dia static" }), t("milestone"))));
}

/* ---------- goals strip (月間目標) ---------- */
const WIRE = { "赤":"#d7262b", "白":"#ffffff", "黄":"#f5b800", "緑":"#2fae4e", "青":"#1f4e9c" };
function goalsStrip(){
  const m = S.D.months.get(S.month) || {};
  const goals = (m.goals || []).filter(Boolean);
  return h("section", { class:"goals" + (canEdit() ? " editable" : ""), onclick: canEdit() ? openMonth : null },
    h("div", { class:"g-lab" }, icon("flag"), h("b", { text: t("monthGoals") })),
    h("ol", { class:"g-list" }, goals.length ? goals.map(g => h("li", { text: g })) : h("li", { class:"muted", text: canEdit() ? t("goalsEmptyEdit") : t("goalsEmpty") })),
    m.wire ? h("div", { class:"g-wire" }, h("small", { text: t("wireColor") }), h("span", { class:"wire-sw", style:`background:${WIRE[m.wire] || m.wire}` }), h("b", { text: m.wire })) : null,
    m.note ? h("div", { class:"g-note" }, icon("info"), h("span", { text: m.note })) : null,
    canEdit() ? h("span", { class:"g-edit" }, icon("edit")) : null);
}

/* ---------- modal ---------- */
function modal({ title, body, foot, cls, onClose, icon: ic }){
  const close = () => { ov.classList.add("out"); setTimeout(() => ov.remove(), 160); removeEventListener("keydown", onKey); onClose?.(); };
  const onKey = e => { if (e.key === "Escape") close(); };
  const box = h("div", { class:"modal " + (cls || ""), role:"dialog", "aria-modal":"true", "aria-label": title },
    h("div", { class:"m-h" }, ic ? icon(ic) : null, h("h3", { text: title }), h("button", { class:"icon-btn", "aria-label": t("close"), onclick: close }, icon("x"))),
    h("div", { class:"m-b" }, body), foot ? h("div", { class:"m-f" }, foot) : null);
  const ov = h("div", { class:"overlay" + (cls?.includes("drawer") ? " side" : ""), onmousedown: e => { if (e.target === ov) close(); } }, box);
  document.body.append(ov); addEventListener("keydown", onKey);
  setTimeout(() => box.querySelector("[autofocus]")?.focus(), 30);
  return close;
}
function confirmBox(msg, ok, danger){
  return new Promise(res => {
    let done = false;
    const close = modal({ title: t("confirm"), cls:"sm", body: h("p", { class:"confirm-msg", text: msg }), onClose: () => { if (!done) res(false); },
      foot: [h("button", { class:"btn ghost", onclick: () => close() }, t("cancel")), h("button", { class:"btn " + (danger ? "danger" : "primary"), autofocus:true, onclick: () => { done = true; res(true); close(); } }, ok || t("ok"))] });
  });
}
const field = (label, input, hint, cls) => h("label", { class:"field " + (cls || "") }, h("span", { class:"f-l", text: label }), input, hint ? h("small", { class:"f-h", text: hint }) : null);
function sel(value, opts, onchange, extra){
  return h("select", { onchange, ...(extra || {}) }, opts.map(o => Array.isArray(o.group)
    ? h("optgroup", { label:o.label }, o.group.map(x => h("option", { value:x.value, selected: x.value === value || null, text:x.label })))
    : h("option", { value:o.value, selected: o.value === value || null, text:o.label })));
}
function areaOptions(){
  return groupsSorted().map(g => { const kids = childrenOf(g.id); return kids.length ? { label:g.name, group: kids.map(a => ({ value:a.id, label:`${g.name} ${a.name}` })) } : { value:g.id, label:g.name }; });
}
function colorInput(value, onchange){
  const wrap = h("div", { class:"color-in" });
  const inp = h("input", { type:"color", value: value || "#0aa3e0", oninput: e => { onchange(e.target.value); mark(); } });
  const sw = PALETTE.map(c => h("button", { type:"button", class:"csw", style:`background:${c}`, "data-c": c, "aria-label": c, onclick: () => { inp.value = c; onchange(c); mark(); } }));
  const mark = () => sw.forEach(b => b.classList.toggle("on", b.dataset.c.toLowerCase() === inp.value.toLowerCase()));
  wrap.append(...sw, inp); mark(); return wrap;
}
function styleEditor(obj, onchange, o = { color:true, pattern:true }){
  const prev = h("div", { class:"style-prev" });
  const upd = () => { prev.innerHTML = ""; prev.append(styleSample({ color: obj.color || NEUTRAL, style: obj.style || "line", thick: obj.thick || 4, cap: obj.cap || "dot" }, "line"), styleSample({ color: obj.color || NEUTRAL, style: obj.style || "line", thick: obj.thick || 4 }, "bar")); onchange?.(); };
  const box = h("div", { class:"style-ed" },
    o.color ? field(t("color"), colorInput(obj.color, c => { obj.color = c; upd(); })) : null,
    o.pattern ? h("div", { class:"f-row" },
      field(t("lineStyle"), sel(linePat(obj.style), STYLES.map(s => ({ value:s, label:t("st_" + s) })), e => { obj.style = e.target.value; upd(); })),
      field(t("thickness"), sel(String(obj.thick || 4), [2,3,4,5,6,8].map(n => ({ value:String(n), label:n + "px" })), e => { obj.thick = Number(e.target.value); upd(); })),
      field(t("endCap"), sel(obj.cap || "dot", CAPS.map(s => ({ value:s, label:t("cap_" + s) })), e => { obj.cap = e.target.value; upd(); }))) : null,
    field(t("preview") + "（" + t("modeLine") + " / " + t("modeBar") + "）", prev));
  upd(); return box;
}

/* ---------- task editor ---------- */
function openTask(id, preset){
  const tk = id ? S.D.tasks.get(id) : null;
  if (id && !tk) return;
  if (!canEdit()) return tk && viewTask(tk);
  const isNew = !tk;
  const d = tk ? JSON.parse(JSON.stringify(tk)) : { area: preset?.area || leafRows()[0]?.area.id || "", name:"", sub:"", trade:"", vendor:"", kind:"work", start: preset?.start || today(), end: preset?.end || preset?.start || today(), important:false, note:"", qty:"", done:false };
  if (!d.end) d.end = d.start;
  const custom = { color: d.color || "", style: d.style ? linePat(d.style) : "", thick: d.thick || 0, cap: d.cap || "" };
  const info = h("small", { class:"f-h" });
  const updInfo = () => { if (isValidDate(d.start) && isValidDate(d.end) && d.end >= d.start) info.textContent = t("durInfo", { n: diffDays(d.end, d.start) + 1, w: workdays(d.start, d.end) }); else info.textContent = t("badRange"); };
  const endIn = h("input", { type:"date", value: d.end, onchange: e => { d.end = e.target.value; updInfo(); } });
  const startIn = h("input", { type:"date", value: d.start, onchange: e => { const len = diffDays(d.end, d.start); d.start = e.target.value; if (d.end < d.start || isNew) { d.end = addDays(d.start, Math.max(0, len)); endIn.value = d.end; } updInfo(); } });
  const tradeSel = sel(d.trade, [{ value:"", label:"—" }, ...tradesSorted().map(x => ({ value:x.id, label:x.name }))], e => { d.trade = e.target.value; const tr = S.D.trades.get(d.trade); if (tr?.vendor && !d.vendor){ d.vendor = tr.vendor; vendSel.value = d.vendor; } });
  const vendSel = sel(d.vendor, [{ value:"", label:"—" }, ...vendorsSorted().map(x => ({ value:x.id, label:x.name }))], e => { d.vendor = e.target.value; });
  const custBox = h("div", { class:"cust" + (custom.color || custom.style ? " open" : "") });
  const custToggle = h("button", { type:"button", class:"link-btn", onclick: () => custBox.classList.toggle("open") }, icon("palette"), t("customStyle"));
  const baseSt = () => styleOf({ ...d, color:"", style:"", thick:0, cap:"" });
  if (!custom.color && !custom.style){ const b = baseSt(); Object.assign(custom, { color:b.color, style:b.pattern, thick:b.thick, cap:b.cap, _auto:true }); }
  else { const b = baseSt(); custom.color ||= b.color; custom.style ||= b.pattern; custom.thick ||= b.thick; custom.cap ||= b.cap; }
  custBox.append(h("p", { class:"muted small", text: t("customLead") }), styleEditor(custom, () => { custom._auto = false; }),
    h("button", { type:"button", class:"btn sm ghost", onclick: () => { const b = baseSt(); Object.assign(custom, { color:b.color, style:b.pattern, thick:b.thick, cap:b.cap, _auto:true, _reset:true }); custBox.classList.remove("open"); toast(t("styleReset")); } }, icon("refresh"), t("useDefault")));
  const kindSeg = h("div", { class:"seg sm" }, [["work","kind_work"],["ms","kind_ms"]].map(([v, k]) => h("button", { type:"button", "aria-pressed": String(d.kind === v), onclick: e => { d.kind = v; kindSeg.querySelectorAll("button").forEach(b => b.setAttribute("aria-pressed", String(b === e.currentTarget))); endField.style.display = v === "ms" ? "none" : ""; }, text: t(k) })));
  const endField = field(t("end"), endIn); if (d.kind === "ms") endField.style.display = "none";
  const body = h("form", { class:"form", onsubmit: e => { e.preventDefault(); save(); } },
    field(t("taskName"), h("input", { value: d.name, autofocus:true, placeholder: t("taskNamePh"), oninput: e => d.name = e.target.value, list:"dl-names" })),
    h("datalist", { id:"dl-names" }, [...new Set(list("tasks").map(x => x.name).filter(Boolean))].slice(0, 200).map(n => h("option", { value:n }))),
    field(t("subLabel"), h("input", { value: d.sub, placeholder: t("subLabelPh"), oninput: e => d.sub = e.target.value }), t("subLabelHint")),
    h("div", { class:"f-row" }, field(t("area"), sel(d.area, areaOptions(), e => d.area = e.target.value)), field(t("kind"), kindSeg)),
    h("div", { class:"f-row" }, field(t("start"), startIn), endField),
    info,
    h("div", { class:"f-row" }, field(t("trade"), tradeSel), field(t("vendor"), vendSel)),
    h("div", { class:"f-row" }, field(t("qty"), h("input", { value: d.qty, placeholder: t("qtyPh"), oninput: e => d.qty = e.target.value })),
      field(t("flags"), h("div", { class:"checks" },
        h("label", { class:"chk" }, h("input", { type:"checkbox", checked: d.important, onchange: e => d.important = e.target.checked }), h("span", { class:"red", text: t("important") })),
        h("label", { class:"chk" }, h("input", { type:"checkbox", checked: d.done, onchange: e => d.done = e.target.checked }), h("span", { text: t("doneLbl") }))))),
    field(t("noteCaution"), h("textarea", { rows:3, placeholder: t("notePh"), oninput: e => d.note = e.target.value }, d.note || "")),
    custToggle, custBox,
    tk ? h("div", { class:"meta" }, icon("clock"), h("span", { text: [tk.createdBy ? t("createdBy", { name: tk.createdBy, time: fmtTime(tk.createdAt) }) : "", tk.updatedBy ? t("updatedBy", { name: tk.updatedBy, time: fmtTime(tk.updatedAt) }) : ""].filter(Boolean).join("　") })) : null,
    h("button", { type:"submit", hidden:true }));
  updInfo();
  const close = modal({ title: isNew ? t("newTask") : t("editTask"), icon: "gantt", cls:"drawer", body, foot: [
    !isNew ? h("button", { class:"btn ghost danger-t", onclick: () => { close(); deleteTask({ ...tk, id }); } }, icon("trash"), t("delete")) : null,
    !isNew ? h("button", { class:"btn ghost", onclick: () => { close(); dupTask(tk); } }, icon("copy"), t("duplicate")) : null,
    h("div", { class:"tb-space" }),
    h("button", { class:"btn ghost", onclick: () => close() }, t("cancel")),
    h("button", { class:"btn primary", onclick: () => save() }, icon("check"), t("save"))] });
  async function save(){
    if (!d.area) return toast(t("needArea"), true);
    if (!isValidDate(d.start)) return toast(t("badRange"), true);
    if (d.kind === "ms") d.end = d.start;
    if (!isValidDate(d.end) || d.end < d.start) return toast(t("badRange"), true);
    if (!d.name.trim() && !d.sub.trim()) return toast(t("needName"), true);
    const out = { ...d, name: d.name.trim(), sub: d.sub.trim() };
    if (custom._reset || custom._auto){ delete out.color; delete out.style; delete out.thick; delete out.cap; }
    else { out.color = custom.color; out.style = custom.style; out.thick = custom.thick; out.cap = custom.cap; }
    if (!isNew && (out.area !== tk.area || out.start !== tk.start)) delete out.lane;
    const nid = isNew ? rid() : id;
    rememberPick(out);
    S.D.tasks.set(nid, { ...stamp(out, isNew), id: nid }); close();
    if (isNew) flashTask(nid); else render();
    try { await saveDoc(COL.tasks, nid, out, isNew); toast(isNew ? t("added") : t("saved")); } catch {}
  }
}
function dupTask(tk){
  document.querySelectorAll(".overlay").forEach(o => o.remove());
  const len = diffDays(tk.end || tk.start, tk.start);
  const s = addDays(tk.end || tk.start, 1);
  const copy = { ...tk, start: s, end: addDays(s, len), done:false };
  ["id","lane","createdAt","createdBy","updatedAt","updatedBy"].forEach(k => delete copy[k]);
  placeTask(copy, t("duplicated"));
}
function viewTask(tk){
  const st = styleOf(tk), end = tk.kind === "ms" ? tk.start : tk.end || tk.start;
  modal({ title: tk.name || tk.sub || t("untitled"), icon:"gantt", cls:"drawer", body: h("div", { class:"detail" },
    h("div", { class:"d-hero", style:`--c:${st.color}` }, styleSample(st), h("div", {}, h("b", { class: tk.important ? "red" : "", text: tk.name || tk.sub }), tk.name && tk.sub ? h("div", { class:"muted", text: tk.sub }) : null)),
    h("dl", { class:"kv" },
      h("dt", { text: t("period") }), h("dd", { text: tk.kind === "ms" ? fmtYMD(tk.start) : `${fmtYMD(tk.start)} – ${fmtYMD(end)}` }),
      h("dt", { text: t("duration") }), h("dd", { text: t("durInfo", { n: diffDays(end, tk.start) + 1, w: workdays(tk.start, end) }) }),
      h("dt", { text: t("area") }), h("dd", { text: areaLabel(tk.area) }),
      h("dt", { text: t("trade") }), h("dd", { text: trName(tk.trade) || "—" }),
      h("dt", { text: t("vendor") }), h("dd", { text: vName(tk.vendor) || "—" }),
      tk.qty ? [h("dt", { text: t("qty") }), h("dd", { text: tk.qty })] : null,
      h("dt", { text: t("status") }), h("dd", { text: tk.done ? t("doneLbl") : t("planned") })),
    tk.note ? h("div", { class:"note-box" }, icon("alert"), h("div", {}, h("b", { text: t("noteCaution") }), h("p", { text: tk.note }))) : null,
    tk.updatedBy ? h("div", { class:"meta" }, icon("clock"), h("span", { text: t("updatedBy", { name: tk.updatedBy, time: fmtTime(tk.updatedAt) }) })) : null,
    isPhone() ? null : h("p", { class:"muted small", text: t("viewOnlyHint") })) });
}

/* ---------- events / duty / month ---------- */
function openEvent(id, day){
  const ev = id ? S.D.events.get(id) : null;
  if (!canEdit()){ if (ev) modal({ title: ev.name, icon:"calendar", cls:"sm", body: h("p", { text: `${fmtYMD(ev.start)}${ev.end && ev.end !== ev.start ? " – " + fmtYMD(ev.end) : ""}` }) }); return; }
  const d = ev ? { ...ev } : { name:"", start: day, end: day, color:"#1c2430" };
  const presets = ["安全衛生協議会","月間工程会議","週間工程会議","品質巡回","既済検査","集約規制","安全パトロール","立会検査"];
  const close = modal({ title: ev ? t("editEvent") : t("addEvent"), icon:"calendar", cls:"sm", body: h("form", { class:"form", onsubmit: e => { e.preventDefault(); save(); } },
    field(t("eventName"), h("input", { value: d.name, autofocus:true, list:"dl-ev", oninput: e => d.name = e.target.value })),
    h("datalist", { id:"dl-ev" }, [...new Set([...presets, ...list("events").map(x => x.name)])].map(n => h("option", { value:n }))),
    h("div", { class:"f-row" }, field(t("start"), h("input", { type:"date", value: d.start, onchange: e => { d.start = e.target.value; if (d.end < d.start) d.end = d.start; } })), field(t("end"), h("input", { type:"date", value: d.end, onchange: e => d.end = e.target.value }))),
    field(t("color"), colorInput(d.color, c => d.color = c)), h("button", { type:"submit", hidden:true })),
    foot: [ev ? h("button", { class:"btn ghost danger-t", onclick: async () => { close(); S.D.events.delete(id); render(); try { await delDoc(COL.events, id); } catch {} } }, icon("trash"), t("delete")) : null,
      h("div", { class:"tb-space" }), h("button", { class:"btn ghost", onclick: () => close() }, t("cancel")), h("button", { class:"btn primary", onclick: () => save() }, t("save"))] });
  async function save(){
    if (!d.name.trim()) return toast(t("needName"), true);
    if (!isValidDate(d.start) || (d.end && d.end < d.start)) return toast(t("badRange"), true);
    const nid = id || rid(); const out = { ...d, name: d.name.trim(), end: d.end || d.start }; delete out.id;
    S.D.events.set(nid, { ...out, id: nid }); close(); render();
    try { await saveDoc(COL.events, nid, out, !id); } catch {}
  }
}
function openWitness(id, day){
  const w0 = id ? S.D.witness.get(id) : null;
  const AR = [...S.D.areas.values()], groups = AR.filter(a => !a.parent).map(a => a.name);
  const subsOf = g => { const ga = AR.find(a => !a.parent && a.name === g); return (ga ? AR.filter(a => a.parent === ga.id) : AR.filter(a => a.parent)).map(a => a.name); };
  const usedPlaces = g => list("witness").filter(x => !g || x.group === g).map(x => x.place);
  if (!canEdit()){ if (w0) modal({ title: t("witness"), icon:"eye", cls:"sm", body: h("p", { text: `${fmtYMD(w0.date)} ${w0.time || ""} ${w0.group || ""} ${w0.place || ""} ${w0.text || ""}` }) }); return; }
  const d = w0 ? { ...w0 } : { date: day, time:"", group:"", place:"", text:"", kind:"" };
  const dlp = h("datalist", { id:"dl-wp" }); const fillP = () => { dlp.innerHTML = ""; dlp.append(...[...new Set([...subsOf(d.group), ...usedPlaces(d.group)].filter(Boolean))].map(n => h("option", { value:n }))); }; fillP();
  const close = modal({ title: w0 ? t("editWitness") : t("addWitness"), icon:"eye", cls:"sm", body: h("form", { class:"form", onsubmit: e => { e.preventDefault(); save(); } },
    h("div", { class:"f-row" }, field(t("dateL"), h("input", { type:"date", value: d.date, onchange: e => d.date = e.target.value })), field(t("time"), h("input", { type:"time", value: d.time || "", onchange: e => d.time = e.target.value }))),
    h("div", { class:"f-row" },
      field(t("placeGroup"), h("input", { value: d.group || "", list:"dl-wg", placeholder: groups[0] || "", oninput: e => { d.group = e.target.value; fillP(); } })),
      field(t("place"), h("input", { value: d.place || "", list:"dl-wp", placeholder:"P4 / A2 …", oninput: e => d.place = e.target.value }))),
    h("datalist", { id:"dl-wg" }, [...new Set([...groups, ...list("witness").map(x => x.group)].filter(Boolean))].map(n => h("option", { value:n }))), dlp,
    field(t("witnessText"), h("input", { value: d.text || "", autofocus:true, list:"dl-wt", oninput: e => d.text = e.target.value })),
    h("datalist", { id:"dl-wt" }, [...new Set(["配筋検査","コンクリート打設確認","型枠検査","足場解体前検査","工場検査","材料検収","無収縮打設確認", ...list("witness").map(x => x.text)].filter(Boolean))].map(n => h("option", { value:n }))),
    field(t("witnessKind"), sel(d.kind || "", [{ value:"", label:t("wk_std") }, { value:"remote", label:t("wk_remote") }, { value:"nexco", label:t("wk_nexco") }], e => d.kind = e.target.value)), h("button", { type:"submit", hidden:true })),
    foot: [w0 ? h("button", { class:"btn ghost danger-t", onclick: async () => { close(); S.D.witness.delete(id); render(); try { await delDoc(COL.witness, id); } catch {} } }, icon("trash"), t("delete")) : null,
      h("div", { class:"tb-space" }), h("button", { class:"btn ghost", onclick: () => close() }, t("cancel")), h("button", { class:"btn primary", onclick: () => save() }, t("save"))] });
  async function save(){
    if (!isValidDate(d.date)) return toast(t("badRange"), true);
    if (!(d.text || "").trim() && !(d.place || "").trim() && !(d.group || "").trim()) return toast(t("needName"), true);
    const nid = id || rid(); const out = { ...d, text: (d.text || "").trim(), place: (d.place || "").trim(), group: (d.group || "").trim() }; delete out.id;
    S.D.witness.set(nid, { ...out, id: nid }); close(); render();
    try { await saveDoc(COL.witness, nid, out, !id); } catch {}
  }
}
/* one day (or a range of days) of a user-defined bottom row */
function openRowCell(id, day){
  const def = bottomRowDefs().find(r => r.id === id); if (!def || !canEdit()) return;
  const lines = (def.lines && def.lines.length ? def.lines : [""]).slice(0, 8);
  const cur = rowVal(id, day) || []; const vals = lines.map((_, i) => cur[i] ?? ""); const rg = { start: day, end: day };
  let endIn;
  const close = modal({ title: def.name, icon:"list", cls:"sm", body: h("form", { class:"form", onsubmit: e => { e.preventDefault(); save(); } },
    h("div", { class:"f-row" }, field(t("start"), h("input", { type:"date", value: rg.start, onchange: e => { rg.start = e.target.value; if (rg.end < rg.start){ rg.end = rg.start; endIn.value = rg.end; } } })),
      field(t("end"), (endIn = h("input", { type:"date", value: rg.end, onchange: e => rg.end = e.target.value })))),
    ...lines.map((lb, i) => { const inp = h("input", { value: vals[i], list: def.flag && i === 0 ? "dl-rcf" : null, autofocus: i === 0 || null, oninput: e => vals[i] = e.target.value });
      return field(lb || def.name, def.flag && i === 0 ? h("div", { class:"seg-in" }, inp, ["有","無"].map(v => h("button", { type:"button", class:"btn ghost sm", onclick: () => { vals[0] = v; inp.value = v; } }, v))) : inp); }),
    def.flag ? h("datalist", { id:"dl-rcf" }, ["有","無"].map(v => h("option", { value:v }))) : null, h("button", { type:"submit", hidden:true })),
    foot: [h("button", { class:"btn ghost danger-t", onclick: () => { vals.fill(""); save(); } }, icon("trash"), t("clear")), h("div", { class:"tb-space" }), h("button", { class:"btn ghost", onclick: () => close() }, t("cancel")), h("button", { class:"btn primary", onclick: () => save() }, t("save"))] });
  function save(){
    if (!isValidDate(rg.start) || (rg.end && rg.end < rg.start)) return toast(t("badRange"), true);
    const v = { ...(S.D.rv.get(id)?.v || {}) }; const empty = vals.every(x => !String(x).trim());
    for (let d = rg.start, n = 0; d <= (rg.end || rg.start) && n < 400; d = addDays(d, 1), n++){ if (empty) delete v[d]; else v[d] = vals.map(x => String(x).trim()); }
    close(); saveRowVals(id, v);
  }
}
const HAZ = ["墜落・転落災害","墜落・転落災害の防止","公衆災害","公衆災害の防止","重機災害","建設機械災害","はさまれ・巻き込まれ災害","倒壊・崩壊災害"];
const MEAS = ["足場点検の実施","悪天候時の点検実施","周囲の確認","墜落制止用器具の着用・使用","組立完了・使用前の点検実施","足場使用前の点検実施","現地にあった作業計画とその実施","道路際土留の点検実施","回転部の防護措置","交通誘導員を計画通り配置する","第三者を明確に誘導する","OP・手元間の合図実施","休暇中の飛散防止、雨対策"];
function openDuty(id, day){
  const du = id ? S.D.duty.get(id) : null;
  if (!canEdit()) return;
  const last = dutyIn("0000-00-00", "9999-12-31").filter(x => x.start < (day || "9999")).pop();
  const d = du ? JSON.parse(JSON.stringify(du)) : { start: day, end: addDays(day, 6), person:"", vendor:"", hazards: last?.hazards ? [...last.hazards] : ["","",""], measures: last?.measures ? [...last.measures] : ["","",""] };
  const used = (k, base) => [...new Set([...base, ...list("duty").flatMap(x => x[k] || [])].filter(Boolean))];
  const close = modal({ title: du ? t("editDuty") : t("addDuty"), icon:"shield", body: h("form", { class:"form", onsubmit: e => { e.preventDefault(); save(); } },
    h("div", { class:"f-row" }, field(t("start"), h("input", { type:"date", value: d.start, onchange: e => d.start = e.target.value })), field(t("end"), h("input", { type:"date", value: d.end, onchange: e => d.end = e.target.value }))),
    h("div", { class:"f-row" },
      field(t("dutyCoFull", { co: S.D.project?.company || t("ourCompany") }), h("input", { value: d.person, autofocus:true, list:"dl-mem", oninput: e => d.person = e.target.value })),
      field(t("dutyVendor"), sel(d.vendor, [{ value:"", label:"—" }, ...vendorsSorted().map(x => ({ value:x.id, label:x.name }))], e => d.vendor = e.target.value))),
    h("datalist", { id:"dl-mem" }, [...new Set([...members().map(m => m.name), ...list("duty").map(x => x.person)])].filter(Boolean).map(n => h("option", { value:n }))),
    h("fieldset", {}, h("legend", { text: t("hazards") }), [0,1,2].map(i => h("input", { value: d.hazards[i] || "", list:"dl-haz", oninput: e => d.hazards[i] = e.target.value }))),
    h("fieldset", {}, h("legend", { text: t("measures") }), [0,1,2].map(i => h("input", { value: d.measures[i] || "", list:"dl-meas", oninput: e => d.measures[i] = e.target.value }))),
    h("datalist", { id:"dl-haz" }, used("hazards", HAZ).map(n => h("option", { value:n }))),
    h("datalist", { id:"dl-meas" }, used("measures", MEAS).map(n => h("option", { value:n }))),
    h("button", { type:"submit", hidden:true })),
    foot: [du ? h("button", { class:"btn ghost danger-t", onclick: async () => { close(); S.D.duty.delete(id); render(); try { await delDoc(COL.duty, id); } catch {} } }, icon("trash"), t("delete")) : null,
      h("div", { class:"tb-space" }), h("button", { class:"btn ghost", onclick: () => close() }, t("cancel")), h("button", { class:"btn primary", onclick: () => save() }, t("save"))] });
  async function save(){
    if (!isValidDate(d.start) || !isValidDate(d.end) || d.end < d.start) return toast(t("badRange"), true);
    const nid = id || rid(); const out = { ...d }; delete out.id;
    S.D.duty.set(nid, { ...out, id: nid }); close(); render();
    try { await saveDoc(COL.duty, nid, out, !id); } catch {}
  }
}
function openMonth(){
  if (!canEdit()) return;
  const cur = S.D.months.get(S.month) || {};
  const d = { goals: [...(cur.goals || []), "", "", ""].slice(0, 3), wire: cur.wire || "", note: cur.note || "" };
  const close = modal({ title: t("monthSettings", { m: fmtMonth(S.month) }), icon:"flag", cls:"sm", body: h("form", { class:"form", onsubmit: e => { e.preventDefault(); save(); } },
    h("fieldset", {}, h("legend", { text: t("monthGoals") }), [0,1,2].map(i => h("input", { value: d.goals[i], list:"dl-goal", autofocus: i === 0 || null, oninput: e => d.goals[i] = e.target.value }))),
    h("datalist", { id:"dl-goal" }, [...HAZ.filter(x => x.endsWith("防止")), "建設機械災害の防止","はさまれ・巻き込まれ災害の防止","墜落・転落災害の防止"].map(n => h("option", { value:n }))),
    field(t("wireColor"), h("div", { class:"chips" }, ["", ...Object.keys(WIRE)].map(k => h("button", { type:"button", class:"chip" + (d.wire === k ? " on" : ""), onclick: e => { d.wire = k; e.currentTarget.parentNode.querySelectorAll(".chip").forEach(c => c.classList.toggle("on", c === e.currentTarget)); } },
      k ? h("i", { class:"sw", style:`background:${WIRE[k]}` }) : null, h("span", { text: k || t("none") }))))),
    field(t("monthNote"), h("textarea", { rows:2, oninput: e => d.note = e.target.value }, d.note)),
    h("button", { type:"submit", hidden:true })),
    foot: [h("div", { class:"tb-space" }), h("button", { class:"btn ghost", onclick: () => close() }, t("cancel")), h("button", { class:"btn primary", onclick: () => save() }, t("save"))] });
  async function save(){
    const out = { goals: d.goals.map(s => s.trim()), wire: d.wire, note: d.note.trim() };
    S.D.months.set(S.month, out); close(); render();
    try { await write(`${COL.months}/${S.month}`, stamp(out)); } catch {}
  }
}

/* ---------- recent updates ---------- */
function openRecent(){
  const items = [...list("tasks").map(x => ({ ...x, _k:"task" })), ...list("events").map(x => ({ ...x, _k:"event" })), ...list("duty").map(x => ({ ...x, name: t("duty") + " " + (x.person || ""), _k:"duty" }))]
    .filter(x => x.updatedAt).sort((a, b) => b.updatedAt - a.updatedAt).slice(0, 25);
  const st = S.pending ? "saving" : store?.mode === "local" ? "local" : S.sync;
  modal({ title: t("recent"), icon:"clock", cls:"sm", body: h("div", {},
    h("div", { class:"conn-row" }, h("span", { class:"sync-pill s-" + st }, h("i"), h("span", { text: t("sync_" + st) })), h("small", { class:"muted", text: store?.mode === "local" ? t("conn_local") : t("conn_remote") + " · " + (store?.label || "") }),
      h("button", { class:"btn sm ghost", onclick: async () => { try { await store.refresh?.(); toast(t("reloaded")); } catch {} } }, icon("refresh"), t("reload"))),
    items.length ? h("ul", { class:"recent" }, items.map(x => h("li", { onclick: x._k === "task" ? () => { document.querySelector(".overlay")?.remove(); openTask(x.id); } : null },
      h("b", { text: x.name || x.sub || t("untitled") }), h("small", { class:"muted", text: `${x.updatedBy || "—"} · ${relTime(x.updatedAt)}${x.start ? " · " + fmtMD(x.start) : ""}` })))) : h("p", { class:"muted", text: t("noRecent") })) });
}

/* ---------- unlock / setup ---------- */
function openUnlock(){
  const eds = members();
  const d = { mid: ls.get("kt-lastmid", eds[0]?.id || ""), key:"" };
  if (!eds.some(m => m.id === d.mid)) d.mid = eds[0]?.id || "";
  const err = h("p", { class:"form-err" });
  const btn = h("button", { class:"btn primary", onclick: () => go() }, icon("unlock"), t("unlockBtn"));
  const close = modal({ title: t("unlockTitle"), icon:"key", cls:"sm", body: h("form", { class:"form", onsubmit: e => { e.preventDefault(); go(); } },
    h("p", { class:"muted small", text: t("unlockLead") }),
    field(t("whoAreYou"), sel(d.mid, eds.map(m => ({ value:m.id, label:`${m.name}（${t("role_" + m.role)}）` })), e => d.mid = e.target.value)),
    field(t("editKey"), h("input", { type:"password", autocomplete:"current-password", autofocus:true, oninput: e => d.key = e.target.value })),
    err, h("button", { type:"submit", hidden:true })),
    foot: [h("div", { class:"tb-space" }), h("button", { class:"btn ghost", onclick: () => close() }, t("cancel")), btn] });
  async function go(){
    if (!d.mid || !d.key) return;
    btn.disabled = true; err.textContent = "";
    const ok = await checkKey(d.key).catch(() => false);
    btn.disabled = false;
    if (!ok){ err.textContent = t("wrongKey"); return; }
    ls.set("kt-lastmid", d.mid); setAuth(d.mid); close(); render(); toast(t("unlockedMsg", { name: meName() }));
  }
}
function lockScreen(k){
  const eds = members();
  const d = S.lockForm ||= { mid: ls.get("kt-lastmid", ""), key:"" };
  if (!eds.some(m => m.id === d.mid)) d.mid = eds[0]?.id || "";
  const err = h("p", { class:"form-err" });
  const btn = h("button", { class:"btn primary lg", type:"submit" }, icon("unlock"), t("gateBtn"));
  const el = h("div", { class:"setup gate" },
    h("form", { class:"setup-card gate-card", onsubmit: async e => {
      e.preventDefault(); err.textContent = "";
      if (!d.mid || !d.key) return;
      btn.disabled = true;
      const ok = await checkKey(d.key).catch(() => false);
      btn.disabled = false;
      if (!ok){ err.textContent = t("wrongKey"); return; }
      ls.set("kt-lastmid", d.mid); setAuth(d.mid); S.lockForm = null; render(); toast(t("gateWelcome", { name: meName() }));
    } },
      h("div", { class:"setup-top" }, h("img", { src: LOGO, alt:"", class:"setup-logo" }), h("img", { src: APP_ICON, alt:"", class:"setup-icon" })),
      h("h1", { text: S.D.project?.name || t("appName") }), h("p", { class:"muted", text: t("gateLead") }),
      field(t("whoAreYou"), sel(d.mid, eds.map(m => ({ value:m.id, label:`${m.name}（${t("role_" + m.role)}）` })), e => d.mid = e.target.value)),
      field(t("editKey"), h("input", { type:"password", value: d.key, autocomplete:"current-password", oninput: e => d.key = e.target.value })),
      err, btn,
      h("div", { class:"setup-lang" }, [["ja","日本語"],["zh","中文"],["en","English"]].map(([k, n]) => h("button", { type:"button", class:"link-btn" + (S.lang === k ? " on" : ""), onclick: () => setLang(k), text:n })))));
  el.dataset.k = k;
  return el;
}
function setupScreen(){
  const d = S.setupForm ||= { proj:"", company:"淺沼組", name:"", key:"", key2:"", sample:true, busy:false };
  const err = h("p", { class:"form-err" });
  const btn = h("button", { class:"btn primary lg" + (d.busy ? " busy" : ""), type:"submit", disabled: d.busy || null }, icon("check"), t("setupStart"));
  return h("div", { class:"setup" },
    h("form", { class:"setup-card", onsubmit: async e => {
      e.preventDefault(); err.textContent = "";
      if (!d.name.trim()) return err.textContent = t("needYourName");
      if (d.key.length < 6) return err.textContent = t("keyTooShort");
      if (d.key !== d.key2) return err.textContent = t("keyMismatch");
      btn.disabled = true; d.busy = true;
      try { await runSetup(d); S.setupForm = null; render(); } catch (x) { console.error(x); d.busy = false; const e2 = $(".setup .form-err"); if (e2) e2.textContent = t("errSave"); const b2 = $(".setup .btn.primary"); if (b2) b2.disabled = false; }
    } },
      h("div", { class:"setup-top" }, h("img", { src: LOGO, alt:"", class:"setup-logo" }), h("img", { src: APP_ICON, alt:"", class:"setup-icon" })),
      h("h1", { text: t("setupTitle") }), h("p", { class:"muted", text: t("setupLead") }),
      field(t("projName"), h("input", { value: d.proj, placeholder:"名神高速道路　蔵人高架橋他７橋耐震補強工事", oninput: e => d.proj = e.target.value })),
      h("div", { class:"f-row" }, field(t("company"), h("input", { value: d.company, oninput: e => d.company = e.target.value })), field(t("yourName"), h("input", { value: d.name, autocomplete:"name", oninput: e => d.name = e.target.value }))),
      h("div", { class:"f-row" }, field(t("editKey"), h("input", { type:"password", value: d.key, autocomplete:"new-password", oninput: e => d.key = e.target.value }), t("keyHint")), field(t("editKey2"), h("input", { type:"password", value: d.key2, autocomplete:"new-password", oninput: e => d.key2 = e.target.value }))),
      h("div", { class:"radio-cards" },
        [[true,"setupSample","setupSampleSub"],[false,"setupEmpty","setupEmptySub"]].map(([v, a, b]) => h("label", { class:"rcard" }, h("input", { type:"radio", name:"smp", checked: d.sample === v, onchange: () => d.sample = v }), h("b", { text: t(a) }), h("small", { text: t(b) })))),
      err, btn,
      h("div", { class:"setup-lang" }, [["ja","日本語"],["zh","中文"],["en","English"]].map(([k, n]) => h("button", { type:"button", class:"link-btn" + (S.lang === k ? " on" : ""), onclick: () => setLang(k), text:n })))));
}
async function runSetup(d){
  const mid = rid(), name = d.name.trim();
  const team = { members:[{ id: mid, name, role:"admin" }] };
  if (d.sample) ["中谷","内藤","河本","橋本"].forEach(n => { if (n !== name) team.members.push({ id: rid(), name: n, role:"editor" }); });
  const sec = await makeSecurity(d.key);
  S.settingUp = true;
  S.D.team = team; S.D.security = sec; setAuth(mid);
  try { await setupWrites(); } finally { S.settingUp = false; }
  async function setupWrites(){
  const proj = { name: d.proj.trim() || (d.sample ? "名神高速道路　蔵人高架橋他７橋耐震補強工事" : t("appName")), company: d.company.trim(),
    period: d.sample ? { start:"2023-04-04", end:"2027-09-09" } : { start:"", end:"" }, sections:{ month:{ ...SEC_DEF.month }, week:{ ...SEC_DEF.week } } };
  const hol = { jp:true, sat:true, sun:true, custom: d.sample ? [{ id: rid(), start:"2026-12-28", end:"2027-01-03", name:"冬季休暇", type:"off" }] : [] };
  await write(`${COL.config}/team`, stamp(team));
  await write(`${COL.config}/security`, sec);
  await write(`${COL.config}/project`, stamp(proj));
  await write(`${COL.config}/holidays`, stamp(hol));
  if (d.sample){ for (const [p, doc] of Object.entries(sampleData(name))) await write(p, doc); S.month = "2026-12"; }
  }
  restoreAuth();
  toast(t("setupDone"));
}

/* ---------- settings ---------- */
const TABS = [
  ["project","info","tab_project"],["areas","layers","tab_areas"],["vendors","truck","tab_vendors"],["trades","tool","tab_trades"],
  ["holidays","sun","tab_holidays"],["members","users","tab_members"],["security","shield","tab_security"],["display","palette","tab_display"],["data","db","tab_data"],
];
const EDIT_TABS = new Set(["project","areas","vendors","trades","holidays"]);
const ADMIN_TABS = new Set(["members","security"]);
let setTab = "project", setClose = null, setBody = null, setNav = null;
function openSettings(tab){
  if (setClose){ if (tab){ setTab = tab; drawSettings(); } return; }
  if (tab) setTab = tab;
  if (!canEdit() && (EDIT_TABS.has(setTab) || ADMIN_TABS.has(setTab))) setTab = tab && !canEdit() ? setTab : "display";
  setBody = h("div", { class:"set-body" });
  const nav = setNav = h("nav", { class:"set-nav" });
  setClose = modal({ title: t("settings"), icon:"gear", cls:"settings", body: h("div", { class:"set-wrap" }, nav, setBody), onClose: () => { setClose = null; setBody = null; setNav = null; } });
  drawSettings(nav);
}
function drawSettings(nav){
  nav = nav || setNav; if (!nav || !setBody) return;
  nav.innerHTML = "";
  TABS.forEach(([k, ic, lab]) => {
    const locked = (EDIT_TABS.has(k) && !canEdit()) || (ADMIN_TABS.has(k) && !isAdmin());
    nav.append(h("button", { class:"set-tab" + (setTab === k ? " on" : ""), onclick: () => { setTab = k; drawSettings(); } }, icon(ic), h("span", { text: t(lab) }), locked ? icon("lock", "sm lk") : null));
  });
  const sc = setBody.scrollTop;
  setBody.innerHTML = "";
  const locked = (EDIT_TABS.has(setTab) && !canEdit()) || (ADMIN_TABS.has(setTab) && !isAdmin());
  if (locked){
    setBody.append(h("div", { class:"locked" }, icon("lock"), h("h4", { text: t(ADMIN_TABS.has(setTab) ? "adminOnly" : "editOnly") }),
      !canEdit() ? h("button", { class:"btn primary", onclick: () => { setClose?.(); openUnlock(); } }, icon("key"), t("unlockBtn")) : null));
  }
  if (!locked || EDIT_TABS.has(setTab)){
    const fn = { project: setProject, areas: setAreas, vendors: setVendors, trades: setTrades, holidays: setHolidays, members: setMembers, security: setSecurity, display: setDisplay, data: setData }[setTab];
    if (!locked) setBody.append(...[].concat(fn()).filter(Boolean));
  }
  setBody.scrollTop = sc;
}
const refreshSettings = debounce(() => { if (setBody && !setBody.contains(document.activeElement)) drawSettings(); }, 120);
const card = (title, ic, ...kids) => h("section", { class:"s-card" }, title ? h("div", { class:"s-card-h" }, ic ? icon(ic) : null, h("h4", { text: title })) : null, ...kids);
const sw = (on, onchange) => h("label", { class:"switch" }, h("input", { type:"checkbox", role:"switch", checked: on, onchange }), h("i"));

async function saveCfg(name, patch){
  const cur = S.D[name] || {};
  const next = { ...cur, ...patch }; delete next.id;
  S.D[name] = next; if (name === "holidays") resetDayCache(); render();
  try { await write(`${COL.config}/${name}`, stamp(next)); } catch {}
}

function setProject(){
  const p = S.D.project || {};
  return [
    card(t("tab_project"), "info",
      field(t("projName"), h("input", { value: p.name || "", onchange: e => saveCfg("project", { name: e.target.value.trim() }) })),
      h("div", { class:"f-row" },
        field(t("company"), h("input", { value: p.company || "", onchange: e => saveCfg("project", { company: e.target.value.trim() }) })),
        field(t("projStart"), h("input", { type:"date", value: p.period?.start || "", onchange: e => saveCfg("project", { period: { ...(p.period || {}), start: e.target.value } }) })),
        field(t("projEnd"), h("input", { type:"date", value: p.period?.end || "", onchange: e => saveCfg("project", { period: { ...(p.period || {}), end: e.target.value } }) })))),
  ];
}

/* areas */
function setAreas(){
  const groups = groupsSorted();
  const addGroup = async () => {
    const id = rid(); const d = { name: t("newGroup"), parent:null, order: groups.length ? Math.max(...groups.map(g => g.order || 0)) + 1 : 0, note:"" };
    S.D.areas.set(id, { ...d, id }); drawSettings(); render();
    try { await saveDoc(COL.areas, id, d, true); } catch {}
    setTimeout(() => document.querySelector(`[data-aid="${id}"] input`)?.select(), 50);
  };
  const addChild = async g => {
    const kids = childrenOf(g.id); const id = rid();
    const d = { name: t("newArea"), parent: g.id, order: kids.length ? Math.max(...kids.map(k => k.order || 0)) + 1 : 0, note:"", minLanes:1 };
    S.D.areas.set(id, { ...d, id }); drawSettings(); render();
    try { await saveDoc(COL.areas, id, d, true); } catch {}
    setTimeout(() => document.querySelector(`[data-aid="${id}"] input`)?.select(), 50);
  };
  const upd = async (a, patch) => { const next = { ...a, ...patch }; S.D.areas.set(a.id, next); render(); try { await saveDoc(COL.areas, a.id, next); } catch {} };
  const move = async (arr, i, dir) => {
    const j = i + dir; if (j < 0 || j >= arr.length) return;
    const a = arr[i], b = arr[j]; const oa = a.order ?? i, ob = b.order ?? j;
    const na = { ...a, order: ob === oa ? j : ob }, nb = { ...b, order: ob === oa ? i : oa };
    S.D.areas.set(a.id, na); S.D.areas.set(b.id, nb); drawSettings(); render();
    try { await saveDoc(COL.areas, a.id, na); await saveDoc(COL.areas, b.id, nb); } catch {}
  };
  const del = async a => {
    const ids = [a.id, ...childrenOf(a.id).map(c => c.id)];
    const tks = list("tasks").filter(x => ids.includes(x.area));
    if (!await confirmBox(t("delAreaQ", { name: a.name, n: tks.length }), t("delete"), true)) return;
    ids.forEach(i => S.D.areas.delete(i)); tks.forEach(x => S.D.tasks.delete(x.id)); drawSettings(); render();
    try { for (const i of ids) await delDoc(COL.areas, i); for (const x of tks) await delDoc(COL.tasks, x.id); toast(t("deleted")); } catch {}
  };
  const ctl = (arr, i, a) => h("div", { class:"row-ctl" },
    h("button", { class:"icon-btn sm", "aria-label": t("moveUp"), disabled: i === 0 || null, onclick: () => move(arr, i, -1) }, icon("up")),
    h("button", { class:"icon-btn sm", "aria-label": t("moveDown"), disabled: i === arr.length - 1 || null, onclick: () => move(arr, i, 1) }, icon("down")),
    h("button", { class:"icon-btn sm danger-t", "aria-label": t("delete"), onclick: () => del(a) }, icon("trash")));
  return [
    card(t("tab_areas"), "layers", h("p", { class:"muted small", text: t("areasLead") }),
      h("div", { class:"tree" }, groups.map((g, gi) => h("div", { class:"tree-g" },
        h("div", { class:"tree-row g", "data-aid": g.id }, icon("layers"),
          h("input", { class:"in-name", value: g.name, onchange: e => upd(g, { name: e.target.value.trim() || g.name }) }),
          childrenOf(g.id).length ? null : h("input", { class:"in-note", value: g.note || "", placeholder: t("remarksPh"), onchange: e => upd(g, { note: e.target.value }) }),
          ctl(groups, gi, g)),
        childrenOf(g.id).map((a, ai, arr) => h("div", { class:"tree-row c", "data-aid": a.id }, h("span", { class:"tree-ln" }),
          h("input", { class:"in-name", value: a.name, onchange: e => upd(a, { name: e.target.value.trim() || a.name }) }),
          h("input", { class:"in-note", value: a.note || "", placeholder: t("remarksPh"), onchange: e => upd(a, { note: e.target.value }) }),
          h("label", { class:"in-lanes", title: t("minLanesHint") }, h("small", { text: t("minLanes") }), sel(String(a.minLanes || 1), [1,2,3,4,5].map(n => ({ value:String(n), label:String(n) })), e => upd(a, { minLanes: Number(e.target.value) }))),
          ctl(arr, ai, a))),
        h("button", { class:"link-btn add-child", onclick: () => addChild(g) }, icon("plus"), t("addSubArea"))))),
      h("button", { class:"btn", onclick: addGroup }, icon("plus"), t("addGroup"))),
  ];
}

/* vendors & trades share an editor */
function entityList(kind){
  const col = kind === "vendors" ? COL.vendors : COL.trades;
  const items = kind === "vendors" ? vendorsSorted() : tradesSorted();
  const upd = async (x, patch, redraw) => { const next = { ...x, ...patch }; S.D[kind].set(x.id, next); render(); if (redraw) drawSettings(); try { await saveDoc(col, x.id, next); } catch {} };
  const add = async () => {
    const id = rid(); const used = new Set(items.map(i => i.color));
    const d = { name: t(kind === "vendors" ? "newVendor" : "newTrade"), ...(kind === "vendors" ? { color: PALETTE.find(c => !used.has(c)) || PALETTE[items.length % PALETTE.length] } : { style:"line", thick:4, cap:"dot" }), order: items.length ? Math.max(...items.map(i => i.order || 0)) + 1 : 0 };
    S.D[kind].set(id, { ...d, id }); openEnt = id; drawSettings(); render();
    try { await saveDoc(col, id, d, true); } catch {}
    setTimeout(() => document.querySelector(`[data-eid="${id}"] .in-name`)?.select(), 50);
  };
  const del = async x => {
    const n = list("tasks").filter(tk => (kind === "vendors" ? tk.vendor : tk.trade) === x.id).length;
    if (!await confirmBox(t("delEntQ", { name: x.name, n }), t("delete"), true)) return;
    S.D[kind].delete(x.id); drawSettings(); render(); try { await delDoc(col, x.id); toast(t("deleted")); } catch {}
  };
  const move = async (i, dir) => {
    const j = i + dir; if (j < 0 || j >= items.length) return;
    const arr = items.map((x, k) => ({ ...x, order: k })); [arr[i].order, arr[j].order] = [j, i];
    arr.forEach(x => S.D[kind].set(x.id, x)); drawSettings(); render();
    try { await saveDoc(col, arr[i].id, arr[i]); await saveDoc(col, arr[j].id, arr[j]); } catch {}
  };
  return h("div", { class:"ent-list" }, items.map((x, i) => {
    const open = openEnt === x.id;
    const cnt = list("tasks").filter(tk => (kind === "vendors" ? tk.vendor : tk.trade) === x.id).length;
    const isV = kind === "vendors";
    const st = isV ? { color: x.color || NEUTRAL } : { color: NEUTRAL, style: linePat(x.style), thick: x.thick || 4, cap: x.cap || "dot" };
    return h("div", { class:"ent" + (open ? " open" : ""), "data-eid": x.id },
      h("div", { class:"ent-row" },
        h("button", { class:"ent-sw", style:`--c:${x.color}`, onclick: () => { openEnt = open ? null : x.id; drawSettings(); }, "aria-label": t("customStyle") }, isV ? h("i", { class:"vsw lg", style:`background:${scrC(st.color)}` }) : styleSample(st, "line")),
        h("input", { class:"in-name", value: x.name, onchange: e => upd(x, { name: e.target.value.trim() || x.name }) }),
        h("small", { class:"muted nowrap", text: t("nTasks", { n: cnt }) }),
        h("div", { class:"row-ctl" },
          h("button", { class:"icon-btn sm" + (open ? " on" : ""), title: t(isV ? "color" : "lineStyle"), onclick: () => { openEnt = open ? null : x.id; drawSettings(); } }, icon("palette")),
          h("button", { class:"icon-btn sm", "aria-label": t("moveUp"), disabled: i === 0 || null, onclick: () => move(i, -1) }, icon("up")),
          h("button", { class:"icon-btn sm", "aria-label": t("moveDown"), disabled: i === items.length - 1 || null, onclick: () => move(i, 1) }, icon("down")),
          h("button", { class:"icon-btn sm danger-t", "aria-label": t("delete"), onclick: () => del(x) }, icon("trash")))),
      open ? h("div", { class:"ent-ed" },
        isV ? styleEditor(st, debounce(() => upd(x, { color: st.color }), 300), { color:true })
            : styleEditor(st, debounce(() => upd(x, { style: st.style, thick: st.thick, cap: st.cap }), 300), { pattern:true }),
        isV ? h("div", { class:"f-row" },
          field(t("contact"), h("input", { value: x.contact || "", placeholder: t("contactPh"), onchange: e => upd(x, { contact: e.target.value }) })),
          field(t("viewLink"), h("div", { class:"btn-row" },
            h("button", { class:"btn sm", disabled: IS_FILE || null, onclick: () => copyLink("#/vendor/" + x.id) }, icon("link"), t("copyLink")),
            h("button", { class:"btn sm", disabled: IS_FILE || null, onclick: () => openQR(x.id) }, icon("qr"), t("showQR"))), IS_FILE ? t("qrLocalOff") : t("viewLinkHint")))
        : h("div", { class:"f-row" }, field(t("defaultVendor"), sel(x.vendor || "", [{ value:"", label:"—" }, ...vendorsSorted().map(v => ({ value:v.id, label:v.name }))], e => upd(x, { vendor: e.target.value }))))) : null);
  }), h("button", { class:"btn", onclick: add }, icon("plus"), t(kind === "vendors" ? "addVendor" : "addTrade")));
}
let openEnt = null;
function copyLink(hash){
  const u = location.origin + location.pathname + hash;
  (navigator.clipboard?.writeText(u) || Promise.reject()).then(() => toast(t("linkCopied"))).catch(() => prompt(t("copyLink"), u));
}
const setVendors = () => [card(t("tab_vendors"), "truck", h("p", { class:"muted small", text: t("vendorsLead") }), entityList("vendors")),
  card(t("vendorPortal"), "qr", h("p", { class:"muted small", text: t("vendorPortalLead") }),
    IS_FILE ? h("div", { class:"fs-off" }, icon("info"), h("span", { text: t("qrLocalOffLong") })) : null,
    h("div", { class:"btn-row" + (IS_FILE ? " off" : "") }, h("button", { class:"btn", disabled: IS_FILE || null, onclick: () => openQR() }, icon("qr"), t("showQR")), h("button", { class:"btn ghost", disabled: IS_FILE || null, onclick: () => copyLink("#/vendor") }, icon("link"), t("copyLink"))))];
const setTrades = () => [card(t("tab_trades"), "tool", h("p", { class:"muted small", text: t("tradesLead") }), entityList("trades"))];

/* holidays */
let holYear = new Date().getFullYear();
function setHolidays(){
  const c = S.D.holidays || {};
  const custom = [...(c.custom || [])].sort((a, b) => a.start < b.start ? -1 : 1);
  const nd = { start: today(), end: today(), name:"", type:"off" };
  const jp = [...jpHolidays(holYear).entries()].sort();
  return [
    card(t("holRules"), "sun",
      h("div", { class:"set-row" }, h("div", { class:"lab" }, h("b", { text: t("holJP") }), h("small", { text: t("holJPSub") })), sw(c.jp !== false, e => saveCfg("holidays", { jp: e.target.checked }))),
      h("div", { class:"set-row" }, h("div", { class:"lab" }, h("b", { text: t("holSat") })), sw(c.sat !== false, e => saveCfg("holidays", { sat: e.target.checked }))),
      h("div", { class:"set-row" }, h("div", { class:"lab" }, h("b", { text: t("holSun") })), sw(c.sun !== false, e => saveCfg("holidays", { sun: e.target.checked })))),
    card(t("holCustom"), "calendar", h("p", { class:"muted small", text: t("holCustomLead") }),
      h("form", { class:"hol-add", onsubmit: e => { e.preventDefault(); if (!nd.name.trim() || !isValidDate(nd.start)) return toast(t("needName"), true); if (nd.end < nd.start) nd.end = nd.start;
          saveCfg("holidays", { custom: [...(c.custom || []), { ...nd, name: nd.name.trim(), id: rid() }] }).then(drawSettings); } },
        h("input", { type:"date", value: nd.start, onchange: e => { nd.start = e.target.value; if (nd.end < nd.start){ nd.end = nd.start; e.target.form.querySelector(".hend").value = nd.end; } } }),
        h("span", { text:"–" }), h("input", { class:"hend", type:"date", value: nd.end, onchange: e => nd.end = e.target.value }),
        h("input", { placeholder: t("holNamePh"), oninput: e => nd.name = e.target.value }),
        sel("off", [{ value:"off", label:t("holTypeOff") }, { value:"work", label:t("holTypeWork") }], e => nd.type = e.target.value),
        h("button", { class:"btn primary sm", type:"submit" }, icon("plus"), t("add"))),
      custom.length ? h("ul", { class:"hol-list" }, custom.map(x => h("li", {},
        h("span", { class:"badge " + (x.type === "work" ? "work" : "off"), text: t(x.type === "work" ? "holTypeWork" : "holTypeOff") }),
        h("b", { text: x.name }), h("span", { class:"muted", text: `${fmtYMD(x.start)}${x.end && x.end !== x.start ? " – " + fmtYMD(x.end) : ""}` }),
        h("button", { class:"icon-btn sm danger-t", "aria-label": t("delete"), onclick: () => saveCfg("holidays", { custom: (c.custom || []).filter(y => y.id !== x.id) }).then(drawSettings) }, icon("trash"))))) : h("p", { class:"muted small", text: t("holNone") })),
    card(t("holJPList"), "flag",
      h("div", { class:"yr-nav" }, h("button", { class:"icon-btn sm", onclick: () => { holYear--; drawSettings(); } }, icon("left")), h("b", { text: String(holYear) }), h("button", { class:"icon-btn sm", onclick: () => { holYear++; drawSettings(); } }, icon("right"))),
      h("ul", { class:"hol-list jp" }, jp.map(([d, k]) => h("li", {}, h("span", { class:"muted nowrap", text: `${fmtMD(d)}（${WD()[dow(d)]}）` }), h("span", { text: holName(k) }))))),
  ];
}

/* members */
function setMembers(){
  const ms = members();
  const saveTeam = async next => { S.D.team = next; render(); drawSettings(); try { await write(`${COL.config}/team`, stamp(next)); } catch {} };
  const nd = { name:"", role:"editor" };
  return [
    card(t("tab_members"), "users", h("p", { class:"muted small", text: t("membersLead") }),
      h("ul", { class:"mem-list" }, ms.map(m => h("li", {},
        h("span", { class:"avatar", text: (m.name || "?").slice(0, 1) }),
        h("input", { class:"in-name", value: m.name, onchange: e => saveTeam({ ...S.D.team, members: ms.map(x => x.id === m.id ? { ...x, name: e.target.value.trim() || x.name } : x) }) }),
        sel(m.role, [{ value:"admin", label:t("role_admin") }, { value:"editor", label:t("role_editor") }], e => {
          if (m.id === S.auth?.mid && e.target.value !== "admin" && ms.filter(x => x.role === "admin").length < 2){ toast(t("lastAdmin"), true); e.target.value = "admin"; return; }
          saveTeam({ ...S.D.team, members: ms.map(x => x.id === m.id ? { ...x, role: e.target.value } : x) });
        }, m.id === S.auth?.mid && ms.filter(x => x.role === "admin").length < 2 ? { disabled:true } : null),
        m.id === S.auth?.mid ? h("span", { class:"badge", text: t("you") }) : h("button", { class:"icon-btn sm danger-t", "aria-label": t("delete"), onclick: async () => { if (await confirmBox(t("delMemberQ", { name: m.name }), t("delete"), true)) saveTeam({ ...S.D.team, members: ms.filter(x => x.id !== m.id) }); } }, icon("trash"))))),
      h("form", { class:"hol-add", onsubmit: e => { e.preventDefault(); if (!nd.name.trim()) return; saveTeam({ ...(S.D.team || {}), members: [...ms, { id: rid(), name: nd.name.trim(), role: nd.role }] }); } },
        h("input", { placeholder: t("memberNamePh"), oninput: e => nd.name = e.target.value }),
        sel("editor", [{ value:"editor", label:t("role_editor") }, { value:"admin", label:t("role_admin") }], e => nd.role = e.target.value),
        h("button", { class:"btn primary sm", type:"submit" }, icon("plus"), t("add")))),
    card(t("vendorAccess"), "eye", h("p", { class:"muted small", text: t("vendorAccessLead") }),
      h("div", { class:"btn-row" }, h("button", { class:"btn", onclick: () => copyLink("#/") }, icon("link"), t("copyViewLink")), h("button", { class:"btn ghost", onclick: () => { setTab = "vendors"; drawSettings(); } }, icon("truck"), t("perVendorLinks")))),
  ];
}
function setSecurity(){
  const d = { a:"", b:"" };
  const err = h("p", { class:"form-err" });
  return [
    card(t("changeKey"), "key", h("p", { class:"muted small", text: t("changeKeyLead") }),
      h("form", { class:"form", onsubmit: async e => {
        e.preventDefault(); err.textContent = "";
        if (d.a.length < 6) return err.textContent = t("keyTooShort");
        if (d.a !== d.b) return err.textContent = t("keyMismatch");
        if (!await confirmBox(t("changeKeyQ"), t("changeKey"), true)) return;
        const sec = await makeSecurity(d.a); const mid = S.auth.mid;
        try { await write(`${COL.config}/security`, sec); S.D.security = sec; setAuth(mid); toast(t("keyChanged")); drawSettings(); } catch {}
      } },
        h("div", { class:"f-row" }, field(t("newKey"), h("input", { type:"password", autocomplete:"new-password", oninput: e => d.a = e.target.value })), field(t("editKey2"), h("input", { type:"password", autocomplete:"new-password", oninput: e => d.b = e.target.value }))),
        err, h("div", {}, h("button", { class:"btn primary", type:"submit" }, icon("shield"), t("changeKey"))))),
    card(t("secNoteTitle"), "info", h("p", { class:"muted small", text: t("secNote") })),
  ];
}
function setDisplay(){
  return [
    card(t("language"), "globe", h("div", { class:"lang-cards" }, [["ja","日本語","Japanese"],["zh","中文（简体）","Chinese"],["en","English","英語"]].map(([k, a, b]) =>
      h("button", { class:"lang-card", "aria-pressed": String(S.lang === k), onclick: () => { setLang(k); drawSettings(); } }, h("b", { text:a }), h("small", { text:b }))))),
    card(t("appearance"), "sun", h("div", { class:"seg" }, [["light","themeLight"],["dark","themeDark"],["auto","themeAuto"]].map(([v, k]) =>
      h("button", { "aria-pressed": String(S.theme === v), onclick: () => { S.theme = v; ls.set("kt-theme", v); render(); drawSettings(); }, text: t(k) })))),
    card(t("density"), "layers", h("div", { class:"seg" }, ["compact","normal","comfy"].map(d => h("button", { "aria-pressed": String(S.density === d), onclick: () => { S.density = d; ls.set("kt-density", d); render(); drawSettings(); }, text: t("dens_" + d) }))),
      h("div", { class:"set-row" }, h("div", { class:"lab" }, h("b", { text: t("fitWidth") }), h("small", { text: t("fitWidthSub") })), sw(S.fit, e => { S.fit = e.target.checked; ls.set("kt-fit", S.fit ? "1" : "0"); S.jump = "start"; render(); }))),
    card(t("barStyle"), "bars", h("p", { class:"muted small", text: t("barStyleLead") }),
      h("div", { class:"mode-cards" }, [["line","modeLine","modeLineSub"],["bar","modeBar","modeBarSub"]].map(([m, a, b]) =>
        h("button", { class:"mode-card", "aria-pressed": String(S.barMode === m), onclick: () => setBarMode(m) },
          h("div", { class:"mode-demo" }, tradesSorted().slice(0, 3).map((tr, i) => styleSample({ color: vendorsSorted()[i]?.color || PALETTE[i], style: tr.style, thick: tr.thick, cap: tr.cap || "dot" }, m))),
          h("b", { text: t(a) }), h("small", { text: t(b) }))))),
    card(t("sectionsTitle"), "list", h("p", { class:"muted small", text: t(canEdit() ? "sectionsLead" : "sectionsLeadRO") }),
      h("div", { class:"sec-grid" },
        h("div", { class:"sec-h" }, h("span"), h("b", { text: t("monthly") }), h("b", { text: t("weekly") })),
        SEC_KEYS.filter(k => !BOTTOM_BUILTIN.includes(k)).map(k => h("div", { class:"sec-r" }, h("span", { text: t("sec_" + k) }),
          ["month","week"].map(v => { const cur = sections(v);
            return h("label", { class:"switch" + (canEdit() ? "" : " dis") }, h("input", { type:"checkbox", role:"switch", checked: cur[k], disabled: !canEdit() || null,
              onchange: e => { const raw = S.D.project?.sections || {}; const base = raw.month || raw.week ? raw : { month: raw };
                saveCfg("project", { sections: { month: sections("month"), week: sections("week"), ...base, [v]: { ...cur, [k]: e.target.checked } } }); } }), h("i")); }))))),
    bottomCard(),
  ];
}
/* 下部の欄: order, visibility per view, minimum heights and user-defined rows */
function setSecView(v, key, on){
  const raw = S.D.project?.sections || {}; const base = raw.month || raw.week ? raw : { month: raw };
  return saveCfg("project", { sections: { month: sections("month"), week: sections("week"), ...base, [v]: { ...sections(v), [key]: on } } });
}
function bottomCard(){
  const keys = bottomOrder(), ed = canEdit();
  const NAMES = { near:"near", events:"events", witness:"witness", duty:"duty" };
  const move = (i, dlt) => { const o = [...keys], j = i + dlt; if (j < 0 || j >= o.length) return; [o[i], o[j]] = [o[j], o[i]]; saveBottom({ order: o }).then(drawSettings); };
  const rows = keys.map((k, i) => { const def = bottomDef(k), name = def ? def.name : t(NAMES[k]);
    return h("div", { class:"bt-row" },
      h("div", { class:"upd" }, h("button", { class:"icon-btn sm", disabled: !ed || i === 0 || null, "aria-label": t("moveUp"), onclick: () => move(i, -1) }, icon("up")),
        h("button", { class:"icon-btn sm", disabled: !ed || i === keys.length - 1 || null, "aria-label": t("moveDown"), onclick: () => move(i, 1) }, icon("down"))),
      h("div", { class:"nm" }, h("b", { text: name }), h("small", { text: def ? (def.lines || []).filter(Boolean).join(" / ") || t("rowSingle") : t("builtinRow") })),
      ["month","week"].map(v => h("label", { class:"switch" + (ed ? "" : " dis") }, h("input", { type:"checkbox", role:"switch", checked: !!sections(v)[k], disabled: !ed || null, onchange: e => setSecView(v, k, e.target.checked) }), h("i"))),
      h("div", { class:"acts" },
        (k === "events" || k === "witness") ? h("input", { type:"number", min:"30", step:"10", title: t("minH"), value: bottomMinH(k, k === "events" ? 64 : 56), disabled: !ed || null, onchange: e => saveBottom({ h: { ...(S.D.bottom?.h || {}), [k]: Number(e.target.value) || undefined } }) }) : null,
        def && ed ? h("button", { class:"icon-btn sm", "aria-label": t("edit"), onclick: () => openRowDef(def) }, icon("edit")) : null,
        def && ed ? h("button", { class:"icon-btn sm danger-t", "aria-label": t("delete"), onclick: async () => { if (!confirm(t("rowDelAsk", { n: def.name }))) return; await saveBottom({ rows: bottomRowDefs().filter(r => r.id !== def.id), order: keys.filter(x => x !== k) }); try { await delDoc(COL.config, "rv_" + def.id); } catch {} S.D.rv.delete(def.id); drawSettings(); } }, icon("trash")) : null));
  });
  return card(t("bottomTitle"), "layers", h("p", { class:"muted small", text: t("bottomLead") }),
    h("div", { class:"sec-grid" }, h("div", { class:"bt-row hd" }, h("span"), h("span"), h("b", { text: t("monthly") }), h("b", { text: t("weekly") }), h("span")), rows),
    ed ? h("div", { class:"set-row" }, h("button", { class:"btn primary sm", onclick: () => openRowDef(null) }, icon("plus"), t("addRow"))) : null);
}
function openRowDef(def){
  const d = def ? { ...def, lines: [...(def.lines || [])] } : { id: rid(), name:"", lines:[""], flag:false };
  let ta;
  const close = modal({ title: def ? t("editRow") : t("addRow"), icon:"layers", cls:"sm", body: h("form", { class:"form", onsubmit: e => { e.preventDefault(); save(); } },
    field(t("rowName"), h("input", { value: d.name, autofocus:true, placeholder: t("rowNamePh"), oninput: e => d.name = e.target.value })),
    field(t("rowLines"), (ta = h("textarea", { rows:"4", placeholder: t("rowLinesPh") }, d.lines.join("\n")))),
    h("label", { class:"chk" }, h("input", { type:"checkbox", checked: !!d.flag, onchange: e => d.flag = e.target.checked }), h("span", { text: t("rowFlag") })), h("button", { type:"submit", hidden:true })),
    foot: [h("div", { class:"tb-space" }), h("button", { class:"btn ghost", onclick: () => close() }, t("cancel")), h("button", { class:"btn primary", onclick: () => save() }, t("save"))] });
  async function save(){
    if (!d.name.trim()) return toast(t("needName"), true);
    const lines = (ta.value.split("\n").map(x => x.trim())).slice(0, 8); while (lines.length > 1 && !lines[lines.length - 1]) lines.pop();
    const nd = { id: d.id, name: d.name.trim(), lines: lines.length ? lines : [""], flag: !!d.flag };
    const rows = bottomRowDefs(); const exists = rows.some(r => r.id === nd.id);
    close();
    await saveBottom({ rows: exists ? rows.map(r => r.id === nd.id ? nd : r) : [...rows, nd], order: exists ? bottomOrder() : [...bottomOrder(), bottomKey(nd.id)] });
    if (!exists){ const raw = S.D.project?.sections || {}; const base = raw.month || raw.week ? raw : { month: raw }; const k = bottomKey(nd.id);
      await saveCfg("project", { sections: { ...base, month: { ...sections("month"), [k]: true }, week: { ...sections("week"), [k]: true } } }); }
    drawSettings();
  }
}
function setData(){
  const counts = { areas:S.D.areas.size, vendors:S.D.vendors.size, trades:S.D.trades.size, tasks:S.D.tasks.size, events:S.D.events.size, duty:S.D.duty.size };
  return [
    card(t("conn"), "db", h("dl", { class:"kv" },
      h("dt", { text: t("connType") }), h("dd", { text: store.mode === "local" ? t("conn_local") : `${t("conn_remote")} (${store.label})` }),
      h("dt", { text: t("status") }), h("dd", {}, syncPill()),
      h("dt", { text: t("counts") }), h("dd", { text: Object.entries(counts).map(([k, v]) => `${t("cnt_" + k)} ${v}`).join(" · ") }),
      h("dt", { text: t("version") }), h("dd", { class:"num", text: VERSION })),
      h("div", { class:"btn-row" }, h("button", { class:"btn", onclick: async () => { try { await store.refresh?.(); toast(t("reloaded")); } catch {} } }, icon("refresh"), t("reload")))),
    bkCard(),
    card(t("backup"), "download", h("p", { class:"muted small", text: t("backupLead") }),
      h("div", { class:"btn-row" },
        h("button", { class:"btn", onclick: exportBackup }, icon("download"), t("backupExport")),
        isAdmin() ? h("label", { class:"btn ghost" }, icon("upload"), t("bkRestoreFile"), h("input", { type:"file", accept:"application/json,.json", hidden:true, onchange: e => { const f = e.target.files[0]; e.target.value = ""; bkRestoreFile(f); } })) : null)),
  ];
}
function exportBackup(){
  download(new Blob([JSON.stringify(bkSnapshot(), null, 1)], { type:"application/json" }), `kotei-backup-${today()}.json`);
}

/* ---------- export (Excel / PDF) ---------- */
/* bundled copies in lib/ (works offline / behind strict networks); CDN as fallback */
const LIB = {
  excel: ["lib/exceljs.min.js", "https://cdn.jsdelivr.net/npm/exceljs@4.4.0/dist/exceljs.min.js"],
  pdf: ["lib/jspdf.umd.min.js", "https://cdn.jsdelivr.net/npm/jspdf@2.5.2/dist/jspdf.umd.min.js"],
  zip: ["lib/jszip.min.js", "https://cdn.jsdelivr.net/npm/jszip@3.10.1/dist/jszip.min.js"],
};
async function loadLib(srcs){ let err; for (const u of srcs){ try { await loadScript(u); return; } catch (e){ err = e; } } throw err; }
function openExport(){
  const o = { fmt:"pdf", view:S.view, month:S.month, weekStart:S.weekStart, weekSpan:S.weekSpan, paper:"a3", filter: fltActive() > 0, sec: { ...sections() }, notes:true, stickies: S.showNotes && S.D.notes.size > 0, list: false };
  const checks = h("div", { class:"checks col" });
  const drawChecks = () => { checks.innerHTML = "";
    checks.append(...[["goals","sec_goals"], ...bottomOrder().map(k => [k, k])].filter(([k]) => k !== "goals" || o.view === "month").map(([k, lab]) => h("label", { class:"chk" }, h("input", { type:"checkbox", checked: o.sec[k], onchange: e => o.sec[k] = e.target.checked }), h("span", { text: bottomDef(lab)?.name || t(lab.startsWith("sec_") ? lab : "sec_" + lab) }))),
      h("label", { class:"chk" }, h("input", { type:"checkbox", checked: o.list, onchange: e => o.list = e.target.checked }), h("span", { text: t(o.fmt === "pdf" ? "incListPdf" : "incList") })),
      h("label", { class:"chk" }, h("input", { type:"checkbox", checked: o.stickies, disabled: !S.D.notes.size || null, onchange: e => o.stickies = e.target.checked }), h("span", { text: t("incNotes") + (S.D.notes.size ? ` (${S.D.notes.size})` : "") })),
      h("label", { class:"chk" }, h("input", { type:"checkbox", checked: o.filter, onchange: e => o.filter = e.target.checked }), h("span", { text: t("applyFilter") + (fltActive() ? ` (${fltActive()})` : "") }))); };
  drawChecks();
  const rangeBox = h("div");
  const drawRange = () => {
    rangeBox.innerHTML = "";
    rangeBox.append(o.view === "month"
      ? field(t("month"), h("input", { type:"month", value:o.month, onchange: e => o.month = e.target.value || o.month }))
      : h("div", { class:"f-row" }, field(t("weekFrom"), h("input", { type:"date", value:o.weekStart, onchange: e => o.weekStart = mondayOf(e.target.value || o.weekStart) })),
          field(t("weeks"), sel(String(o.weekSpan), [1,2,3,4].map(n => ({ value:String(n), label:t("nWeeks", { n }) })), e => o.weekSpan = Number(e.target.value)))));
  };
  drawRange();
  const paperF = field(t("paper"), sel(o.paper, [{ value:"a3", label:"A3 横" }, { value:"a4", label:"A4 横" }], e => o.paper = e.target.value));
  const fmtCards = h("div", { class:"radio-cards fmt" }, [["pdf","pdf","PDF","fmtPdfSub"],["xlsx","xls","Excel (.xlsx)","fmtXlsSub"]].map(([v, ic, lab, sub]) =>
    h("label", { class:"rcard" }, h("input", { type:"radio", name:"fmt", checked: o.fmt === v, onchange: () => { o.fmt = v; paperF.style.display = v === "pdf" ? "" : "none"; drawChecks(); } }), icon(ic), h("b", { text: lab }), h("small", { text: t(sub) }))));
  const btn = h("button", { class:"btn primary", onclick: async () => {
    btn.disabled = true; btn.classList.add("busy");
    try { o.fmt === "pdf" ? await exportPdf(o) : await exportXlsx(o); close(); }
    catch (e) { console.error(e); toast(t("exportErr"), true); }
    finally { btn.disabled = false; btn.classList.remove("busy"); }
  } }, icon("download"), t("doExport"));
  const close = modal({ title: t("export"), icon:"download", body: h("div", { class:"form" },
    fmtCards,
    field(t("range"), h("div", { class:"seg" }, [["month","monthly"],["week","weekly"]].map(([v, k]) => h("button", { "aria-pressed": String(o.view === v), onclick: e => { o.view = v; e.currentTarget.parentNode.querySelectorAll("button").forEach(b => b.setAttribute("aria-pressed", String(b === e.currentTarget))); o.sec = { ...sections(v) }; drawRange(); drawChecks(); }, text: t(k) })))),
    rangeBox, paperF,
    field(t("include"), checks),
  ), foot: [h("div", { class:"tb-space" }), h("button", { class:"btn ghost", onclick: () => close() }, t("cancel")), btn] });
}
function exportDays(o){
  return o.view === "week" ? daysBetween(o.weekStart, addDays(o.weekStart, 7 * o.weekSpan - 1)) : daysBetween(monthStart(o.month), monthEnd(o.month));
}
function exportName(o, ext){
  const d = exportDays(o);
  const base = (o.view === "week" ? t("weekly") : t("monthly")) + "_" + (o.view === "week" ? `${d[0]}_${d[d.length-1]}` : o.month);
  return `${base}.${ext}`;
}
const vertText = s => String(s || "").split("").join("\n");

/* ================= Excel ================= */
async function exportXlsx(o){
  if (!window.ExcelJS) await loadLib(LIB.excel);
  const days = exportDays(o), n = days.length, d0 = days[0], d1 = days[n-1];
  const idx = new Map(days.map((d, i) => [d, i]));
  const dayW = o.view === "week" ? (o.weekSpan > 2 ? 9 : 15) : 4.4;
  const rows = buildLayout(days, { filter: o.filter, hideMode: true, dw: dayW * 7 + 5, fs: 11 });
  const wb = new ExcelJS.Workbook(); wb.creator = meName() || "現場工程表"; wb.created = new Date();
  const title = o.view === "week" ? t("weeklyTitle") : t("monthlyTitle");
  const sheetName = o.view === "week" ? `${d0.slice(5).replace("-", ".")}-${d1.slice(5).replace("-", ".")}` : o.month.replace("-", ".");
  const ws = wb.addWorksheet(sheetName, {
    pageSetup: { paperSize: o.paper === "a4" ? 9 : 8, orientation:"landscape", fitToPage:true, fitToWidth:1, fitToHeight:0, horizontalCentered:true,
      margins:{ left:0.25, right:0.25, top:0.35, bottom:0.35, header:0.15, footer:0.15 } },
    views: [{ state:"frozen", xSplit:2, ySplit:5, showGridLines:false }],
    headerFooter: { oddFooter: `&L${(S.D.project?.name || "").replace(/&/g, "&&")}&C&P / &N&R${t("printedAt")} &D` },
  });
  const C0 = 3, CR = C0 + n;               // first day col, remarks col
  ws.getColumn(1).width = 5; ws.getColumn(2).width = 9;
  for (let i = 0; i < n; i++) ws.getColumn(C0 + i).width = dayW;
  ws.getColumn(CR).width = 24;
  const FONT = "Meiryo UI";
  const argb = hex => "FF" + (hex || "#000000").replace("#", "").toUpperCase();
  const thin = { style:"thin", color:{ argb:"FF7F7F7F" } }, hair = { style:"hair", color:{ argb:"FFBFBFBF" } }, med = { style:"medium", color:{ argb:"FF000000" } };
  const cell = (r, c) => ws.getCell(r, c);
  const addB = (c, side, spec) => { c.border = Object.assign({}, c.border || {}, { [side]: spec }); };
  const font = (c, f) => { c.font = { name:FONT, size:9, ...f }; };
  const OFF = "FFD0D0D0";
  const shapes = [];                          // real Excel drawing shapes (lines with end caps, diamonds, text boxes)

  /* header */
  ws.mergeCells(1, 1, 2, 2); const tc = cell(1, 1); tc.value = title; font(tc, { size:14, bold:true }); tc.alignment = { vertical:"middle", horizontal:"center" };
  ws.mergeCells(1, C0, 1, CR); const pc = cell(1, C0);
  const pr = S.D.project || {};
  pc.value = `${pr.name || ""}${pr.period?.start ? `　　${t("projPeriod")}：${fmtYMD(pr.period.start)}〜${pr.period.end ? fmtYMD(pr.period.end) : ""}` : ""}　　${pr.company || ""}`;
  font(pc, { size:11, bold:true }); pc.alignment = { vertical:"middle" };
  ws.mergeCells(2, C0, 2, CR); const gc = cell(2, C0);
  if (o.sec.goals && o.view === "month"){
    const m = S.D.months.get(o.month) || {};
    const g = (m.goals || []).filter(Boolean).map((x, i) => "①②③"[i] + x).join("　");
    gc.value = `${t("monthGoals")}：${g || "—"}${m.wire ? `　　${t("wireColor")}：${m.wire}` : ""}`;
  } else gc.value = `${t("printedAt")}：${fmtTime(Date.now())}${meName() ? `　${t("author")}：${meName()}` : ""}`;
  font(gc, { size:9 }); gc.alignment = { vertical:"middle" };
  ws.getRow(1).height = 26; ws.getRow(2).height = 16;
  ws.mergeCells(3, 1, 3, 2); const md = cell(3, 1); md.value = t("monthDay"); font(md, {}); md.alignment = { horizontal:"right" };
  ws.mergeCells(4, 1, 5, 2); const tq = cell(4, 1); tq.value = t("tradeQty"); font(tq, {}); tq.alignment = { horizontal:"center", vertical:"middle" };
  let mStart = 0;
  for (let i = 0; i <= n; i++){
    if (i === n || (i > 0 && ym(days[i]) !== ym(days[i-1]))){
      if (i - 1 > mStart) ws.mergeCells(3, C0 + mStart, 3, C0 + i - 1);
      const c = cell(3, C0 + mStart); c.value = fmtMonth(ym(days[mStart])); font(c, { bold:true }); c.alignment = { horizontal:"center" };
      mStart = i;
    }
  }
  days.forEach((d, i) => {
    const di = dayInfo(d), w = dow(d);
    const a = cell(4, C0 + i), b = cell(5, C0 + i);
    a.value = parseD(d).getDate(); b.value = WD()[w] + (o.view === "week" && di.name ? " " + di.name : "");
    font(a, { bold:true, color:{ argb: w === 0 || di.kind === "hol" ? "FFC00000" : w === 6 ? "FF1F4E9C" : "FF000000" } }); font(b, { size:8 });
    a.alignment = b.alignment = { horizontal:"center", vertical:"middle", shrinkToFit:true };
    if (di.off) [a, b].forEach(c => c.fill = { type:"pattern", pattern:"solid", fgColor:{ argb:OFF } });
    if (di.name) a.note = di.name;
  });
  ws.mergeCells(3, CR, 5, CR); const rc = cell(3, CR); rc.value = t("remarks"); font(rc, { bold:true }); rc.alignment = { horizontal:"center", vertical:"middle" };
  for (let r = 3; r <= 5; r++) for (let c = 1; c <= CR; c++){ addB(cell(r, c), "top", r === 3 ? med : thin); }
  for (let c = 1; c <= CR; c++) addB(cell(5, c), "bottom", med);

  /* body */
  let r = 6;
  const groupSpans = [];
  for (const row of rows){
    const R0 = r, nr = row.lanes * 2;
    for (let k = 0; k < nr; k++) ws.getRow(r + k).height = k % 2 ? 12 : 13.5;
    const g = groupSpans[groupSpans.length - 1];
    if (g && g.id === row.group.id) g.r1 = r + nr - 1; else groupSpans.push({ id: row.group.id, name: row.group.name, r0: r, r1: r + nr - 1, single: row.group.id === row.area.id });
    ws.mergeCells(R0, 2, R0 + nr - 1, 2); const ac = cell(R0, 2); ac.value = row.group.id === row.area.id ? "" : row.area.name; font(ac, { size:10 }); ac.alignment = { vertical:"middle", horizontal:"left", indent:1, wrapText:true };
    ws.mergeCells(R0, CR, R0 + nr - 1, CR); const rm = cell(R0, CR); rm.value = row.area.note || ""; font(rm, { size:8 }); rm.alignment = { vertical:"top", wrapText:true };
    for (let k = 0; k < nr; k++) days.forEach((d, i) => { const c = cell(r + k, C0 + i); if (dayInfo(d).off) c.fill = { type:"pattern", pattern:"solid", fgColor:{ argb:OFF } }; addB(c, "left", hair); });
    for (let c = 1; c <= CR; c++) addB(cell(R0, c), "top", thin);
    if (o.stickies) for (const nt of S.D.notes.values()){   // 批注 → Excel comments on the cell under the note's pin
      if (nt.area !== row.area.id || !idx.has(nt.date)) continue;
      const nc = cell(R0 + clamp(Math.floor((nt.ly || 0)) * 2, 0, nr - 1), C0 + idx.get(nt.date));
      nc.note = { texts:[{ font:{ bold:true, size:9 }, text: (nt.createdBy ? nt.createdBy + ":\n" : "") }, { font:{ size:9 }, text: nt.text || "" }] };
    }
    for (const it of row.items){
      const tk = it.tk, st = styleOf(tk), c0 = C0 + idx.get(it.s), c1 = C0 + idx.get(it.e);
      const lr = R0 + it.lane * 2, sr = lr + 1;
      const lineStyle = ["line","dashed","dotted","double"].includes(st.style);
      const fc = tk.important ? "FFD7262B" : "FF000000";
      const lab = (tk.done ? "✓" : "") + (tk.name || "") + (tk.qty ? ` ${tk.qty}` : "");
      if (tk.kind === "ms"){
        shapes.push({ kind:"ms", row: sr, col: c0, color: tk.important ? "#D7262B" : st.color });
        if (lab){ const c = cell(lr, c0); c.value = lab; font(c, { size:8, bold:true, color:{ argb: tk.important ? "FFD7262B" : "FF000000" } }); c.alignment = { vertical:"bottom", indent:1 }; }
      } else if (lineStyle){
        shapes.push({ kind:"line", row: sr, c0, c1, color: st.color, style: st.style, thick: st.thick,
          head: it.s === tk.start ? st.cap : "none", tail: it.e === (tk.end || tk.start) ? st.cap : "none", done: tk.done });
        if (lab){ const c = cell(lr, c0); c.value = lab; font(c, { size:8, color:{ argb: fc }, bold: true }); c.alignment = { vertical:"bottom" }; }
      } else {
        const fill = st.style === "hatch" ? { type:"pattern", pattern:"lightUp", fgColor:{ argb: argb(st.color) }, bgColor:{ argb:"FFFFFFFF" } }
          : st.style === "outline" ? { type:"pattern", pattern:"solid", fgColor:{ argb: "FF" + rgbHexTint(st.color, .82) } }
          : { type:"pattern", pattern:"solid", fgColor:{ argb: argb(st.color) } };
        for (let c = c0; c <= c1; c++){ const x = cell(lr, c); x.fill = fill; if (st.style === "outline"){ addB(x, "top", { style:"thin", color:{ argb:argb(st.color) } }); addB(x, "bottom", { style:"thin", color:{ argb:argb(st.color) } }); } }
        if (st.style === "outline"){ addB(cell(lr, c0), "left", { style:"thin", color:{ argb:argb(st.color) } }); addB(cell(lr, c1), "right", { style:"thin", color:{ argb:argb(st.color) } }); }
        if (lab){ const c = cell(lr, c0); c.value = lab; font(c, { size:8, bold:true, color:{ argb: st.style === "bar" ? argb(st.textColor) : fc } }); c.alignment = { vertical:"middle" }; }
      }
      if (tk.sub){ const c = cell(sr, c0); c.value = tk.sub; font(c, { size:7.5, color:{ argb: tk.important && !tk.name ? "FFD7262B" : "FF333333" } }); c.alignment = { vertical:"top" }; }
      if (tk.note || tk.updatedBy){
        const c = cell(lr, c0);
        c.note = [tk.note ? `${t("noteCaution")}：${tk.note}` : "", vName(tk.vendor) ? `${t("vendor")}：${vName(tk.vendor)}` : "", tk.updatedBy ? `${t("lastEdit")}：${tk.updatedBy} ${fmtTime(tk.updatedAt)}` : ""].filter(Boolean).join("\n");
      }
    }
    r += nr;
  }
  for (const g of groupSpans){
    ws.mergeCells(g.r0, 1, g.r1, g.single ? 2 : 1);
    const c = cell(g.r0, 1); c.value = g.single ? g.name : vertText(g.name);
    font(c, { size:10, bold:true }); c.alignment = { vertical:"middle", horizontal:"center", wrapText:true };
    for (let c2 = 1; c2 <= CR; c2++) addB(cell(g.r0, c2), "top", { style:"medium", color:{ argb:"FF000000" } });
  }
  const bodyEnd = r - 1;

  /* sections */
  const secLabel = (r0, r1, text, f) => { ws.mergeCells(r0, 1, r1, 2); const c = cell(r0, 1); c.value = text; font(c, { size:9, ...f }); c.alignment = { horizontal:"center", vertical:"middle", wrapText:true }; for (let c2 = 1; c2 <= CR; c2++) addB(cell(r0, c2), "top", med); };
  for (const bk of bottomOrder().filter(k => o.sec[k])){
  if (bk === "near"){
    secLabel(r, r, t("near"), { color:{ argb:"FFD7262B" }, bold:true }); ws.getRow(r).height = 14;
    days.forEach((d, i) => { const c = cell(r, C0 + i); if (nearOn(d)){ c.value = t("nearYes"); font(c, { size:8, bold:true, color:{ argb:"FFD7262B" } }); c.alignment = { horizontal:"center" }; } if (dayInfo(d).off) c.fill = { type:"pattern", pattern:"solid", fgColor:{ argb:OFF } }; addB(c, "left", hair); });
    r++;
  }
  else if (bk === "events"){
    secLabel(r, r, t("events"), { size:14, bold:true }); ws.getRow(r).height = o.view === "week" ? 40 : 66;
    days.forEach((d, i) => { const c = cell(r, C0 + i); const di = dayInfo(d); if (di.off) c.fill = { type:"pattern", pattern:"solid", fgColor:{ argb:OFF } }; addB(c, "left", hair);
      if (di.name){ c.value = o.view === "week" ? di.name : vertText(di.name); font(c, { size:7, color:{ argb:"FF808080" } }); c.alignment = { horizontal:"center", vertical:"top", wrapText:true }; } });
    for (const ev of eventsIn(d0, d1)){
      const s = ev.start < d0 ? d0 : ev.start, e = (ev.end || ev.start) > d1 ? d1 : (ev.end || ev.start);
      const c0 = C0 + idx.get(s), c1 = C0 + idx.get(e);
      shapes.push({ kind:"text", row: r, c0, c1, text: ev.name, color: ev.color || "#D7262B", vert: c1 === c0 && o.view !== "week", rowH: ws.getRow(r).height });
    }
    r++;
  }
  else if (bk === "witness"){
    const by = new Map(); for (const w of witnessIn(d0, d1)){ if (!by.has(w.date)) by.set(w.date, []); by.get(w.date).push(w); }
    const most = Math.max(1, ...[...by.values()].map(a => a.length)); secLabel(r, r, t("witness"), { size:12, bold:true }); ws.getRow(r).height = Math.max(40, most * (o.view === "week" ? 34 : 46));
    days.forEach((d, i) => { const c = cell(r, C0 + i); if (dayInfo(d).off) c.fill = { type:"pattern", pattern:"solid", fgColor:{ argb:OFF } }; addB(c, "left", hair);
      const arr = by.get(d); if (!arr) return;
      c.value = { richText: arr.flatMap((w, k) => [{ text: (k ? "\n" : "") + (w.time || "") + (w.place ? " " + w.place : "") + (w.text ? "\n" + w.text : ""), font: { size:7, bold:false, color:{ argb: w.kind === "nexco" ? "FFD7262B" : w.kind === "remote" ? "FF1F6FD1" : "FF000000" } } }]) };
      c.alignment = { horizontal:"left", vertical:"top", wrapText:true }; });
    r++;
  }
  else if (bk === "duty"){
    const R0 = r, RH = 8;
    for (let k = 0; k < RH; k++) ws.getRow(r + k).height = 13;
    ws.mergeCells(R0, 1, R0 + 1, 1); const dl = cell(R0, 1); dl.value = t("duty"); font(dl, { size:9 }); dl.alignment = { horizontal:"center", vertical:"middle", wrapText:true };
    const ca = cell(R0, 2); ca.value = S.D.project?.company || t("ourCompany"); font(ca, { size:8 }); ca.alignment = { horizontal:"center" };
    const cb = cell(R0 + 1, 2); cb.value = t("dutyVendor"); font(cb, { size:8 }); cb.alignment = { horizontal:"center" };
    ws.mergeCells(R0 + 2, 1, R0 + 4, 2); const hz = cell(R0 + 2, 1); hz.value = t("hazards"); font(hz, {}); hz.alignment = { horizontal:"center", vertical:"middle", wrapText:true };
    ws.mergeCells(R0 + 5, 1, R0 + 7, 2); const ms = cell(R0 + 5, 1); ms.value = t("measures"); font(ms, {}); ms.alignment = { horizontal:"center", vertical:"middle", wrapText:true };
    for (let c2 = 1; c2 <= CR; c2++) addB(cell(R0, c2), "top", med);
    for (const du of dutyIn(d0, d1)){
      const s = du.start < d0 ? d0 : du.start, e = (du.end || du.start) > d1 ? d1 : (du.end || du.start);
      const c0 = C0 + idx.get(s), c1 = C0 + idx.get(e);
      const vals = [du.person, vName(du.vendor) || du.vendorText || "", ...(du.hazards || []).concat(["","",""]).slice(0,3), ...(du.measures || []).concat(["","",""]).slice(0,3)];
      vals.forEach((v, k) => {
        if (c1 > c0) try { ws.mergeCells(R0 + k, c0, R0 + k, c1); } catch {}
        const c = cell(R0 + k, c0); c.value = v; font(c, { size:8 }); c.alignment = { horizontal:"center", vertical:"middle", shrinkToFit:true };
        for (let x = c0; x <= c1; x++){ addB(cell(R0 + k, x), "bottom", thin); }
        addB(cell(R0 + k, c0), "left", thin); addB(cell(R0 + k, c1), "right", thin);
      });
    }
    for (let k = 0; k < RH; k++) addB(cell(R0 + k, 2), "bottom", thin);
    r += RH;
  }
  else { const def = bottomDef(bk); if (def){
    const lines = (def.lines && def.lines.length ? def.lines : [""]).slice(0, 8), R0 = r;
    lines.forEach((lb, li) => { ws.getRow(r + li).height = 16;
      if (lb){ const cb = cell(r + li, 2); cb.value = lb; font(cb, { size:7 }); cb.alignment = { horizontal:"center", vertical:"middle", wrapText:true }; }
      for (let c2 = 1; c2 <= CR; c2++) addB(cell(r + li, c2), "bottom", li === lines.length - 1 ? thin : hair); });
    if (lines.length > 1 || lines[0]){ if (lines.length > 1) ws.mergeCells(R0, 1, R0 + lines.length - 1, 1); const nc = cell(R0, 1); nc.value = def.name; font(nc, { size:8, bold:true }); nc.alignment = { horizontal:"center", vertical:"middle", wrapText:true }; }
    else { ws.mergeCells(R0, 1, R0, 2); const nc = cell(R0, 1); nc.value = def.name; font(nc, { size:9, bold:true }); nc.alignment = { horizontal:"center", vertical:"middle", wrapText:true }; }
    days.forEach((d, i) => { const v = rowVal(def.id, d); if (dayInfo(d).off) lines.forEach((_, li) => { cell(R0 + li, C0 + i).fill = { type:"pattern", pattern:"solid", fgColor:{ argb:OFF } }; });
      if (!v) return; lines.forEach((_, li) => { const sv = String(v[li] ?? ""); if (!sv) return; const flag = def.flag && li === 0, c = cell(R0 + li, C0 + i);
        c.value = sv; font(c, { size:8, bold: flag && sv === "有", color: { argb: flag && sv === "有" ? "FFD7262B" : flag && sv === "無" ? "FF808080" : "FF000000" } }); c.alignment = { horizontal:"center", vertical:"middle", wrapText:true }; }); });
    r += lines.length;
  } }
  }
  const last = r - 1;
  for (let rr = 1; rr <= last; rr++){ addB(cell(rr, 1), "left", med); addB(cell(rr, CR), "right", med); addB(cell(rr, C0), "left", thin); addB(cell(rr, CR), "left", thin); if (rr >= 3) addB(cell(rr, 2), "left", thin); }
  for (let c = 1; c <= CR; c++) addB(cell(last, c), "bottom", med);
  ws.pageSetup.printArea = `A1:${ws.getColumn(CR).letter}${last}`;
  ws.pageSetup.printTitlesRow = "3:5";
  void bodyEnd;

  /* list sheet */
  if (o.list){
    const ls2 = wb.addWorksheet(t("taskList"), { views:[{ state:"frozen", ySplit:1 }], pageSetup:{ paperSize: o.paper === "a4" ? 9 : 8, orientation:"landscape", fitToPage:true, fitToWidth:1, fitToHeight:0 } });
    const cols = [[t("start"),11],[t("end"),11],[t("days"),6],[t("group"),14],[t("area"),10],[t("taskName"),26],[t("subLabel"),24],[t("trade"),16],[t("vendor"),20],[t("qty"),12],[t("important"),6],[t("doneLbl"),6],[t("noteCaution"),40],[t("createdBy2"),10],[t("lastEdit"),10],[t("updatedAt"),16]];
    ls2.columns = cols.map(([hdr, w]) => ({ header: hdr, width: w }));
    ls2.getRow(1).font = { name:FONT, bold:true, color:{ argb:"FFFFFFFF" } }; ls2.getRow(1).fill = { type:"pattern", pattern:"solid", fgColor:{ argb:"FF1C2430" } };
    const items = rows.flatMap(rw => rw.items.map(it => ({ tk: it.tk, rw }))).sort((a, b) => a.tk.start < b.tk.start ? -1 : a.tk.start > b.tk.start ? 1 : 0);
    for (const { tk, rw } of items){
      const end = tk.kind === "ms" ? tk.start : tk.end || tk.start;
      const rr = ls2.addRow([tk.start, end, diffDays(end, tk.start) + 1, rw.group.name, rw.group.id === rw.area.id ? "" : rw.area.name, tk.name, tk.sub, trName(tk.trade), vName(tk.vendor), tk.qty || "", tk.important ? "●" : "", tk.done ? "✓" : "", tk.note || "", tk.createdBy || "", tk.updatedBy || "", tk.updatedAt ? fmtTime(tk.updatedAt) : ""]);
      rr.font = { name:FONT, size:9 }; rr.alignment = { vertical:"top", wrapText:true };
      const sw2 = rr.getCell(6); sw2.border = { left:{ style:"thick", color:{ argb: argb(styleOf(tk).color) } } };
    }
    ls2.autoFilter = { from:{ row:1, column:1 }, to:{ row:1, column:cols.length } };
  }
  try {
    const lb = await (await fetch(LOGO)).arrayBuffer();
    const lid = wb.addImage({ buffer: lb, extension:"png" });
    ws.addImage(lid, { tl:{ col: CR - 1 + .62, row: .12 }, ext:{ width: 30 * 546 / 630, height: 30 }, editAs:"oneCell" });
  } catch {}
  const buf = await wb.xlsx.writeBuffer();
  const geo = { cols: Array.from({ length: CR }, (_, i) => ws.getColumn(i + 1).width || 9), rows: Array.from({ length: last + 1 }, (_, i) => ws.getRow(i + 1).height || 15) };
  let blob;
  try { blob = await xlsxShapes(buf, shapes, geo); }
  catch (e){ console.error("shapes", e); blob = new Blob([buf], { type: XLSX_MIME }); }
  download(blob, exportName(o, "xlsx"));
  toast(t("exported"));
}
/* ---------- Excel drawing shapes (DrawingML), injected after ExcelJS has written the file ----------
   Lines are real Excel line objects like in the hand-made 工程表: 3.75pt, coloured by contractor, with oval / diamond / arrow ends. */
const XLSX_MIME = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
const EMU_PT = 12700, EMU_PX = 9525;
const colPx = w => Math.trunc(((256 * w + Math.trunc(128 / 7)) / 256) * 7);
const xesc = s => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const CAP_XL = { dot:"oval", diamond:"diamond", arrow:"none", bar:"none", none:"none" };
function shapeXml(shapes, geo, id0){
  const colE = geo.cols.map(w => colPx(w) * EMU_PX);
  const rowE = geo.rows.map(hh => Math.round(hh * EMU_PT));
  const absX = (c, off) => colE.slice(0, c).reduce((a, b) => a + b, 0) + off;
  const absY = (r, off) => rowE.slice(0, r).reduce((a, b) => a + b, 0) + off;
  const hex = c => (c || "#000000").replace("#", "").toUpperCase();
  const anchor = (f, tt, body) => `<xdr:twoCellAnchor editAs="oneCell"><xdr:from><xdr:col>${f.c}</xdr:col><xdr:colOff>${f.co}</xdr:colOff><xdr:row>${f.r}</xdr:row><xdr:rowOff>${f.ro}</xdr:rowOff></xdr:from><xdr:to><xdr:col>${tt.c}</xdr:col><xdr:colOff>${tt.co}</xdr:colOff><xdr:row>${tt.r}</xdr:row><xdr:rowOff>${tt.ro}</xdr:rowOff></xdr:to>${body}<xdr:clientData/></xdr:twoCellAnchor>`;
  const xfrm = (f, tt) => { const x = absX(f.c, f.co), y = absY(f.r, f.ro); return `<a:xfrm><a:off x="${x}" y="${y}"/><a:ext cx="${Math.max(0, absX(tt.c, tt.co) - x)}" cy="${Math.max(0, absY(tt.r, tt.ro) - y)}"/></a:xfrm>`; };
  let id = id0;
  return shapes.map(sh => {
    id++;
    if (sh.kind === "line"){
      // ExcelJS cols/rows are 1-based; drawing anchors are 0-based. The line sits on the top edge of the sub-label row.
      const c0 = sh.c0 - 1, c1 = sh.c1 - 1, r = sh.row - 1;
      const in0 = Math.round(colE[c0] * .22), in1 = Math.round(colE[c1] * .22);
      const f = { c:c0, co:in0, r, ro:0 }, tt = { c:c1, co: colE[c1] - in1, r, ro:0 };
      const dbl = sh.style === "double";
      const w = Math.round(Math.max(1, sh.thick || 4) * .94 * EMU_PT * (dbl ? 1.5 : 1));
      const dash = sh.style === "dashed" ? `<a:prstDash val="${(sh.thick || 4) >= 4 ? "dash" : "sysDash"}"/>` : sh.style === "dotted" ? `<a:prstDash val="sysDot"/>` : "";
      const head = sh.head === "arrow" ? "none" : CAP_XL[sh.head] || "none";
      const tail = sh.tail === "arrow" ? "triangle" : CAP_XL[sh.tail] || "none";
      return anchor(f, tt, `<xdr:sp macro="" textlink=""><xdr:nvSpPr><xdr:cNvPr id="${id}" name="Line ${id}"/><xdr:cNvSpPr><a:spLocks noChangeShapeType="1"/></xdr:cNvSpPr></xdr:nvSpPr><xdr:spPr bwMode="auto">${xfrm(f, tt)}<a:prstGeom prst="line"><a:avLst/></a:prstGeom><a:noFill/><a:ln w="${w}"${dbl ? ' cmpd="dbl"' : ""}><a:solidFill><a:srgbClr val="${hex(sh.color)}">${sh.done ? '<a:alpha val="55000"/>' : ""}</a:srgbClr></a:solidFill>${dash}<a:round/><a:headEnd type="${head}" w="med" len="med"/><a:tailEnd type="${tail}" w="med" len="med"/></a:ln></xdr:spPr></xdr:sp>`);
    }
    if (sh.kind === "ms"){
      const c = sh.col - 1, r = sh.row - 1, cw = colE[c], half = Math.round(4.5 * EMU_PT), side = Math.min(half * 2, cw - 4 * EMU_PX);
      const above = rowE[r - 1] || half;
      const f = { c, co: Math.round((cw - side) / 2), r: r - 1, ro: Math.max(0, above - side / 2) }, tt = { c, co: Math.round((cw + side) / 2), r, ro: Math.round(side / 2) };
      return anchor(f, tt, `<xdr:sp macro="" textlink=""><xdr:nvSpPr><xdr:cNvPr id="${id}" name="Milestone ${id}"/><xdr:cNvSpPr/></xdr:nvSpPr><xdr:spPr>${xfrm(f, tt)}<a:prstGeom prst="diamond"><a:avLst/></a:prstGeom><a:solidFill><a:srgbClr val="${hex(sh.color)}"/></a:solidFill><a:ln w="9525"><a:solidFill><a:srgbClr val="FFFFFF"/></a:solidFill></a:ln></xdr:spPr></xdr:sp>`);
    }
    // text box (events): white box with a triple coloured frame, as in the paper chart
    const c0 = sh.c0 - 1, c1 = sh.c1 - 1, r = sh.row - 1, pad = Math.round(2 * EMU_PT), padX = Math.round(colE[c0] * .08);
    const f = { c:c0, co:padX, r, ro:pad }, tt = { c:c1, co: colE[c1] - padX, r, ro: rowE[r] - pad };
    const sz = sh.vert ? 800 : 900;
    return anchor(f, tt, `<xdr:sp macro="" textlink=""><xdr:nvSpPr><xdr:cNvPr id="${id}" name="TextBox ${id}"/><xdr:cNvSpPr txBox="1"/></xdr:nvSpPr><xdr:spPr>${xfrm(f, tt)}<a:prstGeom prst="rect"><a:avLst/></a:prstGeom><a:solidFill><a:srgbClr val="FFFFFF"/></a:solidFill><a:ln w="${sh.vert ? 28575 : 38100}" cmpd="tri"><a:solidFill><a:srgbClr val="${hex(sh.color)}"/></a:solidFill></a:ln></xdr:spPr><xdr:txBody><a:bodyPr vertOverflow="clip" horzOverflow="clip" wrap="square" lIns="18000" tIns="18000" rIns="18000" bIns="18000" rtlCol="0" anchor="ctr"${sh.vert ? ' vert="eaVert"' : ""}/><a:lstStyle/><a:p><a:pPr algn="ctr"/><a:r><a:rPr lang="ja-JP" altLang="en-US" sz="${sz}" b="1"><a:solidFill><a:srgbClr val="${hex(sh.color)}"/></a:solidFill><a:latin typeface="Meiryo UI"/><a:ea typeface="Meiryo UI"/></a:rPr><a:t>${xesc(sh.text)}</a:t></a:r></a:p></xdr:txBody></xdr:sp>`);
  }).join("");
}
async function xlsxShapes(buf, shapes, geo){
  if (!shapes.length) return new Blob([buf], { type: XLSX_MIME });
  if (!window.JSZip) await loadLib(LIB.zip);
  const zip = await JSZip.loadAsync(buf);
  const sheetP = "xl/worksheets/sheet1.xml", relsP = "xl/worksheets/_rels/sheet1.xml.rels";
  let rels = zip.file(relsP) ? await zip.file(relsP).async("string")
    : '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"></Relationships>';
  const relTags = rels.match(/<Relationship\b[^>]*>/g) || [];
  const drawRel = relTags.find(x => /Type="[^"]*\/drawing"/.test(x));
  const NS = 'xmlns:xdr="http://schemas.openxmlformats.org/drawingml/2006/spreadsheetDrawing" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"';
  if (drawRel){
    // ExcelJS already made a drawing (the logo): add our shapes to it
    const target = /Target="([^"]+)"/.exec(drawRel)[1];
    const path = target.startsWith("/") ? target.slice(1) : "xl/" + target.replace(/^\.\.\//, "");
    let xml = await zip.file(path).async("string");
    if (!/xmlns:a=/.test(xml)) xml = xml.replace(/<xdr:wsDr\b/, '<xdr:wsDr xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"');
    xml = xml.replace("</xdr:wsDr>", shapeXml(shapes, geo, 5000) + "</xdr:wsDr>");
    zip.file(path, xml);
  } else {
    let n = 1; while (zip.file(`xl/drawings/drawing${n}.xml`)) n++;
    zip.file(`xl/drawings/drawing${n}.xml`, `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<xdr:wsDr ${NS}>${shapeXml(shapes, geo, 5000)}</xdr:wsDr>`);
    rels = rels.replace("</Relationships>", `<Relationship Id="rIdKtShapes" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/drawing" Target="../drawings/drawing${n}.xml"/></Relationships>`);
    zip.file(relsP, rels);
    let ct = await zip.file("[Content_Types].xml").async("string");
    ct = ct.replace("</Types>", `<Override PartName="/xl/drawings/drawing${n}.xml" ContentType="application/vnd.openxmlformats-officedocument.drawing+xml"/></Types>`);
    zip.file("[Content_Types].xml", ct);
    let sx = await zip.file(sheetP).async("string");
    if (!/<worksheet\b[^>]*xmlns:r=/.test(sx)) sx = sx.replace(/<worksheet\b/, '<worksheet xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"');
    const at = ["<legacyDrawing", "<legacyDrawingHF", "<picture", "<oleObjects", "<controls", "<webPublishItems", "<tableParts", "<extLst", "</worksheet>"].map(k => sx.indexOf(k)).filter(i => i >= 0).sort((a, b) => a - b)[0];
    sx = sx.slice(0, at) + '<drawing r:id="rIdKtShapes"/>' + sx.slice(at);
    zip.file(sheetP, sx);
  }
  return zip.generateAsync({ type:"blob", compression:"DEFLATE", mimeType: XLSX_MIME });
}
function rgbHexTint(hex, a){ const [r,g,b] = hexToRgb(hex); const m = x => Math.round(x + (255 - x) * a).toString(16).padStart(2, "0").toUpperCase(); return m(r) + m(g) + m(b); }

/* ================= PDF (canvas → jsPDF) ================= */
let logoImg = null;
function getLogo(){ return logoImg || (logoImg = new Promise(res => { const i = new Image(); i.onload = () => res(i); i.onerror = () => res(null); i.src = LOGO; })); }
const PFONT = '"Hiragino Sans","Hiragino Kaku Gothic ProN","Noto Sans JP","Yu Gothic","Meiryo",sans-serif';
async function exportPdf(o){
  if (!window.jspdf) await loadLib(LIB.pdf);
  await document.fonts?.ready;
  const logo = await getLogo();
  const paper = o.paper === "a4" ? { w:297, h:210, k:9 } : { w:420, h:297, k:7 };
  const pages = [drawSheet(o, paper, logo)];
  if (o.list) pages.push(...drawListPages(o, paper));
  const { jsPDF } = window.jspdf;
  const doc = new jsPDF({ orientation:"landscape", unit:"mm", format: o.paper, compress:true });
  pages.forEach((cv, i) => { if (i) doc.addPage(o.paper, "landscape"); doc.addImage(cv.toDataURL("image/png"), "PNG", 0, 0, paper.w, paper.h, undefined, "FAST"); });
  doc.setProperties({ title: exportName(o, "pdf"), creator: "現場工程表", author: meName() || "" });
  download(doc.output("blob"), exportName(o, "pdf"));
  toast(t("exported"));
}
function mkCanvas(paper){
  const cv = document.createElement("canvas"); cv.width = Math.round(paper.w * paper.k); cv.height = Math.round(paper.h * paper.k);
  const c = cv.getContext("2d"); c.scale(paper.k, paper.k); c.fillStyle = "#fff"; c.fillRect(0, 0, paper.w, paper.h); c.textBaseline = "alphabetic";
  return { cv, c };
}
function pText(c, s, x, y, size, opt = {}){
  c.font = `${opt.bold ? "700" : "400"} ${size}px ${PFONT}`; c.fillStyle = opt.color || "#000"; c.textAlign = opt.align || "left";
  if (opt.max) { let str = String(s); if (c.measureText(str).width > opt.max){ while (str.length > 1 && c.measureText(str + "…").width > opt.max) str = str.slice(0, -1); str += "…"; } c.fillText(str, x, y); }
  else c.fillText(String(s), x, y);
}
function pVert(c, s, x, y, size, opt = {}){
  const chars = String(s).split(""); const lh = size * 1.08;
  chars.forEach((ch, i) => pText(c, ch, x, y + size + i * lh, size, { ...opt, align:"center" }));
}
function pLine(c, x0, y0, x1, y1, w, color, dash){ c.beginPath(); c.setLineDash(dash || []); c.strokeStyle = color || "#000"; c.lineWidth = w; c.moveTo(x0, y0); c.lineTo(x1, y1); c.stroke(); c.setLineDash([]); }
function pRect(c, x, y, w, h, fill, stroke, lw){ if (fill){ c.fillStyle = fill; c.fillRect(x, y, w, h); } if (stroke){ c.strokeStyle = stroke; c.lineWidth = lw || .2; c.strokeRect(x, y, w, h); } }

function sheetLayout(o, paper){
  const days = exportDays(o), n = days.length, d0 = days[0], d1 = days[n-1];
  const idx = new Map(days.map((d, i) => [d, i]));
  const M = 8, GW = 9, AW = 15, RW = o.paper === "a4" ? 26 : 34;
  const X0 = M, XA = X0 + GW, XD = XA + AW, XR = paper.w - M - RW, XE = paper.w - M;
  const dw = (XR - XD) / n;
  const rows = buildLayout(days, { filter: o.filter, hideMode: true, dw, fs: 2.5 });
  const TOP = M, titleH = 11, goalsH = (o.sec.goals && o.view === "month") ? 6 : 0, headH = 13;
  const nearH = o.sec.near ? 5 : 0, dutyRH = 3.9, dutyH = o.sec.duty ? dutyRH * 8 : 0;
  const bodyTop = TOP + titleH + goalsH + headH;
  const wc = document.createElement("canvas").getContext("2d"), WFS = o.view === "week" ? 2.2 : 1.9, WLH = WFS * 1.18;
  const witBy = new Map(); if (o.sec.witness) for (const w of witnessIn(d0, d1)){ const L = wrapText(wc, [w.time, w.place, w.text].filter(Boolean).join(" "), dw - 1.4, WFS); if (!witBy.has(w.date)) witBy.set(w.date, []); witBy.get(w.date).push({ w, L }); }
  const witH = o.sec.witness ? Math.max(9, 2 + Math.max(0, ...[...witBy.values()].map(a => a.reduce((s, x) => s + x.L.length * WLH + .9, 0)))) : 0;
  const BK = bottomOrder().filter(k => o.sec[k]);
  /* events: stacked lanes, wrapped text */
  let evH = 0, evLay = null;
  if (o.sec.events){
    const FSe = 2.3, LHe = 2.9, laneEnd = [], laneH = [], items = [];
    let holH = 0; if (o.view === "week" && days.some(d => { const di = dayInfo(d); return di.name && di.kind !== "sat" && di.kind !== "sun"; })) holH = 4.8;
    for (const ev of eventsIn(d0, d1)){
      const s = ev.start < d0 ? d0 : ev.start, e = (ev.end || ev.start) > d1 ? d1 : (ev.end || ev.start);
      const x = XD + idx.get(s) * dw, w = (idx.get(e) - idx.get(s) + 1) * dw, vertical = w < 12 && o.view === "month";
      const lines = vertical ? [] : wrapText(wc, ev.name, w - 1.8, FSe), eh = vertical ? 0 : lines.length * LHe + 1.8;
      let l = 0; while (laneEnd[l] != null && laneEnd[l] >= s) l++; laneEnd[l] = e;
      laneH[l] = Math.max(laneH[l] || 0, eh); items.push({ ev, x, w, l, vertical, lines });
    }
    const top = []; let acc = holH + .8; laneH.forEach((v, l) => { top[l] = acc; acc += v + .8; });
    evH = Math.max(o.view === "week" ? 12 : 17, acc + 1.2); evLay = { items, top, laneH, FSe, LHe };
  }
  /* user-defined rows */
  const crows = BK.filter(k => bottomDef(k)).map(k => { const def = bottomDef(k), lines = (def.lines && def.lines.length ? def.lines : [""]).slice(0, 8);
    const lh = lines.map((_, li) => { let m = 1; for (const d of days){ const s = String(rowVal(def.id, d)?.[li] ?? ""); if (s) m = Math.max(m, wrapText(wc, s, dw - 1, 2.3).length); } return Math.max(3.8, m * 2.8 + 1.2); });
    return { key:k, def, lines, lh, H: lh.reduce((a, b) => a + b, 0) }; });
  const bottomH = nearH + evH + witH + dutyH + crows.reduce((s, r) => s + r.H, 0);
  const marks = marksIn(days, rows.map(r => r.area.id));
  const markH = pdfMarkLegend(document.createElement("canvas").getContext("2d"), marks, X0, XE, GW + AW);
  const totalLanes = rows.reduce((s, r) => s + r.lanes, 0) || 1;
  const MINLANE = 5.2;
  /* height the sheet needs at the smallest readable lane height */
  const need = bodyTop + markH + totalLanes * MINLANE + rows.length * 1.2 + bottomH + M;
  const avail = paper.h - M - bodyTop - markH - bottomH - rows.length * 1.2;
  const laneH = clamp(avail / totalLanes, MINLANE, o.view === "week" ? 10 : 8.4);
  return { days, n, d0, d1, idx, M, GW, AW, RW, X0, XA, XD, XR, XE, dw, rows, TOP, titleH, goalsH, headH, nearH, evH, evLay, witH, witBy, WFS, WLH, BK, crows, dutyRH, dutyH, bottomH, marks, markH, laneH, need };
}
function drawSheet(o, paper, logo){
  let s = 1, L = sheetLayout(o, paper), page = paper;
  for (let i = 0; i < 6 && L.need > page.h + .01; i++){
    s = Math.max(s * 1.02, L.need / paper.h);
    page = { w: paper.w * s, h: paper.h * s, k: paper.k };
    L = sheetLayout(o, page);
  }
  // keep the bitmap within what browsers can allocate (about 16 megapixels)
  page = { ...page, k: Math.min(paper.k, Math.sqrt(15.5e6 / (page.w * page.h))) };
  const { days, n, d0, d1, idx, M, GW, AW, RW, X0, XA, XD, XR, XE, dw, rows, TOP, titleH, goalsH, headH, nearH, evH, evLay, witH, witBy, WFS, WLH, BK, crows, dutyRH, dutyH, bottomH, marks, markH, laneH } = L;
  paper = page;
  const pr = S.D.project || {};
    const { cv, c } = mkCanvas(paper);
    const prow = rows, isLast = true;
    // title
    pRect(c, X0, TOP, GW + AW, titleH, null, "#000", .45);
    pText(c, o.view === "week" ? t("weeklyTitle") : t("monthlyTitle"), X0 + (GW + AW) / 2, TOP + titleH / 2 + 1.6, 4.3, { bold:true, align:"center" });
    pText(c, pr.name || "", XD + 2, TOP + 5, 3.6, { bold:true, max: XR - XD - 50 });
    pText(c, [pr.period?.start ? `${t("projPeriod")}：${fmtYMD(pr.period.start)}〜${pr.period.end ? fmtYMD(pr.period.end) : ""}` : "", `${t("printedAt")}：${fmtTime(Date.now())}`, meName() ? `${t("author")}：${meName()}` : ""].filter(Boolean).join("　　"), XD + 2, TOP + 9.4, 2.4, { color:"#444" });
    if (logo){ const lh = titleH - 1, lw = lh * logo.width / logo.height; c.drawImage(logo, XE - lw, TOP + .3, lw, lh); }
    pText(c, pr.company || "", XE - (logo ? (titleH - 1) * logo.width / logo.height + 2 : 0), TOP + 9.4, 2.6, { align:"right", color:"#444" });
    let y = TOP + titleH;
    if (markH){ pdfMarkLegend(c, marks, X0, XE, GW + AW, y); y += markH; }
    const frameTop = y;
    if (goalsH){
      const m = S.D.months.get(o.month) || {};
      pRect(c, X0, y, XE - X0, goalsH, "#f6f7f9", "#000", .2);
      pText(c, t("monthGoals"), X0 + (GW + AW) / 2, y + 4.1, 2.7, { bold:true, align:"center" });
      pText(c, (m.goals || []).filter(Boolean).map((x, i) => "①②③"[i] + " " + x).join("　　　") || "—", XD + 2, y + 4.1, 2.7, { max: XR - XD - 4 });
      if (m.wire){ pText(c, `${t("wireColor")}：`, XR + 2, y + 4.1, 2.4); c.font = `400 2.4px ${PFONT}`; const wx = XR + 2 + c.measureText(`${t("wireColor")}：`).width; pRect(c, wx, y + 1.6, 3.2, 3.2, WIRE[m.wire] || m.wire, "#000", .15); pText(c, m.wire, wx + 4.2, y + 4.1, 2.5, { bold:true }); }
      y += goalsH;
    }
    // header
    const hy = y;
    pRect(c, X0, hy, XE - X0, headH, null, "#000", .45);
    pText(c, t("monthDay"), XD - 2, hy + 4, 2.5, { align:"right" }); pText(c, t("tradeQty"), X0 + 2, hy + headH - 1.6, 2.5);
    let ms = 0;
    for (let i = 0; i <= n; i++){
      if (i === n || (i > 0 && ym(days[i]) !== ym(days[i-1]))){
        pText(c, fmtMonth(ym(days[ms])), XD + (ms + i) / 2 * dw, hy + 3.6, 2.6, { align:"center", bold:true });
        if (ms > 0) pLine(c, XD + ms * dw, hy, XD + ms * dw, hy + 4.6, .2, "#000");
        ms = i;
      }
    }
    pLine(c, XD, hy + 4.6, XR, hy + 4.6, .2, "#000");
    pLine(c, XD, hy + 8.8, XR, hy + 8.8, .15, "#888");
    days.forEach((d, i) => {
      const x = XD + i * dw, di = dayInfo(d), w = dow(d);
      if (di.off) pRect(c, x, hy + 4.6, dw, headH - 4.6, "#d0d0d0");
      pText(c, parseD(d).getDate(), x + dw / 2, hy + 7.9, Math.min(2.6, dw * .42), { align:"center", color: w === 0 || di.kind === "hol" ? "#c00000" : "#000" });
      pText(c, WD()[w] + (o.view === "week" && di.name ? " " + di.name : ""), x + dw / 2, hy + 12, Math.min(2.2, dw * .38), { align:"center", max: dw - .6 });
      pLine(c, x, hy + 4.6, x, hy + headH, .12, "#777");
    });
    pText(c, t("remarks"), XR + RW / 2, hy + 8, 2.8, { align:"center" });
    [XA, XD, XR].forEach(x => pLine(c, x, hy + (x === XA ? 4.6 : 0), x, hy + headH, .25, "#000"));
    y = hy + headH;
    // body
    const bodyY0 = y;
    const bodyH0 = prow.reduce((s, r) => s + r.lanes * laneH + 1.2, 0);
    const room = (paper.h - M - (isLast ? bottomH : 0)) - bodyY0;
    const pad = prow.length ? Math.min(Math.max(0, room - bodyH0) / prow.length, laneH * 3) : 0;   // spread spare height over rows
    const bodyH = bodyH0 + pad * prow.length;
    const secTotal = isLast ? bottomH : 0;
    const fillTo = isLast ? paper.h - M - secTotal : Math.max(bodyY0 + bodyH, paper.h - M);
    days.forEach((d, i) => { if (dayInfo(d).off) pRect(c, XD + i * dw, bodyY0, dw, fillTo - bodyY0 + (isLast ? secTotal - dutyH : 0), "#d0d0d0"); });
    {   // coloured cells, under the grid and the bars
      const cells = markCells(); let ry = bodyY0;
      for (const r of prow){
        const rh = r.lanes * laneH + 1.2 + pad;
        days.forEach((d, i) => { const mk = cells.get(cellKey(r.area.id, d)); if (mk) pRect(c, XD + i * dw, ry, dw, rh, rgba(mk.color, .55)); });
        ry += rh;
      }
    }
    for (let i = 1; i < n; i++) pLine(c, XD + i * dw, bodyY0, XD + i * dw, fillTo, .1, "#9a9a9a");
    let gi = 0; const rowsY = [];
    while (gi < prow.length){
      const g = prow[gi].group; const gy0 = y; const single = prow[gi].group.id === prow[gi].area.id;
      while (gi < prow.length && prow[gi].group.id === g.id){
        const r = prow[gi++]; const rh = r.lanes * laneH + 1.2 + pad;
        rowsY.push({ area: r.area.id, y: y + .6 + pad / 2 });
        pLine(c, single ? X0 : XA, y, XE, y, .2, "#000");
        if (!single) pText(c, r.area.name, XA + 2, y + rh / 2 + 1, 2.8, { max: AW - 3 });
        if (r.area.note){ const lines = wrapText(c, r.area.note, RW - 2, 2.3); lines.slice(0, Math.max(1, Math.floor(rh / 3))).forEach((ln, k) => pText(c, ln, XR + 1, y + 3 + k * 2.9, 2.3)); }
        for (const it of r.items) drawPdfBar(c, it, XD + idx.get(it.s) * dw, (idx.get(it.e) - idx.get(it.s) + 1) * dw, y + .6 + pad / 2 + it.lane * laneH, laneH, dw);
        y += rh;
      }
      pLine(c, X0, gy0, XE, gy0, .35, "#000");
      if (single) pText(c, g.name, X0 + 1.5, gy0 + (y - gy0) / 2 + 1, 2.8, { bold:true, max: GW + AW - 2 });
      else { const gh = y - gy0, fs = Math.min(2.9, (gh - 2) / Math.max(1, g.name.length) / 1.08); pVert(c, g.name, X0 + GW / 2, gy0 + (gh - g.name.length * fs * 1.08) / 2 - .6, fs, { bold:true }); }
    }
    y = Math.max(y, isLast ? y : fillTo);
    if (isLast){
      y = paper.h - M - bottomH;
      for (const bk of BK){
      if (bk === "near"){
        pLine(c, X0, y, XE, y, .35, "#000");
        pText(c, t("near"), X0 + (GW + AW) / 2, y + 3.6, 2.6, { align:"center", color:"#d7262b", bold:true });
        days.forEach((d, i) => { if (nearOn(d)) pText(c, t("nearYes"), XD + i * dw + dw / 2, y + 3.6, 2.4, { align:"center", color:"#d7262b", bold:true }); });
        y += nearH;
      }
      else if (bk === "events"){
        pLine(c, X0, y, XE, y, .35, "#000");
        pText(c, t("events"), X0 + (GW + AW) / 2, y + evH / 2 + 1.8, 4.2, { align:"center", bold:true });
        days.forEach((d, i) => { const di = dayInfo(d); if (di.name && di.kind !== "sat" && di.kind !== "sun"){ const fs = Math.min(2.1, dw * .55); if (o.view === "week") pText(c, (di.kind === "work" ? t("holTypeWork") + "：" : "") + di.name, XD + i * dw + dw / 2, y + 3.3, 2.3, { align:"center", color: di.kind === "work" ? "#0a7f8c" : "#777", bold: di.kind === "work", max: dw - .5 }); else pVert(c, di.name.slice(0, Math.floor((evH - 1) / (fs * 1.08))), XD + i * dw + dw / 2, y + .3, fs, { color:"#777" }); } });
        for (const it of evLay.items){ const { ev, x, w, l, vertical, lines } = it, yy = y + evLay.top[l], col = ev.color || "#1c2430";
          if (vertical){ const fs = Math.min(2.2, (evH - 1.5) / Math.max(1, ev.name.length) / 1.08); pRect(c, x + .3, y + .3, w - .6, evH - .6, "#fff"); pVert(c, ev.name, x + w / 2, y + .5, fs, { color: col, bold:true }); }
          else { pRect(c, x + .4, yy, w - .8, evLay.laneH[l], rgba(col, .1), col, .2); lines.forEach((ln, k) => pText(c, ln, x + w / 2, yy + 2.3 + k * evLay.LHe, evLay.FSe, { align:"center", bold:true, color: col })); }
        }
        y += evH;
      }
      else if (bk === "witness"){
        pLine(c, X0, y, XE, y, .35, "#000");
        const wl = wrapText(c, t("witness"), GW + AW - 2, 3.4); wl.forEach((ln, k) => pText(c, ln, X0 + (GW + AW) / 2, y + witH / 2 + 1.2 + (k - (wl.length - 1) / 2) * 4, 3.4, { align:"center", bold:true }));
        days.forEach((d, i) => { if (dayInfo(d).off) pRect(c, XD + i * dw, y, dw, witH, "#ececec"); });
        witBy.forEach((arr, d) => { let yy = y + 1.2; const x = XD + idx.get(d) * dw + .7; for (const { w, L } of arr){ L.forEach((ln, k) => { pText(c, ln, x, yy + WFS * .9 + k * WLH, WFS, { color: WIT_COL[w.kind || ""] || "#000", bold: k === 0 }); }); yy += L.length * WLH + .9; } });
        y += witH;
      }
      else if (bk === "duty"){
        pLine(c, X0, y, XE, y, .35, "#000");
        const labs = [[0, 2, t("duty")], [2, 3, t("hazards")], [5, 3, t("measures")]];
        labs.forEach(([k, cnt, s]) => { pLine(c, X0, y + k * dutyRH, XD, y + k * dutyRH, .2, "#000"); });
        pText(c, t("duty"), X0 + GW / 2 + 1, y + dutyRH + 1, 2.4, { align:"center" });
        pText(c, S.D.project?.company || t("ourCompany"), XA + AW / 2 + 1, y + dutyRH - 1, 2.3, { align:"center", max: AW - 1 });
        pText(c, t("dutyVendor"), XA + AW / 2 + 1, y + dutyRH * 2 - 1, 2.3, { align:"center", max: AW - 1 });
        pLine(c, XA + 1, y, XA + 1, y + dutyRH * 2, .2, "#000"); pLine(c, XA + 1, y + dutyRH, XD, y + dutyRH, .15, "#000");
        pText(c, t("hazards"), X0 + (GW + AW) / 2, y + dutyRH * 3.5 + 1, 2.6, { align:"center", max: GW + AW - 1 });
        { const ml = wrapText(c, t("measures"), GW + AW - 2, 2.4).slice(0, 3); ml.forEach((ln, k) => pText(c, ln, X0 + (GW + AW) / 2, y + dutyRH * 6.5 + 1 + (k - (ml.length - 1) / 2) * 3, 2.4, { align:"center" })); }
        for (const du of dutyIn(d0, d1)){
          const s = du.start < d0 ? d0 : du.start, e = (du.end || du.start) > d1 ? d1 : (du.end || du.start);
          const x = XD + idx.get(s) * dw, w = (idx.get(e) - idx.get(s) + 1) * dw;
          const vals = [du.person, vName(du.vendor) || du.vendorText || "", ...(du.hazards || []).concat(["","",""]).slice(0,3), ...(du.measures || []).concat(["","",""]).slice(0,3)];
          pRect(c, x, y, w, dutyH, "#fff");
          vals.forEach((v, k) => { pLine(c, x, y + (k + 1) * dutyRH, x + w, y + (k + 1) * dutyRH, .12, "#000"); pText(c, v || "", x + w / 2, y + k * dutyRH + dutyRH * .72, 2.5, { align:"center", max: w - 1 }); });
          pLine(c, x, y, x, y + dutyH, .2, "#000"); pLine(c, x + w, y, x + w, y + dutyH, .2, "#000");
        }
        y += dutyH;
      }
      else { const cr = crows.find(r => r.key === bk); if (cr){
        pLine(c, X0, y, XE, y, .35, "#000");
        const multi = cr.lines.some((x, i) => i > 0 || x);
        if (multi){ let fs = 2.4, nl = wrapText(c, cr.def.name, GW - 1.2, fs); while (nl.length * fs * 1.2 > cr.H - .6 && fs > 1.3){ fs -= .1; nl = wrapText(c, cr.def.name, GW - 1.2, fs); } nl.forEach((ln, k) => pText(c, ln, X0 + GW / 2, y + cr.H / 2 + fs * .35 + (k - (nl.length - 1) / 2) * fs * 1.2, fs, { align:"center", bold:true }));
          cr.lines.forEach((lb, li) => { const ty = y + cr.lh.slice(0, li).reduce((a, b) => a + b, 0); if (li) pLine(c, XA, ty, XE, ty, .12, "#000"); pText(c, lb, XA + AW / 2, ty + cr.lh[li] / 2 + .9, 2.1, { align:"center", max: AW - 1 }); }); }
        else { const nl = wrapText(c, cr.def.name, GW + AW - 2, 2.6); nl.forEach((ln, k) => pText(c, ln, X0 + (GW + AW) / 2, y + cr.H / 2 + 1 + (k - (nl.length - 1) / 2) * 3, 2.6, { align:"center", bold:true })); }
        days.forEach((d, i) => { if (dayInfo(d).off) pRect(c, XD + i * dw, y, dw, cr.H, "#ececec"); });
        days.forEach((d, i) => { const v = rowVal(cr.def.id, d); if (!v) return; let ty = y;
          cr.lines.forEach((_, li) => { const sv = String(v[li] ?? ""); if (sv){ const flag = cr.def.flag && li === 0, lns = wrapText(c, sv, dw - 1, 2.3); lns.forEach((ln, k) => pText(c, ln, XD + i * dw + dw / 2, ty + (cr.lh[li] - lns.length * 2.8) / 2 + 2.1 + k * 2.8, 2.3, { align:"center", bold: flag && sv === "有", color: flag && sv === "有" ? "#d7262b" : flag && sv === "無" ? "#777" : "#000" })); } ty += cr.lh[li]; }); });
        y += cr.H;
      } }
      }
    }
    // frame
    const yEnd = isLast ? paper.h - M : fillTo;
    const drawNotes = o.stickies ? () => drawPdfNotes(c, rowsY, days, XD, XE, dw, laneH, o.paper === "a4" ? .85 : 1) : null;
    pRect(c, X0, frameTop, XE - X0, yEnd - frameTop, null, "#000", .5);
    [XA, XD, XR].forEach(x => pLine(c, x, bodyY0, x, isLast ? paper.h - M - bottomH + (x === XA ? 0 : 0) : yEnd, x === XA ? .2 : .3, "#000"));
    if (isLast && bottomH){ pLine(c, XD, paper.h - M - bottomH, XD, yEnd, .3, "#000"); pLine(c, XR, paper.h - M - bottomH, XR, yEnd, .3, "#000"); }
    drawNotes?.();
  return cv;
}
function wrapText(c, s, max, size){
  c.font = `400 ${size}px ${PFONT}`; const out = []; let line = "";
  for (const ch of String(s)){ if (ch === "\n"){ out.push(line); line = ""; continue; } if (c.measureText(line + ch).width > max){ out.push(line); line = ch; } else line += ch; }
  if (line) out.push(line); return out;
}
function drawPdfBar(c, it, x, w, y, lh, dw){
  const tk = it.tk, st = styleOf(tk), col = st.color;
  const fs = clamp(lh * .3, 2, 2.6);
  const lw = clamp(st.thick * .16, .3, 1.3);
  const labColor = tk.important ? "#d7262b" : "#000";
  const lab = (tk.done ? "✓" : "") + (tk.name || "") + (tk.note ? " ※" : "");
  if (tk.kind === "ms"){
    const cx = x + dw / 2, cy = y + lh * .48, r = Math.min(1.6, dw * .3);
    c.beginPath(); c.moveTo(cx, cy - r); c.lineTo(cx + r, cy); c.lineTo(cx, cy + r); c.lineTo(cx - r, cy); c.closePath(); c.fillStyle = tk.important ? "#d7262b" : col; c.fill();
    pText(c, lab, cx + r + .6, cy - r - .2, fs, { color: labColor, bold: tk.important });
    if (tk.sub) pText(c, tk.sub, cx - r, cy + r + fs + .2, fs * .92, { color:"#222" });
    return;
  }
  const ln = ["line","dashed","dotted","double"].includes(st.style);
  if (ln){
    const ly = y + lh * .48, x0 = x + .5, x1 = x + w - .5;
    if (st.style === "double"){ pLine(c, x0, ly - lw * .7, x1, ly - lw * .7, lw * .55, col); pLine(c, x0, ly + lw * .7, x1, ly + lw * .7, lw * .55, col); }
    else pLine(c, x0, ly, x1, ly, lw, col, st.style === "dashed" ? [2.2, 1.3] : st.style === "dotted" ? [.5, .7] : null);
    const cap = st.cap, r = Math.max(.9, lw * 1.05);
    const drawCap = (cx, right) => {
      c.fillStyle = col;
      if (cap === "dot"){ c.beginPath(); c.arc(cx, ly, r, 0, Math.PI * 2); c.fill(); }
      else if (cap === "diamond"){ c.beginPath(); c.moveTo(cx, ly - r * 1.3); c.lineTo(cx + r * 1.3, ly); c.lineTo(cx, ly + r * 1.3); c.lineTo(cx - r * 1.3, ly); c.closePath(); c.fill(); }
      else if (cap === "bar") pLine(c, cx, ly - r * 1.4, cx, ly + r * 1.4, lw * .8, col);
      else if (cap === "arrow" && right){ c.beginPath(); c.moveTo(cx + r * .4, ly); c.lineTo(cx - r * 1.6, ly - r * 1.3); c.lineTo(cx - r * 1.6, ly + r * 1.3); c.closePath(); c.fill(); }
    };
    if (cap && cap !== "none"){ if (!it.clipL) drawCap(x0, false); if (!it.clipR) drawCap(x1, true); }
    if (lab) pText(c, lab, x0 + .3, ly - r - .5, fs, { color: labColor, bold: tk.important });
    if (tk.sub) pText(c, tk.sub, x0 + .3, ly + r + fs + .1, fs * .92, { color: tk.important && !tk.name ? "#d7262b" : "#222" });
  } else {
    const by = y + lh * .16, bh = lh * .56;
    if (st.style === "outline") pRect(c, x + .3, by, w - .6, bh, rgba(col, .14), col, .3);
    else if (st.style === "hatch"){ pRect(c, x + .3, by, w - .6, bh, rgba(col, .18), col, .25); c.save(); c.beginPath(); c.rect(x + .3, by, w - .6, bh); c.clip(); for (let k = -bh; k < w; k += 1.4) pLine(c, x + k, by + bh, x + k + bh, by, .25, col); c.restore(); }
    else pRect(c, x + .3, by, w - .6, bh, col);
    const tc = st.style === "bar" ? st.textColor : (tk.important ? "#d7262b" : "#000");
    c.save(); c.beginPath(); c.rect(x, by - 3, Math.max(w, 60), bh + 3); c.clip();
    if (lab) pText(c, lab, x + 1, by + bh / 2 + fs * .36, fs, { color: tc, bold:true, max: Math.max(w - 1.4, dw * 3) });
    c.restore();
    if (tk.sub) pText(c, tk.sub, x + .6, by + bh + fs + .1, fs * .9, { color:"#222" });
  }
}
function drawListPages(o, paper){
  const days = exportDays(o);
  const rows = buildLayout(days, { filter: o.filter, hideMode: true });
  const items = rows.flatMap(r => r.items.map(it => ({ tk: it.tk, r }))).sort((a, b) => a.tk.start < b.tk.start ? -1 : a.tk.start > b.tk.start ? 1 : 0);
  if (!items.length) return [];
  const M = 10, cols = [[t("period"), 30], [t("area"), 38], [t("taskName"), 70], [t("trade"), 30], [t("vendor"), 38], [t("noteCaution"), 0], [t("lastEdit"), 30]];
  const fixed = cols.reduce((s, c) => s + c[1], 0); cols[5][1] = paper.w - 2 * M - fixed;
  const pages = []; let pg = null, y = 0;
  const newPage = () => {
    pg = mkCanvas(paper); pages.push(pg.cv); y = M;
    pText(pg.c, `${t("taskList")}　${o.view === "week" ? `${fmtYMD(days[0])} – ${fmtYMD(days[days.length-1])}` : fmtMonth(o.month)}`, M, y + 5, 4.2, { bold:true });
    pText(pg.c, S.D.project?.name || "", paper.w - M, y + 5, 2.8, { align:"right", color:"#555" });
    y += 9; let x = M; pRect(pg.c, M, y, paper.w - 2 * M, 6, "#1c2430");
    cols.forEach(([hd, w]) => { pText(pg.c, hd, x + 1.5, y + 4.2, 2.7, { color:"#fff", bold:true }); x += w; }); y += 6;
  };
  newPage();
  let rowNo = 0;
  for (const { tk, r } of items){
    const end = tk.kind === "ms" ? tk.start : tk.end || tk.start;
    const noteLines = tk.note ? wrapText(pg.c, tk.note, cols[5][1] - 3, 2.6) : [""];
    const rh = Math.max(6, noteLines.length * 3.4 + 2.4);
    if (y + rh > paper.h - M){ newPage(); }
    const c = pg.c; let x = M;
    const cells = [`${fmtMD(tk.start)}${end !== tk.start ? "–" + fmtMD(end) : ""}`, r.group.id === r.area.id ? r.group.name : `${r.group.name} ${r.area.name}`, [tk.name, tk.sub].filter(Boolean).join(" / "), trName(tk.trade), vName(tk.vendor), null, tk.updatedBy || ""];
    pRect(c, M, y, paper.w - 2 * M, rh, rowNo++ % 2 ? "#f6f7f9" : null);
    pRect(c, M + cols[0][1] + cols[1][1] + .4, y + 1.2, .9, rh - 2.4, styleOf(tk).color);
    cells.forEach((v, i) => {
      if (i === 5) noteLines.forEach((ln, k) => pText(c, ln, x + 1.5, y + 4 + k * 3.4, 2.6, { color:"#b45309" }));
      else pText(c, v, x + 1.5 + (i === 2 ? 1.5 : 0), y + 4, 2.6, { max: cols[i][1] - 3, color: i === 2 && tk.important ? "#d7262b" : "#111", bold: i === 2 });
      x += cols[i][1];
    });
    pLine(c, M, y + rh, paper.w - M, y + rh, .1, "#ccc");
    y += rh;
  }
  return pages;
}

/* ---------- boot ---------- */
function readRoute(){
  const p = (location.hash || "").replace(/^#\/?/, "").split("/");
  if (p[0] === "v" && p[1]){ history.replaceState(null, "", "#/vendor/" + p[1]); return readRoute(); }
  if (p[0] === "vendor" && !IS_FILE){
    S.portal = p[1] ? decodeURIComponent(p[1]) : "";
    if (S.portal) ls.set("kt-vendor", S.portal);
  } else S.portal = null;
}
const rerender = debounce(() => { if (S.drag) return; if (flinging()) return rerender(); render(); }, 60);
async function boot(){
  applyTheme(); readRoute(); render();
  let db = null;
  if (window.claude && typeof window.claude.use === "function"){ try { db = await window.claude.use("db"); } catch { db = null; } }
  const cfg = window.KT_CONFIG || window.DANDORI_CONFIG || {};
  if (new URLSearchParams(location.search).has("local")) store = localStore();
  else if (db) store = remoteStore(db);
  else if (cfg.backend === "azure") store = azureStore(cfg);
  else store = localStore();
  if (store.mode === "local") S.sync = "local";
  if ("serviceWorker" in navigator && !window.claude && location.protocol === "https:") navigator.serviceWorker.register("sw.js").catch(() => {});
  const need = ["areas","vendors","trades","tasks","events","duty","months","config","notes","marks","witness"];
  const got = new Set();
  const timer = setTimeout(() => { if (!S.loaded){ setSync("offline"); render(); } }, 12000);
  const mark = (k, meta) => {
    if (meta?.fromCache) return;
    got.add(k);
    if (!S.loaded && need.every(x => got.has(x))){ S.loaded = true; clearTimeout(timer); if (store.mode !== "local") setSync("synced"); restoreAuth(); bkInit(); }
    rerender(); refreshSettings();
  };
  const onErr = e => { console.error(e); if (!S.loaded) S.loadErr = e; setSync("offline"); if (S.loaded) toast(t("s_offline") + (e?.code ? ` (${e.code})` : ""), true); render(); };
  for (const k of ["areas","vendors","trades","tasks","events","duty","notes","marks","witness"]){
    store.watchCol(COL[k], (rows, meta) => { mirrorCol(COL[k], rows); S.D[k] = new Map(rows.map(r => [r.id, { ...r.data, id: r.id }])); mark(k, meta); }, onErr);
  }
  store.watchCol(COL.months, (rows, meta) => { mirrorCol(COL.months, rows); S.D.months = new Map(rows.map(r => [r.id, r.data])); mark("months", meta); }, onErr);
  store.watchCol(COL.config, (rows, meta) => {
    mirrorCol(COL.config, rows);
    const m = new Map(rows.map(r => [r.id, r.data]));
    const prevSec = S.D.security?.hash;
    for (const n of ["project","team","security","holidays","near","bottom"]) S.D[n] = m.get(n) || null;
    S.D.rv = new Map([...m].filter(([k]) => k.startsWith("rv_")).map(([k, v]) => [k.slice(3), v]));
    resetDayCache();
    if (S.loaded && !S.settingUp && prevSec !== S.D.security?.hash) restoreAuth();
    if (S.loaded && !S.settingUp && S.auth && !memberById(S.auth.mid)) restoreAuth();
    mark("config", meta);
  }, onErr);
  let lastW = innerWidth;
  addEventListener("resize", debounce(() => { if (S.loaded && S.D.security && innerWidth !== lastW){ lastW = innerWidth; render(); } }, 150));
  addEventListener("hashchange", () => { readRoute(); render(); });
  matchMedia("(prefers-color-scheme: dark)").addEventListener?.("change", () => { if (S.theme === "auto" && S.loaded) render(); });
  setInterval(() => { if (!S.drag && !document.querySelector(".overlay")) render(); }, 5 * 60000);
}

/* ---------- 業者用モード (vendor portal) ----------
   #/vendor        → pick who you are
   #/vendor/{id}   → only that vendor's schedule (read-only, phone-first) */
let portalTab = ls.get("kt-ptab", "agenda");
const goVendor = id => { location.hash = id ? "#/vendor/" + encodeURIComponent(id) : "#/vendor"; };

function renderPortal(app){
  const v = S.portal ? S.D.vendors.get(S.portal) : null;
  if (S.portal && !v && S.loaded){ ls.del("kt-vendor"); }
  app.append(v ? portalHome(v) : portalPick());
  const key = (S.portal || "") + "|" + portalTab;
  if (renderPortal.key !== key){ renderPortal.key = key; scrollTo(0, 0); }
}

function portalHead(v){
  const proj = S.D.project || {};
  return h("header", { class:"p-head" },
    h("div", { class:"p-brand" }, coLogo(), h("div", { class:"p-brand-t" }, h("b", { text: proj.name || t("appName") }), h("small", { text: t("vendorPortal") }))),
    installBtn(),
    h("div", { class:"menu-wrap" }, h("button", { class:"icon-btn", "aria-label": t("language"), onclick: e => toggleMenu(e, [["ja","日本語"],["zh","中文"],["en","English"]].map(([k, n]) => ({ label:n, checked: S.lang === k, on: () => setLang(k) }))) }, icon("globe"), h("span", { class:"lang-code", text: S.lang.toUpperCase() }))),
    v ? h("button", { class:"p-who", style:`--c:${scrC(v.color || NEUTRAL)}`, onclick: () => goVendor("") }, h("i", { class:"vsw" }), h("span", { text: v.name }), icon("swap", "sm")) : null);
}

function vendorTasks(id){ return list("tasks").filter(tk => tk.vendor === id && tk.start).map(tk => ({ ...tk, end: tk.kind === "ms" ? tk.start : (tk.end || tk.start) })); }

function portalPick(){
  const td = today(), last = ls.get("kt-vendor");
  const vs = vendorsSorted();
  const cnt = id => vendorTasks(id).filter(tk => tk.end >= td).length;
  return h("div", { class:"portal pick" }, portalHead(null),
    h("main", { class:"p-main" },
      h("div", { class:"p-hero" }, icon("truck"), h("h1", { text: t("pickWho") }), h("p", { class:"muted", text: t("pickWhoLead") })),
      !S.loaded ? h("div", { class:"p-empty" }, h("div", { class:"spinner" })) :
      vs.length ? h("div", { class:"p-vlist" }, vs.map(v => h("button", { class:"p-vbtn" + (v.id === last ? " last" : ""), style:`--c:${scrC(v.color || NEUTRAL)}`, onclick: () => goVendor(v.id) },
        h("i", { class:"vsw lg" }), h("span", { class:"p-vname" }, h("b", { text: v.name }), v.id === last ? h("small", { text: t("lastChosen") }) : null),
        h("span", { class:"p-vcnt" }, h("b", { text: String(cnt(v.id)) }), h("small", { text: t("upcomingN") })), icon("right"))))
      : h("div", { class:"p-empty muted", text: t("noVendors") })),
    portalFoot());
}

function portalFoot(){
  return h("footer", { class:"p-foot" }, icon("eye", "sm"), h("span", { text: t("portalRO") }), h("span", { class:"muted", text: `${t("appName")} v${VERSION}` }));
}

function portalHome(v){
  return h("div", { class:"portal" }, portalHead(v),
    h("nav", { class:"p-tabs", role:"tablist" }, [["agenda","list","pAgenda"],["chart","gantt","pChart"]].map(([k, ic, lab]) =>
      h("button", { role:"tab", "aria-selected": String(portalTab === k), onclick: () => { portalTab = k; ls.set("kt-ptab", k); S.jump = "today"; render(); } }, icon(ic), h("span", { text: t(lab) })))),
    portalTab === "chart" ? portalChart(v) : portalAgenda(v),
    portalFoot());
}

/* --- agenda: what does this vendor do, when and where --- */
function portalAgenda(v){
  const td = today(), wkEnd = addDays(td, 6), horizon = addDays(td, 45);
  const all = vendorTasks(v.id).sort((a, b) => a.start < b.start ? -1 : a.start > b.start ? 1 : a.end < b.end ? -1 : 1);
  const now = all.filter(tk => tk.start <= td && tk.end >= td);
  const week = all.filter(tk => tk.start > td && tk.start <= wkEnd);
  const later = all.filter(tk => tk.start > wkEnd);
  const past = all.filter(tk => tk.end < td && tk.end >= addDays(td, -21)).reverse();
  const evs = eventsIn(td, horizon);
  const duty = dutyIn(td, horizon).filter(d => d.vendor === v.id);
  const m = S.D.months.get(ym(td)) || {};
  const goals = (m.goals || []).filter(Boolean);
  const nearDays = Object.keys(S.D.near?.days || {}).filter(d => S.D.near.days[d] && d >= td && d <= wkEnd && all.some(tk => tk.start <= d && tk.end >= d)).sort();
  const grp = (title, ic, items, cls) => items.length ? h("section", { class:"p-sec " + (cls || "") }, h("h2", {}, icon(ic), h("span", { text: title }), h("small", { text: String(items.length) })), items) : null;
  return h("main", { class:"p-main" },
    h("div", { class:"p-sum" },
      h("div", {}, h("b", { text: String(now.length) }), h("small", { text: t("pNow") })),
      h("div", {}, h("b", { text: String(week.length) }), h("small", { text: t("pWeek") })),
      h("div", {}, h("b", { text: String(later.length) }), h("small", { text: t("pLater") }))),
    nearDays.length ? h("div", { class:"p-alert" }, icon("alert"), h("span", { text: t("pNearAlert", { d: nearDays.map(fmtMD).join("・") }) })) : null,
    duty.length ? h("section", { class:"p-sec p-duty" }, h("h2", {}, icon("shield"), h("span", { text: t("pDuty") })),
      duty.map(d => h("div", { class:"p-card" }, h("div", { class:"p-when" }, h("b", { text: rangeText(d.start, d.end) })),
        h("div", { class:"p-body" }, h("b", { text: d.person || "" }),
          (d.hazards || []).filter(Boolean).length ? h("p", { class:"small" }, h("span", { class:"muted", text: t("hazards") + "：" }), d.hazards.filter(Boolean).join(" / ")) : null,
          (d.measures || []).filter(Boolean).length ? h("p", { class:"small" }, h("span", { class:"muted", text: t("measures") + "：" }), d.measures.filter(Boolean).join(" / ")) : null)))) : null,
    !all.length ? h("div", { class:"p-empty" }, icon("calendar"), h("p", { text: t("pNoTasks") })) : null,
    grp(t("pNowT"), "bolt", now.map(tk => taskCard(tk, v, td)), "p-now"),
    grp(t("pWeekT"), "calendar", week.map(tk => taskCard(tk, v, td))),
    grp(t("pLaterT"), "clock", later.slice(0, 30).map(tk => taskCard(tk, v, td))),
    evs.length ? h("section", { class:"p-sec p-ev" }, h("h2", {}, icon("flag"), h("span", { text: t("pEvents") })),
      h("ul", { class:"p-evs" }, evs.slice(0, 12).map(e => h("li", { style:`--c:${scrC(e.color || "#d7262b")}` }, h("b", { text: rangeText(e.start, e.end) }), h("span", { text: e.name }))))) : null,
    goals.length ? h("section", { class:"p-sec p-goalsec" }, h("h2", {}, icon("flag"), h("span", { text: t("monthGoals") })), h("ol", { class:"p-goals" }, goals.map(g => h("li", { text: g })))) : null,
    past.length ? h("details", { class:"p-sec p-past" }, h("summary", {}, icon("check"), h("span", { text: t("pPast") }), h("small", { text: String(past.length) })), past.map(tk => taskCard(tk, v, td))) : null);
}
function rangeText(s, e){ e = e || s; return e === s ? `${fmtMD(s)}（${WD()[dow(s)]}）` : `${fmtMD(s)}（${WD()[dow(s)]}）〜 ${fmtMD(e)}（${WD()[dow(e)]}）`; }
function taskCard(tk, v, td){
  const st = styleOf(tk);
  const wd = workdays(tk.start, tk.end);
  const until = diffDays(tk.start, td);
  const badge = tk.done ? h("span", { class:"p-badge done", text: t("done") })
    : tk.start <= td && tk.end >= td ? h("span", { class:"p-badge now", text: t("pDayOf", { n: workdays(tk.start, td), m: wd }) })
    : until > 0 ? h("span", { class:"p-badge", text: until === 1 ? t("tomorrow") : t("inNDays", { n: until }) }) : null;
  return h("button", { class:"p-card" + (tk.important ? " imp" : "") + (tk.done ? " is-done" : ""), style:`--c:${scrC(st.color)}`, onclick: () => viewTask(tk) },
    h("div", { class:"p-when" }, h("b", { text: tk.kind === "ms" ? `${fmtMD(tk.start)}（${WD()[dow(tk.start)]}）` : rangeText(tk.start, tk.end) }),
      tk.kind !== "ms" ? h("small", { class:"muted", text: t("nWorkdays", { n: wd }) }) : h("small", { class:"muted", text: t("milestone") }), badge),
    h("div", { class:"p-body" },
      h("div", { class:"p-name" }, styleSample(st, "line"), h("b", { class: tk.important ? "red" : "", text: tk.name || tk.sub || t("untitled") })),
      tk.name && tk.sub ? h("div", { class:"muted small", text: tk.sub }) : null,
      h("div", { class:"p-meta" }, h("span", {}, icon("pin", "sm"), areaLabel(tk.area)), tk.trade ? h("span", {}, icon("tool", "sm"), trName(tk.trade)) : null, tk.qty ? h("span", {}, icon("layers", "sm"), tk.qty) : null),
      tk.note ? h("div", { class:"p-note" }, icon("alert", "sm"), h("span", { text: tk.note })) : null));
}

/* --- chart: same Gantt, but only this vendor's rows, read-only --- */
function portalChart(v){
  const main = h("main", { class:"p-main chart-mode" });
  main.append(h("div", { class:"p-nav" },
    h("div", { class:"seg" }, [["month","monthly"],["week","weekly"]].map(([k, lab]) => h("button", { "aria-pressed": String(S.view === k), onclick: () => { S.view = k; ls.set("kt-view", k); S.jump = "today"; render(); }, text: t(lab) }))),
    h("div", { class:"nav" },
      h("button", { class:"icon-btn", "aria-label": t("prev"), onclick: () => shiftPeriod(-1) }, icon("left")),
      h("button", { class:"btn sm", onclick: () => shiftPeriod(0), text: S.view === "week" ? t("thisWeek") : t("thisMonth") }),
      h("button", { class:"icon-btn", "aria-label": t("next"), onclick: () => shiftPeriod(1) }, icon("right"))),
    h("div", { class:"period" }, h("span", { text: periodLabel() }))));
  const host = h("div", { class:"chart-host" });
  main.append(host, h("p", { class:"muted small p-hint", text: t("pChartHint") }));
  requestAnimationFrame(() => { if (host.isConnected) renderChart(host, { vendor: v.id }); });
  return main;
}

/* ---------- QR (preview only) ---------- */
async function openQR(vid){
  let posterBtn;
  const box = h("div", { class:"qr-box" }, h("div", { class:"spinner" }));
  const vs = vendorsSorted();
  let cur = vid || "";
  const urlOf = id => location.origin + location.pathname + (id ? "#/vendor/" + encodeURIComponent(id) : "#/vendor");
  const draw = () => {
    box.innerHTML = "";
    const u = urlOf(cur), v = cur ? S.D.vendors.get(cur) : null;
    let svg = "";
    try { const q = qrcode(0, "M"); q.addData(u); q.make(); svg = q.createSvgTag({ cellSize: 6, margin: 2, scalable: true }); } catch (e){ console.error(e); }
    const pic = h("div", { class:"qr-pic" }); pic.innerHTML = svg;
    pic.addEventListener("contextmenu", e => e.preventDefault());
    box.append(
      h("div", { class:"qr-card", style: v ? `--c:${scrC(v.color || NEUTRAL)}` : "" },
        h("div", { class:"qr-top" }, coLogo(), h("div", {}, h("b", { text: S.D.project?.name || t("appName") }), h("small", { text: v ? v.name : t("allVendors") }))),
        pic,
        h("p", { class:"qr-cap", text: v ? t("qrCapOne", { name: v.name }) : t("qrCapAll") })),
      h("p", { class:"muted small qr-note" }, icon("info", "sm"), t("qrPreviewOnly")));
  };
  const close = modal({ title: t("vendorQR"), icon:"qr", cls:"qr-modal", body: h("div", { class:"form" },
    field(t("qrTarget"), sel(cur, [{ value:"", label: t("allVendorsPick") }, ...vs.map(v => ({ value:v.id, label:v.name }))], e => { cur = e.target.value; draw(); })),
    box),
    foot: [h("button", { class:"btn ghost", onclick: () => window.open(urlOf(cur), "_blank", "noopener") }, icon("eye"), t("openPortal")), h("div", { class:"tb-space" }),
      posterBtn = h("button", { class:"btn primary", onclick: async () => { posterBtn.disabled = true; posterBtn.classList.add("busy");
        try { await exportQrPoster(cur, urlOf(cur)); } catch (e){ console.error(e); toast(t("exportErr"), true); } finally { posterBtn.disabled = false; posterBtn.classList.remove("busy"); } } }, icon("pdf"), t("posterBtn"))] });
  try { if (!window.qrcode) await loadLib(["lib/qrcode.js", "https://cdn.jsdelivr.net/npm/qrcode-generator@1.4.4/qrcode.js"]); draw(); }
  catch { box.innerHTML = ""; box.append(h("p", { class:"err-t", text: t("qrLoadErr") })); }
}

/* ---------- A3 poster (portrait) for the site notice board ---------- */
function pWrap(c, text, x, y, maxW, size, lh, opt = {}){
  c.font = `${opt.bold ? "700" : "400"} ${size}px ${PFONT}`;
  const lines = []; let cur = "";
  for (const ch of String(text)){
    if (ch === "\n"){ lines.push(cur); cur = ""; continue; }
    if (c.measureText(cur + ch).width > maxW && cur){ lines.push(cur); cur = ch.trim() ? ch : ""; } else cur += ch;
  }
  if (cur) lines.push(cur);
  lines.forEach((l, i) => pText(c, l, x, y + i * lh, size, opt));
  return lines.length * lh;
}
function rrect(c, x, y, w, hh, r, fill, stroke, lw){
  c.beginPath(); c.moveTo(x + r, y); c.arcTo(x + w, y, x + w, y + hh, r); c.arcTo(x + w, y + hh, x, y + hh, r); c.arcTo(x, y + hh, x, y, r); c.arcTo(x, y, x + w, y, r); c.closePath();
  if (fill){ c.fillStyle = fill; c.fill(); } if (stroke){ c.strokeStyle = stroke; c.lineWidth = lw || .4; c.stroke(); }
}
async function exportQrPoster(vid, url){
  if (!window.jspdf) await loadLib(LIB.pdf);
  if (!window.qrcode) await loadLib(["lib/qrcode.js"]);
  await document.fonts?.ready;
  const logo = await getLogo();
  const paper = { w:297, h:420, k:8 };
  const { cv, c } = mkCanvas(paper);
  const v = vid ? S.D.vendors.get(vid) : null, pr = S.D.project || {};
  const ACC = v?.color || "#00a3ad", INK = "#17202b", MUTED = "#5b6675", W = paper.w, M = 18;

  /* header: logo + project */
  pRect(c, 0, 0, W, 6, ACC);
  let lx = M;
  if (logo){ const lh = 30, lw = lh * logo.width / logo.height; c.drawImage(logo, M, 16, lw, lh); lx = M + lw + 8; }
  pLine(c, lx, 18, lx, 44, .4, "#c8ced6"); lx += 8;
  pText(c, pr.company || "", lx, 25, 7, { color: MUTED, bold:true });
  pWrap(c, pr.name || t("appName"), lx, 35, W - lx - M, 9, 10.5, { bold:true, color: INK });

  /* headline */
  let y = 64;
  pText(c, t("posterTo"), W / 2, y, 8, { align:"center", color: MUTED, bold:true }); y += 15;
  pText(c, t("posterTitle"), W / 2, y, 13.5, { align:"center", bold:true, color: INK, max: W - M * 2 }); y += 10;
  pText(c, t("posterLead"), W / 2, y, 6.2, { align:"center", color: MUTED }); y += 6;

  /* QR card */
  const q = qrcode(0, "M"); q.addData(url); q.make();
  const n = q.getModuleCount(), qs = 108, cell = qs / n, cardW = qs + 40, cardX = (W - cardW) / 2, cardY = y + 4, cardH = qs + 50;
  rrect(c, cardX + 1.2, cardY + 1.8, cardW, cardH, 8, "rgba(16,24,40,.10)");
  rrect(c, cardX, cardY, cardW, cardH, 8, "#fff", ACC, 2.2);
  rrect(c, cardX, cardY, cardW, 16, 8, ACC); pRect(c, cardX, cardY + 8, cardW, 8, ACC);
  pText(c, v ? v.name : t("allVendors"), W / 2, cardY + 11, 7.5, { align:"center", bold:true, color: contrastText(ACC), max: cardW - 10 });
  const qx = (W - qs) / 2, qy = cardY + 24;
  c.fillStyle = "#000";
  for (let r = 0; r < n; r++) for (let k = 0; k < n; k++) if (q.isDark(r, k)) c.fillRect(qx + k * cell, qy + r * cell, cell + .05, cell + .05);
  pText(c, v ? t("qrCapOne", { name: v.name }) : t("qrCapAll"), W / 2, qy + qs + 11, 7, { align:"center", bold:true, color: INK, max: cardW - 8 });
  pText(c, t("posterScan"), W / 2, qy + qs + 18.5, 4.6, { align:"center", color: MUTED });
  y = cardY + cardH + 12;

  /* 3 steps */
  const steps = [[t("step1T"), t("step1D")], [t("step2T"), v ? t("step2Done", { name: v.name }) : t("step2D")], [t("step3T"), t("step3D")]];
  const gap = 8, sw = (W - M * 2 - gap * 2) / 3, sh = 44;
  steps.forEach(([tt, dd], i) => {
    const sx = M + i * (sw + gap);
    rrect(c, sx, y, sw, sh, 5, "#f4f6f8");
    c.beginPath(); c.arc(sx + 13, y + 13, 7.5, 0, Math.PI * 2); c.fillStyle = ACC; c.fill();
    pText(c, String(i + 1), sx + 13, y + 16.2, 9, { align:"center", bold:true, color: contrastText(ACC) });
    pText(c, tt, sx + 25, y + 15.5, 5.6, { bold:true, color: INK, max: sw - 28 });
    pWrap(c, dd, sx + 7, y + 29, sw - 14, 4.3, 6, { color: MUTED });
    if (i < 2){ const ax = sx + sw + gap / 2; c.beginPath(); c.moveTo(ax - 1.8, y + sh / 2 - 3.5); c.lineTo(ax + 2, y + sh / 2); c.lineTo(ax - 1.8, y + sh / 2 + 3.5); c.strokeStyle = "#aab2bd"; c.lineWidth = .9; c.stroke(); }
  });
  y += sh + 10;

  /* what you can see */
  pText(c, t("posterFeatT"), M, y, 7, { bold:true, color: INK }); y += 4;
  pLine(c, M, y, W - M, y, .3, "#d5dae1"); y += 8;
  const feats = [t("feat1"), t("feat2"), t("feat3"), t("feat4"), t("feat5"), t("feat6")];
  const fw = (W - M * 2 - 10) / 2;
  let fy0 = y, fyMax = y;
  feats.forEach((f, i) => {
    const col = i % 2, fx = M + col * (fw + 10), fy = fy0 + Math.floor(i / 2) * 11;
    c.beginPath(); c.arc(fx + 2.5, fy - 1.6, 2.5, 0, Math.PI * 2); c.fillStyle = ACC; c.fill();
    c.beginPath(); c.moveTo(fx + 1.3, fy - 1.7); c.lineTo(fx + 2.2, fy - .7); c.lineTo(fx + 3.8, fy - 2.6); c.strokeStyle = "#fff"; c.lineWidth = .55; c.stroke();
    pWrap(c, f, fx + 8, fy, fw - 10, 4.6, 5.6, { color: INK });
    fyMax = Math.max(fyMax, fy + 6);
  });
  y = fyMax + 6;

  /* notes */
  rrect(c, M, y, W - M * 2, 21, 4, "#fff8e1", "#f0c040", .4);
  pText(c, "!", M + 7, y + 13, 9, { bold:true, align:"center", color:"#b7791f" });
  pWrap(c, t("posterNote"), M + 14, y + 8.5, W - M * 2 - 20, 4.4, 6, { color:"#5a4a1a" });

  if (y + 21 > paper.h - 18) console.warn("poster overflow", y);
  /* footer */
  const fy = paper.h - 9;
  pLine(c, M, fy - 7, W - M, fy - 7, .3, "#d5dae1");
  pText(c, `${t("appName")} · ${t("portalRO")}`, M, fy, 4.2, { color: MUTED });
  pText(c, url, W / 2, fy, 3.6, { align:"center", color:"#8a94a3", max: 150 });
  pText(c, `${t("printedAt")} ${fmtYMD(today())}`, W - M, fy, 4.2, { align:"right", color: MUTED });

  const { jsPDF } = window.jspdf;
  const doc = new jsPDF({ orientation:"portrait", unit:"mm", format:"a3", compress:true });
  doc.addImage(cv.toDataURL("image/png"), "PNG", 0, 0, paper.w, paper.h, undefined, "FAST");
  const name = `${t("posterFile")}_${v ? v.name : t("allVendorsShort")}.pdf`.replace(/[\\/:*?"<>|]/g, "_");
  doc.setProperties({ title: name, creator: "現場工程表" });
  download(doc.output("blob"), name);
  toast(t("exported"));
}

/* start after every file is defined (avoids TDZ on top-level consts) */
boot();

})();
