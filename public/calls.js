/* ============================================================
   ManaGram — sesli / wideo jaňlar (WebRTC + SSE signaling)
   ============================================================ */
const CALL = {
  id: null, chatId: null, peerId: null, peer: null, video: false,
  role: null,          // 'caller' | 'callee'
  state: 'idle',       // idle | outgoing | incoming | active | ended
  pc: null, local: null, remoteStream: null,
  muted: false, camOff: false, connected: false,
  startedAt: 0, timer: null, ringTimer: null, audioCtx: null,
  iceQueue: [], offerSet: false, endReason: null
};

const ICE_SERVERS = [
  {
    // Google STUN Hytaýda petiklenýär — şonuň üçin ýerli (CN/CIS) STUN-lar hem goşuldy
    urls: [
      'stun:stun.miwifi.com:3478',
      'stun:stun.chat.bilibili.com:3478',
      'stun:stun.qq.com:3478',
      'stun:stun.cloudflare.com:3478',
      'stun:stun.l.google.com:19302',
      'stun:stun1.l.google.com:19302',
      'stun:global.stun.twilio.com:3478'
    ]
  },
  // TURN — mobil operatorlaryň CGNAT-y arkaly hem jaň birikmegi üçin (mugt relay-ler)
  {
    urls: [
      'turn:openrelay.metered.ca:80',
      'turn:openrelay.metered.ca:443',
      'turn:openrelay.metered.ca:443?transport=tcp'
    ],
    username: 'openrelayproject',
    credential: 'openrelayproject'
  },
  {
    urls: ['turn:freestun.net:3478', 'turn:freestun.net:3478?transport=tcp', 'turns:freestun.net:5349'],
    username: 'free',
    credential: 'free'
  }
];

/* debug: ?debug=1 — jaň ýagdaýyny sahypanyň adynda görkezýär */
const DEBUG = /[?&]debug=1/.test(location.search);
if (DEBUG) {
  setInterval(() => {
    if (!CALL.pc) { document.title = 'no-pc'; return; }
    document.title = CALL.state + '|' + CALL.pc.connectionState + '|' + CALL.pc.iceConnectionState + '|ice=' + CALL.iceQueue.length + '|sig=' + CALL.pc.signalingState;
  }, 1000);
}

/* ---------------- overlay ---------------- */
function callOverlay() {
  let el = $('#callOverlay');
  if (el) return el;
  el = document.createElement('div');
  el.id = 'callOverlay';
  el.className = 'call-overlay hidden';
  el.innerHTML = `
    <div class="call-media">
      <video id="callRemoteVideo" class="call-remote" autoplay playsinline></video>
      <video id="callLocalVideo" class="call-local" autoplay playsinline muted></video>
      <div class="call-shade"></div>
    </div>
    <div class="call-top">
      <div class="call-avatar" id="callAvatar"></div>
      <div class="call-name" id="callName"></div>
      <div class="call-status" id="callStatus"></div>
      <div class="call-note" id="callNote"></div>
    </div>
    <div class="call-actions" id="callActions"></div>`;
  document.body.appendChild(el);
  return el;
}

function callBtn(cls, icon, title, onClick, extra) {
  const b = document.createElement('button');
  b.className = 'call-btn ' + (cls || '');
  b.title = title;
  b.innerHTML = `<svg><use href="#i-${icon}"/></svg>${extra || ''}`;
  b.onclick = onClick;
  return b;
}

function renderCallActions() {
  const box = $('#callActions'); if (!box) return;
  box.innerHTML = '';
  if (CALL.state === 'incoming') {
    box.appendChild(callBtn('danger', 'phone-end', t('call_decline'), () => declineCall()));
    box.appendChild(callBtn('accept', 'phone', t('call_accept'), () => acceptCall()));
    return;
  }
  if (CALL.state === 'outgoing' || CALL.state === 'active') {
    box.appendChild(callBtn(CALL.muted ? 'on' : '', CALL.muted ? 'mic-off' : 'mic', t('call_mute'), () => toggleMute()));
    if (CALL.video) box.appendChild(callBtn(CALL.camOff ? 'on' : '', CALL.camOff ? 'camera-off' : 'camera', t('call_camera'), () => toggleCam()));
    box.appendChild(callBtn('danger', 'phone-end', t('call_hangup'), () => hangupCall()));
  }
}

