-- Isolated archive trial. Source row identifies a record within a frozen export.
begin;
create schema if not exists dmj_history_trial;
revoke all on schema dmj_history_trial from public;

create table if not exists dmj_history_trial.order_lines (
  export_id text not null,
  source_row integer not null check (source_row >= 2),
  sale_date date not null,
  order_no text not null,
  status text not null,
  sku text not null,
  quantity numeric not null,
  line_total numeric not null,
  order_total numeric not null,
  primary key (export_id, source_row)
);
create index if not exists order_lines_lookup
  on dmj_history_trial.order_lines (export_id, order_no, source_row);
create index if not exists order_lines_month
  on dmj_history_trial.order_lines (export_id, sale_date);

create table if not exists dmj_history_trial.audit_events (
  export_id text not null,
  source_row integer not null check (source_row >= 2),
  occurred_at timestamptz not null,
  action text not null,
  actor text,
  resource text,
  detail text,
  primary key (export_id, source_row)
);
create index if not exists audit_events_recent
  on dmj_history_trial.audit_events (export_id, occurred_at desc, source_row desc);

-- Reconstruct order-level totals from the first row, as in rebuildSalesFromRaw.
create or replace view dmj_history_trial.orders
with (security_invoker = true)
as
select distinct on (export_id, order_no)
  export_id, order_no, sale_date, status, order_total, source_row
from dmj_history_trial.order_lines
order by export_id, order_no, source_row;

alter table dmj_history_trial.order_lines enable row level security;
alter table dmj_history_trial.audit_events enable row level security;
revoke all on all tables in schema dmj_history_trial from public;
commit;
