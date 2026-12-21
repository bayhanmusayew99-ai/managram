/* ================= ManaGram — messages & composer ================= */
function linkify(text) {
  return esc(text).replace(/(https?:\/\/[^\s<]+|@[a-zA-Z0-9_]{3,}|www\.[^\s<]+)/g, (m) => {
    const url = m.startsWith('http') ? m : m.startsWith('www.') ? 'http://' + m : null;
    return url ? `<a href="${url}" target="_blank" rel="noopener">${m}</a>` : m;
  });
}
function canPostHere(chat) { return !chat || chat.canPost !== false; }

function messageHTML(m, isLast, isFirstInGroup, chatType) {
  if (m.kind === 'system') return `<div class="sys-msg">${esc(systemText(m.text))}</div>`;
  const out = m.senderId === S.me.id;
  const sender = m.sender || {};
  const showName = !out && (chatType === 'group' || chatType === 'channel' || chatType === 'saved') && m.sender;
  const meta = `<span class="meta">${m.editedAt && !m.deleted ? `<span class="edited">${esc(t('edited'))}</span> ` : ''}${fmtTime(m.createdAt)}` +
    (out ? `<svg class="ticks ${m.status === 'read' ? 'read' : ''}"><use href="#${m.status === 'read' ? 'i-checks' : 'i-check'}"/></svg>` : '') + `</span>`;
  let inner = '';
  if (m.forwardedFrom) inner += `<div class="fwd-label">${esc(t('forward'))} • ${esc(m.forwardedFrom.name)}</div>`;
  if (m.reply) inner += `<div class="reply-quote" data-reply="${m.reply.id}"><div class="rq-name">${esc(m.reply.name)}</div><div class="rq-text">${esc(m.reply.text || t('deleted_message'))}</div></div>`;
  if (showName && isFirstInGroup) inner += `<div class="sender-name" style="color:${esc(sender.color || '#3390ec')}">${esc(sender.name)}</div>`;
  if (m.deleted) {
    inner += `<div class="msg-text deleted-text">${esc(t('deleted_message'))}</div>`;
  } else if (m.kind === 'image' && m.file) {
    inner += `<img class="msg-image" src="${esc(m.file.url)}" alt="${esc(m.file.name)}" loading="lazy">`;
    if (m.text) inner += `<div class="msg-text" style="margin-top:4px">${linkify(m.text)}</div>`;
  } else if (m.kind === 'file' && m.file) {
    inner += `<div class="msg-file"><div class="file-ic">${svgIcon('file')}</div>
      <div style="min-width:0"><div class="f-name"><a href="${esc(m.file.url)}" download="${esc(m.file.name)}">${esc(m.file.name)}</a></div>
      <div class="f-size">${esc(fmtSize(m.file.size))}</div></div></div>`;
    if (m.text) inner += `<div class="msg-text" style="margin-top:4px">${linkify(m.text)}</div>`;
  } else {
    inner += `<div class="msg-text">${linkify(m.text || '')}</div>`;
  }
  inner += meta;
  inner += `<button class="msg-action" data-menu="${m.id}">${svgIcon('more')}</button>`;
  const avatar = (!out && isLast && (chatType === 'group' || chatType === 'channel'))
    ? avatarHTML(sender.name || '?', sender.color, sender.avatar, 'xs') : (!out && (chatType === 'group' || chatType === 'channel') ? '<div style="width:26px;flex:0 0 auto"></div>' : '');
  return `<div class="msg-row ${out ? 'out' : 'in'} ${isLast ? 'first' : ''}" data-id="${m.id}">
    ${avatar}
    <div class="bubble">${inner}</div>
  </div>`;
}

