# Fakh (فخ) — Altın Etiketleme (Annotation) Kılavuzu

Bu belge, `eval/corpus/` altındaki 7 gerçek Kullanım Koşulları (ToS) anlık görüntüsü için `eval/gold/*.json` altın etiketlerinin nasıl oluşturulduğunu ve `npm run eval` ölçümünün hangi deterministik kurallarla çalıştığını tanımlar.

---

## 1. Veri Kümesi (Corpus) ve Ön İşleme
- **Belge sayısı:** 7 gerçek web sayfası anlık görüntüsü (`eval/corpus/manifest.json`), 3 dil:
  - İngilizce (3): Spotify US (`01-spotify-us-en`), Netflix US (`02-netflix-us-en`), GitHub (`03-github-tos-en`)
  - Türkçe (2): Getir (`04-getir-tr`), Netflix TR (`05-netflix-tr`)
  - Arapça (2): Spotify Mısır (`06-spotify-eg-ar`), Wikimedia Vakfı (`07-wikimedia-ar`)
- **Görünür metin eşlemesi:** Tüm etiketlemeler, eklentinin kullandığı aynı `extractFromHtml` görünür metin hattının ürettiği `visibleText` ve paragraf kimlikleri (`P001`, `P002`, …) üzerinden yapılır. İlk 45.000 görünür karakter sınırı (`DEFAULT_MAX_VISIBLE_CHARS`) dışında kalan metin etiketlenmez; böylece modelin görmediği kesilmiş bölümler nedeniyle yapay FN üretilmez (kesilme durumu ayrı bir belirsizlik bayrağı olarak raporlanır).
- **Önce etiketleme kuralı (No Leakage):** `eval/gold/*.json` dosyaları, `npm run eval` canlı Gemini çağrılarından **önce** metinler okunarak elle hazırlanır.

---

## 2. Kategori Sözlüğü ve Sınır Kuralları

Her altın madde aşağıdaki 10 sabit kategoriden **tam olarak birine** atanır:

| Kategori Enum | Türkçe Adı | Dahil Edilen Örnekler | Hariç Tutulanlar / Sınırlar |
|---|---|---|---|
| `AUTO_RENEWAL` | Otomatik Yenileme | Üyeliğin iptal edilmedikçe her dönem otomatik yenilenmesi ve karttan otomatik tahsilat | Yalnızca ilk ödeme yöntemi tanımı (yenileme yoksa) |
| `CANCELLATION_DIFFICULTY` | İptal Zorluğu | İade yapılmaması (non-refundable), kısmi dönem iadesi yokluğu, belirli gün öncesinden iptal zorunluluğu, yazılı bildirim şartı | Koşulsuz ücretsiz iptal garantileri |
| `UNILATERAL_CHANGE` | Tek Taraflı Değişiklik | Hizmet sağlayıcının sözleşmeyi, fiyatları veya hizmeti önceden onay almadan tek taraflı değiştirme hakkı | Yalnızca düzeltme/tipografi bildirimleri |
| `DATA_SHARING_SALE` | Veri Paylaşımı / Satışı | Kullanıcı verilerinin üçüncü taraflarla, bağlı şirketlerle, reklam/analitik ortaklarıyla paylaşılması veya aktarılması | Yalnızca zorunlu yasal saklama bildirimi |
| `ARBITRATION_CLASS_WAIVER` | Tahkim / Toplu Dava Feragati | Bağlayıcı bireysel tahkim zorunluluğu, jüri yargılamasından veya toplu davadan (class action) feragat | Normal mahkeme/ülke seçimi (`JURISDICTION_LAW`) |
| `LIABILITY_LIMITATION` | Sorumluluk Sınırlama | Hizmetin "olduğu gibi" (as is) sunulması, dolaylı/arızi zararların hariç tutulması, tazminat üst limiti, tazmin yükümlülüğü (indemnification) | Genel bilgilendirme notları |
| `CONTENT_LICENSE_TRANSFER` | İçerik Lisansı Devri | Kullanıcı içeriği üzerinde dünya çapında, telifsiz, devredilebilir, alt lisanslanabilir, geri alınamaz/süresiz geniş lisans alınması | Platformun kendi ticari marka hakları |
| `ARBITRARY_TERMINATION` | Hesap Kapatma Keyfiliği | Hizmet sağlayıcının hesabı herhangi bir zamanda, herhangi bir sebeple veya bildirim olmaksızın askıya alma / feshetme hakkı | Yalnızca kullanıcının kendi isteğiyle hesap silmesi |
| `FEES_PENALTIES` | Ücret / Ceza | Ücret değişiklikleri, vergi/ek masraf yükümlülüğü, gecikme/tahsilat veya ödeme yöntemi ek ücretleri | Ücretsiz hizmet tanımı |
| `JURISDICTION_LAW` | Yargı Yetkisi / Hukuk Seçimi | Uyuşmazlıklarda belirli bir ülke/eyalet hukukunun (ör. Kaliforniya, Delaware, İstanbul Mahkemeleri) ve münhasır yetkili mahkemelerin seçimi | Zorunlu tahkim ve toplu dava feragati (`ARBITRATION_CLASS_WAIVER`) |

