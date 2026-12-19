# Fakh (فخ) — Mini Değerlendirme (Eval) Raporu

> **Model:** `gemini-2.5-flash` (`temperature: 0`, structured JSON schema) · **Belge sayısı:** 7 gerçek ToS (3 EN, 2 TR, 2 AR) · **Eşleşme kuralı:** Aynı kategori + alıntı aralığı çakışması $\ge 50\%$ (bire-bir açgözlü deterministik eşleme) · **Tekrar üretilebilirlik:** Ham Gemini yanıtları `eval/cache/` içinde önbelleklidir (`npm run eval`).

---

## 1. Özet Metrikler (Micro & Macro)

| Metrik | Değer |
|---|---:|
| Toplam Altın Madde (Gold) | 91 |
| Doğrulanmış Model Tahmini (Verified) | 64 |
| Doğrulayıcı Tarafından Reddedilen İddia (Alıntısız / Şema Dışı) | 4 |
| Yakalanan (TP) | 47 |
| Yanlış Alarm (FP) | 17 |
| Kaçırılan (FN) | 44 |
| **Micro Precision** | **73.4%** |
| **Micro Recall** | **51.6%** |
| **Micro F1** | **60.6%** |
| Macro Precision / Recall / F1 | 75.1% / 52.4% / 61.0% |
| Ortalama Belge Gecikmesi (Canlı Gemini) | 18823 ms (toplam 131.8 sn) |

---

## 2. Belge Bazında Sonuçlar

| Belge | Dil | Altın | Doğrulanan | Reddedilen | TP | FP | FN | Precision | Recall | F1 | Risk Skoru | Belirsizlik | Gecikme (ms) |
|---|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---|---:|
| `01-spotify-us-en` (Spotify Terms and Conditions of Use (US)) | EN | 17 | 11 | 1 | 9 | 2 | 8 | 81.8% | 52.9% | 64.3% | 100 (Kritik Risk) | TEXT_TRUNCATED, LLM_REPORTED_UNCERTAINTY | 14575 |
| `02-netflix-us-en` (Netflix Terms of Use (US)) | EN | 11 | 7 | 1 | 7 | 0 | 4 | 100.0% | 63.6% | 77.8% | 85 (Kritik Risk) | Hayır | 6832 |
| `03-github-tos-en` (GitHub Terms of Service) | EN | 13 | 10 | 0 | 6 | 4 | 7 | 60.0% | 46.2% | 52.2% | 91 (Kritik Risk) | TEXT_TRUNCATED, INJECTION_SUSPECTED, LLM_REPORTED_UNCERTAINTY | 23388 |
| `04-getir-tr` (Getir Kullanım Koşulları (TR)) | TR | 14 | 8 | 0 | 6 | 2 | 8 | 75.0% | 42.9% | 54.5% | 82 (Kritik Risk) | Hayır | 4562 |
| `05-netflix-tr` (Netflix Kullanım Koşulları (TR)) | TR | 11 | 9 | 0 | 6 | 3 | 5 | 66.7% | 54.5% | 60.0% | 95 (Kritik Risk) | LLM_REPORTED_UNCERTAINTY | 11039 |
| `06-spotify-eg-ar` (Spotify شروط وأحكام الاستخدام (EG-AR)) | AR | 15 | 8 | 2 | 7 | 1 | 8 | 87.5% | 46.7% | 60.9% | 97 (Kritik Risk) | HIGH_REJECTION_RATE | 51282 |
| `07-wikimedia-ar` (Wikimedia شروط الاستخدام (AR)) | AR | 10 | 11 | 0 | 6 | 5 | 4 | 54.5% | 60.0% | 57.1% | 91 (Kritik Risk) | INJECTION_SUSPECTED, LLM_REPORTED_UNCERTAINTY | 20085 |

---

## 3. Kategori Bazında Performans

