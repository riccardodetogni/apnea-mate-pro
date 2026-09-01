# Fix: CARTO basemaps now require an API key

## What happened
On ~26 August 2026, CARTO started watermarking its free raster basemaps
(`basemaps.cartocdn.com`) with "API KEY REQUIRED" for everyone, without notice.
This is a provider change, not a bug in our code. The watermark appears on:

- `src/components/spots/SpotMap.tsx` — fullscreen Spots map (dark_all tiles)
- `src/components/spots/SpotMiniMap.tsx` — spot mini map (dark_all tiles)

(`SpotCreator.tsx` uses OpenStreetMap tiles and is unaffected.)

## Options

### Option A — Get a free CARTO API key (keeps the exact current look)
1. You create a free CARTO account and generate a basemap API key
   (https://carto.com/basemaps/apikey/)
2. Store it via the project secrets / env as `VITE_CARTO_API_KEY`
3. Update the two tile URLs to include `?api_key=...`
- Pros: zero visual change, minimal code change
- Cons: requires a CARTO account; usage limits on free tier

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
1. User creates CARTO account + basemap API key
2. Add key as `VITE_CARTO_API_KEY` (client-side env, safe to expose)
3. In `SpotMap.tsx` and `SpotMiniMap.tsx`, read the key and append it to the
   tile URL
4. Verify both maps render without the watermark
