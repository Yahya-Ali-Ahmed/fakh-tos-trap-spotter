import type { AnalysisReport } from '../core/types.js';

const KEY_STORAGE = 'fakh_gemini_api_key';
const LAST_REPORT_STORAGE = 'fakh_last_report';

export async function getStoredApiKey(): Promise<string> {
  if (typeof chrome === 'undefined' || !chrome.storage?.local) return '';
  const result = await chrome.storage.local.get(KEY_STORAGE);
  const val = result[KEY_STORAGE];
  return typeof val === 'string' ? val.trim() : '';
}

export async function setStoredApiKey(apiKey: string): Promise<void> {
  if (typeof chrome === 'undefined' || !chrome.storage?.local) return;
  const cleaned = apiKey.trim();
  if (!cleaned) {
    await chrome.storage.local.remove(KEY_STORAGE);
    return;
  }
  await chrome.storage.local.set({ [KEY_STORAGE]: cleaned });
}

export async function getStoredLastReport(): Promise<AnalysisReport | null> {
  if (typeof chrome === 'undefined' || !chrome.storage?.local) return null;
  const result = await chrome.storage.local.get(LAST_REPORT_STORAGE);
  const val = result[LAST_REPORT_STORAGE];
  return val && typeof val === 'object' ? (val as AnalysisReport) : null;
}

export async function setStoredLastReport(report: AnalysisReport): Promise<void> {
  if (typeof chrome === 'undefined' || !chrome.storage?.local) return;
  await chrome.storage.local.set({ [LAST_REPORT_STORAGE]: report });
}
