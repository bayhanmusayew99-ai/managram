const http = require('http');
const fs = require('fs');
const base = 'http://127.0.0.1:5173';
const aman = fs.readFileSync('data/token.txt', 'utf8').trim();
const merdan = fs.readFileSync('data/token_merdan.txt', 'utf8').trim();

function post(path, token, body) {
  return new Promise((resolve, reject) => {
    const data = JSON.stringify(body);
    const r = http.request(base + path, { method: 'POST', headers: { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(data), Authorization: 'Bearer ' + token } }, res => {
      let b = ''; res.on('data', c => b += c); res.on('end', () => resolve({ status: res.statusCode, body: b }));
    });
    r.on('error', reject); r.write(data); r.end();
  });
}

(async () => {
  const events = [];
  const r = http.get(base + '/api/events?token=' + merdan, res => {
    console.log('sse', res.statusCode, res.headers['content-type']);
    res.on('data', ch => {
      ch.toString().split('\n').filter(l => l.startsWith('data: ')).forEach(l => events.push(l.slice(6, 120)));
    });
  });
  r.on('error', e => console.log('err', e.message));
  setTimeout(async () => {
    console.log('before:', events.join(' || '));
    const c = await post('/api/calls', aman, { chatId: 'mxxa1jdj_b5081', video: false });
    console.log('create ->', c.status, c.body.slice(0, 100));
    setTimeout(() => {
      console.log('after:', events.join(' || '));
      process.exit(0);
    }, 2500);
  }, 1200);
})();
