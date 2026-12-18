import { describe, expect, it } from 'vitest';
import { detectLegalPage } from '../src/core/detect.js';

describe('detectLegalPage', () => {
  it('detects English Terms of Service pages', () => {
    const res = detectLegalPage({
      url: 'https://example.com/legal/terms-of-service',
      title: 'Terms of Service | Example',
      sampleText: 'By accessing or using our services, you agree to be bound by these Terms of Service and mandatory arbitration.',
    });
    expect(res.isLikelyLegalPage).toBe(true);
    expect(res.detectedLanguage).toBe('en');
    expect(res.confidence).toBeGreaterThanOrEqual(0.6);
    expect(res.matchedSignals.length).toBeGreaterThan(0);
  });

  it('detects Turkish legal / privacy / subscription pages', () => {
    const res = detectLegalPage({
      url: 'https://magaza.example.com.tr/kullanim-kosullari',
      title: 'Kullanım Koşulları ve Gizlilik Politikası',
      sampleText: 'Bu üyelik sözleşmesi kapsamında kişisel verilerinizin işlenmesi ve otomatik abonelik yenileme şartları düzenlenir.',
    });
    expect(res.isLikelyLegalPage).toBe(true);
    expect(res.detectedLanguage).toBe('tr');
    expect(res.confidence).toBeGreaterThanOrEqual(0.6);
  });

  it('detects Arabic legal / terms pages', () => {
    const res = detectLegalPage({
      url: 'https://service.example.ae/ar/terms',
      title: 'الشروط والأحكام وسياسة الخصوصية',
      sampleText: 'باستخدامك لهذا التطبيق فإنك توافق على شروط الخدمة والتجديد التلقائي للاشتراك وسياسة الخصوصية.',
    });
    expect(res.isLikelyLegalPage).toBe(true);
    expect(res.detectedLanguage).toBe('ar');
    expect(res.confidence).toBeGreaterThanOrEqual(0.6);
  });

  it('rejects unrelated editorial pages', () => {
    const res = detectLegalPage({
      url: 'https://cooking.example.com/recipes/lentil-soup',
      title: 'Red Lentil Soup Recipe',
      sampleText: 'Heat olive oil in a large pot over medium heat. Add chopped onions, carrots, and cumin for five minutes.',
    });
    expect(res.isLikelyLegalPage).toBe(false);
    expect(res.confidence).toBeLessThan(0.5);
  });
});
