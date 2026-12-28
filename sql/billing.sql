-- Decor Dreams billing. Run after setup.sql. Safe to run again.

alter table dd_designs add column if not exists rate numeric(12,2) check (rate >= 0);
alter table dd_designs add column if not exists hsn text not null default '';

create table if not exists dd_bills (
  id           uuid primary key,
  no           bigint not null unique,
  bill_date    date not null default current_date,
  customer     text not null,
  phone        text not null default '',
  address      text not null default '',
  gstin        text not null default '',
  items        jsonb not null,
  subtotal     numeric(14,2) not null,
  discount     numeric(14,2) not null default 0,
  gst          numeric(5,2) not null default 0,
  igst         boolean not null default false,
  tax          numeric(14,2) not null default 0,
  round_off    numeric(6,2) not null default 0,
  total        numeric(14,2) not null,
  paid         numeric(14,2) not null default 0,
  status       text not null default 'Active' check (status in ('Active','Cancelled')),
  order_no     bigint,
  by_email     text,
  created_at   timestamptz not null default now()
);
create table if not exists dd_firm (
  id   int primary key default 1 check (id = 1),
  data jsonb not null
);

create or replace function dd_put_back(p_items jsonb) returns void
language plpgsql security definer set search_path = '' as $$
declare i jsonb;
begin
  for i in select * from jsonb_array_elements(p_items) loop
    continue when not exists (select 1 from public.dd_designs where id = (i->>'design_id')::uuid);
    if not public.dd_rack_ok(i->>'rack') then raise exception 'Rack % no longer exists, so its boxes cannot go back. Add the rack again in Settings.', i->>'rack'; end if;
    insert into public.dd_stock values ((i->>'design_id')::uuid, i->>'rack', (i->>'boxes')::int)
    on conflict (design_id, rack) do update set boxes = public.dd_stock.boxes + excluded.boxes;
  end loop;
end $$;

-- save a bill and deduct its boxes. p_edit replaces an existing bill: old boxes go back first.
create or replace function dd_save_bill(p_id uuid, p_data jsonb, p_order uuid, p_edit boolean) returns bigint
language plpgsql security definer set search_path = '' as $$
declare
  b public.dd_bills; o public.dd_orders; d public.dd_designs; i jsonb; v_new boolean; v_lines jsonb := '[]'; v_no bigint;
  v_n int; v_free int; v_rate numeric; v_sub numeric := 0; v_disc numeric; v_gst numeric; v_igst boolean; v_taxable numeric; v_tax numeric; v_total numeric; v_paid numeric; v_boxes int := 0;
begin
  if public.dd_role() is null then raise exception 'Not allowed'; end if;
  if coalesce(trim(p_data->>'customer'), '') = '' then raise exception 'Enter the customer name'; end if;
  if jsonb_typeof(p_data->'items') is distinct from 'array' or jsonb_array_length(p_data->'items') = 0 then raise exception 'Add at least one item'; end if;
  perform pg_advisory_xact_lock(hashtext('dd_bills'));
  select * into b from public.dd_bills where id = p_id for update;
  v_new := not found;
  if not v_new and not p_edit then return b.no; end if;
  if v_new and p_edit then raise exception 'This bill was deleted'; end if;
  if not v_new and public.dd_role() <> 'owner' then raise exception 'Only the owner can edit a saved bill'; end if;
  if not v_new and b.status <> 'Active' then raise exception 'This bill is cancelled'; end if;

  perform 1 from public.dd_designs where id in (
    select (x->>'design_id')::uuid from jsonb_array_elements(p_data->'items' || coalesce(b.items, '[]')) x
    union select design_id from public.dd_orders where id = p_order) order by id for update;
  if not v_new then perform public.dd_put_back(b.items); end if;
  if v_new and p_order is not null then
    select * into o from public.dd_orders where id = p_order for update;
    if not found or o.status <> 'Reserved' then raise exception 'This order is already closed'; end if;
    update public.dd_orders set status = 'Dispatched', closed_at = now() where id = p_order;
  end if;

  for i in select * from jsonb_array_elements(p_data->'items') loop
    if coalesce(i->>'boxes', '') !~ '^[1-9][0-9]{0,6}$' then raise exception 'Enter a whole number of boxes'; end if;
    v_n := (i->>'boxes')::int; v_rate := round((i->>'rate')::numeric, 2);
    if v_rate is null or v_rate < 0 then raise exception 'Enter a rate for every item'; end if;
    select * into d from public.dd_designs where id = (i->>'design_id')::uuid;
    if not found then raise exception 'One of the designs was deleted. Remove it from the bill.'; end if;
    select coalesce((select boxes from public.dd_stock where design_id = d.id and rack = i->>'rack'), 0) - public.dd_held(d.id, i->>'rack') into v_free;
    if v_n > v_free then raise exception 'Only % of % free in %', public.dd_boxes(greatest(v_free, 0)), d.code, i->>'rack'; end if;
    delete from public.dd_stock where design_id = d.id and rack = i->>'rack' and boxes = v_n;
    if not found then update public.dd_stock set boxes = boxes - v_n where design_id = d.id and rack = i->>'rack'; end if;
    v_lines := v_lines || jsonb_build_array(jsonb_build_object('design_id', d.id, 'code', d.code, 'name', d.name, 'size', d.size, 'pcs', d.pcs, 'hsn', d.hsn, 'rack', i->>'rack', 'boxes', v_n, 'rate', v_rate));
    v_sub := v_sub + v_n * v_rate; v_boxes := v_boxes + v_n;
  end loop;

  v_disc := round(coalesce((p_data->>'discount')::numeric, 0), 2); v_gst := round(coalesce((p_data->>'gst')::numeric, 0), 2);
  v_igst := coalesce((p_data->>'igst')::boolean, false);
  if v_disc < 0 or v_disc > v_sub then raise exception 'Discount cannot be more than the items total'; end if;
  if v_gst < 0 or v_gst > 100 then raise exception 'Check the GST percent'; end if;
  v_taxable := v_sub - v_disc;
  v_tax := case when v_igst then round(v_taxable * v_gst / 100, 2) else 2 * round(v_taxable * v_gst / 200, 2) end;
  v_total := round(v_taxable + v_tax);
  v_paid := round(coalesce((p_data->>'paid')::numeric, 0), 2);
  if v_paid < 0 or v_paid > v_total then raise exception 'Paid amount cannot be more than the bill total'; end if;

  if v_new then select coalesce(max(no), 0) + 1 into v_no from public.dd_bills; else v_no := b.no; end if;
  insert into public.dd_bills(id, no, bill_date, customer, phone, address, gstin, items, subtotal, discount, gst, igst, tax, round_off, total, paid, order_no, by_email)
  values (p_id, v_no, coalesce((p_data->>'date')::date, current_date), trim(p_data->>'customer'), coalesce(trim(p_data->>'phone'), ''), coalesce(trim(p_data->>'address'), ''),
    upper(coalesce(trim(p_data->>'gstin'), '')), v_lines, v_sub, v_disc, v_gst, v_igst, v_tax, v_total - v_taxable - v_tax, v_total, v_paid, o.no, auth.jwt()->>'email')
  on conflict (id) do update set bill_date = excluded.bill_date, customer = excluded.customer, phone = excluded.phone, address = excluded.address, gstin = excluded.gstin,
    items = excluded.items, subtotal = excluded.subtotal, discount = excluded.discount, gst = excluded.gst, igst = excluded.igst, tax = excluded.tax,
    round_off = excluded.round_off, total = excluded.total, paid = excluded.paid;
  perform public.dd_note('Bill ' || v_no || case when v_new then ': ' else ' edited: ' end || public.dd_boxes(v_boxes) || ' (' ||
    (select string_agg((x->>'boxes') || ' ' || (x->>'code') || ' from ' || (x->>'rack'), ', ') from jsonb_array_elements(v_lines) x) || ')');
  return v_no;
