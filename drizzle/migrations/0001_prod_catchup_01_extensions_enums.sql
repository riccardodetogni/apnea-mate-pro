CREATE EXTENSION IF NOT EXISTS pg_trgm WITH SCHEMA extensions;

ALTER TYPE public.notification_type ADD VALUE IF NOT EXISTS 'group_activity_published';
ALTER TYPE public.notification_type ADD VALUE IF NOT EXISTS 'group_member_joined';
ALTER TYPE public.notification_type ADD VALUE IF NOT EXISTS 'group_verification_rejected';
ALTER TYPE public.notification_type ADD VALUE IF NOT EXISTS 'session_rescheduled';
ALTER TYPE public.notification_type ADD VALUE IF NOT EXISTS 'event_rescheduled';
ALTER TYPE public.notification_type ADD VALUE IF NOT EXISTS 'course_rescheduled';
ALTER TYPE public.notification_type ADD VALUE IF NOT EXISTS 'training_shared';