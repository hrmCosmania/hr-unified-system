-- ลิงก์ประเมินทดลองงานแบบสั้น (?t=...) — ข้อมูลที่เคยแนบในลิงก์ (ชื่อ ตำแหน่ง ผู้ประเมิน KPI) เก็บไว้กับโทเค็นแทน (2026-12-24)
--   HR (admin/hr) เขียนตอนสร้าง/เปิดลิงก์ · แบบฟอร์มอ่านผ่าน RPC ได้เฉพาะโทเค็นที่ยังไม่ใช้และไม่หมดอายุ
alter table public.hr_probation_links add column if not exists prefill jsonb;
grant update (prefill) on public.hr_probation_links to authenticated;

create or replace function public.probation_link_prefill(p_token text)
returns jsonb language sql stable security definer set search_path = public as $$
  select prefill from public.hr_probation_links
  where token = p_token and used_at is null and expires_at > now();
$$;
revoke all on function public.probation_link_prefill(text) from public;
grant execute on function public.probation_link_prefill(text) to anon, authenticated;
