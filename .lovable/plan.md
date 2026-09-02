# Fix: CARTO basemaps now require an API key

## What happened
On ~26 August 2026, CARTO started watermarking its free raster basemaps
(`basemaps.cartocdn.com`) with "API KEY REQUIRED" for everyone, without notice.
This is a provider change, not a bug in our code. The watermark appears on:

- `src/components/spots/SpotMap.tsx` — fullscreen Spots map (dark_all tiles)
- `src/components/spots/SpotMiniMap.tsx` — spot mini map (dark_all tiles)

(`SpotCreator.tsx` uses OpenStreetMap tiles and is unaffected.)

## Chosen approach — keyless dark tiles
Lovable does not expose secrets to the browser with a `VITE_` prefix, so we will
stop relying on a CARTO API key. Instead we switch the two affected maps to the
free OpenStreetMap tile server and apply a CSS filter to keep the app's dark
look.

- Pros: no API key, no account, no watermark, no extra dependencies
- Cons: the filtered tiles are not identical to CARTO Dark Matter, but remain
  readable and dark-themed

## Technical steps
1. Replace the CARTO `tileLayer` URL in `SpotMap.tsx` and `SpotMiniMap.tsx`
   with `https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png`
2. Keep the OpenStreetMap/CARTO attribution (CARTO is removed since tiles are
   no longer from CARTO)
3. Add a Tailwind/CSS filter on the map container to darken/desaturate the
   light OSM tiles so they match the rest of the app
4. Verify both maps render without the watermark and markers are still visible
