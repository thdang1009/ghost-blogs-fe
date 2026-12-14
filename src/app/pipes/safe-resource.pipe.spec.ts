import { TestBed } from '@angular/core/testing';
import { DomSanitizer } from '@angular/platform-browser';
import { SafePipe } from './safe-resource.pipe';

// SafePipe chỉ cho nhúng (iframe) URL thuộc danh sách host tin cậy; còn lại
// ném lỗi thay vì lặng lẽ bypass sanitizer (security audit 2026-11).
describe('SafePipe', () => {
  let pipe: SafePipe;
  let sanitizer: DomSanitizer;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [SafePipe],
    });
    sanitizer = TestBed.inject(DomSanitizer);
    pipe = new SafePipe(sanitizer);
  });

  it('should create', () => {
    expect(pipe).toBeTruthy();
  });

  it('trả SafeResourceUrl cho host trong allowlist', () => {
    const result = pipe.transform('https://www.youtube.com/embed/dQw4w9WgXcQ');
    expect(result).toBeTruthy();
    expect(typeof result).toBe('object');
  });

  it('chấp nhận có hoặc không có www.', () => {
    [
      'https://youtube.com/embed/x',
      'https://youtu.be/x',
      'https://player.vimeo.com/video/1',
      'https://www.docs.google.com/document/d/1',
    ].forEach(url => expect(pipe.transform(url)).toBeTruthy());
  });

  it('chặn host ngoài allowlist', () => {
    [
      'https://example.com',
      'http://localhost:4200',
      'https://youtube.com.evil.com/embed/x',
      'blob:https://example.com/video',
    ].forEach(url =>
      expect(() => pipe.transform(url)).toThrowError(/\[SafePipe\]/)
    );
  });

  it('URL rỗng / tương đối là lỗi Invalid URL', () => {
    expect(() => pipe.transform('')).toThrowError(/Invalid URL/);
    expect(() => pipe.transform('/assets/video.mp4')).toThrowError(
      /Invalid URL/
    );
  });
});
