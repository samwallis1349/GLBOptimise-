# Project Guidelines & Memory

## Affiliate Programs
- **Tripo 3D**: The project owner is registered as an affiliate for Tripo 3D.
  - Configuration file: `src/shared/config/affiliates.js` (`TRIPO_AFFILIATE_URL`).
  - Partner touchpoints: Integrated into `src/shared/components/ToolNews.js` (partner card) and related promotional components.
  - Always use `TRIPO_AFFILIATE_URL` from `src/shared/config/affiliates.js` for any Tripo links.

## Isometric Map Packs (`/shop` → Maps)
- **Map pack tiers & pricing**: support **1, 2, or 4 maps** produced **one after the other** sequentially when asked, priced at **£3 (1 map)**, **£5 (2 maps)**, and **£7 (4 maps)** (defaulting to **4 maps / £7** when no count is specified).
- **Edgeless full-bleed maps**: fill the entire canvas edge-to-edge with continuous terrain, roads, walls, trees, or water — never floating island cut-outs, empty margins, or white borders.
- **Always widescreen (16:9) & balanced first-map density**: always generate widescreen 16:9 maps (e.g. `1536×864`, `1920×1080`, `2048×1152`) across a larger map area, keeping the **same clean, breathable density as the first maps** — fewer houses, well-spaced varied buildings (`~8–12`) separated by generous roads, plazas, gardens, courtyards, trees, and waterways (never overcrowded wall-to-wall rooftops).
- **Strict 30° true isometric camera lock** (`28°–32°`, 2:1 ground diamonds, 45° rotation, orthographic, tall visible vertical side walls, never top-down).
- **Animation-ready defaults**: every doorway/opening is pure black `#000000`, all lights/lamps/lanterns/neon/windows are turned off initially (`lights off for animation`), and every product listing states **"Ready to animate — dark doorways, lights off for animation"**.
- **Storefront covers**: generate luxury dark collector-edition Excite-style product covers (`1536×1024`) via OpenAI `gpt-image-2.5-sunburst` showcasing all 4 real maps in framed panels with a clean opaque watermark-free bottom feature bar (`30° TRUE ISOMETRIC · READY TO ANIMATE · DARK DOORWAYS · LIGHTS OFF · COMMERCIAL LICENCE`).