function showCallOverlay(peer, video) {
  const el = callOverlay();
  el.classList.remove('hidden');
  el.classList.toggle('video-off', !video);
  $('#callAvatar').innerHTML = avatarHTML(peer.name || '', peer.color, peer.avatar, 'xl');
  $('#callName').textContent = peer.name || '';
  const lv = $('#callLocalVideo'), rv = $('#callRemoteVideo');
  lv.style.display = video ? 'block' : 'none';
  rv.style.display = video ? 'block' : 'none';
  setCallStatus('');
  setCallNote('');
  renderCallActions();
}

function hideCallOverlay() {
  const el = $('#callOverlay'); if (el) el.classList.add('hidden');
  const rv = $('#callRemoteVideo'), lv = $('#callLocalVideo');
  if (rv) rv.srcObject = null;
  if (lv) lv.srcObject = null;
}

function setCallStatus(txt) { const el = $('#callStatus'); if (el) el.textContent = txt; }
function setCallNote(txt) { const el = $('#callNote'); if (el) el.textContent = txt || ''; }

/* ---------------- media ---------------- */
function withTimeout(promise, ms, fallback) {
  return Promise.race([promise, new Promise(r => setTimeout(() => r(fallback), ms))]);
}

async function getMedia(video) {
  if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) return { stream: null, err: 'no_api' };
  try {
    const stream = await navigator.mediaDevices.getUserMedia({
      audio: true,
      video: video ? { width: { ideal: 1280 }, height: { ideal: 720 }, facingMode: 'user' } : false
    });
    return { stream, err: null };
  } catch (e) {
    // wideo bilen bolmady — diňe ses bilen synanyşýarys
    if (video) {
      try {
        const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
        return { stream, err: 'no_cam' };
      } catch (e2) { return { stream: null, err: e2.name === 'NotAllowedError' ? 'denied' : 'failed' }; }
    }
    return { stream: null, err: e.name === 'NotAllowedError' ? 'denied' : 'failed' };
  }
}

/* ---------------- peer connection ---------------- */
async function createPeer(video) {
  const pc = new RTCPeerConnection({ iceServers: ICE_SERVERS, iceCandidatePoolSize: 4 });
  CALL.pc = pc;

  // Diňleýjileri derrew birikdirýäris — media rugsady garaşýarka birikme gutaryp bilýär
  pc.onicecandidate = e => {
    if (e.candidate) sig('ice', e.candidate.toJSON());
  };
  pc.ontrack = e => {
    CALL.remoteStream = e.streams[0];
    const rv = $('#callRemoteVideo');
    if (rv) { rv.srcObject = e.streams[0]; rv.play().catch(() => {}); }
  };
  pc.onconnectionstatechange = () => {
    const s = pc.connectionState;
    if (s === 'connected') {
      setCallNote('');
      markConnected();
      clearTimeout(CALL.stallTimer); clearTimeout(CALL.giveUpTimer); clearTimeout(CALL.recoverTimer);
      CALL.recoverCount = 0;
      return;
    }
    if (s === 'disconnected') {
      // Telegram ýaly: ilki bilen öz-özünden dikeldip görýäris
      setCallNote(t('call_reconnecting'));
      clearTimeout(CALL.recoverTimer);
      CALL.recoverTimer = setTimeout(() => {
        if (CALL.pc === pc && pc.connectionState !== 'connected') recoverIce(pc);
      }, 4000);
      return;
    }
    if (s === 'failed') {
      setCallNote(t('call_bad_network'));
      recoverIce(pc);
    }
  };
  clearInterval(CALL.iceTimer);
  CALL.iceTimer = setInterval(flushIce, 1500);

  const gm = getMedia(video);
  const m = await withTimeout(gm, 12000, { stream: null, err: 'timeout' });
  if (!m.stream) gm.then(mm => { if (mm.stream) mm.stream.getTracks().forEach(tr => { try { tr.stop(); } catch (e) {} }); }).catch(() => {});
  CALL.local = m.stream;
  if (m.stream) {
    m.stream.getTracks().forEach(tr => { try { pc.addTrack(tr, m.stream); } catch (e) {} });
    const lv = $('#callLocalVideo');
    if (lv) lv.srcObject = m.stream;
    if (m.err === 'no_cam') setCallNote(t('call_no_camera'));
    renegotiate();
  } else if (pc.signalingState !== 'closed' && !pc.getTransceivers().length) {
    try {
      pc.addTransceiver('audio', { direction: 'recvonly' });
      if (video) pc.addTransceiver('video', { direction: 'recvonly' });
    } catch (e) {}
    setCallNote(m.err === 'denied' || m.err === 'timeout' ? t('call_no_permission') : t('call_no_mic'));
  }

  return pc;
}

