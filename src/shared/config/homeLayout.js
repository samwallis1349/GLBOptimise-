/**
 * The homepage tool grid, grouped by category (31 Oct, user: "have a title for each category of tools"): one titled
 * section per CATEGORIES entry, in that order, and a full-width advert banner after every 6 tools - always at the end
 * of a row of cards, never splitting one. Shared by pages/home/HomePage.js (which draws it) and the worker's
 * /api/banner/slots (which lists the same banners), so the Showrunner's slots always match the page. No DOM here.
 */
import { CATEGORIES, NEW_TOOLS_ORDER, POPULARITY_ORDER, VIEWS_ORDER } from './tools.js';

export const ADVERT_EVERY = 6;

/** Per-tool slot nudges inside their category grid (positive = move down N slots). */
export const GRID_SLOT_OFFSETS = {};

/**
 * The 3 tool grids (21 Dec 2026):
 * 1. Most used tools (ranked by live runs descending)
 * 2. New tools (latest releases added to Asset Bench)
 * 3. Top views down (all remaining tools ranked by live views/opens descending)
 */
export const MOST_USED_GRID_SIZE = 8;
export const NEW_TOOLS_GRID_SIZE = 6;

export const HOME_GRID_SECTIONS = [
  { id: 'most-used', label: 'Most used tools', icon: 'zap', blurb: 'Most-run tools on the bench right now.' },
  { id: 'new-tools', label: 'New tools', icon: 'sparkles', blurb: 'Latest tools added to Asset Bench.' },
  { id: 'top-views', label: 'Top views', icon: 'eye', blurb: 'More tools on the bench, ranked from most viewed down.' },
];

export const ALL_TOOLS_SECTION = HOME_GRID_SECTIONS[0];

export const TOP_GRID_SIZE = MOST_USED_GRID_SIZE;
export const TOP_GRID_EXTRAS = [];
export const TOP_GRID_TAIL = ['isometric-world-animator'];
export const TOP_GRID_PINNED = {};
/** Fixed places in the top grid, whatever the runs (30 Dec 2026, user: "put in top grid with the retarget and the builder"): third, behind those two. */
/** 1 Jan 2027 (user: "put in top grid in Gold box as new tool"): RigForge fourth. */
export const TOP_GRID_SLOTS = { 'character-equipment-animator': 2, rigforge: 3 };

/** Explicit position swaps across the 3 tool grids (persists even after live usage counts load). */
export const GRID_SWAPS = [
  ['line-studio', 'model-to-iso-sprites'],
];

/**
 * Temporary 48-hour Top Grid spotlight pins: { id, untilMs }.
 * While Date.now() < untilMs, the tool is pinned into Grid 1 (top grid) on both / and /tools;
 * after 48 hours it automatically expires into Grid 2 (New tools) / usage order.
 */
export const TOP_GRID_TIMED_PINS = [];

function rankByMetric(list, metricMap = {}, fallbackOrder = []) {
  const fallbackRank = new Map(fallbackOrder.map((id, idx) => [id, idx]));
  return list
    .map((tool, i) => ({ tool, i }))
    .sort((a, b) =>
      (Number(metricMap?.[b.tool.id]) || 0) - (Number(metricMap?.[a.tool.id]) || 0) ||
      (fallbackRank.get(a.tool.id) ?? 999) - (fallbackRank.get(b.tool.id) ?? 999) ||
      a.i - b.i,
    )
    .map(({ tool }) => tool);
}

/**
 * Splits `tools` into 3 non-overlapping grids:
 *  1. Most used tools (live runs descending, `mostUsedSize` cards)
 *  2. New tools (newest releases first via NEW_TOOLS_ORDER, `newToolsSize` cards)
 *  3. Top views (all remaining tools ranked by live views/opens descending)
 */
export function buildToolGrids(
  tools,
  {
    runs = {},
    views = {},
    mostUsedSize = MOST_USED_GRID_SIZE,
    newToolsSize = NEW_TOOLS_GRID_SIZE,
    now = Date.now(),
  } = {},
) {
  if (!tools?.length) return [];
  const usedIds = new Set();

  // Active 48h spotlight pins lead Grid 1 (top grid) until their expiry timestamp
  const timedPins = TOP_GRID_TIMED_PINS
    .filter((p) => p && p.id && now < p.untilMs)
    .map((p) => tools.find((t) => t.id === p.id))
    .filter(Boolean);
  for (const t of timedPins) usedIds.add(t.id);

  // Tail pins occupy the last slot(s) of Grid 1 (top grid)
  const tailPins = TOP_GRID_TAIL
    .map((id) => tools.find((t) => t.id === id))
    .filter((t) => t && !usedIds.has(t.id));
  for (const t of tailPins) usedIds.add(t.id);

  const slotPins = Object.entries(TOP_GRID_SLOTS)
    .map(([id, slot]) => ({ tool: tools.find((t) => t.id === id), slot }))
    .filter(({ tool }) => tool && !usedIds.has(tool.id));
  for (const { tool } of slotPins) usedIds.add(tool.id);

  // Grid 1: Most used tools (timed pins first, then live runs descending, then tail pins last)
  const rankedMostUsed = rankByMetric(
    tools.filter((t) => !usedIds.has(t.id)),
    runs,
    POPULARITY_ORDER,
  ).slice(0, Math.max(0, mostUsedSize - timedPins.length - tailPins.length - slotPins.length));
  for (const { tool, slot } of slotPins) rankedMostUsed.splice(slot, 0, tool);
  const mostUsed = [...timedPins, ...rankedMostUsed, ...tailPins];
  for (const t of mostUsed) usedIds.add(t.id);

  // Grid 2: New tools (newest first, excluding any already in Grid 1)
  const remainingAfterMostUsed = tools.filter((t) => !usedIds.has(t.id));
  const newTools = [];
  for (const id of NEW_TOOLS_ORDER) {
    if (newTools.length >= newToolsSize) break;
    const hit = remainingAfterMostUsed.find((t) => t.id === id);
    if (hit) {
      newTools.push(hit);
      usedIds.add(hit.id);
    }
  }
  // If fewer than newToolsSize matched NEW_TOOLS_ORDER, top up with isNew tools if any
  for (const t of remainingAfterMostUsed) {
    if (newTools.length >= newToolsSize) break;
    if (t.isNew && !usedIds.has(t.id)) {
      newTools.push(t);
      usedIds.add(t.id);
    }
  }

  // Grid 3: Top views down (all remaining tools by opens/views descending)
  const remainingForViews = tools.filter((t) => !usedIds.has(t.id));
  const topViews = rankByMetric(remainingForViews, views, VIEWS_ORDER);

  const sections = [
    { category: HOME_GRID_SECTIONS[0], tools: mostUsed },
    { category: HOME_GRID_SECTIONS[1], tools: newTools },
    { category: HOME_GRID_SECTIONS[2], tools: topViews },
  ].filter((g) => g.tools.length);

  for (const [idA, idB] of GRID_SWAPS) {
    let locA = null;
    let locB = null;
    sections.forEach((sec, gi) => {
      sec.tools.forEach((t, ti) => {
        if (t.id === idA) locA = { gi, ti, tool: t };
        else if (t.id === idB) locB = { gi, ti, tool: t };
      });
    });
    if (locA && locB) {
      sections[locA.gi].tools[locA.ti] = locB.tool;
      sections[locB.gi].tools[locB.ti] = locA.tool;
    }
  }

  return sections;
}

