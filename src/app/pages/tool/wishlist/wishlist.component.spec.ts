import {
  ComponentFixture,
  TestBed,
  fakeAsync,
  tick,
} from '@angular/core/testing';
import {
  HttpClientTestingModule,
  HttpTestingController,
} from '@angular/common/http/testing';
import { NoopAnimationsModule } from '@angular/platform-browser/animations';
import { MENTION_DEBOUNCE_MS, WishlistComponent } from './wishlist.component';
import { WishItem, WishSummary } from '@models/_index';
import { AlertService } from '@services/_index';
import { environment } from '@environments/environment';

const apiUrl = environment.apiUrl + '/v1/wishlist';

const wish = (
  name: string,
  mentionCount: number,
  extra: Partial<WishItem> = {}
): WishItem => ({
  _id: `id-${name}`,
  name,
  link: '',
  price: null,
  note: '',
  room: '',
  mentions: [{ user: 1, name: 'Đăng', count: mentionCount, me: true }],
  mentionCount,
  mine: mentionCount,
  lastMentionedAt: '2026-12-10T00:00:00.000Z',
  status: 'ACTIVE',
  boughtAt: null,
  actualPrice: null,
  droppedAt: null,
  createdAt: '2026-12-01T00:00:00.000Z',
  ...extra,
});

const summary: WishSummary = {
  active: 2,
  activeEstimate: 0,
  activeUnpriced: 2,
  bought: 0,
  spent: 0,
  dropped: 0,
};

/**
 * Component OnPush + signals: kiểm DOM sau khi request trả về. Tắt View
 * Transitions (`animations = false`) để DOM cập nhật đồng bộ.
 */
