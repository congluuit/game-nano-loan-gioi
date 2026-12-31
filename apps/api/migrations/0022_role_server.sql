-- Dữ liệu theo nhân vật và việc hệ thống gắn máy chủ.
-- Bảng theo nhân vật (player_id là roleId) thêm server_id để lọc và xóa sạch theo máy chủ. Code ghi server_id lúc chèn:
--   purchases, pay_orders, refunds, ad_sessions, push_prefs, experiment_assignments, funnel_*: theo dòng roles của nhân vật
--   (account/roles.ts roleServerSql, không có dòng roles là alpha);
--   beta_welcome, giftcode_redeems, client_error_players, client_error_samples: máy chủ của nhân vật đang chơi (lỗi client chưa
--   đăng nhập thì rỗng).
-- Bảng hệ thống thêm server_id, rỗng là mọi máy chủ:
--   giftcodes: khác rỗng thì chỉ nhân vật của máy chủ đó dùng được (objects/hooks/account.ts chặn ở prepare redeem_code);
--   admin_mail_jobs: thư hàng loạt target all gửi mọi nhân vật của máy chủ đó (duyệt roles), rỗng là mọi nhân vật.
-- push_tokens giữ theo tài khoản (player_id là userId chủ thiết bị), không thêm cột.
-- Dữ liệu có sẵn đều thuộc Alpha (mọi nhân vật cũ ở alpha, migration 0020).

ALTER TABLE purchases ADD COLUMN server_id TEXT NOT NULL DEFAULT '';
ALTER TABLE pay_orders ADD COLUMN server_id TEXT NOT NULL DEFAULT '';
ALTER TABLE refunds ADD COLUMN server_id TEXT NOT NULL DEFAULT '';
ALTER TABLE ad_sessions ADD COLUMN server_id TEXT NOT NULL DEFAULT '';
ALTER TABLE giftcode_redeems ADD COLUMN server_id TEXT NOT NULL DEFAULT '';
ALTER TABLE beta_welcome ADD COLUMN server_id TEXT NOT NULL DEFAULT '';
ALTER TABLE push_prefs ADD COLUMN server_id TEXT NOT NULL DEFAULT '';
ALTER TABLE experiment_assignments ADD COLUMN server_id TEXT NOT NULL DEFAULT '';
ALTER TABLE funnel_players ADD COLUMN server_id TEXT NOT NULL DEFAULT '';
ALTER TABLE funnel_days ADD COLUMN server_id TEXT NOT NULL DEFAULT '';
ALTER TABLE funnel_ftue ADD COLUMN server_id TEXT NOT NULL DEFAULT '';
ALTER TABLE funnel_exps ADD COLUMN server_id TEXT NOT NULL DEFAULT '';
ALTER TABLE client_error_players ADD COLUMN server_id TEXT NOT NULL DEFAULT '';
ALTER TABLE client_error_samples ADD COLUMN server_id TEXT NOT NULL DEFAULT '';
ALTER TABLE giftcodes ADD COLUMN server_id TEXT NOT NULL DEFAULT '';
ALTER TABLE admin_mail_jobs ADD COLUMN server_id TEXT NOT NULL DEFAULT '';

UPDATE purchases SET server_id = 'alpha';
UPDATE pay_orders SET server_id = 'alpha';
UPDATE refunds SET server_id = 'alpha';
UPDATE ad_sessions SET server_id = 'alpha';
UPDATE giftcode_redeems SET server_id = 'alpha';
UPDATE beta_welcome SET server_id = 'alpha';
UPDATE push_prefs SET server_id = 'alpha';
UPDATE experiment_assignments SET server_id = 'alpha';
UPDATE funnel_players SET server_id = 'alpha';
UPDATE funnel_days SET server_id = 'alpha';
UPDATE funnel_ftue SET server_id = 'alpha';
UPDATE funnel_exps SET server_id = 'alpha';
UPDATE client_error_players SET server_id = 'alpha' WHERE player NOT LIKE 'anon%';
UPDATE client_error_samples SET server_id = 'alpha' WHERE player NOT LIKE 'anon%';

CREATE INDEX IF NOT EXISTS purchases_server ON purchases (server_id, at);
CREATE INDEX IF NOT EXISTS pay_orders_server ON pay_orders (server_id);
CREATE INDEX IF NOT EXISTS refunds_server ON refunds (server_id);
CREATE INDEX IF NOT EXISTS ad_sessions_server ON ad_sessions (server_id);
CREATE INDEX IF NOT EXISTS giftcode_redeems_server ON giftcode_redeems (server_id);
CREATE INDEX IF NOT EXISTS push_prefs_server ON push_prefs (server_id);
CREATE INDEX IF NOT EXISTS experiment_assignments_server ON experiment_assignments (server_id);
CREATE INDEX IF NOT EXISTS funnel_players_server ON funnel_players (server_id, created_day);
CREATE INDEX IF NOT EXISTS funnel_days_server ON funnel_days (server_id, day);
CREATE INDEX IF NOT EXISTS funnel_ftue_server ON funnel_ftue (server_id);
CREATE INDEX IF NOT EXISTS funnel_exps_server ON funnel_exps (server_id);
CREATE INDEX IF NOT EXISTS client_error_players_server ON client_error_players (server_id);
CREATE INDEX IF NOT EXISTS client_error_samples_server ON client_error_samples (server_id);
