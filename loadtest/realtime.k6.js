// Prueba de Realtime: mantiene N conexiones en vivo como lo hace la campanita de Flowboard.
// SOLO contra un proyecto de PRUEBA.
// Uso: k6 run -e SUPABASE_URL=... -e ANON_KEY=... -e TEST_PASSWORD=... -e USERS=150 realtime.k6.js
import http from 'k6/http';
import ws from 'k6/ws';
import { check } from 'k6';
import { Trend, Rate, Counter } from 'k6/metrics';

const URL = __ENV.SUPABASE_URL, KEY = __ENV.ANON_KEY, PASS = __ENV.TEST_PASSWORD;
const USERS = parseInt(__ENV.USERS || '150', 10);

const tJoin = new Trend('t_unirse_canal', true);
const joinOk = new Rate('canal_ok');
const dropped = new Counter('conexiones_caidas');

export const options = {
  scenarios: {
    vivo: {
      executor: 'ramping-vus',
      startVUs: 0,
      stages: [
        { duration: '2m', target: USERS },
        { duration: '8m', target: USERS },
        { duration: '2m', target: Math.round(USERS * 1.5) },
        { duration: '3m', target: Math.round(USERS * 1.5) },
        { duration: '1m', target: 0 },
      ],
    },
  },
  thresholds: { canal_ok: ['rate>0.99'], t_unirse_canal: ['p(95)<2000'], conexiones_caidas: ['count<5'] },
};

export default function () {
  const email = `carga${String(((__VU - 1) % USERS) + 1).padStart(3, '0')}@prueba.invalid`;
  const r = http.post(`${URL}/auth/v1/token?grant_type=password`, JSON.stringify({ email, password: PASS }), { headers: { apikey: KEY, 'Content-Type': 'application/json' } });
  if (!check(r, { 'login 200': (x) => x.status === 200 })) return;
  const token = r.json('access_token');
  const wsUrl = URL.replace('https://', 'wss://') + `/realtime/v1/websocket?apikey=${KEY}&vsn=1.0.0`;
  const topic = 'realtime:inbox-' + __VU;
  let t0 = 0, joined = false;

  const res = ws.connect(wsUrl, {}, (socket) => {
    socket.on('open', () => {
      t0 = Date.now();
      socket.send(JSON.stringify({
        topic, event: 'phx_join', ref: '1', join_ref: '1',
        payload: { config: { broadcast: { self: false }, presence: { key: '' }, postgres_changes: [{ event: 'INSERT', schema: 'public', table: 'notification_events' }] }, access_token: token },
      }));
      socket.setInterval(() => socket.send(JSON.stringify({ topic: 'phoenix', event: 'heartbeat', payload: {}, ref: String(Date.now()) })), 25000);
    });
    socket.on('message', (m) => {
      let msg; try { msg = JSON.parse(m); } catch (e) { return; }
      if (msg.event === 'phx_reply' && msg.topic === topic && !joined) {
        joined = true;
        const ok = msg.payload && msg.payload.status === 'ok';
        joinOk.add(ok);
        tJoin.add(Date.now() - t0);
      }
    });
    socket.on('error', () => dropped.add(1));
    socket.on('close', () => { if (!joined) joinOk.add(false); });
    socket.setTimeout(() => socket.close(), 4 * 60 * 1000); // cada VU mantiene 4 min y se reconecta
  });
  check(res, { 'ws 101': (x) => x && x.status === 101 });
}
