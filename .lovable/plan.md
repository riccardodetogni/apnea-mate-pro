# Fix: CARTO basemaps now require an API key

## What happened
On ~26 August 2026, CARTO started watermarking its free raster basemaps
(`basemaps.cartocdn.com`) with "API KEY REQUIRED" for everyone, without notice.
This is a provider change, not a bug in our code. The watermark appears on:

- `src/components/spots/SpotMap.tsx` — fullscreen Spots map (dark_all tiles)
- `src/components/spots/SpotMiniMap.tsx` — spot mini map (dark_all tiles)

(`SpotCreator.tsx` uses OpenStreetMap tiles and is unaffected.)

## Options

### Option A — Use the CARTO API key (keeps the exact current look)
You already added `CARTO_API_KEY` to the project secrets. Because the tile
requests are made from the browser, we need the same value exposed as a
client-side env var named `VITE_CARTO_API_KEY`. Then we append `?api_key=...`
to the two CARTO tile URLs.

- Pros: zero visual change, minimal code change
- Cons: the key is public in the browser (acceptable for CARTO basemaps)

### Option B — Switch to a free dark basemap that needs no key
Replace the CARTO layer with a keyless alternative, e.g.:
- **OpenFreeMap dark** (vector tiles, free, no key) — closest dark look,
  but requires adding MapLibre GL (Leaflet raster→vector switch, bigger change)
- **OpenStreetMap standard raster** — no key, but light theme, would clash
  with the app's dark design
- Pros: no account, no limits; Cons: visual change or extra dependency

## Recommendation
Option A: it's a two-line change and keeps the exact Dark Matter look users
already know. The free CARTO tier covers typical app traffic.

## Technical steps (Option A)
1. Add `VITE_CARTO_API_KEY` with the same value as `CARTO_API_KEY`
   (client-side env, safe to expose)
2. In `SpotMap.tsx` and `SpotMiniMap.tsx`, read `import.meta.env.VITE_CARTO_API_KEY`
   and append it to the CARTO tile URL as `?api_key=<key>`
3. Keep a fallback to the current URL when the env var is absent
4. Verify both maps render without the watermark
