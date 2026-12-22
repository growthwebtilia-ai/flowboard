// Prueba de carga de Flowboard con k6 (https://k6.io). SOLO contra un proyecto de PRUEBA.
// Uso: k6 run -e SUPABASE_URL=... -e ANON_KEY=... -e TEST_PASSWORD=... -e BOARD_ID=... -e USERS=150 flowboard.k6.js
import http from 'k6/http';
import { check, sleep } from 'k6';
import { Trend, Rate } from 'k6/metrics';

const URL = __ENV.SUPABASE_URL, KEY = __ENV.ANON_KEY, PASS = __ENV.TEST_PASSWORD, BOARD = __ENV.BOARD_ID;
const USERS = parseInt(__ENV.USERS || '150', 10);

const tLoad = new Trend('t_cargar_tablero', true);
const tWrite = new Trend('t_escritura', true);
const errs = new Rate('errores');

export const options = {
  scenarios: {
    equipo: {
      executor: 'ramping-vus',
      startVUs: 0,
      stages: [
        { duration: '2m', target: USERS },       // sube hasta el total
        { duration: '10m', target: USERS },      // sostiene
        { duration: '2m', target: Math.round(USERS * 1.5) }, // empuja 50 % más
        { duration: '3m', target: Math.round(USERS * 1.5) },
        { duration: '1m', target: 0 },
      ],
    },
  },
  thresholds: {
    http_req_failed: ['rate<0.01'],
    http_req_duration: ['p(95)<800'],
    t_cargar_tablero: ['p(95)<1200'],
    errores: ['rate<0.01'],
  },
};

const H = (tok) => ({ headers: { apikey: KEY, Authorization: `Bearer ${tok || KEY}`, 'Content-Type': 'application/json', Prefer: 'return=minimal' } });
let token = null, me = null, itemIds = [];

function login() {
  const email = `carga${String(((__VU - 1) % USERS) + 1).padStart(3, '0')}@prueba.invalid`;
  const r = http.post(`${URL}/auth/v1/token?grant_type=password`, JSON.stringify({ email, password: PASS }), { headers: { apikey: KEY, 'Content-Type': 'application/json' } });
  const ok = check(r, { 'login 200': (x) => x.status === 200 });
  errs.add(!ok);
  if (ok) { token = r.json('access_token'); me = r.json('user.id'); }
}

function loadBoard() {
  const g = (p) => http.get(`${URL}/rest/v1/${p}`, H(token));
  const rs = [
    g(`groups?select=*&board_id=eq.${BOARD}&order=position`),
    g(`items?select=*&board_id=eq.${BOARD}&order=position`),
    g(`board_columns?select=*&board_id=eq.${BOARD}`),
    g(`notification_events?select=id,type,payload,created_at,read_at&order=created_at.desc&limit=40`),
  ];
  rs.forEach((r) => { const ok = r.status === 200; errs.add(!ok); tLoad.add(r.timings.duration); });
  try { itemIds = rs[1].json().map((i) => i.id); } catch (e) { /* sin datos */ }
}

function write() {
  if (!itemIds.length) return;
  const id = itemIds[Math.floor(Math.random() * itemIds.length)];
  const states = ['Sin empezar', 'En curso', 'Hecho'];
  let r = http.patch(`${URL}/rest/v1/items?id=eq.${id}`, JSON.stringify({ status: states[Math.floor(Math.random() * 3)] }), H(token));
  tWrite.add(r.timings.duration); errs.add(r.status >= 300);
  if (Math.random() < 0.3) {
    r = http.post(`${URL}/rest/v1/item_comments`, JSON.stringify({ item_id: id, author_id: me, body: 'Mensaje de carga' }), H(token));
    tWrite.add(r.timings.duration); errs.add(r.status >= 300);
  }
}

export default function () {
  if (!token) login();
  if (!token) { sleep(5); return; }
  loadBoard();                 // abrir el tablero
  for (let i = 0; i < 6; i++) { // ~1 minuto de uso: lee y de vez en cuando escribe
    sleep(5 + Math.random() * 10);
    if (Math.random() < 0.35) write(); else loadBoard();
  }
}
