-- แจ้งเตือนแบบ Web Push ในแอพพนักงาน (/me/)
--   ส่ง 2 เหตุการณ์: (1) มีคำขอใหม่รออนุมัติ → ผู้อนุมัติ  (2) อนุมัติ/ไม่อนุมัติแล้ว → ผู้ขอ
--   ตรวจจากการเปลี่ยนของ plfl_doc 'requests' (ครอบคลุมทั้งแอพพนักงานและหน้าอนุมัติในระบบเงินเดือน)
--   ตัวส่งจริงคือ Edge Function push-send (คีย์ VAPID เป็น secret ใน Supabase ไม่อยู่ในโค้ด)
--   เครื่องที่ไม่ได้สมัครรับแจ้งเตือนจะไม่มีแถวในคิวเลย — ระบบเดิมทำงานเหมือนเดิม
create extension if not exists pg_net;
create extension if not exists pg_cron;

create table if not exists public.push_subs (
  endpoint text primary key,
  code text not null,                 -- รหัสพนักงาน (ตัวพิมพ์ใหญ่)
  p256dh text not null,
  auth text not null,
  ua text,
  created_at timestamptz not null default now(),
  last_ok timestamptz,
  fails int not null default 0
);
create index if not exists push_subs_code_idx on public.push_subs (code);
alter table public.push_subs enable row level security;   -- ไม่มี policy: เข้าถึงผ่านฟังก์ชันเท่านั้น

create table if not exists public.push_outbox (
  id bigserial primary key,
  code text not null,
  tag text not null,
  title text not null,
  body text not null,
  url text not null default '/me/',
  created_at timestamptz not null default now(),
  sent_at timestamptz,
  claimed_at timestamptz,
  tries int not null default 0,
  unique (code, tag)
);
create index if not exists push_outbox_pending_idx on public.push_outbox (id) where sent_at is null;
alter table public.push_outbox enable row level security;
revoke all on public.push_subs, public.push_outbox from public, anon, authenticated;
revoke all on sequence public.push_outbox_id_seq from public, anon, authenticated;

-- ---------- สมัคร/ยกเลิกรับแจ้งเตือน (เรียกจากแอพพนักงาน) ----------
create or replace function public.ess_push_sub(p_endpoint text, p_p256dh text, p_auth text, p_ua text default null) returns jsonb
language plpgsql security definer set search_path = public as $$
declare c jsonb; cd text;
begin
  c := public.ess_ctx(); cd := upper(c ->> 'code');
  if cd is null or cd = '' then raise exception 'ไม่พบรหัสพนักงานของบัญชีนี้' using errcode = '42501'; end if;
  if p_endpoint !~ '^https://' or length(p_endpoint) > 1000 or length(coalesce(p_p256dh, '')) not between 20 and 200 or length(coalesce(p_auth, '')) not between 8 and 100 then
    raise exception 'ข้อมูลสมัครรับแจ้งเตือนไม่ถูกต้อง';
  end if;
  insert into public.push_subs (endpoint, code, p256dh, auth, ua, last_ok, fails)
  values (p_endpoint, cd, p_p256dh, p_auth, left(coalesce(p_ua, ''), 200), null, 0)
  on conflict (endpoint) do update set code = excluded.code, p256dh = excluded.p256dh, auth = excluded.auth, ua = excluded.ua, fails = 0;
  -- เก็บไม่เกิน 5 เครื่องต่อคน (ใหม่สุดไว้ก่อน)
  delete from public.push_subs where code = cd and endpoint not in (select endpoint from public.push_subs where code = cd order by created_at desc, endpoint limit 5);
  return jsonb_build_object('ok', true);
end $$;