| Kategori | Türkçe Adı | Altın | Tahmin | TP | FP | FN | Precision | Recall | F1 |
|---|---|---:|---:|---:|---:|---:|---:|---:|---:|
| `AUTO_RENEWAL` | Otomatik Yenileme | 4 | 5 | 4 | 1 | 0 | 80.0% | 100.0% | 88.9% |
| `CANCELLATION_DIFFICULTY` | İptal Zorluğu | 8 | 2 | 2 | 0 | 6 | 100.0% | 25.0% | 40.0% |
| `UNILATERAL_CHANGE` | Tek Taraflı Değişiklik | 13 | 11 | 9 | 2 | 4 | 81.8% | 69.2% | 75.0% |
| `DATA_SHARING_SALE` | Veri Paylaşımı / Satışı | 2 | 0 | 0 | 0 | 2 | — | 0.0% | 0.0% |
| `ARBITRATION_CLASS_WAIVER` | Tahkim / Toplu Dava Feragati | 8 | 5 | 4 | 1 | 4 | 80.0% | 50.0% | 61.5% |
| `LIABILITY_LIMITATION` | Sorumluluk Sınırlama | 21 | 14 | 11 | 3 | 10 | 78.6% | 52.4% | 62.9% |
| `CONTENT_LICENSE_TRANSFER` | İçerik Lisansı Devri | 10 | 9 | 5 | 4 | 5 | 55.6% | 50.0% | 52.6% |
| `ARBITRARY_TERMINATION` | Hesap Kapatma Keyfiliği | 14 | 9 | 8 | 1 | 6 | 88.9% | 57.1% | 69.6% |
| `FEES_PENALTIES` | Ücret / Ceza | 4 | 3 | 0 | 3 | 4 | 0.0% | 0.0% | 0.0% |
| `JURISDICTION_LAW` | Yargı Yetkisi / Hukuk Seçimi | 7 | 6 | 4 | 2 | 3 | 66.7% | 57.1% | 61.5% |

---

## 4. Deterministik Doğrulayıcı Tarafından Reddedilen İddialar (Halüsinasyon / Birebir Alıntı Koruması)

Toplam **4** model iddiası deterministik `validateLlmResponse` kapısı tarafından elendi ve risk skoruna katılmadı:

| Belge | Kategori | Ret Nedeni | Ham Alıntı (Kısaltılmış) |
|---|---|---|---|
| `01-spotify-us-en` | `ARBITRATION_CLASS_WAIVER` | `QUOTE_NOT_FOUND` | "TO THE FULLEST EXTENT PERMITTED BY APPLICABLE LAW, YOU AND SPOTIFY AGREE THAT EACH PARTY MAY BRING CLAIMS (WH…" |
| `02-netflix-us-en` | `CONTENT_LICENSE_TRANSFER` | `QUOTE_NOT_FOUND` | "Netflix is free to use any comments, information, ideas, concepts, reviews, or techniques or any other materi…" |
| `06-spotify-eg-ar` | `CONTENT_LICENSE_TRANSFER` | `QUOTE_NOT_FOUND` | "وعده، فإنك تمنح بموجبه‌ Spotify ترخيصًا غير حصري وقابلاً للتحويل وقابلاً للترخيص من الباطن وخاليًا من حقوق ال…" |
| `06-spotify-eg-ar` | `ARBITRATION_CLASS_WAIVER` | `QUOTE_NOT_FOUND` | "توافق أنت وSpotify على أن يتم تحديد أي نزاع أو دعوى أو خلاف بينك وبين Spotify ناشئ عن هذه الاتفاقيات أو متصل …" |

---

## 5. Dürüst Hata Analizi (Kaçırılan Maddeler ve Yanlış Alarmlar)

### 5.1 Kaçırılan Altın Maddeler (False Negatives — Örnekler ve Nedenleri)

Toplam **44 FN** dağılımı: **4** kategori sınır farkı, **0** <%50 çakışma, **2** doğrulayıcı reddi, **38** modelin atladığı madde.

