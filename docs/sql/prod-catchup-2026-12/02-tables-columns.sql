-- Prod catch-up 2026-12, part 2 of 5: tables, columns, constraints, indexes,
-- RLS switches, table grants, pgmq queues, storage bucket, realtime.
--
--   1. profiles: 7 new columns + preferred_language check + column comments
--   2. dive_register_participants.reached_depth_m + check
--   3. NOT NULL dropped on 4 user/creator columns (account deletion keeps rows)
--   4. 7 foreign keys re-created with staging's ON DELETE SET NULL
--   5. new tables training_shares, training_sessions, training_profiles,
--      device_push_tokens, push_send_log (constraints inline), indexes,
--      RLS enabled, grants as on staging
--   6. pgmq queues push_notifications + push_notifications_dlq
--   7. storage bucket signed-pdfs (private)
--   8. realtime publication + REPLICA IDENTITY FULL as on staging
--
-- Generated from the STAGING catalog on 2026-12-10.
-- Excluded on purpose: bi_* views, analytics/drizzle schemas, roles
-- bi_reader/data_editor and their grants. Prod's analytics_rw role is not
-- touched (prod's default privileges for postgres in public will still give it
-- arwd on the new tables, as on every other prod table).
-- Run after 01-extensions-enums.sql.

-- ---------------------------------------------------------------------------
-- 1. profiles
-- ---------------------------------------------------------------------------
ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS push_enabled boolean NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS push_notify_chat boolean NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS push_notify_social boolean NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS preferred_language text NOT NULL DEFAULT 'it'::text,
  ADD COLUMN IF NOT EXISTS email_notify_group_activity boolean NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS preferred_language_chosen boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS birth_place text;

ALTER TABLE public.profiles DROP CONSTRAINT IF EXISTS profiles_preferred_language_check;
ALTER TABLE public.profiles
  ADD CONSTRAINT profiles_preferred_language_check
  CHECK ((preferred_language = ANY (ARRAY['it'::text, 'en'::text])));

COMMENT ON COLUMN public.profiles.preferred_language IS 'App/email language chosen by the user (it|en). Synced from the app; used to pick email templates and for marketing exports.';
COMMENT ON COLUMN public.profiles.preferred_language_chosen IS 'true when the user explicitly picked preferred_language (IT/EN toggle); false when it is a guess from the device.';

-- ---------------------------------------------------------------------------
-- 2. dive_register_participants.reached_depth_m
-- ---------------------------------------------------------------------------
ALTER TABLE public.dive_register_participants
  ADD COLUMN IF NOT EXISTS reached_depth_m numeric;

ALTER TABLE public.dive_register_participants DROP CONSTRAINT IF EXISTS dive_register_participants_reached_depth_m_check;
ALTER TABLE public.dive_register_participants
  ADD CONSTRAINT dive_register_participants_reached_depth_m_check
  CHECK (((reached_depth_m IS NULL) OR ((reached_depth_m >= (0)::numeric) AND (reached_depth_m <= (300)::numeric))));

-- ---------------------------------------------------------------------------
-- 3. Nullability (staging: nullable)
-- ---------------------------------------------------------------------------
ALTER TABLE public.dive_logs ALTER COLUMN user_id DROP NOT NULL;
ALTER TABLE public.dive_log_signatures ALTER COLUMN verifier_user_id DROP NOT NULL;
ALTER TABLE public.dive_register_responsibles ALTER COLUMN instructor_user_id DROP NOT NULL;
ALTER TABLE public.dive_registers ALTER COLUMN created_by DROP NOT NULL;

-- ---------------------------------------------------------------------------
-- 4. Foreign keys: drop + re-add with staging's definition (ON DELETE SET NULL)
-- ---------------------------------------------------------------------------
ALTER TABLE public.certifications
  DROP CONSTRAINT IF EXISTS certifications_reviewed_by_fkey,
  ADD CONSTRAINT certifications_reviewed_by_fkey
    FOREIGN KEY (reviewed_by) REFERENCES auth.users(id) ON DELETE SET NULL;

ALTER TABLE public.dive_log_signatures
  DROP CONSTRAINT IF EXISTS dive_log_signatures_verifier_user_id_fkey,
  ADD CONSTRAINT dive_log_signatures_verifier_user_id_fkey
    FOREIGN KEY (verifier_user_id) REFERENCES auth.users(id) ON DELETE SET NULL;

ALTER TABLE public.dive_logs
  DROP CONSTRAINT IF EXISTS dive_logs_user_id_fkey,
  ADD CONSTRAINT dive_logs_user_id_fkey
    FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE SET NULL;

ALTER TABLE public.dive_register_participants
  DROP CONSTRAINT IF EXISTS dive_register_participants_user_id_fkey,
  ADD CONSTRAINT dive_register_participants_user_id_fkey
    FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE SET NULL;

