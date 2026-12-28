-- Decor Dreams: tables, security and functions. Every name starts with dd_ so nothing else in the project is touched.
-- Safe to run again.

create table if not exists dd_users (
  user_id uuid primary key references auth.users(id) on delete cascade,
  email   text not null,
  role    text not null default 'staff' check (role in ('owner','staff'))
);
create table if not exists dd_sections (
  code  text primary key check (code ~ '^[A-Z0-9]{1,4}$'),
  name  text not null,
  racks int  not null check (racks between 1 and 99)
);
create table if not exists dd_designs (
  id         uuid primary key default gen_random_uuid(),
  code       text not null unique,
  name       text not null,
  category   text not null,
  size       text not null default '',
  pcs        int  not null default 1 check (pcs > 0),
  sample     boolean not null default false,
  created_at timestamptz not null default now()
);
create table if not exists dd_photos (
  id         uuid primary key default gen_random_uuid(),
  design_id  uuid not null references dd_designs(id) on delete cascade,
  path       text not null,
  feat       jsonb not null,
  created_at timestamptz not null default now()
);
create index if not exists dd_photos_design on dd_photos(design_id);
create table if not exists dd_stock (
  design_id uuid not null references dd_designs(id) on delete cascade,
  rack      text not null,
  boxes     int  not null check (boxes > 0),
  primary key (design_id, rack)
);
create table if not exists dd_orders (
  id         uuid primary key default gen_random_uuid(),
  no         bigint generated always as identity (start with 1001) unique,
  design_id  uuid references dd_designs(id) on delete set null,
  code       text not null,
  name       text not null,
  customer   text not null,
  boxes      int  not null check (boxes > 0),
  status     text not null default 'Reserved' check (status in ('Reserved','Dispatched','Cancelled')),
  picks      jsonb not null,
  by_email   text,
  created_at timestamptz not null default now(),
  closed_at  timestamptz
);
create index if not exists dd_orders_design on dd_orders(design_id) where status = 'Reserved';
create index if not exists dd_orders_new on dd_orders(created_at desc);
create table if not exists dd_moves (
  id       bigint generated always as identity primary key,
  text     text not null,
  by_email text,
  at       timestamptz not null default now()
);
create table if not exists dd_bot_numbers (
  phone text primary key check (phone ~ '^[0-9]{10,15}$'),
  name  text not null
);
create table if not exists dd_bot_seen (
  id text primary key,
  at timestamptz not null default now()
);

create or replace function dd_role() returns text
language sql stable security definer set search_path = '' as
$$ select role from public.dd_users where user_id = (select auth.uid()) $$;

create or replace function dd_note(p text) returns void
language sql security definer set search_path = '' as
$$ insert into public.dd_moves(text, by_email) values (p, auth.jwt()->>'email') $$;

create or replace function dd_boxes(n int) returns text
language sql immutable set search_path = '' as $$ select n || case when n = 1 then ' box' else ' boxes' end $$;

create or replace function dd_rack_ok(p text) returns boolean
language sql stable security definer set search_path = '' as
$$ select exists (select 1 from public.dd_sections s, generate_series(1, s.racks) i where s.code || '-' || lpad(i::text, 2, '0') = p) $$;

create or replace function dd_held(p_design uuid, p_rack text) returns int
language sql stable security definer set search_path = '' as
$$ select coalesce(sum((k->>1)::int), 0)::int from public.dd_orders o, jsonb_array_elements(o.picks) k
   where o.design_id = p_design and o.status = 'Reserved' and k->>0 = p_rack $$;

