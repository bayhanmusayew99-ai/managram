'use strict';
/**
 * ManaGram — Telegram-like messenger (full stack, zero dependencies)
 * Node.js 18+ only. Data stored in ./data/data.json, uploads in ./data/uploads
 */
const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const PORT = Number(process.env.PORT || 5173);
const ROOT = __dirname;
const PUBLIC_DIR = path.join(ROOT, 'public');
const DATA_DIR = path.join(ROOT, 'data');
const UPLOAD_DIR = path.join(DATA_DIR, 'uploads');
const DATA_FILE = path.join(DATA_DIR, 'data.json');

fs.mkdirSync(UPLOAD_DIR, { recursive: true });

/* ---------------------------------------------------------------- storage */
let db = { users: [], chats: [], messages: [], sessions: {}, counter: 1 };
if (fs.existsSync(DATA_FILE)) {
  try { db = Object.assign(db, JSON.parse(fs.readFileSync(DATA_FILE, 'utf8'))); } catch (e) { console.error('data.json broken, starting fresh', e.message); }
}
let saveTimer = null;
function save() {
  if (saveTimer) return;
  saveTimer = setTimeout(() => {
    saveTimer = null;
    const tmp = DATA_FILE + '.tmp';
    try { fs.writeFileSync(tmp, JSON.stringify(db)); fs.renameSync(tmp, DATA_FILE); } catch (e) { console.error('save failed', e.message); }
  }, 120);
}
function nextId() { db.counter = (db.counter || 1) + 1; return Date.now().toString(36) + '_' + db.counter.toString(36) + crypto.randomBytes(2).toString('hex'); }

/* ---------------------------------------------------------------- helpers */
const now = () => Date.now();
function hashPass(pass, salt) { return crypto.scryptSync(pass, salt, 32).toString('hex'); }
function makeSalt() { return crypto.randomBytes(12).toString('hex'); }
function avatarColor(seed) {
  const palette = ['#e17076', '#7bc862', '#e5ca77', '#65aadd', '#a695e7', '#ee7aae', '#6ec9cb', '#faa774'];
  let h = 0; for (const ch of String(seed)) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return palette[h % palette.length];
}
function pubUser(u) {
  if (!u) return null;
  return { id: u.id, username: u.username, name: u.name, bio: u.bio || '', avatar: u.avatar || null, color: u.color,
    online: !!u.online, lastSeen: u.lastSeen || 0, lang: u.lang || 'tk', theme: u.theme || 'dark', createdAt: u.createdAt };
}
function meProfile(u) {
  return Object.assign(pubUser(u), {
    contacts: u.contacts || [], settings: u.settings || {}, phone: u.phone || '', username: u.username
  });
}
function findUser(id) { return db.users.find(u => u.id === id); }
function findChat(id) { return db.chats.find(c => c.id === id); }
function isMember(chat, id) { return !!chat && chat.members.some(m => m.id === id); }
function memberIds(chat) { return chat.members.map(m => m.id); }
function roleOf(chat, id) { const m = chat.members.find(x => x.id === id); return m ? m.role : null; }
function canPost(chat, id) {
  const role = roleOf(chat, id);
  if (!role) return false;
  if (chat.type === 'channel') return role === 'owner' || role === 'admin';
  return true;
}
function lastMessage(chatId) {
  for (let i = db.messages.length - 1; i >= 0; i--) {
    const m = db.messages[i];
    if (m.chatId === chatId) return m;
  }
  return null;
}
function chatTitle(chat, meId) {
  if (chat.type === 'private') {
    const other = chat.members.find(m => m.id !== meId);
    const u = other ? findUser(other.id) : null;
    return u ? u.name : 'Deleted account';
  }
  return chat.title || 'Chat';
}
function chatAvatar(chat, meId) {
  if (chat.type === 'private') {
    const other = chat.members.find(m => m.id !== meId);
    const u = other ? findUser(other.id) : null;
    return u ? { avatar: u.avatar, color: u.color, name: u.name } : { avatar: null, color: '#999', name: '?' };
  }
  return { avatar: chat.avatar || null, color: chat.color || avatarColor(chat.id), name: chat.title || 'C' };
}
function chatForUser(chat, me) {
  const last = lastMessage(chat.id);
  const readAt = (chat.reads && chat.reads[me.id]) || 0;
  let unread = 0;
  for (let i = db.messages.length - 1; i >= 0; i--) {
    const m = db.messages[i];
    if (m.chatId !== chat.id) continue;
    if (m.createdAt <= readAt) break;
    if (m.senderId !== me.id && !m.deleted) unread++;
  }
  let otherUser = null;
  if (chat.type === 'private') {
    const o = chat.members.find(m => m.id !== me.id);
    otherUser = o ? pubUser(findUser(o.id)) : null;
  }
  const av = chatAvatar(chat, me.id);
  return {
    id: chat.id, type: chat.type, title: chat.type === 'saved' ? null : chatTitle(chat, me.id),
    about: chat.about || '', username: chat.username || null,
    avatar: av.avatar, color: av.color, unread, pinnedMessageId: chat.pinnedMessageId || null,
    membersCount: chat.members.length, myRole: roleOf(chat, me.id), otherUser,
    muted: !!(chat.muted && chat.muted[me.id]),
    canPost: canPost(chat, me.id),
    lastMessage: last ? messageFor(last, me) : null,
    updatedAt: last ? last.createdAt : chat.createdAt
  };
}
function messageFor(m, me) {
  const sender = m.senderId ? findUser(m.senderId) : null;
  const chat = findChat(m.chatId);
  let status = 'sent';
  if (chat && chat.type === 'private') {
    const other = chat.members.find(x => x.id !== me.id);
    const otherRead = (chat.reads && other && chat.reads[other.id]) || 0;
    status = otherRead >= m.createdAt ? 'read' : 'sent';
  } else if (chat) {
    status = 'sent';
  }
  let reply = null;
  if (m.replyTo) {
    const r = db.messages.find(x => x.id === m.replyTo);
    if (r) { const ru = r.senderId ? findUser(r.senderId) : null; reply = { id: r.id, text: r.deleted ? '' : (r.text || (r.kind === 'image' ? '📷 Photo' : r.kind === 'file' ? '📎 File' : '')), name: ru ? ru.name : '' }; }
  }
  return {
    id: m.id, chatId: m.chatId, senderId: m.senderId, text: m.deleted ? '' : m.text,
    kind: m.kind || 'text', file: m.file || null, createdAt: m.createdAt, editedAt: m.editedAt || null,
    deleted: !!m.deleted, system: !!m.system, pinned: !!m.pinned, reply, status,
    sender: sender ? { id: sender.id, name: sender.name, color: sender.color, avatar: sender.avatar } : null,
    forwardedFrom: m.forwardedFrom ? { id: m.forwardedFrom.id, name: m.forwardedFrom.name } : null
  };
}