/* Jaň kabul edilenden soň: birikme bolmasa öz-özünden ýapylýar */
function armConnectWatchdog() {
  clearTimeout(CALL.stallTimer); clearTimeout(CALL.giveUpTimer);
  CALL.stallTimer = setTimeout(() => {
    if (CALL.id && !CALL.connected) setCallNote(t('call_reconnecting'));
  }, 8000);
  CALL.giveUpTimer = setTimeout(() => {
    if (CALL.id && !CALL.connected) finishCall(t('call_gave_up'));
  }, 35000);
}

/* ICE dikeltmek (tor üýtgände / üzülende) */
async function recoverIce(pc) {
  if (!pc || CALL.pc !== pc || !CALL.id) return;
  CALL.recoverCount = (CALL.recoverCount || 0) + 1;
  setCallNote(t('call_reconnecting'));
  try { if (pc.restartIce) pc.restartIce(); } catch (e) {}
  try {
    if (pc.signalingState === 'stable') {
      const offer = await pc.createOffer({ iceRestart: true });
      await pc.setLocalDescription(offer);
      await sig('offer', { type: offer.type, sdp: offer.sdp });
    }
  } catch (e) {}
  clearTimeout(CALL.giveUpTimer);
  CALL.giveUpTimer = setTimeout(() => {
    if (CALL.pc === pc && pc.connectionState !== 'connected') finishCall(t('call_gave_up'));
  }, CALL.recoverCount > 2 ? 8000 : 20000);
}

function sig(kind, data) {
  if (!CALL.id) return Promise.resolve();
  return api('/api/calls/' + CALL.id + '/signal', { method: 'POST', body: { kind, data } }).catch(() => {});
}

function markConnected() {
  if (CALL.connected) return;
  CALL.connected = true;
  CALL.state = 'active';
  CALL.startedAt = Date.now();
  clearInterval(CALL.timer);
  CALL.timer = setInterval(updateCallTimer, 1000);
  updateCallTimer();
  renderCallActions();
  stopRing();
}

function updateCallTimer() {
  if (!CALL.startedAt) return;
  const s = Math.floor((Date.now() - CALL.startedAt) / 1000);
  setCallStatus(String(Math.floor(s / 60)).padStart(2, '0') + ':' + String(s % 60).padStart(2, '0'));
}