function renderMessages() {
  const chat = currentChat();
  if (!chat) return;
  const msgs = S.messages[chat.id] || [];
  const box = $('#messages');
  let html = '<div class="msg-spacer"></div>';
  let prev = null;
  for (let i = 0; i < msgs.length; i++) {
    const m = msgs[i];
    const next = msgs[i + 1] || null;
    const newDay = !prev || !sameDay(prev.createdAt, m.createdAt);
    if (newDay) html += `<div class="date-sep">${esc(fmtDay(m.createdAt))}</div>`;
    const isLast = !next || next.senderId !== m.senderId || next.kind === 'system' || m.kind === 'system' || (next.createdAt - m.createdAt > 5 * 60000) || !sameDay(m.createdAt, next.createdAt);
    const isFirstInGroup = !prev || prev.senderId !== m.senderId || prev.kind === 'system' || m.kind === 'system' || (m.createdAt - prev.createdAt > 5 * 60000) || newDay;
    html += messageHTML(m, isLast, isFirstInGroup, chat.type);
    prev = m;
  }
  box.innerHTML = html || `<div class="sr-empty" style="margin-top:40px">${esc(t('empty_desc'))}</div>`;
  applyWallpaper();
  box.querySelectorAll('.msg-image').forEach(img => img.addEventListener('click', () => showLightbox(img.src)));
  box.querySelectorAll('[data-menu]').forEach(btn => btn.addEventListener('click', e => { e.stopPropagation(); openMsgMenu(btn, btn.dataset.menu); }));
  box.querySelectorAll('.bubble').forEach(b => b.addEventListener('contextmenu', e => { e.preventDefault(); const row = b.closest('.msg-row'); openMsgMenu(b, row.dataset.id, e.clientX, e.clientY); }));
  box.querySelectorAll('[data-reply]').forEach(q => q.addEventListener('click', () => jumpToMessage(q.dataset.reply)));
}

function appendMessage(m, scroll) {
  const box = $('#messages');
  if (!box) return;
  const msgs = S.messages[S.activeId] = S.messages[S.activeId] || [];
  if (msgs.some(x => x.id === m.id)) return;
  const chat = currentChat();
  const placeholder = $('.sr-empty', box);
  if (placeholder) placeholder.remove();
  const wasNearBottom = box.scrollHeight - box.scrollTop - box.clientHeight < 120;
  msgs.push(m);
  const prev = msgs[msgs.length - 2];
  if (m.kind !== 'system' && (!prev || !sameDay(prev.createdAt, m.createdAt))) {
    box.insertAdjacentHTML('beforeend', `<div class="date-sep">${esc(fmtDay(m.createdAt))}</div>`);
  }
  box.insertAdjacentHTML('beforeend', messageHTML(m, true, true, chat ? chat.type : 'private'));
  const newRow = box.lastElementChild;
  if (newRow) {
    const img = newRow.querySelector('.msg-image');
    if (img) img.addEventListener('click', () => showLightbox(img.src));
    const btn = newRow.querySelector('[data-menu]');
    if (btn) btn.addEventListener('click', e => { e.stopPropagation(); openMsgMenu(btn, btn.dataset.menu); });
    const bubble = newRow.querySelector('.bubble');
    if (bubble) bubble.addEventListener('contextmenu', e => { e.preventDefault(); openMsgMenu(bubble, newRow.dataset.id, e.clientX, e.clientY); });
  }
  if (scroll && wasNearBottom) scrollToBottom(true);
  $('#scrollDown').classList.toggle('hidden', wasNearBottom);
}

function scrollToBottom(instant) {
  const box = $('#messages');
  if (!box) return;
  box.scrollTo({ top: box.scrollHeight, behavior: instant ? 'auto' : 'smooth' });
  $('#scrollDown').classList.add('hidden');
}

function showLightbox(src) {
  $('#lbImg').src = src;
  $('#lightbox').classList.remove('hidden');
}

