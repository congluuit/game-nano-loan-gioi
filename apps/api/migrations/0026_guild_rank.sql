-- Bảng xếp hạng bang (GET /v1/guild/rank, routes/guild.ts). Xếp theo cấp bang, rồi tổng lực chiến, rồi số
-- người trong một cụm; chỉ mục để đọc top và đếm số bang đứng trên bang của tôi không quét cả bảng.
CREATE INDEX IF NOT EXISTS guilds_rank ON guilds (world_id, status, level DESC, power DESC, member_count DESC);
