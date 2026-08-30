# Fix misleading date ranges on Course and Event cards

## Problem
Cards render the range as `15–31 dic 2026`. When the range spans two months (or two years), the starting month disappears, so `1 nov – 3 dic` shows as `1–3 dic`.

## Fix
Introduce one shared helper used by both `CourseCard` and `EventCard`, with three cases:

- Same day: `15 dic 2026`
- Same month and year: `15–31 dic 2026` (unchanged, so existing cards look identical)
- Different month, same year: `28 nov – 3 dic 2026`
- Different year: `28 dic 2026 – 3 gen 2027`

Month names stay in the short Italian `date-fns` format already in use.

## UI care
- Same chip/text styling, same icon, no layout change.
- Only the longest variant (cross-year) is meaningfully wider; the date line already sits on its own row and wraps safely, so card height and the horizontal carousel sizing stay the same.

## Technical details
- Add `formatDateRange(start, end)` to `src/lib/format.ts` (existing shared formatting module).
- Replace the local `formatDateRange` in `src/components/community/CourseCard.tsx` and `src/components/community/EventCard.tsx` with the shared helper.
- No data, query, or backend changes.
