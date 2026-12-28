-- Isolated stock read trial. Does not read or modify existing backup tables.
begin;
create schema if not exists dmj_stock_trial;
revoke all on schema dmj_stock_trial from public;

create table if not exists dmj_stock_trial.sheet_rows (
  sheet_row integer primary key check (sheet_row >= 3),
  sku text not null check (sku <> ''),
  qty_store bigint not null,
  qty_warehouse bigint not null,
  price numeric not null
);
alter table dmj_stock_trial.sheet_rows enable row level security;
revoke all on dmj_stock_trial.sheet_rows from public;

create index if not exists sheet_rows_sku_last
  on dmj_stock_trial.sheet_rows (sku, sheet_row desc);

-- Preserve the spreadsheet reader's last-row-wins behavior for duplicate SKUs.
create or replace view dmj_stock_trial.current_stock
with (security_invoker = true)
as
select distinct on (sku) sku, qty_store, qty_warehouse, price, sheet_row
from dmj_stock_trial.sheet_rows
order by sku, sheet_row desc;
revoke all on dmj_stock_trial.current_stock from public;
commit;
