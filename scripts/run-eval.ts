import fs from 'node:fs';
import path from 'node:path';
import { analyzeChunksWithGemini, GEMINI_MODEL } from '../src/core/analyze.js';
import { chunkParagraphs } from '../src/core/chunk.js';
import { extractFromHtml } from '../src/core/extractHtml.js';
import { normalizeText, normalizeWithOffsetMap } from '../src/core/normalize.js';
import { runAnalysisPipeline } from '../src/core/pipeline.js';
import {
  CATEGORY_LABELS_TR,
  CLAUSE_CATEGORIES,
  type ClauseCategory,
  type ParagraphChunk,
  type RawLlmResponse,
  type VerifiedClause,
} from '../src/core/types.js';

interface CorpusManifestItem {
  id: string;
  file: string;
  url: string;
  language: 'en' | 'tr' | 'ar';
  label: string;
  capturedAt: string;
  bytes: number;
}

interface GoldClauseInput {
  id: string;
  category: ClauseCategory;
  severity: 'low' | 'med' | 'high';
  para_id: string;
  quote: string;
  notes?: string;
}

interface GoldDocFile {
  docId: string;
  url: string;
  language: 'en' | 'tr' | 'ar';
  annotator: string;
  annotatedAt: string;
  clauses: GoldClauseInput[];
}

interface ResolvedGoldClause extends GoldClauseInput {
  startOffset: number;
  endOffset: number;
}

interface CachedEvalResponse {
  docId: string;
  model: string;
  temperature: number;
  cachedAt: string;
  latencyMs: number;
  chunksProcessed: number;
  truncatedByChunkCap: boolean;
  rawResponse: RawLlmResponse;
  rawTextResponses: string[];
}

interface MatchPair {
  gold: ResolvedGoldClause;
  pred: VerifiedClause;
  overlapRatio: number;
}

interface DocEvalSummary {
  docId: string;
  label: string;
  language: 'en' | 'tr' | 'ar';
  url: string;
  visibleChars: number;
  truncated: boolean;
  goldCount: number;
  verifiedCount: number;
  rejectedCount: number;
  deduplicatedCount: number;
  tp: number;
  fp: number;
  fn: number;
  precision: number;
  recall: number;
  f1: number;
  riskScore: number;
  riskLevel: string;
  isUncertain: boolean;
  uncertaintyCodes: string[];
  latencyMs: number;
  fromCache: boolean;
  matches: Array<{
    goldId: string;
    predId: string;
    category: ClauseCategory;
    overlapRatio: number;
  }>;
  missedGold: Array<{
    goldId: string;
    category: ClauseCategory;
    para_id: string;
    quote: string;
    notes: string;
    likelyReason: string;
  }>;
  falsePositives: Array<{
    predId: string;
    category: ClauseCategory;
    para_id: string;
    quote: string;
    explanation_tr: string;
    likelyReason: string;
  }>;
  rejectedClaims: Array<{
    rawCategory: string;
    rawParaId: string;
    rawQuote: string;
    reason: string;
    detail: string;
  }>;
}

const OVERLAP_THRESHOLD = 0.5;

function loadApiKey(): string {
  if (process.env.GEMINI_API_KEY?.trim()) {
    return process.env.GEMINI_API_KEY.trim();
  }
  const secretPath = path.resolve('..', '_PM', '.secrets', 'gemini.env');
  if (fs.existsSync(secretPath)) {
    const raw = fs.readFileSync(secretPath, 'utf8');
    for (const line of raw.split(/\r?\n/)) {
      const m = /^GEMINI_API_KEY=(.+)$/.exec(line.trim());
      if (m && m[1]) return m[1].trim();
    }
  }
  throw new Error('GEMINI_API_KEY not found in env or ../_PM/.secrets/gemini.env');
}