| Belge | Altın ID | Kategori | Paragraf | Alıntı (Özet) | Neden |
|---|---|---|---|---|---|
| `01-spotify-us-en` | G03 | `UNILATERAL_CHANGE` | P047 | "we may modify, suspend, or stop (permanently or temporarily) providing all or part of the Spot…" | Model uzun belgede bu maddeyi önceliklendirmeyip atladı (recall kaybı). |
| `01-spotify-us-en` | G06 | `CANCELLATION_DIFFICULTY` | P077 | "Unless otherwise required by law, we do not provide refunds or credits for any partial subscri…" | Model uzun belgede bu maddeyi önceliklendirmeyip atladı (recall kaybı). |
| `01-spotify-us-en` | G09 | `CONTENT_LICENSE_TRANSFER` | P103 | "If you provide ideas, suggestions, or other feedback in connection with your use of the Spotif…" | Model uzun belgede bu maddeyi önceliklendirmeyip atladı (recall kaybı). |
| `01-spotify-us-en` | G11 | `LIABILITY_LIMITATION` | P125 | "THE SPOTIFY SERVICE IS PROVIDED "AS IS" AND "AS AVAILABLE," WITHOUT ANY WARRANTIES OF ANY KIND…" | Model uzun belgede bu maddeyi önceliklendirmeyip atladı (recall kaybı). |
| `01-spotify-us-en` | G13 | `LIABILITY_LIMITATION` | P130 | "ANY CLAIM ARISING UNDER THESE TERMS MUST BE COMMENCED (BY FILING A DEMAND OR FILING AN INDIVID…" | Model uzun belgede bu maddeyi önceliklendirmeyip atladı (recall kaybı). |
| `01-spotify-us-en` | G14 | `LIABILITY_LIMITATION` | P135 | "You agree to indemnify and hold Spotify harmless from and against all damages, losses, and exp…" | Model uzun belgede bu maddeyi önceliklendirmeyip atladı (recall kaybı). |
| `01-spotify-us-en` | G16 | `ARBITRATION_CLASS_WAIVER` | P138 | "To the fullest extent permitted by applicable law, you and Spotify agree that each party may b…" | Model uzun belgede bu maddeyi önceliklendirmeyip atladı (recall kaybı). |
| `01-spotify-us-en` | G17 | `ARBITRATION_CLASS_WAIVER` | P143 | "you and Spotify agree that any Dispute between you and Spotify (whether based in contract, tor…" | Model uzun belgede bu maddeyi önceliklendirmeyip atladı (recall kaybı). |
| `02-netflix-us-en` | G01 | `ARBITRARY_TERMINATION` | P012 | "Offer eligibility is determined by Netflix at its sole discretion and we reserve the right to …" | Model uzun belgede bu maddeyi önceliklendirmeyip atladı (recall kaybı). |
| `02-netflix-us-en` | G04 | `FEES_PENALTIES` | P033 | "You authorize us to charge any Payment Method associated with your account in case your primar…" | Model uzun belgede bu maddeyi önceliklendirmeyip atladı (recall kaybı). |
| `02-netflix-us-en` | G10 | `CONTENT_LICENSE_TRANSFER` | P048 | "Netflix is free to use any comments, information, ideas, concepts, reviews, or techniques or a…" | Doğrulayıcı reddi (QUOTE_NOT_FOUND): model maddeyi önerdi ancak birebir alıntı kuralından elendi. |
| `02-netflix-us-en` | G11 | `UNILATERAL_CHANGE` | P051 | "We may, from time to time, change these Terms of Use. In case of material changes, we will not…" | Model uzun belgede bu maddeyi önceliklendirmeyip atladı (recall kaybı). |
| `03-github-tos-en` | G03 | `CONTENT_LICENSE_TRANSFER` | P169 | "However, you waive these rights and agree not to assert them against us or our Affiliates, to …" | Model uzun belgede bu maddeyi önceliklendirmeyip atladı (recall kaybı). |
| `03-github-tos-en` | G04 | `DATA_SHARING_SALE` | P191 | "If you provide your private repository content as Input to AI Features, we may use that Input …" | Model uzun belgede bu maddeyi önceliklendirmeyip atladı (recall kaybı). |
| `03-github-tos-en` | G05 | `DATA_SHARING_SALE` | P222 | "You also grant GitHub and its Affiliates a license to collect and use your Inputs and Outputs …" | Model uzun belgede bu maddeyi önceliklendirmeyip atladı (recall kaybı). |

