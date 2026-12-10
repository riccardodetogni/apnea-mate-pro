-- Prod catch-up 2026-12, part 1 of 5: extensions and enum values.
--
-- Adds the pg_trgm extension (used by search_resolve_place / search_all) in the
-- same schema staging uses (extensions), and the 7 notification_type values
-- that exist only on staging, in staging's order.
--
-- Generated from the STAGING catalog on 2026-12-10.
-- Must run as its OWN migration, before 02-05: a new enum value cannot be used
-- in the same transaction that adds it.

CREATE EXTENSION IF NOT EXISTS pg_trgm WITH SCHEMA extensions;

ALTER TYPE public.notification_type ADD VALUE IF NOT EXISTS 'group_activity_published';
ALTER TYPE public.notification_type ADD VALUE IF NOT EXISTS 'group_member_joined';
ALTER TYPE public.notification_type ADD VALUE IF NOT EXISTS 'group_verification_rejected';
ALTER TYPE public.notification_type ADD VALUE IF NOT EXISTS 'session_rescheduled';
ALTER TYPE public.notification_type ADD VALUE IF NOT EXISTS 'event_rescheduled';
ALTER TYPE public.notification_type ADD VALUE IF NOT EXISTS 'course_rescheduled';
ALTER TYPE public.notification_type ADD VALUE IF NOT EXISTS 'training_shared';
