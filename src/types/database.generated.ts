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
    PostgrestVersion: "14.17"
  }
  public: {
    Tables: {
      admin_actions: {
        Row: {
          action: string
          actor_id: string | null
          created_at: string
          id: string
          metadata: NonNullable<Json>
          reason: string
          subject_id: string | null
          subject_type: string
        }
        ComputedFields: never
        Insert: {
          action: string
          actor_id?: string | null
          created_at?: string
          id?: string
          metadata?: NonNullable<Json>
          reason: string
          subject_id?: string | null
          subject_type: string
        }
        Update: {
          action?: string
          actor_id?: string | null
          created_at?: string
          id?: string
          metadata?: NonNullable<Json>
          reason?: string
          subject_id?: string | null
          subject_type?: string
        }
        Relationships: [
          {
            foreignKeyName: "admin_actions_actor_id_fkey"
            columns: ["actor_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "admin_actions_actor_id_fkey"
            columns: ["actor_id"]
            isOneToOne: false
            referencedRelation: "v_profile_network"
            referencedColumns: ["profile_id"]
          },
        ]
      }
      analytics_events: {
        Row: {
          created_at: string
          id: number
          name: string
          profile_id: string | null
          props: NonNullable<Json>
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: number
          name: string
          profile_id?: string | null
          props?: NonNullable<Json>
        }
        Update: {
          created_at?: string
          id?: number
          name?: string
          profile_id?: string | null
          props?: NonNullable<Json>
        }
        Relationships: [
          {
            foreignKeyName: "analytics_events_profile_id_fkey"
            columns: ["profile_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "analytics_events_profile_id_fkey"
            columns: ["profile_id"]
            isOneToOne: false
            referencedRelation: "v_profile_network"
            referencedColumns: ["profile_id"]
          },
        ]
      }
      application_assignments: {
        Row: {
          application_id: string
          assigned_at: string
          assigned_by: string | null
          assignee_id: string
        }
        ComputedFields: never
        Insert: {
          application_id: string
          assigned_at?: string
          assigned_by?: string | null
          assignee_id: string
        }
        Update: {
          application_id?: string
          assigned_at?: string
          assigned_by?: string | null
          assignee_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "application_assignments_application_id_fkey"
            columns: ["application_id"]
            isOneToOne: true
            referencedRelation: "applications"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "application_assignments_application_id_fkey"
            columns: ["application_id"]
            isOneToOne: true
            referencedRelation: "v_candidates"
            referencedColumns: ["application_id"]
          },
          {
            foreignKeyName: "application_assignments_application_id_fkey"
            columns: ["application_id"]
            isOneToOne: true
            referencedRelation: "v_casting_signals"
            referencedColumns: ["application_id"]
          },
          {
            foreignKeyName: "application_assignments_application_id_fkey"
            columns: ["application_id"]
            isOneToOne: true
            referencedRelation: "v_wall_roles"
            referencedColumns: ["application_id"]
          },
          {
            foreignKeyName: "application_assignments_assigned_by_fkey"
            columns: ["assigned_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "application_assignments_assigned_by_fkey"
            columns: ["assigned_by"]
            isOneToOne: false
            referencedRelation: "v_profile_network"
            referencedColumns: ["profile_id"]
          },
          {
            foreignKeyName: "application_assignments_assignee_id_fkey"
            columns: ["assignee_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "application_assignments_assignee_id_fkey"
            columns: ["assignee_id"]
            isOneToOne: false
            referencedRelation: "v_profile_network"
            referencedColumns: ["profile_id"]
          },
        ]
      }
      application_labels: {
        Row: {
          added_by: string | null
          application_id: string
          created_at: string
          label_id: string
        }
        ComputedFields: never
        Insert: {
          added_by?: string | null
          application_id: string
          created_at?: string
          label_id: string
        }
        Update: {
          added_by?: string | null
          application_id?: string
          created_at?: string
          label_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "application_labels_added_by_fkey"
            columns: ["added_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "application_labels_added_by_fkey"
            columns: ["added_by"]
            isOneToOne: false
            referencedRelation: "v_profile_network"
            referencedColumns: ["profile_id"]
          },
          {
            foreignKeyName: "application_labels_application_id_fkey"
            columns: ["application_id"]
            isOneToOne: false
            referencedRelation: "applications"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "application_labels_application_id_fkey"
            columns: ["application_id"]
            isOneToOne: false
            referencedRelation: "v_candidates"
            referencedColumns: ["application_id"]
          },
          {
            foreignKeyName: "application_labels_application_id_fkey"
            columns: ["application_id"]
            isOneToOne: false
            referencedRelation: "v_casting_signals"
            referencedColumns: ["application_id"]
          },
          {
            foreignKeyName: "application_labels_application_id_fkey"
            columns: ["application_id"]
            isOneToOne: false
            referencedRelation: "v_wall_roles"
            referencedColumns: ["application_id"]
          },
          {
            foreignKeyName: "application_labels_label_id_fkey"
            columns: ["label_id"]
            isOneToOne: false
            referencedRelation: "review_labels"
            referencedColumns: ["id"]
          },
        ]
      }
      application_media: {
        Row: {
          application_id: string
          media_asset_id: string
        }
        ComputedFields: never
        Insert: {
          application_id: string
          media_asset_id: string
        }
        Update: {
          application_id?: string
          media_asset_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "application_media_application_id_fkey"
            columns: ["application_id"]
            isOneToOne: false
            referencedRelation: "applications"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "application_media_application_id_fkey"
            columns: ["application_id"]
            isOneToOne: false
            referencedRelation: "v_candidates"
            referencedColumns: ["application_id"]
          },
          {
            foreignKeyName: "application_media_application_id_fkey"
            columns: ["application_id"]
            isOneToOne: false
            referencedRelation: "v_casting_signals"
            referencedColumns: ["application_id"]
          },
          {
            foreignKeyName: "application_media_application_id_fkey"
            columns: ["application_id"]
            isOneToOne: false
            referencedRelation: "v_wall_roles"
            referencedColumns: ["application_id"]
          },
          {
            foreignKeyName: "application_media_media_asset_id_fkey"
            columns: ["media_asset_id"]
            isOneToOne: false
            referencedRelation: "media_assets"
            referencedColumns: ["id"]
          },
        ]
      }
      application_transitions: {
        Row: {
          actor: string
          from_status: Database["public"]["Enums"]["application_status"]
          is_reversal: boolean
          to_status: Database["public"]["Enums"]["application_status"]
        }
        ComputedFields: never
        Insert: {
          actor: string
          from_status: Database["public"]["Enums"]["application_status"]
          is_reversal?: boolean
          to_status: Database["public"]["Enums"]["application_status"]
        }
        Update: {
          actor?: string
          from_status?: Database["public"]["Enums"]["application_status"]
          is_reversal?: boolean
          to_status?: Database["public"]["Enums"]["application_status"]
        }
        Relationships: []
      }
      applications: {
        Row: {
          created_at: string
          decided_at: string | null
          headshot_id: string | null
          id: string
          note: string | null
          role_id: string
          showreel_id: string | null
          source: string
          status: Database["public"]["Enums"]["application_status"]
          submitted_at: string | null
          talent_id: string
          updated_at: string
          viewed_at: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          decided_at?: string | null
          headshot_id?: string | null
          id?: string
          note?: string | null
          role_id: string
          showreel_id?: string | null
          source?: string
          status?: Database["public"]["Enums"]["application_status"]
          submitted_at?: string | null
          talent_id: string
          updated_at?: string
          viewed_at?: string | null
        }
        Update: {
          created_at?: string
          decided_at?: string | null
          headshot_id?: string | null
          id?: string
          note?: string | null
          role_id?: string
          showreel_id?: string | null
          source?: string
          status?: Database["public"]["Enums"]["application_status"]
          submitted_at?: string | null
          talent_id?: string
          updated_at?: string
          viewed_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "applications_headshot_id_fkey"
            columns: ["headshot_id"]
            isOneToOne: false
            referencedRelation: "media_assets"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "applications_role_id_fkey"
            columns: ["role_id"]
            isOneToOne: false
            referencedRelation: "roles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "applications_role_id_fkey"
            columns: ["role_id"]
            isOneToOne: false
            referencedRelation: "v_casting_signals"
            referencedColumns: ["role_id"]
          },
          {
            foreignKeyName: "applications_role_id_fkey"
            columns: ["role_id"]
            isOneToOne: false
            referencedRelation: "v_role_stats"
            referencedColumns: ["role_id"]
          },
          {
            foreignKeyName: "applications_role_id_fkey"
            columns: ["role_id"]
            isOneToOne: false
            referencedRelation: "v_wall_roles"
            referencedColumns: ["role_id"]
          },
          {
            foreignKeyName: "applications_showreel_id_fkey"
            columns: ["showreel_id"]
            isOneToOne: false
            referencedRelation: "media_assets"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "applications_talent_id_fkey"
            columns: ["talent_id"]
            isOneToOne: false
            referencedRelation: "talent_profiles"
            referencedColumns: ["profile_id"]
          },
          {
            foreignKeyName: "applications_talent_id_fkey"
            columns: ["talent_id"]
            isOneToOne: false
            referencedRelation: "v_talent_card"
            referencedColumns: ["profile_id"]
          },
        ]
      }
      blocks: {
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
            foreignKeyName: "blocks_blocked_id_fkey"
            columns: ["blocked_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "blocks_blocked_id_fkey"
            columns: ["blocked_id"]
            isOneToOne: false
            referencedRelation: "v_profile_network"
            referencedColumns: ["profile_id"]
          },
          {
            foreignKeyName: "blocks_blocker_id_fkey"
            columns: ["blocker_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "blocks_blocker_id_fkey"
            columns: ["blocker_id"]
            isOneToOne: false
            referencedRelation: "v_profile_network"
            referencedColumns: ["profile_id"]
          },
        ]
      }
      brief_extractions: {
        Row: {
          brief_video_id: string | null
          completed_at: string | null
          created_at: string
          created_by: string | null
          error: string | null
          fields: Json | null
          id: string
          language: string | null
          model: string | null
          org_id: string
          status: string
          target: string
          transcript: Json | null
          video_url: string
        }
        ComputedFields: never
        Insert: {
          brief_video_id?: string | null
          completed_at?: string | null
          created_at?: string
          created_by?: string | null
          error?: string | null
          fields?: Json | null
          id?: string
          language?: string | null
          model?: string | null
          org_id: string
          status?: string
          target: string
          transcript?: Json | null
          video_url: string
        }
        Update: {
          brief_video_id?: string | null
          completed_at?: string | null
          created_at?: string
          created_by?: string | null
          error?: string | null
          fields?: Json | null
          id?: string
          language?: string | null
          model?: string | null
          org_id?: string
          status?: string
          target?: string
          transcript?: Json | null
          video_url?: string
        }
        Relationships: [
          {
            foreignKeyName: "brief_extractions_brief_video_id_fkey"
            columns: ["brief_video_id"]
            isOneToOne: false
            referencedRelation: "brief_videos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "brief_extractions_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "brief_extractions_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "v_profile_network"
            referencedColumns: ["profile_id"]
          },
          {
            foreignKeyName: "brief_extractions_org_id_fkey"
            columns: ["org_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      brief_videos: {
        Row: {
          created_at: string
          duration_s: number | null
          id: string
          media_asset_id: string | null
          project_id: string
          recorded_by: string | null
          role_id: string | null
          updated_at: string
          url: string
          visibility: Database["public"]["Enums"]["brief_visibility"]
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          duration_s?: number | null
          id?: string
          media_asset_id?: string | null
          project_id: string
          recorded_by?: string | null
          role_id?: string | null
          updated_at?: string
          url: string
          visibility?: Database["public"]["Enums"]["brief_visibility"]
        }
        Update: {
          created_at?: string
          duration_s?: number | null
          id?: string
          media_asset_id?: string | null
          project_id?: string
          recorded_by?: string | null
          role_id?: string | null
          updated_at?: string
          url?: string
          visibility?: Database["public"]["Enums"]["brief_visibility"]
        }
        Relationships: [
          {
            foreignKeyName: "brief_videos_media_asset_id_fkey"
            columns: ["media_asset_id"]
            isOneToOne: false
            referencedRelation: "media_assets"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "brief_videos_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "brief_videos_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "v_casting_signals"
            referencedColumns: ["project_id"]
          },
          {
            foreignKeyName: "brief_videos_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "v_project_stats"
            referencedColumns: ["project_id"]
          },
          {
            foreignKeyName: "brief_videos_recorded_by_fkey"
            columns: ["recorded_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "brief_videos_recorded_by_fkey"
            columns: ["recorded_by"]
            isOneToOne: false
            referencedRelation: "v_profile_network"
            referencedColumns: ["profile_id"]
          },
          {
            foreignKeyName: "brief_videos_role_id_fkey"
            columns: ["role_id"]
            isOneToOne: false
            referencedRelation: "roles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "brief_videos_role_id_fkey"
            columns: ["role_id"]
            isOneToOne: false
            referencedRelation: "v_casting_signals"
            referencedColumns: ["role_id"]
          },
          {
            foreignKeyName: "brief_videos_role_id_fkey"
            columns: ["role_id"]
            isOneToOne: false
            referencedRelation: "v_role_stats"
            referencedColumns: ["role_id"]
          },
          {
            foreignKeyName: "brief_videos_role_id_fkey"
            columns: ["role_id"]
            isOneToOne: false
            referencedRelation: "v_wall_roles"
            referencedColumns: ["role_id"]
          },
        ]
      }
      callbacks: {
        Row: {
          application_id: string
          created_at: string
          created_by: string | null
          id: string
          instructions: string | null
          kind: Database["public"]["Enums"]["callback_kind"]
          location: string | null
          meeting_url: string | null
          message: string | null
          respond_by: string | null
          responded_at: string | null
          response: Database["public"]["Enums"]["callback_response"]
          response_note: string | null
          scheduled_at: string | null
          timezone: string | null
          title: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          application_id: string
          created_at?: string
          created_by?: string | null
          id?: string
          instructions?: string | null
          kind: Database["public"]["Enums"]["callback_kind"]
          location?: string | null
          meeting_url?: string | null
          message?: string | null
          respond_by?: string | null
          responded_at?: string | null
          response?: Database["public"]["Enums"]["callback_response"]
          response_note?: string | null
          scheduled_at?: string | null
          timezone?: string | null
          title?: string | null
          updated_at?: string
        }
        Update: {
          application_id?: string
          created_at?: string
          created_by?: string | null
          id?: string
          instructions?: string | null
          kind?: Database["public"]["Enums"]["callback_kind"]
          location?: string | null
          meeting_url?: string | null
          message?: string | null
          respond_by?: string | null
          responded_at?: string | null
          response?: Database["public"]["Enums"]["callback_response"]
          response_note?: string | null
          scheduled_at?: string | null
          timezone?: string | null
          title?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "callbacks_application_id_fkey"
            columns: ["application_id"]
            isOneToOne: false
            referencedRelation: "applications"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "callbacks_application_id_fkey"
            columns: ["application_id"]
            isOneToOne: false
            referencedRelation: "v_candidates"
            referencedColumns: ["application_id"]
          },
          {
            foreignKeyName: "callbacks_application_id_fkey"
            columns: ["application_id"]
            isOneToOne: false
            referencedRelation: "v_casting_signals"
            referencedColumns: ["application_id"]
          },
          {
            foreignKeyName: "callbacks_application_id_fkey"
            columns: ["application_id"]
            isOneToOne: false
            referencedRelation: "v_wall_roles"
            referencedColumns: ["application_id"]
          },
          {
            foreignKeyName: "callbacks_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "callbacks_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "v_profile_network"
            referencedColumns: ["profile_id"]
          },
        ]
      }
      candidate_notes: {
        Row: {
          application_id: string
          author_id: string
          body: string
          created_at: string
          id: string
          visibility: Database["public"]["Enums"]["note_visibility"]
        }
        ComputedFields: never
        Insert: {
          application_id: string
          author_id: string
          body: string
          created_at?: string
          id?: string
          visibility?: Database["public"]["Enums"]["note_visibility"]
        }
        Update: {
          application_id?: string
          author_id?: string
          body?: string
          created_at?: string
          id?: string
          visibility?: Database["public"]["Enums"]["note_visibility"]
        }
        Relationships: [
          {
            foreignKeyName: "candidate_notes_application_id_fkey"
            columns: ["application_id"]
            isOneToOne: false
            referencedRelation: "applications"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "candidate_notes_application_id_fkey"
            columns: ["application_id"]
            isOneToOne: false
            referencedRelation: "v_candidates"
            referencedColumns: ["application_id"]
          },
          {
            foreignKeyName: "candidate_notes_application_id_fkey"
            columns: ["application_id"]
            isOneToOne: false
            referencedRelation: "v_casting_signals"
            referencedColumns: ["application_id"]
          },
          {
            foreignKeyName: "candidate_notes_application_id_fkey"
            columns: ["application_id"]
            isOneToOne: false
            referencedRelation: "v_wall_roles"
            referencedColumns: ["application_id"]
          },
          {
            foreignKeyName: "candidate_notes_author_id_fkey"
            columns: ["author_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "candidate_notes_author_id_fkey"
            columns: ["author_id"]
            isOneToOne: false
            referencedRelation: "v_profile_network"
            referencedColumns: ["profile_id"]
          },
        ]
      }
      candidate_reviews: {
        Row: {
          application_id: string
          comment: string | null
          created_at: string
          id: string
          reviewer_id: string
          updated_at: string
          vote: Database["public"]["Enums"]["review_vote"]
        }
        ComputedFields: never
        Insert: {
          application_id: string
          comment?: string | null
          created_at?: string
          id?: string
          reviewer_id: string
          updated_at?: string
          vote: Database["public"]["Enums"]["review_vote"]
        }
        Update: {
          application_id?: string
          comment?: string | null
          created_at?: string
          id?: string
          reviewer_id?: string
          updated_at?: string
          vote?: Database["public"]["Enums"]["review_vote"]
        }
        Relationships: [
          {
            foreignKeyName: "candidate_reviews_application_id_fkey"
            columns: ["application_id"]
            isOneToOne: false
            referencedRelation: "applications"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "candidate_reviews_application_id_fkey"
            columns: ["application_id"]
            isOneToOne: false
            referencedRelation: "v_candidates"
            referencedColumns: ["application_id"]
          },
          {
            foreignKeyName: "candidate_reviews_application_id_fkey"
            columns: ["application_id"]
            isOneToOne: false
            referencedRelation: "v_casting_signals"
            referencedColumns: ["application_id"]
          },
          {
            foreignKeyName: "candidate_reviews_application_id_fkey"
            columns: ["application_id"]
            isOneToOne: false
            referencedRelation: "v_wall_roles"
            referencedColumns: ["application_id"]
          },
          {
            foreignKeyName: "candidate_reviews_reviewer_id_fkey"
            columns: ["reviewer_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "candidate_reviews_reviewer_id_fkey"
            columns: ["reviewer_id"]
            isOneToOne: false
            referencedRelation: "v_profile_network"
            referencedColumns: ["profile_id"]
          },
        ]
      }
      casting_calls: {
        Row: {
          compensation: string | null
          created_at: string
          created_by: string | null
          deadline_at: string | null
          description: string | null
          format: Database["public"]["Enums"]["casting_format"]
          id: string
          location: string | null
          project_id: string
          published_at: string | null
          status: Database["public"]["Enums"]["casting_status"]
          title: string
          updated_at: string
          visibility: Database["public"]["Enums"]["casting_visibility"]
        }
        ComputedFields: never
        Insert: {
          compensation?: string | null
          created_at?: string
          created_by?: string | null
          deadline_at?: string | null
          description?: string | null
          format?: Database["public"]["Enums"]["casting_format"]
          id?: string
          location?: string | null
          project_id: string
          published_at?: string | null
          status?: Database["public"]["Enums"]["casting_status"]
          title: string
          updated_at?: string
          visibility?: Database["public"]["Enums"]["casting_visibility"]
        }
        Update: {
          compensation?: string | null
          created_at?: string
          created_by?: string | null
          deadline_at?: string | null
          description?: string | null
          format?: Database["public"]["Enums"]["casting_format"]
          id?: string
          location?: string | null
          project_id?: string
          published_at?: string | null
          status?: Database["public"]["Enums"]["casting_status"]
          title?: string
          updated_at?: string
          visibility?: Database["public"]["Enums"]["casting_visibility"]
        }
        Relationships: [
          {
            foreignKeyName: "casting_calls_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "casting_calls_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "v_profile_network"
            referencedColumns: ["profile_id"]
          },
          {
            foreignKeyName: "casting_calls_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "casting_calls_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "v_casting_signals"
            referencedColumns: ["project_id"]
          },
          {
            foreignKeyName: "casting_calls_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "v_project_stats"
            referencedColumns: ["project_id"]
          },
        ]
      }
      casting_invites: {
        Row: {
          casting_call_id: string
          created_at: string
          id: string
          invited_by: string | null
          message: string | null
          talent_id: string
        }
        ComputedFields: never
        Insert: {
          casting_call_id: string
          created_at?: string
          id?: string
          invited_by?: string | null
          message?: string | null
          talent_id: string
        }
        Update: {
          casting_call_id?: string
          created_at?: string
          id?: string
          invited_by?: string | null
          message?: string | null
          talent_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "casting_invites_casting_call_id_fkey"
            columns: ["casting_call_id"]
            isOneToOne: false
            referencedRelation: "casting_calls"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "casting_invites_casting_call_id_fkey"
            columns: ["casting_call_id"]
            isOneToOne: false
            referencedRelation: "v_casting_signals"
            referencedColumns: ["casting_call_id"]
          },
          {
            foreignKeyName: "casting_invites_invited_by_fkey"
            columns: ["invited_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "casting_invites_invited_by_fkey"
            columns: ["invited_by"]
            isOneToOne: false
            referencedRelation: "v_profile_network"
            referencedColumns: ["profile_id"]
          },
          {
            foreignKeyName: "casting_invites_talent_id_fkey"
            columns: ["talent_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "casting_invites_talent_id_fkey"
            columns: ["talent_id"]
            isOneToOne: false
            referencedRelation: "v_profile_network"
            referencedColumns: ["profile_id"]
          },
        ]
      }
      client_errors: {
        Row: {
          id: number
          kind: string
          message: string
          occurred_at: string
          profile_id: string | null
          release: string | null
          route: string | null
          stack: string | null
          user_agent: string | null
        }
        ComputedFields: never
        Insert: {
          id?: number
          kind: string
          message: string
          occurred_at?: string
          profile_id?: string | null
          release?: string | null
          route?: string | null
          stack?: string | null
          user_agent?: string | null
        }
        Update: {
          id?: number
          kind?: string
          message?: string
          occurred_at?: string
          profile_id?: string | null
          release?: string | null
          route?: string | null
          stack?: string | null
          user_agent?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "client_errors_profile_id_fkey"
            columns: ["profile_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "client_errors_profile_id_fkey"
            columns: ["profile_id"]
            isOneToOne: false
            referencedRelation: "v_profile_network"
            referencedColumns: ["profile_id"]
          },
        ]
      }
      consents: {
        Row: {
          granted_at: string
          id: string
          kind: string
          profile_id: string
          revoked_at: string | null
          source: string
          version: string
        }
        ComputedFields: never
        Insert: {
          granted_at?: string
          id?: string
          kind: string
          profile_id: string
          revoked_at?: string | null
          source?: string
          version: string
        }
        Update: {
          granted_at?: string
          id?: string
          kind?: string
          profile_id?: string
          revoked_at?: string | null
          source?: string
          version?: string
        }
        Relationships: [
          {
            foreignKeyName: "consents_profile_id_fkey"
            columns: ["profile_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "consents_profile_id_fkey"
            columns: ["profile_id"]
            isOneToOne: false
            referencedRelation: "v_profile_network"
            referencedColumns: ["profile_id"]
          },
        ]
      }
      conversation_members: {
        Row: {
          conversation_id: string
          created_at: string
          last_read_at: string | null
          profile_id: string
        }
        ComputedFields: never
        Insert: {
          conversation_id: string
          created_at?: string
          last_read_at?: string | null
          profile_id: string
        }
        Update: {
          conversation_id?: string
          created_at?: string
          last_read_at?: string | null
          profile_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "conversation_members_conversation_id_fkey"
            columns: ["conversation_id"]
            isOneToOne: false
            referencedRelation: "conversations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "conversation_members_profile_id_fkey"
            columns: ["profile_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "conversation_members_profile_id_fkey"
            columns: ["profile_id"]
            isOneToOne: false
            referencedRelation: "v_profile_network"
            referencedColumns: ["profile_id"]
          },
        ]
      }
      conversations: {
        Row: {
          context_id: string | null
          context_type: Database["public"]["Enums"]["conversation_context"]
          created_at: string
          created_by: string | null
          id: string
          last_message_at: string
          org_id: string | null
          subject: string | null
        }
        ComputedFields: never
        Insert: {
          context_id?: string | null
          context_type?: Database["public"]["Enums"]["conversation_context"]
          created_at?: string
          created_by?: string | null
          id?: string
          last_message_at?: string
          org_id?: string | null
          subject?: string | null
        }
        Update: {
          context_id?: string | null
          context_type?: Database["public"]["Enums"]["conversation_context"]
          created_at?: string
          created_by?: string | null
          id?: string
          last_message_at?: string
          org_id?: string | null
          subject?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "conversations_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "conversations_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "v_profile_network"
            referencedColumns: ["profile_id"]
          },
          {
            foreignKeyName: "conversations_org_id_fkey"
            columns: ["org_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      credits: {
        Row: {
          category: string | null
          company: string | null
          created_at: string
          director: string | null
          id: string
          location: string | null
          role_name: string | null
          sort_order: number
          talent_id: string
          title: string
          url: string | null
          year: string | null
        }
        ComputedFields: never
        Insert: {
          category?: string | null
          company?: string | null
          created_at?: string
          director?: string | null
          id?: string
          location?: string | null
          role_name?: string | null
          sort_order?: number
          talent_id: string
          title: string
          url?: string | null
          year?: string | null
        }
        Update: {
          category?: string | null
          company?: string | null
          created_at?: string
          director?: string | null
          id?: string
          location?: string | null
          role_name?: string | null
          sort_order?: number
          talent_id?: string
          title?: string
          url?: string | null
          year?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "credits_talent_id_fkey"
            columns: ["talent_id"]
            isOneToOne: false
            referencedRelation: "talent_profiles"
            referencedColumns: ["profile_id"]
          },
          {
            foreignKeyName: "credits_talent_id_fkey"
            columns: ["talent_id"]
            isOneToOne: false
            referencedRelation: "v_talent_card"
            referencedColumns: ["profile_id"]
          },
        ]
      }
      deletion_requests: {
        Row: {
          completed_at: string | null
          completed_by: string | null
          id: string
          profile_id: string
          reason: string | null
          requested_at: string
        }
        ComputedFields: never
        Insert: {
          completed_at?: string | null
          completed_by?: string | null
          id?: string
          profile_id: string
          reason?: string | null
          requested_at?: string
        }
        Update: {
          completed_at?: string | null
          completed_by?: string | null
          id?: string
          profile_id?: string
          reason?: string | null
          requested_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "deletion_requests_completed_by_fkey"
            columns: ["completed_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "deletion_requests_completed_by_fkey"
            columns: ["completed_by"]
            isOneToOne: false
            referencedRelation: "v_profile_network"
            referencedColumns: ["profile_id"]
          },
          {
            foreignKeyName: "deletion_requests_profile_id_fkey"
            columns: ["profile_id"]
            isOneToOne: true
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "deletion_requests_profile_id_fkey"
            columns: ["profile_id"]
            isOneToOne: true
            referencedRelation: "v_profile_network"
            referencedColumns: ["profile_id"]
          },
        ]
      }
      email_outbox: {
        Row: {
          created_at: string
          detail: string | null
          html: string
          id: string
          invite_id: string | null
          kind: string
          notification_id: string | null
          request_id: number | null
          sent_at: string | null
          status: string
          subject: string
          to_email: string
          to_name: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          detail?: string | null
          html: string
          id?: string
          invite_id?: string | null
          kind: string
          notification_id?: string | null
          request_id?: number | null
          sent_at?: string | null
          status?: string
          subject: string
          to_email: string
          to_name?: string | null
        }
        Update: {
          created_at?: string
          detail?: string | null
          html?: string
          id?: string
          invite_id?: string | null
          kind?: string
          notification_id?: string | null
          request_id?: number | null
          sent_at?: string | null
          status?: string
          subject?: string
          to_email?: string
          to_name?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "email_outbox_invite_id_fkey"
            columns: ["invite_id"]
            isOneToOne: false
            referencedRelation: "organization_invites"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "email_outbox_notification_id_fkey"
            columns: ["notification_id"]
            isOneToOne: false
            referencedRelation: "notifications"
            referencedColumns: ["id"]
          },
        ]
      }
      events: {
        Row: {
          actor_id: string | null
          after: Json | null
          before: Json | null
          entity_id: string
          entity_type: string
          id: number
          metadata: NonNullable<Json>
          occurred_at: string
          org_id: string | null
          project_id: string | null
          role_id: string | null
          source: string
          subject_id: string | null
          type: string
        }
        ComputedFields: never
        Insert: {
          actor_id?: string | null
          after?: Json | null
          before?: Json | null
          entity_id: string
          entity_type: string
          id?: number
          metadata?: NonNullable<Json>
          occurred_at?: string
          org_id?: string | null
          project_id?: string | null
          role_id?: string | null
          source?: string
          subject_id?: string | null
          type: string
        }
        Update: {
          actor_id?: string | null
          after?: Json | null
          before?: Json | null
          entity_id?: string
          entity_type?: string
          id?: number
          metadata?: NonNullable<Json>
          occurred_at?: string
          org_id?: string | null
          project_id?: string | null
          role_id?: string | null
          source?: string
          subject_id?: string | null
          type?: string
        }
        Relationships: [
          {
            foreignKeyName: "events_actor_id_fkey"
            columns: ["actor_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "events_actor_id_fkey"
            columns: ["actor_id"]
            isOneToOne: false
            referencedRelation: "v_profile_network"
            referencedColumns: ["profile_id"]
          },
          {
            foreignKeyName: "events_org_id_fkey"
            columns: ["org_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "events_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "events_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "v_casting_signals"
            referencedColumns: ["project_id"]
          },
          {
            foreignKeyName: "events_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "v_project_stats"
            referencedColumns: ["project_id"]
          },
          {
            foreignKeyName: "events_role_id_fkey"
            columns: ["role_id"]
            isOneToOne: false
            referencedRelation: "roles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "events_role_id_fkey"
            columns: ["role_id"]
            isOneToOne: false
            referencedRelation: "v_casting_signals"
            referencedColumns: ["role_id"]
          },
          {
            foreignKeyName: "events_role_id_fkey"
            columns: ["role_id"]
            isOneToOne: false
            referencedRelation: "v_role_stats"
            referencedColumns: ["role_id"]
          },
          {
            foreignKeyName: "events_role_id_fkey"
            columns: ["role_id"]
            isOneToOne: false
            referencedRelation: "v_wall_roles"
            referencedColumns: ["role_id"]
          },
          {
            foreignKeyName: "events_subject_id_fkey"
            columns: ["subject_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "events_subject_id_fkey"
            columns: ["subject_id"]
            isOneToOne: false
            referencedRelation: "v_profile_network"
            referencedColumns: ["profile_id"]
          },
        ]
      }
      follows: {
        Row: {
          created_at: string
          follower_id: string
          following_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          follower_id: string
          following_id: string
        }
        Update: {
          created_at?: string
          follower_id?: string
          following_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "follows_follower_id_fkey"
            columns: ["follower_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "follows_follower_id_fkey"
            columns: ["follower_id"]
            isOneToOne: false
            referencedRelation: "v_profile_network"
            referencedColumns: ["profile_id"]
          },
          {
            foreignKeyName: "follows_following_id_fkey"
            columns: ["following_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "follows_following_id_fkey"
            columns: ["following_id"]
            isOneToOne: false
            referencedRelation: "v_profile_network"
            referencedColumns: ["profile_id"]
          },
        ]
      }
      intelligence_settings: {
        Row: {
          deadline_horizon_hours: number
          engine_version: string
          id: boolean
          stale_floor_hours: number
          stale_multiplier: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          deadline_horizon_hours?: number
          engine_version?: string
          id?: boolean
          stale_floor_hours?: number
          stale_multiplier?: number
          updated_at?: string
        }
        Update: {
          deadline_horizon_hours?: number
          engine_version?: string
          id?: boolean
          stale_floor_hours?: number
          stale_multiplier?: number
          updated_at?: string
        }
        Relationships: []
      }
      languages: {
        Row: {
          code: string
          name: string
        }
        ComputedFields: never
        Insert: {
          code: string
          name: string
        }
        Update: {
          code?: string
          name?: string
        }
        Relationships: []
      }
      media_assets: {
        Row: {
          bucket: string
          bytes: number | null
          caption: string | null
          created_at: string
          duration_s: number | null
          height: number | null
          id: string
          kind: Database["public"]["Enums"]["media_kind"]
          mime: string | null
          owner_id: string
          path: string
          sort_order: number
          width: number | null
        }
        ComputedFields: never
        Insert: {
          bucket: string
          bytes?: number | null
          caption?: string | null
          created_at?: string
          duration_s?: number | null
          height?: number | null
          id?: string
          kind: Database["public"]["Enums"]["media_kind"]
          mime?: string | null
          owner_id: string
          path: string
          sort_order?: number
          width?: number | null
        }
        Update: {
          bucket?: string
          bytes?: number | null
          caption?: string | null
          created_at?: string
          duration_s?: number | null
          height?: number | null
          id?: string
          kind?: Database["public"]["Enums"]["media_kind"]
          mime?: string | null
          owner_id?: string
          path?: string
          sort_order?: number
          width?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "media_assets_owner_id_fkey"
            columns: ["owner_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "media_assets_owner_id_fkey"
            columns: ["owner_id"]
            isOneToOne: false
            referencedRelation: "v_profile_network"
            referencedColumns: ["profile_id"]
          },
        ]
      }
      messages: {
        Row: {
          body: string
          conversation_id: string
          created_at: string
          id: string
          sender_id: string
        }
        ComputedFields: never
        Insert: {
          body: string
          conversation_id: string
          created_at?: string
          id?: string
          sender_id: string
        }
        Update: {
          body?: string
          conversation_id?: string
          created_at?: string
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
          {
            foreignKeyName: "messages_sender_id_fkey"
            columns: ["sender_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "messages_sender_id_fkey"
            columns: ["sender_id"]
            isOneToOne: false
            referencedRelation: "v_profile_network"
            referencedColumns: ["profile_id"]
          },
        ]
      }
      notifications: {
        Row: {
          body: string | null
          created_at: string
          entity_id: string | null
          entity_type: string | null
          id: string
          read_at: string | null
          recipient_id: string
          title: string
          type: string
        }
        ComputedFields: never
        Insert: {
          body?: string | null
          created_at?: string
          entity_id?: string | null
          entity_type?: string | null
          id?: string
          read_at?: string | null
          recipient_id: string
          title: string
          type: string
        }
        Update: {
          body?: string | null
          created_at?: string
          entity_id?: string | null
          entity_type?: string | null
          id?: string
          read_at?: string | null
          recipient_id?: string
          title?: string
          type?: string
        }
        Relationships: [
          {
            foreignKeyName: "notifications_recipient_id_fkey"
            columns: ["recipient_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "notifications_recipient_id_fkey"
            columns: ["recipient_id"]
            isOneToOne: false
            referencedRelation: "v_profile_network"
            referencedColumns: ["profile_id"]
          },
        ]
      }
      organization_follows: {
        Row: {
          created_at: string
          org_id: string
          profile_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          org_id: string
          profile_id: string
        }
        Update: {
          created_at?: string
          org_id?: string
          profile_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "organization_follows_org_id_fkey"
            columns: ["org_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "organization_follows_profile_id_fkey"
            columns: ["profile_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "organization_follows_profile_id_fkey"
            columns: ["profile_id"]
            isOneToOne: false
            referencedRelation: "v_profile_network"
            referencedColumns: ["profile_id"]
          },
        ]
      }
      organization_invites: {
        Row: {
          accepted_at: string | null
          created_at: string
          email: string
          expires_at: string
          id: string
          invited_by: string | null
          org_id: string
          project_ids: string[]
          resent_at: string | null
          role: Database["public"]["Enums"]["org_role"]
          token: string
        }
        ComputedFields: never
        Insert: {
          accepted_at?: string | null
          created_at?: string
          email: string
          expires_at?: string
          id?: string
          invited_by?: string | null
          org_id: string
          project_ids?: string[]
          resent_at?: string | null
          role?: Database["public"]["Enums"]["org_role"]
          token?: string
        }
        Update: {
          accepted_at?: string | null
          created_at?: string
          email?: string
          expires_at?: string
          id?: string
          invited_by?: string | null
          org_id?: string
          project_ids?: string[]
          resent_at?: string | null
          role?: Database["public"]["Enums"]["org_role"]
          token?: string
        }
        Relationships: [
          {
            foreignKeyName: "organization_invites_invited_by_fkey"
            columns: ["invited_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "organization_invites_invited_by_fkey"
            columns: ["invited_by"]
            isOneToOne: false
            referencedRelation: "v_profile_network"
            referencedColumns: ["profile_id"]
          },
          {
            foreignKeyName: "organization_invites_org_id_fkey"
            columns: ["org_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      organization_members: {
        Row: {
          created_at: string
          org_id: string
          profile_id: string
          role: Database["public"]["Enums"]["org_role"]
          status: Database["public"]["Enums"]["member_status"]
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          org_id: string
          profile_id: string
          role?: Database["public"]["Enums"]["org_role"]
          status?: Database["public"]["Enums"]["member_status"]
        }
        Update: {
          created_at?: string
          org_id?: string
          profile_id?: string
          role?: Database["public"]["Enums"]["org_role"]
          status?: Database["public"]["Enums"]["member_status"]
        }
        Relationships: [
          {
            foreignKeyName: "organization_members_org_id_fkey"
            columns: ["org_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "organization_members_profile_id_fkey"
            columns: ["profile_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "organization_members_profile_id_fkey"
            columns: ["profile_id"]
            isOneToOne: false
            referencedRelation: "v_profile_network"
            referencedColumns: ["profile_id"]
          },
        ]
      }
      organizations: {
        Row: {
          city: string | null
          company_type: string | null
          country: string | null
          created_at: string
          created_by: string | null
          description: string | null
          id: string
          logo_url: string | null
          name: string
          slug: string
          suspended_reason: string | null
          updated_at: string
          verification_status: Database["public"]["Enums"]["org_verification"]
          verified_at: string | null
          website: string | null
        }
        ComputedFields: never
        Insert: {
          city?: string | null
          company_type?: string | null
          country?: string | null
          created_at?: string
          created_by?: string | null
          description?: string | null
          id?: string
          logo_url?: string | null
          name: string
          slug: string
          suspended_reason?: string | null
          updated_at?: string
          verification_status?: Database["public"]["Enums"]["org_verification"]
          verified_at?: string | null
          website?: string | null
        }
        Update: {
          city?: string | null
          company_type?: string | null
          country?: string | null
          created_at?: string
          created_by?: string | null
          description?: string | null
          id?: string
          logo_url?: string | null
          name?: string
          slug?: string
          suspended_reason?: string | null
          updated_at?: string
          verification_status?: Database["public"]["Enums"]["org_verification"]
          verified_at?: string | null
          website?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "organizations_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "organizations_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "v_profile_network"
            referencedColumns: ["profile_id"]
          },
        ]
      }
      post_likes: {
        Row: {
          created_at: string
          post_id: string
          profile_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          post_id: string
          profile_id: string
        }
        Update: {
          created_at?: string
          post_id?: string
          profile_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "post_likes_post_id_fkey"
            columns: ["post_id"]
            isOneToOne: false
            referencedRelation: "posts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "post_likes_profile_id_fkey"
            columns: ["profile_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "post_likes_profile_id_fkey"
            columns: ["profile_id"]
            isOneToOne: false
            referencedRelation: "v_profile_network"
            referencedColumns: ["profile_id"]
          },
        ]
      }
      posts: {
        Row: {
          author_id: string
          body: string
          created_at: string
          id: string
          media_asset_id: string | null
        }
        ComputedFields: never
        Insert: {
          author_id: string
          body: string
          created_at?: string
          id?: string
          media_asset_id?: string | null
        }
        Update: {
          author_id?: string
          body?: string
          created_at?: string
          id?: string
          media_asset_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "posts_author_id_fkey"
            columns: ["author_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "posts_author_id_fkey"
            columns: ["author_id"]
            isOneToOne: false
            referencedRelation: "v_profile_network"
            referencedColumns: ["profile_id"]
          },
          {
            foreignKeyName: "posts_media_asset_id_fkey"
            columns: ["media_asset_id"]
            isOneToOne: false
            referencedRelation: "media_assets"
            referencedColumns: ["id"]
          },
        ]
      }
      production_profiles: {
        Row: {
          created_at: string
          job_title: string | null
          phone: string | null
          profile_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          job_title?: string | null
          phone?: string | null
          profile_id: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          job_title?: string | null
          phone?: string | null
          profile_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "production_profiles_profile_id_fkey"
            columns: ["profile_id"]
            isOneToOne: true
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "production_profiles_profile_id_fkey"
            columns: ["profile_id"]
            isOneToOne: true
            referencedRelation: "v_profile_network"
            referencedColumns: ["profile_id"]
          },
        ]
      }
      profiles: {
        Row: {
          account_type: Database["public"]["Enums"]["account_type"] | null
          adult_confirmed_at: string | null
          avatar_url: string | null
          city: string | null
          country: string | null
          created_at: string
          email_notifications: boolean
          first_name: string | null
          id: string
          last_name: string | null
          locale: string
          onboarding_completed_at: string | null
          onboarding_step: string | null
          platform_role: Database["public"]["Enums"]["platform_role"]
          suspended_at: string | null
          suspended_reason: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          account_type?: Database["public"]["Enums"]["account_type"] | null
          adult_confirmed_at?: string | null
          avatar_url?: string | null
          city?: string | null
          country?: string | null
          created_at?: string
          email_notifications?: boolean
          first_name?: string | null
          id: string
          last_name?: string | null
          locale?: string
          onboarding_completed_at?: string | null
          onboarding_step?: string | null
          platform_role?: Database["public"]["Enums"]["platform_role"]
          suspended_at?: string | null
          suspended_reason?: string | null
          updated_at?: string
        }
        Update: {
          account_type?: Database["public"]["Enums"]["account_type"] | null
          adult_confirmed_at?: string | null
          avatar_url?: string | null
          city?: string | null
          country?: string | null
          created_at?: string
          email_notifications?: boolean
          first_name?: string | null
          id?: string
          last_name?: string | null
          locale?: string
          onboarding_completed_at?: string | null
          onboarding_step?: string | null
          platform_role?: Database["public"]["Enums"]["platform_role"]
          suspended_at?: string | null
          suspended_reason?: string | null
          updated_at?: string
        }
        Relationships: []
      }
      project_invites: {
        Row: {
          accepted_at: string | null
          created_at: string
          email: string
          expires_at: string
          id: string
          invited_by: string | null
          project_id: string
          project_role: Database["public"]["Enums"]["project_role"]
          resent_at: string | null
          token: string
        }
        ComputedFields: never
        Insert: {
          accepted_at?: string | null
          created_at?: string
          email: string
          expires_at?: string
          id?: string
          invited_by?: string | null
          project_id: string
          project_role?: Database["public"]["Enums"]["project_role"]
          resent_at?: string | null
          token?: string
        }
        Update: {
          accepted_at?: string | null
          created_at?: string
          email?: string
          expires_at?: string
          id?: string
          invited_by?: string | null
          project_id?: string
          project_role?: Database["public"]["Enums"]["project_role"]
          resent_at?: string | null
          token?: string
        }
        Relationships: [
          {
            foreignKeyName: "project_invites_invited_by_fkey"
            columns: ["invited_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "project_invites_invited_by_fkey"
            columns: ["invited_by"]
            isOneToOne: false
            referencedRelation: "v_profile_network"
            referencedColumns: ["profile_id"]
          },
          {
            foreignKeyName: "project_invites_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "project_invites_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "v_casting_signals"
            referencedColumns: ["project_id"]
          },
          {
            foreignKeyName: "project_invites_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "v_project_stats"
            referencedColumns: ["project_id"]
          },
        ]
      }
      project_members: {
        Row: {
          added_by: string | null
          created_at: string
          is_project_admin: boolean
          profile_id: string
          project_id: string
          project_role: Database["public"]["Enums"]["project_role"]
          role: Database["public"]["Enums"]["org_role"]
        }
        ComputedFields: never
        Insert: {
          added_by?: string | null
          created_at?: string
          is_project_admin?: boolean
          profile_id: string
          project_id: string
          project_role?: Database["public"]["Enums"]["project_role"]
          role?: Database["public"]["Enums"]["org_role"]
        }
        Update: {
          added_by?: string | null
          created_at?: string
          is_project_admin?: boolean
          profile_id?: string
          project_id?: string
          project_role?: Database["public"]["Enums"]["project_role"]
          role?: Database["public"]["Enums"]["org_role"]
        }
        Relationships: [
          {
            foreignKeyName: "project_members_added_by_fkey"
            columns: ["added_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "project_members_added_by_fkey"
            columns: ["added_by"]
            isOneToOne: false
            referencedRelation: "v_profile_network"
            referencedColumns: ["profile_id"]
          },
          {
            foreignKeyName: "project_members_profile_id_fkey"
            columns: ["profile_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "project_members_profile_id_fkey"
            columns: ["profile_id"]
            isOneToOne: false
            referencedRelation: "v_profile_network"
            referencedColumns: ["profile_id"]
          },
          {
            foreignKeyName: "project_members_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "project_members_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "v_casting_signals"
            referencedColumns: ["project_id"]
          },
          {
            foreignKeyName: "project_members_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "v_project_stats"
            referencedColumns: ["project_id"]
          },
        ]
      }
      projects: {
        Row: {
          casting_director_name: string | null
          company_name: string | null
          created_at: string
          created_by: string | null
          director_brief: string | null
          director_name: string | null
          duplicated_from: string | null
          genre: string | null
          id: string
          org_id: string
          permissions: NonNullable<Json>
          poster_url: string | null
          production_type: string | null
          setup_step: number | null
          shooting_end: string | null
          shooting_location: string | null
          shooting_start: string | null
          status: Database["public"]["Enums"]["project_status"]
          subtitle: string | null
          synopsis: string | null
          team_mode: Database["public"]["Enums"]["team_mode"]
          title: string
          updated_at: string
          wall_order: string[] | null
        }
        ComputedFields: never
        Insert: {
          casting_director_name?: string | null
          company_name?: string | null
          created_at?: string
          created_by?: string | null
          director_brief?: string | null
          director_name?: string | null
          duplicated_from?: string | null
          genre?: string | null
          id?: string
          org_id: string
          permissions?: NonNullable<Json>
          poster_url?: string | null
          production_type?: string | null
          setup_step?: number | null
          shooting_end?: string | null
          shooting_location?: string | null
          shooting_start?: string | null
          status?: Database["public"]["Enums"]["project_status"]
          subtitle?: string | null
          synopsis?: string | null
          team_mode?: Database["public"]["Enums"]["team_mode"]
          title: string
          updated_at?: string
          wall_order?: string[] | null
        }
        Update: {
          casting_director_name?: string | null
          company_name?: string | null
          created_at?: string
          created_by?: string | null
          director_brief?: string | null
          director_name?: string | null
          duplicated_from?: string | null
          genre?: string | null
          id?: string
          org_id?: string
          permissions?: NonNullable<Json>
          poster_url?: string | null
          production_type?: string | null
          setup_step?: number | null
          shooting_end?: string | null
          shooting_location?: string | null
          shooting_start?: string | null
          status?: Database["public"]["Enums"]["project_status"]
          subtitle?: string | null
          synopsis?: string | null
          team_mode?: Database["public"]["Enums"]["team_mode"]
          title?: string
          updated_at?: string
          wall_order?: string[] | null
        }
        Relationships: [
          {
            foreignKeyName: "projects_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "projects_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "v_profile_network"
            referencedColumns: ["profile_id"]
          },
          {
            foreignKeyName: "projects_duplicated_from_fkey"
            columns: ["duplicated_from"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "projects_duplicated_from_fkey"
            columns: ["duplicated_from"]
            isOneToOne: false
            referencedRelation: "v_casting_signals"
            referencedColumns: ["project_id"]
          },
          {
            foreignKeyName: "projects_duplicated_from_fkey"
            columns: ["duplicated_from"]
            isOneToOne: false
            referencedRelation: "v_project_stats"
            referencedColumns: ["project_id"]
          },
          {
            foreignKeyName: "projects_org_id_fkey"
            columns: ["org_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      reports: {
        Row: {
          created_at: string
          details: string | null
          handled_at: string | null
          handled_by: string | null
          id: string
          reason: Database["public"]["Enums"]["report_reason"]
          reporter_id: string
          resolution: string | null
          status: Database["public"]["Enums"]["report_status"]
          subject_id: string
          subject_type: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          details?: string | null
          handled_at?: string | null
          handled_by?: string | null
          id?: string
          reason: Database["public"]["Enums"]["report_reason"]
          reporter_id: string
          resolution?: string | null
          status?: Database["public"]["Enums"]["report_status"]
          subject_id: string
          subject_type: string
        }
        Update: {
          created_at?: string
          details?: string | null
          handled_at?: string | null
          handled_by?: string | null
          id?: string
          reason?: Database["public"]["Enums"]["report_reason"]
          reporter_id?: string
          resolution?: string | null
          status?: Database["public"]["Enums"]["report_status"]
          subject_id?: string
          subject_type?: string
        }
        Relationships: [
          {
            foreignKeyName: "reports_handled_by_fkey"
            columns: ["handled_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "reports_handled_by_fkey"
            columns: ["handled_by"]
            isOneToOne: false
            referencedRelation: "v_profile_network"
            referencedColumns: ["profile_id"]
          },
          {
            foreignKeyName: "reports_reporter_id_fkey"
            columns: ["reporter_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "reports_reporter_id_fkey"
            columns: ["reporter_id"]
            isOneToOne: false
            referencedRelation: "v_profile_network"
            referencedColumns: ["profile_id"]
          },
        ]
      }
      review_labels: {
        Row: {
          created_at: string
          created_by: string | null
          id: string
          name: string
          org_id: string
          tone: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by?: string | null
          id?: string
          name: string
          org_id: string
          tone?: string
        }
        Update: {
          created_at?: string
          created_by?: string | null
          id?: string
          name?: string
          org_id?: string
          tone?: string
        }
        Relationships: [
          {
            foreignKeyName: "review_labels_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "review_labels_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "v_profile_network"
            referencedColumns: ["profile_id"]
          },
          {
            foreignKeyName: "review_labels_org_id_fkey"
            columns: ["org_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      roles: {
        Row: {
          accents: string[]
          audition_flow: Database["public"]["Enums"]["audition_flow"]
          casting_call_id: string
          compensation: string | null
          created_at: string
          description: string | null
          gender_pref: string | null
          id: string
          languages: string[]
          location: string | null
          name: string
          playing_age_max: number | null
          playing_age_min: number | null
          published_at: string | null
          requirements: string | null
          role_group: string | null
          role_type: Database["public"]["Enums"]["role_type"]
          self_tape_required: boolean
          selftape_instructions: string | null
          selftape_max_seconds: number | null
          shooting_end: string | null
          shooting_start: string | null
          sides_url: string | null
          skills: string[]
          sort_order: number
          status: Database["public"]["Enums"]["role_status"]
          talent_type: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          accents?: string[]
          audition_flow?: Database["public"]["Enums"]["audition_flow"]
          casting_call_id: string
          compensation?: string | null
          created_at?: string
          description?: string | null
          gender_pref?: string | null
          id?: string
          languages?: string[]
          location?: string | null
          name: string
          playing_age_max?: number | null
          playing_age_min?: number | null
          published_at?: string | null
          requirements?: string | null
          role_group?: string | null
          role_type?: Database["public"]["Enums"]["role_type"]
          self_tape_required?: boolean
          selftape_instructions?: string | null
          selftape_max_seconds?: number | null
          shooting_end?: string | null
          shooting_start?: string | null
          sides_url?: string | null
          skills?: string[]
          sort_order?: number
          status?: Database["public"]["Enums"]["role_status"]
          talent_type?: string | null
          updated_at?: string
        }
        Update: {
          accents?: string[]
          audition_flow?: Database["public"]["Enums"]["audition_flow"]
          casting_call_id?: string
          compensation?: string | null
          created_at?: string
          description?: string | null
          gender_pref?: string | null
          id?: string
          languages?: string[]
          location?: string | null
          name?: string
          playing_age_max?: number | null
          playing_age_min?: number | null
          published_at?: string | null
          requirements?: string | null
          role_group?: string | null
          role_type?: Database["public"]["Enums"]["role_type"]
          self_tape_required?: boolean
          selftape_instructions?: string | null
          selftape_max_seconds?: number | null
          shooting_end?: string | null
          shooting_start?: string | null
          sides_url?: string | null
          skills?: string[]
          sort_order?: number
          status?: Database["public"]["Enums"]["role_status"]
          talent_type?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "roles_casting_call_id_fkey"
            columns: ["casting_call_id"]
            isOneToOne: false
            referencedRelation: "casting_calls"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "roles_casting_call_id_fkey"
            columns: ["casting_call_id"]
            isOneToOne: false
            referencedRelation: "v_casting_signals"
            referencedColumns: ["casting_call_id"]
          },
        ]
      }
      saved_castings: {
        Row: {
          casting_call_id: string
          created_at: string
          talent_id: string
        }
        ComputedFields: never
        Insert: {
          casting_call_id: string
          created_at?: string
          talent_id: string
        }
        Update: {
          casting_call_id?: string
          created_at?: string
          talent_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "saved_castings_casting_call_id_fkey"
            columns: ["casting_call_id"]
            isOneToOne: false
            referencedRelation: "casting_calls"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "saved_castings_casting_call_id_fkey"
            columns: ["casting_call_id"]
            isOneToOne: false
            referencedRelation: "v_casting_signals"
            referencedColumns: ["casting_call_id"]
          },
          {
            foreignKeyName: "saved_castings_talent_id_fkey"
            columns: ["talent_id"]
            isOneToOne: false
            referencedRelation: "talent_profiles"
            referencedColumns: ["profile_id"]
          },
          {
            foreignKeyName: "saved_castings_talent_id_fkey"
            columns: ["talent_id"]
            isOneToOne: false
            referencedRelation: "v_talent_card"
            referencedColumns: ["profile_id"]
          },
        ]
      }
      saved_searches: {
        Row: {
          created_at: string
          filters: NonNullable<Json>
          id: string
          name: string
          owner_id: string
          project_id: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          filters?: NonNullable<Json>
          id?: string
          name: string
          owner_id: string
          project_id?: string | null
        }
        Update: {
          created_at?: string
          filters?: NonNullable<Json>
          id?: string
          name?: string
          owner_id?: string
          project_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "saved_searches_owner_id_fkey"
            columns: ["owner_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "saved_searches_owner_id_fkey"
            columns: ["owner_id"]
            isOneToOne: false
            referencedRelation: "v_profile_network"
            referencedColumns: ["profile_id"]
          },
          {
            foreignKeyName: "saved_searches_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "saved_searches_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "v_casting_signals"
            referencedColumns: ["project_id"]
          },
          {
            foreignKeyName: "saved_searches_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "v_project_stats"
            referencedColumns: ["project_id"]
          },
        ]
      }
      saved_talents: {
        Row: {
          created_at: string
          note: string | null
          production_id: string
          talent_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          note?: string | null
          production_id: string
          talent_id: string
        }
        Update: {
          created_at?: string
          note?: string | null
          production_id?: string
          talent_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "saved_talents_production_id_fkey"
            columns: ["production_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "saved_talents_production_id_fkey"
            columns: ["production_id"]
            isOneToOne: false
            referencedRelation: "v_profile_network"
            referencedColumns: ["profile_id"]
          },
          {
            foreignKeyName: "saved_talents_talent_id_fkey"
            columns: ["talent_id"]
            isOneToOne: false
            referencedRelation: "talent_profiles"
            referencedColumns: ["profile_id"]
          },
          {
            foreignKeyName: "saved_talents_talent_id_fkey"
            columns: ["talent_id"]
            isOneToOne: false
            referencedRelation: "v_talent_card"
            referencedColumns: ["profile_id"]
          },
        ]
      }
      self_tapes: {
        Row: {
          application_id: string
          duration_s: number | null
          id: string
          media_asset_id: string
          submitted_at: string
        }
        ComputedFields: never
        Insert: {
          application_id: string
          duration_s?: number | null
          id?: string
          media_asset_id: string
          submitted_at?: string
        }
        Update: {
          application_id?: string
          duration_s?: number | null
          id?: string
          media_asset_id?: string
          submitted_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "self_tapes_application_id_fkey"
            columns: ["application_id"]
            isOneToOne: false
            referencedRelation: "applications"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "self_tapes_application_id_fkey"
            columns: ["application_id"]
            isOneToOne: false
            referencedRelation: "v_candidates"
            referencedColumns: ["application_id"]
          },
          {
            foreignKeyName: "self_tapes_application_id_fkey"
            columns: ["application_id"]
            isOneToOne: false
            referencedRelation: "v_casting_signals"
            referencedColumns: ["application_id"]
          },
          {
            foreignKeyName: "self_tapes_application_id_fkey"
            columns: ["application_id"]
            isOneToOne: false
            referencedRelation: "v_wall_roles"
            referencedColumns: ["application_id"]
          },
          {
            foreignKeyName: "self_tapes_media_asset_id_fkey"
            columns: ["media_asset_id"]
            isOneToOne: false
            referencedRelation: "media_assets"
            referencedColumns: ["id"]
          },
        ]
      }
      skills: {
        Row: {
          category: string | null
          id: string
          name: string
        }
        ComputedFields: never
        Insert: {
          category?: string | null
          id?: string
          name: string
        }
        Update: {
          category?: string | null
          id?: string
          name?: string
        }
        Relationships: []
      }
      talent_languages: {
        Row: {
          fluency: string | null
          language: string
          talent_id: string
        }
        ComputedFields: never
        Insert: {
          fluency?: string | null
          language: string
          talent_id: string
        }
        Update: {
          fluency?: string | null
          language?: string
          talent_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "talent_languages_language_fkey"
            columns: ["language"]
            isOneToOne: false
            referencedRelation: "languages"
            referencedColumns: ["code"]
          },
          {
            foreignKeyName: "talent_languages_talent_id_fkey"
            columns: ["talent_id"]
            isOneToOne: false
            referencedRelation: "talent_profiles"
            referencedColumns: ["profile_id"]
          },
          {
            foreignKeyName: "talent_languages_talent_id_fkey"
            columns: ["talent_id"]
            isOneToOne: false
            referencedRelation: "v_talent_card"
            referencedColumns: ["profile_id"]
          },
        ]
      }
      talent_profiles: {
        Row: {
          accents: string[]
          agency_name: string | null
          agent_email: string | null
          agent_name: string | null
          agent_phone: string | null
          availability: Database["public"]["Enums"]["availability_status"]
          bio: string | null
          cover_url: string | null
          created_at: string
          ethnicities: string[]
          experience_level: string | null
          gender: string | null
          headline: string | null
          height_cm: number | null
          nationalities: string[]
          playing_age_max: number | null
          playing_age_min: number | null
          professional_name: string | null
          profile_id: string
          union_name: string | null
          updated_at: string
          website: string | null
        }
        ComputedFields: never
        Insert: {
          accents?: string[]
          agency_name?: string | null
          agent_email?: string | null
          agent_name?: string | null
          agent_phone?: string | null
          availability?: Database["public"]["Enums"]["availability_status"]
          bio?: string | null
          cover_url?: string | null
          created_at?: string
          ethnicities?: string[]
          experience_level?: string | null
          gender?: string | null
          headline?: string | null
          height_cm?: number | null
          nationalities?: string[]
          playing_age_max?: number | null
          playing_age_min?: number | null
          professional_name?: string | null
          profile_id: string
          union_name?: string | null
          updated_at?: string
          website?: string | null
        }
        Update: {
          accents?: string[]
          agency_name?: string | null
          agent_email?: string | null
          agent_name?: string | null
          agent_phone?: string | null
          availability?: Database["public"]["Enums"]["availability_status"]
          bio?: string | null
          cover_url?: string | null
          created_at?: string
          ethnicities?: string[]
          experience_level?: string | null
          gender?: string | null
          headline?: string | null
          height_cm?: number | null
          nationalities?: string[]
          playing_age_max?: number | null
          playing_age_min?: number | null
          professional_name?: string | null
          profile_id?: string
          union_name?: string | null
          updated_at?: string
          website?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "talent_profiles_profile_id_fkey"
            columns: ["profile_id"]
            isOneToOne: true
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "talent_profiles_profile_id_fkey"
            columns: ["profile_id"]
            isOneToOne: true
            referencedRelation: "v_profile_network"
            referencedColumns: ["profile_id"]
          },
        ]
      }
      talent_skills: {
        Row: {
          level: number
          skill_id: string
          talent_id: string
        }
        ComputedFields: never
        Insert: {
          level?: number
          skill_id: string
          talent_id: string
        }
        Update: {
          level?: number
          skill_id?: string
          talent_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "talent_skills_skill_id_fkey"
            columns: ["skill_id"]
            isOneToOne: false
            referencedRelation: "skills"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "talent_skills_talent_id_fkey"
            columns: ["talent_id"]
            isOneToOne: false
            referencedRelation: "talent_profiles"
            referencedColumns: ["profile_id"]
          },
          {
            foreignKeyName: "talent_skills_talent_id_fkey"
            columns: ["talent_id"]
            isOneToOne: false
            referencedRelation: "v_talent_card"
            referencedColumns: ["profile_id"]
          },
        ]
      }
      tape_ai_reviews: {
        Row: {
          completed_at: string | null
          created_at: string
          direction: string | null
          error: string | null
          fit_score: number | null
          frames: number | null
          id: string
          model: string | null
          recommendation: string | null
          requested_by: string | null
          risks: string[]
          self_tape_id: string
          status: string
          strengths: string[]
          summary: string | null
          traits: NonNullable<Json>
          traits_asked: string[]
        }
        ComputedFields: never
        Insert: {
          completed_at?: string | null
          created_at?: string
          direction?: string | null
          error?: string | null
          fit_score?: number | null
          frames?: number | null
          id?: string
          model?: string | null
          recommendation?: string | null
          requested_by?: string | null
          risks?: string[]
          self_tape_id: string
          status?: string
          strengths?: string[]
          summary?: string | null
          traits?: NonNullable<Json>
          traits_asked?: string[]
        }
        Update: {
          completed_at?: string | null
          created_at?: string
          direction?: string | null
          error?: string | null
          fit_score?: number | null
          frames?: number | null
          id?: string
          model?: string | null
          recommendation?: string | null
          requested_by?: string | null
          risks?: string[]
          self_tape_id?: string
          status?: string
          strengths?: string[]
          summary?: string | null
          traits?: NonNullable<Json>
          traits_asked?: string[]
        }
        Relationships: [
          {
            foreignKeyName: "tape_ai_reviews_requested_by_fkey"
            columns: ["requested_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "tape_ai_reviews_requested_by_fkey"
            columns: ["requested_by"]
            isOneToOne: false
            referencedRelation: "v_profile_network"
            referencedColumns: ["profile_id"]
          },
          {
            foreignKeyName: "tape_ai_reviews_self_tape_id_fkey"
            columns: ["self_tape_id"]
            isOneToOne: false
            referencedRelation: "self_tapes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "tape_ai_reviews_self_tape_id_fkey"
            columns: ["self_tape_id"]
            isOneToOne: false
            referencedRelation: "v_wall_placements"
            referencedColumns: ["self_tape_id"]
          },
          {
            foreignKeyName: "tape_ai_reviews_self_tape_id_fkey"
            columns: ["self_tape_id"]
            isOneToOne: false
            referencedRelation: "v_wall_roles"
            referencedColumns: ["self_tape_id"]
          },
        ]
      }
      tape_checks: {
        Row: {
          brightness: number | null
          bytes: number | null
          checks: NonNullable<Json>
          created_at: string
          duration_s: number | null
          framing: string | null
          has_audio: boolean | null
          height: number | null
          score: number | null
          self_tape_id: string
          width: number | null
        }
        ComputedFields: never
        Insert: {
          brightness?: number | null
          bytes?: number | null
          checks?: NonNullable<Json>
          created_at?: string
          duration_s?: number | null
          framing?: string | null
          has_audio?: boolean | null
          height?: number | null
          score?: number | null
          self_tape_id: string
          width?: number | null
        }
        Update: {
          brightness?: number | null
          bytes?: number | null
          checks?: NonNullable<Json>
          created_at?: string
          duration_s?: number | null
          framing?: string | null
          has_audio?: boolean | null
          height?: number | null
          score?: number | null
          self_tape_id?: string
          width?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "tape_checks_self_tape_id_fkey"
            columns: ["self_tape_id"]
            isOneToOne: true
            referencedRelation: "self_tapes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "tape_checks_self_tape_id_fkey"
            columns: ["self_tape_id"]
            isOneToOne: true
            referencedRelation: "v_wall_placements"
            referencedColumns: ["self_tape_id"]
          },
          {
            foreignKeyName: "tape_checks_self_tape_id_fkey"
            columns: ["self_tape_id"]
            isOneToOne: true
            referencedRelation: "v_wall_roles"
            referencedColumns: ["self_tape_id"]
          },
        ]
      }
      tape_stills: {
        Row: {
          at_s: number | null
          created_at: string
          created_by: string | null
          height: number | null
          org_id: string
          path: string
          self_tape_id: string
          width: number | null
        }
        ComputedFields: never
        Insert: {
          at_s?: number | null
          created_at?: string
          created_by?: string | null
          height?: number | null
          org_id: string
          path: string
          self_tape_id: string
          width?: number | null
        }
        Update: {
          at_s?: number | null
          created_at?: string
          created_by?: string | null
          height?: number | null
          org_id?: string
          path?: string
          self_tape_id?: string
          width?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "tape_stills_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "tape_stills_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "v_profile_network"
            referencedColumns: ["profile_id"]
          },
          {
            foreignKeyName: "tape_stills_org_id_fkey"
            columns: ["org_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "tape_stills_self_tape_id_fkey"
            columns: ["self_tape_id"]
            isOneToOne: true
            referencedRelation: "self_tapes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "tape_stills_self_tape_id_fkey"
            columns: ["self_tape_id"]
            isOneToOne: true
            referencedRelation: "v_wall_placements"
            referencedColumns: ["self_tape_id"]
          },
          {
            foreignKeyName: "tape_stills_self_tape_id_fkey"
            columns: ["self_tape_id"]
            isOneToOne: true
            referencedRelation: "v_wall_roles"
            referencedColumns: ["self_tape_id"]
          },
        ]
      }
      training: {
        Row: {
          created_at: string
          description: string | null
          end_year: string | null
          id: string
          program: string | null
          school: string
          sort_order: number
          start_year: string | null
          talent_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          description?: string | null
          end_year?: string | null
          id?: string
          program?: string | null
          school: string
          sort_order?: number
          start_year?: string | null
          talent_id: string
        }
        Update: {
          created_at?: string
          description?: string | null
          end_year?: string | null
          id?: string
          program?: string | null
          school?: string
          sort_order?: number
          start_year?: string | null
          talent_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "training_talent_id_fkey"
            columns: ["talent_id"]
            isOneToOne: false
            referencedRelation: "talent_profiles"
            referencedColumns: ["profile_id"]
          },
          {
            foreignKeyName: "training_talent_id_fkey"
            columns: ["talent_id"]
            isOneToOne: false
            referencedRelation: "v_talent_card"
            referencedColumns: ["profile_id"]
          },
        ]
      }
      wall_scenario_slots: {
        Row: {
          application_id: string
          placed_at: string
          placed_by: string | null
          role_id: string
          scenario_id: string
        }
        ComputedFields: never
        Insert: {
          application_id: string
          placed_at?: string
          placed_by?: string | null
          role_id: string
          scenario_id: string
        }
        Update: {
          application_id?: string
          placed_at?: string
          placed_by?: string | null
          role_id?: string
          scenario_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "wall_scenario_slots_application_id_fkey"
            columns: ["application_id"]
            isOneToOne: false
            referencedRelation: "applications"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "wall_scenario_slots_application_id_fkey"
            columns: ["application_id"]
            isOneToOne: false
            referencedRelation: "v_candidates"
            referencedColumns: ["application_id"]
          },
          {
            foreignKeyName: "wall_scenario_slots_application_id_fkey"
            columns: ["application_id"]
            isOneToOne: false
            referencedRelation: "v_casting_signals"
            referencedColumns: ["application_id"]
          },
          {
            foreignKeyName: "wall_scenario_slots_application_id_fkey"
            columns: ["application_id"]
            isOneToOne: false
            referencedRelation: "v_wall_roles"
            referencedColumns: ["application_id"]
          },
          {
            foreignKeyName: "wall_scenario_slots_placed_by_fkey"
            columns: ["placed_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "wall_scenario_slots_placed_by_fkey"
            columns: ["placed_by"]
            isOneToOne: false
            referencedRelation: "v_profile_network"
            referencedColumns: ["profile_id"]
          },
          {
            foreignKeyName: "wall_scenario_slots_role_id_fkey"
            columns: ["role_id"]
            isOneToOne: false
            referencedRelation: "roles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "wall_scenario_slots_role_id_fkey"
            columns: ["role_id"]
            isOneToOne: false
            referencedRelation: "v_casting_signals"
            referencedColumns: ["role_id"]
          },
          {
            foreignKeyName: "wall_scenario_slots_role_id_fkey"
            columns: ["role_id"]
            isOneToOne: false
            referencedRelation: "v_role_stats"
            referencedColumns: ["role_id"]
          },
          {
            foreignKeyName: "wall_scenario_slots_role_id_fkey"
            columns: ["role_id"]
            isOneToOne: false
            referencedRelation: "v_wall_roles"
            referencedColumns: ["role_id"]
          },
          {
            foreignKeyName: "wall_scenario_slots_scenario_id_fkey"
            columns: ["scenario_id"]
            isOneToOne: false
            referencedRelation: "wall_scenarios"
            referencedColumns: ["id"]
          },
        ]
      }
      wall_scenarios: {
        Row: {
          created_at: string
          created_by: string | null
          id: string
          name: string
          project_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by?: string | null
          id?: string
          name: string
          project_id: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          created_by?: string | null
          id?: string
          name?: string
          project_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "wall_scenarios_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "wall_scenarios_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "v_profile_network"
            referencedColumns: ["profile_id"]
          },
          {
            foreignKeyName: "wall_scenarios_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "wall_scenarios_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "v_casting_signals"
            referencedColumns: ["project_id"]
          },
          {
            foreignKeyName: "wall_scenarios_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "v_project_stats"
            referencedColumns: ["project_id"]
          },
        ]
      }
      wall_selection_history: {
        Row: {
          changed_at: string
          changed_by: string | null
          id: number
          new_application_id: string | null
          new_name: string | null
          owner_id: string | null
          previous_application_id: string | null
          previous_name: string | null
          project_id: string
          role_id: string
          scenario_id: string | null
        }
        ComputedFields: never
        Insert: {
          changed_at?: string
          changed_by?: string | null
          id?: never
          new_application_id?: string | null
          new_name?: string | null
          owner_id?: string | null
          previous_application_id?: string | null
          previous_name?: string | null
          project_id: string
          role_id: string
          scenario_id?: string | null
        }
        Update: {
          changed_at?: string
          changed_by?: string | null
          id?: never
          new_application_id?: string | null
          new_name?: string | null
          owner_id?: string | null
          previous_application_id?: string | null
          previous_name?: string | null
          project_id?: string
          role_id?: string
          scenario_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "wall_selection_history_changed_by_fkey"
            columns: ["changed_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "wall_selection_history_changed_by_fkey"
            columns: ["changed_by"]
            isOneToOne: false
            referencedRelation: "v_profile_network"
            referencedColumns: ["profile_id"]
          },
          {
            foreignKeyName: "wall_selection_history_new_application_id_fkey"
            columns: ["new_application_id"]
            isOneToOne: false
            referencedRelation: "applications"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "wall_selection_history_new_application_id_fkey"
            columns: ["new_application_id"]
            isOneToOne: false
            referencedRelation: "v_candidates"
            referencedColumns: ["application_id"]
          },
          {
            foreignKeyName: "wall_selection_history_new_application_id_fkey"
            columns: ["new_application_id"]
            isOneToOne: false
            referencedRelation: "v_casting_signals"
            referencedColumns: ["application_id"]
          },
          {
            foreignKeyName: "wall_selection_history_new_application_id_fkey"
            columns: ["new_application_id"]
            isOneToOne: false
            referencedRelation: "v_wall_roles"
            referencedColumns: ["application_id"]
          },
          {
            foreignKeyName: "wall_selection_history_owner_id_fkey"
            columns: ["owner_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "wall_selection_history_owner_id_fkey"
            columns: ["owner_id"]
            isOneToOne: false
            referencedRelation: "v_profile_network"
            referencedColumns: ["profile_id"]
          },
          {
            foreignKeyName: "wall_selection_history_previous_application_id_fkey"
            columns: ["previous_application_id"]
            isOneToOne: false
            referencedRelation: "applications"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "wall_selection_history_previous_application_id_fkey"
            columns: ["previous_application_id"]
            isOneToOne: false
            referencedRelation: "v_candidates"
            referencedColumns: ["application_id"]
          },
          {
            foreignKeyName: "wall_selection_history_previous_application_id_fkey"
            columns: ["previous_application_id"]
            isOneToOne: false
            referencedRelation: "v_casting_signals"
            referencedColumns: ["application_id"]
          },
          {
            foreignKeyName: "wall_selection_history_previous_application_id_fkey"
            columns: ["previous_application_id"]
            isOneToOne: false
            referencedRelation: "v_wall_roles"
            referencedColumns: ["application_id"]
          },
          {
            foreignKeyName: "wall_selection_history_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "wall_selection_history_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "v_casting_signals"
            referencedColumns: ["project_id"]
          },
          {
            foreignKeyName: "wall_selection_history_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "v_project_stats"
            referencedColumns: ["project_id"]
          },
          {
            foreignKeyName: "wall_selection_history_role_id_fkey"
            columns: ["role_id"]
            isOneToOne: false
            referencedRelation: "roles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "wall_selection_history_role_id_fkey"
            columns: ["role_id"]
            isOneToOne: false
            referencedRelation: "v_casting_signals"
            referencedColumns: ["role_id"]
          },
          {
            foreignKeyName: "wall_selection_history_role_id_fkey"
            columns: ["role_id"]
            isOneToOne: false
            referencedRelation: "v_role_stats"
            referencedColumns: ["role_id"]
          },
          {
            foreignKeyName: "wall_selection_history_role_id_fkey"
            columns: ["role_id"]
            isOneToOne: false
            referencedRelation: "v_wall_roles"
            referencedColumns: ["role_id"]
          },
          {
            foreignKeyName: "wall_selection_history_scenario_id_fkey"
            columns: ["scenario_id"]
            isOneToOne: false
            referencedRelation: "wall_scenarios"
            referencedColumns: ["id"]
          },
        ]
      }
      wall_selections: {
        Row: {
          application_id: string
          owner_id: string
          project_id: string
          role_id: string
          selected_at: string
          selected_by: string | null
        }
        ComputedFields: never
        Insert: {
          application_id: string
          owner_id: string
          project_id: string
          role_id: string
          selected_at?: string
          selected_by?: string | null
        }
        Update: {
          application_id?: string
          owner_id?: string
          project_id?: string
          role_id?: string
          selected_at?: string
          selected_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "wall_selections_application_id_fkey"
            columns: ["application_id"]
            isOneToOne: false
            referencedRelation: "applications"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "wall_selections_application_id_fkey"
            columns: ["application_id"]
            isOneToOne: false
            referencedRelation: "v_candidates"
            referencedColumns: ["application_id"]
          },
          {
            foreignKeyName: "wall_selections_application_id_fkey"
            columns: ["application_id"]
            isOneToOne: false
            referencedRelation: "v_casting_signals"
            referencedColumns: ["application_id"]
          },
          {
            foreignKeyName: "wall_selections_application_id_fkey"
            columns: ["application_id"]
            isOneToOne: false
            referencedRelation: "v_wall_roles"
            referencedColumns: ["application_id"]
          },
          {
            foreignKeyName: "wall_selections_owner_id_fkey"
            columns: ["owner_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "wall_selections_owner_id_fkey"
            columns: ["owner_id"]
            isOneToOne: false
            referencedRelation: "v_profile_network"
            referencedColumns: ["profile_id"]
          },
          {
            foreignKeyName: "wall_selections_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "wall_selections_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "v_casting_signals"
            referencedColumns: ["project_id"]
          },
          {
            foreignKeyName: "wall_selections_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "v_project_stats"
            referencedColumns: ["project_id"]
          },
          {
            foreignKeyName: "wall_selections_role_id_fkey"
            columns: ["role_id"]
            isOneToOne: false
            referencedRelation: "roles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "wall_selections_role_id_fkey"
            columns: ["role_id"]
            isOneToOne: false
            referencedRelation: "v_casting_signals"
            referencedColumns: ["role_id"]
          },
          {
            foreignKeyName: "wall_selections_role_id_fkey"
            columns: ["role_id"]
            isOneToOne: false
            referencedRelation: "v_role_stats"
            referencedColumns: ["role_id"]
          },
          {
            foreignKeyName: "wall_selections_role_id_fkey"
            columns: ["role_id"]
            isOneToOne: false
            referencedRelation: "v_wall_roles"
            referencedColumns: ["role_id"]
          },
          {
            foreignKeyName: "wall_selections_selected_by_fkey"
            columns: ["selected_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "wall_selections_selected_by_fkey"
            columns: ["selected_by"]
            isOneToOne: false
            referencedRelation: "v_profile_network"
            referencedColumns: ["profile_id"]
          },
        ]
      }
    }
    Views: {
      v_candidates: {
        Row: {
          application_id: string | null
          avatar_url: string | null
          casting_call_id: string | null
          city: string | null
          country: string | null
          created_at: string | null
          experience_level: string | null
          gender: string | null
          good_count: number | null
          has_self_tape: boolean | null
          languages: string[] | null
          maybe_count: number | null
          name: string | null
          nationalities: string[] | null
          no_count: number | null
          note: string | null
          playing_age_max: number | null
          playing_age_min: number | null
          project_id: string | null
          role_id: string | null
          role_name: string | null
          score: number | null
          status: Database["public"]["Enums"]["application_status"] | null
          submitted_at: string | null
          talent_id: string | null
          viewed_at: string | null
        }
        ComputedFields: never
        Relationships: [
          {
            foreignKeyName: "applications_role_id_fkey"
            columns: ["role_id"]
            isOneToOne: false
            referencedRelation: "roles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "applications_role_id_fkey"
            columns: ["role_id"]
            isOneToOne: false
            referencedRelation: "v_casting_signals"
            referencedColumns: ["role_id"]
          },
          {
            foreignKeyName: "applications_role_id_fkey"
            columns: ["role_id"]
            isOneToOne: false
            referencedRelation: "v_role_stats"
            referencedColumns: ["role_id"]
          },
          {
            foreignKeyName: "applications_role_id_fkey"
            columns: ["role_id"]
            isOneToOne: false
            referencedRelation: "v_wall_roles"
            referencedColumns: ["role_id"]
          },
          {
            foreignKeyName: "applications_talent_id_fkey"
            columns: ["talent_id"]
            isOneToOne: false
            referencedRelation: "talent_profiles"
            referencedColumns: ["profile_id"]
          },
          {
            foreignKeyName: "applications_talent_id_fkey"
            columns: ["talent_id"]
            isOneToOne: false
            referencedRelation: "v_talent_card"
            referencedColumns: ["profile_id"]
          },
          {
            foreignKeyName: "casting_calls_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "casting_calls_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "v_casting_signals"
            referencedColumns: ["project_id"]
          },
          {
            foreignKeyName: "casting_calls_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "v_project_stats"
            referencedColumns: ["project_id"]
          },
          {
            foreignKeyName: "roles_casting_call_id_fkey"
            columns: ["casting_call_id"]
            isOneToOne: false
            referencedRelation: "casting_calls"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "roles_casting_call_id_fkey"
            columns: ["casting_call_id"]
            isOneToOne: false
            referencedRelation: "v_casting_signals"
            referencedColumns: ["casting_call_id"]
          },
        ]
      }
      v_casting_signals: {
        Row: {
          actor_id: string | null
          application_id: string | null
          application_status:
            | Database["public"]["Enums"]["application_status"]
            | null
          casting_call_id: string | null
          casting_title: string | null
          id: number | null
          metadata: Json | null
          occurred_at: string | null
          org_id: string | null
          playing_age_max: number | null
          playing_age_min: number | null
          production_type: string | null
          project_id: string | null
          role_id: string | null
          role_name: string | null
          role_type: Database["public"]["Enums"]["role_type"] | null
          talent_id: string | null
          type: string | null
        }
        ComputedFields: never
        Relationships: [
          {
            foreignKeyName: "events_actor_id_fkey"
            columns: ["actor_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "events_actor_id_fkey"
            columns: ["actor_id"]
            isOneToOne: false
            referencedRelation: "v_profile_network"
            referencedColumns: ["profile_id"]
          },
          {
            foreignKeyName: "events_org_id_fkey"
            columns: ["org_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "events_subject_id_fkey"
            columns: ["talent_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "events_subject_id_fkey"
            columns: ["talent_id"]
            isOneToOne: false
            referencedRelation: "v_profile_network"
            referencedColumns: ["profile_id"]
          },
        ]
      }
      v_ops_health: {
        Row: {
          ai_failures_24h: number | null
          ai_stuck: number | null
          client_errors_24h: number | null
          deletions_pending: number | null
          emails_not_sent_24h: number | null
          emails_stuck: number | null
          reports_open: number | null
        }
        ComputedFields: never
        Relationships: []
      }
      v_production_graph: {
        Row: {
          age_comparable: number | null
          age_drift: number | null
          decisions_observed: number | null
          declared_age_median: number | null
          experience_mix: Json | null
          language_mismatch_rate: number | null
          org_id: string | null
          outside_declared_age_rate: number | null
          revealed_age_median: number | null
          role_type_mix: Json | null
        }
        ComputedFields: never
        Relationships: [
          {
            foreignKeyName: "projects_org_id_fkey"
            columns: ["org_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      v_production_memory: {
        Row: {
          applications_decided: number | null
          applications_reviewed: number | null
          applications_seen: number | null
          cast_total: number | null
          median_hours_to_decision: number | null
          median_hours_to_first_view: number | null
          org_id: string | null
          review_coverage: number | null
          shortlisted: number | null
          shortlisted_by_role_type: Json | null
          talents_seen: number | null
        }
        ComputedFields: never
        Relationships: [
          {
            foreignKeyName: "projects_org_id_fkey"
            columns: ["org_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      v_profile_network: {
        Row: {
          followers: number | null
          following: number | null
          organizations_followed: number | null
          profile_id: string | null
        }
        ComputedFields: never
        Insert: {
          followers?: never
          following?: never
          organizations_followed?: never
          profile_id?: string | null
        }
        Update: {
          followers?: never
          following?: never
          organizations_followed?: never
          profile_id?: string | null
        }
        Relationships: []
      }
      v_project_stats: {
        Row: {
          booked: number | null
          callbacks: number | null
          lead_roles: number | null
          project_id: string | null
          roles: number | null
          shortlist: number | null
          submissions: number | null
          submissions_today: number | null
          supporting_roles: number | null
        }
        ComputedFields: never
        Relationships: []
      }
      v_role_stats: {
        Row: {
          booked: number | null
          callbacks: number | null
          casting_call_id: string | null
          new_submissions: number | null
          project_id: string | null
          role_id: string | null
          shortlist: number | null
          submissions: number | null
        }
        ComputedFields: never
        Relationships: [
          {
            foreignKeyName: "casting_calls_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "casting_calls_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "v_casting_signals"
            referencedColumns: ["project_id"]
          },
          {
            foreignKeyName: "casting_calls_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "v_project_stats"
            referencedColumns: ["project_id"]
          },
          {
            foreignKeyName: "roles_casting_call_id_fkey"
            columns: ["casting_call_id"]
            isOneToOne: false
            referencedRelation: "casting_calls"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "roles_casting_call_id_fkey"
            columns: ["casting_call_id"]
            isOneToOne: false
            referencedRelation: "v_casting_signals"
            referencedColumns: ["casting_call_id"]
          },
        ]
      }
      v_talent_card: {
        Row: {
          headline: string | null
          professional_name: string | null
          profile_id: string | null
        }
        ComputedFields: never
        Insert: {
          headline?: string | null
          professional_name?: string | null
          profile_id?: string | null
        }
        Update: {
          headline?: string | null
          professional_name?: string | null
          profile_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "talent_profiles_profile_id_fkey"
            columns: ["profile_id"]
            isOneToOne: true
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "talent_profiles_profile_id_fkey"
            columns: ["profile_id"]
            isOneToOne: true
            referencedRelation: "v_profile_network"
            referencedColumns: ["profile_id"]
          },
        ]
      }
      v_talent_memory: {
        Row: {
          applications: number | null
          callbacks: number | null
          cast_in: number | null
          first_application_at: string | null
          known_here: boolean | null
          last_application_at: string | null
          last_attention_at: string | null
          last_decision_at: string | null
          org_id: string | null
          passed: number | null
          profile_views: number | null
          role_types: string[] | null
          shortlisted: number | null
          talent_id: string | null
          tape_completions: number | null
          tape_opens: number | null
          tape_rewatches: number | null
          withdrawn: number | null
        }
        ComputedFields: never
        Relationships: [
          {
            foreignKeyName: "applications_talent_id_fkey"
            columns: ["talent_id"]
            isOneToOne: false
            referencedRelation: "talent_profiles"
            referencedColumns: ["profile_id"]
          },
          {
            foreignKeyName: "applications_talent_id_fkey"
            columns: ["talent_id"]
            isOneToOne: false
            referencedRelation: "v_talent_card"
            referencedColumns: ["profile_id"]
          },
          {
            foreignKeyName: "projects_org_id_fkey"
            columns: ["org_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      v_wall_placements: {
        Row: {
          actor_name: string | null
          application_id: string | null
          application_status:
            | Database["public"]["Enums"]["application_status"]
            | null
          duration_s: number | null
          owner_id: string | null
          project_id: string | null
          role_id: string | null
          scenario_id: string | null
          selected_at: string | null
          selected_by: string | null
          self_tape_id: string | null
          talent_id: string | null
        }
        ComputedFields: never
        Relationships: [
          {
            foreignKeyName: "applications_talent_id_fkey"
            columns: ["talent_id"]
            isOneToOne: false
            referencedRelation: "talent_profiles"
            referencedColumns: ["profile_id"]
          },
          {
            foreignKeyName: "applications_talent_id_fkey"
            columns: ["talent_id"]
            isOneToOne: false
            referencedRelation: "v_talent_card"
            referencedColumns: ["profile_id"]
          },
        ]
      }
      v_wall_roles: {
        Row: {
          actor_name: string | null
          application_id: string | null
          application_status:
            | Database["public"]["Enums"]["application_status"]
            | null
          auditions: number | null
          callbacks: number | null
          casting_call_id: string | null
          casting_created_at: string | null
          casting_title: string | null
          created_at: string | null
          description: string | null
          duration_s: number | null
          name: string | null
          project_id: string | null
          role_group: string | null
          role_id: string | null
          role_status: Database["public"]["Enums"]["role_status"] | null
          role_type: Database["public"]["Enums"]["role_type"] | null
          selected_at: string | null
          selected_by: string | null
          self_tape_id: string | null
          shortlisted: number | null
          sort_order: number | null
          talent_id: string | null
        }
        ComputedFields: never
        Relationships: [
          {
            foreignKeyName: "applications_talent_id_fkey"
            columns: ["talent_id"]
            isOneToOne: false
            referencedRelation: "talent_profiles"
            referencedColumns: ["profile_id"]
          },
          {
            foreignKeyName: "applications_talent_id_fkey"
            columns: ["talent_id"]
            isOneToOne: false
            referencedRelation: "v_talent_card"
            referencedColumns: ["profile_id"]
          },
          {
            foreignKeyName: "casting_calls_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "casting_calls_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "v_casting_signals"
            referencedColumns: ["project_id"]
          },
          {
            foreignKeyName: "casting_calls_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "v_project_stats"
            referencedColumns: ["project_id"]
          },
          {
            foreignKeyName: "roles_casting_call_id_fkey"
            columns: ["casting_call_id"]
            isOneToOne: false
            referencedRelation: "casting_calls"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "roles_casting_call_id_fkey"
            columns: ["casting_call_id"]
            isOneToOne: false
            referencedRelation: "v_casting_signals"
            referencedColumns: ["casting_call_id"]
          },
        ]
      }
    }
    Functions: {
      accept_invite: { Args: { p_token: string }; Returns: Json }
      accept_organization_invite: { Args: { p_token: string }; Returns: string }
      add_collaborator: {
        Args: {
          p_profile: string
          p_project: string
          p_role?: Database["public"]["Enums"]["project_role"]
        }
        Returns: undefined
      }
      admin_set_organization_status: {
        Args: {
          p_org: string
          p_reason: string
          p_status: Database["public"]["Enums"]["org_verification"]
        }
        Returns: undefined
      }
      admin_set_report_status: {
        Args: {
          p_report: string
          p_resolution: string
          p_status: Database["public"]["Enums"]["report_status"]
        }
        Returns: undefined
      }
      admin_set_user_suspended: {
        Args: { p_profile: string; p_reason: string; p_suspended: boolean }
        Returns: undefined
      }
      application_display_name: {
        Args: { p_application: string }
        Returns: string
      }
      application_org_id: { Args: { p_application: string }; Returns: string }
      application_project_id: {
        Args: { p_application: string }
        Returns: string
      }
      application_talent_id: {
        Args: { p_application: string }
        Returns: string
      }
      blocked_between: { Args: { p_a: string; p_b: string }; Returns: boolean }
      brief_reachable: {
        Args: { p_project: string; p_role: string }
        Returns: boolean
      }
      callback_org_id: { Args: { p_callback: string }; Returns: string }
      can_decide: {
        Args: { p_decision: string; p_project: string }
        Returns: boolean
      }
      can_edit_project: { Args: { p_project: string }; Returns: boolean }
      can_manage_org: { Args: { p_org: string }; Returns: boolean }
      can_manage_project_team: { Args: { p_project: string }; Returns: boolean }
      can_message: { Args: { p_other: string }; Returns: boolean }
      can_rate_project: { Args: { p_project: string }; Returns: boolean }
      can_read_selftape: {
        Args: { p_bucket: string; p_name: string }
        Returns: boolean
      }
      can_review_org: { Args: { p_org: string }; Returns: boolean }
      can_see_project: { Args: { p_project: string }; Returns: boolean }
      can_simulate: { Args: { p_project: string }; Returns: boolean }
      can_use_tape_still: { Args: { p_name: string }; Returns: boolean }
      casting_call_is_public: {
        Args: { p_casting_call: string }
        Returns: boolean
      }
      casting_call_org_id: { Args: { p_casting_call: string }; Returns: string }
      casting_call_project_id: {
        Args: { p_casting_call: string }
        Returns: string
      }
      casting_is_openly_readable: {
        Args: { p_casting: string }
        Returns: boolean
      }
      decision_of: {
        Args: { p_status: Database["public"]["Enums"]["application_status"] }
        Returns: string
      }
      default_permissions: {
        Args: { p_mode: Database["public"]["Enums"]["team_mode"] }
        Returns: Json
      }
      describe_invite: { Args: { p_token: string }; Returns: Json }
      discovery_signal: {
        Args: { p_casting: string }
        Returns: {
          applicable: number
          application_id: string
          checks: Json
          engine_version: string
          met: number
          readiness: string
          role_id: string
          talent_id: string
        }[]
      }
      duplicate_project: {
        Args: {
          p_source: string
          p_title: string
          p_with_brief?: boolean
          p_with_poster?: boolean
          p_with_roles?: boolean
        }
        Returns: string
      }
      email_html: {
        Args: { p_body: string; p_cta: string; p_link: string; p_title: string }
        Returns: string
      }
      email_setting: { Args: { p_name: string }; Returns: string }
      end_submissions: { Args: { p_project: string }; Returns: undefined }
      export_my_data: { Args: Record<PropertyKey, never>; Returns: Json }
      intelligence_feed: {
        Args: { p_casting: string }
        Returns: {
          application_id: string
          band: string
          band_rank: number
          checks: Json
          computed_at: string
          engine_version: string
          queue_rank: number
          readiness: string
          reasons: Json
          role_id: string
          role_name: string
          status: Database["public"]["Enums"]["application_status"]
          submitted_at: string
          talent_id: string
          waiting_hours: number
        }[]
      }
      intelligence_trace: {
        Args: { p_casting: string }
        Returns: {
          detail: Json
          duration_ms: number
          seq: number
          step: string
        }[]
      }
      invite_to_project: {
        Args: {
          p_email: string
          p_project: string
          p_role?: Database["public"]["Enums"]["project_role"]
        }
        Returns: Json
      }
      is_conversation_creator: {
        Args: { p_conversation: string }
        Returns: boolean
      }
      is_conversation_member: {
        Args: { p_conversation: string }
        Returns: boolean
      }
      is_internal_attention: { Args: { p_type: string }; Returns: boolean }
      is_invited_to_casting: { Args: { p_casting: string }; Returns: boolean }
      is_lic_admin: { Args: Record<PropertyKey, never>; Returns: boolean }
      is_lic_support: { Args: Record<PropertyKey, never>; Returns: boolean }
      is_org_admin: { Args: { p_org: string }; Returns: boolean }
      is_org_member: { Args: { p_org: string }; Returns: boolean }
      is_org_owner: { Args: { p_org: string }; Returns: boolean }
      is_project_admin: { Args: { p_project: string }; Returns: boolean }
      is_reviewer_of: {
        Args: { p_org: string; p_profile: string }
        Returns: boolean
      }
      leave_project: { Args: { p_project: string }; Returns: undefined }
      missing_for_application: { Args: { p_talent: string }; Returns: string[] }
      move_to_selection: {
        Args: { p_project: string; p_reason: string }
        Returns: undefined
      }
      my_collaborators: {
        Args: Record<PropertyKey, never>
        Returns: {
          avatar_url: string
          email: string
          job_title: string
          last_project: string
          name: string
          orgs: string[]
          profile_id: string
          projects: number
        }[]
      }
      org_created_by_me: { Args: { p_org: string }; Returns: boolean }
      org_is_unclaimed: { Args: { p_org: string }; Returns: boolean }
      org_may_publish: { Args: { p_org: string }; Returns: boolean }
      org_role_of: {
        Args: { p_org: string }
        Returns: Database["public"]["Enums"]["org_role"]
      }
      pending_invite_role: {
        Args: { p_org: string }
        Returns: Database["public"]["Enums"]["org_role"]
      }
      platform_setting: { Args: { p_name: string }; Returns: string }
      profile_name: { Args: { p_profile: string }; Returns: string }
      project_has_public_casting: {
        Args: { p_project: string }
        Returns: boolean
      }
      project_org_id: { Args: { p_project: string }; Returns: string }
      project_permissions: { Args: { p_project: string }; Returns: Json }
      project_role_label: {
        Args: { p_role: Database["public"]["Enums"]["project_role"] }
        Returns: string
      }
      project_role_of: {
        Args: { p_project: string }
        Returns: Database["public"]["Enums"]["project_role"]
      }
      publish_missing: {
        Args: { p_project: string; p_roles: string[] }
        Returns: string[]
      }
      publish_project: {
        Args: { p_project: string; p_roles: string[] }
        Returns: undefined
      }
      publish_role: { Args: { p_role: string }; Returns: undefined }
      reconcile_email_outbox: {
        Args: Record<PropertyKey, never>
        Returns: number
      }
      record_admin_action: {
        Args: {
          p_action: string
          p_metadata?: Json
          p_reason: string
          p_subject_id: string
          p_subject_type: string
        }
        Returns: undefined
      }
      record_profile_view: { Args: { p_talent: string }; Returns: undefined }
      record_review_engagement: {
        Args: { p_application: string; p_kind: string; p_progress?: number }
        Returns: undefined
      }
      remove_org_member: {
        Args: { p_org: string; p_profile: string }
        Returns: undefined
      }
      remove_project_member: {
        Args: { p_profile: string; p_project: string }
        Returns: undefined
      }
      reopen_submissions: {
        Args: { p_deadline: string; p_project: string }
        Returns: undefined
      }
      request_account_deletion: {
        Args: { p_reason?: string }
        Returns: undefined
      }
      resend_invite: { Args: { p_invite: string }; Returns: undefined }
      revoke_project_invite: { Args: { p_invite: string }; Returns: undefined }
      role_is_public: { Args: { p_role: string }; Returns: boolean }
      role_org_id: { Args: { p_role: string }; Returns: string }
      role_project_id: { Args: { p_role: string }; Returns: string }
      self_tape_org_id: { Args: { p_self_tape: string }; Returns: string }
      self_tape_project_id: { Args: { p_self_tape: string }; Returns: string }
      set_scenario_slot: {
        Args: { p_application: string; p_role: string; p_scenario: string }
        Returns: undefined
      }
      set_wall_order: {
        Args: { p_order: string[]; p_project: string }
        Returns: undefined
      }
      set_wall_selection: {
        Args: { p_application: string; p_role: string }
        Returns: undefined
      }
      share_wall_scenario: {
        Args: { p_name: string; p_project: string }
        Returns: string
      }
      storage_path_is_own: { Args: { p_name: string }; Returns: boolean }
      sweep_submission_deadlines: {
        Args: Record<PropertyKey, never>
        Returns: number
      }
      talent_applied_to_casting: {
        Args: { p_casting: string }
        Returns: boolean
      }
      talent_applied_to_project: {
        Args: { p_project: string }
        Returns: boolean
      }
      talent_applied_to_role: { Args: { p_role: string }; Returns: boolean }
      talent_graph: {
        Args: { p_talents: string[] }
        Returns: {
          auditions_total: number
          by_year: Json
          first_audition_at: string
          last_activity_at: string
          productions_applied: number
          productions_callback: number
          productions_cast: number
          productions_shortlisted: number
          recent_applied: number
          recent_callback: number
          recent_cast: number
          recent_shortlisted: number
          talent_id: string
        }[]
      }
      tapes_past_retention: {
        Args: Record<PropertyKey, never>
        Returns: {
          application_id: string
          bucket: string
          casting_call_id: string
          closed_at: string
          path: string
          self_tape_id: string
        }[]
      }
      transfer_organization_ownership: {
        Args: { p_org: string; p_to: string }
        Returns: undefined
      }
      wall_placeable: {
        Args: { p_application: string; p_role: string }
        Returns: boolean
      }
    }
    Enums: {
      account_type: "talent" | "production"
      application_status:
        | "draft"
        | "submitted"
        | "viewed"
        | "under_review"
        | "shortlisted"
        | "callback"
        | "offer"
        | "cast"
        | "not_selected"
        | "withdrawn"
      audition_flow: "open_call" | "invited" | "in_house"
      availability_status: "available" | "on_project" | "unavailable"
      brief_visibility: "internal" | "applicants" | "public"
      callback_kind: "in_person" | "video_call" | "self_tape"
      callback_response:
        | "pending"
        | "accepted"
        | "declined"
        | "change_requested"
      casting_format: "scripted" | "non_scripted"
      casting_status: "draft" | "published" | "closed" | "archived"
      casting_visibility: "public" | "private" | "private_link" | "invite_only"
      conversation_context:
        | "application"
        | "project"
        | "casting_call"
        | "role"
        | "direct"
      media_kind:
        | "avatar"
        | "cover"
        | "headshot"
        | "portfolio"
        | "showreel"
        | "selftape"
        | "poster"
        | "logo"
        | "brief"
        | "sides"
      member_status: "active" | "invited" | "removed"
      note_visibility: "team" | "private"
      org_role: "owner" | "admin" | "casting_director" | "member" | "viewer"
      org_verification: "unverified" | "verified" | "suspended"
      platform_role: "none" | "support" | "admin"
      project_role: "decider" | "reviewer" | "viewer"
      project_status:
        | "draft"
        | "casting"
        | "selection"
        | "callbacks"
        | "pre_production"
        | "cast"
        | "archived"
      report_reason:
        | "spam"
        | "impersonation"
        | "harassment"
        | "inappropriate"
        | "fraudulent_casting"
        | "other"
      report_status: "open" | "in_review" | "resolved" | "dismissed"
      review_vote: "no" | "maybe" | "good"
      role_status: "open" | "reviewing" | "callbacks" | "booked" | "closed"
      role_type: "lead" | "supporting" | "small" | "contestant"
      team_mode: "solo" | "team" | "large_team"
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
      account_type: ["talent", "production"],
      application_status: [
        "draft",
        "submitted",
        "viewed",
        "under_review",
        "shortlisted",
        "callback",
        "offer",
        "cast",
        "not_selected",
        "withdrawn",
      ],
      audition_flow: ["open_call", "invited", "in_house"],
      availability_status: ["available", "on_project", "unavailable"],
      brief_visibility: ["internal", "applicants", "public"],
      callback_kind: ["in_person", "video_call", "self_tape"],
      callback_response: [
        "pending",
        "accepted",
        "declined",
        "change_requested",
      ],
      casting_format: ["scripted", "non_scripted"],
      casting_status: ["draft", "published", "closed", "archived"],
      casting_visibility: ["public", "private", "private_link", "invite_only"],
      conversation_context: [
        "application",
        "project",
        "casting_call",
        "role",
        "direct",
      ],
      media_kind: [
        "avatar",
        "cover",
        "headshot",
        "portfolio",
        "showreel",
        "selftape",
        "poster",
        "logo",
        "brief",
        "sides",
      ],
      member_status: ["active", "invited", "removed"],
      note_visibility: ["team", "private"],
      org_role: ["owner", "admin", "casting_director", "member", "viewer"],
      org_verification: ["unverified", "verified", "suspended"],
      platform_role: ["none", "support", "admin"],
      project_role: ["decider", "reviewer", "viewer"],
      project_status: [
        "draft",
        "casting",
        "selection",
        "callbacks",
        "pre_production",
        "cast",
        "archived",
      ],
      report_reason: [
        "spam",
        "impersonation",
        "harassment",
        "inappropriate",
        "fraudulent_casting",
        "other",
      ],
      report_status: ["open", "in_review", "resolved", "dismissed"],
      review_vote: ["no", "maybe", "good"],
      role_status: ["open", "reviewing", "callbacks", "booked", "closed"],
      role_type: ["lead", "supporting", "small", "contestant"],
      team_mode: ["solo", "team", "large_team"],
    },
  },
} as const
