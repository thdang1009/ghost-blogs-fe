import { TestBed } from '@angular/core/testing';
import {
  HttpClientTestingModule,
  HttpTestingController,
} from '@angular/common/http/testing';
import { WishlistService } from './wishlist.service';
import { environment } from '@environments/environment';

const apiUrl = environment.apiUrl + '/v1/wishlist';

describe('WishlistService', () => {
  let service: WishlistService;
  let httpMock: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({ imports: [HttpClientTestingModule] });
    service = TestBed.inject(WishlistService);
    httpMock = TestBed.inject(HttpTestingController);
  });

  afterEach(() => httpMock.verify());

  it('list mặc định ACTIVE, bóc data', () => {
    let rows: unknown;
    service.list().subscribe(r => (rows = r));
    const req = httpMock.expectOne(`${apiUrl}?status=ACTIVE`);
    expect(req.request.method).toBe('GET');
    req.flush({ success: true, data: [{ _id: '1' }] });
    expect(rows).toEqual([{ _id: '1' }]);
  });

  it('list theo trạng thái', () => {
    service.list('BOUGHT').subscribe();
    httpMock
      .expectOne(`${apiUrl}?status=BOUGHT`)
      .flush({ success: true, data: [] });
  });

  it('summary', () => {
    service.summary().subscribe();
    httpMock.expectOne(`${apiUrl}/summary`).flush({ success: true, data: {} });
  });

  it('checkDuplicate gửi name + excludeId', () => {
    service.checkDuplicate('máy lọc', 'abc').subscribe();
    const req = httpMock.expectOne(r => r.url === `${apiUrl}/check-duplicate`);
    expect(req.request.params.get('name')).toBe('máy lọc');
    expect(req.request.params.get('excludeId')).toBe('abc');
    req.flush({ success: true, data: { duplicate: false, matches: [] } });
  });

  it('create / update', () => {
    service.create({ name: 'Sofa', price: 1000 }).subscribe();
    const created = httpMock.expectOne(apiUrl);
    expect(created.request.method).toBe('POST');
    expect(created.request.body).toEqual({ name: 'Sofa', price: 1000 });
    created.flush({ success: true, data: {} });

    service.update('id1', { price: null }).subscribe();
    const updated = httpMock.expectOne(`${apiUrl}/id1`);
    expect(updated.request.method).toBe('PUT');
    expect(updated.request.body).toEqual({ price: null });
    updated.flush({ success: true, data: {} });
  });

  it('mention gửi delta', () => {
    service.mention('id1', 3).subscribe();
    const req = httpMock.expectOne(`${apiUrl}/id1/mention`);
    expect(req.request.method).toBe('POST');
    expect(req.request.body).toEqual({ delta: 3 });
    req.flush({ success: true, data: {} });
  });

  it('buy / drop / restore / remove', () => {
    service
      .buy('id1', { actualPrice: 5, boughtDate: '2026-12-14' })
      .subscribe();
    const buy = httpMock.expectOne(`${apiUrl}/id1/buy`);
    expect(buy.request.body).toEqual({
      actualPrice: 5,
      boughtDate: '2026-12-14',
    });
    buy.flush({ success: true, data: {} });

    service.drop('id1').subscribe();
    httpMock.expectOne(`${apiUrl}/id1/drop`).flush({ success: true, data: {} });

    service.restore('id1').subscribe();
    httpMock
      .expectOne(`${apiUrl}/id1/restore`)
      .flush({ success: true, data: {} });

    service.remove('id1').subscribe();
    const del = httpMock.expectOne(`${apiUrl}/id1`);
    expect(del.request.method).toBe('DELETE');
    del.flush({ success: true, data: {} });
  });
});
