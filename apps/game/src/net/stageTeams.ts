// Đội qua ải nhiều nhất: GET /v1/stages/:stage/teams. Offline, lỗi mạng hay ải chưa ai qua thì trả mảng rỗng, màn ẩn dòng này.
// Bản dev có ?mockboards=1 thì trả ba đội giả.
import { decodeTeam, encodeTeam } from '@nxt/core';
import type { StageTeam, StageTeamsResponse, TeamCode } from '@nxt/core';
import { API_URL, authHeaders } from './api';
import { currentSession } from './sync';
import { mockBoards } from './boards';

export interface StageTeamLook extends TeamCode { code: string; count: number }

const cache = new Map<number, StageTeamLook[]>();

const MOCK: StageTeam[] = [
  { code: encodeTeam([{ heroId: 'truong_phi', cell: 1 }, { heroId: 'lu_bo', cell: 0 }, { heroId: 'quan_vu', cell: 2 }, { heroId: 'gia_cat_luong', cell: 7 }, { heroId: 'hoa_da', cell: 6 }], 'ho_bao')!, count: 41 },
  { code: encodeTeam([{ heroId: 'tru_bat_gioi', cell: 1 }, { heroId: 'ton_ngo_khong', cell: 4 }, { heroId: 'duong_tang', cell: 7 }, { heroId: 'sa_tang', cell: 0 }])!, count: 18 },
  { code: encodeTeam([{ heroId: 'thanh_giong', cell: 1 }, { heroId: 'tam', cell: 7 }, { heroId: 'thach_sanh', cell: 2 }])!, count: 6 }
];

const looks = (teams: unknown): StageTeamLook[] => (Array.isArray(teams) ? (teams as StageTeam[]) : []).flatMap(x => {
  const r = typeof x?.code === 'string' ? decodeTeam(x.code) : null;
  return r?.ok ? [{ ...r.team, code: x.code, count: Number(x.count) || 1 }] : [];
});

export async function loadStageTeams(stage: number): Promise<StageTeamLook[]> {
  if (mockBoards()) return looks(MOCK);
  const hit = cache.get(stage);
  if (hit) return hit;
  const s = await currentSession();
  if (!s) return [];
  const path = `/v1/stages/${stage}/teams`;
  try {
    const res = await fetch(API_URL + path, { headers: { Accept: 'application/json', ...authHeaders(s, path) } });
    if (!res.ok) return [];
    const out = looks(((await res.json()) as StageTeamsResponse).teams);
    if (out.length) cache.set(stage, out);
    return out;
  } catch {
    return [];
  }
}
