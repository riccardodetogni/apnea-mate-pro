-- Prod catch-up 2026-12, part 4 of 5: triggers, then RLS policies.
--
-- Triggers: 13 that exist only on staging + trg_dive_registers_propagate,
-- whose WHEN clause differs (staging also fires on register_date, spot_id,
-- spot_label). Definitions are pg_get_triggerdef() output from staging, with
-- the trigger function schema-qualified. Prod's auth.users trigger
-- on_auth_user_created (-> handle_new_user) is kept: not touched here.
--
-- Policies: 12 that exist only on staging (device_push_tokens,
-- training_profiles, training_sessions, training_shares, user_roles) + 3 whose
-- USING differs (courses/events/sessions SELECT: participants of private
-- activities can see them). Reproduced from staging pg_policies: all
-- PERMISSIVE, same roles, command, USING and WITH CHECK.
--
-- Generated from the STAGING catalog on 2026-12-10.
-- Run after 03-functions.sql.

-- ===========================================================================
-- Triggers
-- ===========================================================================

DROP TRIGGER IF EXISTS trg_conversations_seed_members ON public.conversations;
CREATE TRIGGER trg_conversations_seed_members AFTER INSERT ON public.conversations FOR EACH ROW EXECUTE FUNCTION public.conversations_seed_members();

DROP TRIGGER IF EXISTS trg_dive_register_participants_depth ON public.dive_register_participants;
CREATE TRIGGER trg_dive_register_participants_depth AFTER UPDATE OF reached_depth_m ON public.dive_register_participants FOR EACH ROW WHEN ((old.reached_depth_m IS DISTINCT FROM new.reached_depth_m)) EXECUTE FUNCTION public.dive_register_participant_depth_to_log();

DROP TRIGGER IF EXISTS trg_dive_registers_propagate ON public.dive_registers;
CREATE TRIGGER trg_dive_registers_propagate AFTER UPDATE ON public.dive_registers FOR EACH ROW WHEN (((old.start_time IS DISTINCT FROM new.start_time) OR (old.end_time IS DISTINCT FROM new.end_time) OR (old.planned_depth_m IS DISTINCT FROM new.planned_depth_m) OR (old.center_label IS DISTINCT FROM new.center_label) OR (old.max_depth_m IS DISTINCT FROM new.max_depth_m) OR (old.status IS DISTINCT FROM new.status) OR (old.register_date IS DISTINCT FROM new.register_date) OR (old.spot_id IS DISTINCT FROM new.spot_id) OR (old.spot_label IS DISTINCT FROM new.spot_label))) EXECUTE FUNCTION public.dive_registers_propagate_to_logs();

DROP TRIGGER IF EXISTS trg_event_participants_chat ON public.event_participants;
CREATE TRIGGER trg_event_participants_chat AFTER INSERT OR DELETE OR UPDATE OF status ON public.event_participants FOR EACH ROW EXECUTE FUNCTION public.sync_chat_membership();

DROP TRIGGER IF EXISTS trg_group_members_chat ON public.group_members;
CREATE TRIGGER trg_group_members_chat AFTER INSERT OR DELETE OR UPDATE OF status ON public.group_members FOR EACH ROW EXECUTE FUNCTION public.sync_chat_membership();

DROP TRIGGER IF EXISTS trg_group_members_notify_join ON public.group_members;
CREATE TRIGGER trg_group_members_notify_join AFTER INSERT ON public.group_members FOR EACH ROW EXECUTE FUNCTION public.notify_group_join();

DROP TRIGGER IF EXISTS trg_groups_verification_request ON public.groups;
CREATE TRIGGER trg_groups_verification_request AFTER UPDATE OF verification_requested ON public.groups FOR EACH ROW EXECUTE FUNCTION public.notify_admins_group_verification_request();

DROP TRIGGER IF EXISTS trg_protect_group_verified ON public.groups;
CREATE TRIGGER trg_protect_group_verified BEFORE INSERT OR UPDATE ON public.groups FOR EACH ROW EXECUTE FUNCTION public.protect_group_verified();

DROP TRIGGER IF EXISTS trg_messages_push ON public.messages;
CREATE TRIGGER trg_messages_push AFTER INSERT ON public.messages FOR EACH ROW EXECUTE FUNCTION public.enqueue_push_for_message();

DROP TRIGGER IF EXISTS trg_notifications_guard ON public.notifications;
CREATE TRIGGER trg_notifications_guard BEFORE INSERT ON public.notifications FOR EACH ROW EXECUTE FUNCTION public.guard_client_notification();

DROP TRIGGER IF EXISTS trg_notifications_push ON public.notifications;
CREATE TRIGGER trg_notifications_push AFTER INSERT ON public.notifications FOR EACH ROW EXECUTE FUNCTION public.enqueue_push_for_notification();

DROP TRIGGER IF EXISTS trg_session_participants_chat ON public.session_participants;
CREATE TRIGGER trg_session_participants_chat AFTER INSERT OR DELETE OR UPDATE OF status ON public.session_participants FOR EACH ROW EXECUTE FUNCTION public.sync_chat_membership();

DROP TRIGGER IF EXISTS trg_training_shares_limit ON public.training_shares;
CREATE TRIGGER trg_training_shares_limit BEFORE INSERT ON public.training_shares FOR EACH ROW EXECUTE FUNCTION public.limit_training_shares();

DROP TRIGGER IF EXISTS trg_training_shares_notify ON public.training_shares;
CREATE TRIGGER trg_training_shares_notify AFTER INSERT ON public.training_shares FOR EACH ROW EXECUTE FUNCTION public.notify_training_shared();