-- stock in, out or moved between racks
create or replace function dd_entry(p_kind text, p_design uuid, p_rack text, p_to text, p_boxes int, p_note text) returns void
language plpgsql security definer set search_path = '' as $$
declare v_code text; v_have int; v_free int; v_msg text;
begin
  if public.dd_role() is null then raise exception 'Not allowed'; end if;
  if p_boxes is null or p_boxes < 1 then raise exception 'Enter a whole number of boxes'; end if;
  select code into v_code from public.dd_designs where id = p_design for update;
  if not found then raise exception 'This design was deleted'; end if;
  if p_kind = 'In' then
    if not public.dd_rack_ok(p_rack) then raise exception 'Rack % does not exist', p_rack; end if;
    insert into public.dd_stock values (p_design, p_rack, p_boxes)
    on conflict (design_id, rack) do update set boxes = public.dd_stock.boxes + excluded.boxes;
    v_msg := 'In: ' || public.dd_boxes(p_boxes) || ' of ' || v_code || ' to ' || p_rack;
  elsif p_kind in ('Out','Move') then
    select boxes into v_have from public.dd_stock where design_id = p_design and rack = p_rack;
    v_free := coalesce(v_have, 0) - public.dd_held(p_design, p_rack);
    if p_boxes > v_free then raise exception 'Only % of % free in %', public.dd_boxes(v_free), v_code, p_rack; end if;
    if p_kind = 'Move' then
      if p_to is null or p_to = p_rack or not public.dd_rack_ok(p_to) then raise exception 'Choose a different rack to move to'; end if;
    end if;
    delete from public.dd_stock where design_id = p_design and rack = p_rack and boxes = p_boxes;
    if not found then update public.dd_stock set boxes = boxes - p_boxes where design_id = p_design and rack = p_rack; end if;
    if p_kind = 'Move' then
      insert into public.dd_stock values (p_design, p_to, p_boxes)
      on conflict (design_id, rack) do update set boxes = public.dd_stock.boxes + excluded.boxes;
      v_msg := 'Moved ' || public.dd_boxes(p_boxes) || ' of ' || v_code || ' from ' || p_rack || ' to ' || p_to;
    else
      v_msg := 'Removed ' || public.dd_boxes(p_boxes) || ' of ' || v_code || ' from ' || p_rack;
    end if;
  else raise exception 'Unknown entry'; end if;
  perform public.dd_note(v_msg || coalesce('. ' || nullif(trim(p_note), ''), ''));
end $$;

-- hold boxes for an order, taking from the fullest rack first
create or replace function dd_reserve(p_design uuid, p_boxes int, p_customer text) returns bigint
language plpgsql security definer set search_path = '' as $$
declare d public.dd_designs; r record; v_left int := p_boxes; v_picks jsonb := '[]'; v_no bigint;
begin
  if public.dd_role() is null then raise exception 'Not allowed'; end if;
  if p_boxes is null or p_boxes < 1 then raise exception 'Enter a whole number of boxes'; end if;
  select * into d from public.dd_designs where id = p_design for update;
  if not found then raise exception 'This design was deleted'; end if;
  for r in select rack, boxes - public.dd_held(p_design, rack) as free from public.dd_stock where design_id = p_design order by 2 desc, 1 loop
    exit when v_left = 0;
    if r.free > 0 then
      v_picks := v_picks || jsonb_build_array(jsonb_build_array(r.rack, least(r.free, v_left)));
      v_left := v_left - least(r.free, v_left);
    end if;
  end loop;
  if v_left > 0 then raise exception 'Only % available now', public.dd_boxes(p_boxes - v_left); end if;
  insert into public.dd_orders(design_id, code, name, customer, boxes, picks, by_email)
  values (d.id, d.code, d.name, coalesce(nullif(trim(p_customer), ''), 'Walk-in customer'), p_boxes, v_picks, auth.jwt()->>'email')
  returning no into v_no;
  perform public.dd_note('Order ' || v_no || ': reserved ' || public.dd_boxes(p_boxes) || ' of ' || d.code);
  return v_no;
end $$;

