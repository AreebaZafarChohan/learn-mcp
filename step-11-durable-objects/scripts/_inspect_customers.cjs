const { Client } = require('pg');
const fs = require('fs');
const txt = fs.readFileSync('.dev.vars','utf8');
const m = txt.match(/^DATABASE_URL=(.+)$/m);
const url = m[1].trim();
(async () => {
  const c = new Client({ connectionString: url, ssl: { rejectUnauthorized: false } });
  await c.connect();
  const r = await c.query("SELECT org_id, customer_id, name, email, city FROM customers ORDER BY org_id, customer_id LIMIT 40");
  console.log(JSON.stringify(r.rows, null, 2));
  await c.end();
})().catch(e => console.error('ERR', e.message));
