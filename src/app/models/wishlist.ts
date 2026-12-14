/**
 * Đồ muốn mua cho nhà mới — một danh sách dùng chung của hai vợ chồng
 * (backend: /v1/wishlist, chỉ GRAND_ADMIN).
 */

export type WishStatus = 'ACTIVE' | 'BOUGHT' | 'DROPPED';

/** Phần nhắc của một người; `me` = người đang xem. */
export interface WishMention {
  user: number;
  name: string;
  count: number;
  me: boolean;
}

export interface WishItem {
  _id: string;
  name: string;
  normalizedName?: string;
  link: string;
  price: number | null;
  note: string;
  room: string;
  mentions: WishMention[];
  mentionCount: number;
  /** Số lần nhắc của người đang xem. */
  mine: number;
  lastMentionedAt: string | null;
  status: WishStatus;
  boughtAt: string | null;
  actualPrice: number | null;
  droppedAt: string | null;
  createdBy?: number;
  createdAt?: string;
  updatedAt?: string;
}

export interface WishDraft {
  name?: string;
  link?: string;
  price?: number | null;
  note?: string;
  room?: string;
}

export interface WishBuyPayload {
  actualPrice?: number | null;
  /** 'YYYY-MM-DD' giờ VN. */
  boughtDate?: string;
}

export interface WishSummary {
  active: number;
  activeEstimate: number;
  activeUnpriced: number;
  bought: number;
  spent: number;
  dropped: number;
}

export interface WishDuplicateMatch {
  _id: string;
  name: string;
  status: WishStatus;
  mentionCount: number;
  boughtAt: string | null;
}

export interface WishDuplicateCheck {
  duplicate: boolean;
  matches: WishDuplicateMatch[];
}

/** Gợi ý phòng khi nhập — vẫn gõ tự do được. */
export const WISH_ROOMS = [
  'Phòng khách',
  'Bếp',
  'Phòng ngủ',
  'Phòng tắm',
  'Ban công',
  'Sân / vườn',
  'Chung',
];
