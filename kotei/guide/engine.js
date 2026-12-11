/* Tutorial player: runs each lesson's actions against the real app inside the iframe. */
(() => {
"use strict";
const $ = s => document.querySelector(s);
const frame = $("#app-frame"), stage = $("#stage"), screen = $("#screen"), cursor = $("#cursor"), ring = $("#ring");
const flat = CHAPTERS.flatMap(c => c.lessons.map(l => ({ ...l, chapter: c.title })));
const KEY = "demo-key-2026";
// sample data uses real-looking names: replace them in the demo
const RENAME = [["名神高速道路　蔵人高架橋他７橋耐震補強工事","○○高速道路　高架橋耐震補強工事"],["中橋商会","A建設"],["ボンドエンジニアリング","Bエンジニアリング"],["高山組","C組"],["豊開発","D開発"],["淺沼組","当社"],["蔵人","東山"],["千里山","中央"],["山田高架橋","北町高架橋"]];

let W = 1280, H = 760, scale = 1;
let run = 0, paused = false, speed = 1, fast = false, current = 0, stepNo = -1, pos = { x: 640, y: 400 };
const CANCEL = Symbol("cancel");
const realSleep = ms => new Promise(r => setTimeout(r, ms));
async function sleep(ms, token){
  let left = fast ? Math.min(ms, 60) : ms / speed;
  do {
    await realSleep(Math.min(left, 50));
    if (token !== run) throw CANCEL;
    if (!paused) left -= 50;
  } while (left > 0 || paused);
}

const win = () => frame.contentWindow, doc = () => frame.contentDocument;
function fit(){
  const maxW = stage.parentElement.clientWidth, maxH = Math.max(420, innerHeight - 300);   // leave room for title, caption and buttons
  scale = Math.min(maxW / W, maxH / H, 1);
  stage.style.width = W * scale + "px"; stage.style.height = H * scale + "px";
  screen.style.width = W + "px"; screen.style.height = H + "px";
  screen.style.transform = `scale(${scale})`;
}

/* ---------- loading the app ---------- */
async function waitFor(fn, token, ms = 8000){
  const end = performance.now() + ms;
  for (;;){
    let v = null; try { v = fn(); } catch {}
    if (v) return v;
    if (performance.now() > end) return null;
    await realSleep(60);
    if (token !== run) throw CANCEL;
  }
}
let loads = 0;
async function loadFrame(hash, ready, token){
  frame.src = `frame.html?local&n=${++loads}${hash || ""}`;
  await waitFor(() => doc().location.search.includes(`n=${loads}`) && doc().querySelector(ready), token, 20000);
}
/* first visit: run the app's own setup with sample data, then keep a snapshot */
async function makeSnapshot(token){
  if (window.guideSnap) return;
  screen.style.width = "1280px";   // the setup form needs the desktop layout, even for a phone lesson
  await loadFrame("", "input[type=password]", token);
  const inputs = [...doc().querySelectorAll("form input")];
  const texts = inputs.filter(i => i.type === "text" || !i.getAttribute("type"));
  const set = (el, v) => { el.value = v; el.dispatchEvent(new (win().Event)("input", { bubbles: true })); };
  set(texts[2], "山本");
  inputs.filter(i => i.type === "password").forEach(i => set(i, KEY));
  doc().querySelector("form button[type=submit]").click();
  await waitFor(() => doc().querySelector(".chart-wrap .bar"), token, 30000);
  await realSleep(1200);
  let json = JSON.stringify(win().demoDump());
  for (const [a, b] of RENAME) json = json.split(a).join(b);
  window.guideSnap = JSON.parse(json);
  fit();
}

/* ---------- targets ----------
   "css"            first visible match
   "css|text"       first visible match containing text
   "bar:name"       a schedule bar by its label  ("bar:name@l" / "@r" = its end handles)
   "cell:A1:22"     the cell of area A1 on day 22 of the shown month */
const visible = el => { const r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0 && win().getComputedStyle(el).visibility !== "hidden"; };
function find(spec){
  const d = doc();
  if (spec.startsWith("bar:")){
    const [name, edge] = spec.slice(4).split("@");
    const bars = [...d.querySelectorAll(".chart-wrap .bar")].filter(visible);
    const label = b => (b.querySelector(".lb")?.textContent || "").replace(/^✓ /, "").replace(/!$/, "").trim();
    const el = bars.find(b => label(b) === name) || bars.find(b => label(b).includes(name));
    if (!el) return null;
    return edge ? { el: el.querySelector(".hdl." + edge) || el, edge, host: el } : { el };
  }
  if (spec.startsWith("cell:")){
    const [, area, day] = spec.split(":");
    const row = [...d.querySelectorAll(".chart-wrap .row")].find(r => r.querySelector(".row-lab span")?.textContent.trim() === area);
    return row ? { el: row.querySelector(".row-tl"), day: Number(day) } : null;
  }
  if (spec.startsWith("f:")){   // form field by its label
    const f = [...d.querySelectorAll("label.field")].find(l => l.querySelector(".f-l")?.textContent === spec.slice(2) && visible(l));
    const el = f?.querySelector("input, select, textarea");
    return el ? { el } : null;
  }
  const i = spec.indexOf("|");
  const css = i < 0 ? spec : spec.slice(0, i), text = i < 0 ? "" : spec.slice(i + 1);
  const el = [...d.querySelectorAll(css)].find(e => visible(e) && (!text || e.textContent.includes(text)));
  return el ? { el } : null;
}
/* centre of a day column of December: counted from "today" (the 11th) in the date header */
function dayColumn(day){
  const cols = [...doc().querySelectorAll(".chart-wrap .hc-dnums .hc-day")];
  const i = cols.findIndex(c => c.classList.contains("today"));
  const c = i < 0 ? null : cols[i + day - 11];
  if (!c) return null;
  const r = c.getBoundingClientRect();
  return r.left + r.width / 2;
}
/* scroll inside the app only (never the tutorial page) */
function reveal(el){
  for (let p = el.parentElement; p && p !== doc().body && p !== doc().documentElement; p = p.parentElement){
    const cs = win().getComputedStyle(p);
    if (!/(auto|scroll)/.test(cs.overflow + cs.overflowY + cs.overflowX)) continue;
    const r = el.getBoundingClientRect(), b = p.getBoundingClientRect();
    const chart = p.classList.contains("chart-wrap");
    const top = b.top + (chart ? 70 : 4), left = b.left + (chart ? 150 : 4);
    if (r.top < top) p.scrollTop -= top - r.top + 40;
    const low = chart ? Math.min(b.bottom, H) - 100 : b.bottom - 4;   // keep chart targets clear of the bottom edge
    if (r.top >= top && r.bottom > low) p.scrollTop += Math.min(r.bottom - low + 60, r.top - top);
    if (r.width < b.width / 2){
      if (r.left < left) p.scrollLeft -= left - r.left + 40;
      else if (r.right > b.right - 4) p.scrollLeft += r.right - b.right + 60;
    }
  }
  const r = el.getBoundingClientRect(), inModal = el.closest(".overlay, .menu, .appbar, .toolbar");
  if (!inModal){
    if (r.top < 130) win().scrollBy(0, r.top - 150);
    else if (r.bottom > H - 100) win().scrollBy(0, Math.min(r.bottom - H + 160, r.top - 150));
  }
}
async function locate(spec, token){
  const f = await waitFor(() => find(spec), token, fast ? 2500 : 5000);
  if (!f) throw new Error("not found: " + spec);
  reveal(f.el);
  await sleep(120, token);
  const g = find(spec) || f;
  const r = g.el.getBoundingClientRect();
  let x = r.left + r.width / 2, y = r.top + r.height / 2;
  if (g.day){
    const cx = dayColumn(g.day);
    if (cx == null) throw new Error("no day column: " + spec);
    x = cx; y = r.top + Math.min(r.height - 10, r.height * .7);
  }
  else if (g.edge) x = g.edge === "l" ? r.left + 3 : r.right - 3;
  else if (g.el.classList.contains("bar")){
    const mark = g.el.querySelector(".line, .box, .dia");
    if (mark){ const m = mark.getBoundingClientRect(); x = m.left + m.width / 2; y = m.top + m.height / 2; }
  }
  return { x, y, el: g.el, rect: r, cell: !!g.day };
}

/* ---------- pointer ---------- */
function placeCursor(x, y){ pos = { x, y }; cursor.style.transform = `translate(${x}px, ${y}px)`; }
function fire(el, type, x, y, extra = {}){
  const w = win(), Ctor = type.startsWith("pointer") ? w.PointerEvent : w.MouseEvent;
  el.dispatchEvent(new Ctor(type, { bubbles: !/enter|leave/.test(type), cancelable: true, composed: true, view: w, clientX: x, clientY: y, button: 0, buttons: 0, pointerId: 1, pointerType: "mouse", isPrimary: true, ...extra }));
}
const hit = (x, y, el) => { const h = doc().elementFromPoint(x, y); return h && (!el || el === h || el.contains(h)) ? h : el || h; };
async function glide(x, y, token, onStep){
  const x0 = pos.x, y0 = pos.y, dist = Math.hypot(x - x0, y - y0);
  const n = fast ? (onStep ? 6 : 1) : Math.max(8, Math.min(40, Math.round(dist / 18 / speed)));
  for (let i = 1; i <= n; i++){
    const t = i / n, e = t < .5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2;
    placeCursor(x0 + (x - x0) * e, y0 + (y - y0) * e);
    onStep?.(pos.x, pos.y);
    await sleep(fast ? 5 : 16 * speed, token);
  }
}
function showRing(t){
  if (t.cell || t.rect.width > W * .7){ ring.classList.remove("on"); return; }
  Object.assign(ring.style, { left: t.rect.left - 5 + "px", top: t.rect.top - 5 + "px", width: t.rect.width + 10 + "px", height: t.rect.height + 10 + "px" });
  ring.classList.add("on");
}
function ripple(x, y, right){
  const r = document.createElement("span");
  r.className = "ripple" + (right ? " right" : "");
  r.style.left = x + "px"; r.style.top = y + "px";
  screen.append(r); setTimeout(() => r.remove(), 700);
}
async function approach(spec, token){
  const t = await locate(spec, token);
  await glide(t.x, t.y, token);
  showRing(t);
  await sleep(350, token);
  return t;
}

const ACTIONS = {
  async move(token, spec){
    const t = await approach(spec, token);
    const el = hit(t.x, t.y, t.el);
    fire(el, "pointerover", t.x, t.y); fire(t.el, "pointerenter", t.x, t.y);
    await sleep(900, token);
    fire(t.el, "pointerleave", t.x, t.y);
  },
  async click(token, spec){
    const t = await approach(spec, token);
    const el = hit(t.x, t.y, t.el);
    ripple(t.x, t.y); ring.classList.remove("on");
    fire(el, "pointerdown", t.x, t.y, { buttons: 1 }); fire(el, "mousedown", t.x, t.y, { buttons: 1 });
    el.closest("input, textarea, select")?.focus({ preventScroll: true });
    await sleep(90, token);
    fire(el, "pointerup", t.x, t.y); fire(el, "mouseup", t.x, t.y);
    if (el.isConnected) fire(el, "click", t.x, t.y);
    await sleep(500, token);
  },
  async dbl(token, spec){
    const t = await approach(spec, token);
    const el = hit(t.x, t.y, t.el);
    ripple(t.x, t.y); await sleep(160, token); ripple(t.x, t.y); ring.classList.remove("on");
    fire(el, "dblclick", t.x, t.y);
    await sleep(500, token);
  },
  async right(token, spec){
    const t = await approach(spec, token);
    const el = hit(t.x, t.y, t.el);
    ripple(t.x, t.y, true); ring.classList.remove("on");
    fire(el, "contextmenu", t.x, t.y, { button: 2 });
    await sleep(600, token);
  },
  /* drag(from, to)  or  drag(from, [dx, dy]) */
  async drag(token, from, to){
    const a = await approach(from, token);
    let bx, by;
    if (Array.isArray(to)){ bx = a.x + to[0]; by = a.y + to[1]; }
    else {
      const f = find(to); if (!f) throw new Error("not found: " + to);
      if (f.day){ bx = dayColumn(f.day); by = a.y; }
      else { const r = f.el.getBoundingClientRect(); bx = r.left + r.width / 2; by = r.top + r.height / 2; }
    }
    ring.classList.remove("on");
    const el = hit(a.x, a.y, a.el);
    cursor.classList.add("down");
    fire(el, "pointerdown", a.x, a.y, { buttons: 1 });
    await sleep(250, token);
    await glide(bx, by, token, (x, y) => fire(el.isConnected ? el : doc().body, "pointermove", x, y, { buttons: 1 }));
    await sleep(350, token);
    fire(el.isConnected ? el : doc().body, "pointerup", bx, by);
    cursor.classList.remove("down");
    await sleep(700, token);
  },
  async type(token, spec, text){
    await ACTIONS.click(token, spec);
    const chars = [...text];
    for (let i = 1; i <= chars.length; i++){
      const f = find(spec); if (!f) throw new Error("not found: " + spec);
      f.el.value = chars.slice(0, i).join("");
      f.el.dispatchEvent(new (win().Event)("input", { bubbles: true }));
      await sleep(fast ? 5 : 90, token);
    }
    await sleep(500, token);
  },
  /* pick from a <select>, or set a date / colour input */
  async set(token, spec, value){
    const t = await approach(spec, token);
    ripple(t.x, t.y);
    const el = find(spec).el;
    if (el.tagName === "SELECT"){
      const o = [...el.options].find(o => o.textContent.includes(value));
      if (!o) throw new Error("no option " + value);
      el.value = o.value;
    } else el.value = value;
    el.dispatchEvent(new (win().Event)("input", { bubbles: true }));
    el.dispatchEvent(new (win().Event)("change", { bubbles: true }));
    await sleep(700, token);
  },
  async key(token, key){
    doc().dispatchEvent(new (win().KeyboardEvent)("keydown", { key, bubbles: true }));
    await sleep(400, token);
  },
  async wait(token, ms){ await sleep(ms, token); },
};

/* ---------- lesson player ---------- */
const caption = $("#caption"), stepList = $("#steps"), playBtn = $("#play"), doneBox = $("#done"), loading = $("#loading");
function setStep(i){
  stepNo = i;
  const s = flat[current].steps;
  [...stepList.children].forEach((li, n) => { li.classList.toggle("on", n === i); li.classList.toggle("past", n < i); });
  caption.innerHTML = i < 0 ? flat[current].lead : `<b>${i + 1}</b><span>${s[i][0]}</span>`;
  $("#bar").style.width = ((i + 1) / s.length * 100) + "%";
}
async function play(index, from = 0){
  const token = ++run;
  current = index; paused = false; stepNo = -1;
  const L = flat[index];
  document.querySelectorAll("#nav a").forEach(a => a.classList.toggle("on", a.dataset.id === L.id));
  $("#nav a.on")?.scrollIntoView({ block: "nearest" });
  $("#picker").value = L.id;
  $("#crumb").textContent = L.chapter;
  $("#title").textContent = L.title;
  $("#lead").innerHTML = L.lead;
  $("#tips").innerHTML = (L.tips || []).map(t => `<li>${t}</li>`).join("");
  $("#tips-box").hidden = !L.tips;
  $("#count").textContent = `${index + 1} / ${flat.length}`;
  $("#prev").disabled = index === 0; $("#next").disabled = index === flat.length - 1;
  stepList.innerHTML = "";
  L.steps.forEach((s, i) => {
    const li = document.createElement("li");
    li.innerHTML = `<button type="button">${s[0]}</button>`;
    li.firstChild.onclick = () => { setPractice(false); play(index, i); };
    stepList.append(li);
  });
  doneBox.hidden = true; loading.hidden = false; ring.classList.remove("on"); cursor.classList.remove("down");
  setPractice(false); syncPlay();
  W = L.phone ? 390 : 1280; H = L.phone ? 760 : 760;
  stage.classList.toggle("phone", !!L.phone);
  fit();
  const y = scrollY;   // loading the app must not scroll this page
  try {
    await makeSnapshot(token);
    await loadFrame(L.hash, L.ready || ".chart-wrap .bar", token);
    await realSleep(500);
    if (token !== run) return;
    scrollTo(0, y);
    placeCursor(W * .55, H * .55);
    loading.hidden = true;
    setStep(-1);
    fast = from > 0;
    if (!fast) await sleep(900, token);
    for (let i = 0; i < L.steps.length; i++){
      if (i >= from) fast = window.guideFast || false;
      const [, ...acts] = L.steps[i];
      setStep(i);
      await sleep(900, token);
      for (const [name, ...args] of acts) await ACTIONS[name](token, ...args);
      await sleep(1100, token);
      ring.classList.remove("on");
    }
    fast = false;
    doneBox.hidden = false;
  } catch (e){
    if (e === CANCEL) return;
    console.error(L.id, "step", stepNo + 1, e);
    loading.hidden = true;
    caption.innerHTML = `<span>デモの再生が途中で止まりました。「もう一度」を押してください。</span>`;
    window.guideError = `${L.id} step ${stepNo + 1}: ${e.message}`;
    doneBox.hidden = false;
  }
}
function syncPlay(){ playBtn.textContent = paused ? "▶ 再生" : "❚❚ 一時停止"; }
function setPractice(on){
  stage.classList.toggle("practice", on);
  $("#practice").setAttribute("aria-pressed", String(on));
  $("#practice").textContent = on ? "デモに戻る" : "自分で操作してみる";
}
function go(i){ if (i < 0 || i >= flat.length) return; history.replaceState(null, "", "#" + flat[i].id); play(i); }

/* ---------- page ---------- */
let n = 0;
for (const c of CHAPTERS){
  const h = document.createElement("h2"); h.textContent = c.title; $("#nav").append(h);
  const g = document.createElement("optgroup"); g.label = c.title; $("#picker").append(g);
  for (const l of c.lessons){
    const i = n++;
    const a = document.createElement("a"); a.href = "#" + l.id; a.dataset.id = l.id; a.textContent = l.title;
    a.onclick = e => { e.preventDefault(); go(i); };
    $("#nav").append(a);
    g.append(new Option(l.title, l.id));
  }
}
$("#picker").onchange = e => go(flat.findIndex(l => l.id === e.target.value));
playBtn.onclick = () => { paused = !paused; syncPlay(); };
$("#replay").onclick = () => play(current);
$("#again").onclick = () => play(current);
$("#prev").onclick = () => go(current - 1);
$("#next").onclick = () => go(current + 1);
$("#done-next").onclick = () => go(current + 1);
$("#speed").onchange = e => { speed = Number(e.target.value); };
$("#practice").onclick = () => {
  const on = !stage.classList.contains("practice");
  if (!on) return play(current);
  run++; paused = false; fast = false; setPractice(true); doneBox.hidden = true; ring.classList.remove("on");
  caption.innerHTML = "<span>練習モードです。下の画面は自由に操作できます（本番のデータは変わりません）。</span>";
};
addEventListener("resize", fit);
addEventListener("hashchange", () => { const i = flat.findIndex(l => "#" + l.id === location.hash); if (i >= 0 && i !== current) play(i); });

/* check every lesson quickly (used while developing): await guideTest() */
window.guideTest = async (ids) => {
  const out = {};
  window.guideFast = true;
  for (let i = 0; i < flat.length; i++){
    if (ids && !ids.includes(flat[i].id)) continue;
    window.guideError = null;
    await play(i);
    out[flat[i].id] = window.guideError || "ok";
  }
  window.guideFast = false;
  return out;
};

const start = flat.findIndex(l => "#" + l.id === location.hash);
play(Math.max(0, start));
})();
