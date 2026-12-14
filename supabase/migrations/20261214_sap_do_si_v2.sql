-- Migration cho Sạp đồ Si (v2):
-- Thêm cột an toàn (không xóa dữ liệu người dùng thật), đổi tên sàn mặc định và ẩn dữ liệu mẫu cũ.
-- Chạy file này 1 lần trong Supabase SQL Editor.

alter table public.listings add column if not exists image_urls jsonb not null default '[]'::jsonb;
alter table public.listings add column if not exists meetup_spot text not null default '';

alter table public.wanted_posts add column if not exists image_url text not null default '';
alter table public.wanted_posts add column if not exists meetup_spot text not null default '';

alter table public.offers add column if not exists funding_deadline_at timestamptz;

update public.shop_settings
set shop_name = 'Sạp đồ Si',
    announcement = 'Giao dịch quanh khu · Chỉ giữ tiền khi người bán nhận đề nghị · Phí bảo vệ 0đ (Beta)',
    bank_account_name = case when bank_account_name = 'CHO NHA MINH HA NOI' then 'SAP DO SI HA NOI' else bank_account_name end,
    updated_at = now()
where id = 'default' and shop_name = 'Chợ Nhà Mình';

-- Ẩn mềm dữ liệu seed/đối tác ảo cũ nếu tồn tại (giữ nguyên toàn bộ tin đăng thật của người dùng)
update public.listings
set deleted_at = now()
where deleted_at is null and (seller_is_virtual = true or id like 'lst_seed_%');

update public.wanted_posts
set deleted_at = now()
where deleted_at is null and id like 'w_seed_%';

update public.messages
set deleted_at = now()
where deleted_at is null and (sender_is_virtual = true or id like 'msg_seed_%');

update public.profiles
set deleted_at = now()
where deleted_at is null and is_virtual = true;
