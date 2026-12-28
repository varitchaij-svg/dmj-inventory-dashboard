import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';

const [, , enginePath, inputPath] = process.argv;
if (!enginePath || !inputPath) {
  throw new Error('Usage: node scripts/history-read-trial.mjs <PGlite dist/index.js> <trial-export.json>');
}
const { PGlite } = await import(pathToFileURL(enginePath).href);
const { sale, audit } = JSON.parse(await readFile(inputPath, 'utf8'));
assert(sale.length && audit.length, 'Both exports must contain data');
const exportId = 'local-trial';

const db = new PGlite();
try {
  await db.exec(await readFile(new URL('../supabase/history_read_trial.sql', import.meta.url), 'utf8'));
  for (let attempt = 0; attempt < 2; attempt++) {
    await db.transaction(async tx => {
      await tx.query(`
        insert into dmj_history_trial.order_lines
        select $1, r.* from jsonb_to_recordset($2::jsonb) as r(
          source_row integer, sale_date date, order_no text, status text, sku text,
          quantity numeric, line_total numeric, order_total numeric)
        on conflict (export_id, source_row) do nothing
      `, [exportId, JSON.stringify(sale)]);
      await tx.query(`
        insert into dmj_history_trial.audit_events (export_id, source_row, occurred_at, action)
        select $1, r.* from jsonb_to_recordset($2::jsonb) as r(
          source_row integer, occurred_at timestamptz, action text)
        on conflict (export_id, source_row) do nothing
      `, [exportId, JSON.stringify(audit)]);
    });
  }

  const count = async table => Number((await db.query(
    `select count(*) from dmj_history_trial.${table} where export_id = $1`, [exportId],
  )).rows[0].count);
  assert.equal(await count('order_lines'), sale.length);
  assert.equal(await count('audit_events'), audit.length);

  const firstOrderLines = new Map();
  for (const row of [...sale].sort((a, b) => a.source_row - b.source_row)) {
    if (!firstOrderLines.has(row.order_no)) firstOrderLines.set(row.order_no, row);
  }
  const expected = new Map();
  for (const row of firstOrderLines.values()) {
    if (row.status !== 'Success') continue;
    const month = row.sale_date.slice(0, 7);
    const total = expected.get(month) ?? {count:0, sum:0};
    total.count++;
    total.sum += Number(row.order_total);
    expected.set(month, total);
  }
  const months = (await db.query(`
    select to_char(sale_date,'YYYY-MM') as month, count(*) as orders,
           sum(order_total) as order_total
    from dmj_history_trial.orders where export_id = $1 and status = 'Success'
    group by 1 order by 1
  `, [exportId])).rows;
  assert.equal(months.length, expected.size);
  for (const row of months) {
    const total = expected.get(row.month);
    assert.equal(Number(row.orders), total.count);
    assert(Math.abs(Number(row.order_total) - total.sum) < 0.005, 'Monthly order totals differ');
  }

  const skuTotals = new Map();
  for (const line of sale) {
    const order = firstOrderLines.get(line.order_no);
    if (!line.sku.trim() || order.status !== 'Success') continue;
    const key = order.sale_date.slice(0, 7) + ':' + line.sku.trim().toUpperCase();
    const total = skuTotals.get(key) ?? {quantity:0, revenue:0};
    total.quantity += Number(line.quantity);
    total.revenue += Number(line.line_total);
    skuTotals.set(key, total);
  }
  const skuRows = (await db.query(`
    select to_char(orders.sale_date,'YYYY-MM') as month, upper(trim(lines.sku)) as sku,
           sum(lines.quantity) as quantity, sum(lines.line_total) as revenue
    from dmj_history_trial.order_lines as lines
    join dmj_history_trial.orders as orders using (export_id, order_no)
    where lines.export_id = $1 and orders.status = 'Success' and trim(lines.sku) <> ''
    group by 1, 2
  `, [exportId])).rows;
  assert.equal(skuRows.length, skuTotals.size);
  for (const row of skuRows) {
    const total = skuTotals.get(row.month + ':' + row.sku);
    assert(total, 'Unexpected SKU and month');
    assert(Math.abs(Number(row.quantity) - total.quantity) < 0.000001, 'SKU quantity differs');
    assert(Math.abs(Number(row.revenue) - total.revenue) < 0.005, 'SKU revenue differs');
  }

  const sample = [...firstOrderLines.keys()].slice(0, 30);
  for (const key of sample) {
    const found = (await db.query(`
      select source_row from dmj_history_trial.order_lines
      where export_id = $1 and order_no = $2 order by source_row
    `, [exportId, key])).rows.map(row => row.source_row);
    assert.deepEqual(found, sale.filter(row => row.order_no === key).map(row => row.source_row).sort((a,b) => a-b));
  }
  const recent = (await db.query(`
    select source_row from dmj_history_trial.audit_events
    where export_id = $1 order by source_row desc limit 200
  `, [exportId])).rows.map(row => row.source_row);
  const expectedRecent = [...audit]
    .sort((a,b) => b.source_row - a.source_row)
    .slice(0, 200).map(row => row.source_row);
  assert.deepEqual(recent, expectedRecent);

  console.log(JSON.stringify({
    orderLines: sale.length, distinctOrders: firstOrderLines.size,
    completedOrders: months.reduce((n,row) => n + Number(row.orders),0),
    monthsChecked: months.length, skuMonthGroups: skuRows.length, auditEvents: audit.length,
    orderLookupsChecked: sample.length, recentAuditEventsChecked: recent.length,
    duplicateImportsAdded: 0,
  }, null, 2));
} finally {
  await db.close();
}