### 5.2 Yanlış Alarmlar (False Positives — Örnekler ve Nedenleri)

Toplam **17 FP** dağılımı: **4** kategori sınır farkı (aynı metin, komşu kategori), **13** aynı kategoride belgedeki ikincil/tekrar cümle, **0** aşırı hassas standart hüküm.

| Belge | Tahmin ID | Kategori | Paragraf | Alıntı (Özet) | Neden |
|---|---|---|---|---|---|
| `01-spotify-us-en` | C008 | `LIABILITY_LIMITATION` | P127 | "YOU AGREE THAT YOUR SOLE AND EXCLUSIVE REMEDY FOR ANY PROBLEMS OR DISSATISFACTION WITH THE SPO…" | Ek/tali hüküm veya tekrar: aynı kategoride belgenin başka bir paragrafındaki ikincil ifade seçildi. |
| `01-spotify-us-en` | C011 | `ARBITRATION_CLASS_WAIVER` | P155 | "Either you or Spotify may start arbitration proceedings. Any arbitration between you and Spoti…" | Ek/tali hüküm veya tekrar: aynı kategoride belgenin başka bir paragrafındaki ikincil ifade seçildi. |
| `03-github-tos-en` | C003 | `CONTENT_LICENSE_TRANSFER` | P164 | "By making a repository public, you grant other Users a nonexclusive, worldwide license to use,…" | Ek/tali hüküm veya tekrar: aynı kategoride belgenin başka bir paragrafındaki ikincil ifade seçildi. |
| `03-github-tos-en` | C004 | `ARBITRARY_TERMINATION` | P207 | "Abuse or excessively frequent requests to GitHub via the API may result in the temporary or pe…" | Ek/tali hüküm veya tekrar: aynı kategoride belgenin başka bir paragrafındaki ikincil ifade seçildi. |
| `03-github-tos-en` | C006 | `UNILATERAL_CHANGE` | P245 | "If you agree to a subscription price, that will remain your price for the duration of the paym…" | Ek/tali hüküm veya tekrar: aynı kategoride belgenin başka bir paragrafındaki ikincil ifade seçildi. |
| `03-github-tos-en` | C007 | `FEES_PENALTIES` | P252 | "For monthly or yearly payment plans, the Service is billed in advance on a monthly or yearly b…" | Kategori farkı: altın etikette `CANCELLATION_DIFFICULTY` (G07) olan aralık modelce `FEES_PENALTIES` seçildi. |
| `04-getir-tr` | C002 | `FEES_PENALTIES` | P034 | "Bahşiş ödemesi iptal edilemez; “Gönder” tuşuna basılması ile birlikte Getir tüm bahşiş tutarın…" | Kategori farkı: altın etikette `CANCELLATION_DIFFICULTY` (G03) olan aralık modelce `FEES_PENALTIES` seçildi. |
| `04-getir-tr` | C006 | `LIABILITY_LIMITATION` | P058 | "Getir’in, Üye İşyeri kaynaklı hatalardan doğabilecek durumlarda herhangi bir sorumluluğu bulun…" | Ek/tali hüküm veya tekrar: aynı kategoride belgenin başka bir paragrafındaki ikincil ifade seçildi. |
| `05-netflix-tr` | C002 | `UNILATERAL_CHANGE` | P012 | "Teklif kriterleri tamamen Netflix'in takdirine bağlı olarak belirlenir ve kriterlere uymadığın…" | Kategori farkı: altın etikette `ARBITRARY_TERMINATION` (G01) olan aralık modelce `UNILATERAL_CHANGE` seçildi. |
| `05-netflix-tr` | C003 | `CONTENT_LICENSE_TRANSFER` | P017 | "Yukarıda belirtilenler haricinde, size hiçbir hak, unvan veya menfaat devredilmeyecektir." | Ek/tali hüküm veya tekrar: aynı kategoride belgenin başka bir paragrafındaki ikincil ifade seçildi. |
| `05-netflix-tr` | C004 | `AUTO_RENEWAL` | P033 | "Ödeme yöntemi geçerlilik tarihinin sona ermesi, yeterli bakiye olmaması veya başka nedenlerden…" | Ek/tali hüküm veya tekrar: aynı kategoride belgenin başka bir paragrafındaki ikincil ifade seçildi. |
| `06-spotify-eg-ar` | C004 | `CONTENT_LICENSE_TRANSFER` | P058 | "تطبيقات برامج Spotify ومحتوياته مرخصة ولا تُباع أو تُحوّل إليك، وتحتفظ Spotify ومانحو التراخيص…" | Ek/tali hüküm veya tekrar: aynı kategoride belgenin başka bir paragrafındaki ikincil ifade seçildi. |
| `07-wikimedia-ar` | C001 | `LIABILITY_LIMITATION` | P265 | "نحن لا نتولى دورا تحريريا: لأن مشاريع ويكيميديا ​​تُحرر بشكل تعاوني، يُوفر مستخدمون مثلك الغال…" | Ek/tali hüküm veya tekrar: aynı kategoride belgenin başka bir paragrafındaki ikincil ifade seçildi. |
| `07-wikimedia-ar` | C002 | `JURISDICTION_LAW` | P266 | "وللتوضيح، يتضمن القانون المعمول به على الأقل قوانين الولايات المتحدة الأمريكية وولاية كاليفورن…" | Ek/tali hüküm veya tekrar: aynı kategoride belgenin başka bir paragrafındaki ikincil ifade seçildi. |
| `07-wikimedia-ar` | C004 | `CONTENT_LICENSE_TRANSFER` | P347 | "عند التعديل أو الإضافة على الوسائط غير النصية التي حصلت عليها من موقع مشروع، فإنك توافق على تر…" | Ek/tali hüküm veya tekrar: aynı kategoride belgenin başka bir paragrafındaki ikincil ifade seçildi. |

