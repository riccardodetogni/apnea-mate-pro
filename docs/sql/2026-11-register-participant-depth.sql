-- Testbook REG-04: one reached depth per participant instead of one for the
-- whole register. The register's max_depth_m stays as the outing maximum and
-- as the fallback for participants without their own value.

ALTER TABLE public.dive_register_participants
  ADD COLUMN IF NOT EXISTS reached_depth_m numeric
  CHECK (reached_depth_m IS NULL OR (reached_depth_m >= 0 AND reached_depth_m <= 300));

-- A participant's own depth goes to their logbook entry (until it is signed).
CREATE OR REPLACE FUNCTION public.dive_register_participant_depth_to_log()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NEW.dive_log_id IS NOT NULL THEN
    UPDATE public.dive_logs l
    SET reached_depth_m = COALESCE(
          NEW.reached_depth_m,
          (SELECT r.max_depth_m FROM public.dive_registers r WHERE r.id = NEW.register_id)
        ),
        updated_at = now()
    WHERE l.id = NEW.dive_log_id
      AND l.verification_status <> 'verified'
      AND NOT EXISTS (SELECT 1 FROM public.dive_log_signatures s WHERE s.dive_log_id = l.id);
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_dive_register_participants_depth ON public.dive_register_participants;
CREATE TRIGGER trg_dive_register_participants_depth
AFTER UPDATE OF reached_depth_m ON public.dive_register_participants
FOR EACH ROW
WHEN (OLD.reached_depth_m IS DISTINCT FROM NEW.reached_depth_m)
EXECUTE FUNCTION public.dive_register_participant_depth_to_log();

-- Register-level propagation: the participant's own depth wins over the
-- register maximum.
CREATE OR REPLACE FUNCTION public.dive_registers_propagate_to_logs()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE _instructor text;
BEGIN
  SELECT COALESCE(NULLIF(TRIM(BOTH ' ' FROM CONCAT_WS(' ', pr.name, pr.last_name)), ''), NULL)
    INTO _instructor
  FROM public.dive_register_responsibles rr
  JOIN public.profiles pr ON pr.user_id = rr.instructor_user_id
  WHERE rr.register_id = NEW.id
  ORDER BY rr.created_at
  LIMIT 1;

  UPDATE public.dive_logs l
  SET start_time      = COALESCE(NEW.start_time, l.start_time),
      end_time        = COALESCE(NEW.end_time, l.end_time),
      planned_depth_m = COALESCE(NEW.planned_depth_m, l.planned_depth_m),
      center_label    = COALESCE(NEW.center_label, l.center_label),
      reached_depth_m = COALESCE(p.reached_depth_m, l.reached_depth_m, NEW.max_depth_m),
      instructor_label = COALESCE(NULLIF(l.instructor_label, ''), _instructor),
      spot_id         = COALESCE(NEW.spot_id, l.spot_id),
      spot_label      = COALESCE(NEW.spot_label, l.spot_label),
      dive_date       = COALESCE(NEW.register_date, l.dive_date),
      updated_at      = now()
  FROM public.dive_register_participants p
  WHERE p.register_id = NEW.id
    AND l.id = p.dive_log_id
    AND l.verification_status <> 'verified'
    AND NOT EXISTS (SELECT 1 FROM public.dive_log_signatures s WHERE s.dive_log_id = l.id);

  RETURN NEW;
END;
$function$;
