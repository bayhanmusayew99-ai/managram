/* ================= ManaGram — settings ================= */
const SET_SECTIONS = [
  { id: 'general', icon: 'settings', key: 'general' },
  { id: 'profile', icon: 'user', key: 'profile' },
  { id: 'privacy', icon: 'lock', key: 'privacy' },
  { id: 'notifications', icon: 'bell', key: 'notifications' },
  { id: 'devices', icon: 'monitor', key: 'devices' },
  { id: 'language', icon: 'globe', key: 'language' },
  { id: 'about', icon: 'info', key: 'about' },
  { id: 'advanced', icon: 'trash', key: 'advanced' }
];

function openSettings(section, onLogout) {
  let current = section || 'general';
  const m = openModal({
    title: t('settings'),
    cls: 'settings-modal',
    body: `<div class="settings-body">
        <nav class="settings-nav" id="setNav"></nav>
        <div class="settings-content" id="setContent"></div>
      </div>`
  });
  function renderNav() {
    $('#setNav', m.el).innerHTML = SET_SECTIONS.map(s =>
      `<button class="${s.id === current ? 'active' : ''}" data-sec="${s.id}">${svgIcon(s.icon)}<span>${esc(t(s.key))}</span></button>`).join('');
    $$('#setNav button', m.el).forEach(b => b.onclick = () => { current = b.dataset.sec; renderNav(); renderContent(); });
  }
  function renderContent() {
    const box = $('#setContent', m.el);
    box.innerHTML = '';
    const fn = {
      general: renderGeneral, profile: renderProfile, privacy: renderPrivacy, notifications: renderNotifs,
      devices: renderDevices, language: renderLanguage, about: renderAbout, advanced: renderAdvanced
    }[current];
    fn(box);
  }
  renderNav(); renderContent();
  return m;
}

function setRow(title, desc, right) {
  return `<div class="set-row"><div class="set-info"><div class="set-title">${esc(title)}</div>${desc ? `<div class="set-desc">${esc(desc)}</div>` : ''}</div>${right}</div>`;
}
function switchEl(on, id) { return `<div class="switch ${on ? 'on' : ''}" id="${id}" role="switch" aria-checked="${on}"></div>`; }

function renderGeneral(box) {
  box.innerHTML = `<h3>${esc(t('general'))}</h3>
    <div class="set-row" style="cursor:pointer" id="gProfile">
      ${avatarHTML(S.me.name, S.me.color, S.me.avatar)}
      <div class="set-info"><div class="set-title">${esc(S.me.name)}</div><div class="set-desc">@${esc(S.me.username)} · ${esc(S.me.bio || '')}</div></div>
      ${svgIcon('down')}
    </div>
    <div style="margin:18px 0 10px;font-size:13px;color:var(--text-2)">${esc(t('theme'))}</div>
    <div class="theme-cards">
      <div class="theme-card ${S.theme === 'dark' ? 'active' : ''}" data-theme="dark">
        <div class="tc-preview" style="background:#0f0f0f"><div class="tc-bar" style="background:#2b5278;align-self:flex-end"></div><div class="tc-bar" style="background:#212121"></div></div>
        <div class="tc-name">${esc(t('theme_dark'))}</div>
      </div>
      <div class="theme-card ${S.theme === 'light' ? 'active' : ''}" data-theme="light">
        <div class="tc-preview" style="background:#e6ebee"><div class="tc-bar" style="background:#eeffde;align-self:flex-end"></div><div class="tc-bar" style="background:#fff"></div></div>
        <div class="tc-name">${esc(t('theme_light'))}</div>
      </div>
    </div>
    <div style="margin:18px 0 8px;font-size:13px;color:var(--text-2)">${esc(t('text_size'))}</div>
    <div class="seg" id="fontSeg">
      ${[['13', 'A'], ['15', 'A'], ['17', 'A']].map(([v]) => `<button data-size="${v}" class="${S.fontSize === v ? 'active' : ''}" style="font-size:${v}px">A</button>`).join('')}
    </div>
    <div class="set-row" style="margin-top:16px">
      <div class="set-info"><div class="set-title">${esc(t('wallpaper'))}</div><div class="set-desc">${S.wallpaper ? '✓' : ''}</div></div>
      <button class="btn" id="wpPick">${esc(t('attach_photo'))}</button>
      ${S.wallpaper ? `<button class="btn danger" id="wpClear">${svgIcon('x')}</button>` : ''}
    </div>`;
  $('#gProfile', box).onclick = () => { const idx = SET_SECTIONS.findIndex(s => s.id === 'profile'); const modal = box.closest('.modal'); const btn = modal.querySelector('[data-sec="profile"]'); if (btn) btn.click(); };
  $$('.theme-card', box).forEach(c => c.onclick = () => { setTheme(c.dataset.theme); renderGeneral(box); });
  $$('#fontSeg button', box).forEach(b => b.onclick = () => {
    S.fontSize = b.dataset.size; localStorage.setItem('mg_font', S.fontSize);
    document.documentElement.style.setProperty('--msg-font', S.fontSize + 'px');
    renderGeneral(box);
  });
  $('#wpPick', box).onclick = () => {
    const inp = document.createElement('input'); inp.type = 'file'; inp.accept = 'image/*';
    inp.onchange = async () => {
      const f = inp.files[0]; if (!f) return;
      const data = await fileToDataURL(f);
      const up = await api('/api/upload', { method: 'POST', body: { name: f.name, mime: f.type, data } });
      S.wallpaper = up.url; localStorage.setItem('mg_wallpaper', up.url); applyWallpaper(); renderGeneral(box);
    };
    inp.click();
  };
  const wc = $('#wpClear', box); if (wc) wc.onclick = () => { S.wallpaper = ''; localStorage.removeItem('mg_wallpaper'); applyWallpaper(); renderGeneral(box); };
}

