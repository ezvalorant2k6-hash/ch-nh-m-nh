-- Sạp đồ Si — Sàn 2nd hand Hà Nội (Supabase PostgreSQL Schema)
-- Đã bật RLS trên tất cả 14 bảng, có cột deleted_at (xóa mềm) và index cho toàn bộ khóa ngoại.
-- Chạy file này trong SQL Editor của Supabase Dashboard.

create extension if not exists "pgcrypto";

-- 1. Cấu hình sàn & ảnh QR tĩnh
create table if not exists public.shop_settings (
  id text primary key default 'default',
  shop_name text not null default 'Sạp đồ Si',
  announcement text not null default 'Giao dịch quanh khu · Chỉ giữ tiền khi người bán nhận đề nghị · Phí bảo vệ 0đ (Beta)',
  bank_name text not null default 'Vietcombank / Ngân hàng thụ hưởng mẫu',
  bank_account_number text not null default '0011001234567',
  bank_account_name text not null default 'SAP DO SI HA NOI',
  qr_image_url text not null default '',
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);

-- 2. Hồ sơ người dùng (liên kết Supabase Auth + SĐT Zalo riêng tư)
create table if not exists public.profiles (
  id text primary key,
  auth_user_id uuid,
  display_name text not null,
  identifier text not null,
  email text not null default '',
  phone text not null default '',
  method text not null check (method in ('phone', 'email', 'virtual')),
  district text not null default 'Cầu Giấy',
  is_virtual boolean not null default false,
  created_at timestamptz not null default now(),
  deleted_at timestamptz
);
create unique index if not exists idx_profiles_identifier_active
  on public.profiles (lower(identifier)) where deleted_at is null;
create unique index if not exists idx_profiles_auth_user_active
  on public.profiles (auth_user_id) where auth_user_id is not null and deleted_at is null;
create unique index if not exists idx_profiles_email_active
  on public.profiles (lower(email)) where email <> '' and deleted_at is null;
create unique index if not exists idx_profiles_phone_active
  on public.profiles (phone) where phone <> '' and deleted_at is null;

-- 3. Ví người dùng
create table if not exists public.wallets (
  profile_id text primary key references public.profiles(id) on delete cascade,
  available bigint not null default 0 check (available >= 0),
  held_offers bigint not null default 0 check (held_offers >= 0),
  held_orders bigint not null default 0 check (held_orders >= 0),
  seller_earnings bigint not null default 0 check (seller_earnings >= 0),
  seller_earnings_virtual bigint not null default 0 check (seller_earnings_virtual >= 0),
  platform_fees bigint not null default 0 check (platform_fees >= 0),
  shipping_paid bigint not null default 0 check (shipping_paid >= 0),
  refund_pending bigint not null default 0 check (refund_pending >= 0),
  refund_paid bigint not null default 0 check (refund_paid >= 0),
  withdraw_pending bigint not null default 0 check (withdraw_pending >= 0),
  withdraw_paid bigint not null default 0 check (withdraw_paid >= 0),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);

-- 4. Phiếu nạp ví & duyệt bill (bucket riêng tư payment-proofs)
create table if not exists public.wallet_topups (
  id text primary key,
  profile_id text not null references public.profiles(id) on delete cascade,
  profile_name text not null,
  amount bigint not null check (amount > 0),
  proof_image_path text,
  bill_status text not null default 'pending' check (bill_status in ('pending', 'manual_verified', 'needs_review')),
  bill_note text not null default '',
  is_sandbox_credit boolean not null default false,
  created_at timestamptz not null default now(),
  reviewed_at timestamptz,
  deleted_at timestamptz
);
create index if not exists idx_wallet_topups_profile on public.wallet_topups (profile_id) where deleted_at is null;
create index if not exists idx_wallet_topups_status on public.wallet_topups (bill_status) where deleted_at is null;

-- 5. Tin đăng bán món 2nd hand
create table if not exists public.listings (
  id text primary key,
  seller_id text not null references public.profiles(id) on delete cascade,
  seller_name text not null,
  seller_is_virtual boolean not null default false,
  title text not null,
  description text not null,
  price bigint not null check (price > 0),
  category text not null,
  condition text not null check (condition in ('Còn mới', 'Đã sử dụng')),
  district text not null,
  negotiable boolean not null default true,
  image_url text not null default '',
  image_urls jsonb not null default '[]'::jsonb,
  meetup_spot text not null default '',
  status text not null default 'available' check (status in ('available', 'reserved', 'sold', 'stopped')),
  confirmed_at timestamptz not null default now(),
  urgent_fair boolean not null default false,
  allow_fair_rec boolean not null default true,
  fair_dismissed_until timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);
create index if not exists idx_listings_seller on public.listings (seller_id) where deleted_at is null;
create index if not exists idx_listings_status_district on public.listings (status, district) where deleted_at is null;

-- 6. Món đã lưu
create table if not exists public.saved_listings (
  profile_id text not null references public.profiles(id) on delete cascade,
  listing_id text not null references public.listings(id) on delete cascade,
  created_at timestamptz not null default now(),
  deleted_at timestamptz,
  primary key (profile_id, listing_id)
);
create index if not exists idx_saved_listings_listing on public.saved_listings (listing_id) where deleted_at is null;

