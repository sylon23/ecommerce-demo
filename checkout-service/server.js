const express = require('express');
const cookieParser = require('cookie-parser');
const { recordCartRead, recordCartWrite, recordOrderOutcome } = require('./app-metrics');
const { info, warn, requestLogMiddleware } = require('./logger');
const Database = require('better-sqlite3');
const path = require('path');
const { randomUUID } = require('crypto');

const app = express();
const PORT = process.env.PORT || 3003;
const CHECKOUT_FAIL_RATE = parseFloat(process.env.CHECKOUT_FAIL_RATE || '0', 10);
const SESSION_COOKIE = 'obsv_sid';

const DB_PATH = process.env.DB_PATH || path.join(__dirname, 'data', 'shop.db');
const db = new Database(DB_PATH);
// WAL appends to one log file instead of creating, fsyncing and deleting a
// rollback journal on every write; NORMAL syncs at checkpoints, not per commit.
db.pragma('journal_mode = WAL');
db.pragma('synchronous = NORMAL');

db.exec(`
  CREATE TABLE IF NOT EXISTS orders (
    id TEXT PRIMARY KEY,
    session_id TEXT NOT NULL,
    items TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'created',
    created_at TEXT NOT NULL
  );
  CREATE TABLE IF NOT EXISTS carts (
    session_id TEXT PRIMARY KEY,
    items TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );
`);

function getOrCreateSessionId(req, res) {
  let sid = req.cookies && req.cookies[SESSION_COOKIE];
  if (!sid) {
    sid = randomUUID();
    res.setHeader('Set-Cookie', `${SESSION_COOKIE}=${sid}; Path=/; HttpOnly; SameSite=Lax`);
  }
  return sid;
}

app.use(cookieParser());
app.use(express.json());
app.use(requestLogMiddleware());

app.get('/health', function health(req, res) {
  res.json({ status: 'ok', service: 'checkout-service' });
});

app.get('/cart', function getCart(req, res) {
  recordCartRead();
  const sessionId = getOrCreateSessionId(req, res);
  const row = db.prepare('SELECT items FROM carts WHERE session_id = ?').get(sessionId);
  const items = row ? JSON.parse(row.items) : [];
  info('cart_read', { line_items: items.length });
  res.json(items);
});

app.post('/cart', function saveCart(req, res) {
  const sessionId = getOrCreateSessionId(req, res);
  const items = Array.isArray(req.body.items) ? req.body.items : [];
  recordCartWrite(items.length);
  const now = new Date().toISOString();
  db.prepare(
    'INSERT INTO carts (session_id, items, updated_at) VALUES (?, ?, ?) ON CONFLICT(session_id) DO UPDATE SET items = ?, updated_at = ?'
  ).run(sessionId, JSON.stringify(items), now, JSON.stringify(items), now);
  info('cart_saved', { line_items: items.length });
  res.json(items);
});

app.get('/debug', function debugDump(req, res) {
  const orders = db.prepare(
    'SELECT id, session_id, items, status, created_at FROM orders ORDER BY created_at DESC'
  ).all();
  const carts = db.prepare(
    'SELECT session_id, items, updated_at FROM carts ORDER BY updated_at DESC'
  ).all();
  res.json({
    orders: orders.map(r => ({ ...r, items: JSON.parse(r.items) })),
    carts: carts.map(r => ({ ...r, items: JSON.parse(r.items) })),
  });
});

app.get('/orders', function listOrders(req, res) {
  const limit = Math.min(parseInt(req.query.limit, 10) || 50, 100);
  const rows = db.prepare(
    'SELECT id, session_id, items, status, created_at FROM orders ORDER BY created_at DESC LIMIT ?'
  ).all(limit);
  const orders = rows.map(r => ({
    id: r.id,
    session_id: r.session_id,
    items: JSON.parse(r.items),
    status: r.status,
    createdAt: r.created_at,
  }));
  res.json(orders);
});

app.post('/orders', function createOrder(req, res) {
  const { items = [] } = req.body;
  const sessionId = getOrCreateSessionId(req, res);
  const simulate = (req.get('X-Simulate-Outcome') || req.query.simulate || '').toLowerCase();
  const forceFail = simulate === 'fail';
  const forceSuccess = simulate === 'success';
  const randomFail = !forceSuccess && CHECKOUT_FAIL_RATE > 0 && Math.random() < CHECKOUT_FAIL_RATE;

  if (forceFail || randomFail) {
    recordOrderOutcome(forceFail ? 'simulated_failure' : 'random_failure');
    warn('checkout_failed', {
      reason: forceFail ? 'simulated' : 'random',
      checkout_line_items: Array.isArray(items) ? items.length : 0,
    });
    return res.status(500).json({
      error: 'Simulated checkout failure',
      code: 'SIMULATED_FAILURE',
      simulate: forceFail ? 'requested' : 'random',
    });
  }

  const count = db.prepare('SELECT COUNT(*) as n FROM orders').get();
  const orderId = `ORD-${String((count && count.n) + 1).padStart(4, '0')}`;
  const now = new Date().toISOString();
  db.prepare(
    'INSERT INTO orders (id, session_id, items, status, created_at) VALUES (?, ?, ?, ?, ?)'
  ).run(orderId, sessionId, JSON.stringify(items), 'created', now);

  const order = { id: orderId, items, status: 'created', createdAt: now };
  recordOrderOutcome('success');
  info('order_created', { order_id: orderId, checkout_line_items: items.length });
  res.status(201).json(order);
});

app.listen(PORT, '0.0.0.0', () => {
  info('server_listening', { port: PORT, db_path: DB_PATH });
});
