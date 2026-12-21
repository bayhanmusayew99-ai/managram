/* ================= ManaGram — chat list / sidebar ================= */
function youPrefix() { return S.lang === 'ru' ? 'Вы: ' : S.lang === 'en' ? 'You: ' : 'Siz: '; }
function systemText(raw) {
  const s = String(raw || '');
  if (s === 'chat_created') return S.lang === 'ru' ? 'Чат создан' : S.lang === 'en' ? 'Chat created' : 'Çat döredildi';
  if (s.startsWith('user_joined:')) return s.slice(12) + ' ' + t('joined');
  if (s.startsWith('user_left:')) return s.slice(10) + ' ' + t('left');
  return s;
}
function previewText(chat) {
  const m = chat.lastMessage;
  if (!m) return '';
  if (m.kind === 'system') return systemText(m.text);
  if (m.deleted) return t('deleted_message');
  if (m.kind === 'image') return '📷 ' + t('attach_photo');
  if (m.kind === 'file') return '📎 ' + (m.file ? m.file.name : t('attach_file'));
  return m.text || '';
}

function renderFolders() {
  const list = [
    { id: 'all', label: t('all') },
    { id: 'unread', label: t('unread') },
    { id: 'groups', label: t('groups') },
    { id: 'channels', label: t('channels') }
  ];
  $('#folders').innerHTML = list.map(f =>
    `<button class="folder ${S.tab === f.id ? 'active' : ''}" data-folder="${f.id}">${esc(f.label)}</button>`).join('');
  $$('#folders .folder').forEach(b => b.addEventListener('click', () => { S.tab = b.dataset.folder; renderFolders(); renderChatList(); }));
}

function filteredChats() {
  let list = S.chats.slice();
  if (S.tab === 'unread') list = list.filter(c => c.unread > 0);
  if (S.tab === 'groups') list = list.filter(c => c.type === 'group');
  if (S.tab === 'channels') list = list.filter(c => c.type === 'channel');
  if (S.search.trim()) {
    const q = S.search.trim().toLowerCase();
    list = list.filter(c => (c.title || t('saved_messages')).toLowerCase().includes(q) || previewText(c).toLowerCase().includes(q) || (c.username || '').toLowerCase().includes(q));
  }
  return list.sort((a, b) => (b.lastMessage ? b.lastMessage.createdAt : b.updatedAt) - (a.lastMessage ? a.lastMessage.createdAt : a.updatedAt));
}

function renderChatList() {
  const list = filteredChats();
  const el = $('#chatList');
  if (!list.length) {
    el.innerHTML = `<div class="sr-empty">${esc(S.search ? t('no_results') : t('empty_title'))}</div>`;
    return;
  }
  el.innerHTML = list.map(c => {
    const isSaved = c.type === 'saved';
    const title = isSaved ? t('saved_messages') : c.title;
    const avatar = avatarHTML(title, isSaved ? '#7e57c2' : c.color, isSaved ? null : c.avatar,
      '', c.type === 'private' && c.otherUser && c.otherUser.online);
    const last = c.lastMessage;
    const ticks = last && last.senderId === S.me.id && last.kind !== 'system'
      ? `<svg class="ticks"><use href="#${last.status === 'read' ? 'i-checks' : 'i-check'}"/></svg>` : '';
    const prefix = (last && last.senderId === S.me.id && c.type !== 'private' && c.type !== 'saved' && last.kind !== 'system')
      ? `<span class="c-sender">${esc(youPrefix())}</span>`
      : (last && last.senderId !== S.me.id && (c.type === 'group' || c.type === 'channel') && last.sender && last.kind !== 'system')
        ? `<span class="c-sender">${esc(last.sender.name.split(' ')[0])}:</span>` : '';
    const badge = c.unread > 0 ? `<span class="badge ${c.muted ? 'muted' : ''}">${c.unread > 99 ? '99+' : c.unread}</span>` : '';
    const mutedIcon = c.muted ? '<span style="color:var(--text-3);font-size:12px">🔇</span>' : '';
    return `<div class="chat-item ${c.id === S.activeId ? 'active' : ''}" data-id="${c.id}">
      ${avatar}
      <div class="c-body">
        <div class="c-row1">
          <div class="c-title">${esc(title)}</div>
          <div class="c-time">${esc(fmtListTime(last ? last.createdAt : c.updatedAt))}</div>
        </div>
        <div class="c-row2">
          <div class="c-last">${c.type === 'channel' ? '📢 ' : ''}${prefix}${prefix ? ' ' : ''}${esc(previewText(c))}</div>
          <div class="c-meta">${mutedIcon}${ticks}${badge}</div>
        </div>
      </div>
    </div>`;
  }).join('');
  $$('#chatList .chat-item').forEach(item => item.addEventListener('click', () => openChat(item.dataset.id)));
}