/* ---------------- ringtone (WebAudio, faýl gerek däl) ---------------- */
function startRing(incoming) {
  stopRing();
  try {
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (!Ctx) return;
    CALL.audioCtx = new Ctx();
    const tick = () => {
      const ctx = CALL.audioCtx; if (!ctx) return;
      const t0 = ctx.currentTime;
      [0, 0.45].forEach((off, i) => {
        const o = ctx.createOscillator(), g = ctx.createGain();
        o.type = 'sine';
        o.frequency.value = incoming ? (i ? 660 : 880) : 480;
        g.gain.setValueAtTime(0.0001, t0 + off);
        g.gain.exponentialRampToValueAtTime(0.09, t0 + off + 0.03);
        g.gain.exponentialRampToValueAtTime(0.0001, t0 + off + 0.35);
        o.connect(g).connect(ctx.destination);
        o.start(t0 + off); o.stop(t0 + off + 0.4);
      });
    };
    tick();
    CALL.ringTimer = setInterval(tick, incoming ? 2000 : 3500);
  } catch (e) { /* ses bolmasa-da dowam */ }
}
function stopRing() {
  clearInterval(CALL.ringTimer); CALL.ringTimer = null;
  if (CALL.audioCtx) { try { CALL.audioCtx.close(); } catch (e) {} CALL.audioCtx = null; }
}

/* ---------------- caller ---------------- */
async function startCall(video) {
  const chat = currentChat();
  if (!chat) return;
  if (CALL.state !== 'idle') return toast(t('call_busy_self'));
  if (chat.type !== 'private' || !chat.otherUser) return toast(t('call_group_soon'));

  let r;
  try { r = await api('/api/calls', { method: 'POST', body: { chatId: chat.id, video: !!video } }); }
  catch (e) {
    const err = (e.data && e.data.error) || '';
    if (err === 'busy') return toast(t('call_peer_busy'));
    if (err === 'already_in_call') return toast(t('call_busy_self'));
    if (err === 'offline') return toast(t('call_peer_offline'));
    return toast(t('call_failed'));
  }
  CALL.id = r.call.id; CALL.chatId = chat.id; CALL.peerId = chat.otherUser.id;
  CALL.peer = chat.otherUser; CALL.video = !!video; CALL.role = 'caller';
  CALL.state = 'outgoing'; CALL.muted = false; CALL.camOff = false;
  CALL.iceQueue = []; CALL.offerSet = false; CALL.startedAt = 0;
  showCallOverlay(chat.otherUser, !!video);
  setCallStatus(t('call_calling'));
  await createPeer(!!video);
  // 45 sekuntdan soň jogap bolmasa
  CALL.timeout = setTimeout(() => { if (CALL.state === 'outgoing') finishCall(t('call_no_answer')); }, 46000);
  startRing(false);
  startCallWatch();
}

/* ---------------- callee ---------------- */
function onCallIncoming(ev) {
  if (CALL.state !== 'idle') {
    // eýýäm jaňda — "meşgul" diýip ret edýäris
    api('/api/calls/' + ev.call.id + '/answer', { method: 'POST', body: { accept: false } }).catch(() => {});
    return;
  }
  CALL.id = ev.call.id; CALL.chatId = ev.call.chatId;
  CALL.peerId = ev.from.id; CALL.peer = ev.from;
  CALL.video = !!ev.call.video; CALL.role = 'callee'; CALL.state = 'incoming';
  CALL.iceQueue = []; CALL.offerSet = false; CALL.startedAt = 0;
  showCallOverlay(ev.from, CALL.video);
  setCallStatus(t('call_incoming'));
  startRing(true);
  renderCallActions();
  startCallWatch();
}

async function acceptCall() {
  if (CALL.state !== 'incoming') return;
  stopRing();
  try { await api('/api/calls/' + CALL.id + '/answer', { method: 'POST', body: { accept: true } }); }
  catch (e) { return finishCall(t('call_failed')); }
  CALL.state = 'active';
  CALL.startedAt = 0;
  setCallStatus(t('call_connecting'));
  await createPeer(CALL.video);
  await flushQueue();
  renderCallActions();
  startCallWatch();
  armConnectWatchdog();
}

async function declineCall() {
  stopRing();
  try { await api('/api/calls/' + CALL.id + '/answer', { method: 'POST', body: { accept: false } }); } catch (e) {}
  finishCall(null);
}

/* ---------------- signaling ---------------- */
function onCallRinging() { /* özümiz başlatan jaň — UI eýýäm görkezilýär */ }

