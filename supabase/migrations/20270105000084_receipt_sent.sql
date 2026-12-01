-- =============================================================================
-- Receipt sent record: each payslip remembers when its WhatsApp receipt was last
-- sent, so the Payments page can show it and queue only the ones still to send.
-- Safe to run twice.
--
--   payouts.receipt_sent_at     When a main admin last tapped "Open WhatsApp" for
--                               this payslip's receipt. Null = not sent yet.
--   mark_receipt_sent(id)       Main admins only; the payslip must be paid and
--                               above zero.
--   payouts_clear_receipt_sent  Marking a payslip not paid clears the mark, so a
--                               re-payment gets a fresh receipt.
--
-- The public payout_receipt() function is unchanged: members never see this.
-- =============================================================================

alter table public.payouts
  add column if not exists receipt_sent_at timestamptz;

create or replace function public.mark_receipt_sent(p_id uuid)
returns timestamptz
language plpgsql
security definer
set search_path = ''
as $$
declare
  sent timestamptz;
begin
  if not public.is_main_admin() then
    raise exception 'Only main admins can record receipts.' using errcode = '42501';
  end if;

  update public.payouts
  set receipt_sent_at = now()
  where id = p_id and status = 'paid' and total_amount > 0
  returning receipt_sent_at into sent;

  if sent is null then
    raise exception 'This payslip isn''t paid.' using errcode = 'P0001';
  end if;
  return sent;
end;
$$;

revoke execute on function public.mark_receipt_sent(uuid) from public, anon;
grant execute on function public.mark_receipt_sent(uuid) to authenticated;

create or replace function public.payouts_clear_receipt_sent()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.status = 'unpaid' and old.status is distinct from 'unpaid' then
    new.receipt_sent_at := null;
  end if;
  return new;
end;
$$;

drop trigger if exists payouts_clear_receipt_sent on public.payouts;
create trigger payouts_clear_receipt_sent
  before update of status on public.payouts
  for each row execute function public.payouts_clear_receipt_sent();