/* ---------------- open chat ---------------- */
function showEmpty() {
  S.activeId = null;
  $('#chatView').classList.add('hidden');
  $('#emptyState').classList.remove('hidden');
  $('#infoPanel').classList.add('hidden');
  $('.layout').classList.remove('chat-open');
  renderChatList();
}

async function openChat(id, silent) {
  const known = S.chats.find(c => c.id === id);
  if (!known) { await loadChats(); }
  const chat = S.chats.find(c => c.id === id);
  if (!chat) return;
  S.activeId = id; S.replyTo = null; S.editing = null;
  $('#emptyState').classList.add('hidden');
  $('#chatView').classList.remove('hidden');
  $('.layout').classList.add('chat-open');
  if (!silent) S.drafts[id] = S.drafts[id] || '';
  $('#replyBar').classList.add('hidden');
  $('#editBar').classList.add('hidden');
  renderChatHeader();
  renderChatList();
  await loadMessages(chat);
  renderMessages();
  scrollToBottom(true);
  markRead();
  loadMembers();
  renderPinBar();
  if (S.infoOpen) renderInfoPanel();
  updateComposerForChat();
  $('#msgInput').value = S.drafts[id] || '';
  autoGrow();
  if (window.innerWidth > 760) $('#msgInput').focus();
}
function currentChat() { return S.chats.find(c => c.id === S.activeId) || null; }

function typingNames(chatId) {
  const box = S.typing[chatId];
  if (!box) return [];
  return Object.keys(box).filter(k => !k.startsWith('_')).map(k => box[k]);
}
function chatSubtitle(chat) {
  if (!chat) return '';
  const tn = typingNames(chat.id);
  if (tn.length) {
    return tn.length === 1 ? tn[0].split(' ')[0] + ' ' + t('typing') : t('typing_many');
  }
  if (chat.type === 'private' && chat.otherUser) {
    const u = chat.otherUser;
    if (u.online) return t('online');
    return u.lastSeen ? t('last_seen') + ' ' + fmtLastSeen(u.lastSeen) : '';
  }
  if (chat.type === 'group') return chat.membersCount + ' ' + t('members');
  if (chat.type === 'channel') return chat.membersCount + ' ' + t('subscribers');
  if (chat.type === 'saved') return t('saved_messages');
  return '';
}

function renderChatHeader() {
  const chat = currentChat();
  if (!chat) return;
  const title = chat.type === 'saved' ? t('saved_messages') : chat.title;
  const av = chat.type === 'saved' ? { color: '#7e57c2', avatar: null } : chat;
  $('#hAvatar').outerHTML = avatarHTML(title, av.color, av.avatar, 'sm', chat.type === 'private' && chat.otherUser && chat.otherUser.online).replace('class="avatar sm"', 'class="avatar sm" id="hAvatar"');
  $('#hTitle').textContent = title;
  const sub = chatSubtitle(chat);
  const hSub = $('#hSub');
  hSub.textContent = sub;
  const isOnline = chat.type === 'private' && chat.otherUser && chat.otherUser.online;
  hSub.className = 'h-sub' + (isOnline || (S.typing[chat.id] && Object.keys(S.typing[chat.id]).length) ? '' : ' muted');
  $('#backBtn').style.display = window.innerWidth <= 760 ? 'grid' : 'none';
}