-- dispatch an order (deducts stock) or cancel it (frees the boxes)
create or replace function dd_close(p_order uuid, p_status text) returns void
language plpgsql security definer set search_path = '' as $$
declare o public.dd_orders; k jsonb;
begin
  if public.dd_role() is null then raise exception 'Not allowed'; end if;
  if p_status not in ('Dispatched','Cancelled') then raise exception 'Unknown status'; end if;
  select * into o from public.dd_orders where id = p_order;
  if not found then raise exception 'This order was deleted'; end if;
  perform 1 from public.dd_designs where id = o.design_id for update;
  select * into o from public.dd_orders where id = p_order for update;
  if o.status <> 'Reserved' then raise exception 'Order % is already %', o.no, lower(o.status); end if;
  if p_status = 'Dispatched' then
    for k in select * from jsonb_array_elements(o.picks) loop
      delete from public.dd_stock where design_id = o.design_id and rack = k->>0 and boxes = (k->>1)::int;
      if not found then
        update public.dd_stock set boxes = boxes - (k->>1)::int where design_id = o.design_id and rack = k->>0;
        if not found then raise exception 'No stock left in %', k->>0; end if;
      end if;
    end loop;
  end if;
  update public.dd_orders set status = p_status, closed_at = now() where id = p_order;
  perform public.dd_note('Order ' || o.no || ': ' || lower(p_status) || ', ' || public.dd_boxes(o.boxes) || ' of ' || o.code);
end $$;

create or replace function dd_save_section(p_code text, p_name text, p_racks int) returns void
language plpgsql security definer set search_path = '' as $$
declare v_used text;
begin
  if public.dd_role() is distinct from 'owner' then raise exception 'Only the owner can change sections'; end if;
  insert into public.dd_sections values (upper(trim(p_code)), trim(p_name), p_racks)
  on conflict (code) do update set name = excluded.name, racks = excluded.racks;
  select rack into v_used from public.dd_stock where not public.dd_rack_ok(rack) limit 1;
  if found then raise exception 'Rack % still has stock. Move it first.', v_used; end if;
end $$;