/* ------------------------------------------------------------------- SSE */
const streams = new Map(); // userId -> Set(res)
function pushTo(userId, payload) {
  const set = streams.get(userId);
  if (!set) return;
  const data = 'data: ' + JSON.stringify(payload) + '\n\n';
  for (const res of set) { try { res.write(data); } catch (e) { /* ignore */ } }
}
function pushChat(chat, payload, exceptId) {
  for (const m of chat.members) if (m.id !== exceptId) pushTo(m.id, payload);
}
function setOnline(userId, online) {
  const u = findUser(userId); if (!u) return;
  u.online = online; u.lastSeen = now(); save();
  const peers = new Set();
  for (const c of db.chats) {
    if (c.members.some(m => m.id === userId)) for (const m of c.members) if (m.id !== userId) peers.add(m.id);
  }
  for (const p of peers) pushTo(p, { type: 'presence', userId, online, lastSeen: u.lastSeen });
  pushTo(userId, { type: 'presence', userId, online, lastSeen: u.lastSeen });
}

/* --------------------------------------------------------------- helpers2 */
function parseCookies(req) {
  const out = {};
  const raw = req.headers.cookie || '';
  raw.split(';').forEach(p => { const i = p.indexOf('='); if (i > 0) out[p.slice(0, i).trim()] = decodeURIComponent(p.slice(i + 1).trim()); });
  return out;
}
function authUser(req) {
  // Authorization hasaby (Bearer) ileri tutulýar — bir brauzerde birnäçe hasap açmak üçin
  let token = '';
  const h = req.headers.authorization || '';
  if (h.startsWith('Bearer ')) token = h.slice(7).trim();
  if (!token && req.url) { try { token = new URL(req.url, 'http://x').searchParams.get('token') || ''; } catch (e) {} }
  if (!token) token = parseCookies(req).mg_token || '';
  if (!token) return null;
  const s = db.sessions[token];
  if (!s) return null;
  return findUser(s.userId);
}
function json(res, code, obj) {
  const body = JSON.stringify(obj);
  res.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  res.end(body);
}
function readBody(req, limit = 30 * 1024 * 1024) {
  return new Promise((resolve, reject) => {
    let size = 0; const chunks = [];
    req.on('data', c => { size += c.length; if (size > limit) { reject(new Error('too large')); req.destroy(); } else chunks.push(c); });
    req.on('end', () => {
      if (!chunks.length) return resolve({});
      try { resolve(JSON.parse(Buffer.concat(chunks).toString('utf8'))); } catch (e) { reject(new Error('bad json')); }
    });
    req.on('error', reject);
  });
}
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.gif': 'image/gif', '.webp': 'image/webp', '.ico': 'image/x-icon', '.woff2': 'font/woff2', '.mp3': 'audio/mpeg', '.ogg': 'audio/ogg', '.webm': 'video/webm', '.mp4': 'video/mp4', '.pdf': 'application/pdf', '.txt': 'text/plain; charset=utf-8' };
/* gzip — pes internetler üçin (statik faýllar ~4 esse kiçelýär) */
const zlib = require('zlib');
const gzCache = new Map(); // filePath -> { mtimeMs, size, buf }
const GZ_EXT = new Set(['.html', '.js', '.css', '.json', '.svg', '.txt']);

function gzipBuffer(filePath, stat) {
  const hit = gzCache.get(filePath);
  if (hit && hit.mtimeMs === stat.mtimeMs && hit.size === stat.size) return hit.buf;
  const raw = fs.readFileSync(filePath);
  const buf = zlib.gzipSync(raw, { level: 9 });
  gzCache.set(filePath, { mtimeMs: stat.mtimeMs, size: stat.size, buf });
  if (gzCache.size > 60) gzCache.delete(gzCache.keys().next().value);
  return buf;
}