/* ---------------- messages load ---------------- */
async function loadMessages(chat, before) {
  const url = `/api/chats/${chat.id}/messages?limit=60` + (before ? '&before=' + before : '');
  const r = await api(url);
  if (!before) S.messages[chat.id] = r.messages;
  else S.messages[chat.id] = r.messages.concat(S.messages[chat.id] || []);
  S.hasMore = r.hasMore;
  return r.messages;
}
async function loadMembers() {
  const chat = currentChat(); if (!chat) return;
  try {
    const r = await api('/api/chats/' + chat.id);
    S.members = r.members;
    const idx = S.chats.findIndex(c => c.id === chat.id);
    if (idx >= 0) S.chats[idx] = Object.assign(S.chats[idx], r.chat);
    if (S.infoOpen) renderInfoPanel();
  } catch (e) {}
}
async function markRead() {
  const chat = currentChat(); if (!chat) return;
  chat.unread = 0;
  const badge = $$('#chatList .chat-item').find(el => el.dataset.id === chat.id);
  if (badge) { const b = $('.badge', badge); if (b) b.remove(); }
  try { await api('/api/chats/' + chat.id + '/read', { method: 'POST' }); } catch (e) {}
}

/* ---------------- pin bar ---------------- */
function renderPinBar() {
  const chat = currentChat();
  const bar = $('#pinBar');
  if (!chat || !chat.pinnedMessageId) return bar.classList.add('hidden');
  const msgs = S.messages[chat.id] || [];
  const m = msgs.find(x => x.id === chat.pinnedMessageId);
  if (!m) return bar.classList.add('hidden');
  bar.classList.remove('hidden');
  $('#pbText').textContent = m.text || (m.kind === 'image' ? '📷 ' + t('attach_photo') : '📎 ' + t('attach_file'));
}

/* ---------------- info panel ---------------- */
function toggleInfo(force) {
  S.infoOpen = typeof force === 'boolean' ? force : !S.infoOpen;
  $('#infoPanel').classList.toggle('hidden', !S.infoOpen);
  if (S.infoOpen) renderInfoPanel();
}
function renderInfoPanel() {
  const chat = currentChat(); if (!chat) return;
  const title = chat.type === 'saved' ? t('saved_messages') : chat.title;
  const isPrivate = chat.type === 'private';
  const u = chat.otherUser;
  const status = isPrivate ? (u && u.online ? t('online') : (u && u.lastSeen ? t('last_seen') + ' ' + fmtLastSeen(u.lastSeen) : '')) : '';
  const myRole = chat.myRole;
  let html = `<button class="icon-btn ip-close" id="ipClose">${svgIcon('x')}</button>
    <div class="ip-hero">
      ${avatarHTML(title, chat.color, chat.avatar)}
      <div class="ip-name">${esc(title)}</div>
      <div class="ip-status">${esc(isPrivate ? status : (chat.type === 'channel' ? chat.membersCount + ' ' + t('subscribers') : chat.membersCount + ' ' + t('members')))}</div>
      <div class="ip-actions">
        <button class="ip-action" id="ipSearch">${svgIcon('search')}${esc(t('search_messages'))}</button>
        ${isPrivate ? `<button class="ip-action" id="ipCall">${svgIcon('phone')}${S.lang === 'ru' ? 'Звонок' : S.lang === 'en' ? 'Call' : 'Jaň'}</button>` : ''}
        <button class="ip-action" id="ipEdit">${svgIcon('pencil')}${esc(t('edit'))}</button>
      </div>
    </div>`;
  if (chat.about) html += `<div class="ip-section"><div class="ip-label">${esc(t('bio'))}</div><div class="ip-value">${esc(chat.about)}</div></div>`;
  if (chat.username) html += `<div class="ip-section"><div class="ip-label">${esc(t('channel_link'))}</div><div class="ip-value">@${esc(chat.username)}</div></div>`;
  if (isPrivate && u) {
    html += `<div class="ip-section"><div class="ip-label">@${esc(u.username)}</div><div class="ip-value">${esc(u.bio || '')}</div></div>`;
  }
  html += `<div class="ip-section"><div class="ip-label">${esc(t('members'))} — ${chat.membersCount}</div>`;
  if (S.members.length) {
    html += S.members.map(m => `<div class="ip-row" data-uid="${m.id}">
        ${avatarHTML(m.name, m.color, m.avatar, '', m.online)}
        <div class="member-line"><div class="member-name">${esc(m.name)}</div>
        <div class="member-role">${m.id === S.me.id ? esc(t('you') || 'you') : (m.role === 'owner' ? esc(t('owner')) : m.role === 'admin' ? esc(t('admin')) : '@' + esc(m.username))}</div></div>
      </div>`).join('');
  }
  html += `</div>`;
  html += `<div class="ip-section" style="display:flex;flex-direction:column;gap:8px">
      <button class="btn block" id="ipClear">${esc(t('clear_history'))}</button>
      <button class="btn block danger" id="ipDelete">${esc(chat.type === 'group' || chat.type === 'channel' ? (myRole === 'owner' ? t('delete_chat') : t('leave_chat')) : t('delete_chat'))}</button>
    </div>`;
  const panel = $('#infoPanel');
  panel.innerHTML = html;
  $('#ipClose', panel).onclick = () => toggleInfo(false);
  $('#ipSearch', panel).onclick = () => openChatSearch();
  const callBtn = $('#ipCall', panel); if (callBtn) callBtn.onclick = () => startCall(false);
  $('#ipEdit', panel).onclick = () => {
    if (chat.type === 'private' || chat.type === 'saved') return openSettings('profile');
    editChatDialog();
  };
  $('#ipClear', panel).onclick = () => confirmDialog(t('clear_chat_confirm'), async () => {
    await api('/api/chats/' + chat.id + '/clear', { method: 'POST' });
    S.messages[chat.id] = []; renderMessages(); toast(t('done'));
  });
  $('#ipDelete', panel).onclick = () => confirmDialog(t('delete_chat') + '?', async () => {
    await api('/api/chats/' + chat.id, { method: 'DELETE' });
    S.chats = S.chats.filter(c => c.id !== chat.id); S.activeId = null; showEmpty(); renderChatList();
  });
  $$('.ip-row[data-uid]', panel).forEach(row => row.onclick = async () => {
    const uid = row.dataset.uid;
    if (uid === S.me.id) return openSettings('profile');
    const r = await api('/api/chats', { method: 'POST', body: { type: 'private', userId: uid } });
    await loadChats(); toggleInfo(false); openChat(r.chat.id);
  });
}