async function onCallAccepted(ev) {
  if (!CALL.id || ev.call.id !== CALL.id) return;
  if (CALL.role !== 'caller') return;
  setCallStatus(t('call_connecting'));
  stopRing();
  armConnectWatchdog();
  try {
    const offer = await CALL.pc.createOffer();
    await CALL.pc.setLocalDescription(offer);
    await sig('offer', { type: offer.type, sdp: offer.sdp });
  } catch (e) { finishCall(t('call_failed')); }
}

async function onCallSignal(ev) {
  if (!CALL.id || ev.callId !== CALL.id) return;
  if (!CALL.pc) { CALL.iceQueue.push(ev); return; }
  await applySignal(ev);
}

async function flushQueue() {
  const q = CALL.iceQueue.slice();
  CALL.iceQueue = [];
  for (const ev of q) await applySignal(ev);
}

async function applySignal(ev) {
  const pc = CALL.pc;
  if (!pc) return;
  try {
    if (ev.kind === 'offer') {
      if (pc.signalingState === 'have-local-offer') return; // glare — goýberilýär
      await pc.setRemoteDescription(new RTCSessionDescription(ev.data));
      CALL.offerSet = true;
      const ans = await pc.createAnswer();
      await pc.setLocalDescription(ans);
      await sig('answer', { type: ans.type, sdp: ans.sdp });
      await flushIce();
    } else if (ev.kind === 'answer') {
      if (pc.signalingState === 'have-local-offer') await pc.setRemoteDescription(new RTCSessionDescription(ev.data));
      await flushIce();
    } else if (ev.kind === 'ice') {
      if (pc.remoteDescription) { await pc.addIceCandidate(new RTCIceCandidate(ev.data)).catch(() => {}); }
      else CALL.iceQueue.push(ev);
    }
  } catch (e) { /* gozegçilik */ }
}

/* media giç gelende (rugsat dialogy uzaga çekende) — täzeden gepleşik */
async function renegotiate() {
  const pc = CALL.pc;
  if (!pc || !pc.remoteDescription || pc.signalingState !== 'stable') return;
  try {
    const offer = await pc.createOffer();
    await pc.setLocalDescription(offer);
    await sig('offer', { type: offer.type, sdp: offer.sdp });
  } catch (e) {}
}

async function flushIce() {
  const pc = CALL.pc;
  if (!pc || !pc.remoteDescription) return;
  const q = CALL.iceQueue.filter(x => x.kind === 'ice');
  CALL.iceQueue = CALL.iceQueue.filter(x => x.kind !== 'ice');
  for (const x of q) { try { await pc.addIceCandidate(new RTCIceCandidate(x.data)); } catch (e) {} }
}

function applyCallEnded(call) {
  const wasActive = !!CALL.startedAt;
  const dur = wasActive ? Math.floor((Date.now() - CALL.startedAt) / 1000) : 0;
  let msg = t('call_ended');
  if (call && call.reason === 'declined') msg = t('call_declined_peer');
  if (call && call.reason === 'no_answer') msg = t('call_no_answer');
  if (call && call.reason === 'disconnected') msg = t('call_ended');
  cleanupCall();
  toast(dur > 0 ? msg + ' · ' + fmtDur(dur) : msg);
  if (window.loadChats) loadChats();
}

/* SSE ýitip bilse-de jaňyň gutaranyny anyklamak üçin her 6 sekuntda serwerden soraýarys */
function startCallWatch() {
  clearInterval(CALL.watchTimer);
  CALL.watchTimer = setInterval(async () => {
    if (!CALL.id) return;
    try {
      const r = await api('/api/calls/' + CALL.id);
      if (r && r.call && r.call.status === 'ended') applyCallEnded(r.call);
    } catch (e) {
      // jaň ýatdan aýryldy (404) — ýapýarys
      if (e && e.status === 404) applyCallEnded({ reason: 'ended' });
    }
  }, 6000);
}

function onCallEnded(ev) {
  if (!CALL.id || ev.call.id !== CALL.id) return;
  applyCallEnded(ev.call);
}

