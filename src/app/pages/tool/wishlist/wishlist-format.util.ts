/**
 * Định dạng cho trang Đồ muốn mua: tiền kiểu nói miệng ("1,5tr"), đọc giá gõ
 * tắt ("1tr5", "500k"), "nhắc 3 tuần trước", tên miền của link.
 */

const DAY_MS = 24 * 60 * 60 * 1000;

/** Số kiểu VN: 1 chữ số thập phân, dấu phẩy, bỏ ",0". */
function short(value: number): string {
  const rounded = Math.round(value * 10) / 10;
  return String(rounded).replace('.', ',');
}

/** 1500000 -> "1,5tr"; 500000 -> "500k"; 1200000000 -> "1,2 tỷ". */
export function formatVndShort(value: number | null | undefined): string {
  if (value === null || value === undefined || !Number.isFinite(value)) {
    return '';
  }
  if (value >= 1e9) return `${short(value / 1e9)} tỷ`;
  if (value >= 1e6) return `${short(value / 1e6)}tr`;
  if (value >= 1e3) return `${short(value / 1e3)}k`;
  return `${value}đ`;
}

/** 1500000 -> "1.500.000 đ" */
export function formatVndFull(value: number | null | undefined): string {
  if (value === null || value === undefined || !Number.isFinite(value)) {
    return '';
  }
  return `${Math.round(value)
    .toString()
    .replace(/\B(?=(\d{3})+(?!\d))/g, '.')} đ`;
}

const UNITS: Array<[RegExp, number]> = [
  [/^(ty|tỷ|tỉ|ti|b)$/, 1e9],
  [/^(tr|trieu|triệu|m|cu|củ)$/, 1e6],
  [/^(k|nghin|nghìn|ngan|ngàn)$/, 1e3],
  [/^(d|đ|vnd|dong|đồng)?$/, 1],
];

/**
 * Đọc giá gõ tắt:
 *   "1.500.000" / "1500000" / "1,5tr" / "1.5tr" / "1tr5" / "500k" /
 *   "2 triệu" / "1 tỷ 2".
 * Rỗng -> null; không đọc được -> NaN.
 */
export function parsePriceInput(
  input: string | null | undefined
): number | null {
  const raw = String(input ?? '')
    .trim()
    .toLowerCase();
  if (!raw) return null;

  const compact = raw.replace(/\s+/g, '');

  // Chỉ có số + dấu chấm/phẩy ngăn nghìn: "1.500.000", "1,200,000".
  if (/^\d{1,3}([.,]\d{3})+$/.test(compact)) {
    return Number(compact.replace(/[.,]/g, ''));
  }

  // <số><đơn vị><phần lẻ?>: "1tr5" = 1,5tr; "1ty2" = 1,2 tỷ.
  const match = compact.match(/^(\d+(?:[.,]\d+)?)([^\d.,]*)(\d+)?$/);
  if (!match) return NaN;
  const [, num, unitRaw, tail] = match;
  const unit = UNITS.find(([re]) => re.test(unitRaw));
  if (!unit) return NaN;
  const factor = unit[1];
  let value = Number(num.replace(',', '.'));
  if (tail) {
    // Phần sau đơn vị chỉ có nghĩa với tr/tỷ/k: "1tr5" -> 1.5tr.
    if (factor === 1) return NaN;
    value += Number(`0.${tail}`);
  }
  const result = Math.round(value * factor);
  return Number.isFinite(result) ? result : NaN;
}

/** "hôm nay", "hôm qua", "3 ngày trước", "2 tuần trước", "4 tháng trước". */
export function timeAgo(
  date: string | Date | null | undefined,
  now: Date = new Date()
): string {
  if (!date) return '';
  const then = new Date(date).getTime();
  if (Number.isNaN(then)) return '';
  const days = Math.floor((now.getTime() - then) / DAY_MS);
  if (days <= 0) return 'hôm nay';
  if (days === 1) return 'hôm qua';
  if (days < 7) return `${days} ngày trước`;
  if (days < 30) return `${Math.floor(days / 7)} tuần trước`;
  if (days < 365) return `${Math.floor(days / 30)} tháng trước`;
  return `${Math.floor(days / 365)} năm trước`;
}

/** Số ngày kể từ lần nhắc cuối — để làm mờ món "nguội". */
export function daysSince(
  date: string | Date | null | undefined,
  now: Date = new Date()
): number {
  if (!date) return 0;
  const then = new Date(date).getTime();
  if (Number.isNaN(then)) return 0;
  return Math.max(0, Math.floor((now.getTime() - then) / DAY_MS));
}

/** "https://www.shopee.vn/abc" -> "shopee.vn" */
export function linkHost(link: string | null | undefined): string {
  if (!link) return '';
  try {
    return new URL(link).hostname.replace(/^www\./, '');
  } catch {
    return '';
  }
}

/** Thứ tự danh sách chính — giống backend (helper/wishlist.js). */
export function compareWish(
  a: {
    mentionCount: number;
    lastMentionedAt?: string | null;
    createdAt?: string;
  },
  b: {
    mentionCount: number;
    lastMentionedAt?: string | null;
    createdAt?: string;
  }
): number {
  const byCount = (b.mentionCount || 0) - (a.mentionCount || 0);
  if (byCount) return byCount;
  const time = (d?: string | null) => (d ? new Date(d).getTime() : 0);
  const byLast = time(b.lastMentionedAt) - time(a.lastMentionedAt);
  if (byLast) return byLast;
  return time(a.createdAt) - time(b.createdAt);
}