create or replace function dd_delete_section(p_code text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if public.dd_role() is distinct from 'owner' then raise exception 'Only the owner can change sections'; end if;
  if exists (select 1 from public.dd_stock where split_part(rack, '-', 1) = p_code) then raise exception 'Section % still has stock. Move it first.', p_code; end if;
  delete from public.dd_sections where code = p_code;
end $$;

create or replace function dd_delete_design(p_design uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare v_code text;
begin
  if public.dd_role() is distinct from 'owner' then raise exception 'Only the owner can delete designs'; end if;
  select code into v_code from public.dd_designs where id = p_design for update;
  if exists (select 1 from public.dd_orders where design_id = p_design and status = 'Reserved') then raise exception 'Dispatch or cancel the open orders of % first', v_code; end if;
  delete from public.dd_designs where id = p_design;
  perform public.dd_note('Deleted design ' || v_code);
end $$;

create or replace function dd_clear_samples() returns void
language plpgsql security definer set search_path = '' as $$
begin
  if public.dd_role() is distinct from 'owner' then raise exception 'Not allowed'; end if;
  delete from public.dd_orders where design_id in (select id from public.dd_designs where sample);
  delete from public.dd_designs where sample;
end $$;

-- the login must already exist in Authentication > Users
create or replace function dd_add_user(p_email text, p_role text) returns void
language plpgsql security definer set search_path = '' as $$
declare v_id uuid;
begin
  if public.dd_role() is distinct from 'owner' then raise exception 'Only the owner can add people'; end if;
  select id into v_id from auth.users where lower(email) = lower(trim(p_email));
  if v_id is null then raise exception 'No login with this email. Create it in Supabase first.'; end if;
  if v_id = auth.uid() then raise exception 'You cannot change your own access'; end if;
  insert into public.dd_users values (v_id, lower(trim(p_email)), p_role) on conflict (user_id) do update set role = excluded.role;
end $$;
create or replace function dd_remove_user(p_user uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if public.dd_role() is distinct from 'owner' then raise exception 'Only the owner can remove people'; end if;
  if p_user = auth.uid() then raise exception 'You cannot remove yourself'; end if;
  delete from public.dd_users where user_id = p_user;
end $$;

do $$ declare t text; begin
  foreach t in array array['dd_users','dd_sections','dd_designs','dd_photos','dd_stock','dd_orders','dd_moves','dd_bot_numbers','dd_bot_seen'] loop
    execute format('alter table %I enable row level security', t);
    execute format('revoke all on %I from anon, authenticated', t);
  end loop;
  foreach t in array array['dd_sections','dd_designs','dd_photos','dd_stock','dd_orders','dd_moves'] loop
    execute format('drop policy if exists %I on %I', t||'_read', t);
    execute format('create policy %I on %I for select to authenticated using ((select dd_role()) is not null)', t||'_read', t);
    execute format('grant select on %I to authenticated', t);
  end loop;
end $$;
drop policy if exists dd_users_read on dd_users;
create policy dd_users_read on dd_users for select to authenticated using (user_id = (select auth.uid()) or (select dd_role()) = 'owner');
grant select on dd_users to authenticated;

drop policy if exists dd_designs_add on dd_designs;
create policy dd_designs_add on dd_designs for insert to authenticated with check ((select dd_role()) = 'owner');
drop policy if exists dd_designs_edit on dd_designs;
create policy dd_designs_edit on dd_designs for update to authenticated using ((select dd_role()) = 'owner') with check ((select dd_role()) = 'owner');
grant insert, update on dd_designs to authenticated;
drop policy if exists dd_photos_add on dd_photos;
create policy dd_photos_add on dd_photos for insert to authenticated with check ((select dd_role()) = 'owner');
drop policy if exists dd_photos_del on dd_photos;
create policy dd_photos_del on dd_photos for delete to authenticated using ((select dd_role()) = 'owner');
grant insert, delete on dd_photos to authenticated;
drop policy if exists dd_bot_all on dd_bot_numbers;
create policy dd_bot_all on dd_bot_numbers for all to authenticated using ((select dd_role()) = 'owner') with check ((select dd_role()) = 'owner');
grant select, insert, update, delete on dd_bot_numbers to authenticated;

revoke all on function dd_note(text), dd_held(uuid,text), dd_rack_ok(text), dd_boxes(int) from public, anon, authenticated;
revoke all on function dd_role(), dd_entry(text,uuid,text,text,int,text), dd_reserve(uuid,int,text), dd_close(uuid,text), dd_save_section(text,text,int),
  dd_delete_section(text), dd_delete_design(uuid), dd_clear_samples(), dd_add_user(text,text), dd_remove_user(uuid) from public, anon;
grant execute on function dd_role(), dd_entry(text,uuid,text,text,int,text), dd_reserve(uuid,int,text), dd_close(uuid,text), dd_save_section(text,text,int),
  dd_delete_section(text), dd_delete_design(uuid), dd_clear_samples(), dd_add_user(text,text), dd_remove_user(uuid) to authenticated;
grant all on dd_users, dd_sections, dd_designs, dd_photos, dd_stock, dd_orders, dd_moves, dd_bot_numbers, dd_bot_seen to service_role;

-- design photos: readable by link, writable by the owner only
insert into storage.buckets(id, name, public, file_size_limit, allowed_mime_types)
values ('dd-photos', 'dd-photos', true, 3000000, array['image/jpeg']) on conflict (id) do nothing;
drop policy if exists dd_files_read on storage.objects;
create policy dd_files_read on storage.objects for select to authenticated using (bucket_id = 'dd-photos' and (select public.dd_role()) is not null);
drop policy if exists dd_files_add on storage.objects;
create policy dd_files_add on storage.objects for insert to authenticated with check (bucket_id = 'dd-photos' and (select public.dd_role()) = 'owner');
drop policy if exists dd_files_del on storage.objects;
create policy dd_files_del on storage.objects for delete to authenticated using (bucket_id = 'dd-photos' and (select public.dd_role()) = 'owner');

insert into dd_sections values ('A','Section A',4),('B','Section B',4),('C','Section C',4) on conflict do nothing;

-- first logins: create them in Authentication > Users, then run this part
insert into dd_users(user_id, email, role)
select id, email, case email when 'owner@dd.com' then 'owner' else 'staff' end from auth.users where email in ('owner@dd.com', 'manager@dd.com')
on conflict (user_id) do nothing;
