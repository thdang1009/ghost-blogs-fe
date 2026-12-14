import {
  ChangeDetectionStrategy,
  ChangeDetectorRef,
  Component,
  DestroyRef,
  HostListener,
  OnDestroy,
  OnInit,
  PLATFORM_ID,
  computed,
  inject,
  signal,
} from '@angular/core';
import { DOCUMENT, isPlatformBrowser } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { MatIconModule } from '@angular/material/icon';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Subject, of } from 'rxjs';
import { catchError, debounceTime, switchMap } from 'rxjs/operators';
import {
  WISH_ROOMS,
  WishDraft,
  WishDuplicateCheck,
  WishDuplicateMatch,
  WishItem,
  WishStatus,
  WishSummary,
} from '@models/_index';
import { AlertService, WishlistService } from '@services/_index';
import { formatLongDay, ictDateKey } from '../life/life-date.util';
import {
  compareWish,
  daysSince,
  formatVndFull,
  formatVndShort,
  linkHost,
  parsePriceInput,
  timeAgo,
} from './wishlist-format.util';

/** Ngưng bấm bao lâu thì mới gửi cả loạt +1 lên server. */
export const MENTION_DEBOUNCE_MS = 800;
const TOAST_MS = 5000;
const MOVED_MS = 2500;
/** Nhắc lần cuối quá chừng này ngày thì làm mờ — món đã "nguội". */
const STALE_DAYS = 30;
/** Lọc theo món chưa xếp phòng. */
export const NO_ROOM = '__none';

type Sheet = 'none' | 'form' | 'actions' | 'buy';

interface WishForm {
  name: string;
  link: string;
  price: string;
  room: string;
  note: string;
}

interface UndoToast {
  id: string;
  name: string;
  delta: number;
}

const emptyForm = (): WishForm => ({
  name: '',
  link: '',
  price: '',
  room: '',
  note: '',
});

type CountMap = Record<string, number>;

const bump = (map: CountMap, id: string, by: number): CountMap => {
  const next = { ...map, [id]: (map[id] || 0) + by };
  if (!next[id]) delete next[id];
  return next;
};

/**
 * Đồ muốn mua cho nhà mới — một danh sách dùng chung của hai vợ chồng, món
 * nào được nhắc nhiều nhất thì mua trước.
 *
 * Nút +1: số tăng ngay trên màn hình; ngưng bấm MENTION_DEBOUNCE_MS thì gửi
 * MỘT request với cả loạt (delta), server trả về rồi mới sắp lại danh sách —
 * để thẻ không nhảy chỗ dưới ngón tay khi đang bấm.
 */