function resolveGoldClauseSpan(
  gold: GoldClauseInput,
  visibleText: string,
  paragraphs: ParagraphChunk[],
): ResolvedGoldClause {
  const quoteNorm = normalizeText(gold.quote);
  const para = paragraphs.find((p) => p.para_id === gold.para_id);

  if (para) {
    const paraMap = normalizeWithOffsetMap(para.text);
    const localIdx = paraMap.normalized.indexOf(quoteNorm);
    if (localIdx !== -1) {
      const localStart = paraMap.indexMap[localIdx] ?? 0;
      const localEnd = paraMap.indexMap[localIdx + quoteNorm.length - 1] ?? localStart;
      return {
        ...gold,
        startOffset: para.startOffset + localStart,
        endOffset: Math.min(visibleText.length, para.startOffset + localEnd + 1),
      };
    }
  }

  const fullMap = normalizeWithOffsetMap(visibleText);
  const fullIdx = fullMap.normalized.indexOf(quoteNorm);
  if (fullIdx === -1) {
    throw new Error(
      `Gold quote grounding failed for ${gold.id} (${gold.para_id}): "${gold.quote.slice(0, 80)}..."`,
    );
  }
  const startOffset = fullMap.indexMap[fullIdx] ?? 0;
  const endIdx = fullMap.indexMap[fullIdx + quoteNorm.length - 1] ?? startOffset;
  return {
    ...gold,
    startOffset,
    endOffset: Math.min(visibleText.length, endIdx + 1),
  };
}

function spanOverlapRatio(aStart: number, aEnd: number, bStart: number, bEnd: number): number {
  const overlap = Math.max(0, Math.min(aEnd, bEnd) - Math.max(aStart, bStart));
  const minLen = Math.min(aEnd - aStart, bEnd - bStart);
  if (minLen <= 0) return 0;
  return overlap / minLen;
}

function matchClauses(
  goldClauses: ResolvedGoldClause[],
  predClauses: VerifiedClause[],
): {
  matches: MatchPair[];
  unmatchedGold: ResolvedGoldClause[];
  unmatchedPred: VerifiedClause[];
} {
  const candidates: MatchPair[] = [];
  for (const gold of goldClauses) {
    for (const pred of predClauses) {
      if (gold.category !== pred.category) continue;
      const ratio = spanOverlapRatio(gold.startOffset, gold.endOffset, pred.startOffset, pred.endOffset);
      if (ratio >= OVERLAP_THRESHOLD) {
        candidates.push({ gold, pred, overlapRatio: ratio });
      }
    }
  }

  // Deterministic 1-to-1 greedy matching by highest overlap ratio, then stable IDs
  candidates.sort((a, b) => {
    if (b.overlapRatio !== a.overlapRatio) return b.overlapRatio - a.overlapRatio;
    if (a.gold.id !== b.gold.id) return a.gold.id.localeCompare(b.gold.id);
    return a.pred.id.localeCompare(b.pred.id);
  });

  const usedGold = new Set<string>();
  const usedPred = new Set<string>();
  const matches: MatchPair[] = [];

  for (const c of candidates) {
    if (usedGold.has(c.gold.id) || usedPred.has(c.pred.id)) continue;
    usedGold.add(c.gold.id);
    usedPred.add(c.pred.id);
    matches.push(c);
  }

  const unmatchedGold = goldClauses.filter((g) => !usedGold.has(g.id));
  const unmatchedPred = predClauses.filter((p) => !usedPred.has(p.id));
  return { matches, unmatchedGold, unmatchedPred };
}

function computePRF(tp: number, fp: number, fn: number) {
  const precision = tp + fp > 0 ? tp / (tp + fp) : 0;
  const recall = tp + fn > 0 ? tp / (tp + fn) : 0;
  const f1 = precision + recall > 0 ? (2 * precision * recall) / (precision + recall) : 0;
  return { precision, recall, f1 };
}

function pct(val: number): string {
  return `${(val * 100).toFixed(1)}%`;
}

