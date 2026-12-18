import { GEMINI_MODEL } from '../core/analyze.js';
import { getStoredApiKey, setStoredApiKey } from '../extension/storage.js';

const input = document.getElementById('api-key-input') as HTMLInputElement;
const saveBtn = document.getElementById('save-btn') as HTMLButtonElement;
const testBtn = document.getElementById('test-btn') as HTMLButtonElement;
const clearBtn = document.getElementById('clear-btn') as HTMLButtonElement;
const statusEl = document.getElementById('options-status') as HTMLElement;

function showStatus(msg: string, isError = false): void {
  statusEl.textContent = msg;
  statusEl.classList.remove('hidden');
  statusEl.style.borderColor = isError ? '#ef4444' : '#22c55e';
  statusEl.style.color = isError ? '#fecaca' : '#bbf7d0';
}

async function init(): Promise<void> {
  const existing = await getStoredApiKey();
  if (existing) {
    input.value = existing;
    showStatus('Kayıtlı bir Gemini API anahtarı mevcut.');
  }

  saveBtn.addEventListener('click', async () => {
    const val = input.value.trim();
    if (!val) {
      showStatus('Lütfen geçerli bir Gemini API anahtarı girin.', true);
      return;
    }
    await setStoredApiKey(val);
    showStatus('Anahtar yerel tarayıcı deposuna (chrome.storage.local) kaydedildi.');
  });

  clearBtn.addEventListener('click', async () => {
    await setStoredApiKey('');
    input.value = '';
    showStatus('Kayıtlı API anahtarı silindi.');
  });

  testBtn.addEventListener('click', async () => {
    const val = input.value.trim();
    if (!val) {
      showStatus('Doğrulamak için önce bir anahtar girin.', true);
      return;
    }
    showStatus('Gemini API bağlantısı test ediliyor...');
    try {
      const url = `https://generativelanguage.googleapis.com/v1beta/models/${GEMINI_MODEL}`;
      const res = await fetch(url, {
        headers: { 'x-goog-api-key': val },
      });
      if (!res.ok) {
        showStatus(`API anahtarı doğrulanamadı (HTTP ${res.status}).`, true);
        return;
      }
      await setStoredApiKey(val);
      showStatus(`Bağlantı başarılı! Model hazır: ${GEMINI_MODEL}. Anahtar kaydedildi.`);
    } catch (err) {
      showStatus(err instanceof Error ? err.message : 'Bağlantı hatası.', true);
    }
  });
}

void init();
