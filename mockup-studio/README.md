# AssetBench Merch Studio

Self-contained interactive 3D & studio photography merchandise mockup card built for 2-slot and 3-slot embeds on `assetbench.co.uk`.

## Included Products
- **Heavyweight Tee** (`Ghost`, `Hanger`, `Flat`, `360° 3D`)
- **Heavy Fleece Hoodie** (`Ghost`, `Hanger`, `360° 3D`)
- **Studio Twill Cap** (`Studio`, `360° 3D`)
- **Heavy Canvas Tote** (`Studio`, `360° 3D`)
- **Ceramic Mug** (`360° 3D` with curvature-compensated 1:1 artwork wrap)
- **Tough Phone Case** (`360° 3D`)

## Quick Start

```bash
npm install
npm run dev
```

Open `http://localhost:3000`.

### Environment Variables (Optional)
Copy `.env.example` to `.env` and set `GEMINI_API_KEY` if you want to enable the AI Print-on-Demand listing generator endpoint (`/api/pod/generate-listing`). All 3D/photo mockups, artwork placement, swatch dyeing, and PNG snapshot exports work locally with zero API keys.

## Production Build

```bash
npm run build
NODE_ENV=production npm start
```

## Embedding on `assetbench.co.uk`
Append `?embed=1` to the URL for a flush, zero-padding 2-slot or 3-slot card embed:

```html
<iframe
  src="https://your-host.example/?embed=1"
  style="width:100%;height:760px;border:0;border-radius:16px;"
  loading="lazy"
  title="AssetBench Our Merchandise"
></iframe>
```

## Owner Upload Mode
Double-click the AssetBench logo or press `Ctrl+Shift+U` (`Cmd+Shift+U` on macOS) and enter the owner passcode to upload additional artwork or swap the brand logo locally.
