/* 浅沼組 現場アプリ: floating button to go home or switch apps. Drag it to move it. */
(() => {
  const me = document.currentScript;
  const HOME = new URL('.', me ? me.src : 'https://asanuma-apps.github.io/').href;
  const YOTEI = 'https://asanuma-apps.github.io/yotei/';
  const KOTEI = 'https://asanuma-apps.github.io/kotei/';
  const APPS = [
    { name: 'ホーム', url: HOME, icon: HOME + 'logo-square.png' },
    { name: '予定List', url: YOTEI, icon: YOTEI + 'icon.svg' },
    { name: '現場工程表', url: KOTEI, icon: KOTEI + 'icon.svg' },
    { name: '足場点検', url: 'https://asanuma-apps.github.io/ashiba/', icon: 'https://asanuma-apps.github.io/ashiba/icon.svg' },
    { name: '水準測量野帳', url: HOME + 'suijun-log/', icon: HOME + 'suijun-log/icon.svg' },
    { name: '生コン打設', url: HOME + 'namakon-log/', icon: HOME + 'namakon-log/icon.svg' },
    { name: '工事写真 自動整理', url: HOME + 'koji-shashin/', icon: HOME + 'icon-photo.svg' },
    { name: '水平器', url: HOME + 'suiheiki/', icon: HOME + 'suiheiki/icon.svg' },
    { name: '朝礼体操', url: HOME + 'chorei-taiso/', icon: HOME + 'chorei-taiso/icon.svg' },
  ];
  const SIZE = 48, GAP = 10, KEY = 'asanuma-appnav-pos';

  document.getElementById('asanuma-appnav')?.remove();
  const host = document.createElement('div');
  host.id = 'asanuma-appnav';
  // on <html>, not <body>, so apps that redraw or capture the body leave it alone
  document.documentElement.appendChild(host);
  const root = host.attachShadow({ mode: 'open' });
  root.innerHTML = `
<style>
  :host{all:initial}
  *{box-sizing:border-box;margin:0;padding:0;font-family:-apple-system,BlinkMacSystemFont,"Hiragino Sans","Yu Gothic",Meiryo,sans-serif}
  button{position:fixed;z-index:2147483646;width:${SIZE}px;height:${SIZE}px;border-radius:50%;border:1px solid rgba(255,255,255,.35);background:#0f2742;color:#fff;display:grid;place-items:center;cursor:pointer;box-shadow:0 4px 14px rgba(0,0,0,.3);opacity:.85;touch-action:none;-webkit-user-select:none;user-select:none}
  button:hover,button:focus-visible,button[aria-expanded="true"]{opacity:1}
  button:focus-visible{outline:3px solid #00a9ae;outline-offset:2px}
  svg{width:22px;height:22px;pointer-events:none}
  .shade{position:fixed;inset:0;z-index:2147483645}
  nav{position:fixed;z-index:2147483646;width:230px;overflow-y:auto;background:#fff;color:#14202e;border:1px solid #e3e8ef;border-radius:16px;box-shadow:0 14px 40px rgba(0,0,0,.28);padding:6px}
  a{display:flex;align-items:center;gap:12px;padding:9px 10px;border-radius:10px;color:inherit;text-decoration:none;font-size:14px;line-height:1.3}
  a:hover,a:focus-visible{background:#eef3f8}
  a[aria-current="page"]{background:#e0f3f4;font-weight:700}
  a:first-child{margin-bottom:6px;box-shadow:0 4px 0 -3px #e3e8ef}
  img{width:30px;height:30px;border-radius:8px;background:#fff;flex:none}
  [hidden]{display:none!important}
  @media (prefers-color-scheme:dark){nav{background:#161f2b;color:#eef2f7;border-color:#253141}a:hover,a:focus-visible{background:#233042}a[aria-current="page"]{background:#12434a}}
  @media print{button,nav,.shade{display:none!important}}
</style>
<div class="shade" hidden></div>
<nav aria-label="アプリ切り替え" hidden></nav>
<button type="button" aria-label="アプリ切り替え" aria-expanded="false">
  <svg viewBox="0 0 24 24" fill="currentColor"><rect x="3" y="3" width="7.5" height="7.5" rx="2"/><rect x="13.5" y="3" width="7.5" height="7.5" rx="2"/><rect x="3" y="13.5" width="7.5" height="7.5" rx="2"/><rect x="13.5" y="13.5" width="7.5" height="7.5" rx="2"/></svg>
</button>`;
  const btn = root.querySelector('button');
  const nav = root.querySelector('nav');
  const shade = root.querySelector('.shade');

  const here = location.origin + location.pathname.replace(/index\.html$/, '');
  for (const app of APPS) {
    const a = document.createElement('a');
    a.href = app.url;
    const current = app.url === HOME ? here === HOME : here.startsWith(app.url);
    if (current) a.setAttribute('aria-current', 'page');
    const img = document.createElement('img');
    img.src = app.icon;
    img.alt = '';
    a.append(img, app.name);
    nav.appendChild(a);
  }

  // position is stored as fractions of the free space, so it survives rotation and resizing
  let pos = { x: 1, y: 0.7 };
  try {
    const s = JSON.parse(localStorage.getItem(KEY));
    if (s && isFinite(s.x) && isFinite(s.y)) pos = s;
  } catch (e) {}
  const clamp = v => Math.min(1, Math.max(0, v));
  const view = () => ({ w: document.documentElement.clientWidth, h: window.innerHeight });
  function place() {
    const { w, h } = view();
    btn.style.left = GAP + clamp(pos.x) * (w - SIZE - GAP * 2) + 'px';
    btn.style.top = GAP + clamp(pos.y) * (h - SIZE - GAP * 2) + 'px';
  }
  function setOpen(open) {
    nav.hidden = shade.hidden = !open;
    btn.setAttribute('aria-expanded', String(open));
    if (!open) return;
    const { w, h } = view();
    const r = btn.getBoundingClientRect();
    const above = r.top > h / 2;
    nav.style.left = Math.max(GAP, Math.min(w - 230 - GAP, r.left + SIZE / 2 > w / 2 ? r.right - 230 : r.left)) + 'px';
    nav.style.top = above ? 'auto' : r.bottom + 8 + 'px';
    nav.style.bottom = above ? h - r.top + 8 + 'px' : 'auto';
    nav.style.maxHeight = (above ? r.top : h - r.bottom) - 18 + 'px';
  }

  let drag = null, dragged = false;
  btn.addEventListener('pointerdown', e => {
    const r = btn.getBoundingClientRect();
    drag = { sx: e.clientX, sy: e.clientY, dx: e.clientX - r.left, dy: e.clientY - r.top };
    dragged = false;
    btn.setPointerCapture(e.pointerId);
  });
  btn.addEventListener('pointermove', e => {
    if (!drag) return;
    if (!dragged && Math.hypot(e.clientX - drag.sx, e.clientY - drag.sy) < 8) return;
    dragged = true;
    setOpen(false);
    const { w, h } = view();
    pos = { x: clamp((e.clientX - drag.dx - GAP) / (w - SIZE - GAP * 2)), y: clamp((e.clientY - drag.dy - GAP) / (h - SIZE - GAP * 2)) };
    place();
  });
  const end = () => {
    if (drag && dragged) { try { localStorage.setItem(KEY, JSON.stringify(pos)); } catch (e) {} }
    drag = null;
  };
  btn.addEventListener('pointerup', end);
  btn.addEventListener('pointercancel', end);
  btn.addEventListener('click', () => {
    if (dragged) { dragged = false; return; }
    setOpen(nav.hidden);
  });
  shade.addEventListener('click', () => setOpen(false));
  document.addEventListener('keydown', e => { if (e.key === 'Escape' && !nav.hidden) setOpen(false); });
  // keep clicks and keys inside the switcher from reaching the app's own handlers
  for (const t of ['click', 'pointerdown', 'touchstart']) host.addEventListener(t, e => e.stopPropagation());
  addEventListener('resize', () => { setOpen(false); place(); });
  place();
})();
