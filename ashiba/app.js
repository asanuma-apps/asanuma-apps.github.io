(() => {
"use strict";
/* ---------- small helpers ---------- */
const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const esc = v => String(v ?? "").replace(/[&<>"']/g, c => ({ "&":"&amp;", "<":"&lt;", ">":"&gt;", '"':"&quot;", "'":"&#39;" }[c]));
const nl = v => esc(v).replace(/\n/g, "<br>");
const pad = n => String(n).padStart(2, "0");
const ymd = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const today = () => ymd(new Date());
const addDays = (s, n) => { const d = new Date(s + "T00:00:00"); d.setDate(d.getDate() + n); return ymd(d); };
const WD = "日月火水木金土";
const jpDate = s => { const d = new Date(s + "T00:00:00"); return `${d.getMonth() + 1}月${d.getDate()}日（${WD[d.getDay()]}）`; };
const hm = iso => { const d = new Date(iso); return `${pad(d.getHours())}:${pad(d.getMinutes())}`; };
const rid = n => [...crypto.getRandomValues(new Uint8Array(n))].map(b => "abcdefghijkmnpqrstuvwxyz23456789"[b % 31]).join("");
const lsGet = k => { try { return localStorage.getItem(k); } catch { return null; } };
const lsSet = (k, v) => { try { localStorage.setItem(k, v); } catch {} };

let toastTimer;
function toast(msg, bad){
  const t = $("#toast");
  t.textContent = msg; t.className = "show" + (bad ? " bad" : "");
  clearTimeout(toastTimer); toastTimer = setTimeout(() => t.className = "", bad ? 5000 : 2600);
}
function modal(html, onMount){
  const root = $("#modal-root");
  root.innerHTML = `<div class="shade"><div class="dialog" role="dialog" aria-modal="true">${html}</div></div>`;
  const shade = $(".shade", root);
  shade.addEventListener("mousedown", e => { if (e.target === shade) closeModal(); });
  $$("[data-close]", root).forEach(b => b.onclick = closeModal);
  onMount?.($(".dialog", root));
}
const closeModal = () => { $("#modal-root").innerHTML = ""; };
const modalOpen = () => !!$("#modal-root").firstChild;
function confirmBox(title, text, okLabel, danger){
  return new Promise(res => {
    modal(`<h3>${esc(title)}</h3><p>${nl(text)}</p><div class="actions"><button class="btn" id="c-no">キャンセル</button><button class="btn ${danger ? "danger" : "primary"}" id="c-ok">${esc(okLabel)}</button></div>`, d => {
      $("#c-no", d).onclick = () => { closeModal(); res(false); };
      $("#c-ok", d).onclick = () => { closeModal(); res(true); };
    });
  });
}
function download(name, blob){
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob); a.download = name; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 4000);
}
const loaded = {};
function loadScript(src){
  return loaded[src] ||= new Promise((res, rej) => {
    const s = document.createElement("script");
    s.src = src; s.onload = res; s.onerror = () => { delete loaded[src]; rej(new Error("load " + src)); };
    document.head.appendChild(s);
  });
}

/* ---------- data: the page talks straight to Azure Table Storage with a SAS token (no server) ----------
   One row per document: PartitionKey = kind ("site" | "rec" | "tpl" | "cfg" | "photo"), RowKey = id,
   d0..dN = JSON text in 30000-char chunks. Deleting writes a "deleted" row (the SAS cannot delete).
   Inspection ids start with <siteId>_<yyyymmdd>, so one site's date range is a single RowKey range. */
/* The web page is public (GitHub Pages), so it holds no key. The key travels in the link:
   QR codes are #/s/<siteId>?k=<key>, a new admin device opens #/setup/<key>. It is then kept on the device.
   key = base64url("<storage account>?<SAS>") */
const CONN = (() => {
  const endpoint = (window.AT_CONFIG || {}).endpoint || "https://{account}.table.core.windows.net";
  function parse(key){
    try {
      const m = /^([a-z0-9]{3,24})\?(.*\bsig=.+)$/.exec(atob(String(key).replace(/-/g, "+").replace(/_/g, "/")));
      return m ? { key, url: endpoint.replace("{account}", m[1]), sas: m[2] } : null;
    } catch { return null; }
  }
  /* accepts the whole link or just the key */
  const fromText = t => { const m = /(?:#\/setup\/|[?&]k=)?([A-Za-z0-9_-]{40,})\s*$/.exec(String(t).trim()); return m ? parse(m[1]) : null; };
  let cur = parse(lsGet("at-conn"));
  return {
    get: () => cur,
    parse, fromText,
    use(c, remember){ cur = c; if (remember) lsSet("at-conn", c.key); },
    saved: () => parse(lsGet("at-conn")),
  };
})();
const DB = (() => {
  const name = "atdocs";
  const CHUNK = 30000, MAXCH = 30;
  const H = { Accept: "application/json;odata=nometadata", "x-ms-version": "2019-02-02", DataServiceVersion: "3.0;NetFx", MaxDataServiceVersion: "3.0;NetFx" };
  async function call(method, path, query, body){
    const c = CONN.get();
    const url = `${c.url}/${path}?${query ? query + "&" : ""}${c.sas}`;
    const r = await fetch(url, { method, cache: "no-store", headers: { ...H, ...(body ? { "Content-Type": "application/json" } : {}) }, body: body ? JSON.stringify(body) : undefined });
    if (!r.ok) throw new Error("HTTP " + r.status);
    return r;
  }
  async function query(filter){
    const out = []; let np = "", nr = "";
    do {
      let q = "$filter=" + encodeURIComponent(filter);
      if (np) q += "&NextPartitionKey=" + encodeURIComponent(np) + "&NextRowKey=" + encodeURIComponent(nr);
      const r = await call("GET", `${name}()`, q);
      for (const e of (await r.json()).value || []){
        if (e.deleted) continue;
        let s = ""; for (let n = 0; e["d" + n] != null; n++) s += e["d" + n];
        try { out.push({ ...JSON.parse(s), id: e.RowKey }); } catch {}
      }
      np = r.headers.get("x-ms-continuation-NextPartitionKey") || ""; nr = r.headers.get("x-ms-continuation-NextRowKey") || "";
    } while (np);
    return out;
  }
  async function write(kind, id, data){
    const row = { PartitionKey: kind, RowKey: id, deleted: data === null };
    if (data !== null){
      const { id: _drop, ...rest } = data;
      const s = JSON.stringify(rest);
      if (s.length > CHUNK * MAXCH) throw new Error("data too large");
      for (let i = 0, n = 0; i < s.length; i += CHUNK, n++) row["d" + n] = s.slice(i, i + CHUNK);
    }
    await call("PUT", `${name}(PartitionKey='${kind}',RowKey='${encodeURIComponent(id)}')`, "", row);
  }
  const q = s => String(s).replace(/'/g, "''");
  return {
    list: kind => query(`PartitionKey eq '${q(kind)}'`),
    get: async (kind, id) => (await query(`PartitionKey eq '${q(kind)}' and RowKey eq '${q(id)}'`))[0] || null,
    range: (kind, from, to) => query(`PartitionKey eq '${q(kind)}' and RowKey ge '${q(from)}' and RowKey lt '${q(to)}'`),
    put: (kind, id, data) => write(kind, id, data),
    del: (kind, id) => write(kind, id, null),
  };
})();

/* ---------- checklists (from 足場.xlsx) ---------- */
const BASE6 = ["作業床に障害物や開口部はないか", "手すり、中桟等の部材の欠落箇所はないか", "手すり、中桟等は確実に固定されているか", "メッシュシート、幅木等の欠落箇所はないか", "躯体側の防網（水平ネット）は緊結されているか", "積載荷重表示はあるか"];
const DEFAULT_TPLS = [
  { id: "kusabi", name: "くさび緊結式足場", order: 1, items: BASE6 },
  { id: "iq", name: "IQ型足場", order: 2, items: BASE6 },
  { id: "tankan", name: "単管・ピケ足場", order: 3, items: BASE6 },
  { id: "waku", name: "枠組足場", order: 4, items: ["作業床に障害物や開口部はないか", "筋かい、下桟等の部材の欠落箇所はないか", "足場端部の手すり、中桟等の部材の欠落箇所はないか", "メッシュシート、幅木等の欠落箇所はないか", "メッシュシート、幅木等は緊結されているか", "躯体側の防網（水平ネット）は緊結されているか", "積載荷重表示はあるか"] },
];
const MARK = { o: "○", x: "×", n: "－" };
const LOOKBACK = 120;   // days searched for unresolved problems

const S = { cfg: {}, tpls: [], sites: [], recs: new Map() /* siteId -> records */ };

async function loadBase(){
  const [cfg, tpls, sites] = await Promise.all([DB.get("cfg", "main"), DB.list("tpl"), DB.list("site")]);
  S.cfg = cfg || {};
  const map = new Map(DEFAULT_TPLS.map(t => [t.id, t]));
  tpls.forEach(t => t.hidden ? map.delete(t.id) : map.set(t.id, t));
  S.tpls = [...map.values()].sort((a, b) => (a.order || 99) - (b.order || 99));
  S.sites = sites.sort((a, b) => (a.createdAt || "").localeCompare(b.createdAt || ""));
}
const tplOf = site => S.tpls.find(t => t.id === site.tplId) || { id: site.tplId, name: "（削除された点検表）", items: [] };
const dayKey = s => s.replace(/-/g, "");
const recsBetween = (siteId, from, to) => DB.range("rec", `${siteId}_${dayKey(from)}`, `${siteId}_${dayKey(to)}~`);
const sortRecs = list => list.sort((a, b) => (b.date + b.at).localeCompare(a.date + a.at));
async function loadRecent(siteId){
  const list = sortRecs(await recsBetween(siteId, addDays(today(), -LOOKBACK), addDays(today(), 1)));
  S.recs.set(siteId, list);
  return list;
}
const hasNg = r => r.results.includes("x");
const isOpen = r => hasNg(r) && !r.fixed;
/* ban = a × is waiting for its 措置; ok = inspected today; none = not yet today */
function siteState(recs){
  const open = recs.filter(isOpen);
  const todays = recs.filter(r => r.date === today());
  const kind = open.length ? "ban" : todays.length ? "ok" : "none";
  return { kind, open, todays, last: recs[0] || null };
}
const STATE = {
  ok:   { label: "本日点検済", long: "本日の点検は完了しています", sub: "足場は使用できます" },
  none: { label: "本日未点検", long: "本日はまだ点検されていません", sub: "使用する前に点検してください" },
  ban:  { label: "使用禁止", long: "使用禁止", sub: "措置が終わるまで足場を使用しないでください" },
};
const ngList = r => r.results.map((v, i) => v === "x" ? `${i + 1}. ${r.items[i]}` : null).filter(Boolean);

/* one record as a card (used by both the QR page and the admin) */
function recDetail(r){
  return `<ol class="checks">${r.items.map((t, i) => `<li class="${r.results[i]}"><span>${esc(t)}</span><b>${MARK[r.results[i]] || ""}</b></li>`).join("")}</ol>
    ${r.action ? `<p class="memo"><em>措置</em>${nl(r.action)}</p>` : ""}
    ${r.note ? `<p class="memo"><em>備考</em>${nl(r.note)}</p>` : ""}
    ${r.fixed ? `<p class="memo fixed"><em>措置完了</em>${esc(jpDate(ymd(new Date(r.fixed.at))))} ${esc(r.fixed.by)}${r.fixed.text ? "<br>" + nl(r.fixed.text) : ""}</p>` : ""}
    ${r.hasPhoto ? `<button class="btn small" data-photo="${esc(r.id)}">写真を表示</button>` : ""}`;
}
const recBadge = r => !hasNg(r) ? `<span class="badge ok">異常なし</span>` : r.fixed ? `<span class="badge fix">措置完了</span>` : `<span class="badge ban">異常あり</span>`;
function bindPhotos(el){
  $$("[data-photo]", el).forEach(b => b.onclick = async () => {
    b.disabled = true;
    try {
      const p = await DB.get("photo", b.dataset.photo);
      if (!p || !/^data:image\//.test(p.img)) throw new Error("no photo");
      const img = new Image(); img.src = p.img; img.className = "photo"; img.alt = "異常箇所の写真";
      b.replaceWith(img);
    } catch { b.disabled = false; toast("写真を読み込めませんでした", true); }
  });
}
/* shrink a camera photo so it fits in the table */
async function shrinkPhoto(file){
  const url = URL.createObjectURL(file);
  try {
    const img = new Image(); img.src = url; await img.decode();
    let size = 1280, q = .72, out;
    do {
      const k = Math.min(1, size / Math.max(img.width, img.height));
      const c = document.createElement("canvas"); c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
      c.getContext("2d").drawImage(img, 0, 0, c.width, c.height);
      out = c.toDataURL("image/jpeg", q);
      size *= .8; q -= .05;
    } while (out.length > 250000 && size > 300);
    return out;
  } finally { URL.revokeObjectURL(url); }
}

/* ---------- the page a QR code opens: inspect, or read recent inspections. Nothing else. ---------- */
const P = { siteId: "", tab: "check", answers: [], photo: "", sending: false, done: null };

async function openPublic(siteId){
  if (P.siteId !== siteId) Object.assign(P, { siteId, tab: "check", answers: [], photo: "", done: null });
  await loadBase();
  const site = S.sites.find(s => s.id === siteId);
  if (!site || site.archived){
    $("#app").innerHTML = `<div class="center-card"><h2>この現場は利用できません</h2><p>QRコードが古いか、点検が終了した現場です。担当者に確認してください。</p></div>`;
    return;
  }
  await loadRecent(siteId);
  document.title = `${site.name}｜足場 始業前点検`;
  renderPublic(site);
}

function bannerHtml(st){
  const t = STATE[st.kind];
  const who = st.kind === "ok" ? `${st.todays.map(r => `${esc(r.inspector)}（${hm(r.at)}）`).slice(0, 3).join("、")}` : "";
  return `<div class="banner ${st.kind}"><i></i><div><b>${t.long}</b><span>${t.sub}</span>${who ? `<small>点検者：${who}</small>` : ""}</div></div>
    ${st.open.map(r => `<div class="issue"><b>${esc(jpDate(r.date))} の異常（${esc(r.inspector)}）</b>${ngList(r).map(x => `<div>× ${esc(x)}</div>`).join("")}${r.action ? `<div class="act">措置：${nl(r.action)}</div>` : ""}</div>`).join("")}`;
}

function renderPublic(site){
  const tpl = tplOf(site), st = siteState(S.recs.get(site.id) || []);
  $("#app").innerHTML = `
  <div class="pub">
    <header class="pub-head">
      <img src="logo-square.png" alt="">
      <div><small>${esc(tpl.name)} 始業前点検</small><h1>${esc(site.name)}</h1>${site.project ? `<p>${esc(site.project)}</p>` : ""}</div>
    </header>
    <div id="pub-status">${bannerHtml(st)}</div>
    <nav class="tabs">
      <button data-tab="check" class="${P.tab === "check" ? "on" : ""}">点検する</button>
      <button data-tab="log" class="${P.tab === "log" ? "on" : ""}">点検の記録を見る</button>
    </nav>
    <main id="pub-body"></main>
  </div>`;
  $$("[data-tab]").forEach(b => b.onclick = () => { P.tab = b.dataset.tab; P.done = null; renderPublic(site); });
  P.tab === "check" ? renderForm(site, tpl) : renderLog(site);
}

function renderForm(site, tpl){
  const box = $("#pub-body");
  if (P.done){
    const ng = hasNg(P.done);
    box.innerHTML = `<div class="done ${ng ? "ng" : ""}"><div class="mark">${ng ? "！" : "✓"}</div>
      <h2>${ng ? "異常を登録しました" : "点検を登録しました"}</h2>
      <p>${esc(jpDate(P.done.date))} ${hm(P.done.at)}　${esc(P.done.inspector)}</p>
      ${ng ? `<p class="warn">措置が終わるまで足場は使用禁止です。<br>すぐに職長・担当者へ連絡してください。</p>` : `<p>今日も安全作業でお願いします。</p>`}
      <button class="btn" id="to-log">点検の記録を見る</button></div>`;
    $("#to-log").onclick = () => { P.tab = "log"; P.done = null; renderPublic(site); };
    return;
  }
  if (P.answers.length !== tpl.items.length) P.answers = tpl.items.map(() => "");
  box.innerHTML = `
  <form id="f" autocomplete="off">
    <label class="field"><span>点検者の名前 <em>必須</em></span><input id="f-name" maxlength="30" placeholder="例：山田 太郎" value="${esc(lsGet("at-name") || "")}"></label>
    <p class="date-line">点検日：<b>${jpDate(today())}</b></p>
    <p class="hint">○：異常なし　×：異常あり　－：該当なし</p>
    <ol class="qlist">${tpl.items.map((t, i) => `
      <li data-q="${i}"><p><span>${i + 1}</span>${esc(t)}</p>
        <div class="choices">${["o", "x", "n"].map(v => `<button type="button" class="c-${v} ${P.answers[i] === v ? "on" : ""}" data-v="${v}" aria-pressed="${P.answers[i] === v}">${MARK[v]}</button>`).join("")}</div>
      </li>`).join("")}
    </ol>
    <div id="ng-box" hidden>
      <p class="warn">×：異常があった場合は措置が終わるまで使用禁止</p>
      <label class="field"><span>異常の内容と措置 <em>必須</em></span><textarea id="f-action" rows="3" maxlength="500" placeholder="例：2段目の中桟が外れていたため立入禁止にした。職長に連絡済み。"></textarea></label>
      <label class="field"><span>写真（任意）</span><input id="f-photo" type="file" accept="image/*"></label>
      <img id="f-preview" class="photo" alt="添付する写真" hidden>
    </div>
    <label class="field"><span>備考（任意）</span><textarea id="f-note" rows="2" maxlength="500"></textarea></label>
    <p class="progress" id="f-progress"></p>
    <button class="btn primary big" id="f-send" type="submit">点検結果を送信</button>
  </form>`;
  const update = () => {
    $("#ng-box").hidden = !P.answers.includes("x");
    const n = P.answers.filter(Boolean).length;
    $("#f-progress").textContent = n < tpl.items.length ? `あと ${tpl.items.length - n} 項目` : "すべて入力しました";
  };
  $$("[data-q]", box).forEach(li => $$("[data-v]", li).forEach(b => b.onclick = () => {
    P.answers[+li.dataset.q] = b.dataset.v;
    $$("[data-v]", li).forEach(x => { x.classList.toggle("on", x === b); x.setAttribute("aria-pressed", x === b); });
    li.classList.remove("missing");
    update();
  }));
  if (P.photo){ $("#f-preview").src = P.photo; $("#f-preview").hidden = false; }
  $("#f-photo").onchange = async e => {
    const file = e.target.files[0];
    try { P.photo = file ? await shrinkPhoto(file) : ""; }
    catch { P.photo = ""; toast("この写真は読み込めませんでした", true); }
    $("#f-preview").hidden = !P.photo; if (P.photo) $("#f-preview").src = P.photo;
  };
  update();
  $("#f").onsubmit = async e => {
    e.preventDefault();
    if (P.sending) return;
    const name = $("#f-name").value.trim();
    if (!name){ $("#f-name").focus(); return toast("名前を入力してください", true); }
    const miss = P.answers.indexOf("");
    if (miss >= 0){
      const li = $(`[data-q="${miss}"]`);
      li.classList.add("missing"); li.scrollIntoView({ behavior: "smooth", block: "center" });
      return toast(`${miss + 1}番の項目が未入力です`, true);
    }
    const ng = P.answers.includes("x"), action = ng ? $("#f-action").value.trim() : "";
    if (ng && !action){ $("#f-action").focus(); return toast("異常の内容と措置を入力してください", true); }
    const now = new Date(), date = ymd(now);
    const rec = { id: `${site.id}_${dayKey(date)}_${now.getTime().toString(36)}${rid(3)}`, siteId: site.id, date, at: now.toISOString(), inspector: name,
      tplName: tpl.name, items: [...tpl.items], results: [...P.answers], action, note: $("#f-note").value.trim(), hasPhoto: ng && !!P.photo, fixed: null };
    P.sending = true; $("#f-send").disabled = true; $("#f-send").textContent = "送信中…";
    try {
      if (rec.hasPhoto) await DB.put("photo", rec.id, { img: P.photo });
      await DB.put("rec", rec.id, rec);
      lsSet("at-name", name);
      Object.assign(P, { answers: [], photo: "", done: rec });
      S.recs.set(site.id, sortRecs([rec, ...(S.recs.get(site.id) || [])]));
      renderPublic(site);
      scrollTo({ top: 0 });
    } catch (err){
      console.error(err);
      toast("送信できませんでした。通信を確認してもう一度押してください", true);
      $("#f-send").disabled = false; $("#f-send").textContent = "点検結果を送信";
    } finally { P.sending = false; }
  };
}

function renderLog(site){
  const recs = S.recs.get(site.id) || [];
  const days = Array.from({ length: 14 }, (_, i) => addDays(today(), i - 13));
  const dayState = d => { const l = recs.filter(r => r.date === d); return !l.length ? "" : l.some(isOpen) ? "ban" : l.some(hasNg) ? "fix" : "ok"; };
  const box = $("#pub-body");
  box.innerHTML = `
    <h3 class="sec">直近2週間</h3>
    <div class="strip">${days.map(d => { const s = dayState(d), dt = new Date(d + "T00:00:00"); return `<div class="${s} w${dt.getDay()}"><small>${WD[dt.getDay()]}</small><b>${dt.getDate()}</b><i>${s === "ok" ? "○" : s === "ban" ? "×" : s === "fix" ? "済" : "−"}</i></div>`; }).join("")}</div>
    <h3 class="sec">点検の記録</h3>
    ${recs.length ? recs.slice(0, 30).map(r => `<details class="rec"><summary><div><b>${jpDate(r.date)} ${hm(r.at)}</b><span>${esc(r.inspector)}</span></div>${recBadge(r)}</summary>${recDetail(r)}</details>`).join("") : `<p class="empty">まだ点検の記録がありません。</p>`}`;
  bindPhotos(box);
}

/* keep the status fresh without disturbing a half-filled form */
async function refreshPublic(){
  if (!P.siteId || P.sending) return;
  const site = S.sites.find(s => s.id === P.siteId); if (!site || !$("#pub-status")) return;
  await loadRecent(site.id);
  $("#pub-status").innerHTML = bannerHtml(siteState(S.recs.get(site.id)));
  if (P.tab === "log" && !$("#pub-body details[open]")) renderLog(site);
}

/* ---------- admin: gate, layout, dashboard, sites, records ---------- */
const A = { page: "home", month: today().slice(0, 7), siteFilter: "", reportSite: "" };
const NAV = [["home", "ダッシュボード", "M3 11l9-8 9 8M5 10v10h5v-6h4v6h5V10"], ["sites", "現場・QR", "M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h3v3h-3zM20 14v6h-3"], ["records", "点検記録", "M9 6h11M9 12h11M9 18h11M4 6l1 1 2-2M4 12l1 1 2-2M4 18l1 1 2-2"], ["report", "月次点検表", "M6 3h9l4 4v14H6zM14 3v5h5M9 13h7M9 17h7"], ["settings", "設定", "M12 9a3 3 0 100 6 3 3 0 000-6zM12 2v3M12 19v3M2 12h3M19 12h3M5 5l2 2M17 17l2 2M19 5l-2 2M7 17l-2 2"]];
const icon = d => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${d}"/></svg>`;
const activeSites = () => S.sites.filter(s => !s.archived);

async function hashKey(key, salt){
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(salt + "|" + key));
  return [...new Uint8Array(buf)].map(b => b.toString(16).padStart(2, "0")).join("");
}
const unlocked = () => !!S.cfg.keyHash && lsGet("at-unlock") === S.cfg.keyHash;
async function saveKey(key){
  const keySalt = rid(12), keyHash = await hashKey(key, keySalt);
  const cfg = { ...S.cfg, keySalt, keyHash };
  await DB.put("cfg", "main", cfg); S.cfg = cfg; lsSet("at-unlock", keyHash);
}

function renderGate(){
  const first = !S.cfg.keyHash;
  $("#app").innerHTML = `<div class="gate"><form class="center-card" id="g">
    <img src="logo-square.png" alt="Asanuma">
    <h2>足場点検 管理画面</h2>
    <p>${first ? "最初に、管理画面に入るための安全キーを決めてください。" : "安全キーを入力してください。"}</p>
    <input type="password" id="g-key" placeholder="安全キー" autocomplete="${first ? "new-password" : "current-password"}">
    ${first ? `<input type="password" id="g-key2" placeholder="もう一度入力" autocomplete="new-password">` : ""}
    <button class="btn primary big">${first ? "設定して始める" : "入る"}</button>
    <p class="note">点検する方は、現場に掲示されたQRコードを読み取ってください。</p>
  </form></div>`;
  $("#g").onsubmit = async e => {
    e.preventDefault();
    const k = $("#g-key").value;
    try {
      if (first){
        if (k.length < 4) return toast("4文字以上にしてください", true);
        if (k !== $("#g-key2").value) return toast("2回の入力が一致しません", true);
        S.cfg = await DB.get("cfg", "main") || {};
        if (S.cfg.keyHash) return renderGate();
        await saveKey(k);
      } else {
        const h = await hashKey(k, S.cfg.keySalt);
        if (h !== S.cfg.keyHash) return toast("安全キーが違います", true);
        lsSet("at-unlock", h);
      }
      openAdmin(A.page);
    } catch (err){ console.error(err); toast("保存できませんでした。通信を確認してください", true); }
  };
}

async function openAdmin(page){
  A.page = NAV.some(n => n[0] === page) ? page : "home";
  P.siteId = "";
  await loadBase();
  if (!unlocked()) return renderGate();
  document.title = "足場点検 管理";
  if (!$(".admin")) $("#app").innerHTML = `<div class="admin">
    <aside><a class="brand" href="#/"><img src="logo-square.png" alt=""><div><b>足場点検</b><small>管理画面</small></div></a>
      <nav>${NAV.map(([k, label, d]) => `<a href="#/${k === "home" ? "" : k}" data-nav="${k}">${icon(d)}<span>${label}</span></a>`).join("")}</nav>
    </aside>
    <main id="page"></main>
  </div>`;
  loadAppNav();
  $$("[data-nav]").forEach(a => a.classList.toggle("on", a.dataset.nav === A.page));
  await renderPage();
}
function loadAppNav(){
  const url = (window.AT_CONFIG || {}).appnav;
  if (url) loadScript(url).catch(() => {});
}
async function renderPage(){
  const page = A.page, el = $("#page");
  if (!el) return;
  if (page === "home") await pageHome(el);
  else if (page === "sites") pageSites(el);
  else if (page === "records") await pageRecords(el);
  else if (page === "report") await pageReport(el);
  else pageSettings(el);
}

/* ----- dashboard ----- */
async function pageHome(el){
  const sites = activeSites();
  await Promise.all(sites.map(s => loadRecent(s.id)));
  if (A.page !== "home") return;
  const rows = sites.map(s => ({ s, st: siteState(S.recs.get(s.id)) }));
  const count = k => rows.filter(r => r.st.kind === k).length;
  const order = { ban: 0, none: 1, ok: 2 };
  rows.sort((a, b) => order[a.st.kind] - order[b.st.kind]);
  const open = rows.flatMap(({ s, st }) => st.open.map(r => ({ s, r })));
  const week = Array.from({ length: 7 }, (_, i) => addDays(today(), i - 6));
  el.innerHTML = `
    <div class="page-head"><h2>ダッシュボード</h2><span>${jpDate(today())}</span></div>
    ${!sites.length ? `<div class="card empty"><p>まだ現場がありません。最初の現場を登録すると、掲示用のQRコードが作れます。</p><button class="btn primary" id="first-site">＋ 現場を登録</button></div>` : `
    <div class="stats">
      <div class="stat ok"><b>${count("ok")}</b><span>本日点検済</span></div>
      <div class="stat none"><b>${count("none")}</b><span>本日未点検</span></div>
      <div class="stat ban"><b>${count("ban")}</b><span>使用禁止</span></div>
    </div>
    ${open.length ? `<h3 class="sec">対応が必要な異常</h3>${open.map(({ s, r }) => `<div class="card alert">
      <div><b>${esc(s.name)}</b><span>${jpDate(r.date)} ${hm(r.at)}　${esc(r.inspector)}</span>${ngList(r).map(x => `<div class="ng">× ${esc(x)}</div>`).join("")}${r.action ? `<div class="act">措置：${nl(r.action)}</div>` : ""}</div>
      <div class="side"><button class="btn small" data-view="${esc(r.id)}" data-site="${esc(s.id)}">詳細</button><button class="btn small primary" data-fix="${esc(r.id)}" data-site="${esc(s.id)}">措置完了にする</button></div></div>`).join("")}` : ""}
    <h3 class="sec">現場の状況</h3>
    <div class="site-grid">${rows.map(({ s, st }) => `<div class="card site ${st.kind}">
      <div class="top"><b>${esc(s.name)}</b><span class="badge ${st.kind}">${STATE[st.kind].label}</span></div>
      <small>${esc(tplOf(s).name)}</small>
      <div class="week">${week.map(d => { const l = S.recs.get(s.id).filter(r => r.date === d); const k = !l.length ? "" : l.some(isOpen) ? "ban" : "ok"; return `<i class="${k}" title="${jpDate(d)}">${new Date(d + "T00:00:00").getDate()}</i>`; }).join("")}</div>
      <p>${st.last ? `最終点検：${jpDate(st.last.date)} ${esc(st.last.inspector)}` : "点検記録なし"}</p>
      <div class="row"><button class="btn small" data-qr="${esc(s.id)}">QRコード</button><a class="btn small" href="#/s/${esc(s.id)}">点検ページ</a><button class="btn small" data-report="${esc(s.id)}">月次表</button></div>
    </div>`).join("")}</div>`}`;
  $("#first-site", el)?.addEventListener("click", () => editSite());
  bindCommon(el);
}
function bindCommon(el){
  $$("[data-qr]", el).forEach(b => b.onclick = () => showQr(S.sites.find(s => s.id === b.dataset.qr)));
  $$("[data-report]", el).forEach(b => b.onclick = () => { A.reportSite = b.dataset.report; location.hash = "#/report"; });
  const find = b => (A.shown || []).concat(S.recs.get(b.dataset.site) || []).find(r => r.id === (b.dataset.fix || b.dataset.view));
  $$("[data-fix]", el).forEach(b => b.onclick = () => fixDialog(find(b)));
  $$("[data-view]", el).forEach(b => b.onclick = () => viewDialog(find(b)));
}

function fixDialog(r){
  if (!r) return;
  modal(`<h3>措置完了にする</h3><p>異常が直っていることを確認してから登録してください。この現場の「使用禁止」が解除されます。</p>
    <label class="field"><span>確認者 <em>必須</em></span><input id="x-by" maxlength="30" value="${esc(lsGet("at-admin-name") || "")}"></label>
    <label class="field"><span>実施した措置</span><textarea id="x-text" rows="3" maxlength="500">${esc(r.action)}</textarea></label>
    <div class="actions"><button class="btn" data-close>キャンセル</button><button class="btn primary" id="x-ok">措置完了を登録</button></div>`, d => {
    $("#x-ok", d).onclick = async () => {
      const by = $("#x-by", d).value.trim();
      if (!by) return toast("確認者を入力してください", true);
      try {
        await DB.put("rec", r.id, { ...r, fixed: { by, at: new Date().toISOString(), text: $("#x-text", d).value.trim() } });
        lsSet("at-admin-name", by); closeModal(); toast("措置完了を登録しました"); renderPage();
      } catch { toast("保存できませんでした", true); }
    };
  });
}
function viewDialog(r){
  if (!r) return;
  const site = S.sites.find(s => s.id === r.siteId);
  modal(`<h3>${esc(site?.name)}</h3><p>${jpDate(r.date)} ${hm(r.at)}　点検者：<b>${esc(r.inspector)}</b>　${recBadge(r)}</p>${recDetail(r)}
    <div class="actions"><button class="btn danger ghost" id="v-del">この記録を削除</button><span class="grow"></span>${isOpen(r) ? `<button class="btn primary" id="v-fix">措置完了にする</button>` : ""}<button class="btn" data-close>閉じる</button></div>`, d => {
    bindPhotos(d);
    $("#v-fix", d)?.addEventListener("click", () => fixDialog(r));
    $("#v-del", d).onclick = async () => {
      if (!await confirmBox("点検記録を削除", `${jpDate(r.date)} ${r.inspector} の記録を削除します。元に戻せません。`, "削除する", true)) return;
      try { await DB.del("rec", r.id); if (r.hasPhoto) await DB.del("photo", r.id); toast("削除しました"); renderPage(); }
      catch { toast("削除できませんでした", true); }
    };
  });
}

/* ----- sites ----- */
function pageSites(el){
  const list = [...activeSites(), ...S.sites.filter(s => s.archived)];
  el.innerHTML = `
    <div class="page-head"><h2>現場・QRコード</h2><div class="row">${activeSites().length > 1 ? `<button class="btn" id="all-qr">全現場の掲示用PDF</button>` : ""}<button class="btn primary" id="add-site">＋ 現場を登録</button></div></div>
    ${list.length ? `<div class="card table-wrap"><table><thead><tr><th>設置場所</th><th>点検表</th><th>工事名</th><th></th></tr></thead><tbody>
      ${list.map(s => `<tr class="${s.archived ? "off" : ""}"><td><b>${esc(s.name)}</b>${s.archived ? ` <span class="badge">終了</span>` : ""}</td><td>${esc(tplOf(s).name)}</td><td class="sub">${esc(s.project)}</td>
      <td class="ops">${s.archived ? "" : `<button class="btn small primary" data-qr="${esc(s.id)}">QRコード</button>`}<button class="btn small" data-edit="${esc(s.id)}">編集</button></td></tr>`).join("")}
    </tbody></table></div>` : `<div class="card empty"><p>「＋ 現場を登録」から、足場を設置している場所を追加してください。何か所でも登録できます。</p></div>`}`;
  $("#add-site", el).onclick = () => editSite();
  $("#all-qr", el)?.addEventListener("click", e => posterPdf(activeSites(), e.target));
  $$("[data-edit]", el).forEach(b => b.onclick = () => editSite(S.sites.find(s => s.id === b.dataset.edit)));
  bindCommon(el);
}
function editSite(site){
  const s = site || { name: "", project: S.cfg.project || S.sites.at(-1)?.project || "", tplId: S.tpls[0]?.id };
  modal(`<h3>${site ? "現場の編集" : "現場を登録"}</h3>
    <label class="field"><span>設置場所 <em>必須</em></span><input id="s-name" maxlength="60" placeholder="例：山田高架橋 P7" value="${esc(s.name)}"></label>
    <label class="field"><span>点検表の種類</span><select id="s-tpl">${S.tpls.map(t => `<option value="${esc(t.id)}" ${t.id === s.tplId ? "selected" : ""}>${esc(t.name)}（${t.items.length}項目）</option>`).join("")}</select></label>
    <label class="field"><span>工事名</span><input id="s-project" maxlength="100" placeholder="例：名神高速道路 蔵人高架橋他７橋耐震補強工事" value="${esc(s.project)}"></label>
    <div class="actions">${site ? `<button class="btn ghost" id="s-arch">${site.archived ? "再開する" : "点検を終了"}</button><button class="btn danger ghost" id="s-del">削除</button>` : ""}<span class="grow"></span><button class="btn" data-close>キャンセル</button><button class="btn primary" id="s-ok">保存</button></div>`, d => {
    const save = async (data, msg) => {
      try { await DB.put("site", data.id, data); await loadBase(); closeModal(); toast(msg); renderPage(); return true; }
      catch { toast("保存できませんでした", true); return false; }
    };
    $("#s-ok", d).onclick = async () => {
      const name = $("#s-name", d).value.trim();
      if (!name) return toast("設置場所を入力してください", true);
      const data = { ...(site || { id: rid(10), createdAt: new Date().toISOString() }), name, tplId: $("#s-tpl", d).value, project: $("#s-project", d).value.trim() };
      if (await save(data, "保存しました") && !site) showQr(data);
    };
    $("#s-arch", d)?.addEventListener("click", () => save({ ...site, archived: !site.archived }, site.archived ? "再開しました" : "点検を終了しました"));
    $("#s-del", d)?.addEventListener("click", async () => {
      if (!await confirmBox("現場を削除", `「${site.name}」を削除します。掲示したQRコードは使えなくなります。\n記録を残したい場合は「点検を終了」を使ってください。`, "削除する", true)) return;
      try { await DB.del("site", site.id); await loadBase(); toast("削除しました"); renderPage(); }
      catch { toast("削除できませんでした", true); }
    });
  });
}

/* ----- records ----- */
const monthRange = m => { const [y, mo] = m.split("-").map(Number); return [`${m}-01`, `${m}-${pad(new Date(y, mo, 0).getDate())}`]; };
async function pageRecords(el){
  el.innerHTML = `
    <div class="page-head"><h2>点検記録</h2><div class="row">
      <input type="month" id="r-month" value="${A.month}">
      <select id="r-site"><option value="">すべての現場</option>${S.sites.map(s => `<option value="${esc(s.id)}" ${s.id === A.siteFilter ? "selected" : ""}>${esc(s.name)}</option>`).join("")}</select>
      <button class="btn" id="r-csv">CSV出力</button></div></div>
    <div id="r-body"><p class="loading">読み込み中…</p></div>`;
  $("#r-month", el).onchange = e => { if (e.target.value){ A.month = e.target.value; pageRecords(el); } };
  $("#r-site", el).onchange = e => { A.siteFilter = e.target.value; pageRecords(el); };
  const key = A.month + "|" + A.siteFilter;
  const [from, to] = monthRange(A.month);
  const sites = S.sites.filter(s => !A.siteFilter || s.id === A.siteFilter);
  const list = sortRecs((await Promise.all(sites.map(s => recsBetween(s.id, from, to)))).flat());
  if (A.page !== "records" || key !== A.month + "|" + A.siteFilter) return;
  A.shown = list;
  const nameOf = id => S.sites.find(s => s.id === id)?.name || "";
  const body = $("#r-body", el);
  body.innerHTML = list.length ? `<div class="card table-wrap"><table><thead><tr><th>点検日時</th><th>現場</th><th>点検者</th><th>結果</th><th></th></tr></thead><tbody>
    ${list.map(r => `<tr><td>${jpDate(r.date)} ${hm(r.at)}</td><td>${esc(nameOf(r.siteId))}</td><td>${esc(r.inspector)}</td><td>${recBadge(r)}</td><td class="ops"><button class="btn small" data-view="${esc(r.id)}">詳細</button></td></tr>`).join("")}
  </tbody></table></div>` : `<div class="card empty"><p>この月の点検記録はありません。</p></div>`;
  bindCommon(body);
  $("#r-csv", el).onclick = () => {
    if (!list.length) return toast("出力する記録がありません", true);
    const cell = v => { let s = String(v ?? ""); if (/^[=+\-@\t\r]/.test(s)) s = "'" + s; return `"${s.replace(/"/g, '""')}"`; };
    const rows = [["点検日", "時刻", "現場", "点検表", "点検者", "結果", "異常項目", "措置", "備考", "措置確認者", "措置完了日"],
      ...[...list].reverse().map(r => [r.date, hm(r.at), nameOf(r.siteId), r.tplName, r.inspector, hasNg(r) ? "異常あり" : "異常なし", ngList(r).join(" / "), r.action, r.note, r.fixed?.by, r.fixed ? ymd(new Date(r.fixed.at)) : ""])];
    download(`足場点検記録_${A.month}.csv`, new Blob(["﻿" + rows.map(r => r.map(cell).join(",")).join("\r\n")], { type: "text/csv" }));
  };
}

/* ---------- QR codes, posters and the monthly sheet (PDF downloads directly, no print dialog) ---------- */
const appUrl = () => `${location.origin}${location.pathname.replace(/index\.html$/, "")}`;
const siteUrl = s => `${appUrl()}#/s/${s.id}?k=${CONN.get().key}`;
async function qrCanvas(text, size){
  await loadScript("lib/qrcode.js");
  const q = qrcode(0, "M"); q.addData(text); q.make();
  const n = q.getModuleCount(), cell = Math.floor(size / (n + 8)), c = document.createElement("canvas");
  c.width = c.height = cell * (n + 8);
  const g = c.getContext("2d");
  g.fillStyle = "#fff"; g.fillRect(0, 0, c.width, c.height); g.fillStyle = "#000";
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (q.isDark(y, x)) g.fillRect((x + 4) * cell, (y + 4) * cell, cell, cell);
  return c;
}
async function showQr(site){
  const url = siteUrl(site);
  modal(`<h3>${esc(site.name)}</h3><p>この足場に掲示するQRコードです。読み取った人は「点検する」と「記録を見る」だけができます。</p>
    <div class="qr-box" id="q-box">作成中…</div>
    ${/^(localhost|127\.)/.test(location.hostname) ? `<p class="warn">これはテスト用のアドレスです。公開後に作ったQRコードを掲示してください。</p>` : ""}
    <div class="actions wrap"><button class="btn" id="q-copy">リンクをコピー</button><button class="btn" id="q-png">画像を保存</button><button class="btn primary" id="q-pdf">掲示用PDF（A4）</button><span class="grow"></span><button class="btn" data-close>閉じる</button></div>`, async d => {
    $("#q-copy", d).onclick = () => navigator.clipboard.writeText(url).then(() => toast("コピーしました"), () => toast("コピーできませんでした", true));
    $("#q-pdf", d).onclick = e => posterPdf([site], e.target);
    try {
      const c = await qrCanvas(url, 600);
      $("#q-box", d).replaceChildren(c);
      $("#q-png", d).onclick = () => c.toBlob(b => download(`QR_${site.name}.png`, b));
    } catch { $("#q-box", d).textContent = "QRコードを作成できませんでした"; }
  });
}

/* render an off-screen element into one PDF page, scaled to fit */
async function addPage(pdf, node){
  const stage = document.createElement("div");
  stage.className = "stage"; stage.appendChild(node); document.body.appendChild(stage);
  try {
    await Promise.all($$("img", node).map(i => i.decode().catch(() => {})));
    const canvas = await html2canvas(node, { scale: 2, backgroundColor: "#ffffff", logging: false });
    const W = pdf.internal.pageSize.getWidth(), H = pdf.internal.pageSize.getHeight();
    const k = Math.min(W / canvas.width, H / canvas.height), w = canvas.width * k, h = canvas.height * k;
    pdf.addImage(canvas.toDataURL("image/jpeg", .92), "JPEG", (W - w) / 2, (H - h) / 2, w, h);
  } finally { stage.remove(); }
}
async function withPdfButton(btn, job){
  const label = btn.textContent; btn.disabled = true; btn.textContent = "作成中…";
  try { await Promise.all([loadScript("lib/jspdf.umd.min.js"), loadScript("lib/html2canvas.min.js")]); await job(); }
  catch (e){ console.error(e); toast("PDFを作成できませんでした", true); }
  finally { btn.disabled = false; btn.textContent = label; }
}
function posterPdf(sites, btn){
  return withPdfButton(btn, async () => {
    const pdf = new window.jspdf.jsPDF({ unit: "mm", format: "a4", orientation: "portrait", compress: true });
    for (let i = 0; i < sites.length; i++){
      const s = sites[i], node = document.createElement("div");
      node.className = "poster";
      node.innerHTML = `<div class="p-head"><div>足場 始業前点検</div></div>
        <div class="p-site">${esc(s.name)}</div><div class="p-type">${esc(tplOf(s).name)}</div>
        <div class="p-qr"></div>
        <div class="p-lead">使用する前に、スマホで読み取って点検してください</div>
        <div class="p-steps"><div><b>1</b>QRを読み取る</div><div><b>2</b>名前を入力する</div><div><b>3</b>点検して送信</div></div>
        <div class="p-warn">異常があった場合は、措置が終わるまで使用禁止</div>
        <div class="p-foot"><img src="logo-square.png" alt=""><span>${esc(s.project)}</span></div>`;
      $(".p-qr", node).appendChild(await qrCanvas(siteUrl(s), 900));
      if (i) pdf.addPage();
      await addPage(pdf, node);
    }
    pdf.save(sites.length === 1 ? `掲示用QR_${sites[0].name}.pdf` : "掲示用QR_全現場.pdf");
  });
}

/* ----- monthly sheet, same shape as the paper form: items × days ----- */
function sheetNode(site, month, recs){
  const tpl = tplOf(site), [y, m] = month.split("-").map(Number), n = new Date(y, m, 0).getDate();
  // the month's own item list wins if the checklist was edited later
  const items = [...tpl.items];
  recs.forEach(r => r.items.forEach(t => { if (!items.includes(t)) items.push(t); }));
  const used = items.filter(t => !recs.length || recs.some(r => r.items.includes(t)));
  const holidays = new Set((S.cfg.holidays || "").split(/[\s,、]+/).filter(Boolean));
  const days = Array.from({ length: n }, (_, i) => {
    const date = `${month}-${pad(i + 1)}`, w = new Date(y, m - 1, i + 1).getDay();
    return { d: i + 1, w, off: w === 0 || w === 6 || holidays.has(date), list: recs.filter(r => r.date === date).sort((a, b) => a.at.localeCompare(b.at)) };
  });
  const mark = (day, text) => {
    const vals = day.list.map(r => r.results[r.items.indexOf(text)]).filter(Boolean);
    return vals.includes("x") ? `<b class="ng">×</b>` : vals.includes("o") ? "○" : vals.length ? "－" : "";
  };
  const notes = [];
  days.forEach(day => day.list.forEach(r => {
    if (!hasNg(r) && !r.note) return;
    const nos = r.results.map((v, i) => v === "x" ? used.indexOf(r.items[i]) + 1 : 0).filter(Boolean);
    notes.push(`<li><b>${m}/${day.d}</b>　${nos.length ? `No.${nos.join(",")}　` : ""}${esc([r.action, r.note].filter(Boolean).join(" ／ "))}${r.fixed ? `　→ 措置完了（${esc(r.fixed.by)} ${new Date(r.fixed.at).getMonth() + 1}/${new Date(r.fixed.at).getDate()}${r.fixed.text && r.fixed.text !== r.action ? "：" + esc(r.fixed.text) : ""}）` : nos.length ? `　<b class="ng">未完了</b>` : ""}</li>`);
  }));
  const node = document.createElement("div");
  node.className = "sheet";
  const td = (day, html, cls = "") => `<td class="${cls} ${day.off ? "off" : ""}">${html}</td>`;
  node.innerHTML = `
    <div class="sh-top"><h1>${esc(tpl.name)}の始業前点検表</h1><div>設置場所：<u>${esc(site.name)}</u></div></div>
    <div class="sh-sub"><div>工事名：<u>${esc(site.project || S.cfg.project || "")}</u></div><div><b>${y}年 ${m}月</b></div><div>○：異常なし　×：異常があった場合は措置を記入</div></div>
    <table>
      <colgroup><col style="width:34px"><col style="width:330px">${days.map(() => "<col>").join("")}</colgroup>
      <thead><tr><th colspan="2" rowspan="2">点　検　事　項</th>${days.map(d => `<th class="${d.off ? "off" : ""}">${d.d}</th>`).join("")}</tr>
        <tr>${days.map(d => `<th class="${d.off ? "off" : ""}">${WD[d.w]}</th>`).join("")}</tr></thead>
      <tbody>${used.map((t, i) => `<tr><td class="no">${i + 1}</td><td class="item">${esc(t)}</td>${days.map(d => td(d, mark(d, t), "m")).join("")}</tr>`).join("")}
        <tr><td colspan="2" class="lbl">措置</td>${days.map(d => td(d, d.list.some(hasNg) ? (d.list.some(isOpen) ? `<b class="ng">未</b>` : "済") : "", "m")).join("")}</tr>
        <tr class="who"><td colspan="2" class="lbl">点検者</td>${days.map(d => { const names = [...new Set(d.list.map(r => r.inspector))]; const first = [...(names[0] || "").split(/[\s　]+/)[0]].slice(0, 5); return td(d, first.map(esc).join("<br>") + (names.length > 1 ? `<br><small>+${names.length - 1}</small>` : "")); }).join("")}</tr>
      </tbody>
    </table>
    <p class="sh-rule">×：異常があった場合は措置が終わるまで使用禁止</p>
    ${notes.length ? `<div class="sh-notes"><b>措置・備考</b><ul class="${notes.length > 8 ? "two" : ""}">${notes.join("")}</ul></div>` : ""}`;
  return node;
}
async function pageReport(el){
  if (!S.sites.length){ el.innerHTML = `<div class="page-head"><h2>月次点検表</h2></div><div class="card empty"><p>先に現場を登録してください。</p></div>`; return; }
  if (!S.sites.some(s => s.id === A.reportSite)) A.reportSite = (activeSites()[0] || S.sites[0]).id;
  el.innerHTML = `
    <div class="page-head"><h2>月次点検表</h2><div class="row">
      <select id="m-site">${S.sites.map(s => `<option value="${esc(s.id)}" ${s.id === A.reportSite ? "selected" : ""}>${esc(s.name)}${s.archived ? "（終了）" : ""}</option>`).join("")}</select>
      <input type="month" id="m-month" value="${A.month}">
      <button class="btn primary" id="m-pdf" disabled>PDF（A3・1枚）</button>${S.sites.length > 1 ? `<button class="btn" id="m-all">全現場まとめて</button>` : ""}</div></div>
    <div class="card preview" id="m-preview"><p class="loading">読み込み中…</p></div>`;
  $("#m-site", el).onchange = e => { A.reportSite = e.target.value; pageReport(el); };
  $("#m-month", el).onchange = e => { if (e.target.value){ A.month = e.target.value; pageReport(el); } };
  const key = A.reportSite + A.month, site = S.sites.find(s => s.id === A.reportSite), month = A.month;
  const recs = await recsBetween(site.id, ...monthRange(month));
  if (A.page !== "report" || key !== A.reportSite + A.month) return;
  const box = $("#m-preview", el);
  box.innerHTML = `<div class="fit"></div>`;
  const fit = $(".fit", box), node = sheetNode(site, month, recs);
  fit.appendChild(node);
  const scale = () => { const k = Math.max(.45, Math.min(1, (box.clientWidth - 24) / node.offsetWidth)); node.style.transform = `scale(${k})`; fit.style.width = node.offsetWidth * k + "px"; fit.style.height = node.offsetHeight * k + "px"; };
  scale(); A.refit = scale;
  const make = (sites, btn, name) => withPdfButton(btn, async () => {
    const pdf = new window.jspdf.jsPDF({ unit: "mm", format: "a3", orientation: "landscape", compress: true });
    let pages = 0;
    for (const s of sites){
      const list = await recsBetween(s.id, ...monthRange(month));
      if (sites.length > 1 && !list.length) continue;
      if (pages++) pdf.addPage();
      await addPage(pdf, sheetNode(s, month, list));
    }
    if (!pages) return toast("この月の記録がある現場はありません", true);
    pdf.save(name);
  });
  $("#m-pdf", el).disabled = false;
  $("#m-pdf", el).onclick = e => make([site], e.target, `足場点検表_${site.name}_${month}.pdf`);
  $("#m-all", el)?.addEventListener("click", e => make(S.sites, e.target, `足場点検表_全現場_${month}.pdf`));
}

/* ---------- settings: defaults, checklists, key, backup / restore (backup lives only here) ---------- */
function pageSettings(el){
  el.innerHTML = `
    <div class="page-head"><h2>設定</h2></div>
    <section class="card"><h3>基本</h3>
      <label class="field"><span>工事名（新しい現場に自動で入ります）</span><input id="t-project" maxlength="100" value="${esc(S.cfg.project)}"></label>
      <label class="field"><span>休日（月次点検表で網掛けにする日。土日は自動）</span><textarea id="t-holidays" rows="3" placeholder="例：2026-12-30 2026-12-31 2027-01-01">${esc(S.cfg.holidays)}</textarea></label>
      <button class="btn primary" id="t-save">保存</button>
    </section>
    <section class="card"><h3>点検表の項目</h3>
      <p class="sub">足場の種類ごとの点検事項です。変更しても過去の記録はそのまま残ります。</p>
      ${S.tpls.map(t => `<div class="tpl"><div><b>${esc(t.name)}</b><span>${t.items.length}項目</span></div><button class="btn small" data-tpl="${esc(t.id)}">編集</button></div>`).join("")}
      <button class="btn" id="t-add">＋ 点検表を追加</button>
    </section>
    <section class="card"><h3>安全キー</h3>
      <label class="field"><span>新しい安全キー（4文字以上）</span><input type="password" id="t-key" autocomplete="new-password"></label>
      <div class="row"><button class="btn" id="t-key-save">安全キーを変更</button><button class="btn ghost" id="t-lock">この端末をロック</button></div>
    </section>
    <section class="card"><h3>ほかの端末で管理する</h3>
      <p class="sub">接続リンクをほかのパソコンやスマホで開くと、この管理画面を使えます（安全キーも必要です）。リンクを知っている人はデータを読み書きできるので、管理する人だけに渡してください。</p>
      <button class="btn" id="t-link">接続リンクをコピー</button>
    </section>
    <section class="card"><h3>バックアップと復元</h3>
      <p class="sub">現場・点検表・点検記録・写真を1つのファイルに保存します。</p>
      <div class="row"><button class="btn" id="t-backup">バックアップを保存</button><label class="btn">ファイルから復元<input type="file" id="t-restore" accept=".json,application/json" hidden></label></div>
      <p class="sub" id="t-progress"></p>
    </section>`;
  $("#t-save").onclick = async () => {
    try {
      const cfg = { ...S.cfg, project: $("#t-project").value.trim(), holidays: $("#t-holidays").value.trim() };
      await DB.put("cfg", "main", cfg); S.cfg = cfg; toast("保存しました");
    } catch { toast("保存できませんでした", true); }
  };
  $$("[data-tpl]").forEach(b => b.onclick = () => editTpl(S.tpls.find(t => t.id === b.dataset.tpl)));
  $("#t-add").onclick = () => editTpl();
  $("#t-key-save").onclick = async () => {
    const k = $("#t-key").value;
    if (k.length < 4) return toast("4文字以上にしてください", true);
    try { await saveKey(k); $("#t-key").value = ""; toast("安全キーを変更しました"); } catch { toast("保存できませんでした", true); }
  };
  $("#t-lock").onclick = () => { try { localStorage.removeItem("at-unlock"); } catch {} renderGate(); };
  $("#t-link").onclick = () => navigator.clipboard.writeText(`${appUrl()}#/setup/${CONN.get().key}`).then(() => toast("コピーしました"), () => toast("コピーできませんでした", true));
  $("#t-backup").onclick = async e => {
    e.target.disabled = true;
    try {
      const out = { app: "ashiba-tenken", version: 1, exportedAt: new Date().toISOString() };
      for (const kind of ["site", "tpl", "rec", "photo"]) out[kind] = await DB.list(kind);
      const { keyHash, keySalt, ...cfg } = S.cfg; out.cfg = cfg;
      download(`足場点検_backup_${dayKey(today())}.json`, new Blob([JSON.stringify(out)], { type: "application/json" }));
    } catch { toast("バックアップできませんでした", true); }
    e.target.disabled = false;
  };
  $("#t-restore").onchange = async e => {
    const file = e.target.files[0]; e.target.value = "";
    if (!file) return;
    let data;
    try { data = JSON.parse(await file.text()); if (data.app !== "ashiba-tenken") throw 0; }
    catch { return toast("足場点検のバックアップファイルではありません", true); }
    const items = ["site", "tpl", "rec", "photo"].flatMap(kind => (data[kind] || []).filter(x => /^[\w-]{1,80}$/.test(x.id)).map(x => [kind, x]));
    if (!await confirmBox("バックアップから復元", `${data.exportedAt?.slice(0, 10)} のバックアップ（現場 ${data.site?.length || 0}件、記録 ${data.rec?.length || 0}件）を取り込みます。\n同じ記録は上書きされ、今ある他の記録は残ります。`, "復元する")) return;
    try {
      let done = 0;
      for (const [kind, x] of items){ await DB.put(kind, x.id, x); $("#t-progress") && ($("#t-progress").textContent = `復元中… ${++done} / ${items.length}`); }
      await DB.put("cfg", "main", { ...S.cfg, ...data.cfg, keyHash: S.cfg.keyHash, keySalt: S.cfg.keySalt });
      await loadBase(); toast("復元しました"); pageSettings(el);
    } catch { toast("途中で失敗しました。もう一度実行してください", true); }
  };
}
function editTpl(t){
  modal(`<h3>${t ? "点検表の編集" : "点検表を追加"}</h3>
    <label class="field"><span>足場の種類 <em>必須</em></span><input id="e-name" maxlength="40" value="${esc(t?.name)}"></label>
    <label class="field"><span>点検事項（1行に1項目）<em>必須</em></span><textarea id="e-items" rows="10">${esc((t?.items || BASE6).join("\n"))}</textarea></label>
    <div class="actions">${t ? `<button class="btn danger ghost" id="e-del">削除</button>` : ""}<span class="grow"></span><button class="btn" data-close>キャンセル</button><button class="btn primary" id="e-ok">保存</button></div>`, d => {
    const done = async msg => { await loadBase(); closeModal(); toast(msg); renderPage(); };
    $("#e-ok", d).onclick = async () => {
      const name = $("#e-name", d).value.trim();
      const items = $("#e-items", d).value.split("\n").map(s => s.trim()).filter(Boolean);
      if (!name || !items.length) return toast("名前と点検事項を入力してください", true);
      const id = t?.id || "t" + rid(8);
      try { await DB.put("tpl", id, { name, items: [...new Set(items)], order: t?.order || 50 }); await done("保存しました"); }
      catch { toast("保存できませんでした", true); }
    };
    $("#e-del", d)?.addEventListener("click", async () => {
      if (S.sites.some(s => s.tplId === t.id && !s.archived)) return toast("この点検表を使っている現場があるため削除できません", true);
      if (!await confirmBox("点検表を削除", `「${t.name}」を削除します。過去の記録は残ります。`, "削除する", true)) return;
      try { await DB.put("tpl", t.id, { hidden: true }); await done("削除しました"); }
      catch { toast("削除できませんでした", true); }
    });
  });
}

/* ---------- routing: #/s/<siteId> = QR page, #/setup/<key> = connect this device, else admin ---------- */
function renderConnect(msg){
  $("#app").innerHTML = `<div class="gate"><form class="center-card" id="cn">
    <img src="logo-square.png" alt="Asanuma">
    <h2>足場点検</h2>
    <p>${esc(msg || "この端末はまだデータベースに接続されていません。")}</p>
    <p>点検する方は、現場に掲示されたQRコードを読み取ってください。</p>
    <p>管理する方は、接続リンクを貼り付けてください。</p>
    <input type="password" id="cn-key" placeholder="接続リンク" autocomplete="off">
    <button class="btn primary big">接続する</button>
  </form></div>`;
  $("#cn").onsubmit = e => {
    e.preventDefault();
    const c = CONN.fromText($("#cn-key").value);
    if (!c) return toast("接続リンクが正しくありません", true);
    CONN.use(c, true); route();
  };
}
async function route(){
  closeModal();
  const setup = /^#\/setup\/([\w-]+)/.exec(location.hash);
  if (setup){
    const c = CONN.parse(setup[1]), old = CONN.saved();
    history.replaceState(null, "", location.pathname + location.search + "#/");   // keep the key out of the address bar
    if (c && (!old || old.key === c.key || await confirmBox("接続先を変更", "この端末の接続先を、開いたリンクのデータベースに変更します。", "変更する"))) CONN.use(c, true);
    return route();
  }
  const m = /^#\/s\/([\w-]+)(?:\?k=([\w-]+))?/.exec(location.hash);
  try {
    document.body.classList.toggle("public", !!m);
    const linked = m?.[2] && CONN.parse(m[2]);
    // a scanned key is used right away; it never replaces a connection this device already saved
    if (linked) CONN.use(linked, !CONN.saved());
    else if (CONN.saved()) CONN.use(CONN.saved());
    if (!CONN.get()) return renderConnect();
    // the app switcher belongs to the admin side only
    const nav = $("#asanuma-appnav"); if (nav) nav.style.display = m ? "none" : "";
    if (m) await openPublic(m[1]);
    else await openAdmin(location.hash.replace(/^#\/?/, "") || "home");
  } catch (e){
    console.error(e);
    $("#app").innerHTML = `<div class="center-card"><h2>読み込めませんでした</h2><p>通信状態を確認して、もう一度お試しください。</p><button class="btn primary" id="retry">再読み込み</button></div>`;
    $("#retry").onclick = () => location.reload();
  }
}
addEventListener("hashchange", route);
addEventListener("resize", () => { if (A.page === "report") A.refit?.(); });
async function refresh(){
  if (document.visibilityState !== "visible" || modalOpen() || !CONN.get()) return;
  try {
    if (document.body.classList.contains("public")) await refreshPublic();
    else if (A.page === "home" && $(".admin")){ await loadBase(); if (unlocked()) await renderPage(); }
  } catch (e){ console.warn(e); }
}
setInterval(refresh, 30000);
document.addEventListener("visibilitychange", refresh);
route();

})();
