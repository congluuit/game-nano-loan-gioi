// Đếm tham chiếu và LRU cho tài nguyên nạp lười (texture không thuộc trận phải được trả sau trận). Thuần
// logic, không Pixi, để test được. Pixi 8 không đếm tham chiếu: Assets.unload hủy texture ngay dù còn sprite dùng, còn GCSystem
// chỉ trả bản trên GPU của texture lâu không vẽ (ảnh đã giải mã vẫn nằm trong RAM). Nên game tự giữ sổ: còn người dùng thì giữ,
// hết người dùng thì vào hàng chờ, hàng chờ quá cỡ mới trả cái cũ nhất (như nền trận KEEP_BGS ở battle/host.ts).

/** Sổ đếm tham chiếu kèm thứ tự dùng gần nhất. Khóa chưa add thì retain, release, touch bỏ qua. */
export class RefLru {
  private readonly refs = new Map<string, number>();
  /** Thứ tự dùng: Map giữ thứ tự chèn, đầu là cũ nhất. */
  private readonly order = new Map<string, true>();

  /** Khóa vừa nạp xong (chưa ai dùng). */
  add(k: string): void { if (!this.refs.has(k)) this.refs.set(k, 0); this.touch(k); }
  has(k: string): boolean { return this.refs.has(k); }
  /** Đưa khóa lên cuối hàng (mới dùng nhất). */
  touch(k: string): void { if (!this.refs.has(k)) return; this.order.delete(k); this.order.set(k, true); }
  retain(k: string): void { const n = this.refs.get(k); if (n === undefined) return; this.refs.set(k, n + 1); this.touch(k); }
  /** Bớt một người dùng, không xuống dưới 0. */
  release(k: string): void { const n = this.refs.get(k); if (n === undefined) return; this.refs.set(k, Math.max(0, n - 1)); this.touch(k); }
  count(k: string): number { return this.refs.get(k) ?? 0; }
  delete(k: string): void { this.refs.delete(k); this.order.delete(k); }
  /** Số khóa không còn ai dùng. */
  idle(): number { let n = 0; for (const v of this.refs.values()) if (v === 0) n++; return n; }

  /**
   * Khóa nên trả để số khóa rảnh còn tối đa cap: cũ nhất trước, bỏ qua khóa còn người dùng và khóa trong protect. Chỉ tính,
   * không xóa (nơi gọi trả tài nguyên rồi delete).
   */
  victims(cap: number, protect: ReadonlySet<string> = new Set()): string[] {
    let extra = this.idle() - cap;
    const out: string[] = [];
    for (const k of this.order.keys()) {
      if (extra <= 0) break;
      if (this.refs.get(k) !== 0 || protect.has(k)) continue;
      out.push(k);
      extra--;
    }
    return out;
  }
}

/**
 * Tập khóa của vài trận gần nhất (gói ảnh VFX): begin mở trận mới với tập cần, add ghi thêm khóa dùng giữa trận, has là khóa
 * còn thuộc một trong keep trận gần nhất (không thuộc thì trả được).
 */
export class RecentSets {
  private readonly sets: Array<Set<string>> = [];
  constructor(private readonly keep: number) {}
  begin(items: Iterable<string>): void {
    this.sets.unshift(new Set(items));
    this.sets.length = Math.min(this.sets.length, this.keep);
  }
  add(k: string): void { if (!this.sets.length) this.sets.push(new Set()); this.sets[0]!.add(k); }
  has(k: string): boolean { return this.sets.some(s => s.has(k)); }
}
