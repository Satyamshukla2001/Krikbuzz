// Run against a started server: BASE=http://localhost:3000 npm test
const test = require('node:test'), assert = require('node:assert'), WebSocket = require('ws');
const B = process.env.BASE || 'http://localhost:3000';
const get = async p => (await fetch(B + p)).json();
const post = (p, d, t) => fetch(B + p, { method: 'POST', headers: { authorization: 'Bearer ' + t }, body: JSON.stringify(d) });
test('health, match listing, and replay order', async () => {
  assert.equal((await get('/api/health')).status, 'ok');
  const { matches } = await get('/api/matches');
  assert.equal(matches[0].id, 'demo');
  const { balls } = await get('/api/matches/demo/balls?since=0');
  balls.slice(1).forEach((b, i) => assert.ok(b.seq > balls[i].seq));
  const first = await new Promise((resolve, reject) => {
    const ws = new WebSocket(B.replace(/^http/, 'ws') + '/ws?matchId=demo&since=0');
    const timeout = setTimeout(() => { ws.close(); reject(new Error('No replay message received')); }, 6000);
    ws.once('message', raw => {
      clearTimeout(timeout);
      try {
        const ball = JSON.parse(raw);
        assert.equal(ball.type, 'ball');
        assert.ok(Number.isInteger(ball.seq) && ball.seq > 0);
        resolve(ball);
      } catch (error) { reject(error); }
      ws.close();
    });
    ws.once('error', reject);
  });
  assert.ok(balls.length === 0 || first.seq <= balls[0].seq);
});
test('auth, roles, abuse block and rate limit', async () => {
  const email = `t${Date.now()}@x.in`;
  const r = await post('/api/auth/signup', { email, password: 'secret1', name: 'T' });
  const signedUp = await r.json();
  assert.equal(signedUp.user.role, 'fan');
  const login = await post('/api/auth/login', { email, password: 'secret1' });
  const { token } = await login.json();
  assert.equal(login.status, 200);
  assert.equal((await post('/api/matches/demo/ask', { question: 'who is the top scorer?' }, 'not.a.valid.token')).status, 401);
  const ask = await post('/api/matches/demo/ask', { question: 'who is the top scorer?' }, token);
  assert.equal(typeof (await ask.json()).answer, 'string');
  assert.ok(Array.isArray((await get('/api/matches/demo/leaderboard')).leaderboard));
  assert.equal((await post('/api/matches/demo/predictions', { innings: 1, over: 1, bucket: 'invalid' }, token)).status, 400);
  assert.equal((await post('/api/matches/demo/simulate', {}, token)).status, 403);
  assert.equal((await post('/api/matches/demo/chat', { text: 'you idiot' }, token)).status, 422);
  const codes = [];
  for (let i = 0; i < 6; i++) codes.push((await post('/api/matches/demo/chat', { text: 'go lions' }, token)).status);
  assert.ok(codes.includes(429));
});