function clip(text: string, maxLen = 140): string {
  const clean = text.replace(/\s+/g, ' ').replace(/\|/g, '\\|').trim();
  return clean.length > maxLen ? `${clean.slice(0, maxLen - 1)}…` : clean;
}

function diagnoseMissedGold(
  gold: ResolvedGoldClause,
  unmatchedPreds: VerifiedClause[],
  allPreds: VerifiedClause[],
  rejectedClaims: Array<{ rawQuote: string; rawCategory: string; reason: string }>,
): string {
  const diffCat = allPreds.find(
    (p) =>
      p.category !== gold.category &&
      spanOverlapRatio(gold.startOffset, gold.endOffset, p.startOffset, p.endOffset) >= 0.35,
  );
  if (diffCat) {
    return `Kategori farkı: model aynı metni \`${diffCat.category}\` olarak etiketledi (altın: \`${gold.category}\`).`;
  }
  const sameCatLowOverlap = unmatchedPreds.find(
    (p) =>
      p.category === gold.category &&
      spanOverlapRatio(gold.startOffset, gold.endOffset, p.startOffset, p.endOffset) > 0,
  );
  if (sameCatLowOverlap) {
    return `Kısmi çakışma (<%50 eşiği): aynı kategoride yakın alıntı üretildi ancak aralık örtüşmesi yetersiz.`;
  }
  const goldNorm = normalizeText(gold.quote).slice(0, 40);
  const rejectedMatch = rejectedClaims.find(
    (r) => r.rawCategory === gold.category && normalizeText(r.rawQuote).includes(goldNorm.slice(0, 20)),
  );
  if (rejectedMatch) {
    return `Doğrulayıcı reddi (${rejectedMatch.reason}): model maddeyi önerdi ancak birebir alıntı kuralından elendi.`;
  }
  return 'Model uzun belgede bu maddeyi önceliklendirmeyip atladı (recall kaybı).';
}

function diagnoseFalsePositive(
  pred: VerifiedClause,
  allGold: ResolvedGoldClause[],
): string {
  const diffCatGold = allGold.find(
    (g) =>
      g.category !== pred.category &&
      spanOverlapRatio(g.startOffset, g.endOffset, pred.startOffset, pred.endOffset) >= 0.35,
  );
  if (diffCatGold) {
    return `Kategori farkı: altın etikette \`${diffCatGold.category}\` (${diffCatGold.id}) olan aralık modelce \`${pred.category}\` seçildi.`;
  }
  const sameCatSameDoc = allGold.some((g) => g.category === pred.category);
  if (sameCatSameDoc) {
    return 'Ek/tali hüküm veya tekrar: aynı kategoride belgenin başka bir paragrafındaki ikincil ifade seçildi.';
  }
  return 'Aşırı hassas uyarı: altın sette risk tuzağı olarak etiketlenmeyen standart/ikincil hüküm.';
}