end $$;

create or replace function dd_cancel_bill(p_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare b public.dd_bills;
begin
  if public.dd_role() is distinct from 'owner' then raise exception 'Only the owner can cancel a bill'; end if;
  perform pg_advisory_xact_lock(hashtext('dd_bills'));
  select * into b from public.dd_bills where id = p_id for update;
  if not found or b.status <> 'Active' then raise exception 'This bill is already cancelled'; end if;
  perform 1 from public.dd_designs where id in (select (x->>'design_id')::uuid from jsonb_array_elements(b.items) x) order by id for update;
  perform public.dd_put_back(b.items);
  update public.dd_bills set status = 'Cancelled' where id = p_id;
  perform public.dd_note('Bill ' || b.no || ' cancelled, boxes put back in their racks');
end $$;

create or replace function dd_pay_bill(p_id uuid, p_amount numeric) returns void
language plpgsql security definer set search_path = '' as $$
declare b public.dd_bills;
begin
  if public.dd_role() is null then raise exception 'Not allowed'; end if;
  select * into b from public.dd_bills where id = p_id for update;
  if not found or b.status <> 'Active' then raise exception 'This bill is cancelled'; end if;
  if p_amount is null or p_amount <= 0 or b.paid + round(p_amount, 2) > b.total then raise exception 'Enter an amount up to the balance'; end if;
  update public.dd_bills set paid = paid + round(p_amount, 2) where id = p_id;
  perform public.dd_note('Bill ' || b.no || ': payment of Rs. ' || round(p_amount, 2));
end $$;

create or replace function dd_clear_samples() returns void
language plpgsql security definer set search_path = '' as $$
begin
  if public.dd_role() is distinct from 'owner' then raise exception 'Not allowed'; end if;
  delete from public.dd_bills b where not exists (select 1 from jsonb_array_elements(b.items) x
    where not exists (select 1 from public.dd_designs d where d.id = (x->>'design_id')::uuid and d.sample));
  delete from public.dd_orders where design_id in (select id from public.dd_designs where sample);
  delete from public.dd_designs where sample;
end $$;

alter table dd_bills enable row level security;
alter table dd_firm enable row level security;
revoke all on dd_bills, dd_firm from anon, authenticated;
grant select on dd_bills to authenticated;
grant select, insert, update on dd_firm to authenticated;
drop policy if exists dd_bills_read on dd_bills;
create policy dd_bills_read on dd_bills for select to authenticated using ((select dd_role()) is not null);
drop policy if exists dd_firm_read on dd_firm;
create policy dd_firm_read on dd_firm for select to authenticated using ((select dd_role()) is not null);
drop policy if exists dd_firm_add on dd_firm;
create policy dd_firm_add on dd_firm for insert to authenticated with check ((select dd_role()) = 'owner');
drop policy if exists dd_firm_edit on dd_firm;
create policy dd_firm_edit on dd_firm for update to authenticated using ((select dd_role()) = 'owner') with check ((select dd_role()) = 'owner');
revoke all on function dd_put_back(jsonb) from public, anon, authenticated;
revoke all on function dd_save_bill(uuid,jsonb,uuid,boolean), dd_cancel_bill(uuid), dd_pay_bill(uuid,numeric), dd_clear_samples() from public, anon;
grant execute on function dd_save_bill(uuid,jsonb,uuid,boolean), dd_cancel_bill(uuid), dd_pay_bill(uuid,numeric), dd_clear_samples() to authenticated;
