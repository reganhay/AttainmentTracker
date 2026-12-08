import './styles.css';
import { PRIVACY_NOTICE } from './privacy.js';

export const APP_VERSION = __APP_VERSION__;

function render(root) {
  root.innerHTML = `
    <header class="app-header">
      <h1>Attainment Tracker Dashboard</h1>
      <span class="version">v${APP_VERSION}</span>
    </header>
    <main>
      <p class="privacy-notice" role="note" data-testid="privacy-notice">
        <strong>Data protection:</strong> ${PRIVACY_NOTICE}
      </p>
      <section class="placeholder" data-testid="placeholder">
        <h2>Coming next</h2>
        <p>Stage 1 will add opening an attainment-log workbook and choosing which sheets to include.</p>
      </section>
    </main>
  `;
}

render(document.getElementById('app'));