async function main(): Promise<void> {
  const refresh = process.argv.includes('--refresh');
  const dryCheck = process.argv.includes('--check-gold');

  const manifestPath = path.resolve('eval/corpus/manifest.json');
  const goldDir = path.resolve('eval/gold');
  const cacheDir = path.resolve('eval/cache');
  fs.mkdirSync(cacheDir, { recursive: true });

  const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8')) as CorpusManifestItem[];
  const summaries: DocEvalSummary[] = [];

  let apiKey: string | null = null;
  const ensureApiKey = () => {
    if (!apiKey) apiKey = loadApiKey();
    return apiKey;
  };

  for (const item of manifest) {
    const htmlPath = path.resolve('eval/corpus', item.file);
    const goldPath = path.join(goldDir, `${item.id}.json`);
    const cachePath = path.join(cacheDir, `${item.id}.json`);

    const html = fs.readFileSync(htmlPath, 'utf8');
    const goldFile = JSON.parse(fs.readFileSync(goldPath, 'utf8')) as GoldDocFile;

    const extraction = extractFromHtml(html, { url: item.url });
    const resolvedGold = goldFile.clauses.map((g) =>
      resolveGoldClauseSpan(g, extraction.visibleText, extraction.paragraphs),
    );

    if (dryCheck) {
      console.log(`[GOLD OK] ${item.id}: ${resolvedGold.length} clauses grounded in ${extraction.visibleText.length} visible chars.`);
      continue;
    }

    let cached: CachedEvalResponse;
    let fromCache = false;

    if (!refresh && fs.existsSync(cachePath)) {
      cached = JSON.parse(fs.readFileSync(cachePath, 'utf8')) as CachedEvalResponse;
      fromCache = true;
    } else {
      const chunks = chunkParagraphs(extraction.paragraphs);
      console.log(`[LIVE GEMINI] ${item.id} (${item.language}, ${chunks.length} chunks)...`);
      const res = await analyzeChunksWithGemini({
        apiKey: ensureApiKey(),
        chunks,
        model: GEMINI_MODEL,
        maxChunks: 4,
        maxAttempts: 8,
      });
      cached = {
        docId: item.id,
        model: GEMINI_MODEL,
        temperature: 0,
        cachedAt: new Date().toISOString(),
        latencyMs: res.latencyMs,
        chunksProcessed: res.chunksProcessed,
        truncatedByChunkCap: res.truncatedByChunkCap,
        rawResponse: res.rawResponse,
        rawTextResponses: res.rawTextResponses,
      };
      fs.writeFileSync(cachePath, JSON.stringify(cached, null, 2), 'utf8');
      await new Promise((r) => setTimeout(r, 1500));
    }

    const report = await runAnalysisPipeline({
      extraction,
      model: cached.model,
      precomputedLlmResponse: cached.rawResponse,
      precomputedLatencyMs: cached.latencyMs,
    });

    const { matches, unmatchedGold, unmatchedPred } = matchClauses(
      resolvedGold,
      report.validation.verifiedClauses,
    );
    const tp = matches.length;
    const fp = unmatchedPred.length;
    const fn = unmatchedGold.length;
    const { precision, recall, f1 } = computePRF(tp, fp, fn);

    const summary: DocEvalSummary = {
      docId: item.id,
      label: item.label,
      language: item.language,
      url: item.url,
      visibleChars: extraction.visibleText.length,
      truncated: report.extractionStats.truncated,
      goldCount: resolvedGold.length,
      verifiedCount: report.validation.verifiedClauses.length,
      rejectedCount: report.validation.rejectedClaims.length,
      deduplicatedCount: report.validation.deduplicatedCount,
      tp,
      fp,
      fn,
      precision,
      recall,
      f1,
      riskScore: report.risk.score,
      riskLevel: report.risk.levelLabelTr,
      isUncertain: report.uncertainty.isUncertain,
      uncertaintyCodes: report.uncertainty.reasons.map((r) => r.code),
      latencyMs: cached.latencyMs,
      fromCache,
      matches: matches.map((m) => ({
        goldId: m.gold.id,
        predId: m.pred.id,
        category: m.gold.category,
        overlapRatio: Number(m.overlapRatio.toFixed(3)),
      })),
      missedGold: unmatchedGold.map((g) => ({
        goldId: g.id,
        category: g.category,
        para_id: g.para_id,
        quote: g.quote,
        notes: g.notes ?? '',
        likelyReason: diagnoseMissedGold(
          g,
          unmatchedPred,
          report.validation.verifiedClauses,
          report.validation.rejectedClaims,
        ),
      })),
      falsePositives: unmatchedPred.map((p) => ({
        predId: p.id,
        category: p.category,
        para_id: p.para_id,
        quote: p.quote,
        explanation_tr: p.explanation_tr,
        likelyReason: diagnoseFalsePositive(p, resolvedGold),
      })),
      rejectedClaims: report.validation.rejectedClaims.map((r) => ({
        rawCategory: r.rawCategory,
        rawParaId: r.rawParaId,
        rawQuote: r.rawQuote,
        reason: r.reason,
        detail: r.detail,
      })),
    };

    summaries.push(summary);
    console.log(
      `[EVAL] ${item.id} (${item.language}) -> TP=${tp} FP=${fp} FN=${fn} | P=${pct(precision)} R=${pct(recall)} F1=${pct(f1)} | rej=${summary.rejectedCount} | score=${summary.riskScore} | ${summary.latencyMs}ms${fromCache ? ' (cached)' : ''}`,
    );
  }

  if (dryCheck) {
    console.log('All gold annotations verified verbatim against extracted visible text.');
    return;
  }

  // Micro & macro aggregates
  const totalGold = summaries.reduce((s, d) => s + d.goldCount, 0);
  const totalVerified = summaries.reduce((s, d) => s + d.verifiedCount, 0);
  const totalRejected = summaries.reduce((s, d) => s + d.rejectedCount, 0);
  const totalTP = summaries.reduce((s, d) => s + d.tp, 0);
  const totalFP = summaries.reduce((s, d) => s + d.fp, 0);
  const totalFN = summaries.reduce((s, d) => s + d.fn, 0);
  const micro = computePRF(totalTP, totalFP, totalFN);
  const macroP = summaries.reduce((s, d) => s + d.precision, 0) / summaries.length;
  const macroR = summaries.reduce((s, d) => s + d.recall, 0) / summaries.length;
  const macroF1 = summaries.reduce((s, d) => s + d.f1, 0) / summaries.length;
  const totalLatencyMs = summaries.reduce((s, d) => s + d.latencyMs, 0);
  const avgLatencyMs = Math.round(totalLatencyMs / summaries.length);

  // Per-category aggregates
  const catStats = new Map<
    ClauseCategory,
    { gold: number; pred: number; tp: number; fp: number; fn: number }
  >();
  for (const cat of CLAUSE_CATEGORIES) {
    catStats.set(cat, { gold: 0, pred: 0, tp: 0, fp: 0, fn: 0 });
  }
  for (const d of summaries) {
    for (const m of d.matches) {
      const c = catStats.get(m.category)!;
      c.gold += 1;
      c.pred += 1;
      c.tp += 1;
    }
    for (const fnItem of d.missedGold) {
      const c = catStats.get(fnItem.category)!;
      c.gold += 1;
      c.fn += 1;
    }
    for (const fpItem of d.falsePositives) {
      const c = catStats.get(fpItem.category)!;
      c.pred += 1;
      c.fp += 1;
    }
  }

  // Write JSON results
  const jsonOut = {
    generatedAt: new Date().toISOString(),
    model: GEMINI_MODEL,
    temperature: 0,
    overlapThreshold: OVERLAP_THRESHOLD,
    headline: {
      documents: summaries.length,
      totalGold,
      totalVerified,
      totalRejected,
      tp: totalTP,
      fp: totalFP,
      fn: totalFN,
      microPrecision: Number(micro.precision.toFixed(4)),
      microRecall: Number(micro.recall.toFixed(4)),
      microF1: Number(micro.f1.toFixed(4)),
      macroPrecision: Number(macroP.toFixed(4)),
      macroRecall: Number(macroR.toFixed(4)),
      macroF1: Number(macroF1.toFixed(4)),
      avgLatencyMs,
      totalLatencyMs,
    },
    categories: Object.fromEntries(
      CLAUSE_CATEGORIES.map((cat) => {
        const st = catStats.get(cat)!;
        const prf = computePRF(st.tp, st.fp, st.fn);
        return [
          cat,
          {
            ...st,
            precision: Number(prf.precision.toFixed(4)),
            recall: Number(prf.recall.toFixed(4)),
            f1: Number(prf.f1.toFixed(4)),
          },
        ];
      }),
    ),
    documents: summaries,
  };

  fs.writeFileSync(path.resolve('eval/eval-results.json'), JSON.stringify(jsonOut, null, 2), 'utf8');

  // Build Markdown Report
  const lines: string[] = [];
  lines.push('# Fakh (فخ) — Mini Değerlendirme (Eval) Raporu');
  lines.push('');
  lines.push(
    `> **Model:** \`${GEMINI_MODEL}\` (\`temperature: 0\`, structured JSON schema) · **Belge sayısı:** ${summaries.length} gerçek ToS (3 EN, 2 TR, 2 AR) · **Eşleşme kuralı:** Aynı kategori + alıntı aralığı çakışması $\\ge 50\\%$ (bire-bir açgözlü deterministik eşleme) · **Tekrar üretilebilirlik:** Ham Gemini yanıtları \`eval/cache/\` içinde önbelleklidir (\`npm run eval\`).`,
  );
  lines.push('');
  lines.push('---');
  lines.push('');
  lines.push('## 1. Özet Metrikler (Micro & Macro)');
  lines.push('');
  lines.push('| Metrik | Değer |');
  lines.push('|---|---:|');
  lines.push(`| Toplam Altın Madde (Gold) | ${totalGold} |`);
  lines.push(`| Doğrulanmış Model Tahmini (Verified) | ${totalVerified} |`);
  lines.push(`| Doğrulayıcı Tarafından Reddedilen İddia (Alıntısız / Şema Dışı) | ${totalRejected} |`);
  lines.push(`| Yakalanan (TP) | ${totalTP} |`);
  lines.push(`| Yanlış Alarm (FP) | ${totalFP} |`);
  lines.push(`| Kaçırılan (FN) | ${totalFN} |`);
  lines.push(`| **Micro Precision** | **${pct(micro.precision)}** |`);
  lines.push(`| **Micro Recall** | **${pct(micro.recall)}** |`);
  lines.push(`| **Micro F1** | **${pct(micro.f1)}** |`);
  lines.push(`| Macro Precision / Recall / F1 | ${pct(macroP)} / ${pct(macroR)} / ${pct(macroF1)} |`);
  lines.push(`| Ortalama Belge Gecikmesi (Canlı Gemini) | ${avgLatencyMs} ms (toplam ${(totalLatencyMs / 1000).toFixed(1)} sn) |`);
  lines.push('');
  lines.push('---');
  lines.push('');
  lines.push('## 2. Belge Bazında Sonuçlar');
  lines.push('');
  lines.push(
    '| Belge | Dil | Altın | Doğrulanan | Reddedilen | TP | FP | FN | Precision | Recall | F1 | Risk Skoru | Belirsizlik | Gecikme (ms) |',
  );
  lines.push('|---|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---|---:|');
  for (const d of summaries) {
    const uncStr = d.isUncertain ? d.uncertaintyCodes.join(', ') : 'Hayır';
    lines.push(
      `| \`${d.docId}\` (${d.label}) | ${d.language.toUpperCase()} | ${d.goldCount} | ${d.verifiedCount} | ${d.rejectedCount} | ${d.tp} | ${d.fp} | ${d.fn} | ${pct(d.precision)} | ${pct(d.recall)} | ${pct(d.f1)} | ${d.riskScore} (${d.riskLevel}) | ${uncStr} | ${d.latencyMs} |`,
    );
  }
  lines.push('');
  lines.push('---');
  lines.push('');
  lines.push('## 3. Kategori Bazında Performans');
  lines.push('');
  lines.push('| Kategori | Türkçe Adı | Altın | Tahmin | TP | FP | FN | Precision | Recall | F1 |');
  lines.push('|---|---|---:|---:|---:|---:|---:|---:|---:|---:|');
  for (const cat of CLAUSE_CATEGORIES) {
    const st = catStats.get(cat)!;
    const prf = computePRF(st.tp, st.fp, st.fn);
    const pStr = st.tp + st.fp > 0 ? pct(prf.precision) : '—';
    const rStr = st.tp + st.fn > 0 ? pct(prf.recall) : '—';
    const fStr = st.tp + st.fp + st.fn > 0 ? pct(prf.f1) : '—';
    lines.push(
      `| \`${cat}\` | ${CATEGORY_LABELS_TR[cat]} | ${st.gold} | ${st.pred} | ${st.tp} | ${st.fp} | ${st.fn} | ${pStr} | ${rStr} | ${fStr} |`,
    );
  }
  lines.push('');
  lines.push('---');
  lines.push('');
  lines.push('## 4. Deterministik Doğrulayıcı Tarafından Reddedilen İddialar (Halüsinasyon / Birebir Alıntı Koruması)');
  lines.push('');
  const allRejected = summaries.flatMap((d) =>
    d.rejectedClaims.map((r) => ({ docId: d.docId, ...r })),
  );
  if (allRejected.length === 0) {
    lines.push(
      'Canlı çalıştırmada tüm model alıntıları görünür metin içinde birebir doğrulandı (0 reddedilen iddia). Birebir alıntı reddi deterministik olarak `tests/validate.test.ts` ve `SECURITY.md` stres testlerinde ayrıca doğrulanmıştır.',
    );
  } else {
    lines.push(
      `Toplam **${allRejected.length}** model iddiası deterministik \`validateLlmResponse\` kapısı tarafından elendi ve risk skoruna katılmadı:`,
    );
    lines.push('');
    lines.push('| Belge | Kategori | Ret Nedeni | Ham Alıntı (Kısaltılmış) |');
    lines.push('|---|---|---|---|');
    for (const r of allRejected.slice(0, 20)) {
      lines.push(`| \`${r.docId}\` | \`${r.rawCategory}\` | \`${r.reason}\` | "${clip(r.rawQuote, 110)}" |`);
    }
    if (allRejected.length > 20) {
      lines.push(`| … | … | … | *(+${allRejected.length - 20} kayıt daha — bkz. \`eval/eval-results.json\`)* |`);
    }
  }
  lines.push('');
  lines.push('---');
  lines.push('');
  lines.push('## 5. Dürüst Hata Analizi (Kaçırılan Maddeler ve Yanlış Alarmlar)');
  lines.push('');
  lines.push('### 5.1 Kaçırılan Altın Maddeler (False Negatives — Örnekler ve Nedenleri)');
  lines.push('');
  const allMissed = summaries.flatMap((d) => d.missedGold.map((m) => ({ docId: d.docId, ...m })));
  if (allMissed.length === 0) {
    lines.push('Kaçırılan altın madde yok (FN = 0).');
  } else {
    const fnCatMismatch = allMissed.filter((m) => m.likelyReason.startsWith('Kategori farkı')).length;
    const fnLowOverlap = allMissed.filter((m) => m.likelyReason.startsWith('Kısmi çakışma')).length;
    const fnRejected = allMissed.filter((m) => m.likelyReason.startsWith('Doğrulayıcı reddi')).length;
    const fnOmitted = allMissed.length - fnCatMismatch - fnLowOverlap - fnRejected;
    lines.push(
      `Toplam **${allMissed.length} FN** dağılımı: **${fnCatMismatch}** kategori sınır farkı, **${fnLowOverlap}** <%50 çakışma, **${fnRejected}** doğrulayıcı reddi, **${fnOmitted}** modelin atladığı madde.`,
    );
    lines.push('');
    lines.push('| Belge | Altın ID | Kategori | Paragraf | Alıntı (Özet) | Neden |');
    lines.push('|---|---|---|---|---|---|');
    for (const m of allMissed.slice(0, 15)) {
      lines.push(
        `| \`${m.docId}\` | ${m.goldId} | \`${m.category}\` | ${m.para_id} | "${clip(m.quote, 95)}" | ${m.likelyReason} |`,
      );
    }
  }
  lines.push('');
  lines.push('### 5.2 Yanlış Alarmlar (False Positives — Örnekler ve Nedenleri)');
  lines.push('');
  const allFPs = summaries.flatMap((d) => d.falsePositives.map((f) => ({ docId: d.docId, ...f })));
  if (allFPs.length === 0) {
    lines.push('Yanlış alarm yok (FP = 0).');
  } else {
    const fpCatMismatch = allFPs.filter((f) => f.likelyReason.startsWith('Kategori farkı')).length;
    const fpSecondary = allFPs.filter((f) => f.likelyReason.startsWith('Ek/tali hüküm')).length;
    const fpOversensitive = allFPs.length - fpCatMismatch - fpSecondary;
    lines.push(
      `Toplam **${allFPs.length} FP** dağılımı: **${fpCatMismatch}** kategori sınır farkı (aynı metin, komşu kategori), **${fpSecondary}** aynı kategoride belgedeki ikincil/tekrar cümle, **${fpOversensitive}** aşırı hassas standart hüküm.`,
    );
    lines.push('');
    lines.push('| Belge | Tahmin ID | Kategori | Paragraf | Alıntı (Özet) | Neden |');
    lines.push('|---|---|---|---|---|---|');
    for (const f of allFPs.slice(0, 15)) {
      lines.push(
        `| \`${f.docId}\` | ${f.predId} | \`${f.category}\` | ${f.para_id} | "${clip(f.quote, 95)}" | ${f.likelyReason} |`,
      );
    }
  }
  lines.push('');
  lines.push('### 5.3 Kök Neden Gözlemleri ve İyileştirme Notları');
  lines.push('');
  lines.push(
    '1. **Çok parçalı (multi-chunk) uzun sözleşmelerde tekrar ve kategori sınırı:** 3–4 parçaya bölünen 38K–45K karakterlik sözleşmelerde (Spotify US/EG-AR, GitHub, Wikimedia AR) model her parçada bağımsız çalıştığı için aynı hukuki temanın özet paragrafını ve esas fıkrasını ayrı ayrı işaretleyebilmekte; bu durum ek FP üretmektedir.',
  );
  lines.push(
    '2. **Kategori sınır geçişleri:** `UNILATERAL_CHANGE` ↔ `FEES_PENALTIES` (fiyat değişikliği), `CANCELLATION_DIFFICULTY` ↔ `AUTO_RENEWAL` (deneme sonrası otomatik ücretlendirme + cayma kaybı) ve `ARBITRARY_TERMINATION` ↔ `LIABILITY_LIMITATION` (fesih sonrası sorumluluk/iade reddi) sınırlarında model ile insan etiketleyici arasında örtüşen metinlerde kategori farklılığı oluşabilmektedir.',
  );
  lines.push(
    '3. **Kesilme (truncation) şeffaflığı:** 45.000 karakter görünür metin sınırını aşan belgelerde (`01-spotify-us-en`, `03-github-tos-en`) eklenti otomatik olarak `TEXT_TRUNCATED` belirsizlik kartını açarak kullanıcıyı son bölümlerin eksik olabileceği konusunda uyarır.',
  );
  lines.push(
    '4. **Arapça ve Türkçe desteği:** Model, İngilizce dışındaki Türkçe (Getir, Netflix TR) ve Arapça (Spotify EG-AR, Wikimedia AR) sözleşmelerde orijinal dilde birebir alıntı çıkarıp Türkçe açıklama üretebilmekte ve deterministik alıntı doğrulamasından yüksek oranda geçmektedir.',
  );
  lines.push('');

  fs.writeFileSync(path.resolve('eval/REPORT.md'), lines.join('\n'), 'utf8');
  console.log(`\nWrote eval/REPORT.md and eval/eval-results.json`);
  console.log(
    `HEADLINE: TP=${totalTP}, FP=${totalFP}, FN=${totalFN} | Micro P=${pct(micro.precision)} R=${pct(micro.recall)} F1=${pct(micro.f1)} | Rejected=${totalRejected} | AvgLatency=${avgLatencyMs}ms`,
  );
}

void main();