function renderProfile(box) {
  box.innerHTML = `<h3>${esc(t('profile'))}</h3>
    <div class="profile-edit">
      <div class="avatar" style="background:${S.me.color}" id="pfAvatar">
        ${S.me.avatar ? `<img src="${esc(S.me.avatar)}" alt="">` : esc(initials(S.me.name))}
        <div class="cam">${svgIcon('camera')}</div>
      </div>
      <div style="font-size:12.5px;color:var(--text-2)">${esc(t('attach_photo'))}</div>
    </div>
    <div class="field"><label>${esc(t('name'))}</label><input class="input" id="pfName" value="${esc(S.me.name)}"></div>
    <div class="field"><label>@${esc(t('username'))}</label><input class="input" id="pfUsername" value="${esc(S.me.username)}"></div>
    <div class="field"><label>${esc(t('bio'))}</label><textarea class="input" id="pfBio" rows="2">${esc(S.me.bio || '')}</textarea></div>
    <div class="field"><label>${esc(t('phone'))}</label><input class="input" id="pfPhone" value="${esc(S.me.phone || '')}"></div>
    <button class="btn primary block" id="pfSave">${esc(t('save'))}</button>`;
  $('#pfAvatar', box).onclick = () => {
    const inp = document.createElement('input'); inp.type = 'file'; inp.accept = 'image/*';
    inp.onchange = async () => {
      const f = inp.files[0]; if (!f) return;
      const data = await fileToDataURL(f);
      const up = await api('/api/upload', { method: 'POST', body: { name: f.name, mime: f.type, data } });
      S.me.avatar = up.url;
      await api('/api/me', { method: 'PATCH', body: { avatar: up.url } });
      renderProfile(box); renderChatList();
    };
    inp.click();
  };
  $('#pfSave', box).onclick = async () => {
    try {
      const r = await api('/api/me', {
        method: 'PATCH', body: {
          name: $('#pfName', box).value, username: $('#pfUsername', box).value,
          bio: $('#pfBio', box).value, phone: $('#pfPhone', box).value
        }
      });
      S.me = Object.assign(S.me, r.user);
      toast(t('profile_saved')); renderChatList(); if (S.activeId) renderChatHeader();
    } catch (e) { toast(e.data && e.data.error === 'username_taken' ? t('err_username_taken') : t('err_username_invalid')); }
  };
}

function renderPrivacy(box) {
  const s = S.me.settings || {};
  box.innerHTML = `<h3>${esc(t('privacy'))}</h3>
    ${setRow(t('read_receipts'), '', switchEl(s.readReceipts !== false, 'prRead'))}
    ${setRow(t('last_seen_visible'), '', switchEl(s.lastSeenVisible !== false, 'prSeen'))}
    ${setRow(t('blocked_users'), (S.me.blocked || []).length + '', `<span style="color:var(--text-2)">${(S.me.blocked || []).length}</span>`)}`;
  $('#prRead', box).onclick = async e => {
    const on = !e.currentTarget.classList.contains('on'); e.currentTarget.classList.toggle('on', on);
    S.me.settings.readReceipts = on; await api('/api/me', { method: 'PATCH', body: { settings: { readReceipts: on } } });
  };
  $('#prSeen', box).onclick = async e => {
    const on = !e.currentTarget.classList.contains('on'); e.currentTarget.classList.toggle('on', on);
    S.me.settings.lastSeenVisible = on; await api('/api/me', { method: 'PATCH', body: { settings: { lastSeenVisible: on } } });
  };
}