create or replace function public.ess_push_unsub(p_endpoint text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare c jsonb;
begin
  c := public.ess_ctx();
  delete from public.push_subs where endpoint = p_endpoint and code = upper(c ->> 'code');
  return jsonb_build_object('ok', true);
end $$;

-- ---------- ใส่ข้อความลงคิว (เฉพาะคนที่สมัครรับแจ้งเตือนไว้) ----------
create or replace function public.push_enqueue(p_code text, p_tag text, p_title text, p_body text, p_url text) returns boolean
language plpgsql security definer set search_path = public as $$
declare cd text := upper(coalesce(p_code, ''));
begin
  if cd = '' or not exists (select 1 from public.push_subs where code = cd) then return false; end if;
  insert into public.push_outbox (code, tag, title, body, url) values (cd, p_tag, left(p_title, 120), left(p_body, 300), p_url)
  on conflict (code, tag) do nothing;
  return found;
end $$;

-- ตัวส่ง (Edge Function) หยิบงานจากคิวครั้งละไม่เกิน p_n รายการ: กันส่งซ้ำเมื่อถูกเรียกพร้อมกัน (skip locked + claimed_at)
create or replace function public.push_claim(p_n int default 50) returns setof public.push_outbox
language sql security definer set search_path = public as $$
  update public.push_outbox o set tries = o.tries + 1, claimed_at = now()
  from (select id from public.push_outbox
        where sent_at is null and tries < 5 and created_at > now() - interval '2 days'
          and (claimed_at is null or claimed_at < now() - interval '2 minutes')
        order by id limit greatest(1, least(coalesce(p_n, 50), 100)) for update skip locked) s
  where o.id = s.id returning o.*
$$;

-- ปลุก Edge Function ให้ส่งคิว (ไม่มี pg_net = ข้าม ให้ cron มาส่งแทน)
create or replace function public.push_kick() returns void
language plpgsql security definer set search_path = public as $$
begin
  if to_regprocedure('net.http_post(text,jsonb,jsonb,jsonb,integer)') is not null then
    execute $q$select net.http_post(url := 'https://zkqewnwulnugbhndtnkr.supabase.co/functions/v1/push-send',
      headers := '{"Content-Type":"application/json"}'::jsonb, body := '{}'::jsonb)$q$;
  end if;
exception when others then null;
end $$;

-- ---------- ตรวจการเปลี่ยนของคำขอ ----------
create or replace function public.plfl_requests_push() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  k text; v jsonb; o jsonb; ecode text; who jsonb; nm text; kind text; lt text; what text; ap text; n int := 0; st text;
  emps jsonb; conf jsonb;
begin
  begin
    if jsonb_typeof(NEW.data) <> 'object' or jsonb_typeof(OLD.data) <> 'object' then return null; end if;
    select data into emps from public.plfl_doc where key = 'employees';
    select data into conf from public.plfl_doc where key = 'config';
    for k, v in select key, value from jsonb_each(NEW.data) loop
      o := OLD.data -> k;
      st := v ->> 'status';
      if (o is null and st = 'PENDING') or (o ->> 'status' = 'PENDING' and st in ('APPROVED', 'REJECTED')) then
        -- กันนำเข้าข้อมูลย้อนหลังจำนวนมาก: แจ้งเฉพาะรายการที่สร้าง/ตัดสินภายใน 2 วัน
        if st = 'PENDING' and coalesce((v ->> 'createdAt')::timestamptz, now()) < now() - interval '2 days' then continue; end if;
        if st <> 'PENDING' and coalesce((v ->> 'decidedAt')::timestamptz, now()) < now() - interval '2 days' then continue; end if;
        ecode := upper(emps -> (v ->> 'e') ->> 'code');
        if ecode is null then continue; end if;
        who := public.ess_req_view(v);
        nm := coalesce(nullif(who ->> 'nick', ''), who ->> 'name', ecode);
        kind := v ->> 'kind';
        lt := (select x ->> 'name' from jsonb_array_elements(coalesce(conf -> 'leaveTypes', '[]'::jsonb)) x where x ->> 'code' = v ->> 'leaveType' limit 1);
        what := case kind when 'LEAVE' then coalesce(lt, 'ลา') when 'OT' then 'ทำงานล่วงเวลา (OT)' when 'ADJ' then 'ขอแก้ไขเวลา' when 'SHIFT' then 'ขอเปลี่ยนกะ' else 'คำขอ' end;
        what := what || coalesce(' ' || to_char((v ->> 'date')::date, 'DD/MM'), '')
          || case when kind = 'LEAVE' and coalesce(v ->> 'dateTo', v ->> 'date') <> v ->> 'date' then '–' || coalesce(to_char((v ->> 'dateTo')::date, 'DD/MM'), '') else '' end;
        if st = 'PENDING' then
          for ap in select public.ess_approvers(ecode) loop
            if public.push_enqueue(ap, 'pend:' || k, 'มีคำขอรออนุมัติ', nm || ' · ' || what, '/me/#approve') then n := n + 1; end if;
          end loop;
        else
          if public.push_enqueue(ecode, 'dec:' || k || ':' || st, case when st = 'APPROVED' then 'คำขอได้รับอนุมัติ' else 'คำขอไม่ได้รับอนุมัติ' end,
               what || coalesce(' · โดย ' || (v ->> 'decidedBy'), '') || coalesce(' · “' || nullif(v ->> 'decideNote', '') || '”', ''), '/me/#leave') then n := n + 1; end if;
        end if;
      end if;
    end loop;
    if n > 0 then perform public.push_kick(); end if;
  exception when others then null;   -- แจ้งเตือนพังต้องไม่ทำให้การบันทึกคำขอพัง
  end;
  return null;
end $$;

drop trigger if exists plfl_requests_push on public.plfl_doc;
create trigger plfl_requests_push after update on public.plfl_doc
  for each row when (NEW.key = 'requests') execute function public.plfl_requests_push();

-- ตาข่ายสำรอง: ทุกนาทีถ้ามีคิวค้าง (เช่นส่งครั้งแรกพลาด) ให้ปลุกตัวส่งอีกครั้ง
do $$
begin
  if to_regnamespace('cron') is not null then
    perform cron.unschedule('push-send-retry') where exists (select 1 from cron.job where jobname = 'push-send-retry');
    perform cron.schedule('push-send-retry', '* * * * *',
      $c$select public.push_kick() where exists (select 1 from public.push_outbox where sent_at is null and tries < 5 and created_at > now() - interval '2 days' and (claimed_at is null or claimed_at < now() - interval '2 minutes'))$c$);
  end if;
exception when others then null;
end $$;

revoke all on function public.push_enqueue(text, text, text, text, text), public.push_kick(), public.plfl_requests_push(), public.push_claim(int) from public, anon, authenticated;
revoke all on function public.ess_push_sub(text, text, text, text), public.ess_push_unsub(text) from public, anon;
grant execute on function public.ess_push_sub(text, text, text, text), public.ess_push_unsub(text) to authenticated;
