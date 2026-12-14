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

-- 2. Hồ sơ người dùng (1 vai trò thống nhất + đối tác ảo)
create table if not exists public.profiles (
  id text primary key,
  display_name text not null,
  identifier text not null,
  method text not null check (method in ('phone', 'email', 'virtual')),
  district text not null default 'Cầu Giấy',
  is_virtual boolean not null default false,
  created_at timestamptz not null default now(),
  deleted_at timestamptz
);
create unique index if not exists idx_profiles_identifier_active
  on public.profiles (lower(identifier)) where deleted_at is null;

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

-- Bật RLS trên tất cả 14 bảng (mọi thao tác API route đi qua SUPABASE_SERVICE_ROLE_KEY)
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
