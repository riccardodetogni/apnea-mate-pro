-- UGC safety (App Store guideline 1.2), part 1 of 2: new notification type for admin report alerts.
ALTER TYPE public.notification_type ADD VALUE IF NOT EXISTS 'content_report';