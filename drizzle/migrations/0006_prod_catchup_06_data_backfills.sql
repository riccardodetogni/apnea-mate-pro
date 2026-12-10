-- Prod catch-up 2026-12, part 6: one-time data fixes that staging ran in its
-- migrations (drizzle 0007_e2e_fixes_2026_10) and that a schema-only copy
-- would miss. Run after 04-triggers-policies.sql. All three are idempotent.
--
-- Copied verbatim from staging drizzle/migrations/0007_e2e_fixes_2026_10.sql
-- on 2026-12-10. Staging's 0001 backfill (preferred_language from push-token
-- locales) is skipped: prod has no push tokens yet, so it would be a no-op.

-- 1. Chat membership: the new sync_chat_membership triggers only handle changes
--    from now on; give existing activity chats their current members.
INSERT INTO public.conversation_participants (conversation_id, user_id, last_read_at)
SELECT c.id, s.creator_id, now()
FROM public.conversations c JOIN public.sessions s ON s.id = c.session_id
ON CONFLICT (conversation_id, user_id) DO NOTHING;

INSERT INTO public.conversation_participants (conversation_id, user_id, last_read_at)
SELECT c.id, sp.user_id, now()
FROM public.conversations c
JOIN public.session_participants sp ON sp.session_id = c.session_id AND sp.status = 'confirmed'
ON CONFLICT (conversation_id, user_id) DO NOTHING;

INSERT INTO public.conversation_participants (conversation_id, user_id, last_read_at)
SELECT c.id, e.creator_id, now()
FROM public.conversations c JOIN public.events e ON e.id = c.event_id
ON CONFLICT (conversation_id, user_id) DO NOTHING;

INSERT INTO public.conversation_participants (conversation_id, user_id, last_read_at)
SELECT c.id, ep.user_id, now()
FROM public.conversations c
JOIN public.event_participants ep ON ep.event_id = c.event_id AND ep.status = 'confirmed'
ON CONFLICT (conversation_id, user_id) DO NOTHING;

INSERT INTO public.conversation_participants (conversation_id, user_id, last_read_at)
SELECT c.id, gm.user_id, now()
FROM public.conversations c
JOIN public.group_members gm ON gm.group_id = c.group_id AND gm.status = 'approved'
ON CONFLICT (conversation_id, user_id) DO NOTHING;

-- 2. Privacy: names that are email addresses were shown publicly (/users).
UPDATE public.profiles SET name = '' WHERE name ~ '\S+@\S+\.\S+';
UPDATE public.profiles SET last_name = NULL WHERE last_name ~ '\S+@\S+\.\S+';

-- 3. Logbook: unsigned dive logs take their register's date (reschedules used
--    to leave the old date on participants' logs).
UPDATE public.dive_logs l
SET dive_date = r.register_date, updated_at = now()
FROM public.dive_register_participants p
JOIN public.dive_registers r ON r.id = p.register_id
WHERE l.id = p.dive_log_id
  AND r.register_date IS NOT NULL
  AND l.dive_date IS DISTINCT FROM r.register_date
  AND l.verification_status <> 'verified'
  AND NOT EXISTS (SELECT 1 FROM public.dive_log_signatures s WHERE s.dive_log_id = l.id);
