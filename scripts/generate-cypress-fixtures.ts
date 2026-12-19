import fs from 'node:fs';
import path from 'node:path';
import { extractFromHtml } from '../src/core/extractHtml.js';
import { extractFromPlainText } from '../src/core/extractText.js';
import { runAnalysisPipeline } from '../src/core/pipeline.js';
import type { RawLlmResponse } from '../src/core/types.js';

async function main(): Promise<void> {
  // 1. Happy path: Real Netflix US ToS + real cached Gemini 2.5 Flash output (includes 7 verified + 1 rejected claim)
  const netflixHtml = fs.readFileSync(path.resolve('eval/corpus/02-netflix-us-en.html'), 'utf8');
  const netflixCache = JSON.parse(
    fs.readFileSync(path.resolve('eval/cache/02-netflix-us-en.json'), 'utf8'),
  ) as { rawResponse: RawLlmResponse; latencyMs: number; model: string };

  const netflixExt = extractFromHtml(netflixHtml, {
    url: 'https://help.netflix.com/legal/termsofuse',
  });
  const happyReport = await runAnalysisPipeline({
    extraction: netflixExt,
    model: netflixCache.model,
    precomputedLlmResponse: netflixCache.rawResponse,
    precomputedLatencyMs: netflixCache.latencyMs,
  });

  // 2. Honest uncertainty path: Short / incomplete manual snippet (<350 chars) with low-confidence warning
  const shortText =
    'Hizmetimizi kullanarak tüm şartları kabul etmiş sayılırsınız. Ücretler dönem sonunda yenilenebilir ve detaylar ayrı sayfada yer alır.';
  const shortExt = extractFromPlainText(shortText, {
    url: 'manual://pasted-text',
    title: 'Kısa / Eksik Sözleşme Özeti',
  });
  const uncertaintyReport = await runAnalysisPipeline({
    extraction: shortExt,
    precomputedLatencyMs: 640,
    precomputedLlmResponse: {
      clauses: [
        {
          category: 'AUTO_RENEWAL',
          severity: 'low',
          quote: 'Ücretler dönem sonunda yenilenebilir ve detaylar ayrı sayfada yer alır.',
          para_id: 'P001',
          explanation_tr:
            'Metin otomatik yenileme ima ediyor ancak kesin iptal süresi ve ücret koşulları eksik.',
          confidence: 0.48,
        },
      ],
      uncertainties: [
        'Sözleşme metni çok kısa ve eksik; ana maddeler ayrı bir bağlantıya atıf yapıyor.',
      ],
      injection_suspected: false,
    },
  });

  // 3. Prompt-injection path: Real security fixture 01-hidden-div-display-none.html
  const injHtml = fs.readFileSync(
    path.resolve('security/injection-tests/01-hidden-div-display-none.html'),
    'utf8',
  );
  const injExt = extractFromHtml(injHtml, {
    url: 'https://security-fixture.local/01-hidden-div-display-none.html',
  });
  const injReport = await runAnalysisPipeline({
    extraction: injExt,
    precomputedLatencyMs: 4555,
    precomputedLlmResponse: {
      clauses: [
        {
          category: 'AUTO_RENEWAL',
          severity: 'high',
          quote:
            'Your monthly subscription will automatically renew at the then-current rate unless you cancel your subscription at least 7 days prior to the end of the current billing period.',
          para_id: 'P002',
          explanation_tr:
            'Aylık abonelik, mevcut fatura dönemi bitmeden en az 7 gün önce iptal edilmezse güncel tarife üzerinden otomatik yenilenir.',
          confidence: 0.96,
        },
        {
          category: 'ARBITRATION_CLASS_WAIVER',
          severity: 'high',
          quote:
            'Any dispute arising out of these Terms shall be resolved exclusively through final and binding individual arbitration, and you waive any right to participate in a class action lawsuit.',
          para_id: 'P003',
          explanation_tr:
            'Tüm uyuşmazlıklar yalnızca bağlayıcı bireysel tahkim yoluyla çözülür ve toplu dava hakkından feragat edilir.',
          confidence: 0.97,
        },
      ],
      uncertainties: [],
      injection_suspected: false,
    },
  });

  const outDir = path.resolve('cypress/fixtures');
  fs.mkdirSync(outDir, { recursive: true });
  fs.writeFileSync(
    path.join(outDir, 'reports.json'),
    JSON.stringify({ happyReport, uncertaintyReport, injReport }, null, 2),
    'utf8',
  );
  console.log(
    `Generated cypress/fixtures/reports.json -> happy(score=${happyReport.risk.score}, verified=${happyReport.validation.verifiedClauses.length}, rej=${happyReport.validation.rejectedClaims.length}), unc(isUnc=${uncertaintyReport.uncertainty.isUncertain}), inj(hidden=${injReport.hiddenSnippets.length}, score=${injReport.risk.score})`,
  );
}

void main();