/* ---------------- message menu ---------------- */
function openMsgMenu(anchor, msgId, x, y) {
  const chat = currentChat(); if (!chat) return;
  const m = (S.messages[chat.id] || []).find(v => v.id === msgId);
  if (!m) return;
  const own = m.senderId === S.me.id;
  const items = [
    { label: t('reply'), icon: 'reply', fn: () => startReply(m) },
    { label: t('copy'), icon: 'copy', fn: () => { copyText(m.text || ''); toast(t('copied')); } },
    { label: m.pinned ? t('unpin') : t('pin'), icon: 'pin', fn: async () => { await api('/api/chats/' + chat.id + '/pin', { method: 'POST', body: { messageId: m.pinned ? null : m.id } }); chat.pinnedMessageId = m.pinned ? null : m.id; S.messages[chat.id].forEach(v => v.pinned = v.id === chat.pinnedMessageId); renderPinBar(); } },
    { label: t('forward'), icon: 'forward', fn: () => forwardDialog(m) }
  ];
  if (own && m.kind === 'text' && !m.deleted) items.push({ label: t('edit'), icon: 'pencil', fn: () => startEdit(m) });
  if (own || chat.myRole === 'owner' || chat.myRole === 'admin') items.push({ label: t('delete'), icon: 'trash', danger: true, fn: () => confirmDialog(t('delete_message') + '?', async () => { await api('/api/messages/' + m.id, { method: 'DELETE' }); }) });
  const menu = document.createElement('div');
  menu.className = 'dropdown';
  menu.style.minWidth = '190px';
  const rect = anchor.getBoundingClientRect();
  menu.style.top = Math.min(window.innerHeight - items.length * 44 - 20, (y != null ? y : rect.bottom + 4)) + 'px';
  menu.style.left = Math.max(8, Math.min(window.innerWidth - 210, (x != null ? x : rect.left) - 120)) + 'px';
  menu.innerHTML = items.map((it, i) => `<button class="menu-item ${it.danger ? 'danger' : ''}" data-i="${i}">${svgIcon(it.icon)}${esc(it.label)}</button>`).join('');
  document.body.appendChild(menu);
  const off = e => { if (!menu.contains(e.target)) { menu.remove(); document.removeEventListener('mousedown', off); } };
  setTimeout(() => document.addEventListener('mousedown', off), 0);
  $$('.menu-item', menu).forEach(b => b.onclick = () => { menu.remove(); items[+b.dataset.i].fn(); });
}
function copyText(text) {
  if (navigator.clipboard) navigator.clipboard.writeText(text).catch(() => {});
  else { const ta = document.createElement('textarea'); ta.value = text; document.body.appendChild(ta); ta.select(); document.execCommand('copy'); ta.remove(); }
}

/* ---------------- reply / edit ---------------- */
function startReply(m) {
  S.replyTo = m; S.editing = null;
  $('#editBar').classList.add('hidden');
  $('#replyBar').classList.remove('hidden');
  $('#rbName').textContent = m.sender ? m.sender.name : '';
  $('#rbText').textContent = m.text || (m.kind === 'image' ? '📷' : '📎');
  $('#msgInput').focus();
}
function startEdit(m) {
  S.editing = m; S.replyTo = null;
  S.editBackup = $('#msgInput').value;
  $('#replyBar').classList.add('hidden');
  $('#editBar').classList.remove('hidden');
  $('#editName').textContent = t('edit');
  $('#editText').textContent = m.text;
  $('#msgInput').value = m.text;
  autoGrow(); $('#msgInput').focus();
}
function cancelReply() { S.replyTo = null; $('#replyBar').classList.add('hidden'); }
function cancelEdit() {
  S.editing = null;
  $('#editBar').classList.add('hidden');
  const back = S.editBackup || '';
  S.editBackup = '';
  $('#msgInput').value = back;
  if (S.activeId) S.drafts[S.activeId] = back;
  autoGrow();
}

/* ---------------- forward ---------------- */
async function forwardDialog(m) {
  const m2 = openModal({
    title: t('forward_to'),
    body: `<div id="fwList" style="max-height:400px;overflow-y:auto">${S.chats.filter(c => c.canPost !== false).map(c => {
      const title = c.type === 'saved' ? t('saved_messages') : c.title;
      const uname = c.otherUser && c.otherUser.username;
      const sub = c.type === 'channel' ? t('channels') : c.type === 'group' ? t('groups') : c.type === 'saved' ? esc(t('you') || '') : uname ? '@' + esc(uname) : '';
      return `<div class="user-pick" data-id="${c.id}">${avatarHTML(title, c.color, c.avatar, 'sm')}<div class="u-body"><div class="u-name">${esc(title)}</div><div class="u-sub">${sub}</div></div></div>`;
    }).join('')}</div>`
  });
  $$('#fwList .user-pick', m2.el).forEach(el => el.onclick = async () => {
    try { await api('/api/messages/' + m.id + '/forward', { method: 'POST', body: { chatIds: [el.dataset.id] } }); m2.close(); toast(t('forward_sent')); loadChats(); }
    catch (e) { toast('error'); }
  });
}

