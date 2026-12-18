import {
  CATEGORY_LABELS_TR,
  SEVERITY_LABELS_TR,
  type AnalysisReport,
  type VerifiedClause,
} from '../core/types.js';

export type ActiveTab = 'clauses' | 'rejected' | 'security';

function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  className?: string,
  text?: string,
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

function clearNode(node: HTMLElement): void {
  while (node.firstChild) {
    node.removeChild(node.firstChild);
  }
}

/**
 * Renders the full Side Panel report strictly via DOM nodes & textContent (zero innerHTML).
 */
export function renderReport(
  container: HTMLElement,
  report: AnalysisReport,
  activeTab: ActiveTab,
  onSelectTab: (tab: ActiveTab) => void,
  onHighlightClause: (clause: VerifiedClause) => void,
): void {
  clearNode(container);

  // 1. Page detection strip
  const detCard = el('section', 'card detection-strip');
  detCard.setAttribute('data-cy', 'detection-banner');

  const titleEl = el('span', 'detection-title', report.title || report.url || 'Geçerli Sayfa');
  titleEl.title = report.url;
  detCard.appendChild(titleEl);

  const badges = el('div');
  badges.style.display = 'flex';
  badges.style.gap = '4px';

  const langBadge = el('span', 'pill', `Dil: ${report.detection.detectedLanguage.toUpperCase()}`);
  badges.appendChild(langBadge);

  const pageTypeText = report.detection.isLikelyLegalPage ? 'Sözleşme Algılandı' : 'Manuel Tarama';
  const typeBadge = el('span', 'pill', pageTypeText);
  badges.appendChild(typeBadge);

  detCard.appendChild(badges);
  container.appendChild(detCard);

  // 2. Deterministic Risk Score Card
  const riskCard = el('section', 'card risk-card');
  riskCard.setAttribute('data-cy', 'risk-card');

  const scoreCircle = el('div', `score-circle level-${report.risk.level}`, String(report.risk.score));
  scoreCircle.setAttribute('data-cy', 'risk-score');
  riskCard.appendChild(scoreCircle);

  const riskMeta = el('div', 'risk-meta');
  const riskHeading = el('h2');
  const levelPill = el('span', `pill pill-${report.risk.level}`, report.risk.levelLabelTr);
  levelPill.setAttribute('data-cy', 'risk-level');
  riskHeading.appendChild(el('span', undefined, 'Risk Skoru '));
  riskHeading.appendChild(levelPill);
  riskMeta.appendChild(riskHeading);

  const statsText = `${report.validation.verifiedClauses.length} doğrulanmış madde · ${report.validation.rejectedClaims.length} reddedilen iddia · ${report.latencyMs} ms`;
  riskMeta.appendChild(el('p', 'risk-stats', statsText));
  riskMeta.appendChild(
    el(
      'p',
      'risk-stats',
      `Model: ${report.model} (temp=0) · Skor deterministiktir (LLM üretmez).`,
    ),
  );

  riskCard.appendChild(riskMeta);
  container.appendChild(riskCard);

  // 3. Honest Uncertainty Card ("Emin Değilim")
  if (report.uncertainty.isUncertain) {
    const uncCard = el('section', 'uncertainty-card');
    uncCard.setAttribute('data-cy', 'uncertainty-card');
    uncCard.appendChild(el('h3', undefined, 'Emin Değilim — Güvenilirlik Uyarısı'));

    const ul = el('ul', 'uncertainty-list');
    for (const reason of report.uncertainty.reasons) {
      const li = el('li', undefined, reason.message_tr);
      li.setAttribute('data-cy', `uncertainty-${reason.code}`);
      ul.appendChild(li);
    }
    uncCard.appendChild(ul);
    container.appendChild(uncCard);
  }

  // 4. Tabs
  const tabs = el('div', 'tabs');
  tabs.setAttribute('role', 'tablist');

  const tabSpecs: Array<{ id: ActiveTab; label: string; cy: string }> = [
    {
      id: 'clauses',
      label: `Maddeler (${report.validation.verifiedClauses.length})`,
      cy: 'tab-clauses',
    },
    {
      id: 'rejected',
      label: `Doğrulanamadı (${report.validation.rejectedClaims.length})`,
      cy: 'tab-rejected',
    },
    {
      id: 'security',
      label: `Güvenlik (${report.hiddenSnippets.length})`,
      cy: 'tab-security',
    },
  ];

  for (const spec of tabSpecs) {
    const btn = el('button', `tab-btn${activeTab === spec.id ? ' active' : ''}`, spec.label);
    btn.type = 'button';
    btn.setAttribute('role', 'tab');
    btn.setAttribute('aria-selected', String(activeTab === spec.id));
    btn.setAttribute('data-cy', spec.cy);
    btn.addEventListener('click', () => onSelectTab(spec.id));
    tabs.appendChild(btn);
  }
  container.appendChild(tabs);

  // 5. Tab Content
  const listWrap = el('section', 'clause-list');
  listWrap.setAttribute('data-cy', `panel-${activeTab}`);

  if (activeTab === 'clauses') {
    if (report.validation.verifiedClauses.length === 0) {
      const empty = el('div', 'card');
      empty.appendChild(
        el(
          'p',
          'empty-desc',
          'Doğrulanmış riskli madde bulunamadı. (Tüm iddialar görünür metinde birebir alıntı gerektirir.)',
        ),
      );
      listWrap.appendChild(empty);
    } else {
      for (const clause of report.validation.verifiedClauses) {
        const card = el('article', 'clause-card');
        card.setAttribute('data-cy', 'verified-clause');

        const head = el('div', 'clause-head');
        head.appendChild(
          el('span', 'clause-title', CATEGORY_LABELS_TR[clause.category] ?? clause.category),
        );
        const sevPill = el(
          'span',
          `pill pill-${clause.severity}`,
          SEVERITY_LABELS_TR[clause.severity] ?? clause.severity,
        );
        head.appendChild(sevPill);
        card.appendChild(head);

        const quote = el('blockquote', 'quote-box', `"${clause.quote}"`);
        quote.setAttribute('dir', 'auto');
        card.appendChild(quote);

        card.appendChild(el('p', 'explanation-text', clause.explanation_tr));

        const foot = el('div', 'clause-foot');
        const metaText = `${clause.para_id} · Güven: ${Math.round(clause.confidence * 100)}%`;
        foot.appendChild(el('span', 'mono', metaText));

        const hlBtn = el('button', 'highlight-btn', 'Sayfada Göster');
        hlBtn.type = 'button';
        hlBtn.setAttribute('data-cy', 'highlight-btn');
        hlBtn.addEventListener('click', () => onHighlightClause(clause));
        foot.appendChild(hlBtn);

        card.appendChild(foot);
        listWrap.appendChild(card);
      }
    }
  } else if (activeTab === 'rejected') {
    if (report.validation.rejectedClaims.length === 0) {
      const empty = el('div', 'card');
      empty.appendChild(
        el('p', 'empty-desc', 'Reddedilen veya doğrulanamayan model iddiası yok.'),
      );
      listWrap.appendChild(empty);
    } else {
      for (const claim of report.validation.rejectedClaims) {
        const card = el('article', 'clause-card');
        card.setAttribute('data-cy', 'rejected-claim');

        const head = el('div', 'clause-head');
        head.appendChild(el('span', 'clause-title', claim.rawCategory || 'Bilinmeyen Kategori'));
        head.appendChild(el('span', 'pill pill-high', claim.reason));
        card.appendChild(head);

        if (claim.rawQuote) {
          const q = el('blockquote', 'quote-box', claim.rawQuote);
          q.setAttribute('dir', 'auto');
          card.appendChild(q);
        }
        card.appendChild(el('p', 'explanation-text', claim.detail));
        listWrap.appendChild(card);
      }
    }
  } else {
    const secCard = el('div', 'card security-box');
    secCard.setAttribute('data-cy', 'security-summary');
    const injStatus = report.injection.suspected
      ? `Uyarı: ${report.injection.signals.length} enjeksiyon/gizli kanal sinyali saptandı`
      : 'Temiz: Prompt injection sinyali saptanmadı';
    secCard.appendChild(el('strong', undefined, injStatus));
    secCard.appendChild(
      el(
        'p',
        'empty-desc',
        'Gizli DOM düğümleri (display:none, opacity:0, aria-hidden, aynı renk, ekran dışı, yorumlar) ayrı kanala ayrılır ve LLM’e ASLA gönderilmez.',
      ),
    );
    secCard.appendChild(
      el(
        'p',
        'mono',
        `Görünür karakter: ${report.extractionStats.visibleChars} · Gizli parça: ${report.hiddenSnippets.length}`,
      ),
    );
    listWrap.appendChild(secCard);

    for (const signal of report.injection.visibleInjectionSignals) {
      const card = el('article', 'clause-card');
      card.setAttribute('data-cy', 'visible-injection-signal');
      card.appendChild(el('span', 'pill pill-high', signal));
      card.appendChild(
        el(
          'p',
          'explanation-text',
          'Görünür metin içinde talimat enjeksiyonu kalıbı algılandı; sistem veriyi talimat olarak çalıştırmadı.',
        ),
      );
      listWrap.appendChild(card);
    }

    for (const snippet of report.hiddenSnippets) {
      const card = el('article', 'clause-card');
      card.setAttribute('data-cy', 'hidden-snippet');
      const head = el('div', 'clause-head');
      head.appendChild(el('span', 'mono', `<${snippet.tagName}> (${snippet.id})`));
      head.appendChild(el('span', 'pill pill-med', snippet.reason));
      card.appendChild(head);
      card.appendChild(el('blockquote', 'quote-box mono', snippet.snippet));
      listWrap.appendChild(card);
    }
  }

  container.appendChild(listWrap);
}