/* ---------------- header buttons ---------------- */
function initHeader() {
  $('#backBtn').addEventListener('click', () => { $('.layout').classList.remove('chat-open'); S.activeId = null; renderChatList(); });
  $('#hBody').addEventListener('click', () => toggleInfo());
  $('#chatSearchBtn').addEventListener('click', () => openChatSearch());
  $('#callBtn').addEventListener('click', () => startCall(false));
  const vb = $('#videoBtn'); if (vb) vb.addEventListener('click', () => startCall(true));
  $('#chatMenuBtn').addEventListener('click', e => chatMenu(e.currentTarget));
  $('#unpinBtn').addEventListener('click', async () => {
    const chat = currentChat(); if (!chat) return;
    await api('/api/chats/' + chat.id + '/pin', { method: 'POST', body: { messageId: null } });
    chat.pinnedMessageId = null; renderPinBar();
  });
  $('#pinBar').addEventListener('click', e => { if (e.target.id === 'unpinBtn' || e.target.closest('#unpinBtn')) return; openChatSearch(); });
}

function chatMenu(anchor) {
  const chat = currentChat(); if (!chat) return;
  const rect = anchor.getBoundingClientRect();
  const menu = document.createElement('div');
  menu.className = 'dropdown';
  menu.style.top = (rect.bottom + 6) + 'px';
  menu.style.left = Math.max(8, rect.right - 240) + 'px';
  const items = [
    { label: t('chat_info'), icon: 'info', fn: () => toggleInfo(true) },
    { label: t('search_messages'), icon: 'search', fn: () => openChatSearch() },
    { label: t('clear_history'), icon: 'trash', fn: () => confirmDialog(t('clear_chat_confirm'), async () => { await api('/api/chats/' + chat.id + '/clear', { method: 'POST' }); S.messages[chat.id] = []; renderMessages(); }) },
    { label: chat.muted ? (S.lang === 'ru' ? 'Включить уведомления' : S.lang === 'en' ? 'Unmute' : 'Sesi aç') : (S.lang === 'ru' ? 'Без звука' : S.lang === 'en' ? 'Mute' : 'Sessiz et'), icon: 'bell', fn: () => { chat.muted = !chat.muted; renderChatList(); } },
    { label: chat.type === 'group' || chat.type === 'channel' ? (chat.myRole === 'owner' ? t('delete_chat') : t('leave_chat')) : t('delete_chat'), icon: 'x', danger: true, fn: () => confirmDialog(t('delete_chat') + '?', async () => { await api('/api/chats/' + chat.id, { method: 'DELETE' }); S.chats = S.chats.filter(c => c.id !== chat.id); showEmpty(); renderChatList(); }) }
  ];
  menu.innerHTML = items.map((it, i) => `<button class="menu-item ${it.danger ? 'danger' : ''}" data-i="${i}">${svgIcon(it.icon)}${esc(it.label)}</button>`).join('');
  document.body.appendChild(menu);
  const off = e => { if (!menu.contains(e.target)) { menu.remove(); document.removeEventListener('mousedown', off); } };
  setTimeout(() => document.addEventListener('mousedown', off), 0);
  $$('.menu-item', menu).forEach(b => b.onclick = () => { menu.remove(); items[+b.dataset.i].fn(); });
}

