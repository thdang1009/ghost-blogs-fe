import { Injectable } from '@angular/core';
import { HttpClient, HttpParams } from '@angular/common/http';
import { Observable } from 'rxjs';
import { map } from 'rxjs/operators';
import {
  TodoApiResponse,
  WishBuyPayload,
  WishDraft,
  WishDuplicateCheck,
  WishItem,
  WishStatus,
  WishSummary,
} from '@models/_index';
import { environment } from '@environments/environment';

const apiUrl = environment.apiUrl + '/v1/wishlist';

/**
 * Đồ muốn mua — danh sách dùng chung của hai vợ chồng.
 *
 * Không dùng `handleError`: bấm +1 mà lỗi trông như thành công thì số trên
 * màn hình sai mà không ai biết. Component tự báo lỗi và hoàn lại.
 */
@Injectable({ providedIn: 'root' })
export class WishlistService {
  constructor(private http: HttpClient) {}

  list(status: WishStatus = 'ACTIVE'): Observable<WishItem[]> {
    return this.http
      .get<TodoApiResponse<WishItem[]>>(`${apiUrl}?status=${status}`)
      .pipe(map(res => res.data));
  }

  summary(): Observable<WishSummary> {
    return this.http
      .get<TodoApiResponse<WishSummary>>(`${apiUrl}/summary`)
      .pipe(map(res => res.data));
  }

  /** CHỈ gợi ý — server không bao giờ chặn tạo trùng. */
  checkDuplicate(
    name: string,
    excludeId?: string
  ): Observable<WishDuplicateCheck> {
    let params = new HttpParams().set('name', name);
    if (excludeId) params = params.set('excludeId', excludeId);
    return this.http
      .get<
        TodoApiResponse<WishDuplicateCheck>
      >(`${apiUrl}/check-duplicate`, { params })
      .pipe(map(res => res.data));
  }

  create(body: WishDraft): Observable<WishItem> {
    return this.http
      .post<TodoApiResponse<WishItem>>(apiUrl, body)
      .pipe(map(res => res.data));
  }

  update(id: string, body: WishDraft): Observable<WishItem> {
    return this.http
      .put<TodoApiResponse<WishItem>>(`${apiUrl}/${id}`, body)
      .pipe(map(res => res.data));
  }

  /** Một request cho cả loạt bấm (debounce); delta âm = hoàn tác. */
  mention(id: string, delta: number): Observable<WishItem> {
    return this.http
      .post<TodoApiResponse<WishItem>>(`${apiUrl}/${id}/mention`, { delta })
      .pipe(map(res => res.data));
  }

  buy(id: string, body: WishBuyPayload = {}): Observable<WishItem> {
    return this.http
      .post<TodoApiResponse<WishItem>>(`${apiUrl}/${id}/buy`, body)
      .pipe(map(res => res.data));
  }

  drop(id: string): Observable<WishItem> {
    return this.http
      .post<TodoApiResponse<WishItem>>(`${apiUrl}/${id}/drop`, {})
      .pipe(map(res => res.data));
  }

  restore(id: string): Observable<WishItem> {
    return this.http
      .post<TodoApiResponse<WishItem>>(`${apiUrl}/${id}/restore`, {})
      .pipe(map(res => res.data));
  }

  remove(id: string): Observable<unknown> {
    return this.http
      .delete<TodoApiResponse<unknown>>(`${apiUrl}/${id}`)
      .pipe(map(res => res.data));
  }
}