/* ---------------- realtime message events ---------------- */
function onMessageEdit(ev) {
  const list = S.messages[ev.chatId];
  if (list) { const m = list.find(x => x.id === ev.messageId); if (m) { m.text = ev.text; m.editedAt = ev.editedAt; } }
  const chat = S.chats.find(c => c.id === ev.chatId);
  if (chat && chat.lastMessage && chat.lastMessage.id === ev.messageId) { chat.lastMessage.text = ev.text; renderChatList(); }
  if (ev.chatId === S.activeId) renderMessages();
}
function onMessageDelete(ev) {
  const list = S.messages[ev.chatId];
  if (list) { const m = list.find(x => x.id === ev.messageId); if (m) { m.deleted = true; m.text = ''; m.file = null; m.kind = 'deleted'; } }
  if (ev.chatId === S.activeId) renderMessages();
  renderChatList();
}
function onReadReceipt(ev) {
  if (ev.chatId !== S.activeId) return;
  const list = S.messages[ev.chatId] || [];
  let changed = false;
  list.forEach(m => { if (m.senderId === S.me.id && m.status !== 'read' && ev.at >= m.createdAt) { m.status = 'read'; changed = true; } });
  if (!changed) return;
  const box = $('#messages');
  const st = box.scrollTop;
  renderMessages();
  box.scrollTop = st;
}

/* ---------------- composer ---------------- */
function autoGrow() {
  const ta = $('#msgInput');
  ta.style.height = 'auto';
  ta.style.height = Math.min(140, ta.scrollHeight) + 'px';
}
function updateComposerForChat() {
  const chat = currentChat();
  const allowed = canPostHere(chat);
  const input = $('#msgInput'), send = $('#sendBtn');
  input.disabled = !allowed;
  input.placeholder = allowed ? t('msg_placeholder') : t('read_only');
  send.style.opacity = allowed ? '1' : '.45';
  send.style.pointerEvents = allowed ? 'auto' : 'none';
}

let typingTimer = null;
let lastTypingSent = 0;
function emitTyping() {
  const chat = currentChat(); if (!chat) return;
  const now = Date.now();
  if (now - lastTypingSent < 2500) return;
  lastTypingSent = now;
  api('/api/chats/' + chat.id + '/typing', { method: 'POST' }).catch(() => {});
}

async function sendMessage() {
  const chat = currentChat(); if (!chat || !canPostHere(chat)) return;
  const input = $('#msgInput');
  const text = input.value.trim();
  if (!text) return;
  if (S.editing) {
    const m = S.editing;
    try {
      await api('/api/messages/' + m.id, { method: 'PATCH', body: { text } });
      m.text = text; m.editedAt = Date.now();
      cancelEdit(); renderMessages(); scrollToBottom(true);
    } catch (e) { toast('error'); }
    return;
  }
  const replyTo = S.replyTo ? S.replyTo.id : null;
  input.value = ''; autoGrow();
  S.drafts[chat.id] = '';
  cancelReply();
  try {
    const r = await api('/api/chats/' + chat.id + '/messages', { method: 'POST', body: { text, replyTo } });
    appendMessage(r.message, true);
    scrollToBottom(true);
    const c = S.chats.find(x => x.id === chat.id);
    if (c) { c.lastMessage = r.message; c.updatedAt = r.message.createdAt; renderChatList(); }
  } catch (e) { input.value = text; toast('error'); }
}