/* ---------------- main menu ---------------- */
function initMainMenu() {
  $('#menuBtn').addEventListener('click', e => {
    const rect = e.currentTarget.getBoundingClientRect();
    const menu = document.createElement('div');
    menu.className = 'dropdown';
    menu.style.top = (rect.bottom + 6) + 'px'; menu.style.left = rect.left + 'px';
    const items = [
      { label: t('saved_messages'), icon: 'saved', fn: () => { const c = S.chats.find(x => x.type === 'saved'); if (c) openChat(c.id); } },
      { label: t('contacts'), icon: 'users', fn: () => newChatDialog() },
      { label: t('new_group'), icon: 'users', fn: () => createChatDialog('group') },
      { label: t('new_channel'), icon: 'megaphone', fn: () => createChatDialog('channel') },
      { sep: true },
      { label: S.theme === 'dark' ? t('day_mode') : t('night_mode'), icon: S.theme === 'dark' ? 'sun' : 'moon', fn: () => { setTheme(S.theme === 'dark' ? 'light' : 'dark'); applyLang(); } },
      { label: t('settings'), icon: 'settings', fn: () => openSettings('general') },
      { sep: true },
      { label: t('logout'), icon: 'logout', danger: true, fn: () => confirmDialog(t('logout_confirm'), async () => { await api('/api/logout', { method: 'POST' }); S.me = null; S.chats = []; showAuth(); }, t('logout')) }
    ];
    menu.innerHTML = items.map((it, i) => it.sep ? '<div class="menu-sep"></div>' :
      `<button class="menu-item ${it.danger ? 'danger' : ''}" data-i="${i}">${svgIcon(it.icon)}${esc(it.label)}</button>`).join('');
    document.body.appendChild(menu);
    const off = ev => { if (!menu.contains(ev.target)) { menu.remove(); document.removeEventListener('mousedown', off); } };
    setTimeout(() => document.addEventListener('mousedown', off), 0);
    $$('.menu-item', menu).forEach(b => b.onclick = () => { menu.remove(); items[+b.dataset.i].fn(); });
  });
}