-- 7. Bảng cần mua
create table if not exists public.wanted_posts (
  id text primary key,
  poster_id text not null references public.profiles(id) on delete cascade,
  poster_name text not null,
  title text not null,
  description text not null,
  budget bigint not null check (budget > 0),
  district text not null,
  image_url text not null default '',
  meetup_spot text not null default '',
  status text not null default 'open' check (status in ('open', 'closed')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);
create index if not exists idx_wanted_posts_poster on public.wanted_posts (poster_id) where deleted_at is null;
create index if not exists idx_wanted_posts_status on public.wanted_posts (status) where deleted_at is null;

-- 8. Tin nhắn trao đổi (chữ + ảnh WebP)
create table if not exists public.messages (
  id text primary key,
  listing_id text references public.listings(id) on delete set null,
  wanted_id text references public.wanted_posts(id) on delete set null,
  peer_id text not null,
  sender_id text not null references public.profiles(id) on delete cascade,
  sender_name text not null,
  sender_is_virtual boolean not null default false,
  text text not null default '',
  image_url text not null default '',
  created_at timestamptz not null default now(),
  deleted_at timestamptz
);
create index if not exists idx_messages_listing on public.messages (listing_id) where deleted_at is null;
create index if not exists idx_messages_wanted on public.messages (wanted_id) where deleted_at is null;
create index if not exists idx_messages_sender on public.messages (sender_id) where deleted_at is null;

-- 9. Đề nghị giá (1 món hoặc mua gộp)
create table if not exists public.offers (
  id text primary key,
  buyer_id text not null references public.profiles(id) on delete cascade,
  buyer_name text not null,
  seller_id text not null references public.profiles(id) on delete cascade,
  seller_name text not null,
  listing_ids jsonb not null default '[]'::jsonb,
  primary_listing_id text not null,
  amount bigint not null check (amount > 0),
  counter_amount bigint,
  status text not null,
  withdraw_reason text,
  order_id text,
  snapshots jsonb not null default '[]'::jsonb,
  funding_deadline_at timestamptz,
  expires_at timestamptz not null,
  history jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);
create index if not exists idx_offers_buyer on public.offers (buyer_id) where deleted_at is null;
create index if not exists idx_offers_seller on public.offers (seller_id) where deleted_at is null;

-- 10. Đơn hàng
create table if not exists public.orders (
  id text primary key,
  order_code text not null unique,
  offer_id text not null references public.offers(id) on delete restrict,
  buyer_id text not null references public.profiles(id) on delete cascade,
  buyer_name text not null,
  seller_id text not null references public.profiles(id) on delete cascade,
  seller_name text not null,
  seller_is_virtual boolean not null default false,
  listing_ids jsonb not null default '[]'::jsonb,
  product_snapshots jsonb not null default '[]'::jsonb,
  amount bigint not null check (amount > 0),
  fee bigint,
  seller_net bigint,
  status text not null,
  previous_status text,
  buy_confirmed_at timestamptz,
  accepted_at timestamptz not null default now(),
  shipped_at timestamptz,
  received_at timestamptz,
  handover_image_url text not null default '',
  delivery jsonb,
  reminders jsonb not null default '[]'::jsonb,
  cancel_reason text,
  dispute jsonb,
  return_request jsonb,
  history jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);
create index if not exists idx_orders_buyer on public.orders (buyer_id) where deleted_at is null;
create index if not exists idx_orders_seller on public.orders (seller_id) where deleted_at is null;
create index if not exists idx_orders_offer on public.orders (offer_id) where deleted_at is null;

-- 11. Gửi hộ & lưu kho (chỉ cho đơn đã chốt)
create table if not exists public.service_requests (
  id text primary key,
  profile_id text not null references public.profiles(id) on delete cascade,
  profile_name text not null,
  type text not null check (type in ('forward', 'storage')),
  order_id text references public.orders(id) on delete set null,
  item_title text not null,
  packing boolean not null default false,
  warehouse_id text,
  warehouse_mode text,
  sender_address text not null default '',
  recipient_address text not null default '',
  note text not null default '',
  item_image_url text not null default '',
  deal_image_url text not null default '',
  shipping_quote jsonb,
  status text not null default 'submitted_demo',
  created_at timestamptz not null default now(),
  deleted_at timestamptz
);
create index if not exists idx_service_requests_profile on public.service_requests (profile_id) where deleted_at is null;
create index if not exists idx_service_requests_order on public.service_requests (order_id) where deleted_at is null;

-- 12. Đánh giá sau khi nhận hàng
create table if not exists public.reviews (
  id text primary key,
  order_id text not null references public.orders(id) on delete cascade,
  listing_id text not null,
  seller_id text not null references public.profiles(id) on delete cascade,
  buyer_id text not null references public.profiles(id) on delete cascade,
  buyer_name text not null,
  rating smallint not null check (rating between 1 and 5),
  text text not null,
  created_at timestamptz not null default now(),
  deleted_at timestamptz
);
create index if not exists idx_reviews_seller on public.reviews (seller_id) where deleted_at is null;
create index if not exists idx_reviews_order on public.reviews (order_id) where deleted_at is null;

-- 13. Báo cáo tin đăng / người dùng
create table if not exists public.reports (
  id text primary key,
  reporter_id text not null references public.profiles(id) on delete cascade,
  reporter_name text not null,
  kind text not null check (kind in ('product', 'user')),
  target_id text not null,
  target_label text not null,
  reason text not null,
  status text not null default 'open' check (status in ('open', 'reviewed', 'dismissed')),
  note text not null default '',
  created_at timestamptz not null default now(),
  reviewed_at timestamptz,
  deleted_at timestamptz
);
create index if not exists idx_reports_reporter on public.reports (reporter_id) where deleted_at is null;

-- 14. Sổ nhật ký biến động ví
create table if not exists public.ledger_entries (
  id text primary key,
  profile_id text not null references public.profiles(id) on delete cascade,
  type text not null,
  text text not null,
  reference_id text,
  delta_available bigint not null default 0,
  created_at timestamptz not null default now(),
  deleted_at timestamptz
);
create index if not exists idx_ledger_profile on public.ledger_entries (profile_id) where deleted_at is null;

-- 15. Lệnh rút tiền về ngân hàng
create table if not exists public.wallet_withdrawals (
  id text primary key,
  profile_id text not null references public.profiles(id) on delete cascade,
  profile_name text not null,
  amount bigint not null check (amount > 0),
  bank_name text not null,
  bank_account_number text not null,
  bank_account_name text not null,
  note text not null default '',
  status text not null default 'pending' check (status in ('pending', 'completed', 'rejected')),
  admin_note text not null default '',
  created_at timestamptz not null default now(),
  reviewed_at timestamptz,
  deleted_at timestamptz
);
create index if not exists idx_wallet_withdrawals_profile on public.wallet_withdrawals (profile_id) where deleted_at is null;
create index if not exists idx_wallet_withdrawals_status on public.wallet_withdrawals (status) where deleted_at is null;

-- 16. Chống dò mã PIN /admin theo IP
create table if not exists public.admin_login_attempts (
  ip_key text primary key,
  failed_count integer not null default 0,
  first_failed_at timestamptz not null default now(),
  locked_until timestamptz,
  updated_at timestamptz not null default now()
);

-- Bật RLS trên tất cả 16 bảng (mọi thao tác API route đi qua SUPABASE_SERVICE_ROLE_KEY)
alter table public.shop_settings enable row level security;
alter table public.profiles enable row level security;
alter table public.wallets enable row level security;
alter table public.wallet_topups enable row level security;
alter table public.listings enable row level security;
alter table public.saved_listings enable row level security;
alter table public.wanted_posts enable row level security;
alter table public.messages enable row level security;
alter table public.offers enable row level security;
alter table public.orders enable row level security;
alter table public.service_requests enable row level security;
alter table public.reviews enable row level security;
alter table public.reports enable row level security;
alter table public.ledger_entries enable row level security;
alter table public.wallet_withdrawals enable row level security;
alter table public.admin_login_attempts enable row level security;

-- Cấp quyền cho role service_role (bắt buộc với khóa sb_secret / một số project Supabase mới)
grant usage on schema public to service_role;
grant all on all tables in schema public to service_role;
grant all on all sequences in schema public to service_role;
revoke all on all tables in schema public from anon, authenticated;

-- Tạo Storage buckets: shop-assets (public) và payment-proofs (private)
insert into storage.buckets (id, name, public)
values ('shop-assets', 'shop-assets', true)
on conflict (id) do nothing;

insert into storage.buckets (id, name, public)
values ('payment-proofs', 'payment-proofs', false)
on conflict (id) do nothing;

-- 6. Các hàm Postgres RPC khóa nguyên tử (SECURITY INVOKER, chỉ service_role được phép gọi)

-- 6.1 Đồng bộ các đề nghị quá hạn 24h hoặc quá hạn 1h nạp ví
create or replace function public.rpc_reconcile_expired_offers(
  p_now timestamptz default now()
)
returns integer
language plpgsql
security invoker
set search_path = public
as $$
declare
  v_now_iso text := to_char(p_now at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"');
  v_changed integer := 0;
  v_offer record;
  v_wallet record;
  v_required bigint;
  v_available bigint;
  v_legacy bigint;
  v_buyer_ids text[];
begin
  select array_agg(distinct buyer_id)
  into v_buyer_ids
  from public.offers
  where deleted_at is null
    and status in ('pending', 'countered')
    and (expires_at <= p_now or funding_deadline_at is not null);

  if v_buyer_ids is null or cardinality(v_buyer_ids) = 0 then
    return 0;
  end if;

  -- Khóa wallets theo thứ tự trước khi khóa offers để tránh deadlock
  perform 1
  from public.wallets
  where profile_id = any(v_buyer_ids)
  order by profile_id
  for update;

  for v_offer in
    select *
    from public.offers
    where deleted_at is null
      and status in ('pending', 'countered')
    order by id
    for update
  loop
    if v_offer.expires_at <= p_now then
      select * into v_wallet
      from public.wallets
      where profile_id = v_offer.buyer_id
      for update;

      v_legacy := least(coalesce(v_wallet.held_offers, 0), v_offer.amount);
      if v_legacy > 0 then
        update public.wallets
        set held_offers = held_offers - v_legacy,
            available = available + v_legacy,
            updated_at = p_now
        where profile_id = v_offer.buyer_id;

        insert into public.ledger_entries (id, profile_id, type, text, reference_id, delta_available, created_at)
        values (
          'led_' || floor(extract(epoch from p_now) * 1000)::bigint || '_' || substr(md5(random()::text), 1, 6),
          v_offer.buyer_id,
          'offer_expired',
          'Đề nghị đã hết hạn 24 giờ. (+' || v_legacy || 'đ về khả dụng)',
          v_offer.id,
          v_legacy,
          p_now
        );
      end if;

      update public.offers
      set status = 'expired',
          funding_deadline_at = null,
          updated_at = p_now,
          history = coalesce(history, '[]'::jsonb) || jsonb_build_array(
            jsonb_build_object('at', v_now_iso, 'text', 'Đề nghị đã hết hạn 24 giờ.')
          )
      where id = v_offer.id;

      v_changed := v_changed + 1;
      continue;
    end if;

    if v_offer.funding_deadline_at is not null then
      select * into v_wallet
      from public.wallets
      where profile_id = v_offer.buyer_id
      for update;

      v_required := case
        when v_offer.status = 'countered' and v_offer.counter_amount is not null then v_offer.counter_amount
        else v_offer.amount
      end;
      v_available := coalesce(v_wallet.available, 0) + least(coalesce(v_wallet.held_offers, 0), v_offer.amount);

      if v_available >= v_required then
        update public.offers
        set funding_deadline_at = null,
            updated_at = p_now,
            history = coalesce(history, '[]'::jsonb) || jsonb_build_array(
              jsonb_build_object('at', v_now_iso, 'text', 'Ví đã đủ số dư trong thời hạn 1 giờ; đề nghị tiếp tục có hiệu lực.')
            )
        where id = v_offer.id;
        v_changed := v_changed + 1;
      elsif v_offer.funding_deadline_at <= p_now then
        v_legacy := least(coalesce(v_wallet.held_offers, 0), v_offer.amount);
        if v_legacy > 0 then
          update public.wallets
          set held_offers = held_offers - v_legacy,
              available = available + v_legacy,
              updated_at = p_now
          where profile_id = v_offer.buyer_id;

          insert into public.ledger_entries (id, profile_id, type, text, reference_id, delta_available, created_at)
          values (
            'led_' || floor(extract(epoch from p_now) * 1000)::bigint || '_' || substr(md5(random()::text), 1, 6),
            v_offer.buyer_id,
            'offer_insufficient_balance',
            'Quá hạn 1 giờ nạp ví nhưng số dư vẫn chưa đủ; hệ thống đã tự động hủy đề nghị.',
            v_offer.id,
            v_legacy,
            p_now
          );
        end if;

        update public.offers
        set status = 'insufficient_balance',
            funding_deadline_at = null,
            updated_at = p_now,
            history = coalesce(history, '[]'::jsonb) || jsonb_build_array(
              jsonb_build_object('at', v_now_iso, 'text', 'Quá hạn 1 giờ nạp ví nhưng số dư vẫn chưa đủ; hệ thống đã tự động hủy đề nghị.')
            )
        where id = v_offer.id;

        v_changed := v_changed + 1;
      end if;
    end if;
  end loop;

  return v_changed;
end;
$$;

-- 6.2 Chấp nhận Offer / Khóa món & Tạo đơn nguyên tử
create or replace function public.rpc_accept_offer(
  p_offer_id text,
  p_actor_id text,
  p_mode text,
  p_order_id text,
  p_order_code text,
  p_fee_rate numeric default 0
)
returns jsonb
language plpgsql
security invoker
set search_path = public
as $$
declare
  v_now timestamptz := now();
  v_now_iso text := to_char(v_now at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"');
  v_raw_buyer_id text;
  v_raw_listing_ids text[];
  v_offer public.offers%rowtype;
  v_wallet public.wallets%rowtype;
  v_item record;
  v_locked_count integer := 0;
  v_legacy bigint := 0;
  v_final_amount bigint;
  v_remaining_available bigint;
  v_shortfall bigint;
  v_seller_virtual boolean := false;
  v_snapshots jsonb;
  v_competing record;
  v_comp_wallet public.wallets%rowtype;
  v_needed bigint;
begin
  select buyer_id,
         array(select distinct x from jsonb_array_elements_text(listing_ids) as x)
  into v_raw_buyer_id, v_raw_listing_ids
  from public.offers
  where id = p_offer_id and deleted_at is null;

  if v_raw_buyer_id is null then
    return jsonb_build_object('ok', false, 'offerCancelled', false, 'error', 'Không tìm thấy đề nghị.');
  end if;

  if v_raw_listing_ids is null or cardinality(v_raw_listing_ids) = 0 then
    return jsonb_build_object('ok', false, 'offerCancelled', false, 'error', 'Đề nghị không có món hợp lệ.');
  end if;

  -- Khóa theo thứ tự chuẩn: wallets -> listings -> offers (tránh tuyệt đối deadlock)
  insert into public.wallets (profile_id, updated_at)
  values (v_raw_buyer_id, v_now)
  on conflict (profile_id) do nothing;

  select * into v_wallet
  from public.wallets
  where profile_id = v_raw_buyer_id
  for update;

  -- Khóa toàn bộ món của offer theo thứ tự ID
  for v_item in
    select id, status, deleted_at
    from public.listings
    where id = any(v_raw_listing_ids)
    order by id
    for update
  loop
    v_locked_count := v_locked_count + 1;
  end loop;

  -- Khóa offer chính và các offer liên quan theo thứ tự ID
  select * into v_offer
  from public.offers
  where id = p_offer_id and deleted_at is null
  for update;

  if not found then
    return jsonb_build_object('ok', false, 'offerCancelled', false, 'error', 'Không tìm thấy đề nghị.');
  end if;

  -- Kiểm tra quá hạn ngay trên offer đang khóa
  if v_offer.status in ('pending', 'countered') and v_offer.expires_at <= v_now then
    update public.offers
    set status = 'expired',
        funding_deadline_at = null,
        updated_at = v_now,
        history = coalesce(history, '[]'::jsonb) || jsonb_build_array(
          jsonb_build_object('at', v_now_iso, 'text', 'Đề nghị đã hết hạn 24 giờ.')
        )
    where id = v_offer.id;

    return jsonb_build_object('ok', false, 'offerCancelled', true, 'error', 'Đề nghị này đã hết hạn 24 giờ.');
  end if;

  if v_offer.status in ('pending', 'countered') and v_offer.funding_deadline_at is not null then
    v_needed := case
      when v_offer.status = 'countered' and v_offer.counter_amount is not null then v_offer.counter_amount
      else v_offer.amount
    end;
    if (v_wallet.available + least(coalesce(v_wallet.held_offers, 0), v_offer.amount)) >= v_needed then
      update public.offers
      set funding_deadline_at = null,
          updated_at = v_now,
          history = coalesce(history, '[]'::jsonb) || jsonb_build_array(
            jsonb_build_object('at', v_now_iso, 'text', 'Ví đã đủ số dư trong thời hạn 1 giờ; đề nghị tiếp tục có hiệu lực.')
          )
      where id = v_offer.id
      returning * into v_offer;
    elsif v_offer.funding_deadline_at <= v_now then
      update public.offers
      set status = 'insufficient_balance',
          funding_deadline_at = null,
          updated_at = v_now,
          history = coalesce(history, '[]'::jsonb) || jsonb_build_array(
            jsonb_build_object('at', v_now_iso, 'text', 'Quá hạn 1 giờ nạp ví nhưng số dư vẫn chưa đủ; hệ thống đã tự động hủy đề nghị.')
          )
      where id = v_offer.id;

      return jsonb_build_object(
        'ok', false,
        'offerCancelled', true,
        'error', 'Đề nghị đã tự hủy do ví người mua không đủ số dư trong thời hạn quy định.'
      );
    end if;
  end if;

  if v_offer.status not in ('pending', 'countered') then
    return jsonb_build_object(
      'ok', false,
      'offerCancelled', false,
      'error',
      case
        when v_offer.status = 'insufficient_balance'
          then 'Đề nghị đã tự hủy do ví người mua không đủ số dư trong thời hạn quy định.'
        else 'Đề nghị này đã được xử lý hoặc hết hạn trước đó.'
      end
    );
  end if;

  -- Trả lại held_offers legacy nếu có
  v_legacy := least(coalesce(v_wallet.held_offers, 0), v_offer.amount);
  if v_legacy > 0 then
    update public.wallets
    set held_offers = held_offers - v_legacy,
        available = available + v_legacy,
        updated_at = v_now
    where profile_id = v_offer.buyer_id
    returning * into v_wallet;
  end if;

  if p_mode = 'seller_accept' then
    if v_offer.seller_id <> p_actor_id then
      return jsonb_build_object('ok', false, 'offerCancelled', false, 'error', 'Chỉ chủ món mới được chấp nhận đề nghị.');
    end if;
    if v_offer.status = 'countered' then
      return jsonb_build_object('ok', false, 'offerCancelled', false, 'error', 'Đang chờ người mua phản hồi giá mới bạn vừa đề xuất.');
    end if;
    v_final_amount := v_offer.amount;
  elsif p_mode = 'buyer_accept_counter' then
    if v_offer.buyer_id <> p_actor_id then
      return jsonb_build_object('ok', false, 'offerCancelled', false, 'error', 'Chỉ người mua mới được đồng ý mức giá đề xuất lại.');
    end if;
    if v_offer.status <> 'countered' or v_offer.counter_amount is null then
      return jsonb_build_object('ok', false, 'offerCancelled', false, 'error', 'Không có đề xuất giá mới để đồng ý.');
    end if;
    v_final_amount := v_offer.counter_amount;
  else
    return jsonb_build_object('ok', false, 'offerCancelled', false, 'error', 'Thao tác chấp nhận đề nghị không hợp lệ.');
  end if;

  if v_wallet.available < v_final_amount then
    if v_offer.funding_deadline_at is not null and v_now < v_offer.funding_deadline_at then
      v_shortfall := v_final_amount - v_wallet.available;
      return jsonb_build_object(
        'ok', false,
        'offerCancelled', false,
        'error', 'Ví người mua đang thiếu ' || trim(to_char(v_shortfall, 'FM999G999G999G999')) || 'đ và đang trong thời hạn 1 giờ nạp thêm tiền.'
      );
    end if;

    update public.offers
    set status = 'insufficient_balance',
        funding_deadline_at = null,
        updated_at = v_now,
        history = coalesce(history, '[]'::jsonb) || jsonb_build_array(
          jsonb_build_object('at', v_now_iso, 'text', 'Số dư khả dụng của người mua không đủ tại thời điểm chốt; hệ thống đã tự động hủy đề nghị.')
        )
    where id = v_offer.id;

    return jsonb_build_object(
      'ok', false,
      'offerCancelled', true,
      'error', 'Số dư khả dụng trong ví người mua không đủ để giữ tiền; đề nghị đã được tự động hủy.'
    );
  end if;

  if v_locked_count <> cardinality(v_raw_listing_ids) then
    return jsonb_build_object('ok', false, 'offerCancelled', false, 'error', 'Một món trong đề nghị không còn khả dụng để chốt đơn.');
  end if;

  if exists (
    select 1
    from public.listings
    where id = any(v_raw_listing_ids)
      and (deleted_at is not null or status <> 'available')
  ) then
    return jsonb_build_object('ok', false, 'offerCancelled', false, 'error', 'Một món trong đề nghị không còn khả dụng để chốt đơn.');
  end if;

  select coalesce(jsonb_agg(
    jsonb_build_object(
      'id', l.id,
      'title', l.title,
      'price', l.price,
      'category', l.category,
      'condition', l.condition,
      'district', l.district,
      'imageUrl', case
        when coalesce(nullif(l.image_urls->>0, ''), nullif(l.image_url, ''), '') like 'data:image/%' then ''
        else coalesce(nullif(l.image_urls->>0, ''), nullif(l.image_url, ''), '')
      end
    )
    order by u.ord
  ), '[]'::jsonb)
  into v_snapshots
  from jsonb_array_elements_text(v_offer.listing_ids) with ordinality as u(lid, ord)
  join public.listings l on l.id = u.lid;

  update public.listings
  set status = 'reserved',
      updated_at = v_now
  where id = any(v_raw_listing_ids);

  update public.wallets
  set available = available - v_final_amount,
      held_orders = held_orders + v_final_amount,
      updated_at = v_now
  where profile_id = v_offer.buyer_id
  returning available into v_remaining_available;

  select coalesce(is_virtual, false)
  into v_seller_virtual
  from public.profiles
  where id = v_offer.seller_id;

  insert into public.orders (
    id, order_code, offer_id, buyer_id, buyer_name, seller_id, seller_name,
    seller_is_virtual, listing_ids, product_snapshots, amount, fee, seller_net,
    status, previous_status, buy_confirmed_at, accepted_at, shipped_at, received_at,
    handover_image_url, delivery, reminders, cancel_reason, dispute, return_request,
    history, created_at, updated_at, deleted_at
  ) values (
    p_order_id,
    p_order_code,
    v_offer.id,
    v_offer.buyer_id,
    v_offer.buyer_name,
    v_offer.seller_id,
    v_offer.seller_name,
    v_seller_virtual,
    v_offer.listing_ids,
    v_snapshots,
    v_final_amount,
    null,
    null,
    'awaiting_delivery',
    null,
    null,
    v_now,
    null,
    null,
    '',
    null,
    '[]'::jsonb,
    null,
    null,
    null,
    jsonb_build_array(
      jsonb_build_object('at', v_now_iso, 'text', 'Đã chốt đề nghị và giữ tiền hàng an toàn cho đơn; chờ thống nhất giao nhận.')
    ),
    v_now,
    v_now,
    null
  );

  update public.offers
  set status = 'accepted',
      order_id = p_order_id,
      amount = v_final_amount,
      counter_amount = case when p_mode = 'buyer_accept_counter' then null else counter_amount end,
      funding_deadline_at = null,
      updated_at = v_now,
      history = coalesce(history, '[]'::jsonb) || jsonb_build_array(
        jsonb_build_object('at', v_now_iso, 'text', 'Đã chốt thành đơn ' || p_order_code || '.')
      )
  where id = v_offer.id;

  insert into public.ledger_entries (id, profile_id, type, text, reference_id, delta_available, created_at)
  values (
    'led_' || floor(extract(epoch from v_now) * 1000)::bigint || '_' || substr(md5(random()::text), 1, 6),
    v_offer.buyer_id,
    'order_lock',
    'Giữ tiền hàng cho đơn ' || p_order_code,
    p_order_id,
    -v_final_amount,
    v_now
  );

  -- Hủy các đề nghị giao cắt món hoặc của cùng buyer không còn đủ số dư
  for v_competing in
    select *
    from public.offers
    where id <> v_offer.id
      and deleted_at is null
      and status in ('pending', 'countered')
      and (
        buyer_id = v_offer.buyer_id
        or exists (
          select 1
          from jsonb_array_elements_text(listing_ids) as x
          where x = any(v_raw_listing_ids)
        )
      )
    order by id
    for update
  loop
    if exists (
      select 1
      from jsonb_array_elements_text(v_competing.listing_ids) as x
      where x = any(v_raw_listing_ids)
    ) then
      update public.offers
      set status = 'superseded',
          funding_deadline_at = null,
          updated_at = v_now,
          history = coalesce(history, '[]'::jsonb) || jsonb_build_array(
            jsonb_build_object('at', v_now_iso, 'text', 'Món trong đề nghị đã có người chốt đơn trước.')
          )
      where id = v_competing.id;
      continue;
    end if;

    if v_competing.buyer_id = v_offer.buyer_id and v_competing.funding_deadline_at is null then
      v_needed := case
        when v_competing.status = 'countered' and v_competing.counter_amount is not null then v_competing.counter_amount
        else v_competing.amount
      end;
      if v_remaining_available < v_needed then
        update public.offers
        set status = 'insufficient_balance',
            funding_deadline_at = null,
            updated_at = v_now,
            history = coalesce(history, '[]'::jsonb) || jsonb_build_array(
              jsonb_build_object('at', v_now_iso, 'text', 'Hệ thống tự hủy do số dư khả dụng còn lại không đủ sau khi chốt đơn khác.')
            )
        where id = v_competing.id;
      end if;
    end if;
  end loop;

  return jsonb_build_object('ok', true, 'orderId', p_order_id);
end;
$$;

-- 6.3 Admin duyệt hoặc hoàn tác phiếu nạp ví nguyên tử
create or replace function public.rpc_admin_review_topup(
  p_topup_id text,
  p_next_status text,
  p_bill_note text default ''
)
returns jsonb
language plpgsql
security invoker
set search_path = public
as $$
declare
  v_now timestamptz := now();
  v_topup public.wallet_topups%rowtype;
  v_wallet public.wallets%rowtype;
begin
  if p_next_status not in ('manual_verified', 'needs_review', 'pending') then
    return jsonb_build_object('ok', false, 'status', 400, 'error', 'Trạng thái duyệt bill không hợp lệ.');
  end if;

  select * into v_topup
  from public.wallet_topups
  where id = p_topup_id and deleted_at is null
  for update;

  if not found then
    return jsonb_build_object('ok', false, 'status', 404, 'error', 'Không tìm thấy phiếu nạp ví.');
  end if;

  if v_topup.is_sandbox_credit then
    return jsonb_build_object('ok', false, 'status', 400, 'error', 'Giao dịch nạp thử mô phỏng không cần duyệt lại.');
  end if;

  insert into public.wallets (profile_id, updated_at)
  values (v_topup.profile_id, v_now)
  on conflict (profile_id) do nothing;

  select * into v_wallet
  from public.wallets
  where profile_id = v_topup.profile_id
  for update;

  if v_topup.bill_status <> 'manual_verified' and p_next_status = 'manual_verified' then
    update public.wallets
    set available = available + v_topup.amount,
        updated_at = v_now
    where profile_id = v_topup.profile_id;

    insert into public.ledger_entries (id, profile_id, type, text, reference_id, delta_available, created_at)
    values (
      'led_' || floor(extract(epoch from v_now) * 1000)::bigint || '_' || substr(md5(random()::text), 1, 6),
      v_topup.profile_id,
      'wallet_topup_verified',
      'Admin đã duyệt bill nạp ví +' || trim(to_char(v_topup.amount, 'FM999G999G999G999')) || 'đ',
      v_topup.id,
      v_topup.amount,
      v_now
    );
  elsif v_topup.bill_status = 'manual_verified' and p_next_status <> 'manual_verified' then
    if v_wallet.available < v_topup.amount then
      return jsonb_build_object(
        'ok', false,
        'status', 400,
        'error', 'Số dư khả dụng của người dùng đã thấp hơn khoản nạp nên không thể thu hồi trực tiếp.'
      );
    end if;

    update public.wallets
    set available = available - v_topup.amount,
        updated_at = v_now
    where profile_id = v_topup.profile_id;

    insert into public.ledger_entries (id, profile_id, type, text, reference_id, delta_available, created_at)
    values (
      'led_' || floor(extract(epoch from v_now) * 1000)::bigint || '_' || substr(md5(random()::text), 1, 6),
      v_topup.profile_id,
      'wallet_topup_reverted',
      'Admin hoàn tác duyệt bill -' || trim(to_char(v_topup.amount, 'FM999G999G999G999')) || 'đ',
      v_topup.id,
      -v_topup.amount,
      v_now
    );
  end if;

  update public.wallet_topups
  set bill_status = p_next_status,
      bill_note = left(trim(coalesce(p_bill_note, '')), 400),
      reviewed_at = v_now
  where id = v_topup.id;

  return jsonb_build_object('ok', true, 'topupId', v_topup.id);
end;
$$;

-- 6.4 Tạo lệnh rút tiền ví nguyên tử (chống bấm đúp rút 2 lần cùng số dư)
create or replace function public.rpc_request_withdrawal(
  p_withdrawal_id text,
  p_profile_id text,
  p_profile_name text,
  p_amount bigint,
  p_bank_name text,
  p_bank_account_number text,
  p_bank_account_name text,
  p_note text default ''
)
returns jsonb
language plpgsql
security invoker
set search_path = public
as $$
declare
  v_now timestamptz := now();
  v_wallet public.wallets%rowtype;
begin
  if p_amount < 20000 or p_amount > 20000000 then
    return jsonb_build_object('ok', false, 'status', 400, 'error', 'Số tiền rút mỗi lần từ 20.000đ đến 20.000.000đ.');
  end if;

  insert into public.wallets (profile_id, updated_at)
  values (p_profile_id, v_now)
  on conflict (profile_id) do nothing;

  select * into v_wallet
  from public.wallets
  where profile_id = p_profile_id
  for update;

  if v_wallet.available < p_amount then
    return jsonb_build_object('ok', false, 'status', 400, 'error', 'Số dư khả dụng chưa đủ để tạo lệnh rút.');
  end if;

  update public.wallets
  set available = available - p_amount,
      withdraw_pending = withdraw_pending + p_amount,
      updated_at = v_now
  where profile_id = p_profile_id;

  insert into public.wallet_withdrawals (
    id, profile_id, profile_name, amount, bank_name, bank_account_number,
    bank_account_name, note, status, admin_note, created_at, reviewed_at, deleted_at
  ) values (
    p_withdrawal_id,
    p_profile_id,
    p_profile_name,
    p_amount,
    trim(p_bank_name),
    trim(p_bank_account_number),
    trim(p_bank_account_name),
    left(trim(coalesce(p_note, '')), 300),
    'pending',
    '',
    v_now,
    null,
    null
  );

  insert into public.ledger_entries (id, profile_id, type, text, reference_id, delta_available, created_at)
  values (
    'led_' || floor(extract(epoch from v_now) * 1000)::bigint || '_' || substr(md5(random()::text), 1, 6),
    p_profile_id,
    'wallet_withdraw_request',
    'Tạo lệnh rút tiền về ' || trim(p_bank_name) || ' (' || trim(p_bank_account_number) || ')',
    p_withdrawal_id,
    -p_amount,
    v_now
  );

  return jsonb_build_object('ok', true, 'withdrawalId', p_withdrawal_id);
end;
$$;

-- 6.5 Admin duyệt hoặc từ chối lệnh rút tiền nguyên tử
create or replace function public.rpc_admin_review_withdrawal(
  p_withdrawal_id text,
  p_decision text,
  p_admin_note text default ''
)
returns jsonb
language plpgsql
security invoker
set search_path = public
as $$
declare
  v_now timestamptz := now();
  v_wd public.wallet_withdrawals%rowtype;
  v_wallet public.wallets%rowtype;
  v_clean_note text := left(trim(coalesce(p_admin_note, '')), 400);
begin
  if p_decision not in ('completed', 'rejected') then
    return jsonb_build_object('ok', false, 'status', 400, 'error', 'Quyết định duyệt rút không hợp lệ.');
  end if;

  select * into v_wd
  from public.wallet_withdrawals
  where id = p_withdrawal_id and deleted_at is null
  for update;

  if not found then
    return jsonb_build_object('ok', false, 'status', 404, 'error', 'Không tìm thấy lệnh rút tiền.');
  end if;

  if v_wd.status <> 'pending' then
    return jsonb_build_object('ok', false, 'status', 400, 'error', 'Lệnh rút tiền này đã được xử lý trước đó.');
  end if;

  select * into v_wallet
  from public.wallets
  where profile_id = v_wd.profile_id
  for update;

  if not found or v_wallet.withdraw_pending < v_wd.amount then
    return jsonb_build_object('ok', false, 'status', 400, 'error', 'Số dư chờ rút của ví không khớp.');
  end if;

  if p_decision = 'completed' then
    update public.wallets
    set withdraw_pending = withdraw_pending - v_wd.amount,
        withdraw_paid = withdraw_paid + v_wd.amount,
        updated_at = v_now
    where profile_id = v_wd.profile_id;

    insert into public.ledger_entries (id, profile_id, type, text, reference_id, delta_available, created_at)
    values (
      'led_' || floor(extract(epoch from v_now) * 1000)::bigint || '_' || substr(md5(random()::text), 1, 6),
      v_wd.profile_id,
      'wallet_withdraw_completed',
      'Đã chuyển khoản rút tiền ' || trim(to_char(v_wd.amount, 'FM999G999G999G999')) || 'đ' || case when v_clean_note <> '' then ' (' || v_clean_note || ')' else '' end,
      v_wd.id,
      0,
      v_now
    );
  else
    update public.wallets
    set withdraw_pending = withdraw_pending - v_wd.amount,
        available = available + v_wd.amount,
        updated_at = v_now
    where profile_id = v_wd.profile_id;

    insert into public.ledger_entries (id, profile_id, type, text, reference_id, delta_available, created_at)
    values (
      'led_' || floor(extract(epoch from v_now) * 1000)::bigint || '_' || substr(md5(random()::text), 1, 6),
      v_wd.profile_id,
      'wallet_withdraw_rejected',
      'Hoàn lại tiền do lệnh rút chưa được duyệt' || case when v_clean_note <> '' then ' (' || v_clean_note || ')' else '' end,
      v_wd.id,
      v_wd.amount,
      v_now
    );
  end if;

  update public.wallet_withdrawals
  set status = p_decision,
      admin_note = v_clean_note,
      reviewed_at = v_now
  where id = v_wd.id;

  return jsonb_build_object('ok', true, 'withdrawalId', v_wd.id);
end;
$$;

-- 6.6 Giải ngân đơn hàng nguyên tử (Người mua nhận hàng / Admin chốt đối soát)
create or replace function public.rpc_settle_order(
  p_order_id text,
  p_actor_id text,
  p_mode text,
  p_note text default '',
  p_fee_rate numeric default 0
)
returns jsonb
language plpgsql
security invoker
set search_path = public
as $$
declare
  v_now timestamptz := now();
  v_now_iso text := to_char(v_now at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"');
  v_order public.orders%rowtype;
  v_buyer_wallet public.wallets%rowtype;
  v_seller_wallet public.wallets%rowtype;
  v_fee bigint;
  v_seller_net bigint;
  v_clean_note text := left(trim(coalesce(p_note, '')), 400);
  v_prefix text;
  v_fee_note text;
  v_listing_ids text[];
begin
  select * into v_order
  from public.orders
  where id = p_order_id and deleted_at is null
  for update;

  if not found then
    return jsonb_build_object('ok', false, 'status', 404, 'error', 'Không tìm thấy đơn hàng.');
  end if;

  if p_mode = 'buyer_receive' then
    if v_order.buyer_id <> p_actor_id then
      return jsonb_build_object('ok', false, 'status', 403, 'error', 'Chỉ người mua mới có quyền xác nhận đã nhận và kiểm tra hàng.');
    end if;
    if v_order.status <> 'shipped' then
      return jsonb_build_object('ok', false, 'status', 400, 'error', 'Đơn chưa bàn giao hoặc đang tranh chấp/đối soát nên bị chặn giải ngân.');
    end if;
    v_prefix := 'Người mua xác nhận đã nhận hàng';
  elsif p_mode = 'admin_reconciliation' then
    if v_order.status <> 'needs_reconciliation' then
      return jsonb_build_object('ok', false, 'status', 400, 'error', 'Đơn không ở trạng thái chờ hỗ trợ đối soát.');
    end if;
    v_prefix := 'Admin đối soát hoàn tất' || case when v_clean_note <> '' then ' (' || v_clean_note || ')' else '' end;
  else
    return jsonb_build_object('ok', false, 'status', 400, 'error', 'Chế độ giải ngân không hợp lệ.');
  end if;

  -- Khóa ví buyer và seller theo thứ tự profile_id cố định
  insert into public.wallets (profile_id, updated_at)
  values (v_order.buyer_id, v_now), (v_order.seller_id, v_now)
  on conflict (profile_id) do nothing;

  perform 1
  from public.wallets
  where profile_id in (v_order.buyer_id, v_order.seller_id)
  order by profile_id
  for update;

  select * into v_buyer_wallet from public.wallets where profile_id = v_order.buyer_id;
  select * into v_seller_wallet from public.wallets where profile_id = v_order.seller_id;

  if v_buyer_wallet.held_orders < v_order.amount then
    return jsonb_build_object('ok', false, 'status', 400, 'error', 'Số tiền đang giữ của đơn không khớp.');
  end if;

  select array(select distinct x from jsonb_array_elements_text(v_order.listing_ids) as x)
  into v_listing_ids;

  if v_listing_ids is not null and cardinality(v_listing_ids) > 0 then
    perform 1 from public.listings where id = any(v_listing_ids) order by id for update;
    update public.listings
    set status = 'sold',
        updated_at = v_now
    where id = any(v_listing_ids);
  end if;

  v_fee := round(v_order.amount * coalesce(p_fee_rate, 0))::bigint;
  v_seller_net := v_order.amount - v_fee;

  update public.wallets
  set held_orders = held_orders - v_order.amount,
      updated_at = v_now
  where profile_id = v_order.buyer_id;

  update public.wallets
  set platform_fees = platform_fees + v_fee,
      seller_earnings_virtual = seller_earnings_virtual + case when v_order.seller_is_virtual then v_seller_net else 0 end,
      seller_earnings = seller_earnings + case when v_order.seller_is_virtual then 0 else v_seller_net end,
      available = available + case when v_order.seller_is_virtual then 0 else v_seller_net end,
      updated_at = v_now
  where profile_id = v_order.seller_id;

  v_fee_note := case
    when v_fee = 0 then 'Phí bảo vệ 0đ (Ưu đãi thử nghiệm)'
    else 'Phí sàn ' || trim(to_char(v_fee, 'FM999G999G999G999')) || 'đ'
  end;

  update public.orders
  set fee = v_fee,
      seller_net = v_seller_net,
      status = 'completed',
      received_at = v_now,
      updated_at = v_now,
      dispute = case
        when p_mode = 'admin_reconciliation' and dispute is not null then
          dispute || jsonb_build_object('status', 'resolved', 'outcome', 'complete', 'resolvedAt', v_now_iso)
        else dispute
      end,
      history = coalesce(history, '[]'::jsonb) || jsonb_build_array(
        jsonb_build_object(
          'at', v_now_iso,
          'text', v_prefix || ': giải ngân ' || trim(to_char(v_seller_net, 'FM999G999G999G999')) || 'đ cho người bán (' || v_fee_note || ').'
        )
      )
  where id = v_order.id;

  insert into public.ledger_entries (id, profile_id, type, text, reference_id, delta_available, created_at)
  values (
    'led_' || floor(extract(epoch from v_now) * 1000)::bigint || '_' || substr(md5(random()::text), 1, 6),
    v_order.seller_id,
    'order_settle',
    'Nhận tiền bán đơn ' || v_order.order_code || ' (' || v_fee_note || ')',
    v_order.id,
    case when v_order.seller_is_virtual then 0 else v_seller_net end,
    v_now
  );

  return jsonb_build_object('ok', true, 'orderId', v_order.id);
end;
$$;

-- 6.7 Hoàn tiền / Hủy đơn nguyên tử
create or replace function public.rpc_refund_order(
  p_order_id text,
  p_actor_id text,
  p_mode text,
  p_reason text default '',
  p_cancel_window_hours integer default 6
)
returns jsonb
language plpgsql
security invoker
set search_path = public
as $$
declare
  v_now timestamptz := now();
  v_now_iso text := to_char(v_now at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"');
  v_order public.orders%rowtype;
  v_buyer_wallet public.wallets%rowtype;
  v_clean_reason text := left(trim(coalesce(p_reason, '')), 600);
  v_reopen_listing boolean := false;
  v_next_status text := 'refunded';
  v_ledger_type text := 'order_refund';
  v_history_text text := 'Đã hoàn tiền hàng về ví người mua.';
  v_listing_ids text[];
begin
  select * into v_order
  from public.orders
  where id = p_order_id and deleted_at is null
  for update;

  if not found then
    return jsonb_build_object('ok', false, 'status', 404, 'error', 'Không tìm thấy đơn hàng.');
  end if;

  if p_mode = 'cancel_order' then
    if v_order.buyer_id <> p_actor_id and v_order.seller_id <> p_actor_id then
      return jsonb_build_object('ok', false, 'status', 403, 'error', 'Bạn không có quyền thao tác đơn này.');
    end if;
    if v_clean_reason = '' then
      return jsonb_build_object('ok', false, 'status', 400, 'error', 'Vui lòng nhập lý do hủy.');
    end if;

    if v_order.status = 'shipped' then
      update public.orders
      set status = 'return_requested',
          return_request = jsonb_build_object(
            'reason', v_clean_reason,
            'status', 'requested',
            'requestedAt', v_now_iso
          ),
          updated_at = v_now,
          history = coalesce(history, '[]'::jsonb) || jsonb_build_array(
            jsonb_build_object('at', v_now_iso, 'text', 'Đã bàn giao nên chuyển thành yêu cầu hoàn trả: ' || v_clean_reason)
          )
      where id = v_order.id;
      return jsonb_build_object('ok', true, 'orderId', v_order.id);
    end if;

    if v_order.status not in ('awaiting_delivery', 'ready') then
      return jsonb_build_object('ok', false, 'status', 400, 'error', 'Đơn không thể hủy trực tiếp ở trạng thái hiện tại.');
    end if;
    if v_now - v_order.accepted_at > make_interval(hours => coalesce(p_cancel_window_hours, 6)) then
      return jsonb_build_object('ok', false, 'status', 400, 'error', 'Đã quá cửa sổ hủy trực tiếp 6 giờ; vui lòng mở tranh chấp/hỗ trợ.');
    end if;

    v_reopen_listing := true;
    v_next_status := 'cancelled';
    v_ledger_type := 'order_cancel_refund';
    v_history_text := 'Đã hủy đơn, hoàn tiền hàng về ví người mua và mở bán lại món.';
  elsif p_mode = 'confirm_return' then
    if p_actor_id <> '__admin__'
       and v_order.seller_id <> p_actor_id
       and not (v_order.seller_is_virtual and v_order.buyer_id = p_actor_id) then
      return jsonb_build_object('ok', false, 'status', 403, 'error', 'Chỉ người bán nhận lại hàng mới được xác nhận.');
    end if;
    if v_order.status <> 'return_in_transit' or v_order.return_request is null then
      return jsonb_build_object('ok', false, 'status', 400, 'error', 'Chưa có hàng trả đang chờ xác nhận.');
    end if;
  elsif p_mode = 'admin_reconciliation_refund' then
    if v_order.status <> 'needs_reconciliation' then
      return jsonb_build_object('ok', false, 'status', 400, 'error', 'Đơn không ở trạng thái chờ hỗ trợ đối soát.');
    end if;
  elsif p_mode = 'admin_dispute_waive_refund' then
    if v_order.status not in ('disputed', 'return_requested') then
      return jsonb_build_object('ok', false, 'status', 400, 'error', 'Ngoại lệ không trả hàng chỉ áp dụng cho đơn đang tranh chấp/chờ trả.');
    end if;
    if v_clean_reason = '' then
      return jsonb_build_object('ok', false, 'status', 400, 'error', 'Vui lòng ghi rõ lý do áp dụng ngoại lệ không trả hàng.');
    end if;
  elsif p_mode = 'admin_dispute_refund' then
    if v_order.status <> 'disputed' or v_order.dispute is null then
      return jsonb_build_object('ok', false, 'status', 400, 'error', 'Đơn không có tranh chấp đang mở.');
    end if;
    if coalesce(v_order.previous_status, '') = 'shipped' then
      return jsonb_build_object('ok', false, 'status', 400, 'error', 'Đơn đã bàn giao cần đi theo quy trình duyệt trả hàng.');
    end if;
  else
    return jsonb_build_object('ok', false, 'status', 400, 'error', 'Chế độ hoàn tiền không hợp lệ.');
  end if;

  insert into public.wallets (profile_id, updated_at)
  values (v_order.buyer_id, v_now)
  on conflict (profile_id) do nothing;

  select * into v_buyer_wallet
  from public.wallets
  where profile_id = v_order.buyer_id
  for update;

  if v_buyer_wallet.held_orders < v_order.amount then
    return jsonb_build_object('ok', false, 'status', 400, 'error', 'Số tiền đang giữ của đơn không khớp để hoàn.');
  end if;

  select array(select distinct x from jsonb_array_elements_text(v_order.listing_ids) as x)
  into v_listing_ids;

  if v_listing_ids is not null and cardinality(v_listing_ids) > 0 then
    perform 1 from public.listings where id = any(v_listing_ids) order by id for update;
    update public.listings
    set status = case when v_reopen_listing then 'available' else 'reserved' end,
        updated_at = v_now
    where id = any(v_listing_ids);
  end if;

  update public.wallets
  set held_orders = held_orders - v_order.amount,
      available = available + v_order.amount,
      updated_at = v_now
  where profile_id = v_order.buyer_id;

  update public.orders
  set status = v_next_status,
      cancel_reason = case when p_mode = 'cancel_order' then v_clean_reason else cancel_reason end,
      dispute = case
        when p_mode = 'admin_reconciliation_refund' and dispute is not null then
          dispute || jsonb_build_object('status', 'resolved', 'outcome', 'refund', 'resolvedAt', v_now_iso)
        when p_mode = 'admin_dispute_waive_refund' and dispute is not null then
          dispute || jsonb_build_object('status', 'resolved', 'outcome', 'refund', 'returnRequired', false, 'resolvedAt', v_now_iso)
        when p_mode = 'admin_dispute_refund' and dispute is not null then
          dispute || jsonb_build_object('status', 'resolved', 'outcome', 'refund', 'resolvedAt', v_now_iso)
        else dispute
      end,
      return_request = case
        when p_mode = 'confirm_return' and return_request is not null then
          return_request || jsonb_build_object('status', 'confirmed', 'confirmedAt', v_now_iso)
        when p_mode = 'admin_dispute_waive_refund' and return_request is not null then
          return_request || jsonb_build_object('status', 'waived', 'waivedAt', v_now_iso, 'decisionReason', v_clean_reason)
        else return_request
      end,
      updated_at = v_now,
      history = coalesce(history, '[]'::jsonb) || (
        case
          when p_mode = 'admin_dispute_waive_refund' then
            jsonb_build_array(
              jsonb_build_object('at', v_now_iso, 'text', 'Admin xử lý ngoại lệ hoàn tiền không cần trả hàng: ' || v_clean_reason),
              jsonb_build_object('at', v_now_iso, 'text', v_history_text)
            )
          when p_mode = 'admin_reconciliation_refund' and v_clean_reason <> '' then
            jsonb_build_array(
              jsonb_build_object('at', v_now_iso, 'text', v_history_text),
              jsonb_build_object('at', v_now_iso, 'text', 'Admin đối soát hoàn tiền cho người mua: ' || v_clean_reason)
            )
          else
            jsonb_build_array(jsonb_build_object('at', v_now_iso, 'text', v_history_text))
        end
      )
  where id = v_order.id;

  insert into public.ledger_entries (id, profile_id, type, text, reference_id, delta_available, created_at)
  values (
    'led_' || floor(extract(epoch from v_now) * 1000)::bigint || '_' || substr(md5(random()::text), 1, 6),
    v_order.buyer_id,
    v_ledger_type,
    'Hoàn tiền hàng đơn ' || v_order.order_code,
    v_order.id,
    v_order.amount,
    v_now
  );

  return jsonb_build_object('ok', true, 'orderId', v_order.id);
end;
$$;

-- Khóa chặt toàn bộ 7 RPC: chỉ service_role được phép gọi
revoke all on function
  public.rpc_reconcile_expired_offers(timestamptz),
  public.rpc_accept_offer(text, text, text, text, text, numeric),
  public.rpc_admin_review_topup(text, text, text),
  public.rpc_request_withdrawal(text, text, text, bigint, text, text, text, text),
  public.rpc_admin_review_withdrawal(text, text, text),
  public.rpc_settle_order(text, text, text, text, numeric),
  public.rpc_refund_order(text, text, text, text, integer)
from public, anon, authenticated;

grant execute on function
  public.rpc_reconcile_expired_offers(timestamptz),
  public.rpc_accept_offer(text, text, text, text, text, numeric),
  public.rpc_admin_review_topup(text, text, text),
  public.rpc_request_withdrawal(text, text, text, bigint, text, text, text, text),
  public.rpc_admin_review_withdrawal(text, text, text),
  public.rpc_settle_order(text, text, text, text, numeric),
  public.rpc_refund_order(text, text, text, text, integer)
to service_role;