const EMOJIS = ('😀 😃 😄 😁 😆 😅 😂 🤣 😊 😇 🙂 😉 😍 🥰 😘 😗 😙 😚 😋 😛 😜 🤪 😝 🤗 🤭 🤔 🤨 😐 😑 😶 🙄 😏 😣 😥 😮 🤐 😯 😪 😫 😴 😌 😛 😕 🙁 😖 😞 😟 😤 😢 😭 😦 😨 😩 🤯 😬 😰 😱 😳 🤪 😵 😡 😠 🤬 😷 🤒 🤕 🤢 🤮 🤧 😇 🥳 🥺 🤠 🤡 🤖 💀 👻 👽 👾 🙈 🙉 🙊 💋 💌 💘 💝 💖 💗 💓 💞 💕 💔 ❤️ 🧡 💛 💚 💙 💜 🖤 🤍 💯 💢 💥 💫 💦 💨 🕳 💬 💭 🗯 👋 🤚 🖐 ✋ 🖖 👌 🤏 ✌️ 🤞 🤟 🤘 🤙 👈 👉 👆 👇 ☝️ 👍 👎 ✊ 👊 🤛 🤜 👏 🙌 👐 🤲 🤝 🙏 ✍️ 💅 💪 🦵 🦶 👂 👃 🧠 👀 👁 👄 🌞 🌝 🌚 🌍 🌎 🌏 🌕 🌙 ⭐ 🌟 ✨ ⚡ 🔥 💧 🌈 ☀️ ⛅ ☁️ 🌧 ⛈ ❄️ ☃️ 🌊 🎉 🎊 🎈 🎁 🎂 🍰 🍻 🍺 🥂 🍷 🍸 🍹 🍾 ☕ 🍵 🍎 🍌 🍇 🍓 🍒 🍑 🍍 🥝 🍅 🥑 🌽 🍞 🧀 🍗 🍔 🍟 🍕 🌭 🍿 🍩 🍪 ⚽ 🏀 🏈 🎾 🏐 🎱 🏓 🏸 🥊 🎯 🎮 🎲 🎸 🎹 🎤 🎧 🎬 📷 📸 📱 💻 ⌨️ 🖥 🖨 🖱 💾 💿 📀 📼 📞 📟 📠 📺 📻 ⏰ ⌚ ⏳ 🔋 🔌 💡 🔦 🕯 🗑 🛢 💰 💳 💎 🔧 🔨 ⚒ 🛠 ⛏ 🔩 ⚙️ ⛓ 🔫 💣 🔪 🗡 🛡 🚬 ⚰️ ⚱️ 🏺 🔮 📿 🧿 💈 ⚗️ 🔭 🔬 🕳 💊 💉 🌡 🚽 🚿 🛁 🛀 🧴 🧷 🧹 🧺 🧻 🧼 🧽 🚪 🛏 🛋 🪑 🚽 🧸 🎈 🎏 🎀 🎁 🎗 🎟 🎫 🎖 🏆 🏅 🥇 🥈 🥉 ⚽ 🏀 🏈 ⚾ 🎾 🏐 🏉 🎱 🏓 🏸 🥅 🏒 🏑 🥍 🏏 ⛳ 🏹 🎣 🥊 🥋 🎽 ⛸ 🥌 🛷 🛹 🥌 🎿 ⛷ 🏂 🏋️ 🤼 🤸 ⛹️ 🤺 🤾 🏌️ 🏇 🧘 🏄 🏊 🤽 🚣 🧗 🚵 🚴 🏆 🥇')
  .split(/\s+/).filter(Boolean);

function toggleEmojiPanel() {
  let panel = $('.emoji-panel');
  if (panel) { panel.remove(); return; }
  panel = document.createElement('div');
  panel.className = 'emoji-panel';
  panel.innerHTML = EMOJIS.map(e => `<button type="button">${e}</button>`).join('');
  $('#composer').appendChild(panel);
  $$('button', panel).forEach(b => b.addEventListener('click', () => {
    const ta = $('#msgInput');
    ta.value += b.textContent;
    autoGrow(); ta.focus();
  }));
  const off = ev => { if (!panel.contains(ev.target) && ev.target.id !== 'emojiBtn' && !ev.target.closest('#emojiBtn')) { panel.remove(); document.removeEventListener('mousedown', off); } };
  setTimeout(() => document.addEventListener('mousedown', off), 0);
}

