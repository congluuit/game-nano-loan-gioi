-- Giftcode mỗi tài khoản một lần, không phải mỗi nhân vật.
-- giftcode_redeems.user_id: chủ tài khoản của nhân vật (roles.user_id; nhân vật cũ không có dòng roles thì role_id = user_id).
-- Dòng cũ: điền user_id từ roles. Tài khoản đã dùng một mã ở nhiều nhân vật trước bản sửa thì dòng sớm nhất giữ user_id, các dòng
-- sau thêm hậu tố ':<player_id>' để chỉ mục duy nhất tạo được (lượt cũ giữ nguyên, lượt mới bị chặn theo dòng sớm nhất).
-- objects/hooks/giftcode.ts giữ chỗ trong prepare (admin/giftcodes.ts reserveRedeem) và dựa vào chỉ mục này để chặn trùng tài khoản.

ALTER TABLE giftcode_redeems ADD COLUMN user_id TEXT NOT NULL DEFAULT '';

UPDATE giftcode_redeems SET user_id = COALESCE((SELECT user_id FROM roles WHERE roles.role_id = giftcode_redeems.player_id), player_id);

UPDATE giftcode_redeems SET user_id = user_id || ':' || player_id
WHERE EXISTS (
  SELECT 1 FROM giftcode_redeems o
  WHERE o.code = giftcode_redeems.code AND o.user_id = giftcode_redeems.user_id
    AND (o.at < giftcode_redeems.at OR (o.at = giftcode_redeems.at AND o.player_id < giftcode_redeems.player_id))
);

CREATE UNIQUE INDEX IF NOT EXISTS giftcode_redeems_user ON giftcode_redeems (code, user_id);
