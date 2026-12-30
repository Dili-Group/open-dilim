-- 0016 — announcements nhận thêm con trỏ ẢNH phát kèm (thông báo lịch nghỉ, chương trình...).
-- Migration incremental viết TAY: 0001 chỉ chạy một lần trên volume rỗng, bảng đã tồn tại thì
-- CREATE IF NOT EXISTS ở đó là no-op nên cột mới phải ALTER ở đây.
-- Chạy: psql "$DATABASE_URL" -f migrations/0016_announcements_image.sql

BEGIN;

-- Con trỏ CDN, nullable: phần lớn thông báo chỉ có chữ, và mọi đợt cũ đều không có ảnh.
ALTER TABLE announcements ADD COLUMN IF NOT EXISTS image_url text;

COMMIT;