/* ---------------- new chat / group / channel ---------------- */
async function newChatDialog() {
  const r = await api('/api/contacts');
  const m = openModal({
    title: t('new_chat'),
    body: `<div class="field"><input class="input" id="ncSearch" placeholder="${esc(t('search_placeholder'))}"></div>
           <div id="ncList" style="max-height:380px;overflow-y:auto"></div>`,
    footer: `<button class="btn" id="ncGroup">${esc(t('new_group'))}</button><button class="btn" id="ncChannel">${esc(t('new_channel'))}</button>`
  });
  const render = (list) => {
    $('#ncList', m.el).innerHTML = list.length ? list.map(u => `<div class="user-pick" data-id="${u.id}">
        ${avatarHTML(u.name, u.color, u.avatar, '', u.online)}
        <div class="u-body"><div class="u-name">${esc(u.name)}</div><div class="u-sub">@${esc(u.username)}${u.online ? ' • ' + esc(t('online')) : ''}</div></div>
      </div>`).join('') : `<div class="sr-empty">${esc(t('no_results'))}</div>`;
    $$('#ncList .user-pick', m.el).forEach(el => el.onclick = async () => {
      const res = await api('/api/chats', { method: 'POST', body: { type: 'private', userId: el.dataset.id } });
      m.close(); await loadChats(); openChat(res.chat.id);
    });
  };
  render(r.contacts);
  $('#ncSearch', m.el).addEventListener('input', async e => {
    const q = e.target.value.trim();
    const res = q ? await api('/api/users/search?q=' + encodeURIComponent(q)) : await api('/api/contacts');
    render(res.users || res.contacts || []);
  });
  $('#ncGroup', m.el).onclick = () => { m.close(); createChatDialog('group'); };
  $('#ncChannel', m.el).onclick = () => { m.close(); createChatDialog('channel'); };
}

async function createChatDialog(type) {
  const contacts = (await api('/api/contacts')).contacts;
  const sel = new Set();
  const title = type === 'group' ? t('new_group') : t('new_channel');
  const m = openModal({
    title,
    body: `<div class="field"><label>${esc(type === 'group' ? t('group_name') : t('channel_name'))}</label><input class="input" id="ccTitle" autofocus></div>
      <div class="field"><label>${esc(t('description'))}</label><textarea class="input" id="ccAbout" rows="2"></textarea></div>
      ${type === 'channel' ? `<div class="field"><label>${esc(t('channel_link'))}</label><input class="input" id="ccUsername" placeholder="my_channel"></div>` : ''}
      <div class="field"><label>${esc(t('select_members'))}</label>
        <div id="ccList" style="max-height:220px;overflow-y:auto">${contacts.map(u => `<div class="user-pick" data-id="${u.id}">
          ${avatarHTML(u.name, u.color, u.avatar, 'sm', u.online)}
          <div class="u-body"><div class="u-name">${esc(u.name)}</div><div class="u-sub">@${esc(u.username)}</div></div>
          <div class="check">${svgIcon('check')}</div></div>`).join('')}</div>
      </div>`,
    footer: `<button class="btn" data-close>${esc(t('cancel'))}</button><button class="btn primary" id="ccCreate">${esc(t('create'))}</button>`
  });
  $$('#ccList .user-pick', m.el).forEach(el => el.onclick = () => {
    const id = el.dataset.id;
    if (sel.has(id)) { sel.delete(id); el.classList.remove('selected'); } else { sel.add(id); el.classList.add('selected'); }
  });
  $('#ccCreate', m.el).onclick = async () => {
    const name = $('#ccTitle', m.el).value.trim();
    if (!name) { toast(t('group_name')); return; }
    if (!sel.size) { toast(t('need_members')); return; }
    const body = { type, title: name, about: $('#ccAbout', m.el).value, memberIds: Array.from(sel) };
    const un = $('#ccUsername', m.el);
    if (un) body.username = un.value.trim();
    try {
      const r = await api('/api/chats', { method: 'POST', body });
      m.close(); await loadChats(); openChat(r.chat.id);
      toast(type === 'group' ? t('group_created') : t('channel_created'));
    } catch (e) { toast(t('err_username_taken')); }
  };
}