function renderNotifs(box) {
  const s = S.me.settings || {};
  box.innerHTML = `<h3>${esc(t('notifications'))}</h3>
    ${setRow(t('notifications_on'), '', switchEl(s.notifications !== false, 'ntOn'))}
    ${setRow(t('sounds'), '', switchEl(s.sounds !== false, 'ntSnd'))}`;
  $('#ntOn', box).onclick = async e => {
    const on = !e.currentTarget.classList.contains('on'); e.currentTarget.classList.toggle('on', on);
    S.me.settings.notifications = on; await api('/api/me', { method: 'PATCH', body: { settings: { notifications: on } } });
  };
  $('#ntSnd', box).onclick = async e => {
    const on = !e.currentTarget.classList.contains('on'); e.currentTarget.classList.toggle('on', on);
    S.me.settings.sounds = on; await api('/api/me', { method: 'PATCH', body: { settings: { sounds: on } } });
  };
}

async function renderDevices(box) {
  box.innerHTML = `<h3>${esc(t('devices'))}</h3><div class="sr-empty">...</div>`;
  const r = await api('/api/me');
  const sessions = r.sessions || [];
  box.innerHTML = `<h3>${esc(t('devices'))}</h3>` + sessions.map((s, i) => `<div class="session-row">
      <div style="font-weight:500">${i === sessions.length - 1 ? '🖥 ' + esc((s.ua || 'Browser').slice(0, 60)) : '💻 ' + esc((s.ua || 'Browser').slice(0, 60))}</div>
      <div style="color:var(--text-2);font-size:12.5px">${esc(fmtDay(s.createdAt))} ${esc(fmtTime(s.createdAt))} · ${esc(s.token)}</div>
      ${i === sessions.length - 1 ? `<div style="color:var(--accent);font-size:12.5px">${esc(t('online'))}</div>` : ''}
    </div>`).join('') + `<p style="font-size:12.5px;color:var(--text-2);margin-top:12px">${esc(S.lang === 'ru' ? 'Выйти со всех устройств можно через кнопку «Выйти».' : S.lang === 'en' ? 'Use Log out to close all sessions.' : 'Ähli sessiýalardan çykmak üçin «Çykyş et» düwmesini ulanyň.')}</p>`;
}

function renderLanguage(box) {
  const langs = [['tk', 'Türkmen dili', 'Türkmen'], ['en', 'English', 'English'], ['ru', 'Русский', 'Русский']];
  box.innerHTML = `<h3>${esc(t('language'))}</h3>` + langs.map(([id, name, native]) => `
    <div class="set-row" style="cursor:pointer" data-lang="${id}">
      <div class="set-info"><div class="set-title">${esc(name)}</div><div class="set-desc">${esc(native)}</div></div>
      ${S.lang === id ? `<span style="color:var(--accent);font-weight:600">✓</span>` : ''}
    </div>`).join('');
  $$('[data-lang]', box).forEach(row => row.onclick = () => {
    setLang(row.dataset.lang, true);
    const modal = box.closest('.modal-backdrop');
    if (modal) modal.remove();
    openSettings('language');
  });
}

function renderAbout(box) {
  box.innerHTML = `<h3>${esc(t('about'))}</h3>
    <div style="display:flex;flex-direction:column;align-items:center;gap:10px;padding:18px 0">
      <div style="width:84px;height:84px;border-radius:50%;background:linear-gradient(135deg,#3390ec,#7e57c2);display:grid;place-items:center">${svgIcon('plane', '')}</div>
      <div style="font-size:20px;font-weight:600">ManaGram</div>
      <div style="color:var(--text-2);font-size:13px">${esc(t('version'))}</div>
    </div>
    ${setRow(t('app_name'), t('tagline'))}
    ${setRow(t('theme'), S.theme === 'dark' ? t('theme_dark') : t('theme_light'))}
    ${setRow(t('language'), S.lang === 'tk' ? 'Türkmen' : S.lang === 'ru' ? 'Русский' : 'English')}
    <p style="font-size:12.5px;color:var(--text-3);margin-top:16px;line-height:1.6">${esc(t('made_with'))}</p>`;
}

function renderAdvanced(box) {
  box.innerHTML = `<h3>${esc(t('advanced'))}</h3>
    <button class="btn block" id="advLogout" style="margin-bottom:10px">${svgIcon('logout')} ${esc(t('logout'))}</button>
    <button class="btn block danger" id="advDelete">${svgIcon('trash')} ${esc(t('delete_account'))}</button>
    <p style="font-size:12.5px;color:var(--text-2);margin-top:14px;line-height:1.6">${esc(t('delete_account_warn'))}</p>`;
  $('#advLogout', box).onclick = async () => {
    await api('/api/logout', { method: 'POST' });
    S.me = null; S.chats = []; S.activeId = null;
    const modal = box.closest('.modal-backdrop'); if (modal) modal.remove();
    showAuth();
  };
  $('#advDelete', box).onclick = () => confirmDialog(t('delete_account_warn'), async () => {
    await api('/api/me', { method: 'DELETE' });
    S.me = null; S.chats = []; S.activeId = null;
    const modal = box.closest('.modal-backdrop'); if (modal) modal.remove();
    showAuth(); toast(t('account_deleted'));
  });
}