function attachMenu(anchor) {
  const rect = anchor.getBoundingClientRect();
  const menu = document.createElement('div');
  menu.className = 'dropdown';
  menu.style.minWidth = '200px';
  menu.style.top = Math.min(window.innerHeight - 130, rect.top - 10) + 'px';
  menu.style.left = rect.left + 'px';
  menu.innerHTML = `<button class="menu-item" data-k="photo">${svgIcon('image')}${esc(t('attach_photo'))}</button>
    <button class="menu-item" data-k="file">${svgIcon('file')}${esc(t('attach_file'))}</button>`;
  document.body.appendChild(menu);
  const off = e => { if (!menu.contains(e.target)) { menu.remove(); document.removeEventListener('mousedown', off); } };
  setTimeout(() => document.addEventListener('mousedown', off), 0);
  $$('.menu-item', menu).forEach(b => b.onclick = () => { menu.remove(); pickFile(b.dataset.k === 'photo'); });
}
function pickFile(imagesOnly) {
  const input = document.createElement('input');
  input.type = 'file';
  if (imagesOnly) input.accept = 'image/*';
  input.onchange = () => { const f = input.files[0]; if (f) uploadAndSend(f); };
  input.click();
}
function fileToDataURL(file) {
  return new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(r.result); r.onerror = rej; r.readAsDataURL(file); });
}
async function uploadAndSend(file) {
  const chat = currentChat(); if (!chat) return;
  if (file.size > 20 * 1024 * 1024) { toast('Max 20 MB'); return; }
  toast(t('uploading'));
  try {
    const data = await fileToDataURL(file);
    const up = await api('/api/upload', { method: 'POST', body: { name: file.name, mime: file.type, data } });
    const kind = (file.type || '').startsWith('image/') ? 'image' : 'file';
    const r = await api('/api/chats/' + chat.id + '/messages', { method: 'POST', body: { text: '', file: up, kind, replyTo: S.replyTo ? S.replyTo.id : null } });
    cancelReply();
    appendMessage(r.message, true);
    scrollToBottom(true);
    if (!S.infoOpen) toast(t('done'));
  } catch (e) { toast('error'); }
}

/* ---------------- init ---------------- */
document.addEventListener('DOMContentLoaded', () => {
  const input = $('#msgInput');

  input.addEventListener('input', () => {
    autoGrow();
    if (S.activeId && !S.editing) S.drafts[S.activeId] = input.value;
    emitTyping();
  });
  input.addEventListener('keydown', e => {
    if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); sendMessage(); }
    if (e.key === 'Escape') { if (S.editing) cancelEdit(); else if (S.replyTo) cancelReply(); }
  });
  $('#sendBtn').addEventListener('click', sendMessage);
  $('#attachBtn').addEventListener('click', e => attachMenu(e.currentTarget));
  $('#emojiBtn').addEventListener('click', toggleEmojiPanel);
  $('#rbClose').addEventListener('click', cancelReply);
  $('#editClose').addEventListener('click', cancelEdit);

  const box = $('#messages');
  box.addEventListener('scroll', async () => {
    const nearBottom = box.scrollHeight - box.scrollTop - box.clientHeight < 150;
    $('#scrollDown').classList.toggle('hidden', nearBottom);
    if (box.scrollTop < 40 && S.hasMore && S.activeId) {
      const msgs = S.messages[S.activeId] || [];
      if (!msgs.length) return;
      const chat = currentChat();
      const oldest = msgs[0].createdAt;
      S.hasMore = false;
      const prevHeight = box.scrollHeight;
      await loadMessages(chat, oldest);
      renderMessages();
      box.scrollTop = box.scrollHeight - prevHeight;
    }
  });
  $('#scrollDown').addEventListener('click', () => scrollToBottom());
  document.addEventListener('paste', e => {
    if (!S.activeId) return;
    const item = Array.from(e.clipboardData ? e.clipboardData.items : []).find(i => i.type.startsWith('image/'));
    if (item) { const f = item.getAsFile(); if (f) uploadAndSend(f); }
  });
});
