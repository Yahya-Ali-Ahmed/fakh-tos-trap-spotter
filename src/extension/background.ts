import { extractFromPlainText } from '../core/extractText.js';
import { runAnalysisPipeline } from '../core/pipeline.js';
import type { ExtractionResult } from '../core/types.js';
import { getStoredApiKey, getStoredLastReport, setStoredLastReport } from './storage.js';

if (typeof chrome !== 'undefined' && chrome.sidePanel?.setPanelBehavior) {
  chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: true }).catch(() => {
    // Ignore on unsupported older Chromium shells
  });
}

async function getActiveTab(): Promise<chrome.tabs.Tab> {
  const tabs = await chrome.tabs.query({ active: true, currentWindow: true });
  const tab = tabs[0];
  if (!tab?.id) {
    throw new Error('Aktif tarayıcı sekmesi bulunamadı.');
  }
  return tab;
}

async function extractFromTab(tabId: number): Promise<ExtractionResult> {
  try {
    const res = (await chrome.tabs.sendMessage(tabId, { type: 'FAKH_EXTRACT_DOM' })) as {
      ok?: boolean;
      extraction?: ExtractionResult;
    };
    if (res?.ok && res.extraction) {
      return res.extraction;
    }
  } catch {
    // Content script may not have been injected on a pre-existing tab before extension install.
  }

  await chrome.scripting.executeScript({
    target: { tabId },
    files: ['content.js'],
  });

  const retry = (await chrome.tabs.sendMessage(tabId, { type: 'FAKH_EXTRACT_DOM' })) as {
    ok?: boolean;
    extraction?: ExtractionResult;
  };
  if (!retry?.ok || !retry.extraction) {
    throw new Error('Sayfa DOM içeriği okunamadı. chrome:// gibi korumalı sayfalarda uzantı çalışmaz.');
  }
  return retry.extraction;
}

if (typeof chrome !== 'undefined' && chrome.runtime?.onMessage) {
  chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
    if (!message || typeof message !== 'object') return false;

    if (message.type === 'FAKH_GET_STATE') {
      Promise.all([getStoredApiKey(), getStoredLastReport()])
        .then(([apiKey, lastReport]) => {
          sendResponse({ ok: true, hasApiKey: apiKey.length > 0, lastReport });
        })
        .catch((err: unknown) => {
          sendResponse({ ok: false, error: err instanceof Error ? err.message : String(err) });
        });
      return true;
    }

    if (message.type === 'FAKH_ANALYZE_ACTIVE_TAB') {
      (async () => {
        const apiKey = await getStoredApiKey();
        if (!apiKey) {
          throw new Error('Gemini API anahtarı bulunamadı. Önce Ayarlar sayfasından kendi anahtarınızı kaydedin.');
        }
        const tab = await getActiveTab();
        const extraction = await extractFromTab(tab.id!);
        const report = await runAnalysisPipeline({ extraction, apiKey });
        await setStoredLastReport(report);
        return report;
      })()
        .then((report) => sendResponse({ ok: true, report }))
        .catch((err: unknown) => {
          sendResponse({ ok: false, error: err instanceof Error ? err.message : String(err) });
        });
      return true;
    }

    if (message.type === 'FAKH_ANALYZE_MANUAL_TEXT') {
      (async () => {
        const apiKey = await getStoredApiKey();
        if (!apiKey) {
          throw new Error('Gemini API anahtarı bulunamadı. Önce Ayarlar sayfasından kendi anahtarınızı kaydedin.');
        }
        const rawText = typeof message.text === 'string' ? message.text : '';
        const url = typeof message.url === 'string' ? message.url : 'manual://pasted-text';
        const title = typeof message.title === 'string' ? message.title : 'Manuel Sözleşme Metni';
        const extraction = extractFromPlainText(rawText, { url, title });
        const report = await runAnalysisPipeline({ extraction, apiKey });
        await setStoredLastReport(report);
        return report;
      })()
        .then((report) => sendResponse({ ok: true, report }))
        .catch((err: unknown) => {
          sendResponse({ ok: false, error: err instanceof Error ? err.message : String(err) });
        });
      return true;
    }

    if (message.type === 'FAKH_HIGHLIGHT_CLAUSE') {
      (async () => {
        const tab = await getActiveTab();
        const quote = typeof message.quote === 'string' ? message.quote : '';
        const res = (await chrome.tabs.sendMessage(tab.id!, {
          type: 'FAKH_HIGHLIGHT_QUOTE',
          quote,
        })) as { ok?: boolean; matched?: boolean };
        return Boolean(res?.matched);
      })()
        .then((matched) => sendResponse({ ok: true, matched }))
        .catch((err: unknown) => {
          sendResponse({ ok: false, error: err instanceof Error ? err.message : String(err) });
        });
      return true;
    }

    return false;
  });
}
