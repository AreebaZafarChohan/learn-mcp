const { Client } = require('pg');
const fs = require('fs');
const txt = fs.readFileSync('.dev.vars','utf8');
const m = txt.match(/^DATABASE_URL=(.+)$/m);
const url = m[1].trim();
(async () => {
  const c = new Client({ connectionString: url, ssl: { rejectUnauthorized: false } });
  await c.connect();
  const r = await c.query("SELECT org_id, count(*)::int AS n FROM customers GROUP BY org_id ORDER BY org_id");
  console.log('CUSTOMER ORGS:', JSON.stringify(r.rows, null, 2));
  const p = await c.query("SELECT org_id, count(*)::int AS n FROM products GROUP BY org_id ORDER BY org_id");
  console.log('PRODUCT ORGS:', JSON.stringify(p.rows, null, 2));
  const o = await c.query("SELECT org_id, count(*)::int AS n FROM orders GROUP BY org_id ORDER BY org_id");
  console.log('ORDER ORGS:', JSON.stringify(o.rows, null, 2));
  await c.end();
})().catch(e => console.error('ERR', e.message));
