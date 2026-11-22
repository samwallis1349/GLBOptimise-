import { formatRunCount } from '../../services/UsageService.js';
import { escapeHtml } from './ToolCard.js';

/** Small compact run count label for card bottom corners. */
export function runDataIllustrationHtml(toolId, runs = 0) {
  const n = Math.max(0, Math.floor(Number(runs) || 0));
  return `<span class="tool-runs-mini${n > 0 ? ' is-active' : ''}" data-runs-for="${escapeHtml(toolId)}" aria-label="${formatRunCount(n)}"><span class="tool-runs-card__value">${formatRunCount(n)}</span></span>`;
}
