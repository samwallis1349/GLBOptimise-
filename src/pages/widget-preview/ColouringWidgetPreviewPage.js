/**
 * Localhost Card Preview (/colouring-widget):
 * Renders the 2-card ActionColouringWidget (--span-c: 8) inside the exact same
 * 12-column `.home-bento > .bento` grid used on the homepage, flanked by real
 * homepage BentoCard tiles (--span-c: 4) so the 2-card width and row height match
 * pixel-for-pixel.
 */
import { ActionColouringWidget } from '../../shared/components/ActionColouringWidget.js';
import { BentoCard } from '../../shared/components/BentoCard.js';
import { getToolById, getOrderedTools } from '../../shared/config/tools.js';
import { cachedUsageRuns, fetchUsageCounts } from '../../services/UsageService.js';

export function render(container) {
  container.innerHTML = '';

  const section = document.createElement('section');
  section.className = 'home-tools home-bento container';
  section.style.paddingTop = '22px';
  section.style.paddingBottom = '48px';

  const header = document.createElement('div');
  header.style.cssText = 'display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:12px;margin-bottom:16px;';
  header.innerHTML = `
    <div>
      <span style="display:inline-flex;align-items:center;gap:6px;padding:3px 10px;border-radius:999px;background:rgba(251,191,36,0.12);border:1px solid rgba(251,191,36,0.35);color:#fde68a;font-size:11px;font-weight:800;letter-spacing:0.08em;text-transform:uppercase;">Homepage Grid Scale · 2 Cards (8 / 12 Columns)</span>
      <h1 style="margin:8px 0 2px;font-size:24px;letter-spacing:-0.02em;color:#f8fafc;">Robot Lair Colouring Widget — Local Preview</h1>
      <p style="margin:0;font-size:13.5px;color:#94a3b8;">Sitting inside the exact homepage <code>.bento</code> grid alongside standard 1-card homepage tools.</p>
    </div>
    <div style="display:flex;align-items:center;gap:10px;">
      <a class="btn btn--secondary" href="/">← Back to Homepage</a>
      <a class="btn btn--secondary" href="/shop#vlt-colouring">Open Robot Lair →</a>
    </div>
  `;
  section.appendChild(header);

  const grid = document.createElement('div');
  grid.className = 'bento';

  const widget = ActionColouringWidget({ defaultColours: 5 });
  const runs = cachedUsageRuns();
  const ordered = getOrderedTools();

  // Companion 1-card tile beside our 2-card widget (prefer Line Studio / ColouringStudio)
  const companion = getToolById('line-studio') || ordered[0];
  const row2Tools = ['retopolab', 'glb-builder', 'image-to-vector']
    .map((id) => getToolById(id))
    .filter(Boolean);
  while (row2Tools.length < 3) {
    const next = ordered.find((t) => t.id !== companion?.id && !row2Tools.includes(t));
    if (!next) break;
    row2Tools.push(next);
  }

  const mountCards = (runMap) => {
    const cards = [widget];
    if (companion) {
      const c = BentoCard(companion, { runs: runMap[companion.id] ?? 0 });
      c.style.setProperty('--span-c', '4');
      c.style.setProperty('--span-r', '1');
      cards.push(c);
    }
    for (const tool of row2Tools) {
      const c = BentoCard(tool, { runs: runMap[tool.id] ?? 0 });
      c.style.setProperty('--span-c', '4');
      c.style.setProperty('--span-r', '1');
      cards.push(c);
    }
    grid.replaceChildren(...cards);
  };

  mountCards(runs);
  section.appendChild(grid);
  container.appendChild(section);

  fetchUsageCounts().then(() => {
    if (grid.isConnected) mountCards(cachedUsageRuns());
  }).catch(() => {});

  return () => {
    widget.dispose?.();
  };
}
