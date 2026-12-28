import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import { performance } from 'node:perf_hooks';

// Run against an isolated in-memory PostgreSQL engine (PGlite).
const [, , enginePath, inputPath] = process.argv;
if (!enginePath || !inputPath) {
  throw new Error('Usage: node scripts/stock-read-trial.mjs <PGlite dist/index.js> <Sheets values JSON>');
}

const { PGlite } = await import(pathToFileURL(enginePath).href);
const input = JSON.parse(await readFile(inputPath, 'utf8'));
assert(Array.isArray(input) && input.length >= 2, 'Expected B2:I rows, including the header');
assert.equal(input[0][0], 'รหัสสินค้า', 'Expected header in cell B2');

function stockFromSheet(row, index) {
  const sku = String(row[0] || '').trim().toUpperCase();
  if (!sku) return null;
  return {
    sheet_row: index + 3,
    sku,
    qty_store: parseInt(row[5]) || 0,
    qty_warehouse: parseInt(row[6]) || 0,
    price: parseFloat(row[7]) || 0,
  };
}

const items = input.slice(1).map(stockFromSheet).filter(Boolean);
assert(items.length, 'Expected nonempty stock data');

const db = new PGlite();
try {
  await db.exec(await readFile(new URL('../supabase/stock_read_trial.sql', import.meta.url), 'utf8'));
  await db.query(`
    insert into dmj_stock_trial.sheet_rows (sheet_row, sku, qty_store, qty_warehouse, price)
    select sheet_row, sku, qty_store, qty_warehouse, price
    from jsonb_to_recordset($1::jsonb)
         as r(sheet_row integer, sku text, qty_store bigint, qty_warehouse bigint, price numeric)
  `, [JSON.stringify(items)]);

  // Execute the current Apps Script reader over the same export for comparison.
  const source = await readFile(new URL('../appsscript_complete.gs', import.meta.url), 'utf8');
  const currentReader = source.match(/^function readQtyByLocation_\(\) \{[\s\S]*?^}/m)?.[0];
  assert(currentReader, 'Current stock reader was not found');
  const spreadsheetApp = {
    openById: () => ({
      getSheetByName: () => ({
        getLastRow: () => input.length + 1,
        getRange: () => ({ getValues: () => input }),
      }),
    }),
  };
  const current = new Function('SpreadsheetApp', 'SHEET_ID', 'SHEET_PRODUCTS',
    currentReader + '\nreturn readQtyByLocation_();')(spreadsheetApp, 'trial', 'trial');
  delete current['รหัสสินค้า'];

  const result = await db.query('select * from dmj_stock_trial.current_stock');
  assert.equal(result.rows.length, Object.keys(current).length);
  for (const row of result.rows) {
    assert(Object.hasOwn(current, row.sku), 'Unexpected SKU in PostgreSQL trial');
    assert.deepEqual(
      [Number(row.qty_store), Number(row.qty_warehouse), Number(row.price)],
      [current[row.sku].qtyStore, current[row.sku].qtyWH, current[row.sku].price],
      'Inventory value differs',
    );
  }

  const sku = items.at(-1).sku;
  const query = 'select * from dmj_stock_trial.current_stock where sku = $1';
  const lookup = await db.query(query, [sku]);
  assert.equal(lookup.rows.length, 1);
  assert.equal(lookup.rows[0].sheet_row, items.at(-1).sheet_row);
  const times = [];
  for (let i = 0; i < 30; i++) {
    const start = performance.now();
    await db.query(query, [items[(i * 173) % items.length].sku]);
    times.push(performance.now() - start);
  }
  times.sort((a, b) => a - b);
  console.log(JSON.stringify({
    inputRows: input.length - 1,
    skuRows: items.length,
    distinctSkus: result.rows.length,
    duplicateRows: items.length - result.rows.length,
    quantityAndPriceMismatches: 0,
    localLookupMedianMs: Number(times[14].toFixed(2)),
  }, null, 2));
} finally {
  await db.close();
}
