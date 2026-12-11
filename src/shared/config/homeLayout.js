/**
 * The homepage tool grid, grouped by category (31 Oct, user: "have a title for each category of tools"): one titled
 * section per CATEGORIES entry, in that order, and a full-width advert banner after every 6 tools - always at the end
 * of a row of cards, never splitting one. Shared by pages/home/HomePage.js (which draws it) and the worker's
 * /api/banner/slots (which lists the same banners), so the Showrunner's slots always match the page. No DOM here.
 */
import { CATEGORIES } from './tools.js';

export const ADVERT_EVERY = 6;

/** Per-tool slot nudges inside their category grid (positive = move down N slots). */
// 2 Dec 2026 (user: "order website tools on their runs!"): no nudges, the grid is pure run order. (Was
// 'image-to-vector': 2 from 1 Dec, "move vector forge down 2".)
export const GRID_SLOT_OFFSETS = {};

/** The homepage's "every tool" section: one list, most runs first, instead of a section per category. */
export const ALL_TOOLS_SECTION = { id: 'all', label: 'All tools · most runs first', icon: 'grid' };

/**
 * The homepage grid's sections (2 Dec 2026, user: "order website tools on their runs!"): every tool in one ranked
 * list, or just one category's tools when a category pill is picked. `tools` arrive ranked.
 */
/**
 * The top grid: the cards before the first advert banner (a 2-card feature row, then rows of 3: 8 cards).
 * TOP_GRID_EXTRAS take its first slots (they used to take the last), pushing the lowest-run tool there down to the next grid.
 * 4 Dec 2026 (user: "RetopoLab ... replace lowest runs top grid").
 */
export const TOP_GRID_SIZE = 8;
// 5 Dec 2026 (user: "move merger animator to 2nd tool"): GLB Builder, Merger & Animator right after RetopoLab
export const TOP_GRID_EXTRAS = ['retopolab', 'glb-builder'];
// 11 Dec 2026 (user: "post it on the site like other tools replace lowest run tool in top grid"):
// promoted into the final slot of the top grid, displacing the lowest-run tool there down to the next grid.
export const TOP_GRID_TAIL = ['character-equipment-animator'];

export function applyTopGridExtras(list, extras = TOP_GRID_EXTRAS, size = TOP_GRID_SIZE, tail = TOP_GRID_TAIL) {
  const skip = new Set([...extras, ...tail]);
  const out = list.filter((t) => !skip.has(t.id));
  const addHead = extras.map((id) => list.find((t) => t.id === id)).filter(Boolean);
  const addTail = tail.map((id) => list.find((t) => t.id === id)).filter(Boolean);
  // 4 Dec 2026 (user: "move retopo up to 1st tool"): the extras lead the top grid; the last run-ranked tool drops to
  // the next grid
  out.splice(0, 0, ...addHead);
  if (addTail.length) {
    const insertAt = Math.min(out.length, Math.max(addHead.length, size - addTail.length));
    out.splice(insertAt, 0, ...addTail);
  }
  return out;
}

export function homeSections(tools, categoryId = '') {
  if (!categoryId) return tools.length ? [{ category: ALL_TOOLS_SECTION, tools: applyTopGridExtras(applySlotOffsets(tools)) }] : [];
  return groupByCategory(tools).filter((g) => g.category.id === categoryId);
}

/** Apply GRID_SLOT_OFFSETS within a single ranked category list. */
export function applySlotOffsets(list, offsets = GRID_SLOT_OFFSETS) {
  const out = [...list];
  for (const [id, delta] of Object.entries(offsets)) {
    if (!delta) continue;
    const from = out.findIndex((t) => t.id === id);
    if (from < 0) continue;
    const to = Math.max(0, Math.min(out.length - 1, from + delta));
    if (to === from) continue;
    const [item] = out.splice(from, 1);
    out.splice(to, 0, item);
  }
  return out;
}

/** Group the (already ranked) tools by category, in CATEGORIES order; empty categories are left out. */
export function groupByCategory(tools) {
  return CATEGORIES
    .map((category) => ({ category, tools: applySlotOffsets(tools.filter((t) => t.category === category.id)) }))
    .filter((g) => g.tools.length);
}

/**
 * Card sizes in a section (12-column grid): the first section opens with a 2x1 wide feature card (8 wide, 1 tall) and one
 * card beside it, then rows of 3; later sections are rows of 3. A short last row stretches to fill the width.
 */
export function sectionSpans(count, { feature = false } = {}) {
  const spans = feature ? [{ cols: 8, rows: 1 }, { cols: 4, rows: 1 }].slice(0, count) : [];
  const rest = count - spans.length;
  const lastRow = rest % 3;
  for (let i = 0; i < rest; i += 1) spans.push({ cols: lastRow && i >= rest - lastRow ? 12 / lastRow : 4, rows: 1 });
  return spans;
}

/** Does card `i` of a section of `count` end a row? (First section opens with a 2x1 feature + 1 card pair, then rows of 3.) */
export const endsRow = (i, count, feature = false) => (feature ? i % 3 === 1 : i % 3 === 2) || i === count - 1;

/**
 * Where the advert banners go: [{ group, index }] = after card `index` of section `group`. One once 6 tools have
 * passed since the last, at the next row end; never after the very last tool.
 */
export function advertPlaces(groupSizes) {
  const total = groupSizes.reduce((a, b) => a + b, 0);
  const places = [];
  let seen = 0;
  let since = 0;
  groupSizes.forEach((count, group) => {
    for (let index = 0; index < count; index += 1) {
      seen += 1;
      since += 1;
      if (since >= ADVERT_EVERY && endsRow(index, count, group === 0) && seen < total) {
        places.push({ group, index, afterTools: seen });
        since = 0;
      }
    }
  });
  return places;
}

/** The banner's site name: 'advert', then 'advert-2', 'advert-3'... */
export const advertName = (k) => (k ? `advert-${k + 1}` : 'advert');
