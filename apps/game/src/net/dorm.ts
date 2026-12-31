// Đọc khu của người khác, bảng tin và xếp hạng Tiện Nghi trong bang. Tưới cây, dán sticker là lệnh core qua dispatchAsync.
import type { DormBoardInfo, DormRankRow, DormVisit } from '@nxt/core';
import { MOCK_FRIEND_PREFIX } from '@nxt/data';
import { t } from '../i18n';
import { apiEnabled } from './api';
import { call } from './friends';
import type { FriendsResult } from './friends';

const needNet = <T>(id = ''): Promise<FriendsResult<T>> | null =>
  apiEnabled() && !id.startsWith(MOCK_FRIEND_PREFIX) ? null : Promise.resolve({ ok: false, error: t('dorm.visit.offline'), net: true });

export const loadVisit = (id: string): Promise<FriendsResult<DormVisit>> => needNet<DormVisit>(id) ?? call<DormVisit>(`/v1/dorm/visit/${encodeURIComponent(id)}`);
export const loadBoard = (): Promise<FriendsResult<DormBoardInfo>> => needNet<DormBoardInfo>() ?? call<DormBoardInfo>('/v1/dorm/board');
/** items null là chưa vào bang. */
export const loadRank = (): Promise<FriendsResult<{ items: DormRankRow[] | null }>> => needNet<{ items: DormRankRow[] | null }>() ?? call('/v1/dorm/rank');