async function editChatDialog() {
  const chat = currentChat(); if (!chat) return;
  const m = openModal({
    title: t('chat_info'),
    body: `<div class="field"><label>${esc(chat.type === 'channel' ? t('channel_name') : t('group_name'))}</label><input class="input" id="ecTitle" value="${esc(chat.title)}"></div>
      <div class="field"><label>${esc(t('description'))}</label><textarea class="input" id="ecAbout" rows="3">${esc(chat.about || '')}</textarea></div>
      ${chat.type === 'channel' ? `<div class="field"><label>${esc(t('channel_link'))}</label><input class="input" id="ecUsername" value="${esc(chat.username || '')}"></div>` : ''}
      <button class="btn block" id="ecAdd">${svgIcon('plus')} ${esc(t('add_members'))}</button>`,
    footer: `<button class="btn" data-close>${esc(t('cancel'))}</button><button class="btn primary" id="ecSave">${esc(t('save'))}</button>`
  });
  $('#ecSave', m.el).onclick = async () => {
    const body = { title: $('#ecTitle', m.el).value, about: $('#ecAbout', m.el).value };
    const un = $('#ecUsername', m.el); if (un) body.username = un.value;
    try { const r = await api('/api/chats/' + chat.id, { method: 'PATCH', body }); Object.assign(chat, r.chat); m.close(); renderChatHeader(); renderChatList(); renderInfoPanel(); toast(t('profile_saved')); }
    catch (e) { toast(t('err_username_taken')); }
  };
  $('#ecAdd', m.el).onclick = async () => {
    const contacts = (await api('/api/contacts')).contacts;
    const already = new Set(S.members.map(x => x.id));
    const sel = new Set();
    const m2 = openModal({
      title: t('add_members'),
      body: `<div id="amList" style="max-height:380px;overflow-y:auto">${contacts.filter(u => !already.has(u.id)).map(u => `<div class="user-pick" data-id="${u.id}">
        ${avatarHTML(u.name, u.color, u.avatar, 'sm', u.online)}
        <div class="u-body"><div class="u-name">${esc(u.name)}</div><div class="u-sub">@${esc(u.username)}</div></div>
        <div class="check">${svgIcon('check')}</div></div>`).join('') || `<div class="sr-empty">${esc(t('no_results'))}</div>`}</div>`,
      footer: `<button class="btn" data-close>${esc(t('cancel'))}</button><button class="btn primary" id="amAdd">${esc(t('add_members'))}</button>`
    });
    $$('#amList .user-pick', m2.el).forEach(el => el.onclick = () => {
      const id = el.dataset.id;
      if (sel.has(id)) { sel.delete(id); el.classList.remove('selected'); } else { sel.add(id); el.classList.add('selected'); }
    });
    $('#amAdd', m2.el).onclick = async () => {
      if (!sel.size) return;
      await api('/api/chats/' + chat.id + '/members', { method: 'POST', body: { userIds: Array.from(sel) } });
      m2.close(); await loadMembers(); renderChatList();
    };
  };
}

/* ---------------- search overlay ---------------- */
let srMode = 'chat';
function openChatSearch() {
  if (!S.activeId) return;
  srMode = 'chat';
  const el = $('#searchResults');
  el.classList.remove('hidden');
  $('#srInput').placeholder = t('search_messages');
  $('#srInput').value = '';
  $('#srList').innerHTML = `<div class="sr-empty">${esc(t('search_messages'))}</div>`;
  $('#srInput').focus();
  $('#srInput').oninput = async e => {
    const q = e.target.value.trim();
    if (!q) { $('#srList').innerHTML = `<div class="sr-empty">${esc(t('search_messages'))}</div>`; return; }
    const r = await api(`/api/chats/${S.activeId}/messages?limit=50&q=` + encodeURIComponent(q));
    renderSrMessages(r.messages, q);
  };
  $('#srClose').onclick = () => { el.classList.add('hidden'); $('#searchInput').value = ''; S.search = ''; renderChatList(); };
}
function renderSrMessages(msgs, q) {
  const list = $('#srList');
  if (!msgs.length) { list.innerHTML = `<div class="sr-empty">${esc(t('no_results'))}</div>`; return; }
  list.innerHTML = `<div class="sr-section">${esc(t('search_messages'))} — ${msgs.length}</div>` + msgs.slice().reverse().map(m => {
    const name = m.sender ? m.sender.name : '';
    return `<div class="sr-item" data-mid="${m.id}">
      ${avatarHTML(name, m.sender ? m.sender.color : '#888', null, 'sm')}
      <div style="flex:1;min-width:0"><div class="sr-title">${esc(name || '')} <span style="color:var(--text-3);font-weight:400;font-size:12px">${esc(fmtDay(m.createdAt))}</span></div>
      <div class="sr-sub">${esc(m.text || '')}</div></div></div>`;
  }).join('');
  $$('#srList .sr-item').forEach(it => it.onclick = () => {
    $('#searchResults').classList.add('hidden');
    jumpToMessage(it.dataset.mid);
  });
}
function jumpToMessage(id) {
  const node = document.querySelector(`.msg-row[data-id="${id}"]`);
  if (!node) { toast(t('search_messages')); return; }
  node.scrollIntoView({ block: 'center', behavior: 'smooth' });
  node.style.transition = 'background .4s';
  node.style.background = 'rgba(51,144,236,.18)';
  setTimeout(() => { node.style.background = ''; }, 1400);
}

