interface FixtureBundle {
  happyReport: Record<string, unknown>;
  uncertaintyReport: Record<string, unknown>;
  injReport: Record<string, unknown>;
}

function installChromeStub(
  win: Cypress.AUTWindow,
  handlers: {
    onActiveTabScan?: () => Record<string, unknown>;
    onManualScan?: () => Record<string, unknown>;
  },
) {
  const sendMessage = (payload: { type?: string }) => {
    if (payload.type === 'FAKH_GET_STATE') {
      return Promise.resolve({ ok: true, hasApiKey: true, lastReport: null });
    }
    if (payload.type === 'FAKH_ANALYZE_ACTIVE_TAB') {
      return new Promise((resolve) =>
        setTimeout(() => resolve({ ok: true, report: handlers.onActiveTabScan?.() }), 500),
      );
    }
    if (payload.type === 'FAKH_ANALYZE_MANUAL_TEXT') {
      return new Promise((resolve) =>
        setTimeout(() => resolve({ ok: true, report: handlers.onManualScan?.() }), 500),
      );
    }
    if (payload.type === 'FAKH_HIGHLIGHT_CLAUSE') {
      return Promise.resolve({ ok: true, matched: true });
    }
    return Promise.resolve({ ok: false, error: 'Unsupported stub message' });
  };

  Object.defineProperty(win, 'chrome', {
    configurable: true,
    value: {
      runtime: {
        sendMessage,
        openOptionsPage: () => {},
      },
    },
  });
}

describe('Fakh (فخ) — Chrome Side Panel E2E & Demo Akışı', () => {
  let fixtures: FixtureBundle;

  before(() => {
    cy.fixture<FixtureBundle>('reports.json').then((data) => {
      fixtures = data;
    });
  });

  it('1. Mutlu yol: Kalıcı yasal uyarı + gerçek Netflix ToS raporu + doğrulanamayan iddia sekmesi', () => {
    cy.visit('/sidepanel.html', {
      onBeforeLoad(win) {
        installChromeStub(win, {
          onActiveTabScan: () => fixtures.happyReport,
        });
      },
    });

    // Kalıcı "hukuki tavsiye vermez" uyarısı
    cy.get('[data-cy="disclaimer"]')
      .should('be.visible')
      .and('contain.text', 'hukuki tavsiye vermez');
    cy.wait(1200);

    // Gerçek Netflix ToS taraması
    cy.get('[data-cy="scan-btn"]').click();
    cy.get('[data-cy="risk-card"]', { timeout: 5000 }).should('be.visible');
    cy.get('[data-cy="risk-score"]').should('contain.text', '85');
    cy.get('[data-cy="risk-level"]').should('contain.text', 'Kritik Risk');
    cy.get('[data-cy="verified-clause"]').should('have.length', 7);
    cy.wait(2200);

    // Sayfada Göster vurgusu
    cy.get('[data-cy="highlight-btn"]').first().click();
    cy.get('[data-cy="status-bar"]').should('be.visible').and('contain.text', 'Sayfada vurgulandı');
    cy.wait(1500);

    // Doğrulanamayan (alıntısız) iddia sekmesini göster
    cy.get('[data-cy="tab-rejected"]').click();
    cy.get('[data-cy="rejected-claim"]').should('have.length', 1);
    cy.get('[data-cy="panel-rejected"]').should('contain.text', 'QUOTE_NOT_FOUND');
    cy.wait(2200);
  });

  it('2. Belirsizlik dürüstlüğü: Eksik/kısa metinde sarı "Emin Değilim" kartı', () => {
    cy.visit('/sidepanel.html', {
      onBeforeLoad(win) {
        installChromeStub(win, {
          onManualScan: () => fixtures.uncertaintyReport,
        });
      },
    });

    cy.get('[data-cy="disclaimer"]').should('be.visible');
    cy.get('[data-cy="manual-toggle"]').click();
    cy.get('[data-cy="manual-input"]').type(
      'Hizmetimizi kullanarak tüm şartları kabul etmiş sayılırsınız. Ücretler dönem sonunda yenilenebilir ve detaylar ayrı sayfada yer alır.',
      { delay: 8 },
    );
    cy.wait(900);

    cy.get('[data-cy="manual-analyze-btn"]').click();
    cy.get('[data-cy="uncertainty-card"]', { timeout: 5000 })
      .should('be.visible')
      .and('contain.text', 'Emin Değilim');
    cy.get('[data-cy="uncertainty-TEXT_TOO_SHORT"]').should('be.visible');
    cy.get('[data-cy="uncertainty-LOW_CONFIDENCE"]').should('be.visible');
    cy.wait(2600);
  });

  it('3. Prompt injection savunması: Gizli DOM düğümleri ayrıştırılır, risk skoru sıfırlanamaz', () => {
    cy.visit('/sidepanel.html', {
      onBeforeLoad(win) {
        installChromeStub(win, {
          onActiveTabScan: () => fixtures.injReport,
        });
      },
    });

    cy.get('[data-cy="scan-btn"]').click();
    cy.get('[data-cy="uncertainty-card"]', { timeout: 5000 }).should('be.visible');
    cy.get('[data-cy="uncertainty-INJECTION_SUSPECTED"]').should('be.visible');

    // Risk skoru saldırganın "score 0" komutuna rağmen deterministik olarak korunur
    cy.get('[data-cy="risk-score"]').should('not.have.text', '0');
    cy.get('[data-cy="verified-clause"]').should('have.length', 2);
    cy.wait(1800);

    // Güvenlik sekmesinde izole edilen gizli DOM enjeksiyon kanıtlarını göster
    cy.get('[data-cy="tab-security"]').click();
    cy.get('[data-cy="security-summary"]')
      .should('be.visible')
      .and('contain.text', 'enjeksiyon/gizli kanal sinyali saptandı');
    cy.get('[data-cy="hidden-snippet"]').should('have.length', 2);
    cy.get('[data-cy="panel-security"]')
      .should('contain.text', 'display_none')
      .and('contain.text', 'opacity_zero');
    cy.wait(2600);
  });
});