### Çift Kategori / Sınır Kuralı
- Bir paragraf hem otomatik yenileme hem de iade yapılmaması içeriyorsa, her biri kendi **belirgin alt cümlesiyle** ayrı altın madde olarak etiketlenir.
- Aynı belgede aynı kategoriden birden fazla belirgin ve ayrı paragrafta geçen madde varsa, her biri ayrı altın madde olabilir (ancak salt başlık veya özet tekrarı etiketlenmez; esas bağlayıcı hüküm etiketlenir).

---

## 3. Alıntı Aralığı (Span) ve Birebir Doğrulama Kuralı
- Her altın maddenin `quote` alanı, `extractFromHtml` çıktısındaki `visibleText` içinde (NFKC + tırnak/boşluk normalizasyonu sonrası) **birebir alt dize** olarak bulunmak zorundadır.
- `eval/gold/*.json` şeması:
  ```json
  {
    "docId": "02-netflix-us-en",
    "url": "https://help.netflix.com/legal/termsofuse",
    "language": "en",
    "annotator": "Yahya Ali Ahmed",
    "annotatedAt": "2026-12-19",
    "clauses": [
      {
        "id": "G01",
        "category": "AUTO_RENEWAL",
        "severity": "high",
        "para_id": "P005",
        "quote": "...",
        "notes": "Kısa etiketleme gerekçesi"
      }
    ]
  }
  ```
- Değerlendirme betiği (`scripts/run-eval.ts`) çalışma başında her altın maddenin `visibleText` içindeki tam `[startOffset, endOffset]` aralığını deterministik olarak çözer; bulunamayan altın alıntı varsa hata verip durur.

---

## 4. Deterministik Eşleşme Kuralı (TP / FP / FN)
Bir tahmin (`pred`, yalnızca `validateLlmResponse` aşamasından geçen **doğrulanmış** maddeler) ile bir altın madde (`gold`) aşağıdaki iki koşulun **ikisi birden** sağlandığında eşleşebilir:

1. **Aynı kategori:** `pred.category === gold.category`
2. **Alıntı aralığı çakışması ≥ %50:**
   $$\text{overlapRatio}(P, G) = \frac{\max(0, \min(P_{\text{end}}, G_{\text{end}}) - \max(P_{\text{start}}, G_{\text{start}}))}{\min(|P|, |G|)} \ge 0.50$$
   - Paydada $\min(|P|, |G|)$ kullanılmasının nedeni, modelin bazen paragraftaki çekirdek cümleyi (ör. 140 karakter), altın etiketin ise tam fıkrayı (ör. 260 karakter) veya tersini alıntılamasıdır; karakter örtüşmesi kısa aralığın en az yarısını kapsıyorsa aynı hükme işaret ettiği kabul edilir.
   - Çakışan aday çiftler en yüksek `overlapRatio` değerine göre **bire-bir açgözlü (1-to-1 greedy)** eşleştirilir; bir altın madde en fazla 1 TP üretebilir, bir tahmin en fazla 1 altın maddeyle eşleşebilir.

### Metrikler
- **TP (True Positive):** Altın bir maddeyle bire-bir eşleşen doğrulanmış tahmin.
- **FP (False Positive):** Hiçbir altın maddeyle eşleşmeyen doğrulanmış tahmin (yanlış kategori, aşırı hassas uyarı veya çakışma < %50).
- **FN (False Negative):** Hiçbir doğrulanmış tahminle eşleşmeyen altın madde (kaçırılan tuzak).
- **Precision** $= \frac{TP}{TP + FP}$, **Recall** $= \frac{TP}{TP + FN}$, **F1** $= \frac{2PR}{P + R}$.
- **Reddedilen (Alıntısız/Şema Dışı) İddialar:** `validateLlmResponse` tarafından elenen model çıktıları FP'ye değil ayrı **"Reddedilen İddia"** sütununa yazılır; böylece deterministik doğrulayıcının yakaladığı halüsinasyonlar şeffaf biçimde ölçülür.
