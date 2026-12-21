/* ================= ManaGram core ================= */
const S = {
  me: null, chats: [], activeId: null, messages: {}, members: [], infoOpen: false,
  lang: localStorage.getItem('mg_lang') || 'tk', theme: localStorage.getItem('mg_theme') || 'dark',
  tab: 'all', search: '', replyTo: null, editing: null, typing: {}, evt: null,
  drafts: {}, wallpaper: localStorage.getItem('mg_wallpaper') || '', fontSize: localStorage.getItem('mg_font') || '15'
};
window.S = S;

/* ---------- tiny helpers ---------- */
const $ = (sel, root) => (root || document).querySelector(sel);
const $$ = (sel, root) => Array.from((root || document).querySelectorAll(sel));
function esc(s) {
  return String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}
function initials(name) {
  const parts = String(name || '?').trim().split(/\s+/).slice(0, 2);
  return parts.map(p => p[0] || '').join('').toUpperCase();
}
function avatarHTML(name, color, avatarUrl, cls, online) {
  const style = color ? `background:${color}` : '';
  return `<div class="avatar ${cls || ''}" style="${style}">` +
    (avatarUrl ? `<img src="${esc(avatarUrl)}" alt="">` : esc(initials(name))) +
    (online ? '<span class="online-dot"></span>' : '') + `</div>`;
}
function localeStr() { return S.lang === 'tk' ? 'tk-TM' : S.lang === 'ru' ? 'ru-RU' : 'en-US'; }
function fmtTime(ts) {
  try { return new Date(ts).toLocaleTimeString(localeStr(), { hour: '2-digit', minute: '2-digit', hour12: false }); }
  catch (e) { const d = new Date(ts); return String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0'); }
}
function sameDay(a, b) { const x = new Date(a), y = new Date(b); return x.getFullYear() === y.getFullYear() && x.getMonth() === y.getMonth() && x.getDate() === y.getDate(); }
function fmtDay(ts) {
  const d = new Date(ts), n = new Date();
  if (sameDay(ts, n.getTime())) return t('today');
  if (sameDay(ts, n.getTime() - 864e5)) return t('yesterday');
  try { return d.toLocaleDateString(localeStr(), { day: 'numeric', month: 'long', year: d.getFullYear() === n.getFullYear() ? undefined : 'numeric' }); }
  catch (e) { return d.toLocaleDateString(); }
}
function fmtListTime(ts) {
  if (!ts) return '';
  const n = Date.now();
  if (sameDay(ts, n)) return fmtTime(ts);
  if (ts > n - 6 * 864e5) { try { return new Date(ts).toLocaleDateString(localeStr(), { weekday: 'short' }); } catch (e) {} }
  const d = new Date(ts);
  return String(d.getDate()).padStart(2, '0') + '.' + String(d.getMonth() + 1).padStart(2, '0') + '.' + String(d.getFullYear()).slice(2);
}
function fmtLastSeen(ts) {
  if (!ts) return '';
  const diff = Date.now() - ts;
  if (diff < 60e3) return 'just now';
  if (diff < 3600e3) return Math.round(diff / 60e3) + ' min';
  if (sameDay(ts, Date.now())) return fmtTime(ts);
  return fmtDay(ts) + ' ' + fmtTime(ts);
}
function fmtSize(bytes) {
  if (!bytes) return '';
  if (bytes < 1024) return bytes + ' B';
  if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(1) + ' KB';
  return (bytes / 1024 / 1024).toFixed(1) + ' MB';
}
function svgIcon(id, cls) { return `<svg class="${cls || ''}"><use href="#i-${id}"/></svg>`; }

/* ---------- api ---------- */
async function api(path, opts) {
  opts = opts || {};
  const headers = {};
  if (opts.body) headers['Content-Type'] = 'application/json';
  const tk = sessionStorage.getItem('mg_tab_token') || localStorage.getItem('mg_token');
  if (tk) headers['Authorization'] = 'Bearer ' + tk;
  const res = await fetch(path, {
    method: opts.method || 'GET',
    headers,
    body: opts.body ? JSON.stringify(opts.body) : undefined,
    credentials: 'same-origin'
  });
  let data = null;
  try { data = await res.json(); } catch (e) { data = {}; }
  if (res.ok && path === '/api/logout') { localStorage.removeItem('mg_token'); sessionStorage.removeItem('mg_tab_token'); }
  if (!res.ok) {
    if (res.status === 401 && !path.includes('/login') && !path.includes('/register')) { showAuth(); }
    const err = new Error(data.error || 'error'); err.data = data; err.status = res.status; throw err;
  }
  return data;
}

/* ---------- toast / modal ---------- */
let toastTimer = null;
function toast(msg) {
  const el = $('#toast'); el.textContent = msg; el.classList.add('show');
  clearTimeout(toastTimer); toastTimer = setTimeout(() => el.classList.remove('show'), 2200);
}
function openModal(opts) {
  const root = $('#modalRoot');
  const wrap = document.createElement('div');
  wrap.className = 'modal-backdrop';
  wrap.innerHTML = `<div class="modal ${opts.wide ? 'wide' : ''} ${opts.cls || ''}">
      <div class="modal-head">
        ${opts.back ? `<button class="icon-btn" data-close-back>${svgIcon('back')}</button>` : ''}
        <div class="modal-title">${esc(opts.title || '')}</div>
        <button class="icon-btn" data-close>${svgIcon('x')}</button>
      </div>
      <div class="modal-body">${opts.body || ''}</div>
      ${opts.footer ? `<div class="modal-foot">${opts.footer}</div>` : ''}
    </div>`;
  root.appendChild(wrap);
  const close = () => wrap.remove();
  wrap.addEventListener('mousedown', e => { if (e.target === wrap) close(); });
  wrap.querySelectorAll('[data-close]').forEach(b => b.addEventListener('click', close));
  wrap.querySelectorAll('[data-close-back]').forEach(b => b.addEventListener('click', () => { close(); if (opts.onBack) opts.onBack(); }));
  if (opts.onMount) opts.onMount(wrap, close);
  return { el: wrap, close };
}
function confirmDialog(text, onYes, yesLabel) {
  const m = openModal({
    title: t('confirm'), body: `<p style="font-size:14.5px;line-height:1.5">${esc(text)}</p>`,
    footer: `<button class="btn" data-close>${t('cancel')}</button><button class="btn primary" id="cfYes">${esc(yesLabel || t('yes_delete'))}</button>`
  });
  $('#cfYes', m.el).addEventListener('click', () => { m.close(); onYes(); });
}

/* ---------- theme / language ---------- */
function applyLang() {
  document.documentElement.lang = S.lang;
  $$('[data-i18n]').forEach(el => { el.textContent = t(el.dataset.i18n); });
  $$('[data-i18n-ph]').forEach(el => { el.placeholder = t(el.dataset.i18nPh); });
}
function setLang(lang, persist) {
  S.lang = lang; localStorage.setItem('mg_lang', lang); applyLang();
  document.title = t('app_name');
  if (persist && S.me) api('/api/me', { method: 'PATCH', body: { lang } }).catch(() => {});
  if (S.me) { renderFolders(); renderChatList(); if (S.activeId) openChat(S.activeId, true); }
}
function setTheme(theme) {
  S.theme = theme; document.documentElement.dataset.theme = theme;
  localStorage.setItem('mg_theme', theme);
  if (S.me) api('/api/me', { method: 'PATCH', body: { theme } }).catch(() => {});
}
function applyWallpaper() {
  const m = $('.messages');
  if (!m) return;
  if (S.wallpaper) { m.style.backgroundImage = `url(${S.wallpaper})`; m.style.backgroundSize = 'cover'; m.style.backgroundPosition = 'center'; }
  else { m.style.backgroundImage = ''; }
}
function applyFontSize() { document.documentElement.style.setProperty('--msg-font', S.fontSize + 'px'); document.body.style.fontSize = S.fontSize + 'px'; }

/* ---------- views ---------- */
function showAuth() {
  $('#authView').classList.remove('hidden');
  $('#mainView').classList.add('hidden');
  if (S.evt) { S.evt.close(); S.evt = null; }
}
function showMain() {
  $('#authView').classList.add('hidden');
  $('#mainView').classList.remove('hidden');
}

/* ---------- auth ---------- */
let authMode = 'login';
function setAuthMode(mode) {
  authMode = mode;
  $('#tabLogin').classList.toggle('active', mode === 'login');
  $('#tabRegister').classList.toggle('active', mode === 'register');
  $('#nameField').classList.toggle('hidden', mode !== 'register');
  $('#authSubmit').textContent = mode === 'login' ? t('login_btn') : t('register_btn');
  $('#authErr').textContent = '';
}
async function doAuth(e) {
  e.preventDefault();
  const errEl = $('#authErr'); errEl.textContent = '';
  const body = { username: $('#aUser').value.trim(), password: $('#aPass').value };
  if (authMode === 'register') body.name = $('#aName').value.trim();
  try {
    const r = await api(authMode === 'login' ? '/api/login' : '/api/register', { method: 'POST', body: Object.assign(body, { lang: S.lang, theme: S.theme }) });
    if (r.token) { localStorage.setItem('mg_token', r.token); sessionStorage.removeItem('mg_tab_token'); }
    S.me = r.user; S.lang = r.user.lang || S.lang; S.theme = r.user.theme || S.theme;
    localStorage.setItem('mg_lang', S.lang); setTheme(S.theme);
    await afterLogin();
  } catch (err) {
    const key = 'err_' + (err.data && err.data.error ? err.data.error : 'error');
    errEl.textContent = t(key) === key ? t('err_bad_credentials') : t(key);
  }
}

/* ---------- session ---------- */
async function afterLogin() {
  applyLang(); showMain();
  $('#hAvatar').innerHTML = '';
  renderFolders();
  await loadChats();
  connectEvents();
  const deep = sessionStorage.getItem('mg_open');
  if (deep) { sessionStorage.removeItem('mg_open'); await openChat(deep); }
  const dset = sessionStorage.getItem('mg_settings');
  if (dset) { sessionStorage.removeItem('mg_settings'); openSettings(dset); return; }
  if (deep) return;
  if (window.innerWidth > 760) showEmpty();
}

async function loadChats() {
  try {
    const r = await api('/api/chats');
    S.chats = r.chats;
    renderChatList();
  } catch (e) { console.warn(e); }
}

function connectEvents() {
  if (S.evt) S.evt.close();
  const es = new EventSource('/api/events?token=' + encodeURIComponent(sessionStorage.getItem('mg_tab_token') || localStorage.getItem('mg_token') || ''));
  S.evt = es;
  es.onmessage = ev => {
    let data; try { data = JSON.parse(ev.data); } catch (e) { return; }
    handleEvent(data);
  };
  es.onerror = () => { /* browser auto-reconnects */ };
}

/* ---------- realtime events ---------- */
function handleEvent(ev) {
  switch (ev.type) {
    case 'message': onIncomingMessage(ev); break;
    case 'message_edit': onMessageEdit(ev); break;
    case 'message_delete': onMessageDelete(ev); break;
    case 'read': onReadReceipt(ev); break;
    case 'typing': onTyping(ev); break;
    case 'presence': onPresence(ev); break;
    case 'chat_new': loadChats(); break;
    case 'call_incoming': onCallIncoming(ev); break;
    case 'call_ringing': onCallRinging(ev); break;
    case 'call_accepted': onCallAccepted(ev); break;
    case 'call_signal': onCallSignal(ev); break;
    case 'call_ended': onCallEnded(ev); break;
    case 'chat_update': onChatUpdate(ev); break;
    case 'chat_removed':
      S.chats = S.chats.filter(c => c.id !== ev.chatId);
      if (S.activeId === ev.chatId) { S.activeId = null; showEmpty(); }
      renderChatList(); break;
  }
}

/* ---------- boot ---------- */
async function boot() {
  applyLang(); setTheme(S.theme); applyFontSize();
  document.title = t('app_name');
  if (location.hash.startsWith('#t=')) {
    const hp = new URLSearchParams(location.hash.slice(1));
    // diňe şu tab üçin token (beýleki tablarda başga hasap bolup biler)
    sessionStorage.setItem('mg_tab_token', hp.get('t') || '');
    if (hp.get('c')) sessionStorage.setItem('mg_open', hp.get('c'));
    if (hp.get('s')) sessionStorage.setItem('mg_settings', hp.get('s'));
    history.replaceState(null, '', '/');
  }
  try {
    const r = await api('/api/me');
    S.me = r.user;
    S.lang = r.user.lang || S.lang; S.theme = r.user.theme || S.theme;
    localStorage.setItem('mg_lang', S.lang);
    document.documentElement.dataset.theme = S.theme;
    await afterLogin();
  } catch (e) { showAuth(); }

  // auth screen wiring
  $('#tabLogin').addEventListener('click', () => setAuthMode('login'));
  $('#tabRegister').addEventListener('click', () => setAuthMode('register'));
  $('#authForm').addEventListener('submit', doAuth);
  $$('.lang-picker [data-lang]').forEach(b => b.addEventListener('click', () => setLang(b.dataset.lang)));
  $('#lbClose').addEventListener('click', () => $('#lightbox').classList.add('hidden'));
  $('#lightbox').addEventListener('click', e => { if (e.target.id === 'lightbox') $('#lightbox').classList.add('hidden'); });
}
document.addEventListener('DOMContentLoaded', boot);