export function applyTopGridExtras(
  list,
  extras = TOP_GRID_EXTRAS,
  size = TOP_GRID_SIZE,
  tail = TOP_GRID_TAIL,
  pinned = TOP_GRID_PINNED,
) {
  const pinEntries = Object.entries(pinned ?? {})
    .filter(([id]) => list.some((t) => t.id === id))
    .sort((a, b) => a[1] - b[1]);
  const skip = new Set([...extras, ...tail, ...pinEntries.map(([id]) => id)]);
  const out = list.filter((t) => !skip.has(t.id));
  const addHead = extras.map((id) => list.find((t) => t.id === id)).filter(Boolean);
  const addTail = tail.map((id) => list.find((t) => t.id === id)).filter(Boolean);
  // 4 Dec 2026 (user: "move retopo up to 1st tool"): the extras lead the top grid; the last run-ranked tool drops to
  // the next grid
  out.splice(0, 0, ...addHead);
  for (const [id, idx] of pinEntries) {
    const item = list.find((t) => t.id === id);
    if (!item) continue;
    out.splice(Math.max(0, Math.min(out.length, idx)), 0, item);
  }
  if (addTail.length) {
    const insertAt = Math.min(out.length, Math.max(addHead.length, size - addTail.length));
    out.splice(insertAt, 0, ...addTail);
  }
  return out;
}

export function homeSections(tools, categoryId = '', opts = {}) {
  if (!categoryId) return buildToolGrids(tools, opts);
  return groupByCategory(tools)
    .filter((g) => g.category.id === categoryId)
    .map((g) => ({ ...g, tools: applyTopGridExtras(g.tools) }));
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
 * Rows of 3 take turns: even thirds, then a wide card on the left, then even, then one on the right (22 Dec 2026). The
 * number of cards in a row never changes, so endsRow() and the advert places stay true.
 */
export function sectionSpans(count, { feature = false } = {}) {
  const spans = feature ? [{ cols: 8, rows: 1 }, { cols: 4, rows: 1 }].slice(0, count) : [];
  const rest = count - spans.length;
  const lastRow = rest % 3;
  const shapes = [[4, 4, 4], [6, 3, 3], [4, 4, 4], [3, 3, 6]];
  const shift = feature ? 0 : 1;
  for (let i = 0; i < rest; i += 1) {
    const inLastRow = lastRow && i >= rest - lastRow;
    spans.push({ cols: inLastRow ? 12 / lastRow : shapes[(Math.floor(i / 3) + shift) % shapes.length][i % 3], rows: 1 });
  }
  return spans;
}

/**
 * The same cards on a 24-column grid (screens 2400px and up): rows pair up side by side, and an odd last row doubles
 * so it still reaches the edge.
 */
export function wideSpans(spans) {
  const rows = [[]];
  let used = 0;
  spans.forEach(({ cols }, i) => {
    if (used >= 12) { rows.push([]); used = 0; }
    rows.at(-1).push(i);
    used += cols;
  });
  const doubled = new Set(rows.length % 2 ? rows.at(-1) : []);
  return spans.map(({ cols }, i) => (doubled.has(i) ? cols * 2 : cols));
}

/**
 * Column spans on the 24-column grid for a section led by the tall panel (BentoCard.js layoutSpans): the panel takes
 * 8 columns over two rows, up to 8 cards fill the 16 beside it, the rest run six to a row. Every row reaches the edge.
 */
export function wideFeatureSpans(count) {
  const fill = (n, width) => Array.from({ length: n }, (_, i) => Math.floor(width / n) + (i < width % n ? 1 : 0));
  const rest = Math.max(0, count - 1);
  const beside = Math.min(rest, 8);
  const top = beside > 4 ? 4 : Math.ceil(beside / 2);
  const spans = [beside ? 8 : 24, ...fill(top, 16), ...fill(beside - top, 16)];
  for (let left = rest - beside; left > 0; left -= 6) spans.push(...fill(Math.min(6, left), 24));
  return spans.slice(0, count);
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