function fmtDur(s) {
  const m = Math.floor(s / 60), ss = s % 60;
  return (m < 10 ? '0' : '') + m + ':' + (ss < 10 ? '0' : '') + ss;
}

/* ---------------- controls ---------------- */
function toggleMute() {
  CALL.muted = !CALL.muted;
  if (CALL.local) CALL.local.getAudioTracks().forEach(tr => tr.enabled = !CALL.muted);
  renderCallActions();
  setCallNote(CALL.muted ? t('call_mic_off') : '');
}

function toggleCam() {
  CALL.camOff = !CALL.camOff;
  if (CALL.local) CALL.local.getVideoTracks().forEach(tr => tr.enabled = !CALL.camOff);
  const lv = $('#callLocalVideo'); if (lv) lv.style.opacity = CALL.camOff ? '0' : '1';
  renderCallActions();
}

async function hangupCall() {
  if (CALL.id) { try { await api('/api/calls/' + CALL.id + '/end', { method: 'POST', body: { reason: 'hangup' } }); } catch (e) {} }
  const dur = CALL.startedAt ? Math.floor((Date.now() - CALL.startedAt) / 1000) : 0;
  cleanupCall();
  toast(dur > 0 ? t('call_ended') + ' · ' + fmtDur(dur) : t('call_cancelled'));
}

function finishCall(msg) {
  cleanupCall();
  if (msg) toast(msg);
}

function cleanupCall() {
  stopRing();
  clearInterval(CALL.timer); CALL.timer = null;
  clearInterval(CALL.iceTimer); CALL.iceTimer = null;
  clearInterval(CALL.watchTimer); CALL.watchTimer = null;
  clearTimeout(CALL.timeout); CALL.timeout = null;
  clearTimeout(CALL.stallTimer); CALL.stallTimer = null;
  clearTimeout(CALL.giveUpTimer); CALL.giveUpTimer = null;
  clearTimeout(CALL.recoverTimer); CALL.recoverTimer = null;
  CALL.recoverCount = 0;
  if (CALL.pc) { try { CALL.pc.close(); } catch (e) {} CALL.pc = null; }
  if (CALL.local) { CALL.local.getTracks().forEach(tr => { try { tr.stop(); } catch (e) {} }); CALL.local = null; }
  CALL.remoteStream = null;
  CALL.id = null; CALL.chatId = null; CALL.peerId = null; CALL.peer = null;
  CALL.role = null; CALL.state = 'idle'; CALL.startedAt = 0;
  CALL.muted = false; CALL.camOff = false; CALL.connected = false; CALL.iceQueue = []; CALL.offerSet = false;
  hideCallOverlay();
}

/* Gelýän jaňy her 4 sekuntda barlaýarys — SSE gijikse-de jaň ýitmeýär */
function startIncomingPoll() {
  clearInterval(CALL.inPollTimer);
  CALL.inPollTimer = setInterval(async () => {
    if (CALL.state !== 'idle' || document.visibilityState !== 'visible') return;
    try {
      const r = await api('/api/calls/incoming');
      if (r && r.call && r.call.status === 'ringing' && CALL.state === 'idle') {
        onCallIncoming({ call: r.call, chatId: r.call.chatId, from: r.from });
      }
    } catch (e) {}
  }, 4000);
}
startIncomingPoll();

/* sahypa yza gaýdyp görkezilende — birikme ýok bolsa dikeldýäris */
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState !== 'visible') return;
  if (!CALL.id || !CALL.pc) return;
  if (CALL.connected && CALL.pc.connectionState !== 'connected') recoverIce(CALL.pc);
});

/* brauzer ýapylýarka jaňy dogry gutarýarys */
window.addEventListener('beforeunload', () => {
  if (CALL.id) { try { navigator.sendBeacon('/api/calls/' + CALL.id + '/end', new Blob(['{"reason":"closed"}'], { type: 'application/json' })); } catch (e) {} }
});