ALTER TABLE public.dive_register_responsibles
  DROP CONSTRAINT IF EXISTS dive_register_responsibles_instructor_user_id_fkey,
  ADD CONSTRAINT dive_register_responsibles_instructor_user_id_fkey
    FOREIGN KEY (instructor_user_id) REFERENCES auth.users(id) ON DELETE SET NULL;

ALTER TABLE public.dive_registers
  DROP CONSTRAINT IF EXISTS dive_registers_created_by_fkey,
  ADD CONSTRAINT dive_registers_created_by_fkey
    FOREIGN KEY (created_by) REFERENCES auth.users(id) ON DELETE SET NULL;

ALTER TABLE public.dive_registers
  DROP CONSTRAINT IF EXISTS dive_registers_org_group_id_fkey,
  ADD CONSTRAINT dive_registers_org_group_id_fkey
    FOREIGN KEY (org_group_id) REFERENCES public.groups(id) ON DELETE SET NULL;

-- ---------------------------------------------------------------------------
-- 5. New tables (training_shares before training_sessions: FK share_id)
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.training_shares (
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  author_id uuid NOT NULL,
  group_id uuid NOT NULL,
  title text NOT NULL,
  note text,
  mode text NOT NULL,
  config jsonb NOT NULL DEFAULT '{}'::jsonb,
  custom_rows jsonb,
  steps jsonb NOT NULL DEFAULT '[]'::jsonb,
  created_at timestamp with time zone NOT NULL DEFAULT now(),
  CONSTRAINT training_shares_pkey PRIMARY KEY (id),
  CONSTRAINT training_shares_author_id_fkey FOREIGN KEY (author_id) REFERENCES public.profiles(user_id) ON DELETE CASCADE,
  CONSTRAINT training_shares_group_id_fkey FOREIGN KEY (group_id) REFERENCES public.groups(id) ON DELETE CASCADE,
  CONSTRAINT training_shares_mode_check CHECK (((char_length(mode) >= 1) AND (char_length(mode) <= 32))),
  CONSTRAINT training_shares_note_check CHECK (((note IS NULL) OR (char_length(note) <= 500))),
  CONSTRAINT training_shares_title_check CHECK (((char_length(title) >= 1) AND (char_length(title) <= 80)))
);

CREATE TABLE IF NOT EXISTS public.training_sessions (
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL,
  mode text NOT NULL,
  started_at timestamp with time zone NOT NULL,
  ended_at timestamp with time zone,
  completed boolean NOT NULL DEFAULT false,
  planned jsonb NOT NULL DEFAULT '[]'::jsonb,
  rounds jsonb NOT NULL DEFAULT '[]'::jsonb,
  max_hold_seconds integer,
  first_contraction_seconds integer,
  personal_best_seconds integer,
  difficulty text,
  rating smallint,
  notes text,
  created_at timestamp with time zone NOT NULL DEFAULT now(),
  share_id uuid,
  CONSTRAINT training_sessions_pkey PRIMARY KEY (id),
  CONSTRAINT training_sessions_user_id_fkey FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE,
  CONSTRAINT training_sessions_share_id_fkey FOREIGN KEY (share_id) REFERENCES public.training_shares(id) ON DELETE SET NULL,
  CONSTRAINT training_sessions_difficulty_check CHECK (((difficulty IS NULL) OR (difficulty = ANY (ARRAY['easy'::text, 'normal'::text, 'hard'::text])))),
  CONSTRAINT training_sessions_first_contraction_seconds_check CHECK (((first_contraction_seconds IS NULL) OR ((first_contraction_seconds >= 0) AND (first_contraction_seconds <= 3600)))),
  CONSTRAINT training_sessions_max_hold_seconds_check CHECK (((max_hold_seconds IS NULL) OR ((max_hold_seconds >= 0) AND (max_hold_seconds <= 3600)))),
  CONSTRAINT training_sessions_mode_check CHECK (((char_length(mode) >= 1) AND (char_length(mode) <= 32))),
  CONSTRAINT training_sessions_notes_check CHECK (((notes IS NULL) OR (char_length(notes) <= 2000))),
  CONSTRAINT training_sessions_personal_best_seconds_check CHECK (((personal_best_seconds IS NULL) OR ((personal_best_seconds >= 0) AND (personal_best_seconds <= 3600)))),
  CONSTRAINT training_sessions_rating_check CHECK (((rating IS NULL) OR ((rating >= 1) AND (rating <= 5))))
);