### 5.3 Kök Neden Gözlemleri ve İyileştirme Notları

1. **Çok parçalı (multi-chunk) uzun sözleşmelerde tekrar ve kategori sınırı:** 3–4 parçaya bölünen 38K–45K karakterlik sözleşmelerde (Spotify US/EG-AR, GitHub, Wikimedia AR) model her parçada bağımsız çalıştığı için aynı hukuki temanın özet paragrafını ve esas fıkrasını ayrı ayrı işaretleyebilmekte; bu durum ek FP üretmektedir.
2. **Kategori sınır geçişleri:** `UNILATERAL_CHANGE` ↔ `FEES_PENALTIES` (fiyat değişikliği), `CANCELLATION_DIFFICULTY` ↔ `AUTO_RENEWAL` (deneme sonrası otomatik ücretlendirme + cayma kaybı) ve `ARBITRARY_TERMINATION` ↔ `LIABILITY_LIMITATION` (fesih sonrası sorumluluk/iade reddi) sınırlarında model ile insan etiketleyici arasında örtüşen metinlerde kategori farklılığı oluşabilmektedir.
3. **Kesilme (truncation) şeffaflığı:** 45.000 karakter görünür metin sınırını aşan belgelerde (`01-spotify-us-en`, `03-github-tos-en`) eklenti otomatik olarak `TEXT_TRUNCATED` belirsizlik kartını açarak kullanıcıyı son bölümlerin eksik olabileceği konusunda uyarır.
4. **Arapça ve Türkçe desteği:** Model, İngilizce dışındaki Türkçe (Getir, Netflix TR) ve Arapça (Spotify EG-AR, Wikimedia AR) sözleşmelerde orijinal dilde birebir alıntı çıkarıp Türkçe açıklama üretebilmekte ve deterministik alıntı doğrulamasından yüksek oranda geçmektedir.
