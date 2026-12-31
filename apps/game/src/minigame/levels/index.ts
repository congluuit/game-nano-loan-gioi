// Mọi file JSON trong thư mục này là một màn, xếp theo tên file. Thêm màn: chép một file, sửa số liệu, chạy kiểm tra
// Gói thẳng vào bundle nên trang playable không phải tải thêm.
import type { LevelDef } from '../types';

const files = import.meta.glob<LevelDef>('./*.json', { eager: true, import: 'default' });

export const LEVELS: LevelDef[] = Object.keys(files).sort().map(k => files[k]!);