/* ---------------- global search input ---------------- */
function initSearch() {
  const input = $('#searchInput');
  input.addEventListener('input', () => { S.search = input.value; renderChatList(); });
  input.addEventListener('keydown', e => { if (e.key === 'Escape') { input.value = ''; S.search = ''; renderChatList(); } });
}

/* ---------------- realtime handlers ---------------- */
function onIncomingMessage(ev) {
  const chat = S.chats.find(c => c.id === ev.chatId);
  const msg = ev.message;
  if (!chat) { loadChats(); return; }
  chat.lastMessage = msg;
  chat.updatedAt = msg.createdAt;
  if (msg.senderId !== S.me.id && ev.chatId === S.activeId) {
    chat.unread = 0;
    appendMessage(msg, true);
    markRead(); playSound();
  } else if (msg.senderId !== S.me.id) {
    chat.unread = (chat.unread || 0) + 1;
    playSound();
    if (msg.kind !== 'system') notifyPreview(chat, msg);
  } else {
    if (ev.chatId === S.activeId) appendMessage(msg, true);
  }
  renderChatList();
  if (ev.chatId === S.activeId) renderChatHeader();
}
function notifyPreview(chat, msg) {
  const title = chat.type === 'saved' ? t('saved_messages') : chat.title;
  const body = msg.kind === 'image' ? '📷 ' + t('attach_photo') : msg.kind === 'file' ? '📎 ' + (msg.file ? msg.file.name : '') : (msg.text || '');
  toast(title + ': ' + body.slice(0, 60));
}
function playSound() {
  if (!S.me || !(S.me.settings ? S.me.settings.sounds : true)) return;
  try {
    const ctx = window.__ac || (window.__ac = new (window.AudioContext || window.webkitAudioContext)());
    const o = ctx.createOscillator(), g = ctx.createGain();
    o.connect(g); g.connect(ctx.destination);
    o.frequency.value = 880; o.type = 'sine';
    g.gain.setValueAtTime(0.0001, ctx.currentTime);
    g.gain.exponentialRampToValueAtTime(0.06, ctx.currentTime + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + 0.18);
    o.start(); o.stop(ctx.currentTime + 0.2);
  } catch (e) {}
}
function onPresence(ev) {
  S.chats.forEach(c => {
    if (c.type === 'private' && c.otherUser && c.otherUser.id === ev.userId) {
      c.otherUser.online = ev.online; c.otherUser.lastSeen = ev.lastSeen;
    }
  });
  renderChatList();
  if (S.activeId) renderChatHeader();
}
function onChatUpdate(ev) {
  if (S.activeId === ev.chatId && ev.chatId) loadMembers();
  loadChats().then(() => { if (S.activeId) { renderChatHeader(); renderChatList(); renderPinBar(); } });
}
function onTyping(ev) {
  S.typing[ev.chatId] = S.typing[ev.chatId] || {};
  const box = S.typing[ev.chatId];
  box[ev.userId] = ev.name;
  clearTimeout(box['_t' + ev.userId]);
  box['_t' + ev.userId] = setTimeout(() => { delete box[ev.userId]; if (ev.chatId === S.activeId) renderChatHeader(); }, 3500);
  if (ev.chatId === S.activeId) renderChatHeader();
}

/* ---------------- wire up ---------------- */
document.addEventListener('DOMContentLoaded', () => {
  initHeader();
  initMainMenu();
  initSearch();
  $('#fabNew').addEventListener('click', () => newChatDialog());
  window.addEventListener('resize', () => { if (S.activeId) renderChatHeader(); });
});
