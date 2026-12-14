import {
  compareWish,
  daysSince,
  formatVndFull,
  formatVndShort,
  linkHost,
  parsePriceInput,
  timeAgo,
} from './wishlist-format.util';

describe('wishlist-format.util', () => {
  describe('formatVndShort', () => {
    it('nói kiểu miệng', () => {
      expect(formatVndShort(1500000)).toBe('1,5tr');
      expect(formatVndShort(2000000)).toBe('2tr');
      expect(formatVndShort(500000)).toBe('500k');
      expect(formatVndShort(1200000000)).toBe('1,2 tỷ');
      expect(formatVndShort(900)).toBe('900đ');
      expect(formatVndShort(null)).toBe('');
    });
  });

  describe('formatVndFull', () => {
    it('chấm ngăn nghìn', () => {
      expect(formatVndFull(1500000)).toBe('1.500.000 đ');
      expect(formatVndFull(0)).toBe('0 đ');
      expect(formatVndFull(null)).toBe('');
    });
  });

  describe('parsePriceInput', () => {
    const cases: Array<[string, number]> = [
      ['1500000', 1500000],
      ['1.500.000', 1500000],
      ['1,200,000', 1200000],
      ['1,5tr', 1500000],
      ['1.5tr', 1500000],
      ['1tr5', 1500000],
      ['1tr25', 1250000],
      ['500k', 500000],
      ['2 triệu', 2000000],
      ['1 tỷ 2', 1200000000],
      ['3 củ', 3000000],
      ['  750K ', 750000],
    ];
    for (const [input, expected] of cases) {
      it(`"${input}" -> ${expected}`, () => {
        expect(parsePriceInput(input)).toBe(expected);
      });
    }

    it('rỗng là null', () => {
      expect(parsePriceInput('')).toBeNull();
      expect(parsePriceInput('   ')).toBeNull();
      expect(parsePriceInput(null)).toBeNull();
    });

    it('không đọc được là NaN', () => {
      expect(parsePriceInput('abc')).toBeNaN();
      expect(parsePriceInput('1xyz')).toBeNaN();
      expect(parsePriceInput('15d5')).toBeNaN();
    });
  });

  describe('timeAgo / daysSince', () => {
    const now = new Date('2026-12-14T10:00:00Z');
    const ago = (days: number) =>
      new Date(now.getTime() - days * 86400000).toISOString();

    it('các mốc', () => {
      expect(timeAgo(ago(0), now)).toBe('hôm nay');
      expect(timeAgo(ago(1), now)).toBe('hôm qua');
      expect(timeAgo(ago(3), now)).toBe('3 ngày trước');
      expect(timeAgo(ago(15), now)).toBe('2 tuần trước');
      expect(timeAgo(ago(65), now)).toBe('2 tháng trước');
      expect(timeAgo(ago(800), now)).toBe('2 năm trước');
      expect(timeAgo(null, now)).toBe('');
    });

    it('daysSince', () => {
      expect(daysSince(ago(31), now)).toBe(31);
      expect(daysSince(null, now)).toBe(0);
    });
  });

  describe('linkHost', () => {
    it('lấy tên miền, bỏ www', () => {
      expect(linkHost('https://www.shopee.vn/a?b=1')).toBe('shopee.vn');
      expect(linkHost('')).toBe('');
      expect(linkHost('not a url')).toBe('');
    });
  });

  describe('compareWish', () => {
    it('nhắc nhiều trước, rồi nhắc gần đây, rồi tạo sớm', () => {
      const rows = [
        {
          id: 'a',
          mentionCount: 2,
          lastMentionedAt: '2026-12-01',
          createdAt: '2026-11-01',
        },
        {
          id: 'b',
          mentionCount: 5,
          lastMentionedAt: '2026-11-01',
          createdAt: '2026-11-01',
        },
        {
          id: 'c',
          mentionCount: 2,
          lastMentionedAt: '2026-12-05',
          createdAt: '2026-11-05',
        },
        {
          id: 'd',
          mentionCount: 2,
          lastMentionedAt: '2026-12-05',
          createdAt: '2026-11-02',
        },
      ];
      expect(rows.sort(compareWish).map(r => r.id)).toEqual([
        'b',
        'd',
        'c',
        'a',
      ]);
    });
  });
});
