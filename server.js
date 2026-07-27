const express = require('express');
const { Pool } = require('pg');

const app = express();
const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: { rejectUnauthorized: false },
});

(async () => {
  await pool.query(`
    CREATE TABLE IF NOT EXISTS fg_events (
      id             bigserial PRIMARY KEY,
      received_at    timestamptz NOT NULL DEFAULT now(),
      event_time_ist text,
      stage          text,
      present        boolean,
      variant        text,
      origin         text,
      at_start       boolean,
      extension_ran  boolean,
      note           text,
      subtotal       numeric,
      subtotal_start numeric,
      seconds_in_co  integer,
      cart_token     text,
      client_id      text,
      session_id     text,
      order_id       text,
      raw            jsonb
    );
    CREATE INDEX IF NOT EXISTS fg_events_cart ON fg_events (cart_token);
    CREATE INDEX IF NOT EXISTS fg_events_time ON fg_events (received_at);
  `);
  console.log('table ready');
})().catch(e => console.error('init failed', e.message));

app.use((req, res, next) => {
  res.set('Access-Control-Allow-Origin', '*');
  next();
});

app.use(express.text({ type: '*/*', limit: '100kb' }));

app.post('/fg-check', (req, res) => {
  res.status(204).end();

  let d;
  try { d = JSON.parse(req.body); }
  catch (e) { return console.error('bad payload', e.message); }

  const cartToken = String(d.cartToken || '').split('?')[0];

  pool.query(
    `INSERT INTO fg_events
       (event_time_ist, stage, present, variant, origin, at_start,
        extension_ran, note, subtotal, subtotal_start, seconds_in_co,
        cart_token, client_id, session_id, order_id, raw)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16)`,
    [
      d.event_time_ist ?? null,
      d.fg_stage ?? null,
      d.fg_present ?? null,
      d.fg_variant ?? null,
      d.fg_origin ?? null,
      d.fg_at_start ?? null,
      d.fg_extension_ran ?? null,
      d.fg_note ?? null,
      d.fg_subtotal ?? null,
      d.fg_subtotal_at_start ?? null,
      d.fg_seconds_in_checkout ?? null,
      cartToken || null,
      d.client_id ?? null,
      d.session_id ?? null,
      d.order_id ?? null,
      d,
    ]
  ).catch(e => console.error('insert failed', e.message));
});

// View your data in a browser
app.get('/recent', async (req, res) => {
  if (req.query.key !== process.env.VIEW_KEY) return res.status(403).send('nope');
  try {
    const r = await pool.query(
      `SELECT received_at, stage, present, origin, extension_ran,
              subtotal, seconds_in_co, cart_token, note
       FROM fg_events ORDER BY id DESC LIMIT 50`
    );
    res.json(r.rows);
  } catch (e) {
    res.status(500).send(e.message);
  }
});

// Summary of what's failing
app.get('/summary', async (req, res) => {
  if (req.query.key !== process.env.VIEW_KEY) return res.status(403).send('nope');
  try {
    const r = await pool.query(
      `SELECT origin, count(*) AS events, round(avg(subtotal)) AS avg_subtotal
       FROM fg_events
       WHERE stage = 'payment_info'
         AND received_at > now() - interval '7 days'
       GROUP BY origin ORDER BY 2 DESC`
    );
    res.json(r.rows);
  } catch (e) {
    res.status(500).send(e.message);
  }
});

app.get('/health', (_, res) => res.send('ok'));

app.listen(process.env.PORT || 3000);
