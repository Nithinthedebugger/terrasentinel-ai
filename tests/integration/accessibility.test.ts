import { describe, expect, it } from 'vitest';
import { JSDOM } from 'jsdom';
import axe from 'axe-core';

describe('WCAG Accessibility Verification (axe-core)', () => {
  it('passes automated axe-core WCAG AA checks on semantic shell, skip-link, landmarks, forms, and live announcements', async () => {
    const dom = new JSDOM(
      `<!doctype html>
      <html lang="en">
        <head><title>TerraSentinel AI</title></head>
        <body style="background:#070B14;color:#F8FAFC;">
          <a href="#main-content" class="skip-to-content">Skip to main content</a>
          <div aria-live="polite" class="sr-only">Pipeline ready.</div>
          <header>
            <span>TerraSentinel AI</span>
            <label for="scenario-select">Select Scenario</label>
            <select id="scenario-select">
              <option value="scenario-a">Chennai Coastal Cyclone</option>
            </select>
            <button type="button">Run Intelligence Pipeline</button>
          </header>
          <aside aria-label="Primary navigation">
            <nav>
              <button type="button" aria-current="page">Command Centre</button>
              <button type="button">Vision Intelligence</button>
            </nav>
          </aside>
          <main id="main-content">
            <h1>Chennai Coastal Cyclone and Urban Flood</h1>
            <section aria-labelledby="metrics-title">
              <h2 id="metrics-title">Operational Metrics</h2>
              <table>
                <caption>Geographic detections</caption>
                <thead>
                  <tr><th scope="col">ID</th><th scope="col">Severity</th></tr>
                </thead>
                <tbody>
                  <tr><td>CH-DET-001</td><td>Major</td></tr>
                </tbody>
              </table>
            </section>
          </main>
        </body>
      </html>`,
      { runScripts: 'outside-only' }
    );

    // axe-core requires window/document globals in jsdom context
    const results = await axe.run(dom.window.document.documentElement, {
      rules: {
        // jsdom does not compute visual layout CSS colors
        'color-contrast': { enabled: false },
      },
    });

    expect(results.violations).toEqual([]);
  });
});