@Component({
  selector: 'app-wishlist',
  standalone: true,
  imports: [FormsModule, MatIconModule],
  templateUrl: './wishlist.component.html',
  styleUrls: ['./wishlist.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class WishlistComponent implements OnInit, OnDestroy {
  private readonly wishlist = inject(WishlistService);
  private readonly alert = inject(AlertService);
  private readonly cdr = inject(ChangeDetectorRef);
  private readonly destroyRef = inject(DestroyRef);
  private readonly document = inject(DOCUMENT);
  private readonly isBrowser = isPlatformBrowser(inject(PLATFORM_ID));

  /** Tắt hiệu ứng sắp xếp (View Transitions) — spec đặt false. */
  animations = true;

  readonly presetRooms = WISH_ROOMS;
  readonly NO_ROOM = NO_ROOM;
  readonly formatVndShort = formatVndShort;
  readonly formatVndFull = formatVndFull;
  readonly formatLongDay = formatLongDay;
  readonly linkHost = linkHost;
  readonly timeAgo = timeAgo;

  // ------------------------------------------------------------ dữ liệu
  readonly items = signal<WishItem[]>([]);
  readonly summary = signal<WishSummary | null>(null);
  readonly loading = signal(false);
  readonly loadError = signal(false);
  readonly room = signal<string>('');

  /** Lần bấm chưa gửi / đang gửi, theo id. */
  readonly pending = signal<CountMap>({});
  readonly inflight = signal<CountMap>({});
  /** Vừa lên bao nhiêu hạng (hiện "↑2" một lúc). */
  readonly moved = signal<CountMap>({});
  readonly flashId = signal<string | null>(null);
  readonly toast = signal<UndoToast | null>(null);

  readonly historyOpen = signal<Record<'BOUGHT' | 'DROPPED', boolean>>({
    BOUGHT: false,
    DROPPED: false,
  });
  readonly bought = signal<WishItem[] | null>(null);
  readonly dropped = signal<WishItem[] | null>(null);

  // ------------------------------------------------------------ sheet
  readonly sheet = signal<Sheet>('none');
  readonly sheetItem = signal<WishItem | null>(null);
  readonly busy = signal(false);
  editingId: string | null = null;
  form: WishForm = emptyForm();
  readonly duplicate = signal<WishDuplicateCheck | null>(null);
  buyPrice = '';
  buyDate = ictDateKey();
  readonly today = ictDateKey();

  private readonly nameChanges = new Subject<string>();
  private readonly timers = new Map<string, ReturnType<typeof setTimeout>>();
  private toastTimer: ReturnType<typeof setTimeout> | null = null;
  private destroyed = false;
  private flashTimer: ReturnType<typeof setTimeout> | null = null;
  private readonly movedTimers = new Map<
    string,
    ReturnType<typeof setTimeout>
  >();

  // ------------------------------------------------------------ dẫn xuất
  readonly rank = computed(() => {
    const map = new Map<string, number>();
    this.items().forEach((item, index) => map.set(item._id, index + 1));
    return map;
  });

  /** Chip lọc: phòng có trong danh sách, theo thứ tự gợi ý rồi a-z. */
  readonly rooms = computed(() => {
    const counts = new Map<string, number>();
    for (const item of this.items()) {
      const key = item.room || NO_ROOM;
      counts.set(key, (counts.get(key) || 0) + 1);
    }
    const order = (key: string) => {
      if (key === NO_ROOM) return 1000;
      const i = WISH_ROOMS.indexOf(key);
      return i === -1 ? 500 : i;
    };
    const rooms = [...counts.entries()]
      .map(([key, count]) => ({
        key,
        label: key === NO_ROOM ? 'Chưa xếp' : key,
        count,
      }))
      .sort(
        (a, b) => order(a.key) - order(b.key) || a.label.localeCompare(b.label)
      );
    // Chỉ một nhóm thì lọc làm gì.
    return rooms.length > 1 ? rooms : [];
  });

  readonly visible = computed(() => {
    const room = this.room();
    const items = this.items();
    if (!room) return items;
    return items.filter(item => (item.room || NO_ROOM) === room);
  });

  readonly totals = computed(() => {
    const list = this.visible();
    return {
      count: list.length,
      estimate: list.reduce((sum, item) => sum + (item.price || 0), 0),
      unpriced: list.filter(item => item.price === null).length,
    };
  });

  /** Gợi ý phòng cho ô nhập: gợi ý sẵn + phòng đã dùng. */
  readonly roomOptions = computed(() => {
    const used = this.items()
      .map(item => item.room)
      .filter(Boolean);
    return [...new Set([...WISH_ROOMS, ...used])];
  });

  ngOnInit(): void {
    // "Có rồi, +1 luôn?" — chỉ gợi ý, không bao giờ chặn lưu.
    this.nameChanges
      .pipe(
        debounceTime(350),
        switchMap(name =>
          name.trim().length < 2
            ? of(null)
            : this.wishlist
                .checkDuplicate(name, this.editingId || undefined)
                .pipe(catchError(() => of(null)))
        ),
        takeUntilDestroyed(this.destroyRef)
      )
      .subscribe(result =>
        this.duplicate.set(result && result.duplicate ? result : null)
      );

    this.load();
  }

  ngOnDestroy(): void {
    // Rời trang giữa chừng thì vẫn gửi những lần đã bấm.
    this.destroyed = true;
    this.flushAll();
    if (this.toastTimer) clearTimeout(this.toastTimer);
    if (this.flashTimer) clearTimeout(this.flashTimer);
    this.movedTimers.forEach(timer => clearTimeout(timer));
  }

  /** Điện thoại: chuyển app / khoá màn hình trong lúc debounce. */
  @HostListener('document:visibilitychange')
  onVisibilityChange(): void {
    if (this.document.visibilityState === 'hidden') this.flushAll();
  }

  @HostListener('window:pagehide')
  onPageHide(): void {
    this.flushAll();
  }

  // ==========================================================================
  // Tải
  // ==========================================================================

  load(): void {
    this.loading.set(true);
    this.loadError.set(false);
    this.wishlist.list('ACTIVE').subscribe({
      next: rows => {
        this.items.set([...(rows || [])].sort(compareWish));
        this.loading.set(false);
        this.cdr.markForCheck();
      },
      error: () => {
        this.loading.set(false);
        this.loadError.set(true);
        this.cdr.markForCheck();
      },
    });
    this.loadSummary();
  }

  private loadSummary(): void {
    this.wishlist.summary().subscribe({
      next: summary => this.summary.set(summary || null),
      error: () => this.summary.set(null),
    });
  }

  toggleHistory(status: 'BOUGHT' | 'DROPPED'): void {
    const open = !this.historyOpen()[status];
    this.historyOpen.update(state => ({ ...state, [status]: open }));
    if (open) this.loadHistory(status);
  }

  private loadHistory(status: 'BOUGHT' | 'DROPPED'): void {
    const target = status === 'BOUGHT' ? this.bought : this.dropped;
    this.wishlist.list(status).subscribe({
      next: rows => target.set(rows || []),
      error: () => {
        target.set(null);
        this.alert.showNoti('Không tải được lịch sử.', 'danger');
      },
    });
  }

  /** Lịch sử đang mở thì tải lại, đóng thì bỏ cache để lần mở sau tải mới. */
  private refreshHistory(): void {
    for (const status of ['BOUGHT', 'DROPPED'] as const) {
      if (this.historyOpen()[status]) this.loadHistory(status);
      else (status === 'BOUGHT' ? this.bought : this.dropped).set(null);
    }
  }

  selectRoom(key: string): void {
    this.room.set(this.room() === key ? '' : key);
  }

  // ==========================================================================
  // +1 (debounce)
  // ==========================================================================

  displayCount(item: WishItem): number {
    return (
      item.mentionCount +
      (this.pending()[item._id] || 0) +
      (this.inflight()[item._id] || 0)
    );
  }

  /** Lần bấm của tôi, kể cả chưa gửi. */
  myCount(item: WishItem): number {
    return (
      item.mine +
      (this.pending()[item._id] || 0) +
      (this.inflight()[item._id] || 0)
    );
  }

  isStale(item: WishItem): boolean {
    return daysSince(item.lastMentionedAt) >= STALE_DAYS;
  }

  tap(item: WishItem): void {
    this.pending.update(map => bump(map, item._id, 1));
    if (this.isBrowser && typeof navigator !== 'undefined') {
      navigator.vibrate?.(8);
    }
    const old = this.timers.get(item._id);
    if (old) clearTimeout(old);
    this.timers.set(
      item._id,
      setTimeout(() => this.flush(item._id), MENTION_DEBOUNCE_MS)
    );
  }

  flushAll(): void {
    for (const id of Object.keys(this.pending())) this.flush(id);
  }

  flush(id: string): void {
    const timer = this.timers.get(id);
    if (timer) clearTimeout(timer);
    this.timers.delete(id);

    const delta = this.pending()[id] || 0;
    if (!delta) return;
    this.pending.update(map => bump(map, id, -delta));
    this.inflight.update(map => bump(map, id, delta));

    this.wishlist.mention(id, delta).subscribe({
      next: item => {
        this.inflight.update(map => bump(map, id, -delta));
        this.commit(item, true);
        if (!this.destroyed) this.showToast({ id, name: item.name, delta });
      },
      error: err => {
        this.inflight.update(map => bump(map, id, -delta));
        this.alert.showNoti(
          err?.error?.msg || 'Không lưu được lần nhắc — thử lại nhé.',
          'danger'
        );
      },
    });
  }

  undo(): void {
    const toast = this.toast();
    if (!toast) return;
    this.hideToast();
    this.wishlist.mention(toast.id, -toast.delta).subscribe({
      next: item => this.commit(item, true),
      error: err =>
        this.alert.showNoti(
          err?.error?.msg || 'Không hoàn tác được.',
          'danger'
        ),
    });
  }

  minusOne(item: WishItem): void {
    this.closeSheet();
    this.wishlist.mention(item._id, -1).subscribe({
      next: next => this.commit(next, true),
      error: err =>
        this.alert.showNoti(err?.error?.msg || 'Không bớt được.', 'danger'),
    });
  }

  private showToast(toast: UndoToast): void {
    this.toast.set(toast);
    if (this.toastTimer) clearTimeout(this.toastTimer);
    this.toastTimer = setTimeout(() => this.hideToast(), TOAST_MS);
  }

  hideToast(): void {
    if (this.toastTimer) clearTimeout(this.toastTimer);
    this.toastTimer = null;
    this.toast.set(null);
  }

  // ==========================================================================
  // Sắp lại danh sách (có hiệu ứng)
  // ==========================================================================

  /**
   * Thay/thêm/bỏ một món rồi sắp lại. Món không còn ACTIVE thì rời danh sách.
   * `trackMove`: hiện "↑N" nếu món vừa lên hạng.
   */
  private commit(item: WishItem, trackMove = false): void {
    const before = this.rank().get(item._id);
    const rest = this.items().filter(row => row._id !== item._id);
    const next = (item.status === 'ACTIVE' ? [...rest, item] : rest).sort(
      compareWish
    );

    this.animate(() => this.items.set(next));

    if (trackMove && before) {
      // Tính từ `next`: với View Transitions, `items` được gán sau một nhịp.
      const after = next.findIndex(row => row._id === item._id) + 1;
      if (after && after < before) this.markMoved(item._id, before - after);
    }
  }

  private animate(update: () => void): void {
    const doc = this.document as Document & {
      startViewTransition?: (cb: () => void) => unknown;
    };
    const reduced =
      this.isBrowser &&
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    const run = () => {
      update();
      if (!this.destroyed) this.cdr.detectChanges();
    };
    if (
      this.animations &&
      !this.destroyed &&
      this.isBrowser &&
      !reduced &&
      typeof doc.startViewTransition === 'function'
    ) {
      doc.startViewTransition(run);
    } else {
      run();
    }
  }

  private markMoved(id: string, by: number): void {
    this.moved.update(map => ({ ...map, [id]: by }));
    const old = this.movedTimers.get(id);
    if (old) clearTimeout(old);
    this.movedTimers.set(
      id,
      setTimeout(() => {
        this.moved.update(map => {
          const next = { ...map };
          delete next[id];
          return next;
        });
        this.movedTimers.delete(id);
      }, MOVED_MS)
    );
  }

  private flash(id: string): void {
    this.flashId.set(id);
    if (this.flashTimer) clearTimeout(this.flashTimer);
    this.flashTimer = setTimeout(() => this.flashId.set(null), MOVED_MS);
  }

  // ==========================================================================
  // Thêm / sửa
  // ==========================================================================

  openForm(item: WishItem | null = null): void {
    this.editingId = item ? item._id : null;
    this.form = item
      ? {
          name: item.name,
          link: item.link || '',
          price: item.price !== null ? String(item.price) : '',
          room: item.room || '',
          note: item.note || '',
        }
      : {
          ...emptyForm(),
          room: this.room() && this.room() !== NO_ROOM ? this.room() : '',
        };
    this.duplicate.set(null);
    this.sheetItem.set(item);
    this.sheet.set('form');
  }

  onNameChange(name: string): void {
    this.nameChanges.next(name);
  }

  /** Giá đang gõ, đọc được hay không. */
  get parsedPrice(): number | null {
    return parsePriceInput(this.form.price);
  }

  get priceInvalid(): boolean {
    const value = this.parsedPrice;
    return value !== null && Number.isNaN(value);
  }

  pickRoom(room: string): void {
    this.form.room = this.form.room === room ? '' : room;
  }

  save(): void {
    const name = this.form.name.trim();
    if (!name) {
      this.alert.showNoti('Nhập tên món đã nhé.', 'warning');
      return;
    }
    if (this.priceInvalid) {
      this.alert.showNoti(
        'Giá chưa đọc được — thử "1tr5" hoặc "500k".',
        'warning'
      );
      return;
    }
    const body: WishDraft = {
      name,
      link: this.form.link.trim(),
      price: this.parsedPrice,
      room: this.form.room.trim(),
      note: this.form.note.trim(),
    };

    this.busy.set(true);
    const editing = this.editingId;
    const request = editing
      ? this.wishlist.update(editing, body)
      : this.wishlist.create(body);
    request.subscribe({
      next: item => {
        this.busy.set(false);
        this.closeSheet();
        this.commit(item);
        if (!editing) {
          this.flash(item._id);
          this.alert.showNoti(`Đã thêm "${item.name}"`, 'success');
        }
        this.loadSummary();
      },
      error: err => {
        this.busy.set(false);
        this.alert.showNoti(err?.error?.msg || 'Không lưu được.', 'danger');
      },
    });
  }

  /** Gợi ý trùng: món đang chờ mua -> +1 nó thay vì tạo mới. */
  bumpExisting(match: WishDuplicateMatch): void {
    this.closeSheet();
    const item = this.items().find(row => row._id === match._id);
    if (item) {
      this.room.set('');
      this.tap(item);
      this.flash(item._id);
      return;
    }
    this.wishlist.mention(match._id, 1).subscribe({
      next: next => this.commit(next, true),
      error: err =>
        this.alert.showNoti(err?.error?.msg || 'Không +1 được.', 'danger'),
    });
  }

  /** Gợi ý trùng: món đã bỏ -> đưa lại danh sách và +1. */
  reviveDropped(match: WishDuplicateMatch): void {
    this.closeSheet();
    this.wishlist.restore(match._id).subscribe({
      next: item => {
        this.commit(item);
        this.tap(item);
        this.flash(item._id);
        this.loadSummary();
        this.refreshHistory();
      },
      error: err =>
        this.alert.showNoti(
          err?.error?.msg || 'Không khôi phục được.',
          'danger'
        ),
    });
  }

  // ==========================================================================
  // Thao tác trên một món
  // ==========================================================================

  openActions(item: WishItem): void {
    // Đang chờ gửi +1 thì gửi luôn, để menu thấy đúng số.
    this.flush(item._id);
    this.sheetItem.set(item);
    this.sheet.set('actions');
  }

  canMinus(item: WishItem | null): boolean {
    return !!item && item.mine > 0 && item.mentionCount > 1;
  }

  openBuy(item: WishItem): void {
    this.sheetItem.set(item);
    this.buyPrice = item.price !== null ? String(item.price) : '';
    this.buyDate = ictDateKey();
    this.sheet.set('buy');
  }

  get parsedBuyPrice(): number | null {
    return parsePriceInput(this.buyPrice);
  }

  get buyPriceInvalid(): boolean {
    const value = this.parsedBuyPrice;
    return value !== null && Number.isNaN(value);
  }

  confirmBuy(): void {
    const item = this.sheetItem();
    if (!item) return;
    const price = this.parsedBuyPrice;
    if (this.buyPriceInvalid) {
      this.alert.showNoti('Giá chưa đọc được.', 'warning');
      return;
    }
    this.busy.set(true);
    this.wishlist
      .buy(item._id, {
        actualPrice: price,
        boughtDate: this.buyDate || undefined,
      })
      .subscribe({
        next: next => {
          this.busy.set(false);
          this.closeSheet();
          this.commit(next);
          this.alert.showNoti(`Đã mua "${next.name}" 🎉`, 'success');
          this.loadSummary();
          this.refreshHistory();
        },
        error: err => {
          this.busy.set(false);
          this.alert.showNoti(err?.error?.msg || 'Không lưu được.', 'danger');
        },
      });
  }

  drop(item: WishItem): void {
    this.closeSheet();
    this.wishlist.drop(item._id).subscribe({
      next: next => {
        this.commit(next);
        this.alert.showNoti(`Đã bỏ "${next.name}"`, 'success');
        this.loadSummary();
        this.refreshHistory();
      },
      error: err =>
        this.alert.showNoti(err?.error?.msg || 'Không bỏ được.', 'danger'),
    });
  }

  restore(item: WishItem): void {
    this.wishlist.restore(item._id).subscribe({
      next: next => {
        this.commit(next);
        this.flash(next._id);
        this.alert.showNoti(`"${next.name}" đã về danh sách`, 'success');
        this.loadSummary();
        this.refreshHistory();
      },
      error: err =>
        this.alert.showNoti(
          err?.error?.msg || 'Không khôi phục được.',
          'danger'
        ),
    });
  }

  remove(item: WishItem): void {
    if (
      this.isBrowser &&
      typeof window !== 'undefined' &&
      !window.confirm(`Xoá hẳn "${item.name}"? Không hoàn tác được.`)
    ) {
      return;
    }
    this.closeSheet();
    this.wishlist.remove(item._id).subscribe({
      next: () => {
        this.animate(() =>
          this.items.update(rows => rows.filter(row => row._id !== item._id))
        );
        this.loadSummary();
        this.refreshHistory();
      },
      error: err =>
        this.alert.showNoti(err?.error?.msg || 'Không xoá được.', 'danger'),
    });
  }

  closeSheet(): void {
    this.sheet.set('none');
    this.sheetItem.set(null);
    this.duplicate.set(null);
  }

  statusLabel(status: WishStatus): string {
    return status === 'BOUGHT'
      ? 'đã mua'
      : status === 'DROPPED'
        ? 'đã bỏ'
        : 'đang chờ mua';
  }
}