-- ===========================================================================
-- Policies: changed on staging
-- ===========================================================================

DROP POLICY IF EXISTS "Anyone can view public courses" ON public.courses;
CREATE POLICY "Anyone can view public courses" ON public.courses
  AS PERMISSIVE FOR SELECT TO public
  USING (((is_public = true) OR (creator_id = auth.uid()) OR ((group_id IS NOT NULL) AND is_group_member(auth.uid(), group_id)) OR is_course_participant(auth.uid(), id)));

DROP POLICY IF EXISTS "Anyone can view public events" ON public.events;
CREATE POLICY "Anyone can view public events" ON public.events
  AS PERMISSIVE FOR SELECT TO public
  USING (((is_public = true) OR (creator_id = auth.uid()) OR ((group_id IS NOT NULL) AND is_group_member(auth.uid(), group_id)) OR is_event_participant(auth.uid(), id)));

DROP POLICY IF EXISTS "Users can view accessible sessions" ON public.sessions;
CREATE POLICY "Users can view accessible sessions" ON public.sessions
  AS PERMISSIVE FOR SELECT TO public
  USING (((is_public = true) OR (creator_id = auth.uid()) OR ((is_public = false) AND (group_id IS NOT NULL) AND is_group_member(auth.uid(), group_id)) OR ((group_id IS NOT NULL) AND (EXISTS ( SELECT 1
   FROM groups g
  WHERE ((g.id = sessions.group_id) AND (g.is_public = true))))) OR is_session_participant(auth.uid(), id)));

-- ===========================================================================
-- Policies: new on staging
-- ===========================================================================

DROP POLICY IF EXISTS "own push tokens" ON public.device_push_tokens;
CREATE POLICY "own push tokens" ON public.device_push_tokens
  AS PERMISSIVE FOR ALL TO public
  USING ((auth.uid() = user_id))
  WITH CHECK ((auth.uid() = user_id));

DROP POLICY IF EXISTS "Users can create own training profile" ON public.training_profiles;
CREATE POLICY "Users can create own training profile" ON public.training_profiles
  AS PERMISSIVE FOR INSERT TO authenticated
  WITH CHECK ((auth.uid() = user_id));

DROP POLICY IF EXISTS "Users can update own training profile" ON public.training_profiles;
CREATE POLICY "Users can update own training profile" ON public.training_profiles
  AS PERMISSIVE FOR UPDATE TO authenticated
  USING ((auth.uid() = user_id))
  WITH CHECK ((auth.uid() = user_id));

DROP POLICY IF EXISTS "Users can view own training profile" ON public.training_profiles;
CREATE POLICY "Users can view own training profile" ON public.training_profiles
  AS PERMISSIVE FOR SELECT TO authenticated
  USING ((auth.uid() = user_id));

DROP POLICY IF EXISTS "Users can create own training sessions" ON public.training_sessions;
CREATE POLICY "Users can create own training sessions" ON public.training_sessions
  AS PERMISSIVE FOR INSERT TO authenticated
  WITH CHECK ((auth.uid() = user_id));

DROP POLICY IF EXISTS "Users can delete own training sessions" ON public.training_sessions;
CREATE POLICY "Users can delete own training sessions" ON public.training_sessions
  AS PERMISSIVE FOR DELETE TO authenticated
  USING ((auth.uid() = user_id));

DROP POLICY IF EXISTS "Users can update own training sessions" ON public.training_sessions;
CREATE POLICY "Users can update own training sessions" ON public.training_sessions
  AS PERMISSIVE FOR UPDATE TO authenticated
  USING ((auth.uid() = user_id))
  WITH CHECK ((auth.uid() = user_id));

DROP POLICY IF EXISTS "Users can view own training sessions" ON public.training_sessions;
CREATE POLICY "Users can view own training sessions" ON public.training_sessions
  AS PERMISSIVE FOR SELECT TO authenticated
  USING ((auth.uid() = user_id));

DROP POLICY IF EXISTS "Authors and group admins can delete training shares" ON public.training_shares;
CREATE POLICY "Authors and group admins can delete training shares" ON public.training_shares
  AS PERMISSIVE FOR DELETE TO authenticated
  USING (((author_id = auth.uid()) OR (EXISTS ( SELECT 1
   FROM group_members gm
  WHERE ((gm.group_id = training_shares.group_id) AND (gm.user_id = auth.uid()) AND (gm.role = ANY (ARRAY['owner'::text, 'admin'::text])) AND (gm.status = 'approved'::text))))));

DROP POLICY IF EXISTS "Group members can share training" ON public.training_shares;
CREATE POLICY "Group members can share training" ON public.training_shares
  AS PERMISSIVE FOR INSERT TO authenticated
  WITH CHECK (((author_id = auth.uid()) AND is_approved_group_member(auth.uid(), group_id)));

DROP POLICY IF EXISTS "Group members can view training shares" ON public.training_shares;
CREATE POLICY "Group members can view training shares" ON public.training_shares
  AS PERMISSIVE FOR SELECT TO authenticated
  USING (is_approved_group_member(auth.uid(), group_id));

DROP POLICY IF EXISTS "Anyone can view instructor and certified roles" ON public.user_roles;
CREATE POLICY "Anyone can view instructor and certified roles" ON public.user_roles
  AS PERMISSIVE FOR SELECT TO authenticated
  USING ((role = ANY (ARRAY['instructor'::app_role, 'certified'::app_role])));
