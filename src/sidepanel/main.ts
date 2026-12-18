import type { AnalysisReport, VerifiedClause } from '../core/types.js';
import { renderReport, type ActiveTab } from './render.js';

let currentReport: AnalysisReport | null = null;
let activeTab: ActiveTab = 'clauses';

const scanBtn = document.getElementById('scan-btn') as HTMLButtonElement;
const optionsBtn = document.getElementById('open-options-btn') as HTMLButtonElement;
const warnOptionsBtn = document.getElementById('warn-options-btn') as HTMLButtonElement;
const apiKeyWarning = document.getElementById('api-key-warning') as HTMLElement;
const manualToggleBtn = document.getElementById('manual-toggle-btn') as HTMLButtonElement;
const manualBox = document.getElementById('manual-box') as HTMLElement;
const manualInput = document.getElementById('manual-input') as HTMLTextAreaElement;
const manualAnalyzeBtn = document.getElementById('manual-analyze-btn') as HTMLButtonElement;
const statusBar = document.getElementById('status-bar') as HTMLElement;
const errorBox = document.getElementById('error-box') as HTMLElement;
const reportRoot = document.getElementById('report-root') as HTMLElement;

interface RuntimeResponse {
  ok?: boolean;
  hasApiKey?: boolean;
  lastReport?: AnalysisReport | null;
  report?: AnalysisReport;
  matched?: boolean;
  error?: string;
}

async function sendRuntimeMessage(payload: Record<string, unknown>): Promise<RuntimeResponse> {
  if (typeof chrome === 'undefined' || !chrome.runtime?.sendMessage) {
    throw new Error('Chrome uzantı çalışma ortamı bulunamadı.');
  }
  return (await chrome.runtime.sendMessage(payload)) as RuntimeResponse;
}

function setStatus(msg: string | null): void {
  if (!msg) {
    statusBar.classList.add('hidden');
    statusBar.textContent = '';
    return;
  }
  statusBar.textContent = msg;
  statusBar.classList.remove('hidden');
}

function setError(msg: string | null): void {
  if (!msg) {
    errorBox.classList.add('hidden');
    errorBox.textContent = '';
    return;
  }
  errorBox.textContent = msg;
  errorBox.classList.remove('hidden');
}

function openOptions(): void {
  if (typeof chrome !== 'undefined' && chrome.runtime?.openOptionsPage) {
    chrome.runtime.openOptionsPage();
  } else {
    window.open('./options.html', '_blank', 'noopener');
  }
}

function drawReport(): void {
  if (!currentReport) return;
  renderReport(
    reportRoot,
    currentReport,
    activeTab,
    (tab) => {
      activeTab = tab;
      drawReport();
    },
    async (clause: VerifiedClause) => {
      setError(null);
      try {
        const res = await sendRuntimeMessage({
          type: 'FAKH_HIGHLIGHT_CLAUSE',
          quote: clause.quote,
          para_id: clause.para_id,
        });
        if (!res.ok || !res.matched) {
          setStatus(`Alıntı sayfada otomatik vurgulanamadı (${clause.para_id}).`);
        } else {
          setStatus(`Sayfada vurgulandı: ${clause.para_id}`);
        }
      } catch (err) {
        setError(err instanceof Error ? err.message : String(err));
      }
    },
  );
}

async function runActiveTabScan(): Promise<void> {
  setError(null);
  setStatus('Sayfa metni çıkarılıyor (gizli düğümler ayrıştırılıyor) ve analiz ediliyor...');
  scanBtn.disabled = true;
  manualAnalyzeBtn.disabled = true;

  try {
    const res = await sendRuntimeMessage({ type: 'FAKH_ANALYZE_ACTIVE_TAB' });
    if (!res.ok || !res.report) {
      throw new Error(res.error ?? 'Analiz tamamlanamadı.');
    }
    currentReport = res.report;
    activeTab = 'clauses';
    apiKeyWarning.classList.add('hidden');
    setStatus(null);
    drawReport();
  } catch (err) {
    setStatus(null);
    setError(err instanceof Error ? err.message : String(err));
  } finally {
    scanBtn.disabled = false;
    manualAnalyzeBtn.disabled = false;
  }
}

async function runManualScan(): Promise<void> {
  const text = manualInput.value.trim();
  if (!text) {
    setError('Lütfen analiz etmek için sözleşme metni yapıştırın.');
    return;
  }
  setError(null);
  setStatus('Yapıştırılan metin analiz ediliyor...');
  scanBtn.disabled = true;
  manualAnalyzeBtn.disabled = true;

  try {
    const res = await sendRuntimeMessage({
      type: 'FAKH_ANALYZE_MANUAL_TEXT',
      text,
      title: 'Manuel Yapıştırılan Sözleşme Metni',
      url: 'manual://pasted-text',
    });
    if (!res.ok || !res.report) {
      throw new Error(res.error ?? 'Analiz tamamlanamadı.');
    }
    currentReport = res.report;
    activeTab = 'clauses';
    manualBox.classList.add('hidden');
    setStatus(null);
    drawReport();
  } catch (err) {
    setStatus(null);
    setError(err instanceof Error ? err.message : String(err));
  } finally {
    scanBtn.disabled = false;
    manualAnalyzeBtn.disabled = false;
  }
}

async function init(): Promise<void> {
  optionsBtn.addEventListener('click', openOptions);
  warnOptionsBtn.addEventListener('click', openOptions);
  scanBtn.addEventListener('click', () => {
    void runActiveTabScan();
  });
  manualToggleBtn.addEventListener('click', () => {
    manualBox.classList.toggle('hidden');
  });
  manualAnalyzeBtn.addEventListener('click', () => {
    void runManualScan();
  });

  try {
    const state = await sendRuntimeMessage({ type: 'FAKH_GET_STATE' });
    if (state.ok) {
      if (!state.hasApiKey) {
        apiKeyWarning.classList.remove('hidden');
      }
      if (state.lastReport) {
        currentReport = state.lastReport;
        drawReport();
      }
    }
  } catch {
    // Allow standalone preview or Cypress test initialization
  }
}

void init();
