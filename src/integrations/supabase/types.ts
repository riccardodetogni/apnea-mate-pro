export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

export type Database = {
  // Allows to automatically instantiate createClient with right options
  // instead of createClient<Database, { PostgrestVersion: 'XX' }>(URL, KEY)
  __InternalSupabase: {
    PostgrestVersion: "14.1"
  }
  public: {
    Tables: {
      certifications: {
        Row: {
          agency: string
          certification_id: string | null
          document_url: string | null
          id: string
          level: string
          rejection_reason: string | null
          reviewed_at: string | null
          reviewed_by: string | null
          status: Database["public"]["Enums"]["certification_status"]
          submitted_at: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          agency: string
          certification_id?: string | null
          document_url?: string | null
          id?: string
          level: string
          rejection_reason?: string | null
          reviewed_at?: string | null
          reviewed_by?: string | null
          status?: Database["public"]["Enums"]["certification_status"]
          submitted_at?: string
          updated_at?: string
          user_id: string
        }
        Update: {
          agency?: string
          certification_id?: string | null
          document_url?: string | null
          id?: string
          level?: string
          rejection_reason?: string | null
          reviewed_at?: string | null
          reviewed_by?: string | null
          status?: Database["public"]["Enums"]["certification_status"]
          submitted_at?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      content_reports: {
        Row: {
          admin_notes: string | null
          created_at: string
          details: string | null
          id: string
          reason: string
          reported_user_id: string | null
          reporter_id: string
          resolved_at: string | null
          resolved_by: string | null
          snapshot: string | null
          status: string
          target_id: string
          target_type: string
        }
        ComputedFields: never
        Insert: {
          admin_notes?: string | null
          created_at?: string
          details?: string | null
          id?: string
          reason: string
          reported_user_id?: string | null
          reporter_id: string
          resolved_at?: string | null
          resolved_by?: string | null
          snapshot?: string | null
          status?: string
          target_id: string
          target_type: string
        }
        Update: {
          admin_notes?: string | null
          created_at?: string
          details?: string | null
          id?: string
          reason?: string
          reported_user_id?: string | null
          reporter_id?: string
          resolved_at?: string | null
          resolved_by?: string | null
          snapshot?: string | null
          status?: string
          target_id?: string
          target_type?: string
        }
        Relationships: [
          {
            foreignKeyName: "content_reports_reported_user_id_fkey"
            columns: ["reported_user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["user_id"]
          },
          {
            foreignKeyName: "content_reports_reporter_id_fkey"
            columns: ["reporter_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["user_id"]
          },
          {
            foreignKeyName: "content_reports_resolved_by_fkey"
            columns: ["resolved_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["user_id"]
          },
        ]
      }
      conversation_participants: {
        Row: {
          conversation_id: string
          id: string
          joined_at: string
          last_read_at: string | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          conversation_id: string
          id?: string
          joined_at?: string
          last_read_at?: string | null
          user_id: string
        }
        Update: {
          conversation_id?: string
          id?: string
          joined_at?: string
          last_read_at?: string | null
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "conversation_participants_conversation_id_fkey"
            columns: ["conversation_id"]
            isOneToOne: false
            referencedRelation: "conversations"
            referencedColumns: ["id"]
          },
        ]
      }
      conversations: {
        Row: {
          created_at: string
          event_id: string | null
          group_id: string | null
          id: string
          session_id: string | null
          type: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          event_id?: string | null
          group_id?: string | null
          id?: string
          session_id?: string | null
          type: string
        }
        Update: {
          created_at?: string
          event_id?: string | null
          group_id?: string | null
          id?: string
          session_id?: string | null
          type?: string
        }
        Relationships: [
          {
            foreignKeyName: "conversations_event_id_fkey"
            columns: ["event_id"]
            isOneToOne: false
            referencedRelation: "events"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "conversations_group_id_fkey"
            columns: ["group_id"]
            isOneToOne: false
            referencedRelation: "groups"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "conversations_session_id_fkey"
            columns: ["session_id"]
            isOneToOne: false
            referencedRelation: "sessions"
            referencedColumns: ["id"]
          },
        ]
      }
      course_participants: {
        Row: {
          cancelled_at: string | null
          cancelled_by: string | null
          course_id: string
          id: string
          joined_at: string
          status: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          cancelled_at?: string | null
          cancelled_by?: string | null
          course_id: string
          id?: string
          joined_at?: string
          status?: string
          user_id: string
        }
        Update: {
          cancelled_at?: string | null
          cancelled_by?: string | null
          course_id?: string
          id?: string
          joined_at?: string
          status?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "course_participants_course_id_fkey"
            columns: ["course_id"]
            isOneToOne: false
            referencedRelation: "courses"
            referencedColumns: ["id"]
          },
        ]
      }
      courses: {
        Row: {
          contact_email: string | null
          contact_phone: string | null
          contact_url: string | null
          course_type: string
          cover_image_url: string | null
          created_at: string
          creator_id: string
          description: string | null
          end_date: string
          group_id: string | null
          id: string
          is_paid: boolean
          is_public: boolean
          latitude: number | null
          location: string | null
          longitude: number | null
          max_participants: number
          start_date: string
          status: string
          title: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          contact_email?: string | null
          contact_phone?: string | null
          contact_url?: string | null
          course_type: string
          cover_image_url?: string | null
          created_at?: string
          creator_id: string
          description?: string | null
          end_date: string
          group_id?: string | null
          id?: string
          is_paid?: boolean
          is_public?: boolean
          latitude?: number | null
          location?: string | null
          longitude?: number | null
          max_participants?: number
          start_date: string
          status?: string
          title: string
          updated_at?: string
        }
        Update: {
          contact_email?: string | null
          contact_phone?: string | null
          contact_url?: string | null
          course_type?: string
          cover_image_url?: string | null
          created_at?: string
          creator_id?: string
          description?: string | null
          end_date?: string
          group_id?: string | null
          id?: string
          is_paid?: boolean
          is_public?: boolean
          latitude?: number | null
          location?: string | null
          longitude?: number | null
          max_participants?: number
          start_date?: string
          status?: string
          title?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "courses_group_id_fkey"
            columns: ["group_id"]
            isOneToOne: false
            referencedRelation: "groups"
            referencedColumns: ["id"]
          },
        ]
      }
      device_push_tokens: {
        Row: {
          app_version: string | null
          created_at: string
          device_id: string | null
          id: string
          last_seen_at: string
          locale: string | null
          platform: string
          revoked_at: string | null
          token: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          app_version?: string | null
          created_at?: string
          device_id?: string | null
          id?: string
          last_seen_at?: string
          locale?: string | null
          platform: string
          revoked_at?: string | null
          token: string
          user_id: string
        }
        Update: {
          app_version?: string | null
          created_at?: string
          device_id?: string | null
          id?: string
          last_seen_at?: string
          locale?: string | null
          platform?: string
          revoked_at?: string | null
          token?: string
          user_id?: string
        }
        Relationships: []
      }
      dive_log_signature_requests: {
        Row: {
          created_at: string
          dive_log_id: string
          id: string
          instructor_user_id: string
          requester_user_id: string
          status: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          dive_log_id: string
          id?: string
          instructor_user_id: string
          requester_user_id: string
          status?: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          dive_log_id?: string
          id?: string
          instructor_user_id?: string
          requester_user_id?: string
          status?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "dive_log_signature_requests_dive_log_id_fkey"
            columns: ["dive_log_id"]
            isOneToOne: false
            referencedRelation: "dive_logs"
            referencedColumns: ["id"]
          },
        ]
      }
      dive_log_signatures: {
        Row: {
          created_at: string
          credential_confirmed_at: string
          dive_log_id: string
          id: string
          method: string
          requested_at: string | null
          verifier_brevetto_label: string | null
          verifier_user_id: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          credential_confirmed_at?: string
          dive_log_id: string
          id?: string
          method?: string
          requested_at?: string | null
          verifier_brevetto_label?: string | null
          verifier_user_id?: string | null
        }
        Update: {
          created_at?: string
          credential_confirmed_at?: string
          dive_log_id?: string
          id?: string
          method?: string
          requested_at?: string | null
          verifier_brevetto_label?: string | null
          verifier_user_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "dive_log_signatures_dive_log_id_fkey"
            columns: ["dive_log_id"]
            isOneToOne: true
            referencedRelation: "dive_logs"
            referencedColumns: ["id"]
          },
        ]
      }
      dive_logs: {
        Row: {
          breathing_apparatus: boolean
          center_label: string | null
          created_at: string
          discipline: string
          dive_date: string
          dives_count: number | null
          end_time: string | null
          gas_mix: string | null
          id: string
          instructor_label: string | null
          notes: string | null
          outing_type: string
          planned_depth_m: number | null
          reached_depth_m: number | null
          register_id: string | null
          spot_id: string | null
          spot_label: string | null
          start_time: string | null
          updated_at: string
          user_id: string | null
          verification_status: string
        }
        ComputedFields: never
        Insert: {
          breathing_apparatus?: boolean
          center_label?: string | null
          created_at?: string
          discipline: string
          dive_date: string
          dives_count?: number | null
          end_time?: string | null
          gas_mix?: string | null
          id?: string
          instructor_label?: string | null
          notes?: string | null
          outing_type: string
          planned_depth_m?: number | null
          reached_depth_m?: number | null
          register_id?: string | null
          spot_id?: string | null
          spot_label?: string | null
          start_time?: string | null
          updated_at?: string
          user_id?: string | null
          verification_status?: string
        }
        Update: {
          breathing_apparatus?: boolean
          center_label?: string | null
          created_at?: string
          discipline?: string
          dive_date?: string
          dives_count?: number | null
          end_time?: string | null
          gas_mix?: string | null
          id?: string
          instructor_label?: string | null
          notes?: string | null
          outing_type?: string
          planned_depth_m?: number | null
          reached_depth_m?: number | null
          register_id?: string | null
          spot_id?: string | null
          spot_label?: string | null
          start_time?: string | null
          updated_at?: string
          user_id?: string | null
          verification_status?: string
        }
        Relationships: [
          {
            foreignKeyName: "dive_logs_register_id_fkey"
            columns: ["register_id"]
            isOneToOne: false
            referencedRelation: "dive_registers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "dive_logs_spot_id_fkey"
            columns: ["spot_id"]
            isOneToOne: false
            referencedRelation: "spots"
            referencedColumns: ["id"]
          },
        ]
      }
      dive_register_participants: {
        Row: {
          assigned_responsible_id: string | null
          attendance_status: string
          brevetto_label: string | null
          created_at: string
          dive_log_id: string | null
          guest_birthdate: string | null
          guest_birthplace: string | null
          guest_name: string | null
          id: string
          reached_depth_m: number | null
          register_id: string
          user_id: string | null
        }
        ComputedFields: never
        Insert: {
          assigned_responsible_id?: string | null
          attendance_status?: string
          brevetto_label?: string | null
          created_at?: string
          dive_log_id?: string | null
          guest_birthdate?: string | null
          guest_birthplace?: string | null
          guest_name?: string | null
          id?: string
          reached_depth_m?: number | null
          register_id: string
          user_id?: string | null
        }
        Update: {
          assigned_responsible_id?: string | null
          attendance_status?: string
          brevetto_label?: string | null
          created_at?: string
          dive_log_id?: string | null
          guest_birthdate?: string | null
          guest_birthplace?: string | null
          guest_name?: string | null
          id?: string
          reached_depth_m?: number | null
          register_id?: string
          user_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "dive_register_participants_assigned_responsible_id_fkey"
            columns: ["assigned_responsible_id"]
            isOneToOne: false
            referencedRelation: "dive_register_responsibles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "dive_register_participants_dive_log_id_fkey"
            columns: ["dive_log_id"]
            isOneToOne: false
            referencedRelation: "dive_logs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "dive_register_participants_register_id_fkey"
            columns: ["register_id"]
            isOneToOne: false
            referencedRelation: "dive_registers"
            referencedColumns: ["id"]
          },
        ]
      }
      dive_register_responsibles: {
        Row: {
          brevetto_label: string | null
          created_at: string
          id: string
          instructor_user_id: string | null
          is_school: boolean
          register_id: string
        }
        ComputedFields: never
        Insert: {
          brevetto_label?: string | null
          created_at?: string
          id?: string
          instructor_user_id?: string | null
          is_school?: boolean
          register_id: string
        }
        Update: {
          brevetto_label?: string | null
          created_at?: string
          id?: string
          instructor_user_id?: string | null
          is_school?: boolean
          register_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "dive_register_responsibles_register_id_fkey"
            columns: ["register_id"]
            isOneToOne: false
            referencedRelation: "dive_registers"
            referencedColumns: ["id"]
          },
        ]
      }
      dive_registers: {
        Row: {
          center_label: string | null
          closed_at: string | null
          created_at: string
          created_by: string | null
          end_time: string | null
          event_id: string | null
          id: string
          max_depth_m: number | null
          opened_at: string | null
          org_group_id: string | null
          planned_depth_m: number | null
          register_date: string
          retention_until: string | null
          safety_checklist: NonNullable<Json>
          session_id: string | null
          spot_id: string | null
          spot_label: string | null
          start_time: string | null
          status: string
          title: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          center_label?: string | null
          closed_at?: string | null
          created_at?: string
          created_by?: string | null
          end_time?: string | null
          event_id?: string | null
          id?: string
          max_depth_m?: number | null
          opened_at?: string | null
          org_group_id?: string | null
          planned_depth_m?: number | null
          register_date: string
          retention_until?: string | null
          safety_checklist?: NonNullable<Json>
          session_id?: string | null
          spot_id?: string | null
          spot_label?: string | null
          start_time?: string | null
          status?: string
          title: string
          updated_at?: string
        }
        Update: {
          center_label?: string | null
          closed_at?: string | null
          created_at?: string
          created_by?: string | null
          end_time?: string | null
          event_id?: string | null
          id?: string
          max_depth_m?: number | null
          opened_at?: string | null
          org_group_id?: string | null
          planned_depth_m?: number | null
          register_date?: string
          retention_until?: string | null
          safety_checklist?: NonNullable<Json>
          session_id?: string | null
          spot_id?: string | null
          spot_label?: string | null
          start_time?: string | null
          status?: string
          title?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "dive_registers_event_id_fkey"
            columns: ["event_id"]
            isOneToOne: false
            referencedRelation: "events"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "dive_registers_org_group_id_fkey"
            columns: ["org_group_id"]
            isOneToOne: false
            referencedRelation: "groups"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "dive_registers_session_id_fkey"
            columns: ["session_id"]
            isOneToOne: false
            referencedRelation: "sessions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "dive_registers_spot_id_fkey"
            columns: ["spot_id"]
            isOneToOne: false
            referencedRelation: "spots"
            referencedColumns: ["id"]
          },
        ]
      }
      email_send_log: {
        Row: {
          created_at: string
          error_message: string | null
          id: string
          message_id: string | null
          metadata: Json | null
          recipient_email: string
          status: string
          template_name: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          error_message?: string | null
          id?: string
          message_id?: string | null
          metadata?: Json | null
          recipient_email: string
          status: string
          template_name: string
        }
        Update: {
          created_at?: string
          error_message?: string | null
          id?: string
          message_id?: string | null
          metadata?: Json | null
          recipient_email?: string
          status?: string
          template_name?: string
        }
        Relationships: []
      }
      email_send_state: {
        Row: {
          auth_email_ttl_minutes: number
          batch_size: number
          id: number
          retry_after_until: string | null
          send_delay_ms: number
          transactional_email_ttl_minutes: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          auth_email_ttl_minutes?: number
          batch_size?: number
          id?: number
          retry_after_until?: string | null
          send_delay_ms?: number
          transactional_email_ttl_minutes?: number
          updated_at?: string
        }
        Update: {
          auth_email_ttl_minutes?: number
          batch_size?: number
          id?: number
          retry_after_until?: string | null
          send_delay_ms?: number
          transactional_email_ttl_minutes?: number
          updated_at?: string
        }
        Relationships: []
      }
      email_unsubscribe_tokens: {
        Row: {
          created_at: string
          email: string
          id: string
          token: string
          used_at: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          email: string
          id?: string
          token: string
          used_at?: string | null
        }
        Update: {
          created_at?: string
          email?: string
          id?: string
          token?: string
          used_at?: string | null
        }
        Relationships: []
      }
      event_participants: {
        Row: {
          cancelled_at: string | null
          cancelled_by: string | null
          event_id: string
          id: string
          joined_at: string
          status: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          cancelled_at?: string | null
          cancelled_by?: string | null
          event_id: string
          id?: string
          joined_at?: string
          status?: string
          user_id: string
        }
        Update: {
          cancelled_at?: string | null
          cancelled_by?: string | null
          event_id?: string
          id?: string
          joined_at?: string
          status?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "event_participants_event_id_fkey"
            columns: ["event_id"]
            isOneToOne: false
            referencedRelation: "events"
            referencedColumns: ["id"]
          },
        ]
      }
      event_schedule: {
        Row: {
          day_number: number
          description: string | null
          end_time: string | null
          event_id: string
          id: string
          start_time: string | null
          title: string | null
        }
        ComputedFields: never
        Insert: {
          day_number: number
          description?: string | null
          end_time?: string | null
          event_id: string
          id?: string
          start_time?: string | null
          title?: string | null
        }
        Update: {
          day_number?: number
          description?: string | null
          end_time?: string | null
          event_id?: string
          id?: string
          start_time?: string | null
          title?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "event_schedule_event_id_fkey"
            columns: ["event_id"]
            isOneToOne: false
            referencedRelation: "events"
            referencedColumns: ["id"]
          },
        ]
      }
      events: {
        Row: {
          contact_email: string | null
          contact_phone: string | null
          contact_url: string | null
          cover_image_url: string | null
          created_at: string
          creator_id: string
          description: string | null
          end_date: string
          event_type: string
          group_id: string | null
          id: string
          is_paid: boolean
          is_public: boolean
          latitude: number | null
          location: string | null
          longitude: number | null
          max_participants: number
          start_date: string
          status: string
          title: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          contact_email?: string | null
          contact_phone?: string | null
          contact_url?: string | null
          cover_image_url?: string | null
          created_at?: string
          creator_id: string
          description?: string | null
          end_date: string
          event_type: string
          group_id?: string | null
          id?: string
          is_paid?: boolean
          is_public?: boolean
          latitude?: number | null
          location?: string | null
          longitude?: number | null
          max_participants?: number
          start_date: string
          status?: string
          title: string
          updated_at?: string
        }
        Update: {
          contact_email?: string | null
          contact_phone?: string | null
          contact_url?: string | null
          cover_image_url?: string | null
          created_at?: string
          creator_id?: string
          description?: string | null
          end_date?: string
          event_type?: string
          group_id?: string | null
          id?: string
          is_paid?: boolean
          is_public?: boolean
          latitude?: number | null
          location?: string | null
          longitude?: number | null
          max_participants?: number
          start_date?: string
          status?: string
          title?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "events_group_id_fkey"
            columns: ["group_id"]
            isOneToOne: false
            referencedRelation: "groups"
            referencedColumns: ["id"]
          },
        ]
      }
      feedback: {
        Row: {
          admin_notes: string | null
          category: string
          created_at: string
          id: string
          message: string
          status: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          admin_notes?: string | null
          category: string
          created_at?: string
          id?: string
          message: string
          status?: string
          updated_at?: string
          user_id: string
        }
        Update: {
          admin_notes?: string | null
          category?: string
          created_at?: string
          id?: string
          message?: string
          status?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      follows: {
        Row: {
          created_at: string
          follower_id: string
          following_id: string
          id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          follower_id: string
          following_id: string
          id?: string
        }
        Update: {
          created_at?: string
          follower_id?: string
          following_id?: string
          id?: string
        }
        Relationships: []
      }
      group_members: {
        Row: {
          group_id: string
          id: string
          joined_at: string
          role: string
          status: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          group_id: string
          id?: string
          joined_at?: string
          role?: string
          status?: string
          user_id: string
        }
        Update: {
          group_id?: string
          id?: string
          joined_at?: string
          role?: string
          status?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "group_members_group_id_fkey"
            columns: ["group_id"]
            isOneToOne: false
            referencedRelation: "groups"
            referencedColumns: ["id"]
          },
        ]
      }
      group_tags: {
        Row: {
          group_id: string
          id: string
          tag: string
        }
        ComputedFields: never
        Insert: {
          group_id: string
          id?: string
          tag: string
        }
        Update: {
          group_id?: string
          id?: string
          tag?: string
        }
        Relationships: [
          {
            foreignKeyName: "group_tags_group_id_fkey"
            columns: ["group_id"]
            isOneToOne: false
            referencedRelation: "groups"
            referencedColumns: ["id"]
          },
        ]
      }
      groups: {
        Row: {
          activity_type: string
          avatar_url: string | null
          created_at: string
          created_by: string
          description: string | null
          group_type: string
          id: string
          is_public: boolean
          latitude: number | null
          location: string
          longitude: number | null
          name: string
          requires_approval: boolean
          updated_at: string
          verification_requested: boolean
          verified: boolean
        }
        ComputedFields: never
        Insert: {
          activity_type: string
          avatar_url?: string | null
          created_at?: string
          created_by: string
          description?: string | null
          group_type?: string
          id?: string
          is_public?: boolean
          latitude?: number | null
          location: string
          longitude?: number | null
          name: string
          requires_approval?: boolean
          updated_at?: string
          verification_requested?: boolean
          verified?: boolean
        }
        Update: {
          activity_type?: string
          avatar_url?: string | null
          created_at?: string
          created_by?: string
          description?: string | null
          group_type?: string
          id?: string
          is_public?: boolean
          latitude?: number | null
          location?: string
          longitude?: number | null
          name?: string
          requires_approval?: boolean
          updated_at?: string
          verification_requested?: boolean
          verified?: boolean
        }
        Relationships: []
      }
      messages: {
        Row: {
          content: string
          conversation_id: string
          created_at: string
          deleted_at: string | null
          edited_at: string | null
          id: string
          sender_id: string
        }
        ComputedFields: never
        Insert: {
          content: string
          conversation_id: string
          created_at?: string
          deleted_at?: string | null
          edited_at?: string | null
          id?: string
          sender_id: string
        }
        Update: {
          content?: string
          conversation_id?: string
          created_at?: string
          deleted_at?: string | null
          edited_at?: string | null
          id?: string
          sender_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "messages_conversation_id_fkey"
            columns: ["conversation_id"]
            isOneToOne: false
            referencedRelation: "conversations"
            referencedColumns: ["id"]
          },
        ]
      }
      newsletter_sync: {
        Row: {
          email_status: string
          email_status_updated_at: string
          profile_id: string
          sender_id: string | null
          sent_at: string
          source: string
        }
        ComputedFields: never
        Insert: {
          email_status?: string
          email_status_updated_at?: string
          profile_id: string
          sender_id?: string | null
          sent_at?: string
          source?: string
        }
        Update: {
          email_status?: string
          email_status_updated_at?: string
          profile_id?: string
          sender_id?: string | null
          sent_at?: string
          source?: string
        }
        Relationships: [
          {
            foreignKeyName: "newsletter_sync_profile_id_fkey"
            columns: ["profile_id"]
            isOneToOne: true
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      notifications: {
        Row: {
          created_at: string | null
          id: string
          message: string
          metadata: Json | null
          read: boolean | null
          title: string
          type: Database["public"]["Enums"]["notification_type"]
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string | null
          id?: string
          message: string
          metadata?: Json | null
          read?: boolean | null
          title: string
          type: Database["public"]["Enums"]["notification_type"]
          user_id: string
        }
        Update: {
          created_at?: string | null
          id?: string
          message?: string
          metadata?: Json | null
          read?: boolean | null
          title?: string
          type?: Database["public"]["Enums"]["notification_type"]
          user_id?: string
        }
        Relationships: []
      }
      pending_chat_email_notifications: {
        Row: {
          conversation_id: string
          created_at: string
          first_unread_at: string
          first_unread_message_id: string
          id: string
          last_emailed_at: string | null
          scheduled_for: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          conversation_id: string
          created_at?: string
          first_unread_at?: string
          first_unread_message_id: string
          id?: string
          last_emailed_at?: string | null
          scheduled_for: string
          updated_at?: string
          user_id: string
        }
        Update: {
          conversation_id?: string
          created_at?: string
          first_unread_at?: string
          first_unread_message_id?: string
          id?: string
          last_emailed_at?: string | null
          scheduled_for?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "pending_chat_email_notifications_conversation_id_fkey"
            columns: ["conversation_id"]
            isOneToOne: false
            referencedRelation: "conversations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "pending_chat_email_notifications_first_unread_message_id_fkey"
            columns: ["first_unread_message_id"]
            isOneToOne: false
            referencedRelation: "messages"
            referencedColumns: ["id"]
          },
        ]
      }
      personal_bests: {
        Row: {
          created_at: string
          id: string
          max_depth_cwt: number | null
          max_dynamic_dnf: number | null
          max_dynamic_dyn: number | null
          max_fim: number | null
          max_static_sta: number | null
          show_on_profile: boolean
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          max_depth_cwt?: number | null
          max_dynamic_dnf?: number | null
          max_dynamic_dyn?: number | null
          max_fim?: number | null
          max_static_sta?: number | null
          show_on_profile?: boolean
          updated_at?: string
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          max_depth_cwt?: number | null
          max_dynamic_dnf?: number | null
          max_dynamic_dyn?: number | null
          max_fim?: number | null
          max_static_sta?: number | null
          show_on_profile?: boolean
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      profiles: {
        Row: {
          avatar_url: string | null
          bio: string | null
          birth_date: string | null
          birth_place: string | null
          created_at: string
          email: string
          email_notify_chat: boolean
          email_notify_group_activity: boolean
          freediving_since: number | null
          has_insurance: boolean
          id: string
          instructor_brevetto_label: string | null
          insurance_provider: string | null
          last_name: string | null
          location: string | null
          marketing_consent: boolean
          name: string
          preferred_language: string
          preferred_language_chosen: boolean
          push_enabled: boolean
          push_notify_chat: boolean
          push_notify_social: boolean
          search_visibility: boolean
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          avatar_url?: string | null
          bio?: string | null
          birth_date?: string | null
          birth_place?: string | null
          created_at?: string
          email: string
          email_notify_chat?: boolean
          email_notify_group_activity?: boolean
          freediving_since?: number | null
          has_insurance?: boolean
          id?: string
          instructor_brevetto_label?: string | null
          insurance_provider?: string | null
          last_name?: string | null
          location?: string | null
          marketing_consent?: boolean
          name: string
          preferred_language?: string
          preferred_language_chosen?: boolean
          push_enabled?: boolean
          push_notify_chat?: boolean
          push_notify_social?: boolean
          search_visibility?: boolean
          updated_at?: string
          user_id: string
        }
        Update: {
          avatar_url?: string | null
          bio?: string | null
          birth_date?: string | null
          birth_place?: string | null
          created_at?: string
          email?: string
          email_notify_chat?: boolean
          email_notify_group_activity?: boolean
          freediving_since?: number | null
          has_insurance?: boolean
          id?: string
          instructor_brevetto_label?: string | null
          insurance_provider?: string | null
          last_name?: string | null
          location?: string | null
          marketing_consent?: boolean
          name?: string
          preferred_language?: string
          preferred_language_chosen?: boolean
          push_enabled?: boolean
          push_notify_chat?: boolean
          push_notify_social?: boolean
          search_visibility?: boolean
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      push_send_log: {
        Row: {
          created_at: string
          error_message: string | null
          id: string
          notification_id: string | null
          provider_message_id: string | null
          status: string
          token_id: string | null
          user_id: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          error_message?: string | null
          id?: string
          notification_id?: string | null
          provider_message_id?: string | null
          status: string
          token_id?: string | null
          user_id?: string | null
        }
        Update: {
          created_at?: string
          error_message?: string | null
          id?: string
          notification_id?: string | null
          provider_message_id?: string | null
          status?: string
          token_id?: string | null
          user_id?: string | null
        }
        Relationships: []
      }
      reviews: {
        Row: {
          comment: string | null
          created_at: string
          id: string
          rating: number
          reviewed_user_id: string
          reviewer_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          comment?: string | null
          created_at?: string
          id?: string
          rating: number
          reviewed_user_id: string
          reviewer_id: string
          updated_at?: string
        }
        Update: {
          comment?: string | null
          created_at?: string
          id?: string
          rating?: number
          reviewed_user_id?: string
          reviewer_id?: string
          updated_at?: string
        }
        Relationships: []
      }
      session_participants: {
        Row: {
          cancelled_at: string | null
          cancelled_by: string | null
          id: string
          joined_at: string
          session_id: string
          status: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          cancelled_at?: string | null
          cancelled_by?: string | null
          id?: string
          joined_at?: string
          session_id: string
          status?: string
          user_id: string
        }
        Update: {
          cancelled_at?: string | null
          cancelled_by?: string | null
          id?: string
          joined_at?: string
          session_id?: string
          status?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "session_participants_session_id_fkey"
            columns: ["session_id"]
            isOneToOne: false
            referencedRelation: "sessions"
            referencedColumns: ["id"]
          },
        ]
      }
      sessions: {
        Row: {
          cover_image_url: string | null
          created_at: string
          creator_id: string
          date_time: string
          description: string | null
          duration_minutes: number
          group_id: string | null
          id: string
          is_paid: boolean
          is_public: boolean
          level: string
          max_participants: number
          session_type: string
          spot_id: string | null
          status: string
          title: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          cover_image_url?: string | null
          created_at?: string
          creator_id: string
          date_time: string
          description?: string | null
          duration_minutes?: number
          group_id?: string | null
          id?: string
          is_paid?: boolean
          is_public?: boolean
          level: string
          max_participants?: number
          session_type: string
          spot_id?: string | null
          status?: string
          title: string
          updated_at?: string
        }
        Update: {
          cover_image_url?: string | null
          created_at?: string
          creator_id?: string
          date_time?: string
          description?: string | null
          duration_minutes?: number
          group_id?: string | null
          id?: string
          is_paid?: boolean
          is_public?: boolean
          level?: string
          max_participants?: number
          session_type?: string
          spot_id?: string | null
          status?: string
          title?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "sessions_group_id_fkey"
            columns: ["group_id"]
            isOneToOne: false
            referencedRelation: "groups"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "sessions_spot_id_fkey"
            columns: ["spot_id"]
            isOneToOne: false
            referencedRelation: "spots"
            referencedColumns: ["id"]
          },
        ]
      }
      signing_tokens: {
        Row: {
          created_at: string
          dive_log_id: string | null
          expires_at: string
          id: string
          token_hash: string
          used_at: string | null
          verifier_user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          dive_log_id?: string | null
          expires_at: string
          id?: string
          token_hash: string
          used_at?: string | null
          verifier_user_id: string
        }
        Update: {
          created_at?: string
          dive_log_id?: string | null
          expires_at?: string
          id?: string
          token_hash?: string
          used_at?: string | null
          verifier_user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "signing_tokens_dive_log_id_fkey"
            columns: ["dive_log_id"]
            isOneToOne: false
            referencedRelation: "dive_logs"
            referencedColumns: ["id"]
          },
        ]
      }
      spot_favorites: {
        Row: {
          created_at: string
          id: string
          spot_id: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          spot_id: string
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          spot_id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "spot_favorites_spot_id_fkey"
            columns: ["spot_id"]
            isOneToOne: false
            referencedRelation: "spots"
            referencedColumns: ["id"]
          },
        ]
      }
      spots: {
        Row: {
          cover_image_url: string | null
          created_at: string
          created_by: string | null
          description: string | null
          environment_type: string
          id: string
          latitude: number | null
          location: string
          longitude: number | null
          name: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          cover_image_url?: string | null
          created_at?: string
          created_by?: string | null
          description?: string | null
          environment_type: string
          id?: string
          latitude?: number | null
          location: string
          longitude?: number | null
          name: string
          updated_at?: string
        }
        Update: {
          cover_image_url?: string | null
          created_at?: string
          created_by?: string | null
          description?: string | null
          environment_type?: string
          id?: string
          latitude?: number | null
          location?: string
          longitude?: number | null
          name?: string
          updated_at?: string
        }
        Relationships: []
      }
      suppressed_emails: {
        Row: {
          created_at: string
          email: string
          id: string
          metadata: Json | null
          reason: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          email: string
          id?: string
          metadata?: Json | null
          reason: string
        }
        Update: {
          created_at?: string
          email?: string
          id?: string
          metadata?: Json | null
          reason?: string
        }
        Relationships: []
      }
      terms_acceptances: {
        Row: {
          accepted_at: string
          user_id: string
          version: string
        }
        ComputedFields: never
        Insert: {
          accepted_at?: string
          user_id: string
          version: string
        }
        Update: {
          accepted_at?: string
          user_id?: string
          version?: string
        }
        Relationships: [
          {
            foreignKeyName: "terms_acceptances_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: true
            referencedRelation: "profiles"
            referencedColumns: ["user_id"]
          },
        ]
      }
      training_presets: {
        Row: {
          config: NonNullable<Json>
          created_at: string
          custom_rows: Json | null
          id: string
          mode: string
          name: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          config: NonNullable<Json>
          created_at?: string
          custom_rows?: Json | null
          id?: string
          mode: string
          name: string
          user_id: string
        }
        Update: {
          config?: NonNullable<Json>
          created_at?: string
          custom_rows?: Json | null
          id?: string
          mode?: string
          name?: string
          user_id?: string
        }
        Relationships: []
      }
      training_profiles: {
        Row: {
          disclaimer_accepted_at: string | null
          personal_best_at: string | null
          personal_best_seconds: number | null
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          disclaimer_accepted_at?: string | null
          personal_best_at?: string | null
          personal_best_seconds?: number | null
          updated_at?: string
          user_id: string
        }
        Update: {
          disclaimer_accepted_at?: string | null
          personal_best_at?: string | null
          personal_best_seconds?: number | null
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      training_sessions: {
        Row: {
          completed: boolean
          created_at: string
          difficulty: string | null
          ended_at: string | null
          first_contraction_seconds: number | null
          id: string
          max_hold_seconds: number | null
          mode: string
          notes: string | null
          personal_best_seconds: number | null
          planned: NonNullable<Json>
          rating: number | null
          rounds: NonNullable<Json>
          share_id: string | null
          started_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          completed?: boolean
          created_at?: string
          difficulty?: string | null
          ended_at?: string | null
          first_contraction_seconds?: number | null
          id?: string
          max_hold_seconds?: number | null
          mode: string
          notes?: string | null
          personal_best_seconds?: number | null
          planned?: NonNullable<Json>
          rating?: number | null
          rounds?: NonNullable<Json>
          share_id?: string | null
          started_at: string
          user_id: string
        }
        Update: {
          completed?: boolean
          created_at?: string
          difficulty?: string | null
          ended_at?: string | null
          first_contraction_seconds?: number | null
          id?: string
          max_hold_seconds?: number | null
          mode?: string
          notes?: string | null
          personal_best_seconds?: number | null
          planned?: NonNullable<Json>
          rating?: number | null
          rounds?: NonNullable<Json>
          share_id?: string | null
          started_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "training_sessions_share_id_fkey"
            columns: ["share_id"]
            isOneToOne: false
            referencedRelation: "training_shares"
            referencedColumns: ["id"]
          },
        ]
      }
      training_shares: {
        Row: {
          author_id: string
          config: NonNullable<Json>
          created_at: string
          custom_rows: Json | null
          group_id: string
          id: string
          mode: string
          note: string | null
          steps: NonNullable<Json>
          title: string
        }
        ComputedFields: never
        Insert: {
          author_id: string
          config?: NonNullable<Json>
          created_at?: string
          custom_rows?: Json | null
          group_id: string
          id?: string
          mode: string
          note?: string | null
          steps?: NonNullable<Json>
          title: string
        }
        Update: {
          author_id?: string
          config?: NonNullable<Json>
          created_at?: string
          custom_rows?: Json | null
          group_id?: string
          id?: string
          mode?: string
          note?: string | null
          steps?: NonNullable<Json>
          title?: string
        }
        Relationships: [
          {
            foreignKeyName: "training_shares_author_id_fkey"
            columns: ["author_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["user_id"]
          },
          {
            foreignKeyName: "training_shares_group_id_fkey"
            columns: ["group_id"]
            isOneToOne: false
            referencedRelation: "groups"
            referencedColumns: ["id"]
          },
        ]
      }
      user_blocks: {
        Row: {
          blocked_id: string
          blocker_id: string
          created_at: string
        }
        ComputedFields: never
        Insert: {
          blocked_id: string
          blocker_id: string
          created_at?: string
        }
        Update: {
          blocked_id?: string
          blocker_id?: string
          created_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "user_blocks_blocked_id_fkey"
            columns: ["blocked_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["user_id"]
          },
          {
            foreignKeyName: "user_blocks_blocker_id_fkey"
            columns: ["blocker_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["user_id"]
          },
        ]
      }
      user_roles: {
        Row: {
          created_at: string
          id: string
          role: Database["public"]["Enums"]["app_role"]
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          role?: Database["public"]["Enums"]["app_role"]
          updated_at?: string
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          role?: Database["public"]["Enums"]["app_role"]
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      waitlist: {
        Row: {
          created_at: string
          email: string
          id: string
          language: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          email: string
          id?: string
          language?: string
        }
        Update: {
          created_at?: string
          email?: string
          id?: string
          language?: string
        }
        Relationships: []
      }
    }
    Views: {
      anonymous_reviews: {
        Row: {
          comment: string | null
          created_at: string | null
          id: string | null
          rating: number | null
          reviewed_user_id: string | null
          updated_at: string | null
        }
        ComputedFields: never
        Insert: {
          comment?: string | null
          created_at?: string | null
          id?: string | null
          rating?: number | null
          reviewed_user_id?: string | null
          updated_at?: string | null
        }
        Update: {
          comment?: string | null
          created_at?: string | null
          id?: string | null
          rating?: number | null
          reviewed_user_id?: string | null
          updated_at?: string | null
        }
        Relationships: []
      }
    }
    Functions: {
      add_conversation_member: {
        Args: { _conversation_id: string; _user_id: string }
        Returns: undefined
      }
      admin_profile_emails: {
        Args: { p_user_ids: string[] }
        Returns: {
          email: string
          user_id: string
        }[]
      }
      admin_search_profiles: {
        Args: { p_limit: number; p_offset: number; p_search: string }
        Returns: Json
      }
      archive_push_to_dlq: {
        Args: { message_id: number; payload: Json }
        Returns: undefined
      }
      brevetto_label_of: { Args: { _user_id: string }; Returns: string }
      can_review_user: {
        Args: { _reviewer_id: string; _target_id: string }
        Returns: boolean
      }
      can_view_dive_log: {
        Args: { _log_id: string; _uid: string }
        Returns: boolean
      }
      check_client_notification: {
        Args: { _m: Json; _r: string; _s: string; _type: string }
        Returns: {
          message: string
          meta: Json
          ok: boolean
          title: string
        }[]
      }
      course_participant_counts: {
        Args: { _ids: string[] }
        Returns: {
          confirmed_count: number
          course_id: string
        }[]
      }
      delete_course_cascade: {
        Args: { _course_id: string }
        Returns: {
          title: string
          user_id: string
        }[]
      }
      delete_email: {
        Args: { message_id: number; queue_name: string }
        Returns: boolean
      }
      delete_event_cascade: {
        Args: { _event_id: string }
        Returns: {
          title: string
          user_id: string
        }[]
      }
      delete_group_cascade: {
        Args: { _group_id: string }
        Returns: {
          title: string
          user_id: string
        }[]
      }
      delete_group_internal: { Args: { _group_id: string }; Returns: undefined }
      delete_own_spot: { Args: { _spot_id: string }; Returns: undefined }
      delete_push: { Args: { message_id: number }; Returns: boolean }
      delete_session_cascade: {
        Args: { _session_id: string }
        Returns: {
          title: string
          user_id: string
        }[]
      }
      delete_user_account: { Args: { _uid: string }; Returns: undefined }
      dive_log_origin: {
        Args: { _log_id: string }
        Returns: {
          kind: string
          ref_id: string
          title: string
        }[]
      }
      email_queue_dispatch: {
        Args: Record<PropertyKey, never>
        Returns: undefined
      }
      enqueue_email: {
        Args: { payload: Json; queue_name: string }
        Returns: number
      }
      ensure_profile: { Args: Record<PropertyKey, never>; Returns: undefined }
      event_participant_counts: {
        Args: { _ids: string[] }
        Returns: {
          confirmed_count: number
          event_id: string
        }[]
      }
      find_conversation_by_event: {
        Args: { _event_id: string }
        Returns: string
      }
      find_conversation_by_group: {
        Args: { _group_id: string }
        Returns: string
      }
      find_conversation_by_session: {
        Args: { _session_id: string }
        Returns: string
      }
      full_name_of: { Args: { _last: string; _name: string }; Returns: string }
      get_my_profile: {
        Args: Record<PropertyKey, never>
        Returns: {
          avatar_url: string | null
          bio: string | null
          birth_date: string | null
          birth_place: string | null
          created_at: string
          email: string
          email_notify_chat: boolean
          email_notify_group_activity: boolean
          freediving_since: number | null
          has_insurance: boolean
          id: string
          instructor_brevetto_label: string | null
          insurance_provider: string | null
          last_name: string | null
          location: string | null
          marketing_consent: boolean
          name: string
          preferred_language: string
          preferred_language_chosen: boolean
          push_enabled: boolean
          push_notify_chat: boolean
          push_notify_social: boolean
          search_visibility: boolean
          updated_at: string
          user_id: string
        }[]
        SetofOptions: {
          from: "*"
          to: "profiles"
          isOneToOne: false
          isSetofReturn: true
        }
      }
      get_user_role: {
        Args: { _user_id: string }
        Returns: Database["public"]["Enums"]["app_role"]
      }
      group_member_counts: {
        Args: { _ids: string[] }
        Returns: {
          group_id: string
          member_count: number
        }[]
      }
      has_role: {
        Args: {
          _role: Database["public"]["Enums"]["app_role"]
          _user_id: string
        }
        Returns: boolean
      }
      is_approved_group_member: {
        Args: { _group_id: string; _user_id: string }
        Returns: boolean
      }
      is_blocked_between: { Args: { _a: string; _b: string }; Returns: boolean }
      is_conversation_participant: {
        Args: { _conversation_id: string; _user_id: string }
        Returns: boolean
      }
      is_course_participant: {
        Args: { _course_id: string; _user_id: string }
        Returns: boolean
      }
      is_dive_register_manager: {
        Args: { _register_id: string; _uid: string }
        Returns: boolean
      }
      is_event_participant: {
        Args: { _event_id: string; _user_id: string }
        Returns: boolean
      }
      is_group_member: {
        Args: { _group_id: string; _user_id: string }
        Returns: boolean
      }
      is_group_owner: {
        Args: { _group_id: string; _user_id: string }
        Returns: boolean
      }
      is_session_participant: {
        Args: { _session_id: string; _user_id: string }
        Returns: boolean
      }
      is_verified_group_owner: { Args: { _user_id: string }; Returns: boolean }
      move_to_dlq: {
        Args: {
          dlq_name: string
          message_id: number
          payload: Json
          source_queue: string
        }
        Returns: number
      }
      notification_route: {
        Args: { p_meta: Json; p_type: string }
        Returns: string
      }
      read_email_batch: {
        Args: { batch_size: number; queue_name: string; vt: number }
        Returns: {
          message: Json
          msg_id: number
          read_ct: number
        }[]
      }
      read_push_batch: {
        Args: { batch_size: number; vt: number }
        Returns: {
          message: Json
          msg_id: number
          read_ct: number
        }[]
      }
      register_has_started: { Args: { _register_id: string }; Returns: boolean }
      register_push_token: {
        Args: {
          p_app_version?: string
          p_device_id?: string
          p_locale?: string
          p_platform: string
          p_token: string
        }
        Returns: undefined
      }
      rejoin_course: { Args: { _course_id: string }; Returns: string }
      rejoin_event: { Args: { _event_id: string }; Returns: string }
      rejoin_session: { Args: { _session_id: string }; Returns: string }
      request_log_signature: {
        Args: { _instructor_user_id: string; _log_id: string }
        Returns: string
      }
      revoke_push_token: { Args: { p_token: string }; Returns: undefined }
      search_all: {
        Args: {
          p_detect_place?: boolean
          p_environments?: string[]
          p_from?: string
          p_group_types?: string[]
          p_kinds?: string[]
          p_lat?: number
          p_limit?: number
          p_lon?: number
          p_place?: string
          p_radius_km?: number
          p_text?: string
          p_to?: string
        }
        Returns: Json
      }
      search_distance_km: {
        Args: { lat1: number; lat2: number; lon1: number; lon2: number }
        Returns: number
      }
      search_instructors: {
        Args: { _q: string }
        Returns: {
          instructor_brevetto_label: string
          last_name: string
          name: string
          user_id: string
        }[]
      }
      search_norm: { Args: { p: string }; Returns: string }
      search_resolve_place: {
        Args: { p_fuzzy?: boolean; p_place: string }
        Returns: {
          label: string
          latitude: number
          longitude: number
          match_count: number
          match_rank: number
        }[]
      }
      session_participant_counts: {
        Args: { _ids: string[] }
        Returns: {
          confirmed_count: number
          reserved_count: number
          session_id: string
        }[]
      }
      sign_libretti_group: {
        Args: { _group_id: string; _register_id: string }
        Returns: number
      }
      sign_participants: {
        Args: { _participant_ids?: string[]; _register_id: string }
        Returns: number
      }
      sign_requested_log: { Args: { _log_id: string }; Returns: boolean }
      training_share_completions: {
        Args: { _share_id: string }
        Returns: {
          completed_count: number
          last_completed_at: string
          user_id: string
        }[]
      }
    }
    Enums: {
      app_role: "regular" | "certified" | "instructor" | "admin"
      certification_status:
        | "not_submitted"
        | "pending"
        | "approved"
        | "rejected"
      notification_type:
        | "session_join_request"
        | "session_request_approved"
        | "session_request_rejected"
        | "session_cancelled"
        | "group_join_request"
        | "group_request_approved"
        | "new_follower"
        | "group_verification_request"
        | "course_join_request"
        | "course_request_approved"
        | "course_request_rejected"
        | "event_join_request"
        | "event_request_approved"
        | "event_request_rejected"
        | "event_cancelled"
        | "course_cancelled"
        | "group_deleted"
        | "signature_reminder"
        | "signature_request"
        | "dive_log_signed"
        | "register_closed"
        | "dive_log_created"
        | "group_activity_published"
        | "group_member_joined"
        | "group_verification_rejected"
        | "session_rescheduled"
        | "event_rescheduled"
        | "course_rescheduled"
        | "training_shared"
        | "content_report"
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
}

type DatabaseWithoutInternals = Omit<Database, "__InternalSupabase">

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] &
        DefaultSchema["Views"])
    ? (DefaultSchema["Tables"] &
        DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R
      }
      ? R
      : never
    : never

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Insert: infer I
      }
      ? I
      : never
    : never

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Update: infer U
      }
      ? U
      : never
    : never

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    | keyof DefaultSchema["Enums"]
    | { schema: keyof DatabaseWithoutInternals },
  EnumName extends (DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never) = never,
> = DefaultSchemaEnumNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
    ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
    : never

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends (PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never) = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never

export const Constants = {
  public: {
    Enums: {
      app_role: ["regular", "certified", "instructor", "admin"],
      certification_status: [
        "not_submitted",
        "pending",
        "approved",
        "rejected",
      ],
      notification_type: [
        "session_join_request",
        "session_request_approved",
        "session_request_rejected",
        "session_cancelled",
        "group_join_request",
        "group_request_approved",
        "new_follower",
        "group_verification_request",
        "course_join_request",
        "course_request_approved",
        "course_request_rejected",
        "event_join_request",
        "event_request_approved",
        "event_request_rejected",
        "event_cancelled",
        "course_cancelled",
        "group_deleted",
        "signature_reminder",
        "signature_request",
        "dive_log_signed",
        "register_closed",
        "dive_log_created",
        "group_activity_published",
        "group_member_joined",
        "group_verification_rejected",
        "session_rescheduled",
        "event_rescheduled",
        "course_rescheduled",
        "training_shared",
        "content_report",
      ],
    },
  },
} as const
