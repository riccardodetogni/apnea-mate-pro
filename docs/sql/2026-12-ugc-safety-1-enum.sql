-- UGC safety (App Store guideline 1.2), part 1 of 2.
-- A new enum value must be committed before any function or insert uses it,
-- so it gets its own migration.
ALTER TYPE public.notification_type ADD VALUE IF NOT EXISTS 'content_report';