CREATE TABLE IF NOT EXISTS public.training_profiles (
  user_id uuid NOT NULL,
  personal_best_seconds integer,
  personal_best_at timestamp with time zone,
  disclaimer_accepted_at timestamp with time zone,
  updated_at timestamp with time zone NOT NULL DEFAULT now(),
  CONSTRAINT training_profiles_pkey PRIMARY KEY (user_id),
  CONSTRAINT training_profiles_user_id_fkey FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE,
  CONSTRAINT training_profiles_personal_best_seconds_check CHECK (((personal_best_seconds IS NULL) OR ((personal_best_seconds >= 1) AND (personal_best_seconds <= 3600))))
);

CREATE TABLE IF NOT EXISTS public.device_push_tokens (
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL,
  token text NOT NULL,
  platform text NOT NULL,
  device_id text,
  app_version text,
  locale text,
  revoked_at timestamp with time zone,
  last_seen_at timestamp with time zone NOT NULL DEFAULT now(),
  created_at timestamp with time zone NOT NULL DEFAULT now(),
  CONSTRAINT device_push_tokens_pkey PRIMARY KEY (id),
  CONSTRAINT device_push_tokens_token_key UNIQUE (token),
  CONSTRAINT device_push_tokens_user_id_fkey FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE,
  CONSTRAINT device_push_tokens_platform_check CHECK ((platform = ANY (ARRAY['ios'::text, 'android'::text, 'web'::text])))
);

CREATE TABLE IF NOT EXISTS public.push_send_log (
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  user_id uuid,
  token_id uuid,
  notification_id uuid,
  status text NOT NULL,
  provider_message_id text,
  error_message text,
  created_at timestamp with time zone NOT NULL DEFAULT now(),
  CONSTRAINT push_send_log_pkey PRIMARY KEY (id),
  CONSTRAINT push_send_log_status_check CHECK ((status = ANY (ARRAY['sent'::text, 'failed'::text, 'invalid_token'::text, 'skipped'::text])))
);

-- Indexes (pkey / unique indexes come from the constraints above)
CREATE INDEX IF NOT EXISTS device_push_tokens_active_user_idx ON public.device_push_tokens USING btree (user_id) WHERE (revoked_at IS NULL);
CREATE INDEX IF NOT EXISTS training_sessions_share_idx ON public.training_sessions USING btree (share_id) WHERE (share_id IS NOT NULL);
CREATE INDEX IF NOT EXISTS training_sessions_user_started_idx ON public.training_sessions USING btree (user_id, started_at DESC);
CREATE INDEX IF NOT EXISTS training_shares_author_created_idx ON public.training_shares USING btree (author_id, created_at DESC);
CREATE INDEX IF NOT EXISTS training_shares_group_created_idx ON public.training_shares USING btree (group_id, created_at DESC);

-- RLS (enabled, not forced; policies are in 04. push_send_log has no policy
-- on staging: service role only)
ALTER TABLE public.training_shares ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.training_sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.training_profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.device_push_tokens ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.push_send_log ENABLE ROW LEVEL SECURITY;

-- Table grants as on staging for the API roles (row access is governed by RLS).
-- No grants to data_editor (staging-only) or sandbox_exec (Lovable-internal;
-- Lovable manages that role itself).
GRANT ALL ON TABLE public.training_shares, public.training_sessions, public.training_profiles,
  public.device_push_tokens, public.push_send_log TO anon, authenticated, service_role;

-- ---------------------------------------------------------------------------
-- 6. pgmq queues (same statements as staging migration 20260811150026)
--    Prod's email queues are not touched.
-- ---------------------------------------------------------------------------
do $$ begin perform pgmq.create('push_notifications');     exception when others then null; end $$;
do $$ begin perform pgmq.create('push_notifications_dlq'); exception when others then null; end $$;

-- ---------------------------------------------------------------------------
-- 7. Storage bucket (private, no size/mime limits; no storage policy refers to
--    it on staging, so only the service role can read/write)
--    NOTE (applied 2026-12-10): Lovable's migration tool rejects writes to
--    storage.buckets, so on prod this bucket was created with Lovable's storage
--    tool and the migration ran without this INSERT.
-- ---------------------------------------------------------------------------
INSERT INTO storage.buckets (id, name, public)
VALUES ('signed-pdfs', 'signed-pdfs', false)
ON CONFLICT (id) DO NOTHING;

-- ---------------------------------------------------------------------------
-- 8. Realtime: publication tables as on staging (group_members in, groups out;
--    no client code subscribes to table 'groups')
-- ---------------------------------------------------------------------------
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'group_members'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.group_members;
  END IF;
  IF EXISTS (
    SELECT 1 FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'groups'
  ) THEN
    ALTER PUBLICATION supabase_realtime DROP TABLE public.groups;
  END IF;
END $$;

ALTER TABLE public.session_participants REPLICA IDENTITY FULL;
ALTER TABLE public.event_participants REPLICA IDENTITY FULL;
ALTER TABLE public.course_participants REPLICA IDENTITY FULL;
ALTER TABLE public.group_members REPLICA IDENTITY FULL;