function serveFile(res, filePath, req) {
  fs.stat(filePath, (err, st) => {
    if (err || !st.isFile()) { res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' }); return res.end('404 Not Found'); }
    const ext = path.extname(filePath).toLowerCase();
    // wersiýa belgisi (?v=NN) bar bolsa — uzak wagt keşle (täzeden açylanda 0 ýüklemek)
    const versioned = req && /[?&]v=\d+/.test(String(req.url || ''));
    const noCache = ['.html', '.js', '.css'].includes(ext) && !versioned;
    const acceptsGzip = req && /\bgzip\b/.test(String((req.headers && req.headers['accept-encoding']) || ''));
    const headers = {
      'Content-Type': MIME[ext] || 'application/octet-stream',
      'Cache-Control': noCache ? 'no-store' : (versioned ? 'public, max-age=31536000, immutable' : 'public, max-age=3600'),
      'X-Content-Type-Options': 'nosniff',
      Vary: 'Accept-Encoding'
    };
    if (acceptsGzip && GZ_EXT.has(ext) && st.size > 512) {
      try {
        const buf = gzipBuffer(filePath, st);
        headers['Content-Encoding'] = 'gzip';
        headers['Content-Length'] = buf.length;
        res.writeHead(200, headers);
        return res.end(buf);
      } catch (e) { /* gzip şowsuz — doly faýl iberilýär */ }
    }
    headers['Content-Length'] = st.size;
    res.writeHead(200, headers);
    fs.createReadStream(filePath).pipe(res);
  });
}

/* ------------------------------------------------------------------ seed */
function seed() {
  if (db.users.length) return;
  const mk = (username, name, lang) => {
    const salt = makeSalt();
    const u = {
      id: nextId(), username, usernameLower: username.toLowerCase(), name, salt,
      hash: hashPass('123456', salt), bio: '', avatar: null, color: avatarColor(username),
      lang: lang || 'tk', theme: 'dark', createdAt: now(), lastSeen: now() - 3600e3, online: false,
      contacts: [], blocked: [], settings: { notifications: true, sounds: true, readReceipts: true, lastSeenVisible: true }
    };
    db.users.push(u);
    return u;
  };
  const aman = mk('aman', 'Aman Berdiýew', 'tk');
  const merdan = mk('merdan', 'Merdan Orazow', 'tk');
  const aynabat = mk('aynabat', 'Aýnabat Hallyýewa', 'tk');
  const berk = mk('berk', 'Berk Saryýew', 'tk');
  const elena = mk('elena', 'Elena Ivanova', 'ru');
  const john = mk('john', 'John Smith', 'en');
  const all = [aman, merdan, aynabat, berk, elena, john];
  aman.contacts = [merdan.id, aynabat.id, berk.id, elena.id, john.id];
  merdan.contacts = [aman.id, aynabat.id, berk.id];
  aynabat.contacts = [aman.id, merdan.id];
  berk.contacts = [aman.id, merdan.id];
  elena.contacts = [aman.id];
  john.contacts = [aman.id];

  const mkChat = (type, title, ownerId, members, extra) => {
    const chat = Object.assign({
      id: nextId(), type, title: title || null, about: '', avatar: null, color: avatarColor(title || 'x'),
      ownerId: ownerId || null, createdAt: now() - 86400e3 * 3, members: [], reads: {}, muted: {}, username: null
    }, extra || {});
    chat.members = members.map((m, i) => ({ id: m.id, role: m.role || (i === 0 ? 'owner' : 'member'), joinedAt: now() - 86400e3 * 3 }));
    db.chats.push(chat);
    return chat;
  };
  const say = (chat, user, text, minsAgo) => {
    db.messages.push({ id: nextId(), chatId: chat.id, senderId: user ? user.id : null, text, kind: 'text', createdAt: now() - minsAgo * 60000, readBy: [], deleted: false, pinned: false });
  };

  const savedA = mkChat('saved', null, aman.id, [aman]);
  mkChat('saved', null, merdan.id, [merdan]);
  mkChat('saved', null, aynabat.id, [aynabat]);

  const p1 = mkChat('private', null, null, [aman, merdan]);
  say(p1, merdan, 'Salam Aman! Täze platforma gowy görünýär 👍', 220);
  say(p1, aman, 'Salam! Sag bol, ýene birnäçe funksiýa goşýarys.', 215);
  say(p1, merdan, 'Onlaýn ýagdaý we okalan bellikleri işleýärmi?', 60);

  const p2 = mkChat('private', null, null, [aman, aynabat]);
  say(p2, aynabat, 'Aman, duşuşyk haýsy wagtda?', 500);
  say(p2, aman, 'Sagat 15:00-da bolsun.', 480);
  say(p2, aynabat, 'Bolýar, sag bol!', 470);

  const p3 = mkChat('private', null, null, [aman, elena]);
  say(p3, elena, 'Привет! Как дела?', 900);

  const g1 = mkChat('group', 'Türkmen Toplumy', aman.id, [aman, merdan, aynabat, berk], { about: 'Berkutly jemgyýet — gündelik habarlar we pikir alyşma.' });
  g1.members[0].role = 'owner';
  say(g1, aman, 'Topara hoş geldiňiz! Bu ýerde gündelik habarlary paýlaşarys.', 1400);
  say(g1, berk, 'Salamlar! Men hem goşuldym 🎉', 1300);
  say(g1, aynabat, 'Şu gün sagat 19:00-da onlaýn duşuşyk bolar.', 300);

  const g2 = mkChat('group', 'Usta Topary', merdan.id, [merdan, aman, berk], { about: 'Iş we taslama barada.' });
  say(g2, merdan, 'Taslamanyň täze wersiýasy taýýar.', 700);

  const ch1 = mkChat('channel', 'ManaGram Habarlary', aman.id, [aman, merdan, aynabat, berk, elena, john], { about: 'Platformanyň resmi kanaly. Täzelikler we täzelenmeler.', username: 'managram_news' });
  say(ch1, aman, '🚀 ManaGram 1.0 işe başlady! Ähli funksiýalar taýýar.', 2000);
  say(ch1, aman, '📌 Täze: toparlar, kanallar, faýl ibermek we 3 dilli interfeýs.', 1000);

  const ch2 = mkChat('channel', 'Sport Habarlary', merdan.id, [merdan, aman], { about: 'Sport dünýäsinden iň soňky habarlar.', username: 'sport_tm' });
  say(ch2, merdan, '⚽ Ýygyryş: "Altyn Asyr" 2:1 hasaby bilen ýeňiş gazandy.', 800);

  // seed some read state so unread badges look sane
  p1.reads[aman.id] = now() - 200 * 60000;
  g1.reads[aman.id] = now() - 400 * 60000;
  ch1.reads[aman.id] = now() - 300 * 60000;
  save();
  console.log('seeded demo data: login aman / 123456 (also merdan, aynabat, berk, elena, john)');
}

/* ------------------------------------------------------------------ API */
const routes = [];
function route(method, pattern, handler, opts) {
  const keys = [];
  const re = new RegExp('^' + pattern.replace(/:[a-zA-Z]+/g, m => { keys.push(m.slice(1)); return '([^/]+)'; }) + '$');
  routes.push({ method, re, keys, handler, opts: opts || {} });
}

/* ---- auth ---- */
route('POST', '/api/register', async (req, res, me, body) => {
  const username = String(body.username || '').trim();
  const name = String(body.name || '').trim();
  const password = String(body.password || '');
  if (!/^[a-zA-Z0-9_]{3,20}$/.test(username)) return json(res, 400, { error: 'username_invalid' });
  if (name.length < 1) return json(res, 400, { error: 'name_invalid' });
  if (password.length < 4) return json(res, 400, { error: 'password_short' });
  if (db.users.some(u => u.usernameLower === username.toLowerCase())) return json(res, 409, { error: 'username_taken' });
  const salt = makeSalt();
  const u = {
    id: nextId(), username, usernameLower: username.toLowerCase(), name, salt, hash: hashPass(password, salt),
    bio: '', avatar: null, color: avatarColor(username), lang: body.lang || 'tk', theme: body.theme || 'dark',
    createdAt: now(), lastSeen: now(), online: true, contacts: [], blocked: [], phone: '',
    settings: { notifications: true, sounds: true, readReceipts: true, lastSeenVisible: true }
  };
  db.users.push(u);
  const chat = { id: nextId(), type: 'saved', title: null, about: '', avatar: null, color: avatarColor(u.username), ownerId: u.id, createdAt: now(), members: [{ id: u.id, role: 'owner', joinedAt: now() }], reads: {}, muted: {}, username: null };
  db.chats.push(chat);
  const token = crypto.randomBytes(24).toString('hex');
  db.sessions[token] = { userId: u.id, createdAt: now(), ua: req.headers['user-agent'] || '', ip: req.socket.remoteAddress || '' };
  // auto-add every existing user as contact is NOT done — new user starts empty
  save();
  res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8', 'Set-Cookie': `mg_token=${token}; Path=/; HttpOnly; SameSite=Lax; Max-Age=31536000` });
  res.end(JSON.stringify({ token, user: meProfile(u) }));
});

route('POST', '/api/login', async (req, res, me, body) => {
  const username = String(body.username || '').trim().toLowerCase();
  const password = String(body.password || '');
  const u = db.users.find(x => x.usernameLower === username);
  if (!u || hashPass(password, u.salt) !== u.hash) return json(res, 401, { error: 'bad_credentials' });
  const token = crypto.randomBytes(24).toString('hex');
  db.sessions[token] = { userId: u.id, createdAt: now(), ua: req.headers['user-agent'] || '', ip: req.socket.remoteAddress || '' };
  u.online = true; u.lastSeen = now();
  save();
  res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8', 'Set-Cookie': `mg_token=${token}; Path=/; HttpOnly; SameSite=Lax; Max-Age=31536000` });
  res.end(JSON.stringify({ token, user: meProfile(u) }));
  setTimeout(() => setOnline(u.id, true), 50);
});

route('POST', '/api/logout', async (req, res, me) => {
  const cookies = parseCookies(req);
  if (cookies.mg_token) delete db.sessions[cookies.mg_token];
  save();
  res.writeHead(200, { 'Content-Type': 'application/json', 'Set-Cookie': 'mg_token=; Path=/; Max-Age=0' });
  res.end(JSON.stringify({ ok: true }));
});

route('GET', '/api/me', async (req, res, me) => json(res, 200, { user: meProfile(me), sessions: mySessions(me) }));

route('PATCH', '/api/me', async (req, res, me, body) => {
  if (typeof body.name === 'string' && body.name.trim()) me.name = body.name.trim().slice(0, 60);
  if (typeof body.bio === 'string') me.bio = body.bio.slice(0, 200);
  if (typeof body.phone === 'string') me.phone = body.phone.slice(0, 30);
  if (typeof body.lang === 'string' && ['tk', 'en', 'ru'].includes(body.lang)) me.lang = body.lang;
  if (typeof body.theme === 'string' && ['dark', 'light'].includes(body.theme)) me.theme = body.theme;
  if (typeof body.avatar !== 'undefined') me.avatar = body.avatar || null;
  if (body.settings && typeof body.settings === 'object') me.settings = Object.assign({}, me.settings, body.settings);
  if (body.username) {
    const un = String(body.username).trim();
    if (!/^[a-zA-Z0-9_]{3,20}$/.test(un)) return json(res, 400, { error: 'username_invalid' });
    if (db.users.some(u => u.id !== me.id && u.usernameLower === un.toLowerCase())) return json(res, 409, { error: 'username_taken' });
    me.username = un; me.usernameLower = un.toLowerCase();
  }
  save();
  json(res, 200, { user: meProfile(me) });
});

route('DELETE', '/api/me', async (req, res, me) => {
  for (const c of db.chats) c.members = c.members.filter(m => m.id !== me.id);
  db.chats = db.chats.filter(c => c.members.length > 0 || c.type === 'saved');
  db.messages = db.messages.filter(m => { const c = findChat(m.chatId); return !!c; });
  db.users = db.users.filter(u => u.id !== me.id);
  for (const t of Object.keys(db.sessions)) if (db.sessions[t].userId === me.id) delete db.sessions[t];
  save();
  res.writeHead(200, { 'Content-Type': 'application/json', 'Set-Cookie': 'mg_token=; Path=/; Max-Age=0' });
  res.end(JSON.stringify({ ok: true }));
});

function mySessions(me) {
  return Object.entries(db.sessions).filter(([, s]) => s.userId === me.id)
    .map(([t, s]) => ({ token: t.slice(0, 6) + '…', createdAt: s.createdAt, ua: s.ua })).slice(-10);
}

/* ---- users / contacts ---- */
route('GET', '/api/users/search', async (req, res, me, body, params, query) => {
  const q = String(query.get('q') || '').trim().toLowerCase();
  let list = db.users.filter(u => u.id !== me.id && !(me.blocked || []).includes(u.id));
  if (q) list = list.filter(u => u.name.toLowerCase().includes(q) || u.usernameLower.includes(q));
  json(res, 200, { users: list.slice(0, 30).map(u => Object.assign(pubUser(u), { isContact: (me.contacts || []).includes(u.id) })) });
});

route('GET', '/api/contacts', async (req, res, me) => {
  const list = (me.contacts || []).map(findUser).filter(Boolean).map(pubUser);
  json(res, 200, { contacts: list });
});

route('POST', '/api/contacts', async (req, res, me, body) => {
  const u = findUser(body.userId);
  if (!u || u.id === me.id) return json(res, 404, { error: 'not_found' });
  me.contacts = me.contacts || [];
  if (!me.contacts.includes(u.id)) me.contacts.push(u.id);
  save();
  json(res, 200, { contacts: me.contacts.map(findUser).filter(Boolean).map(pubUser) });
});

route('DELETE', '/api/contacts/:id', async (req, res, me, body, params) => {
  me.contacts = (me.contacts || []).filter(id => id !== params.id);
  save();
  json(res, 200, { ok: true });
});

route('POST', '/api/block', async (req, res, me, body) => {
  const u = findUser(body.userId); if (!u) return json(res, 404, { error: 'not_found' });
  me.blocked = me.blocked || [];
  if (body.blocked) { if (!me.blocked.includes(u.id)) me.blocked.push(u.id); }
  else me.blocked = me.blocked.filter(id => id !== u.id);
  save();
  json(res, 200, { blocked: me.blocked });
});

/* ---- chats ---- */
route('GET', '/api/chats', async (req, res, me) => {
  const list = db.chats.filter(c => isMember(c, me.id))
    .map(c => chatForUser(c, me))
    .sort((a, b) => (b.lastMessage ? b.lastMessage.createdAt : b.updatedAt) - (a.lastMessage ? a.lastMessage.createdAt : a.updatedAt));
  json(res, 200, { chats: list });
});

route('POST', '/api/chats', async (req, res, me, body) => {
  const type = body.type;
  if (type === 'private') {
    const other = findUser(body.userId);
    if (!other || other.id === me.id) return json(res, 400, { error: 'bad_user' });
    let chat = db.chats.find(c => c.type === 'private' && c.members.length === 2 && c.members.some(m => m.id === me.id) && c.members.some(m => m.id === other.id));
    if (!chat) {
      chat = { id: nextId(), type: 'private', title: null, about: '', avatar: null, color: avatarColor(other.username), ownerId: null, createdAt: now(), members: [{ id: me.id, role: 'member', joinedAt: now() }, { id: other.id, role: 'member', joinedAt: now() }], reads: {}, muted: {}, username: null };
      db.chats.push(chat);
      pushTo(other.id, { type: 'chat_new', chatId: chat.id });
    }
    me.contacts = me.contacts || [];
    if (!me.contacts.includes(other.id)) me.contacts.push(other.id);
    save();
    return json(res, 200, { chat: chatForUser(chat, me) });
  }
  if (type === 'group' || type === 'channel') {
    const title = String(body.title || '').trim();
    if (!title) return json(res, 400, { error: 'title_required' });
    let username = null;
    if (type === 'channel' && body.username) {
      username = String(body.username).replace(/[^a-zA-Z0-9_]/g, '').slice(0, 32);
      if (username.length < 3) username = null;
      if (username && db.chats.some(c => c.username && c.username.toLowerCase() === username.toLowerCase())) return json(res, 409, { error: 'username_taken' });
    }
    const ids = Array.isArray(body.memberIds) ? body.memberIds : [];
    const chat = { id: nextId(), type, title, about: String(body.about || '').slice(0, 300), avatar: null, color: avatarColor(title), ownerId: me.id, createdAt: now(), members: [], reads: {}, muted: {}, username, public: !!body.public };
    chat.members.push({ id: me.id, role: 'owner', joinedAt: now() });
    for (const uid of ids) if (uid !== me.id && findUser(uid) && !chat.members.some(m => m.id === uid)) chat.members.push({ id: uid, role: 'member', joinedAt: now() });
    db.chats.push(chat);
    db.messages.push({ id: nextId(), chatId: chat.id, senderId: null, text: 'chat_created', kind: 'system', createdAt: now(), readBy: [], deleted: false, system: true });
    pushChat(chat, { type: 'chat_new', chatId: chat.id, by: me.id }, me.id);
    save();
    return json(res, 200, { chat: chatForUser(chat, me) });
  }
  json(res, 400, { error: 'bad_type' });
});

route('GET', '/api/chats/:id', async (req, res, me, body, params) => {
  const chat = findChat(params.id);
  if (!chat || !isMember(chat, me.id)) return json(res, 404, { error: 'not_found' });
  const members = chat.members.map(m => { const u = findUser(m.id); return u ? Object.assign(pubUser(u), { role: m.role }) : null; }).filter(Boolean);
  json(res, 200, { chat: chatForUser(chat, me), members });
});

route('PATCH', '/api/chats/:id', async (req, res, me, body, params) => {
  const chat = findChat(params.id);
  if (!chat || !isMember(chat, me.id)) return json(res, 404, { error: 'not_found' });
  const role = roleOf(chat, me.id);
  if (chat.type !== 'private' && role !== 'owner' && role !== 'admin') return json(res, 403, { error: 'forbidden' });
  if (typeof body.title === 'string' && body.title.trim() && chat.type !== 'private') chat.title = body.title.trim().slice(0, 80);
  if (typeof body.about === 'string' && chat.type !== 'private') chat.about = body.about.slice(0, 300);
  if (typeof body.avatar !== 'undefined' && chat.type !== 'private') chat.avatar = body.avatar || null;
  if (typeof body.username === 'string' && chat.type === 'channel') {
    const un = body.username.replace(/[^a-zA-Z0-9_]/g, '');
    if (un && db.chats.some(c => c.id !== chat.id && c.username && c.username.toLowerCase() === un.toLowerCase())) return json(res, 409, { error: 'username_taken' });
    chat.username = un || null;
  }
  pushChat(chat, { type: 'chat_update', chatId: chat.id }, me.id);
  save();
  json(res, 200, { chat: chatForUser(chat, me) });
});

route('POST', '/api/chats/:id/members', async (req, res, me, body, params) => {
  const chat = findChat(params.id);
  if (!chat || !isMember(chat, me.id)) return json(res, 404, { error: 'not_found' });
  const role = roleOf(chat, me.id);
  if (chat.type !== 'private' && role !== 'owner' && role !== 'admin') return json(res, 403, { error: 'forbidden' });
  for (const uid of (body.userIds || [])) {
    const u = findUser(uid);
    if (u && !chat.members.some(m => m.id === uid)) {
      chat.members.push({ id: uid, role: 'member', joinedAt: now() });
      pushTo(uid, { type: 'chat_new', chatId: chat.id });
      db.messages.push({ id: nextId(), chatId: chat.id, senderId: null, text: 'user_joined:' + u.name, kind: 'system', createdAt: now(), system: true, deleted: false });
    }
  }
  pushChat(chat, { type: 'chat_update', chatId: chat.id }, me.id);
  save();
  json(res, 200, { chat: chatForUser(chat, me) });
});

route('DELETE', '/api/chats/:id/members/:uid', async (req, res, me, body, params) => {
  const chat = findChat(params.id);
  if (!chat || !isMember(chat, me.id)) return json(res, 404, { error: 'not_found' });
  const role = roleOf(chat, me.id);
  const target = findUser(params.uid);
  if (!target) return json(res, 404, { error: 'not_found' });
  const self = params.uid === me.id;
  if (!self && role !== 'owner' && role !== 'admin') return json(res, 403, { error: 'forbidden' });
  chat.members = chat.members.filter(m => m.id !== params.uid);
  db.messages.push({ id: nextId(), chatId: chat.id, senderId: null, text: 'user_left:' + target.name, kind: 'system', createdAt: now(), system: true, deleted: false });
  pushTo(params.uid, { type: 'chat_removed', chatId: chat.id });
  pushChat(chat, { type: 'chat_update', chatId: chat.id }, me.id);
  save();
  json(res, 200, { ok: true });
});

route('POST', '/api/chats/:id/clear', async (req, res, me, body, params) => {
  const chat = findChat(params.id);
  if (!chat || !isMember(chat, me.id)) return json(res, 404, { error: 'not_found' });
  if (chat.type === 'private' || chat.type === 'saved') {
    db.messages = db.messages.filter(m => m.chatId !== chat.id);
  } else {
    chat.clearedAt = now();
  }
  chat.reads[me.id] = now();
  pushChat(chat, { type: 'chat_update', chatId: chat.id }, me.id);
  save();
  json(res, 200, { ok: true });
});

route('DELETE', '/api/chats/:id', async (req, res, me, body, params) => {
  const chat = findChat(params.id);
  if (!chat || !isMember(chat, me.id)) return json(res, 404, { error: 'not_found' });
  if ((chat.type === 'group' || chat.type === 'channel') && roleOf(chat, me.id) === 'owner') {
    db.chats = db.chats.filter(c => c.id !== chat.id);
    db.messages = db.messages.filter(m => m.chatId !== chat.id);
    pushChat(chat, { type: 'chat_removed', chatId: chat.id }, me.id);
  } else {
    chat.members = chat.members.filter(m => m.id !== me.id);
    if (!chat.members.length) { db.chats = db.chats.filter(c => c.id !== chat.id); db.messages = db.messages.filter(m => m.chatId !== chat.id); }
    pushTo(me.id, { type: 'chat_removed', chatId: chat.id });
    pushChat(chat, { type: 'chat_update', chatId: chat.id }, me.id);
  }
  save();
  json(res, 200, { ok: true });
});

route('POST', '/api/chats/join', async (req, res, me, body) => {
  const un = String(body.username || '').replace(/^@/, '');
  const chat = db.chats.find(c => c.username && c.username.toLowerCase() === un.toLowerCase());
  if (!chat) return json(res, 404, { error: 'not_found' });
  if (!isMember(chat, me.id)) {
    chat.members.push({ id: me.id, role: 'member', joinedAt: now() });
    db.messages.push({ id: nextId(), chatId: chat.id, senderId: null, text: 'user_joined:' + me.name, kind: 'system', createdAt: now(), system: true, deleted: false });
    pushChat(chat, { type: 'chat_update', chatId: chat.id }, me.id);
  }
  save();
  json(res, 200, { chat: chatForUser(chat, me) });
});

/* ---- messages ---- */
route('GET', '/api/chats/:id/messages', async (req, res, me, body, params, query) => {
  const chat = findChat(params.id);
  if (!chat || !isMember(chat, me.id)) return json(res, 404, { error: 'not_found' });
  const limit = Math.min(Number(query.get('limit') || 60), 200);
  const before = Number(query.get('before') || 0);
  const q = (query.get('q') || '').trim().toLowerCase();
  let list = db.messages.filter(m => m.chatId === chat.id);
  if (chat.clearedAt) list = list.filter(m => m.createdAt > chat.clearedAt);
  if (q) list = list.filter(m => (m.text || '').toLowerCase().includes(q));
  if (before) list = list.filter(m => m.createdAt < before);
  list = list.slice(-limit);
  json(res, 200, { messages: list.map(m => messageFor(m, me)), hasMore: list.length === limit });
});

route('POST', '/api/chats/:id/messages', async (req, res, me, body, params) => {
  const chat = findChat(params.id);
  if (!chat || !isMember(chat, me.id)) return json(res, 404, { error: 'not_found' });
  if (!canPost(chat, me.id)) return json(res, 403, { error: 'read_only' });
  const text = String(body.text || '').slice(0, 4000);
  const kind = body.kind || (body.file ? (body.file.mime && body.file.mime.startsWith('image/') ? 'image' : 'file') : 'text');
  if (!text.trim() && !body.file) return json(res, 400, { error: 'empty' });
  const msg = {
    id: nextId(), chatId: chat.id, senderId: me.id, text: text, kind,
    file: body.file || null, createdAt: now(), readBy: [], deleted: false, pinned: false,
    replyTo: body.replyTo || null,
    forwardedFrom: body.forwardedFrom || null
  };
  db.messages.push(msg);
  chat.reads[me.id] = now();
  const payload = { type: 'message', message: null, chatId: chat.id };
  for (const m of chat.members) {
    const target = findUser(m.id);
    if (!target) continue;
    pushTo(m.id, { type: 'message', chatId: chat.id, message: messageFor(msg, target) });
  }
  save();
  json(res, 200, { message: messageFor(msg, me) });
});

route('PATCH', '/api/messages/:id', async (req, res, me, body, params) => {
  const msg = db.messages.find(m => m.id === params.id);
  if (!msg) return json(res, 404, { error: 'not_found' });
  if (msg.senderId !== me.id) return json(res, 403, { error: 'forbidden' });
  msg.text = String(body.text || '').slice(0, 4000);
  msg.editedAt = now();
  const chat = findChat(msg.chatId);
  if (chat) pushChat(chat, { type: 'message_edit', chatId: chat.id, messageId: msg.id, text: msg.text, editedAt: msg.editedAt });
  save();
  json(res, 200, { ok: true });
});

route('DELETE', '/api/messages/:id', async (req, res, me, body, params) => {
  const msg = db.messages.find(m => m.id === params.id);
  if (!msg) return json(res, 404, { error: 'not_found' });
  const chat = findChat(msg.chatId);
  if (!chat) return json(res, 404, { error: 'not_found' });
  const role = roleOf(chat, me.id);
  if (msg.senderId !== me.id && role !== 'owner' && role !== 'admin') return json(res, 403, { error: 'forbidden' });
  msg.deleted = true; msg.text = ''; msg.file = null; msg.kind = 'deleted';
  pushChat(chat, { type: 'message_delete', chatId: chat.id, messageId: msg.id });
  save();
  json(res, 200, { ok: true });
});

route('POST', '/api/chats/:id/read', async (req, res, me, body, params) => {
  const chat = findChat(params.id);
  if (!chat || !isMember(chat, me.id)) return json(res, 404, { error: 'not_found' });
  chat.reads[me.id] = now();
  pushChat(chat, { type: 'read', chatId: chat.id, userId: me.id, at: chat.reads[me.id] }, me.id);
  save();
  json(res, 200, { ok: true });
});

route('POST', '/api/chats/:id/typing', async (req, res, me, body, params) => {
  const chat = findChat(params.id);
  if (!chat || !isMember(chat, me.id)) return json(res, 404, { error: 'not_found' });
  pushChat(chat, { type: 'typing', chatId: chat.id, userId: me.id, name: me.name }, me.id);
  json(res, 200, { ok: true });
});

route('POST', '/api/chats/:id/pin', async (req, res, me, body, params) => {
  const chat = findChat(params.id);
  if (!chat || !isMember(chat, me.id)) return json(res, 404, { error: 'not_found' });
  const msg = db.messages.find(m => m.id === body.messageId && m.chatId === chat.id);
  chat.pinnedMessageId = msg ? msg.id : null;
  db.messages.filter(m => m.chatId === chat.id).forEach(m => { m.pinned = !!msg && m.id === msg.id; });
  pushChat(chat, { type: 'chat_update', chatId: chat.id }, me.id);
  pushTo(me.id, { type: 'chat_update', chatId: chat.id });
  save();
  json(res, 200, { pinnedMessageId: chat.pinnedMessageId });
});

route('POST', '/api/messages/:id/forward', async (req, res, me, body, params) => {
  const src = db.messages.find(m => m.id === params.id);
  if (!src) return json(res, 404, { error: 'not_found' });
  const srcChat = findChat(src.chatId);
  if (!srcChat || !isMember(srcChat, me.id)) return json(res, 404, { error: 'not_found' });
  const sender = src.senderId ? findUser(src.senderId) : null;
  const created = [];
  for (const cid of (body.chatIds || [])) {
    const chat = findChat(cid);
    if (!chat || !isMember(chat, me.id) || !canPost(chat, me.id)) continue;
    const msg = { id: nextId(), chatId: chat.id, senderId: me.id, text: src.text, kind: src.kind, file: src.file, createdAt: now(), readBy: [], deleted: false, pinned: false, replyTo: null, forwardedFrom: sender ? { id: sender.id, name: sender.name } : null };
    db.messages.push(msg);
    for (const m of chat.members) { const t = findUser(m.id); if (t) pushTo(m.id, { type: 'message', chatId: chat.id, message: messageFor(msg, t) }); }
    created.push(msg.id);
  }
  save();
  json(res, 200, { ok: true, created });
});

/* ---- upload ---- */
route('POST', '/api/upload', async (req, res, me, body) => {
  let data = String(body.data || '');
  const name = String(body.name || 'file').replace(/[^\w.\-\u0400-\u04FF ]+/g, '_').slice(-80) || 'file';
  let mime = String(body.mime || 'application/octet-stream');
  const m = data.match(/^data:([^;]+);base64,(.*)$/);
  if (m) { mime = m[1]; data = m[2]; }
  const buf = Buffer.from(data, 'base64');
  if (!buf.length) return json(res, 400, { error: 'empty' });
  if (buf.length > 20 * 1024 * 1024) return json(res, 413, { error: 'too_large' });
  const ext = (name.includes('.') ? path.extname(name) : '') || (mime.startsWith('image/') ? '.' + mime.split('/')[1].replace('jpeg', 'jpg') : '.bin');
  const fname = Date.now().toString(36) + crypto.randomBytes(4).toString('hex') + ext;
  fs.writeFileSync(path.join(UPLOAD_DIR, fname), buf);
  json(res, 200, { url: '/uploads/' + fname, name, mime, size: buf.length });
});

/* ---- misc ---- */
route('GET', '/api/search', async (req, res, me, body, params, query) => {
  const q = String(query.get('q') || '').trim().toLowerCase();
  if (!q) return json(res, 200, { users: [], chats: [], messages: [] });
  const users = db.users.filter(u => u.id !== me.id && (u.name.toLowerCase().includes(q) || u.usernameLower.includes(q))).slice(0, 10).map(pubUser);
  const chats = db.chats.filter(c => isMember(c, me.id) && c.type !== 'private' && (String(c.title || '').toLowerCase().includes(q) || String(c.username || '').toLowerCase().includes(q))).slice(0, 10).map(c => chatForUser(c, me));
  const messages = [];
  const myChats = new Set(db.chats.filter(c => isMember(c, me.id)).map(c => c.id));
  for (let i = db.messages.length - 1; i >= 0 && messages.length < 25; i--) {
    const m = db.messages[i];
    if (!myChats.has(m.chatId) || m.deleted) continue;
    if ((m.text || '').toLowerCase().includes(q)) {
      const c = findChat(m.chatId);
      messages.push(Object.assign(messageFor(m, me), { chatTitle: chatTitle(c, me.id), chatType: c.type }));
    }
  }
  json(res, 200, { users, chats, messages });
});

route('GET', '/api/updates', async (req, res, me) => {
  const chats = db.chats.filter(c => isMember(c, me.id));
  json(res, 200, { chats: chats.map(c => chatForUser(c, me)).sort((a, b) => b.updatedAt - a.updatedAt) });
});

/* ----------------------------------------------------------------- calls */
const calls = new Map(); // callId -> call (diňe ýatda, ýazgy saklanmaýar)
function callPublic(c) {
  return { id: c.id, chatId: c.chatId, from: c.from, to: c.to, video: c.video, status: c.status, startedAt: c.startedAt, acceptedAt: c.acceptedAt, endedAt: c.endedAt, reason: c.reason || null };
}
function callParties(c) { return [c.from, ...c.to]; }
function dropCallSoon(id) { setTimeout(() => calls.delete(id), 60000); }

// ulanyjy ähli birikmelerini ýitirende (brauzer ýapyldy) — jaňy gutar
function endCallsOf(userId, reason) {
  for (const c of calls.values()) {
    if (c.status === 'ended') continue;
    if (!callParties(c).includes(userId)) continue;
    c.status = 'ended'; c.reason = reason; c.endedAt = now();
    for (const uid of callParties(c)) pushTo(uid, { type: 'call_ended', call: callPublic(c) });
    dropCallSoon(c.id);
  }
}

route('POST', '/api/calls', async (req, res, me, body) => {
  const chat = findChat(body.chatId);
  if (!chat || !isMember(chat, me.id)) return json(res, 404, { error: 'no_chat' });
  if (chat.type !== 'private') return json(res, 400, { error: 'only_private' });
  const other = chat.members.find(m => m.id !== me.id);
  if (!other) return json(res, 400, { error: 'no_peer' });

  // Jaň edilýän adam onlaýn däl bolsa — derrew "offline" jogabyny berýäris
  if (!streams.has(other.id)) return json(res, 409, { error: 'offline' });

  for (const c of calls.values()) {
    if (c.status === 'ended') continue;
    if (c.from === me.id || c.to.includes(me.id)) return json(res, 409, { error: 'already_in_call' });
    if (c.from === other.id || c.to.includes(other.id)) return json(res, 409, { error: 'busy' });
  }

  const call = { id: nextId(), chatId: chat.id, from: me.id, to: [other.id], video: !!body.video, status: 'ringing', startedAt: now(), offer: null };
  calls.set(call.id, call);
  pushTo(other.id, { type: 'call_incoming', call: callPublic(call), from: pubUser(me) });
  pushTo(me.id, { type: 'call_ringing', call: callPublic(call) });
  setTimeout(() => {
    const c = calls.get(call.id); if (!c || c.status !== 'ringing') return;
    c.status = 'ended'; c.reason = 'no_answer'; c.endedAt = now();
    for (const uid of callParties(c)) pushTo(uid, { type: 'call_ended', call: callPublic(c) });
    dropCallSoon(c.id);
  }, 45000);
  json(res, 200, { call: callPublic(call) });
});

// Gelýän jaň barlagy (SSE gijikse-de jaň görünmegi üçin)
route('GET', '/api/calls/incoming', async (req, res, me) => {
  for (const c of calls.values()) {
    if (c.status !== 'ringing') continue;
    if (!c.to.includes(me.id)) continue;
    const from = findUser(c.from);
    return json(res, 200, { call: callPublic(c), from: from ? pubUser(from) : null });
  }
  json(res, 200, { call: null });
});

route('GET', '/api/calls/:id', async (req, res, me, body, params) => {
  const c = calls.get(params.id);
  if (!c || !callParties(c).includes(me.id)) return json(res, 404, { error: 'no_call' });
  json(res, 200, { call: callPublic(c) });
});

route('POST', '/api/calls/:id/answer', async (req, res, me, body, params) => {
  const c = calls.get(params.id);
  if (!c) return json(res, 404, { error: 'no_call' });
  if (!c.to.includes(me.id)) return json(res, 403, { error: 'not_callee' });
  if (c.status !== 'ringing') return json(res, 409, { error: 'not_ringing' });
  if (body.accept) {
    c.status = 'active'; c.acceptedAt = now();
    for (const uid of callParties(c)) pushTo(uid, { type: 'call_accepted', call: callPublic(c) });
  } else {
    c.status = 'ended'; c.reason = 'declined'; c.endedAt = now();
    for (const uid of callParties(c)) pushTo(uid, { type: 'call_ended', call: callPublic(c) });
    dropCallSoon(c.id);
  }
  json(res, 200, { call: callPublic(c) });
});

route('POST', '/api/calls/:id/signal', async (req, res, me, body, params) => {
  const c = calls.get(params.id);
  if (!c) return json(res, 404, { error: 'no_call' });
  if (!callParties(c).includes(me.id)) return json(res, 403, { error: 'not_party' });
  if (c.status === 'ended') return json(res, 410, { error: 'call_ended' });
  const targets = me.id === c.from ? c.to : [c.from];
  for (const uid of targets) pushTo(uid, { type: 'call_signal', callId: c.id, from: me.id, kind: body.kind, data: body.data });
  json(res, 200, { ok: true });
});

route('POST', '/api/calls/:id/end', async (req, res, me, body, params) => {
  const c = calls.get(params.id);
  if (!c) return json(res, 404, { error: 'no_call' });
  if (!callParties(c).includes(me.id)) return json(res, 403, { error: 'not_party' });
  if (c.status !== 'ended') {
    c.status = 'ended'; c.reason = body.reason || 'hangup'; c.endedAt = now();
    for (const uid of callParties(c)) pushTo(uid, { type: 'call_ended', call: callPublic(c) });
    dropCallSoon(c.id);
  }
  json(res, 200, { call: callPublic(c) });
});

/* --------------------------------------------------------------- server */
const server = http.createServer(async (req, res) => {
  const u = new URL(req.url, 'http://localhost');
  const pathname = decodeURIComponent(u.pathname);

  // SSE
  if (pathname === '/api/events' && req.method === 'GET') {
    const me = authUser(req);
    if (!me) { res.writeHead(401); return res.end(); }
    res.writeHead(200, { 'Content-Type': 'text/event-stream; charset=utf-8', 'Cache-Control': 'no-cache, no-transform', Connection: 'keep-alive', 'X-Accel-Buffering': 'no' });
    res.write('retry: 3000\n\n');
    res.write('data: ' + JSON.stringify({ type: 'hello', userId: me.id }) + '\n\n');
    if (!streams.has(me.id)) streams.set(me.id, new Set());
    streams.get(me.id).add(res);
    if (!me.online) setOnline(me.id, true);
    const ping = setInterval(() => { try { res.write(': ping\n\n'); } catch (e) {} }, 25000);
    req.on('close', () => {
      clearInterval(ping);
      const set = streams.get(me.id);
      if (set) { set.delete(res); if (!set.size) { streams.delete(me.id); setOnline(me.id, false); endCallsOf(me.id, 'disconnected'); } }
    });
    return;
  }

  // uploads
  if (pathname.startsWith('/uploads/')) {
    const name = path.basename(pathname);
    return serveFile(res, path.join(UPLOAD_DIR, name), req);
  }

  // API
  if (pathname.startsWith('/api/')) {
    const method = req.method === 'HEAD' ? 'GET' : req.method;
    for (const r of routes) {
      const m = r.re.exec(pathname);
      if (!m || r.method !== method) continue;
      const params = {};
      r.keys.forEach((k, i) => params[k] = m[i + 1]);
      let body = {};
      if (method !== 'GET') { try { body = await readBody(req); } catch (e) { return json(res, 400, { error: e.message }); } }
      const publicRoutes = ['/api/register', '/api/login'];
      const me = authUser(req);
      if (!publicRoutes.includes(pathname) && !me) return json(res, 401, { error: 'unauthorized' });
      try { return await r.handler(req, res, me, body, params, u.searchParams); }
      catch (e) { console.error(e); return json(res, 500, { error: 'server_error', detail: e.message }); }
    }
    return json(res, 404, { error: 'no_such_endpoint' });
  }

  // static
  let rel = pathname === '/' ? '/index.html' : pathname;
  const filePath = path.join(PUBLIC_DIR, rel);
  if (!filePath.startsWith(PUBLIC_DIR)) { res.writeHead(403); return res.end('403'); }
  if (fs.existsSync(filePath) && fs.statSync(filePath).isFile()) return serveFile(res, filePath, req);
  return serveFile(res, path.join(PUBLIC_DIR, 'index.html'), req);
});

seed();
server.listen(PORT, '0.0.0.0', () => {
  console.log('');
  console.log('  ManaGram — işleýär ✅');
  console.log('  http://localhost:' + PORT);
  console.log('  Demo hasaplar: aman / merdan / aynabat / berk / elena / john  —  parol: 123456');
  console.log('');
});