describe('WishlistComponent', () => {
  let httpMock: HttpTestingController;
  let alert: jasmine.SpyObj<AlertService>;

  beforeEach(async () => {
    alert = jasmine.createSpyObj<AlertService>('AlertService', ['showNoti']);
    await TestBed.configureTestingModule({
      imports: [
        WishlistComponent,
        HttpClientTestingModule,
        NoopAnimationsModule,
      ],
      providers: [{ provide: AlertService, useValue: alert }],
    }).compileComponents();
    httpMock = TestBed.inject(HttpTestingController);
  });

  afterEach(() => httpMock.verify());

  const text = (el: HTMLElement) => el.textContent?.replace(/\s+/g, ' ') || '';
  const names = (fixture: ComponentFixture<WishlistComponent>) =>
    Array.from(
      (fixture.nativeElement as HTMLElement).querySelectorAll(
        '.wl-card .wl-name'
      )
    ).map(el => el.textContent?.trim());

  const render = (rows: WishItem[]) => {
    const fixture = TestBed.createComponent(WishlistComponent);
    fixture.componentInstance.animations = false;
    fixture.detectChanges();
    httpMock
      .expectOne(`${apiUrl}?status=ACTIVE`)
      .flush({ success: true, data: rows });
    httpMock
      .expectOne(`${apiUrl}/summary`)
      .flush({ success: true, data: summary });
    fixture.detectChanges();
    return fixture;
  };

  const bumpButton = (
    fixture: ComponentFixture<WishlistComponent>,
    index: number
  ) =>
    (fixture.nativeElement as HTMLElement).querySelectorAll<HTMLButtonElement>(
      '.wl-bump'
    )[index];

  it('sắp theo số lần nhắc, hiện hạng và người nhắc', () => {
    const fixture = render([wish('Sofa', 2), wish('Tủ lạnh', 5)]);
    expect(names(fixture)).toEqual(['Tủ lạnh', 'Sofa']);
    const first = fixture.nativeElement.querySelector('.wl-card');
    expect(first.classList).toContain('top');
    expect(text(first)).toContain('#1');
    expect(text(first)).toContain('Đăng 5');
  });

  it('danh sách trống thì hướng dẫn', () => {
    const fixture = render([]);
    expect(text(fixture.nativeElement)).toContain('Chưa có món nào');
  });

  it('bấm nhiều lần -> gom thành MỘT request sau debounce, rồi sắp lại', fakeAsync(() => {
    const fixture = render([wish('Tủ lạnh', 3), wish('Sofa', 2)]);

    // Bấm 3 lần vào Sofa: số tăng ngay, chưa gửi gì, chưa đổi chỗ.
    for (let i = 0; i < 3; i++) {
      bumpButton(fixture, 1).click();
      tick(300);
    }
    fixture.detectChanges();
    expect(text(bumpButton(fixture, 1))).toContain('5');
    expect(names(fixture)).toEqual(['Tủ lạnh', 'Sofa']);
    httpMock.expectNone(`${apiUrl}/id-Sofa/mention`);

    tick(MENTION_DEBOUNCE_MS);
    const req = httpMock.expectOne(`${apiUrl}/id-Sofa/mention`);
    expect(req.request.body).toEqual({ delta: 3 });
    req.flush({ success: true, data: wish('Sofa', 5) });
    fixture.detectChanges();

    expect(names(fixture)).toEqual(['Sofa', 'Tủ lạnh']);
    const page = text(fixture.nativeElement);
    expect(page).toContain('↑1');
    expect(page).toContain('+3 cho “Sofa”');

    // Hoàn tác gửi delta âm.
    (
      fixture.nativeElement.querySelector(
        '.wl-toast button'
      ) as HTMLButtonElement
    ).click();
    const undo = httpMock.expectOne(`${apiUrl}/id-Sofa/mention`);
    expect(undo.request.body).toEqual({ delta: -3 });
    undo.flush({ success: true, data: wish('Sofa', 2) });
    fixture.detectChanges();
    expect(names(fixture)).toEqual(['Tủ lạnh', 'Sofa']);

    tick(10000); // hết hẹn giờ toast / ↑
  }));

  it('gửi lỗi thì số quay về và báo lỗi', fakeAsync(() => {
    const fixture = render([wish('Sofa', 2)]);
    bumpButton(fixture, 0).click();
    tick(MENTION_DEBOUNCE_MS);
    httpMock
      .expectOne(`${apiUrl}/id-Sofa/mention`)
      .flush({ msg: 'boom' }, { status: 500, statusText: 'err' });
    fixture.detectChanges();
    expect(text(bumpButton(fixture, 0))).toContain('2');
    expect(alert.showNoti).toHaveBeenCalledWith('boom', 'danger');
  }));

  it('lọc theo phòng', () => {
    const fixture = render([
      wish('Sofa', 3, { room: 'Phòng khách' }),
      wish('Nồi', 2, { room: 'Bếp' }),
      wish('Đèn', 1),
    ]);
    const chips = Array.from(
      fixture.nativeElement.querySelectorAll('.wl-chip')
    ) as HTMLButtonElement[];
    expect(chips.map(c => text(c).trim())).toEqual([
      'Tất cả · 3',
      'Phòng khách · 1',
      'Bếp · 1',
      'Chưa xếp · 1',
    ]);
    chips[2].click();
    fixture.detectChanges();
    expect(names(fixture)).toEqual(['Nồi']);
    // Hạng vẫn là hạng chung.
    expect(text(fixture.nativeElement.querySelector('.wl-card'))).toContain(
      '#2'
    );
  });

  it('đã mua -> rời danh sách chính', () => {
    const fixture = render([
      wish('Sofa', 3, { price: 7000000 }),
      wish('Nồi', 1),
    ]);
    const component = fixture.componentInstance;
    component.openBuy(component.items()[0]);
    fixture.detectChanges();
    expect(component.buyPrice).toBe('7000000');
    component.buyPrice = '6tr5';
    component.confirmBuy();

    const req = httpMock.expectOne(`${apiUrl}/id-Sofa/buy`);
    expect(req.request.body.actualPrice).toBe(6500000);
    req.flush({
      success: true,
      data: wish('Sofa', 3, { status: 'BOUGHT', actualPrice: 6500000 }),
    });
    httpMock
      .expectOne(`${apiUrl}/summary`)
      .flush({ success: true, data: summary });
    fixture.detectChanges();

    expect(names(fixture)).toEqual(['Nồi']);
    expect(alert.showNoti).toHaveBeenCalledWith('Đã mua "Sofa" 🎉', 'success');
  });

  it('thêm món: gợi ý món trùng, bấm "+1 món này" thì +1 thay vì tạo', fakeAsync(() => {
    const fixture = render([wish('Máy lọc nước Karofi', 2)]);
    const component = fixture.componentInstance;
    component.openForm();
    component.form.name = 'may loc nuoc';
    component.onNameChange('may loc nuoc');
    tick(400);
    httpMock
      .expectOne(r => r.url === `${apiUrl}/check-duplicate`)
      .flush({
        success: true,
        data: {
          duplicate: true,
          matches: [
            {
              _id: 'id-Máy lọc nước Karofi',
              name: 'Máy lọc nước Karofi',
              status: 'ACTIVE',
              mentionCount: 2,
              boughtAt: null,
            },
          ],
        },
      });
    fixture.detectChanges();
    const dup = fixture.nativeElement.querySelector('.ws-dup') as HTMLElement;
    expect(text(dup)).toContain('Máy lọc nước Karofi');

    (dup.querySelector('button') as HTMLButtonElement).click();
    fixture.detectChanges();
    expect(component.sheet()).toBe('none');
    tick(MENTION_DEBOUNCE_MS);
    const req = httpMock.expectOne(`${apiUrl}/id-Máy lọc nước Karofi/mention`);
    expect(req.request.body).toEqual({ delta: 1 });
    req.flush({ success: true, data: wish('Máy lọc nước Karofi', 3) });
    httpMock.expectNone(apiUrl);
    tick(10000);
  }));

  it('lưu món mới với giá gõ tắt', () => {
    const fixture = render([]);
    const component = fixture.componentInstance;
    component.openForm();
    component.form = {
      name: ' Rèm cửa ',
      link: 'shopee.vn/rem',
      price: '1tr2',
      room: 'Phòng ngủ',
      note: '',
    };
    component.save();
    const req = httpMock.expectOne(apiUrl);
    expect(req.request.body).toEqual({
      name: 'Rèm cửa',
      link: 'shopee.vn/rem',
      price: 1200000,
      room: 'Phòng ngủ',
      note: '',
    });
    req.flush({ success: true, data: wish('Rèm cửa', 1) });
    httpMock
      .expectOne(`${apiUrl}/summary`)
      .flush({ success: true, data: summary });
    fixture.detectChanges();
    expect(names(fixture)).toEqual(['Rèm cửa']);
  });

  it('giá không đọc được thì không gửi', () => {
    const fixture = render([]);
    const component = fixture.componentInstance;
    component.openForm();
    component.form.name = 'x';
    component.form.price = 'abc';
    component.save();
    httpMock.expectNone(apiUrl);
    expect(alert.showNoti).toHaveBeenCalled();
  });
});
