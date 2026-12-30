// Types for the Supabase schema in /supabase/migrations.
// Hand-written in the same shape as `supabase gen types typescript`.
// After changing the schema you can regenerate them with:
//   npx supabase gen types typescript --project-id <id> > lib/supabase/database.types.ts

export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[];

export type SubmissionStatus = "pending" | "approved" | "rejected";
export type WorkIssueKind = "blocker" | "correction";
export type WorkIssueState = "open" | "acknowledged" | "resolved";
export type WorkIssueCategory =
  | "missing_info"
  | "waiting_on_someone"
  | "file_problem"
  | "tools"
  | "accuracy"
  | "format"
  | "missing_part"
  | "language"
  | "other";
export type AutomationTrigger = "library.final" | "session.published" | "blocker.raised";
export type AutomationState = "draft" | "active" | "paused" | "archived";
export type AutomationRunState = "done" | "failed" | "skipped";
export type ConcessionCard = "free" | "half" | "paid";
export type ConcessionStatus = "applied" | "verified" | "under_review" | "ended";
export type ConcessionRelationship = "mother" | "father" | "guardian";
export type ConcessionAttendance = "present" | "absent" | "excused";
export type PayoutStatus = "unpaid" | "paid";
export type TaskStatus = "waiting" | "open" | "done" | "cancelled";
export type ExpenseKind = "purchase" | "paid";
export type ExpenseCategory =
  "stationery" | "equipment" | "transport" | "venue" | "online" | "refreshments" | "repairs" | "other";
export type ExpenseState = "pending" | "authorised" | "accepted" | "declined" | "reimbursed" | "withdrawn";
export type ExpenseDecision = "authorise" | "accept_receipt" | "decline" | "reimburse";
export type AssetState = "available" | "offered" | "held" | "repair" | "lost" | "retired";
export type AssetCondition = "good" | "fair" | "damaged";
export type AssetEvent = "offer" | "acknowledge" | "decline" | "return" | "damage" | "loss" | "repair" | "retire";
export type PaperStageName =
  | "create_si"
  | "typeset_si"
  | "convert"
  | "typeset_en"
  | "review_si"
  | "review_en"
  | "handover"
  | "scheme"
  | "scheme_rewrite"
  | "scheme_en"
  | "mark";
export type PaperFileTag = "paper" | "corrected" | "images" | "answers" | "marked" | "source" | "final" | "other";
export type FeeFollowupStatus =
  "pending" | "messaged" | "promised" | "excused" | "dropped" | "cant_afford" | "moved_class";
export type AlNicStatus = "valid" | "parent_nic" | "invalid" | "missing";
export type AlShyBucket = "1st" | "2nd" | "3rd" | "older" | "early" | "unknown";
export type AlCheckStatus =
  | "pending"
  | "in_progress"
  | "found"
  | "not_found"
  | "need_index"
  | "called"
  | "no_answer"
  | "wrong_number"
  | "skipped";
export type AlResultSource = "doenets_paste" | "manual" | "student_submission" | "whatsapp_reply";
export type AlSubmissionStatus = "pending" | "approved" | "rejected";

export type Database = {
  __InternalSupabase: {
    PostgrestVersion: "13";
  };
  public: {
    Tables: {
      profiles: {
        Row: {
          id: string;
          email: string;
          full_name: string;
          phone: string | null;
          whatsapp: string | null;
          nic: string | null;
          avatar_path: string | null;
          date_of_birth: string | null;
          is_admin: boolean;
          is_main_admin: boolean;
          is_active: boolean;
          page_access: Json | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id: string;
          email: string;
          full_name?: string;
          phone?: string | null;
          whatsapp?: string | null;
          nic?: string | null;
          avatar_path?: string | null;
          is_admin?: boolean;
          is_main_admin?: boolean;
          is_active?: boolean;
          page_access?: Json | null;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          email?: string;
          full_name?: string;
          phone?: string | null;
          whatsapp?: string | null;
          nic?: string | null;
          avatar_path?: string | null;
          is_admin?: boolean;
          is_main_admin?: boolean;
          is_active?: boolean;
          page_access?: Json | null;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      bank_details: {
        Row: {
          user_id: string;
          bank_name: string;
          branch: string;
          account_holder: string;
          account_number: string;
          account_last4: string;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          user_id: string;
          bank_name: string;
          branch: string;
          account_holder: string;
          account_number: string;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          user_id?: string;
          bank_name?: string;
          branch?: string;
          account_holder?: string;
          account_number?: string;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "bank_details_user_id_fkey";
            columns: ["user_id"];
            isOneToOne: true;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      sections: {
        Row: {
          id: string;
          name: string;
          description: string | null;
          sort_order: number;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          name: string;
          description?: string | null;
          sort_order?: number;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          name?: string;
          description?: string | null;
          sort_order?: number;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      roles: {
        Row: {
          id: string;
          section_id: string;
          name: string;
          description: string | null;
          is_salaried: boolean;
          sort_order: number;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          section_id: string;
          name: string;
          description?: string | null;
          is_salaried?: boolean;
          sort_order?: number;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          section_id?: string;
          name?: string;
          description?: string | null;
          is_salaried?: boolean;
          sort_order?: number;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "roles_section_id_fkey";
            columns: ["section_id"];
            isOneToOne: false;
            referencedRelation: "sections";
            referencedColumns: ["id"];
          },
        ];
      };
      member_pay_starts: {
        Row: {
          user_id: string;
          from_month: string;
          set_by: string | null;
          set_at: string;
        };
        Insert: {
          user_id: string;
          from_month: string;
          set_by?: string | null;
          set_at?: string;
        };
        Update: {
          user_id?: string;
          from_month?: string;
          set_by?: string | null;
          set_at?: string;
        };
        Relationships: [];
      };
      member_salaries: {
        Row: {
          user_id: string;
          role_id: string;
          monthly_amount: number;
          from_month: string;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          user_id: string;
          role_id: string;
          monthly_amount?: number;
          from_month?: string;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          user_id?: string;
          role_id?: string;
          monthly_amount?: number;
          from_month?: string;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "member_salaries_user_id_fkey";
            columns: ["user_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "member_salaries_role_id_fkey";
            columns: ["role_id"];
            isOneToOne: false;
            referencedRelation: "roles";
            referencedColumns: ["id"];
          },
        ];
      };
      activity_log: {
        Row: {
          id: number;
          created_at: string;
          actor_id: string | null;
          actor_name: string;
          action: string;
          entity_type: string;
          entity_id: string | null;
          target_user_id: string | null;
          target_name: string | null;
          summary: string;
          details: Json;
        };
        // Written only by database functions.
        Insert: { [_ in never]: never };
        Update: { [_ in never]: never };
        Relationships: [];
      };
      pay_months: {
        Row: {
          month: string;
          closed_at: string;
          closed_by: string | null;
          note: string | null;
        };
        Insert: { [_ in never]: never };
        Update: { [_ in never]: never };
        Relationships: [
          {
            foreignKeyName: "pay_months_closed_by_fkey";
            columns: ["closed_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      payouts: {
        Row: {
          id: string;
          month: string;
          payslip_no: string;
          user_id: string | null;
          member_name: string;
          member_email: string;
          member_phone: string | null;
          member_nic: string | null;
          bank_name: string | null;
          bank_branch: string | null;
          account_holder: string | null;
          account_last4: string | null;
          salary_amount: number;
          work_amount: number;
          total_amount: number;
          approved_items: number;
          approved_units: number;
          salary_lines: Json;
          work_lines: Json;
          status: PayoutStatus;
          paid_on: string | null;
          paid_at: string | null;
          paid_by: string | null;
          payment_reference: string | null;
          receipt_token: string;
          receipt_sent_at: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: { [_ in never]: never };
        Update: { [_ in never]: never };
        Relationships: [
          {
            foreignKeyName: "payouts_user_id_fkey";
            columns: ["user_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "payouts_paid_by_fkey";
            columns: ["paid_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "payouts_month_fkey";
            columns: ["month"];
            isOneToOne: false;
            referencedRelation: "pay_months";
            referencedColumns: ["month"];
          },
        ];
      };
      notifications: {
        Row: {
          id: number;
          user_id: string;
          kind: string;
          title: string;
          body: string | null;
          link: string | null;
          dedupe_key: string | null;
          created_at: string;
          read_at: string | null;
        };
        // Created only by database functions; people can mark their own as read.
        Insert: { [_ in never]: never };
        Update: { read_at?: string | null };
        Relationships: [];
      };
      month_deadlines: {
        Row: {
          month: string;
          deadline: string;
          set_by: string | null;
          created_at: string;
        };
        Insert: { [_ in never]: never };
        Update: { [_ in never]: never };
        Relationships: [];
      };
      batches: {
        Row: {
          id: string;
          name: string;
          is_active: boolean;
          sort_order: number;
          created_at: string;
          post_pilot: boolean;
        };
        Insert: { id?: string; name: string; is_active?: boolean; sort_order?: number };
        Update: { name?: string; is_active?: boolean; sort_order?: number };
        Relationships: [];
      };
      exams: {
        Row: {
          id: string;
          batch_id: string;
          name: string;
          exam_date: string | null;
          is_active: boolean;
          series_id: string | null;
          number: number | null;
          created_at: string;
        };
        Insert: { id?: string; batch_id: string; name: string; exam_date?: string | null; is_active?: boolean };
        Update: { batch_id?: string; name?: string; exam_date?: string | null; is_active?: boolean };
        Relationships: [
          {
            foreignKeyName: "exams_batch_id_fkey";
            columns: ["batch_id"];
            isOneToOne: false;
            referencedRelation: "batches";
            referencedColumns: ["id"];
          },
        ];
      };
      centres: {
        Row: {
          id: string;
          name: string;
          is_active: boolean;
          sort_order: number;
          created_at: string;
        };
        Insert: { id?: string; name: string; is_active?: boolean; sort_order?: number };
        Update: { name?: string; is_active?: boolean; sort_order?: number };
        Relationships: [];
      };
      concession_students: {
        Row: {
          id: string;
          student_no: string;
          full_name: string;
          batch_id: string;
          centre_id: string | null;
          card_type: ConcessionCard;
          status: ConcessionStatus;
          status_changed_at: string;
          created_by: string | null;
          created_at: string;
          updated_by: string | null;
          updated_at: string;
        };
        Insert: { [_ in never]: never };
        Update: { [_ in never]: never };
        Relationships: [
          {
            foreignKeyName: "concession_students_batch_id_fkey";
            columns: ["batch_id"];
            isOneToOne: false;
            referencedRelation: "batches";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "concession_students_centre_id_fkey";
            columns: ["centre_id"];
            isOneToOne: false;
            referencedRelation: "centres";
            referencedColumns: ["id"];
          },
        ];
      };
      concession_student_private: {
        Row: {
          student_id: string;
          gn_division: string;
          certificate_issued_on: string | null;
          reason: string;
          monthly_amount: number | null;
          consent_on: string | null;
          verified_by: string | null;
          verified_at: string | null;
          updated_by: string | null;
          updated_at: string;
        };
        Insert: { [_ in never]: never };
        Update: { [_ in never]: never };
        Relationships: [
          {
            foreignKeyName: "concession_student_private_student_id_fkey";
            columns: ["student_id"];
            isOneToOne: true;
            referencedRelation: "concession_students";
            referencedColumns: ["id"];
          },
        ];
      };
      concession_guardians: {
        Row: {
          id: string;
          student_id: string;
          relationship: ConcessionRelationship;
          full_name: string;
          occupation: string;
          phone: string | null;
          created_by: string | null;
          created_at: string;
        };
        Insert: {
          student_id: string;
          relationship: ConcessionRelationship;
          full_name: string;
          occupation: string;
          phone?: string | null;
        };
        Update: {
          relationship?: ConcessionRelationship;
          full_name?: string;
          occupation?: string;
          phone?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "concession_guardians_student_id_fkey";
            columns: ["student_id"];
            isOneToOne: false;
            referencedRelation: "concession_students";
            referencedColumns: ["id"];
          },
        ];
      };
      concession_documents: {
        Row: {
          id: string;
          student_id: string;
          storage_path: string;
          file_name: string;
          mime_type: string | null;
          size_bytes: number;
          uploaded_by: string | null;
          created_at: string;
        };
        Insert: {
          student_id: string;
          storage_path: string;
          file_name: string;
          mime_type?: string | null;
          size_bytes: number;
          uploaded_by: string;
        };
        Update: { [_ in never]: never };
        Relationships: [
          {
            foreignKeyName: "concession_documents_student_id_fkey";
            columns: ["student_id"];
            isOneToOne: false;
            referencedRelation: "concession_students";
            referencedColumns: ["id"];
          },
        ];
      };
      concession_card_history: {
        Row: {
          id: number;
          student_id: string;
          card_type: ConcessionCard;
          status: ConcessionStatus;
          note: string;
          changed_by: string | null;
          changed_at: string;
        };
        Insert: { [_ in never]: never };
        Update: { [_ in never]: never };
        Relationships: [
          {
            foreignKeyName: "concession_card_history_student_id_fkey";
            columns: ["student_id"];
            isOneToOne: false;
            referencedRelation: "concession_students";
            referencedColumns: ["id"];
          },
        ];
      };
      exam_series: {
        Row: {
          id: string;
          batch_id: string;
          name: string;
          code: string;
          default_parts: { name: string; max_marks: number }[];
          is_active: boolean;
          created_at: string;
        };
        Insert: {
          batch_id: string;
          name: string;
          code: string;
          default_parts?: { name: string; max_marks: number }[];
          is_active?: boolean;
        };
        Update: {
          batch_id?: string;
          name?: string;
          code?: string;
          default_parts?: { name: string; max_marks: number }[];
          is_active?: boolean;
        };
        Relationships: [];
      };
      exam_parts: {
        Row: { id: string; exam_id: string; name: string; max_marks: number; sort_order: number; created_at: string };
        Insert: { exam_id: string; name: string; max_marks: number; sort_order?: number };
        Update: { name?: string; max_marks?: number; sort_order?: number };
        Relationships: [
          {
            foreignKeyName: "exam_parts_exam_id_fkey";
            columns: ["exam_id"];
            isOneToOne: false;
            referencedRelation: "exams";
            referencedColumns: ["id"];
          },
        ];
      };
      concession_results: {
        Row: {
          id: string;
          student_id: string;
          exam_id: string;
          attendance: ConcessionAttendance;
          note: string;
          entered_by: string | null;
          entered_at: string;
          updated_by: string | null;
          updated_at: string;
        };
        Insert: { [_ in never]: never };
        Update: { [_ in never]: never };
        Relationships: [];
      };
      concession_part_marks: {
        Row: { result_id: string; part_id: string; marks: number };
        Insert: { [_ in never]: never };
        Update: { [_ in never]: never };
        Relationships: [];
      };
      concession_payments: {
        Row: {
          student_id: string;
          month: string;
          status: "paid" | "unpaid";
          amount: number | null;
          paid_on: string | null;
          note: string;
          recorded_by: string | null;
          updated_at: string;
        };
        Insert: { [_ in never]: never };
        Update: { [_ in never]: never };
        Relationships: [];
      };
      concession_flags: {
        Row: {
          id: string;
          student_id: string;
          kind: "needs_review" | "warning" | "top";
          reason: string;
          raised_by: string | null;
          raised_at: string;
          resolved_by: string | null;
          resolved_at: string | null;
          resolve_note: string;
        };
        Insert: { [_ in never]: never };
        Update: { [_ in never]: never };
        Relationships: [];
      };
      papers: {
        Row: {
          id: string;
          title: string;
          kind: "paper" | "tute";
          exam_id: string | null;
          notes: string | null;
          status: "in_progress" | "done" | "cancelled";
          medium: "si" | "both";
          part: "mcq" | "essay" | "full";
          exam_day: string | null;
          lms_link: string | null;
          physical_link: string | null;
          handed_over_at: string | null;
          files_cleared_at: string | null;
          files_cleared_count: number | null;
          created_by: string | null;
          created_at: string;
          updated_at: string;
          completed_at: string | null;
          /** Tutes: the batch it is for (papers take their batch from the exam). */
        };
        Insert: { [_ in never]: never };
        /** Only the service role (file clean-up) updates papers directly. */
        Update: { files_cleared_at?: string | null; files_cleared_count?: number | null };
        Relationships: [
          {
            foreignKeyName: "papers_exam_id_fkey";
            columns: ["exam_id"];
            isOneToOne: false;
            referencedRelation: "exams";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "papers_created_by_fkey";
            columns: ["created_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      paper_stages: {
        Row: {
          id: string;
          paper_id: string;
          stage: PaperStageName;
          position: number;
          owner_id: string | null;
          start_date: string | null;
          due_date: string | null;
          link: string | null;
          status: "waiting" | "in_progress" | "done" | "skipped";
          started_at: string | null;
          completed_at: string | null;
        };
        Insert: { [_ in never]: never };
        Update: { [_ in never]: never };
        Relationships: [
          {
            foreignKeyName: "paper_stages_paper_id_fkey";
            columns: ["paper_id"];
            isOneToOne: false;
            referencedRelation: "papers";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "paper_stages_owner_id_fkey";
            columns: ["owner_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      paper_notes: {
        Row: {
          id: string;
          paper_id: string;
          stage: PaperStageName | null;
          author_id: string | null;
          body: string;
          created_at: string;
          parent_id: string | null;
        };
        Insert: {
          id?: string;
          paper_id: string;
          stage?: PaperStageName | null;
          author_id: string;
          body: string;
          parent_id?: string | null;
        };
        Update: { [_ in never]: never };
        Relationships: [
          {
            foreignKeyName: "paper_notes_author_id_fkey";
            columns: ["author_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      push_subscriptions: {
        Row: {
          id: string;
          user_id: string;
          endpoint: string;
          p256dh: string;
          auth: string;
          device: string | null;
          created_at: string;
          last_used_at: string | null;
          session_id: string | null;
        };
        Insert: {
          id?: string;
          user_id: string;
          endpoint: string;
          p256dh: string;
          auth: string;
          device?: string | null;
        };
        Update: { last_used_at?: string | null };
        Relationships: [];
      };
      paper_files: {
        Row: {
          id: string;
          paper_id: string;
          stage: PaperStageName;
          version: number;
          storage_path: string;
          file_name: string;
          mime_type: string | null;
          size_bytes: number;
          note: string | null;
          tag: PaperFileTag;
          is_main: boolean;
          uploaded_by: string | null;
          created_at: string;
        };
        Insert: {
          id?: string;
          paper_id: string;
          stage: PaperStageName;
          version: number;
          storage_path: string;
          file_name: string;
          mime_type?: string | null;
          size_bytes: number;
          note?: string | null;
          tag?: PaperFileTag;
          is_main?: boolean;
          uploaded_by: string;
        };
        Update: { [_ in never]: never };
        Relationships: [
          {
            foreignKeyName: "paper_files_paper_id_fkey";
            columns: ["paper_id"];
            isOneToOne: false;
            referencedRelation: "papers";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "paper_files_uploaded_by_fkey";
            columns: ["uploaded_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      text_templates: {
        Row: { id: string; user_id: string; body: string; created_at: string };
        Insert: { id?: string; user_id?: string; body: string };
        Update: { [_ in never]: never };
        Relationships: [];
      };
      task_comments: {
        Row: {
          id: string;
          task_id: string;
          parent_id: string | null;
          author_id: string | null;
          body: string;
          mentions: string[];
          file_ids: string[];
          created_at: string;
        };
        Insert: { [_ in never]: never };
        Update: { [_ in never]: never };
        Relationships: [];
      };
      work_issues: {
        Row: {
          id: string;
          task_id: string | null;
          stage_id: string | null;
          submission_id: string | null;
          kind: WorkIssueKind;
          category: WorkIssueCategory;
          severity: "low" | "normal" | "high";
          raised_by: string | null;
          owner_id: string | null;
          note: string | null;
          state: WorkIssueState;
          version: number;
          reopened: number;
          created_at: string;
          updated_at: string;
        };
        Insert: { [_ in never]: never };
        Update: { [_ in never]: never };
        Relationships: [];
      };
      task_dependencies: {
        Row: { task_id: string; requires_id: string; created_at: string };
        Insert: { [_ in never]: never };
        Update: { [_ in never]: never };
        Relationships: [];
      };
      task_series: {
        Row: {
          id: string;
          title: string;
          description: string | null;
          assignee_id: string;
          role_id: string | null;
          type_id: string | null;
          details: Json;
          priority: "normal" | "high";
          quantity: number | null;
          frequency: "weekly" | "monthly";
          weekdays: number[];
          month_day: number | null;
          starts_on: string;
          ends_on: string | null;
          paused: boolean;
          created_by: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          title: string;
          description?: string | null;
          assignee_id: string;
          role_id?: string | null;
          type_id?: string | null;
          details?: Json;
          priority?: "normal" | "high";
          quantity?: number | null;
          frequency: "weekly" | "monthly";
          weekdays?: number[];
          month_day?: number | null;
          starts_on: string;
          ends_on?: string | null;
          paused?: boolean;
          created_by: string;
        };
        Update: {
          title?: string;
          description?: string | null;
          assignee_id?: string;
          role_id?: string | null;
          type_id?: string | null;
          details?: Json;
          priority?: "normal" | "high";
          quantity?: number | null;
          frequency?: "weekly" | "monthly";
          weekdays?: number[];
          month_day?: number | null;
          starts_on?: string;
          ends_on?: string | null;
          paused?: boolean;
          updated_at?: string;
        };
        Relationships: [];
      };
      class_sessions: {
        Row: {
          id: string;
          class_id: string;
          centre_id: string | null;
          exam_id: string | null;
          mode: SessionMode;
          starts_at: string;
          ends_at: string;
          topic: string;
          meeting_link: string | null;
          coordinator_id: string | null;
          state: SessionState;
          start_reason: string;
          close_note: string;
          version: number;
          created_by: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: { [_ in never]: never };
        Update: { [_ in never]: never };
        Relationships: [];
      };
      session_checks: {
        Row: {
          id: string;
          session_id: string;
          kind: SessionCheckKind;
          owner_id: string | null;
          done: boolean;
          skipped: boolean;
          evidence: string;
          paper_id: string | null;
          tute_ids: string[];
          checked_by: string | null;
          checked_at: string | null;
        };
        Insert: { [_ in never]: never };
        Update: { [_ in never]: never };
        Relationships: [];
      };
      staff_shifts: {
        Row: {
          id: string;
          session_id: string | null;
          kind: ShiftKind;
          role_id: string | null;
          venue: string;
          starts_at: string;
          ends_at: string;
          state: ShiftState;
          assignee_id: string | null;
          vacancy_owner_id: string | null;
          started_at: string | null;
          finished_at: string | null;
          handover: string;
          version: number;
          created_by: string | null;
          created_at: string;
        };
        Insert: { [_ in never]: never };
        Update: { [_ in never]: never };
        Relationships: [];
      };
      shift_events: {
        Row: {
          id: string;
          shift_id: string;
          actor_id: string | null;
          event: string;
          item_id: string | null;
          person_id: string | null;
          note: string;
          created_at: string;
        };
        Insert: { [_ in never]: never };
        Update: { [_ in never]: never };
        Relationships: [];
      };
      leave_requests: {
        Row: {
          id: string;
          user_id: string;
          day_from: string;
          day_to: string;
          reason: string;
          state: LeaveState;
          version: number;
          decided_by: string | null;
          decided_at: string | null;
          decision_note: string;
          day_off_id: string | null;
          created_at: string;
        };
        Insert: { [_ in never]: never };
        Update: { [_ in never]: never };
        Relationships: [];
      };
      work_suggestion_dismissals: {
        Row: { user_id: string; ref: string; version: string; dismissed_at: string };
        Insert: { user_id?: string; ref: string; version: string; dismissed_at?: string };
        Update: { version?: string; dismissed_at?: string };
        Relationships: [];
      };
      expense_requests: {
        Row: {
          id: string;
          requested_by: string;
          kind: ExpenseKind;
          category: ExpenseCategory;
          title: string;
          note: string;
          amount: number;
          authorised_amount: number | null;
          actual_amount: number | null;
          spent_on: string | null;
          class_id: string | null;
          session_id: string | null;
          payer: "me" | "organisation";
          external_ref: string;
          receipt_path: string | null;
          receipt_name: string | null;
          state: ExpenseState;
          reimbursed_ref: string | null;
          reimbursed_at: string | null;
          version: number;
          created_at: string;
          updated_at: string;
        };
        // Written only through submit_expense, add_expense_receipt, withdraw_expense and decide_expense.
        Insert: { [_ in never]: never };
        Update: { [_ in never]: never };
        Relationships: [];
      };
      expense_decisions: {
        Row: {
          id: number;
          request_id: string;
          decision: "submitted" | "edited" | "receipt" | "withdrawn" | ExpenseDecision;
          decided_by: string | null;
          note: string;
          amount: number | null;
          created_at: string;
        };
        Insert: { [_ in never]: never };
        Update: { [_ in never]: never };
        Relationships: [];
      };
      automations: {
        Row: {
          id: string;
          state: AutomationState;
          version: number;
          owner_id: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: { [_ in never]: never };
        Update: { [_ in never]: never };
        Relationships: [];
      };
      automation_versions: {
        Row: {
          automation_id: string;
          version: number;
          name: string;
          trigger: AutomationTrigger;
          condition: Json;
          actions: Json;
          saved_by: string | null;
          saved_at: string;
        };
        Insert: { [_ in never]: never };
        Update: { [_ in never]: never };
        Relationships: [];
      };
      automation_runs: {
        Row: {
          id: string;
          automation_id: string;
          version: number;
          event_key: string;
          step: number;
          source_id: string;
          label: string;
          state: AutomationRunState;
          told: number;
          task_id: string | null;
          error: string | null;
          attempts: number;
          created_at: string;
          finished_at: string | null;
        };
        Insert: { [_ in never]: never };
        Update: { [_ in never]: never };
        Relationships: [];
      };
      cost_splits: {
        Row: {
          id: string;
          source: string;
          month: string;
          /** [{ class_id, bp }] in basis points. */
          shares: Json;
          created_by: string | null;
          created_at: string;
          replaced_at: string | null;
        };
        Insert: { [_ in never]: never };
        Update: { [_ in never]: never };
        Relationships: [];
      };
      equipment_assets: {
        Row: {
          id: string;
          tag: string;
          name: string;
          notes: string;
          state: AssetState;
          condition: AssetCondition;
          holder_id: string | null;
          due_on: string | null;
          version: number;
          created_at: string;
          updated_at: string;
        };
        Insert: { [_ in never]: never };
        Update: { [_ in never]: never };
        Relationships: [];
      };
      equipment_events: {
        Row: {
          id: number;
          asset_id: string;
          event: "created" | "edited" | AssetEvent;
          actor_id: string | null;
          member_id: string | null;
          condition: AssetCondition | null;
          due_on: string | null;
          note: string;
          created_at: string;
        };
        Insert: { [_ in never]: never };
        Update: { [_ in never]: never };
        Relationships: [];
      };
      guides: {
        Row: { id: string; created_by: string | null; created_at: string };
        Insert: { [_ in never]: never };
        Update: { [_ in never]: never };
        Relationships: [];
      };
      guide_versions: {
        Row: {
          id: string;
          guide_id: string;
          version: number;
          title: string;
          body: string;
          tags: string[];
          role_ids: string[];
          links: Json;
          status: "draft" | "published" | "superseded" | "archived";
          created_by: string | null;
          created_at: string;
          published_at: string | null;
        };
        Insert: { [_ in never]: never };
        Update: { [_ in never]: never };
        Relationships: [];
      };
      leave_covers: {
        Row: {
          request_id: string;
          shift_id: string;
          proposed_id: string | null;
          shift_version: number;
          response: "pending" | "accepted" | "declined";
          responded_at: string | null;
        };
        Insert: { [_ in never]: never };
        Update: { [_ in never]: never };
        Relationships: [];
      };
      task_occurrences: {
        Row: { series_id: string; day: string; task_id: string | null; error: string | null; created_at: string };
        Insert: { [_ in never]: never };
        Update: { [_ in never]: never };
        Relationships: [];
      };
      task_files: {
        Row: {
          id: string;
          task_id: string;
          kind: "brief" | "work";
          storage_path: string;
          file_name: string;
          mime_type: string | null;
          size_bytes: number;
          uploaded_by: string | null;
          seen_at: string | null;
          created_at: string;
        };
        Insert: {
          id?: string;
          task_id: string;
          kind: "brief" | "work";
          storage_path: string;
          file_name: string;
          mime_type?: string | null;
          size_bytes: number;
          uploaded_by: string;
        };
        Update: { [_ in never]: never };
        Relationships: [
          {
            foreignKeyName: "task_files_task_id_fkey";
            columns: ["task_id"];
            isOneToOne: false;
            referencedRelation: "tasks";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "task_files_uploaded_by_fkey";
            columns: ["uploaded_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      task_types: {
        Row: {
          id: string;
          name: string;
          icon: string | null;
          color: string;
          description: string | null;
          role_id: string | null;
          default_assignee_id: string | null;
          title_template: string | null;
          due_days: number | null;
          priority: "normal" | "high";
          fields: Json;
          active: boolean;
          created_by: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          name: string;
          icon?: string | null;
          color?: string;
          description?: string | null;
          role_id?: string | null;
          default_assignee_id?: string | null;
          title_template?: string | null;
          due_days?: number | null;
          priority?: "normal" | "high";
          fields?: Json;
          active?: boolean;
          created_by?: string | null;
        };
        Update: {
          name?: string;
          icon?: string | null;
          color?: string;
          description?: string | null;
          role_id?: string | null;
          default_assignee_id?: string | null;
          title_template?: string | null;
          due_days?: number | null;
          priority?: "normal" | "high";
          fields?: Json;
          active?: boolean;
        };
        Relationships: [];
      };
      tasks: {
        Row: {
          id: string;
          title: string;
          description: string | null;
          assignee_id: string;
          role_id: string | null;
          exam_id: string | null;
          fix_note: string | null;
          sent_back_at: string | null;
          centre_id: string | null;
          quantity: number | null;
          due_date: string | null;
          priority: "normal" | "high";
          status: TaskStatus;
          paper_stage_id: string | null;
          created_by: string | null;
          created_at: string;
          updated_at: string;
          completed_at: string | null;
          type_id: string | null;
          details: Json;
        };
        Insert: {
          id?: string;
          title: string;
          description?: string | null;
          assignee_id: string;
          role_id?: string | null;
          exam_id?: string | null;
          fix_note?: string | null;
          sent_back_at?: string | null;
          centre_id?: string | null;
          quantity?: number | null;
          due_date?: string | null;
          priority?: "normal" | "high";
          status?: TaskStatus;
          created_by?: string | null;
          type_id?: string | null;
          details?: Json;
        };
        Update: {
          title?: string;
          description?: string | null;
          assignee_id?: string;
          role_id?: string | null;
          exam_id?: string | null;
          fix_note?: string | null;
          sent_back_at?: string | null;
          centre_id?: string | null;
          quantity?: number | null;
          due_date?: string | null;
          priority?: "normal" | "high";
          status?: TaskStatus;
          type_id?: string | null;
          details?: Json;
        };
        Relationships: [
          {
            foreignKeyName: "tasks_assignee_id_fkey";
            columns: ["assignee_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "tasks_type_id_fkey";
            columns: ["type_id"];
            isOneToOne: false;
            referencedRelation: "task_types";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "tasks_created_by_fkey";
            columns: ["created_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "tasks_role_id_fkey";
            columns: ["role_id"];
            isOneToOne: false;
            referencedRelation: "roles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "tasks_exam_id_fkey";
            columns: ["exam_id"];
            isOneToOne: false;
            referencedRelation: "exams";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "tasks_centre_id_fkey";
            columns: ["centre_id"];
            isOneToOne: false;
            referencedRelation: "centres";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "tasks_paper_stage_id_fkey";
            columns: ["paper_stage_id"];
            isOneToOne: false;
            referencedRelation: "paper_stages";
            referencedColumns: ["id"];
          },
        ];
      };
      app_settings: {
        Row: {
          id: boolean;
          monthly_budget: number;
          deadline_enabled: boolean;
          deadline_day: number;
          reminder_days: number;
          paper_file_days: number;
          paper_default_owners: Json;
          /** { stage: { start, due } } overriding the default stage days for new papers. */
          paper_stage_offsets: Json;
          /** Work should be reviewed within this many hours (1–168). */
          review_limit_hours: number;
          lms_group_link: string | null;
          physical_group_link: string | null;
          updated_by: string | null;
          updated_at: string;
        };
        Insert: {
          id?: boolean;
          monthly_budget?: number;
          deadline_enabled?: boolean;
          deadline_day?: number;
          reminder_days?: number;
          updated_by?: string | null;
          updated_at?: string;
        };
        Update: {
          id?: boolean;
          monthly_budget?: number;
          deadline_enabled?: boolean;
          deadline_day?: number;
          reminder_days?: number;
          updated_by?: string | null;
          updated_at?: string;
        };
        Relationships: [];
      };
      announcements: {
        Row: {
          id: string;
          title: string;
          body: string | null;
          pinned: boolean;
          expires_on: string | null;
          created_by: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          title: string;
          body?: string | null;
          pinned?: boolean;
          expires_on?: string | null;
          created_by?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          title?: string;
          body?: string | null;
          pinned?: boolean;
          expires_on?: string | null;
          created_by?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "announcements_created_by_fkey";
            columns: ["created_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      rate_items: {
        Row: {
          id: string;
          role_id: string;
          name: string;
          unit: string;
          price: number;
          sort_order: number;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          role_id: string;
          name: string;
          unit?: string;
          price?: number;
          sort_order?: number;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          role_id?: string;
          name?: string;
          unit?: string;
          price?: number;
          sort_order?: number;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "rate_items_role_id_fkey";
            columns: ["role_id"];
            isOneToOne: false;
            referencedRelation: "roles";
            referencedColumns: ["id"];
          },
        ];
      };
      library_labels: {
        Row: {
          id: string;
          name: string;
          message: string;
          notice: string | null;
          created_at: string;
          updated_at: string;
          updated_by: string | null;
        };
        Insert: {
          id?: string;
          name: string;
          message: string;
          notice?: string | null;
          created_at?: string;
          updated_at?: string;
          updated_by?: string | null;
        };
        Update: {
          id?: string;
          name?: string;
          message?: string;
          notice?: string | null;
          created_at?: string;
          updated_at?: string;
          updated_by?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "library_labels_updated_by_fkey";
            columns: ["updated_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      library_label_roles: {
        Row: {
          label_id: string;
          role_id: string;
        };
        Insert: {
          label_id: string;
          role_id: string;
        };
        Update: {
          label_id?: string;
          role_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "library_label_roles_label_id_fkey";
            columns: ["label_id"];
            isOneToOne: false;
            referencedRelation: "library_labels";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "library_label_roles_role_id_fkey";
            columns: ["role_id"];
            isOneToOne: false;
            referencedRelation: "roles";
            referencedColumns: ["id"];
          },
        ];
      };
      paper_library_files: {
        Row: {
          paper_id: string;
          medium: "si" | "en";
          file_id: string;
          chosen_by: string | null;
          chosen_at: string;
          pre_approved: boolean;
        };
        Insert: {
          paper_id: string;
          medium: "si" | "en";
          file_id: string;
          chosen_by?: string | null;
          chosen_at?: string;
          pre_approved?: boolean;
        };
        Update: {
          paper_id?: string;
          medium?: "si" | "en";
          file_id?: string;
          chosen_by?: string | null;
          chosen_at?: string;
          pre_approved?: boolean;
        };
        Relationships: [
          {
            foreignKeyName: "paper_library_files_paper_id_fkey";
            columns: ["paper_id"];
            isOneToOne: false;
            referencedRelation: "papers";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "paper_library_files_file_id_fkey";
            columns: ["file_id"];
            isOneToOne: false;
            referencedRelation: "paper_files";
            referencedColumns: ["id"];
          },
        ];
      };
      paper_library_approvals: {
        Row: {
          paper_id: string;
          medium: "si" | "en";
          user_id: string;
          file_id: string;
          approved_at: string;
        };
        Insert: {
          paper_id: string;
          medium: "si" | "en";
          user_id: string;
          file_id: string;
          approved_at?: string;
        };
        Update: {
          paper_id?: string;
          medium?: "si" | "en";
          user_id?: string;
          file_id?: string;
          approved_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "paper_library_approvals_paper_id_fkey";
            columns: ["paper_id"];
            isOneToOne: false;
            referencedRelation: "papers";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "paper_library_approvals_file_id_fkey";
            columns: ["file_id"];
            isOneToOne: false;
            referencedRelation: "paper_files";
            referencedColumns: ["id"];
          },
        ];
      };
      member_roles: {
        Row: {
          user_id: string;
          role_id: string;
          assigned_at: string;
        };
        Insert: {
          user_id: string;
          role_id: string;
          assigned_at?: string;
        };
        Update: {
          user_id?: string;
          role_id?: string;
          assigned_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "member_roles_user_id_fkey";
            columns: ["user_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "member_roles_role_id_fkey";
            columns: ["role_id"];
            isOneToOne: false;
            referencedRelation: "roles";
            referencedColumns: ["id"];
          },
        ];
      };
      submissions: {
        Row: {
          id: string;
          user_id: string;
          role_id: string;
          work_month: string;
          title: string;
          description: string | null;
          quantity: number;
          date_done: string;
          links: string[];
          status: SubmissionStatus;
          admin_comment: string | null;
          reviewed_by: string | null;
          resubmitted_at: string | null;
          reviewed_at: string | null;
          rate_item_id: string | null;
          exam_id: string | null;
          centre_id: string | null;
          task_id: string | null;
          unit_price: number | null;
          amount: number | null;
          claimed_quantity: number | null;
          source: "manual" | "paper" | "task";
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          user_id: string;
          role_id: string;
          work_month: string;
          title: string;
          description?: string | null;
          quantity?: number;
          date_done: string;
          links?: string[];
          status?: SubmissionStatus;
          admin_comment?: string | null;
          reviewed_by?: string | null;
          resubmitted_at?: string | null;
          reviewed_at?: string | null;
          rate_item_id?: string | null;
          exam_id?: string | null;
          centre_id?: string | null;
          task_id?: string | null;
          claimed_quantity?: number | null;
          source?: "manual" | "paper" | "task";
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          user_id?: string;
          role_id?: string;
          work_month?: string;
          title?: string;
          description?: string | null;
          quantity?: number;
          date_done?: string;
          links?: string[];
          status?: SubmissionStatus;
          admin_comment?: string | null;
          reviewed_by?: string | null;
          resubmitted_at?: string | null;
          reviewed_at?: string | null;
          rate_item_id?: string | null;
          exam_id?: string | null;
          centre_id?: string | null;
          task_id?: string | null;
          claimed_quantity?: number | null;
          source?: "manual" | "paper" | "task";
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "submissions_exam_id_fkey";
            columns: ["exam_id"];
            isOneToOne: false;
            referencedRelation: "exams";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "submissions_centre_id_fkey";
            columns: ["centre_id"];
            isOneToOne: false;
            referencedRelation: "centres";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "submissions_task_id_fkey";
            columns: ["task_id"];
            isOneToOne: false;
            referencedRelation: "tasks";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "submissions_user_id_fkey";
            columns: ["user_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "submissions_role_id_fkey";
            columns: ["role_id"];
            isOneToOne: false;
            referencedRelation: "roles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "submissions_reviewed_by_fkey";
            columns: ["reviewed_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "submissions_rate_item_id_fkey";
            columns: ["rate_item_id"];
            isOneToOne: false;
            referencedRelation: "rate_items";
            referencedColumns: ["id"];
          },
        ];
      };
      submission_attachments: {
        Row: {
          id: string;
          submission_id: string;
          user_id: string;
          storage_path: string;
          file_name: string;
          mime_type: string | null;
          size_bytes: number;
          created_at: string;
        };
        Insert: {
          id?: string;
          submission_id: string;
          user_id: string;
          storage_path: string;
          file_name: string;
          mime_type?: string | null;
          size_bytes: number;
          created_at?: string;
        };
        Update: {
          id?: string;
          submission_id?: string;
          user_id?: string;
          storage_path?: string;
          file_name?: string;
          mime_type?: string | null;
          size_bytes?: number;
          created_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "submission_attachments_submission_id_fkey";
            columns: ["submission_id"];
            isOneToOne: false;
            referencedRelation: "submissions";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "submission_attachments_user_id_fkey";
            columns: ["user_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      submission_videos: {
        Row: {
          id: string;
          submission_id: string;
          user_id: string;
          drive_file_id: string;
          name: string;
          source: "edited" | "external";
          folder_name: string | null;
          mime_type: string | null;
          size_bytes: number | null;
          duration_ms: number | null;
          created_at: string;
        };
        Insert: {
          id?: string;
          submission_id: string;
          user_id: string;
          drive_file_id: string;
          name: string;
          source: "edited" | "external";
          folder_name?: string | null;
          mime_type?: string | null;
          size_bytes?: number | null;
          duration_ms?: number | null;
          created_at?: string;
        };
        Update: {
          id?: string;
          submission_id?: string;
          user_id?: string;
          drive_file_id?: string;
          name?: string;
          source?: "edited" | "external";
          folder_name?: string | null;
          mime_type?: string | null;
          size_bytes?: number | null;
          duration_ms?: number | null;
          created_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "submission_videos_submission_id_fkey";
            columns: ["submission_id"];
            isOneToOne: false;
            referencedRelation: "submissions";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "submission_videos_user_id_fkey";
            columns: ["user_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      fee_classes: {
        Row: {
          id: string;
          batch_id: string;
          name: string;
          is_active: boolean;
          created_by: string | null;
          created_at: string;
          /** Physical, Online or Both (Both splits by the paid list's Institute column). */
          mode: ClassMode;
          /** Who phones this class's unpaid students (Renewals). */
          followup_owner_id: string | null;
        };
        Insert: {
          id?: string;
          batch_id: string;
          name: string;
          is_active?: boolean;
          mode?: ClassMode;
          followup_owner_id?: string | null;
          created_by?: string | null;
          created_at?: string;
        };
        Update: {
          id?: string;
          batch_id?: string;
          name?: string;
          is_active?: boolean;
          created_by?: string | null;
          created_at?: string;
          mode?: ClassMode;
          followup_owner_id?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "fee_classes_batch_id_fkey";
            columns: ["batch_id"];
            isOneToOne: false;
            referencedRelation: "batches";
            referencedColumns: ["id"];
          },
        ];
      };
      fee_month_imports: {
        Row: {
          id: string;
          class_id: string;
          month: string;
          file_name: string;
          raw_row_count: number;
          unique_student_count: number;
          duplicates_merged: number;
          uploaded_by: string | null;
          uploaded_at: string;
        };
        Insert: {
          id?: string;
          class_id: string;
          month: string;
          file_name?: string;
          raw_row_count?: number;
          unique_student_count?: number;
          duplicates_merged?: number;
          uploaded_by?: string | null;
          uploaded_at?: string;
        };
        Update: {
          id?: string;
          class_id?: string;
          month?: string;
          file_name?: string;
          raw_row_count?: number;
          unique_student_count?: number;
          duplicates_merged?: number;
          uploaded_by?: string | null;
          uploaded_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "fee_month_imports_class_id_fkey";
            columns: ["class_id"];
            isOneToOne: false;
            referencedRelation: "fee_classes";
            referencedColumns: ["id"];
          },
        ];
      };
      fee_month_students: {
        Row: {
          id: string;
          class_id: string;
          month: string;
          student_key: string;
          full_name: string;
          email_norm: string;
          raw_email: string;
          whatsapp_norm: string | null;
          raw_whatsapp: string;
          mobile_norm: string | null;
          raw_mobile: string;
          institute: string;
          district: string;
          is_new_student: boolean;
          amount: number | null;
          export_label: string;
          raw_classes: string;
          created_at: string;
        };
        Insert: {
          id?: string;
          class_id: string;
          month: string;
          student_key: string;
          full_name: string;
          email_norm?: string;
          raw_email?: string;
          whatsapp_norm?: string | null;
          raw_whatsapp?: string;
          mobile_norm?: string | null;
          raw_mobile?: string;
          institute?: string;
          district?: string;
          is_new_student?: boolean;
          amount?: number | null;
          export_label?: string;
          raw_classes?: string;
          created_at?: string;
        };
        Update: {
          id?: string;
          class_id?: string;
          month?: string;
          student_key?: string;
          full_name?: string;
          email_norm?: string;
          raw_email?: string;
          whatsapp_norm?: string | null;
          raw_whatsapp?: string;
          mobile_norm?: string | null;
          raw_mobile?: string;
          institute?: string;
          district?: string;
          is_new_student?: boolean;
          amount?: number | null;
          export_label?: string;
          raw_classes?: string;
          created_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "fee_month_students_class_id_fkey";
            columns: ["class_id"];
            isOneToOne: false;
            referencedRelation: "fee_classes";
            referencedColumns: ["id"];
          },
        ];
      };
      fee_message_templates: {
        Row: {
          id: string;
          name: string;
          body: string;
          is_default: boolean;
          created_by: string | null;
          updated_by: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          name: string;
          body: string;
          is_default?: boolean;
          created_by?: string | null;
          updated_by?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          name?: string;
          body?: string;
          is_default?: boolean;
          created_by?: string | null;
          updated_by?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      fee_due_followups: {
        Row: {
          id: string;
          class_id: string;
          due_month: string;
          student_key: string;
          student_name: string;
          email_norm: string;
          whatsapp_norm: string | null;
          status: FeeFollowupStatus;
          label: string;
          message_count: number;
          last_messaged_at: string | null;
          last_messaged_by: string | null;
          last_template_id: string | null;
          note: string;
          promised_by: string | null;
          reason: string;
          moved_to_class: string | null;
          call_count: number;
          last_called_at: string | null;
          last_called_by: string | null;
          /** Set when an upload shows the student has paid since the reminders. */
          paid_seen_at: string | null;
          updated_by: string | null;
          updated_at: string;
        };
        Insert: {
          id?: string;
          class_id: string;
          due_month: string;
          student_key: string;
          student_name?: string;
          email_norm?: string;
          whatsapp_norm?: string | null;
          status?: FeeFollowupStatus;
          label?: string;
          message_count?: number;
          last_messaged_at?: string | null;
          last_messaged_by?: string | null;
          last_template_id?: string | null;
          note?: string;
          promised_by?: string | null;
          reason?: string;
          moved_to_class?: string | null;
          call_count?: number;
          last_called_at?: string | null;
          last_called_by?: string | null;
          paid_seen_at?: string | null;
          updated_by?: string | null;
          updated_at?: string;
        };
        Update: {
          id?: string;
          class_id?: string;
          due_month?: string;
          student_key?: string;
          student_name?: string;
          email_norm?: string;
          whatsapp_norm?: string | null;
          status?: FeeFollowupStatus;
          label?: string;
          message_count?: number;
          last_messaged_at?: string | null;
          last_messaged_by?: string | null;
          last_template_id?: string | null;
          note?: string;
          promised_by?: string | null;
          reason?: string;
          moved_to_class?: string | null;
          call_count?: number;
          last_called_at?: string | null;
          last_called_by?: string | null;
          paid_seen_at?: string | null;
          updated_by?: string | null;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "fee_due_followups_class_id_fkey";
            columns: ["class_id"];
            isOneToOne: false;
            referencedRelation: "fee_classes";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "fee_due_followups_last_template_id_fkey";
            columns: ["last_template_id"];
            isOneToOne: false;
            referencedRelation: "fee_message_templates";
            referencedColumns: ["id"];
          },
        ];
      };
      student_issues: {
        Row: {
          id: string;
          no: number;
          exam_year: number | null;
          student_name: string;
          phone: string | null;
          student_no: string | null;
          kind: "tute" | "post" | "payment" | "lms" | "paper" | "returned" | "other";
          details: string;
          tutes: string[];
          tutes_done: string[];
          reported_on: string;
          waiting_since: string;
          state: "open" | "solved";
          holder: string | null;
          held_at: string | null;
          later_until: string | null;
          solved_by: string | null;
          solved_at: string | null;
          created_by: string | null;
          created_at: string;
          updated_at: string;
          removed_at: string | null;
          sheet_ref: string | null;
          sheet: Json | null;
          ticket: string;
          status: "pending" | "in_progress" | "blocked" | "resolved";
          waybill: string | null;
          last_note: string | null;
          last_note_by: string | null;
          last_step: Json | null;
          link: string;
          from_student: boolean;
          photo: boolean;
        };
        // Written only through the student_issue_* functions.
        Insert: Record<string, never>;
        Update: Record<string, never>;
        Relationships: [];
      };
      student_issue_entries: {
        Row: {
          id: number;
          issue_id: string;
          kind: "recorded" | "took" | "passed" | "put_back" | "note" | "later" | "sent" | "solved" | "reopened" | "changed" | "removed" | "set";
          author: string | null;
          author_name: string;
          body: string;
          tutes: string[];
          waybill: string | null;
          to_user: string | null;
          to_name: string | null;
          until: string | null;
          at: string | null;
          edited_at: string | null;
          removed_at: string | null;
          from_sheet: boolean;
          was: Json | null;
          request_id: string | null;
          field: string | null;
          old_value: string | null;
          new_value: string | null;
        };
        Insert: Record<string, never>;
        Update: Record<string, never>;
        Relationships: [
          {
            foreignKeyName: "student_issue_entries_issue_id_fkey";
            columns: ["issue_id"];
            isOneToOne: false;
            referencedRelation: "student_issues";
            referencedColumns: ["id"];
          },
        ];
      };
      class_tutes: {
        Row: {
          id: string;
          /** Not used since 073 (one shelf for every batch); always null. */
          batch_id: string | null;
          class_id: string | null;
          code: string;
          name: string;
          paper_id: string | null;
          is_active: boolean;
          created_by: string | null;
          created_at: string;
          pages: number | null;
          reorder_level: number | null;
          print_batch: number;
          /** Last shelf count (a count of 0 saves no stock move). */
          counted_at: string | null;
          /** Cover thumbnail path in the private "tute-covers" bucket. */
          cover_path: string | null;
          /** Store-room shelf label (091); set through tute_set_place. */
          rack_shelf: string | null;
          /** Bay on that shelf, 1 to 999 (091). */
          rack_slot: number | null;
        };
        Insert: {
          id?: string;
          batch_id?: string | null;
          class_id?: string | null;
          code?: string;
          name: string;
          paper_id?: string | null;
          pages?: number | null;
          reorder_level?: number | null;
          print_batch?: number;
          is_active?: boolean;
          created_by?: string | null;
          created_at?: string;
        };
        Update: {
          id?: string;
          batch_id?: string | null;
          class_id?: string | null;
          code?: string;
          name?: string;
          paper_id?: string | null;
          is_active?: boolean;
          created_by?: string | null;
          created_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "class_tutes_batch_id_fkey";
            columns: ["batch_id"];
            isOneToOne: false;
            referencedRelation: "batches";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "class_tutes_class_id_fkey";
            columns: ["class_id"];
            isOneToOne: false;
            referencedRelation: "fee_classes";
            referencedColumns: ["id"];
          },
        ];
      };
      class_month_tutes: {
        Row: {
          id: string;
          class_id: string;
          month: string;
          tute_id: string;
          sort_order: number;
          note: string;
          /** In the folder, but not handed out yet (130). */
          give_later: boolean;
          added_by: string | null;
          created_at: string;
        };
        Insert: {
          id?: string;
          class_id: string;
          month: string;
          tute_id: string;
          sort_order?: number;
          note?: string;
          give_later?: boolean;
          added_by?: string | null;
          created_at?: string;
        };
        Update: {
          id?: string;
          class_id?: string;
          month?: string;
          tute_id?: string;
          sort_order?: number;
          note?: string;
          give_later?: boolean;
          added_by?: string | null;
          created_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "class_month_tutes_class_id_fkey";
            columns: ["class_id"];
            isOneToOne: false;
            referencedRelation: "fee_classes";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "class_month_tutes_tute_id_fkey";
            columns: ["tute_id"];
            isOneToOne: false;
            referencedRelation: "class_tutes";
            referencedColumns: ["id"];
          },
        ];
      };
      tute_printers: {
        Row: {
          id: string;
          name: string;
          phone: string;
          notes: string;
          usual_days: number;
          is_active: boolean;
          created_by: string | null;
          created_at: string;
        };
        Insert: never;
        Update: never;
        Relationships: [];
      };
      tute_print_jobs: {
        Row: {
          id: string;
          tute_id: string;
          printer_id: string | null;
          qty: number;
          received_qty: number;
          status: TutePrintJobStatus;
          cost: number | null;
          due_date: string | null;
          note: string;
          created_by: string | null;
          created_at: string;
          started_at: string | null;
          received_at: string | null;
        };
        Insert: never;
        Update: never;
        Relationships: [
          {
            foreignKeyName: "tute_print_jobs_tute_id_fkey";
            columns: ["tute_id"];
            isOneToOne: false;
            referencedRelation: "class_tutes";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "tute_print_jobs_printer_id_fkey";
            columns: ["printer_id"];
            isOneToOne: false;
            referencedRelation: "tute_printers";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "tute_print_jobs_created_by_fkey";
            columns: ["created_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      tute_stock_moves: {
        Row: {
          id: string;
          tute_id: string;
          qty: number;
          kind: TuteMoveKind;
          class_id: string | null;
          month: string | null;
          ref_id: string | null;
          note: string;
          flag: string;
          created_by: string | null;
          created_at: string;
        };
        Insert: never;
        Update: never;
        Relationships: [
          {
            foreignKeyName: "tute_stock_moves_tute_id_fkey";
            columns: ["tute_id"];
            isOneToOne: false;
            referencedRelation: "class_tutes";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "tute_stock_moves_class_id_fkey";
            columns: ["class_id"];
            isOneToOne: false;
            referencedRelation: "fee_classes";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "tute_stock_moves_created_by_fkey";
            columns: ["created_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      student_addresses: {
        Row: {
          student_key: string;
          full_name: string;
          whatsapp: string | null;
          address: string;
          lms_address: string;
          district: string;
          checked: boolean;
          checked_by: string | null;
          checked_at: string | null;
          updated_at: string;
        };
        Insert: never;
        Update: never;
        Relationships: [];
      };
      post_cards: {
        Row: {
          id: string;
          batch_id: string;
          class_id: string | null;
          name: string;
          code: string | null;
          ref_pattern: string | null;
          is_default: boolean;
          archived_at: string | null;
          created_by: string | null;
          created_at: string;
        };
        Insert: never;
        Update: never;
        Relationships: [];
      };
      post_rounds: {
        Row: {
          id: string;
          batch_id: string;
          month: string;
          kind: "main" | "top_up";
          status: PostRoundStatus;
          receipt_total: number | null;
          created_by: string | null;
          created_at: string;
          handed_over_by: string | null;
          handed_over_at: string | null;
          draft_id: string | null;
          request_id: string | null;
          grouping: "contents" | "card" | null;
          /** Whether the round was released while linked to Tute stock; never changes afterwards. */
          uses_stock: boolean;
          /** Counted within the batch's month; a cancelled round keeps its number. */
          round_no: number;
          cancelled_at: string | null;
          /** What the cancel cleared, for post_round_cancel_undo. */
          cancel_undo: Json | null;
        };
        Insert: never;
        Update: never;
        Relationships: [];
      };
      post_parcels: {
        Row: {
          id: string;
          round_id: string;
          number: number;
          student_key: string;
          full_name: string;
          whatsapp: string | null;
          address: string;
          district: string;
          tracking_no: string | null;
          status: PostParcelStatus;
          packed_by: string | null;
          packed_at: string | null;
          status_at: string | null;
          wa_sent_at: string | null;
          city: string;
          phone1: string | null;
          phone2: string | null;
          reference: string;
          tray: number | null;
          slot: number | null;
          group_key: string | null;
          handling: "bulk" | "special" | null;
          label_rev: number;
          printed_rev: number | null;
          applied_rev: number | null;
        };
        Insert: never;
        Update: never;
        Relationships: [
          {
            foreignKeyName: "post_parcels_round_id_fkey";
            columns: ["round_id"];
            isOneToOne: false;
            referencedRelation: "post_rounds";
            referencedColumns: ["id"];
          },
        ];
      };
      post_parcel_items: {
        Row: {
          id: string;
          parcel_id: string;
          tute_id: string;
          class_id: string | null;
          student_key: string;
          month: string;
          qty: number;
          active: boolean;
        };
        Insert: never;
        Update: never;
        Relationships: [
          {
            foreignKeyName: "post_parcel_items_parcel_id_fkey";
            columns: ["parcel_id"];
            isOneToOne: false;
            referencedRelation: "post_parcels";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "post_parcel_items_tute_id_fkey";
            columns: ["tute_id"];
            isOneToOne: false;
            referencedRelation: "class_tutes";
            referencedColumns: ["id"];
          },
        ];
      };
      tute_stock_reservations: {
        Row: {
          id: string;
          tute_id: string;
          round_id: string;
          month: string;
          qty: number;
          status: "active" | "committed" | "released";
          created_at: string;
          resolved_at: string | null;
        };
        Insert: never;
        Update: never;
        Relationships: [];
      };
      al_calls: {
        Row: {
          id: string;
          campaign_id: string;
          student_id: string;
          caller: string;
          device: string;
          user_id: string | null;
          kind: string;
          outcome: string | null;
          call_back_at: string | null;
          note: string;
          started_at: string;
          saved_at: string;
          finished_at: string | null;
          undone_at: string | null;
        };
        // Written only by the database functions.
        Insert: Record<string, never>;
        Update: Record<string, never>;
        Relationships: [];
      };
      al_call_cards: {
        Row: {
          student_id: string;
          campaign_id: string;
          held_by: string | null;
          held_device: string | null;
          held_until: string | null;
          publish_ok: boolean | null;
          photo_received: boolean;
          details_by: string | null;
          details_at: string | null;
        };
        // Written only by the database functions.
        Insert: Record<string, never>;
        Update: Record<string, never>;
        Relationships: [];
      };
      al_campaigns: {
        Row: {
          id: string;
          exam_year: number;
          title: string;
          public_token: string;
          progress_token: string | null;
          progress_contacts: boolean;
          progress_calling: boolean;
          public_form_open: boolean;
          source_file_name: string;
          whatsapp_message: string;
          imported_at: string | null;
          imported_by: string | null;
          raw_row_count: number;
          duplicates_merged: number;
          created_by: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          exam_year: number;
          title: string;
          public_token?: string;
          progress_token?: string | null;
          progress_contacts?: boolean;
          progress_calling?: boolean;
          public_form_open?: boolean;
          source_file_name?: string;
          whatsapp_message?: string;
          imported_at?: string | null;
          imported_by?: string | null;
          raw_row_count?: number;
          duplicates_merged?: number;
          created_by?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          exam_year?: number;
          title?: string;
          public_token?: string;
          progress_token?: string | null;
          progress_contacts?: boolean;
          progress_calling?: boolean;
          public_form_open?: boolean;
          source_file_name?: string;
          whatsapp_message?: string;
          imported_at?: string | null;
          imported_by?: string | null;
          raw_row_count?: number;
          duplicates_merged?: number;
          created_by?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      al_students: {
        Row: {
          id: string;
          campaign_id: string;
          student_key: string;
          full_name: string;
          email: string;
          alternate_emails: string[];
          nic: string;
          nic_status: AlNicStatus;
          alternate_nics: string[];
          mobile: string;
          mobile_norm: string | null;
          whatsapp: string;
          whatsapp_norm: string | null;
          messaged_at: string | null;
          consent_at: string | null;
          last_import_id: string | null;
          date_of_birth: string | null;
          gender: string;
          district: string;
          school: string;
          institute: string;
          address: string;
          lms_student_index: string;
          joined_date: string;
          shy_bucket: AlShyBucket;
          birth_year: number | null;
          enrollments: number;
          live_sessions: number;
          recordings_watched: number;
          study_hours: number;
          papers_written: number;
          merged_count: number;
          source_exam_year: string;
          assigned_to: string | null;
          assigned_at: string | null;
          check_status: AlCheckStatus;
          followup_notes: string;
          last_contacted_at: string | null;
          result_source: AlResultSource | null;
          exam_index_number: string;
          doe_name: string;
          stream: string;
          ict_grade: string;
          subjects: Json;
          general_english_grade: string;
          common_general_test: string;
          z_score: number | null;
          district_rank: number | null;
          island_rank: number | null;
          result_summary: string;
          raw_result_paste: string;
          result_verified: boolean;
          checked_by: string | null;
          checked_at: string | null;
          result_reset_at: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          campaign_id: string;
          student_key: string;
          full_name: string;
          email?: string;
          alternate_emails?: string[];
          nic?: string;
          nic_status?: AlNicStatus;
          alternate_nics?: string[];
          mobile?: string;
          mobile_norm?: string | null;
          whatsapp?: string;
          whatsapp_norm?: string | null;
          messaged_at?: string | null;
          consent_at?: string | null;
          last_import_id?: string | null;
          date_of_birth?: string | null;
          gender?: string;
          district?: string;
          school?: string;
          institute?: string;
          address?: string;
          lms_student_index?: string;
          joined_date?: string;
          shy_bucket?: AlShyBucket;
          birth_year?: number | null;
          enrollments?: number;
          live_sessions?: number;
          recordings_watched?: number;
          study_hours?: number;
          papers_written?: number;
          merged_count?: number;
          source_exam_year?: string;
          assigned_to?: string | null;
          assigned_at?: string | null;
          check_status?: AlCheckStatus;
          followup_notes?: string;
          last_contacted_at?: string | null;
          result_source?: AlResultSource | null;
          exam_index_number?: string;
          doe_name?: string;
          stream?: string;
          ict_grade?: string;
          subjects?: Json;
          general_english_grade?: string;
          common_general_test?: string;
          z_score?: number | null;
          district_rank?: number | null;
          island_rank?: number | null;
          result_summary?: string;
          raw_result_paste?: string;
          result_verified?: boolean;
          checked_by?: string | null;
          checked_at?: string | null;
          result_reset_at?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          campaign_id?: string;
          student_key?: string;
          full_name?: string;
          email?: string;
          alternate_emails?: string[];
          nic?: string;
          nic_status?: AlNicStatus;
          alternate_nics?: string[];
          mobile?: string;
          mobile_norm?: string | null;
          whatsapp?: string;
          whatsapp_norm?: string | null;
          messaged_at?: string | null;
          consent_at?: string | null;
          last_import_id?: string | null;
          date_of_birth?: string | null;
          gender?: string;
          district?: string;
          school?: string;
          institute?: string;
          address?: string;
          lms_student_index?: string;
          joined_date?: string;
          shy_bucket?: AlShyBucket;
          birth_year?: number | null;
          enrollments?: number;
          live_sessions?: number;
          recordings_watched?: number;
          study_hours?: number;
          papers_written?: number;
          merged_count?: number;
          source_exam_year?: string;
          assigned_to?: string | null;
          assigned_at?: string | null;
          check_status?: AlCheckStatus;
          followup_notes?: string;
          last_contacted_at?: string | null;
          result_source?: AlResultSource | null;
          exam_index_number?: string;
          doe_name?: string;
          stream?: string;
          ict_grade?: string;
          subjects?: Json;
          general_english_grade?: string;
          common_general_test?: string;
          z_score?: number | null;
          district_rank?: number | null;
          island_rank?: number | null;
          result_summary?: string;
          raw_result_paste?: string;
          result_verified?: boolean;
          checked_by?: string | null;
          checked_at?: string | null;
          result_reset_at?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      al_result_submissions: {
        Row: {
          id: string;
          campaign_id: string;
          matched_student_id: string | null;
          status: AlSubmissionStatus;
          student_name: string;
          nic: string;
          phone: string;
          phone_norm: string | null;
          email: string;
          school: string;
          district: string;
          exam_index_number: string;
          stream: string;
          ict_grade: string;
          subjects: Json;
          general_english_grade: string;
          common_general_test: string;
          z_score: number | null;
          district_rank: number | null;
          island_rank: number | null;
          result_summary: string;
          raw_result_paste: string;
          student_message: string;
          consent: boolean;
          reviewed_by: string | null;
          reviewed_at: string | null;
          review_note: string;
          created_at: string;
        };
        Insert: {
          id?: string;
          campaign_id: string;
          matched_student_id?: string | null;
          status?: AlSubmissionStatus;
          student_name: string;
          nic?: string;
          phone?: string;
          phone_norm?: string | null;
          email?: string;
          school?: string;
          district?: string;
          exam_index_number?: string;
          stream?: string;
          ict_grade?: string;
          subjects?: Json;
          general_english_grade?: string;
          common_general_test?: string;
          z_score?: number | null;
          district_rank?: number | null;
          island_rank?: number | null;
          result_summary?: string;
          raw_result_paste?: string;
          student_message?: string;
          consent?: boolean;
          reviewed_by?: string | null;
          reviewed_at?: string | null;
          review_note?: string;
          created_at?: string;
        };
        Update: {
          id?: string;
          campaign_id?: string;
          matched_student_id?: string | null;
          status?: AlSubmissionStatus;
          student_name?: string;
          nic?: string;
          phone?: string;
          phone_norm?: string | null;
          email?: string;
          school?: string;
          district?: string;
          exam_index_number?: string;
          stream?: string;
          ict_grade?: string;
          subjects?: Json;
          general_english_grade?: string;
          common_general_test?: string;
          z_score?: number | null;
          district_rank?: number | null;
          island_rank?: number | null;
          result_summary?: string;
          raw_result_paste?: string;
          student_message?: string;
          consent?: boolean;
          reviewed_by?: string | null;
          reviewed_at?: string | null;
          review_note?: string;
          created_at?: string;
        };
        Relationships: [];
      };
      // Written only through the mark_* functions.
      mark_students: {
        Row: {
          id: string;
          student_no: string | null;
          full_name: string;
          name_key: string;
          exam_year: number;
          district: string;
          centre_id: string | null;
          papers_written: number;
          to_check: boolean;
          created_by: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: never;
        Update: never;
        Relationships: [];
      };
      mark_student_contacts: {
        Row: { student_id: string; email: string };
        Insert: never;
        Update: never;
        Relationships: [
          {
            foreignKeyName: "mark_student_contacts_student_id_fkey";
            columns: ["student_id"];
            isOneToOne: true;
            referencedRelation: "mark_students";
            referencedColumns: ["id"];
          },
        ];
      };
      mark_exams: {
        Row: {
          exam_id: string;
          pass_percent: number;
          grades: Json;
          state: "open" | "locked";
          opened_by: string | null;
          opened_at: string;
          locked_by: string | null;
          locked_at: string | null;
          updated_at: string;
        };
        Insert: never;
        Update: never;
        Relationships: [];
      };
      mark_answers: {
        Row: {
          sheet_id: string;
          part_id: string;
          file_id: string;
          sent_at: string | null;
          sent_count: number;
          added_at: string;
        };
        Insert: never;
        Update: never;
        Relationships: [
          {
            foreignKeyName: "mark_answers_sheet_id_fkey";
            columns: ["sheet_id"];
            isOneToOne: false;
            referencedRelation: "mark_sheets";
            referencedColumns: ["id"];
          },
        ];
      };
      mark_sheets: {
        Row: {
          id: string;
          exam_id: string;
          student_id: string;
          centre_id: string | null;
          remarks: string;
          added_by: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: never;
        Update: never;
        Relationships: [
          {
            foreignKeyName: "mark_sheets_student_id_fkey";
            columns: ["student_id"];
            isOneToOne: false;
            referencedRelation: "mark_students";
            referencedColumns: ["id"];
          },
        ];
      };
      mark_entries: {
        Row: {
          sheet_id: string;
          part_id: string;
          status: "waiting" | "marked" | "missing";
          marks: number | null;
          assigned_to: string | null;
          assigned_by: string | null;
          assigned_at: string | null;
          marked_by: string | null;
          marked_at: string | null;
          version: number;
          updated_at: string;
        };
        Insert: never;
        Update: never;
        Relationships: [
          {
            foreignKeyName: "mark_entries_sheet_id_fkey";
            columns: ["sheet_id"];
            isOneToOne: false;
            referencedRelation: "mark_sheets";
            referencedColumns: ["id"];
          },
        ];
      };
      mark_paper_counts: {
        Row: {
          exam_id: string;
          centre_id: string;
          part_id: string;
          received: number;
          set_by: string | null;
          updated_at: string;
        };
        Insert: never;
        Update: never;
        Relationships: [];
      };
      mark_checks: {
        Row: {
          sheet_id: string;
          part_id: string;
          entry_version: number;
          saved_marks: number;
          check_marks: number;
          corrected: boolean;
          marked_by: string | null;
          checked_by: string | null;
          checked_at: string;
        };
        Insert: never;
        Update: never;
        Relationships: [
          {
            foreignKeyName: "mark_checks_sheet_id_fkey";
            columns: ["sheet_id"];
            isOneToOne: false;
            referencedRelation: "mark_sheets";
            referencedColumns: ["id"];
          },
        ];
      };
      mark_entry_log: {
        Row: {
          id: number;
          sheet_id: string;
          part_id: string;
          old_status: "waiting" | "marked" | "missing";
          old_marks: number | null;
          new_status: "waiting" | "marked" | "missing";
          new_marks: number | null;
          changed_by: string | null;
          changed_at: string;
        };
        Insert: never;
        Update: never;
        Relationships: [];
      };
    };
    Views: {
      approved_work_summary: {
        Row: {
          user_id: string;
          work_month: string;
          role_id: string;
          approved_count: number;
          total_quantity: number;
        };
        Relationships: [];
      };
    };
    Functions: {
      exam_series_next: { Args: { p_series: string; p_exam_date?: string | null }; Returns: string };
      is_admin: { Args: Record<PropertyKey, never>; Returns: boolean };
      is_active_member: { Args: Record<PropertyKey, never>; Returns: boolean };
      nic_birth_date: { Args: { nic: string }; Returns: string | null };
      is_main_admin: { Args: Record<PropertyKey, never>; Returns: boolean };
      set_member_pay_start: { Args: { p_user: string; p_next: boolean }; Returns: string | null };
      my_two_step_on: { Args: Record<PropertyKey, never>; Returns: boolean };
      push_subscription_save: {
        Args: { p_endpoint: string; p_p256dh: string; p_auth: string; p_device: string };
        Returns: undefined;
      };
      push_subscription_refresh: { Args: { p_endpoint: string }; Returns: boolean };
      live_push_subscriptions: {
        Args: { p_user: string };
        Returns: { id: string; endpoint: string; p256dh: string; auth: string }[];
      };
      claimed_drive_videos: {
        Args: { p_ids: string[]; p_submission?: string | null };
        Returns: { drive_file_id: string; mine: boolean }[];
      };
      log_event: { Args: { p_action: string; p_target?: string | null; p_details?: Json }; Returns: undefined };
      close_pay_month: { Args: { p_month: string; p_note?: string | null }; Returns: number };
      reopen_pay_month: { Args: { p_month: string }; Returns: undefined };
      open_pay_period: { Args: { p_day: string }; Returns: string };
      work_deadline: { Args: { p_month: string }; Returns: string | null };
      work_deadlines: { Args: { p_months: string[] }; Returns: { month: string; deadline: string | null }[] };
      set_month_deadline: { Args: { p_month: string; p_last_day: string | null }; Returns: undefined };
      send_deadline_reminders: { Args: Record<PropertyKey, never>; Returns: number };
      create_paper: {
        Args: {
          p_title: string;
          p_kind: string;
          p_exam: string | null;
          p_notes: string | null;
          p_stages: Json;
          p_medium?: string;
          p_part?: string;
          p_exam_day?: string | null;
        };
        Returns: string;
      };
      update_paper_stage: {
        Args: {
          p_stage: string;
          p_owner: string | null;
          p_start: string | null;
          p_due: string | null;
          p_action?: string;
        };
        Returns: undefined;
      };
      task_file_seen: { Args: { p_file: string }; Returns: undefined };
      post_task_comment: {
        Args: { p_task: string; p_parent: string | null; p_body: string; p_mentions?: string[]; p_files?: string[] };
        Returns: string;
      };
      task_thread: { Args: { p_task: string }; Returns: Json };
      raise_work_issue: {
        Args: {
          p_target: string;
          p_id: string;
          p_kind: WorkIssueKind;
          p_category: WorkIssueCategory;
          p_severity?: string;
          p_note?: string | null;
        };
        Returns: string;
      };
      transition_work_issue: {
        Args: { p_id: string; p_version: number; p_next: WorkIssueState; p_note?: string | null };
        Returns: number;
      };
      set_task_prerequisites: { Args: { p_task: string; p_requires: string[] }; Returns: string };
      generate_recurring_tasks: { Args: { p_until?: string | null }; Returns: number };
      save_class_session: {
        Args: {
          p_id: string | null;
          p_version: number | null;
          p_class: string;
          p_mode: SessionMode;
          p_starts: string;
          p_ends: string;
          p_centre?: string | null;
          p_exam?: string | null;
          p_topic?: string;
          p_link?: string | null;
          p_coordinator?: string | null;
        };
        Returns: string;
      };
      set_session_state: {
        Args: { p_id: string; p_version: number; p_next: SessionState; p_note?: string };
        Returns: number;
      };
      update_session_checks: { Args: { p_session: string; p_changes: Json }; Returns: number };
      save_shift: {
        Args: {
          p_id: string | null;
          p_version: number | null;
          p_session: string | null;
          p_kind: ShiftKind;
          p_starts: string;
          p_ends: string;
          p_assignee?: string | null;
          p_role?: string | null;
          p_venue?: string;
        };
        Returns: string;
      };
      set_shift_state: { Args: { p_id: string; p_version: number; p_next: ShiftState }; Returns: number };
      record_duty: {
        Args: {
          p_shift: string;
          p_version: number;
          p_event: DutyEvent;
          p_item?: string | null;
          p_note?: string;
          p_done?: boolean;
        };
        Returns: number;
      };
      my_duty: { Args: { p_shift: string }; Returns: Json };
      active_member_names: { Args: Record<string, never>; Returns: { id: string; name: string }[] };
      submit_expense: {
        Args: {
          p_id: string | null;
          p_version: number;
          p_kind: ExpenseKind;
          p_category: ExpenseCategory;
          p_title: string;
          p_note: string;
          p_amount: number;
          p_spent_on: string | null;
          p_class: string | null;
          p_session: string | null;
          p_payer: "me" | "organisation";
          p_ref: string;
          p_receipt_path: string | null;
          p_receipt_name: string | null;
        };
        Returns: string;
      };
      add_expense_receipt: {
        Args: {
          p_id: string;
          p_version: number;
          p_path: string;
          p_name: string;
          p_actual: number;
          p_spent_on: string;
          p_ref: string;
        };
        Returns: undefined;
      };
      withdraw_expense: { Args: { p_id: string; p_version: number }; Returns: undefined };
      decide_expense: {
        Args: {
          p_id: string;
          p_version: number;
          p_decision: ExpenseDecision;
          p_note: string;
          p_amount?: number | null;
          p_ref?: string | null;
        };
        Returns: undefined;
      };
      money_expenses: {
        Args: { p_from: string; p_to: string };
        Returns: { month: string; expenses: number }[];
      };
      money_cost_items: {
        Args: { p_month: string };
        Returns: {
          source: string;
          kind: "printing" | "postage" | "expense";
          label: string;
          amount: number;
          class_id: string | null;
          batch_id: string | null;
        }[];
      };
      preview_automation: {
        Args: { p_trigger: string; p_condition: Json; p_actions: Json };
        Returns: {
          happened_at: string;
          label: string;
          step: number;
          kind: "notify" | "task";
          people: string[];
          title: string;
          body: string;
          due_days: number | null;
          problem: string | null;
        }[];
      };
      save_automation: {
        Args: {
          p_id: string | null;
          p_version: number | null;
          p_name: string;
          p_trigger: string;
          p_condition: Json;
          p_actions: Json;
        };
        Returns: string;
      };
      set_automation_state: { Args: { p_id: string; p_version: number; p_next: string }; Returns: undefined };
      retry_automation_run: { Args: { p_run: string }; Returns: AutomationRunState };
      daily_briefing: {
        Args: { p_day: string };
        Returns: { section: string; key: string; total: number; fresh: number; names: string[] | null }[];
      };
      save_cost_split: { Args: { p_source: string; p_month: string; p_shares: Json }; Returns: undefined };
      save_asset: { Args: { p_id: string | null; p_tag: string; p_name: string; p_notes: string }; Returns: string };
      move_asset: {
        Args: {
          p_asset: string;
          p_version: number;
          p_event: AssetEvent;
          p_member?: string | null;
          p_condition?: AssetCondition | null;
          p_due?: string | null;
          p_note?: string;
        };
        Returns: undefined;
      };
      remind_equipment_returns: { Args: Record<string, never>; Returns: number };
      expense_class_options: { Args: Record<string, never>; Returns: { id: string; name: string }[] };
      equipment_people: { Args: Record<string, never>; Returns: { id: string; name: string; is_active: boolean }[] };
      search_guides: {
        Args: { p_text?: string; p_role?: string | null; p_limit?: number };
        Returns: {
          guide_id: string;
          version: number;
          title: string;
          tags: string[];
          role_ids: string[];
          snippet: string;
          published_at: string | null;
        }[];
      };
      save_guide_draft: {
        Args: {
          p_guide: string | null;
          p_title: string;
          p_body: string;
          p_tags: string[];
          p_roles: string[];
          p_links: Json;
        };
        Returns: string;
      };
      publish_guide: { Args: { p_guide: string }; Returns: number };
      archive_guide: { Args: { p_guide: string }; Returns: undefined };
      discard_guide_draft: { Args: { p_guide: string }; Returns: undefined };
      my_cover_asks: {
        Args: Record<string, never>;
        Returns: {
          request_id: string;
          shift_id: string;
          starts_at: string;
          ends_at: string;
          kind: ShiftKind;
          venue: string;
          asked_by: string | null;
        }[];
      };
      request_leave: { Args: { p_from: string; p_to: string; p_reason: string; p_covers: Json }; Returns: string };
      respond_cover: { Args: { p_request: string; p_shift: string; p_accept: boolean }; Returns: undefined };
      withdraw_leave: { Args: { p_id: string }; Returns: undefined };
      decide_leave: {
        Args: { p_id: string; p_version: number; p_approve: boolean; p_note?: string };
        Returns: { state: LeaveState; covered: number; gaps: number };
      };
      assignee_load: {
        Args: { p_from: string; p_to: string; p_role?: string | null; p_stage?: string | null };
        Returns: {
          user_id: string;
          name: string;
          has_role: boolean;
          due_work: number;
          clash: boolean;
          away: boolean;
          samples: number;
          median_hours: number | null;
        }[];
      };
      set_main_paper_file: { Args: { p_file: string }; Returns: undefined };
      update_paper_file: {
        Args: { p_file: string; p_name: string; p_tag: string; p_note: string };
        Returns: undefined;
      };
      notify_stage_files: { Args: { p_paper: string; p_stage: string; p_files: string[] }; Returns: number };
      paper_library: {
        Args: Record<PropertyKey, never>;
        Returns: {
          file_id: string;
          paper_id: string;
          title: string;
          kind: "paper" | "tute";
          part: "mcq" | "essay" | "full";
          medium: "si" | "both";
          exam_day: string | null;
          exam_name: string | null;
          batch_name: string | null;
          stage: PaperStageName;
          version: number;
          file_name: string;
          size_bytes: number;
          created_at: string;
        }[];
      };
      paper_add_past: {
        Args: { p_title: string; p_part: string; p_medium: string; p_exam_day?: string | null; p_exam?: string | null };
        Returns: string;
      };
      set_stage_link: { Args: { p_stage: string; p_link: string | null }; Returns: undefined };
      set_paper_links: {
        Args: { p_paper: string; p_lms: string | null; p_physical: string | null };
        Returns: undefined;
      };
      storage_usage: { Args: Record<PropertyKey, never>; Returns: { bucket: string; files: number; bytes: number }[] };
      set_paper_file_days: { Args: { p_days: number }; Returns: undefined };
      set_paper_default_owners: { Args: { p_owners: Json }; Returns: undefined };
      group_links: {
        Args: Record<PropertyKey, never>;
        Returns: { lms_group_link: string | null; physical_group_link: string | null }[];
      };
      has_page: { Args: { p_page: string; p_edit?: boolean }; Returns: boolean };
      team_directory: {
        Args: Record<PropertyKey, never>;
        Returns: {
          id: string;
          name: string;
          email: string | null;
          phone: string | null;
          whatsapp: string | null;
          is_active: boolean;
        }[];
      };
      paper_settings: {
        Args: Record<PropertyKey, never>;
        Returns: {
          paper_file_days: number;
          paper_default_owners: Json;
          lms_group_link: string | null;
          physical_group_link: string | null;
        }[];
      };
      set_group_links: { Args: { p_lms: string | null; p_physical: string | null }; Returns: undefined };
      paper_contacts: {
        Args: { p_paper: string };
        Returns: { stage: string; user_id: string; full_name: string; whatsapp: string | null }[];
      };
      set_paper_status: { Args: { p_paper: string; p_status: string }; Returns: undefined };
      concession_missing: { Args: { p_id: string; p_card?: string | null }; Returns: string[] };
      concession_student_save: { Args: { p: Json; p_expected_updated_at?: string | null }; Returns: string };
      concession_student_set_card: {
        Args: {
          p_id: string;
          p_card: string;
          p_status: string;
          p_note?: string;
          p_expected_updated_at?: string | null;
        };
        Returns: undefined;
      };
      concession_student_delete: { Args: { p_id: string }; Returns: string[] };
      concession_document_opened: { Args: { p_doc: string }; Returns: undefined };
      concession_roster: {
        Args: { p_exam: string };
        Returns: {
          student_id: string;
          student_no: string;
          full_name: string;
          card_type: ConcessionCard;
          centre_id: string | null;
        }[];
      };
      concession_results_save: { Args: { p_exam: string; p_rows: Json }; Returns: number };
      concession_payment_set: {
        Args: {
          p_student: string;
          p_month: string;
          p_status: "paid" | "unpaid" | null;
          p_amount?: number | null;
          p_paid_on?: string | null;
          p_note?: string;
        };
        Returns: undefined;
      };
      concession_flag_raise: { Args: { p_student: string; p_kind: string; p_reason: string }; Returns: string };
      concession_flag_resolve: { Args: { p_flag: string; p_note?: string }; Returns: undefined };
      concession_result_totals: {
        Args: { p_from: string; p_to: string; p_student?: string | null };
        Returns: {
          student_id: string;
          exam_id: string;
          exam_date: string;
          attendance: ConcessionAttendance;
          total: number | null;
          max_total: number | null;
          parts_marked: number;
          parts: number;
        }[];
      };
      concession_students_import: { Args: { p_rows: Json; p_file_name: string }; Returns: number };
      concession_payments_import: { Args: { p_rows: Json; p_file_name: string }; Returns: number };
      set_payouts_paid: {
        Args: { p_ids: string[]; p_paid: boolean; p_paid_on?: string | null; p_reference?: string | null };
        Returns: number;
      };
      fee_class_save: {
        Args: {
          p_id: string | null;
          p_batch_id: string;
          p_name: string;
          p_is_active?: boolean;
          p_mode?: ClassMode | null;
        };
        Returns: string;
      };
      class_paid_count_save: { Args: { p_class: string; p_count: number }; Returns: undefined };
      class_paid_count_undo: { Args: { p_class: string }; Returns: number };
      // Stage times.
      paper_stages_set_times: { Args: { p_paper: string; p_times: Json }; Returns: number };
      // Exam countdown (papers).
      paper_stage_offsets: { Args: Record<string, never>; Returns: Json };
      paper_stage_offsets_set: { Args: { p_offsets: Json }; Returns: undefined };
      paper_stage_stats: {
        Args: Record<string, never>;
        Returns: { stage: PaperStageName; done: number; late: number; avg_days_late: number; median_days: number }[];
      };
      // Days off (who's free).
      day_off_add: { Args: { p_from: string; p_to: string; p_note?: string; p_user?: string | null }; Returns: string };
      day_off_delete: { Args: { p_id: string }; Returns: undefined };
      team_days_off: {
        Args: { p_from: string; p_to: string };
        /** note is '' unless you are an admin or it is your own. */
        Returns: { id: string; user_id: string; day_from: string; day_to: string; note: string }[];
      };
      // Renewals (Fee reminders).
      fee_class_owner_set: { Args: { p_class: string; p_owner: string | null }; Returns: undefined };
      fee_followup_outcome: {
        Args: {
          p_class_id: string;
          p_due_month: string;
          p_student_key: string;
          p_student_name: string;
          p_whatsapp_norm: string | null;
          p_outcome: "no_answer" | "promised" | "cant_afford" | "moved_class" | "dropped" | "excused";
          p_promised_by?: string | null;
          p_reason?: string | null;
          p_moved_to?: string | null;
          p_note?: string | null;
          p_called?: boolean;
        };
        Returns: Database["public"]["Tables"]["fee_due_followups"]["Row"];
      };
      fee_renewal_record: {
        Args: {
          p_class: string;
          p_month: string;
          p_prev_total: number;
          p_renewed: number;
          p_new: number;
          p_due_keys: string[];
        };
        Returns: undefined;
      };
      fee_renewal_history: {
        Args: { p_month: string };
        Returns: { class_id: string; day: string; prev_total: number; renewed: number; new_students: number }[];
      };
      fee_renewal_settings: { Args: Record<string, never>; Returns: { due_day: number; target_pct: number }[] };
      fee_renewal_settings_set: { Args: { p_due_day: number; p_target_pct: number }; Returns: undefined };
      // Review limit (Work review).
      review_limit_hours: { Args: Record<string, never>; Returns: number };
      review_limit_set: { Args: { p_hours: number }; Returns: undefined };
      review_waiting_summary: {
        Args: Record<string, never>;
        Returns: { waiting: number; over_limit: number; oldest_at: string | null; oldest_month: string | null }[];
      };
      // Public salary receipt (anyone with the code; only while paid).
      payout_receipt: {
        Args: { p_token: string };
        Returns: {
          first_name: string;
          month: string;
          payslip_no: string;
          salary_amount: number;
          work_amount: number;
          approved_items: number;
          total_amount: number;
          paid_on: string;
          payment_reference: string | null;
        }[];
      };
      // Receipt sent record (main admins only).
      mark_receipt_sent: { Args: { p_id: string }; Returns: string };
      // Paper library labels (admins).
      save_library_label: {
        Args: { p_id: string | null; p_name: string; p_message: string; p_notice: string | null; p_roles: string[] };
        Returns: string;
      };
      delete_library_label: { Args: { p_id: string }; Returns: undefined };
      // Paper library: the chosen paper per medium and its approvals.
      finalize_library_paper: { Args: { p_paper: string; p_medium: string; p_file: string }; Returns: undefined };
      library_finalizer: { Args: { p_paper: string; p_medium: string }; Returns: string | null };
      // Money page (main admins only).
      class_fee_set: { Args: { p_class: string; p_from_month: string; p_fee: number }; Returns: undefined };
      class_fee_list: {
        Args: Record<string, never>;
        Returns: {
          class_id: string;
          class_name: string;
          batch_name: string;
          is_active: boolean;
          /** Fee in force this month, null when none is set. */
          fee: number | null;
          from_month: string | null;
        }[];
      };
      money_income: {
        Args: { p_from: string; p_to: string };
        Returns: {
          class_id: string;
          class_name: string;
          batch_name: string;
          month: string;
          fee: number | null;
          /** Newest paid count (upload or typed), null when none. */
          paid: number | null;
          free: number;
          amount_total: number | null;
          /** null when there is no fee or no count. */
          income: number | null;
          income_source: "amounts" | "fee" | "no_fee" | "no_count";
        }[];
      };
      money_costs: {
        Args: { p_from: string; p_to: string };
        Returns: { month: string; printing: number; postage: number }[];
      };
      class_month_tutes_copy: { Args: { p_class: string; p_from_month: string; p_to_month: string }; Returns: number };
      class_ops_overview: {
        Args: { p_month: string };
        Returns: {
          class_id: string;
          batch_id: string;
          batch_name: string;
          name: string;
          mode: ClassMode;
          is_active: boolean;
          /** Newest paid count this month (uploaded list or typed), null before the first. */
          paid: number | null;
          paid_at: string | null;
          paid_source: "upload" | "typed" | null;
          last_month: number | null;
          /** Students the tutes are planned for (paid list, forecast or month-end estimate). */
          expected: number;
          tutes_this: number;
          tutes_next: number;
        }[];
      };
      fee_class_delete: { Args: { p_id: string }; Returns: undefined };
      fee_month_replace_import: {
        Args: {
          p_class_id: string;
          p_month: string;
          p_file_name: string;
          p_raw_count: number;
          p_duplicates_merged: number;
          p_rows: Json;
        };
        Returns: number;
      };
      fee_month_delete_import: { Args: { p_class_id: string; p_month: string }; Returns: undefined };
      fee_followup_set: {
        Args: {
          p_class_id: string;
          p_due_month: string;
          p_student_key: string;
          p_student_name: string;
          p_email_norm: string;
          p_whatsapp_norm: string | null;
          p_status: FeeFollowupStatus;
          p_label?: string | null;
          p_note?: string | null;
          p_template_id?: string | null;
          p_increment_message?: boolean;
        };
        Returns: Database["public"]["Tables"]["fee_due_followups"]["Row"];
      };
      fee_template_save: {
        Args: { p_id: string | null; p_name: string; p_body: string; p_is_default?: boolean };
        Returns: string;
      };
      fee_template_delete: { Args: { p_id: string }; Returns: undefined };
      fee_batch_concession_labels: {
        Args: { p_batch_id: string };
        Returns: { full_name: string; card_type: ConcessionCard; status: ConcessionStatus; phones: string[] }[];
      };
      class_tute_delete: { Args: { p_id: string }; Returns: undefined };
      class_month_tute_attach: {
        Args: { p_class_id: string; p_month: string; p_tute_id: string; p_note?: string };
        Returns: string;
      };
      class_month_tute_remove: { Args: { p_id: string }; Returns: undefined };
      class_month_tute_reorder: { Args: { p_class_id: string; p_month: string; p_ids: string[] }; Returns: undefined };
      tute_stock_summary: { Args: { p_month: string | null }; Returns: TuteStockRow[] };
      tute_stock_levels: {
        Args: { p_tute_ids?: string[] | null; p_paper_ids?: string[] | null };
        Returns: {
          tute_id: string;
          batch_id: string | null;
          paper_id: string | null;
          name: string;
          on_hand: number;
          in_print: number;
        }[];
      };
      post_addresses_save: {
        Args: {
          p_rows: {
            student_key: string;
            full_name: string;
            whatsapp: string | null;
            address: string;
            district: string;
          }[];
        };
        Returns: number;
      };
      post_address_save: {
        Args: { p_student_key: string; p_address: string; p_checked?: boolean };
        Returns: undefined;
      };
      post_addresses_confirm: { Args: { p_keys: string[] }; Returns: number };
      post_month_students: {
        Args: { p_batch: string; p_month: string };
        Returns: {
          student_key: string;
          full_name: string;
          classes: string;
          whatsapp: string | null;
          address: string | null;
          checked: boolean;
          problem: string;
          tutes_due: number;
          tutes_sent: number;
        }[];
      };
      post_top_up_remove: { Args: { p_draft: string }; Returns: undefined };
      post_top_up_restore: { Args: { p_draft: string }; Returns: undefined };
      post_stock_link: { Args: Record<string, never>; Returns: boolean };
      post_stock_link_set: { Args: { p_on: boolean }; Returns: undefined };
      post_round_build: { Args: { p_batch: string; p_month: string; p_kind: "main" | "top_up" }; Returns: string };
      post_list_replace: {
        Args: {
          p_class: string;
          p_month: string;
          p_file_name: string;
          p_rows: {
            student_key: string;
            full_name: string;
            whatsapp: string | null;
            address: string;
            district: string;
          }[];
        };
        Returns: number;
      };
      post_list_delete: { Args: { p_class: string; p_month: string }; Returns: undefined };
      post_card_save: {
        Args: {
          p_id: string | null;
          p_batch: string;
          p_class: string | null;
          p_name: string;
          p_code: string | null;
          p_ref_pattern: string | null;
        };
        Returns: string;
      };
      post_card_archive: { Args: { p_id: string; p_archived: boolean }; Returns: undefined };
      post_draft_open: { Args: { p_batch: string; p_month: string; p_kind?: "main" | "top_up" }; Returns: string };
      post_draft_stage: {
        Args: { p_draft: string; p_card: string; p_file_name: string; p_rows: PostDraftStageRow[] };
        Returns: string;
      };
      post_draft_review: { Args: { p_draft: string; p_upload: string }; Returns: Json };
      post_draft_apply: { Args: { p_draft: string; p_upload: string; p_revision: number }; Returns: Json };
      post_draft_row_save: { Args: { p_row: string; p_values: Json }; Returns: number };
      post_draft_rows_confirm: { Args: { p_draft: string; p_ids: string[] }; Returns: number };
      post_draft_preview: { Args: { p_draft: string }; Returns: Json };
      post_draft_earlier: { Args: { p_draft: string }; Returns: Json };
      post_draft_sent_before: { Args: { p_row: string; p_key: string; p_same: boolean | null }; Returns: number };
      post_draft_overview: { Args: { p_batch: string; p_month: string }; Returns: Json };
      post_draft_rows_page: {
        Args: {
          p_draft: string;
          p_filter: string;
          p_card: string | null;
          p_search: string | null;
          p_after: string | null;
          p_limit: number;
          p_ids?: string[] | null;
        };
        Returns: Json;
      };
      post_draft_confirm_clean: { Args: { p_draft: string }; Returns: number };
      post_draft_release: {
        Args: { p_draft: string; p_revision: number; p_fingerprint: string; p_request: string };
        Returns: string;
      };
      post_draft_set_save: {
        Args: { p_draft: string; p_card: string; p_kind: "base" | "extra"; p_month: string | null; p_items: Json };
        Returns: number;
      };
      post_draft_choice_save: { Args: { p_row: string; p_items: Json }; Returns: number };
      post_draft_one_off_add: { Args: { p_draft: string; p_card: string; p_values: Json; p_items: Json }; Returns: Json };
      post_draft_special_save: { Args: { p_draft: string; p_rows: Json }; Returns: Json };
      post_draft_one_off_remove: { Args: { p_row: string }; Returns: number };
      post_draft_extras_decide: { Args: { p_draft: string; p_rows: string[]; p_apply: boolean }; Returns: number };
      post_draft_same_learner: { Args: { p_draft: string; p_rows: string[]; p_same: boolean }; Returns: number };
      post_draft_household: { Args: { p_draft: string; p_rows: string[]; p_combine: boolean }; Returns: number };
      post_draft_rows_remove: { Args: { p_draft: string; p_rows: string[] }; Returns: number };
      post_draft_rows_restore: { Args: { p_draft: string; p_rows: string[] }; Returns: number };
      post_draft_grouping: { Args: { p_draft: string; p_grouping: "contents" | "card" }; Returns: number };
      post_lists: {
        Args: { p_batch: string; p_month: string };
        Returns: {
          class_id: string;
          class_name: string;
          is_active: boolean;
          file_name: string | null;
          uploaded_at: string | null;
          students: number;
          with_address: number;
        }[];
      };
      post_parcel_pack: { Args: { p_parcel: string; p_packed?: boolean }; Returns: undefined };
      post_parcel_set_tracking: { Args: { p_parcel: string; p_tracking: string }; Returns: undefined };
      post_parcel_void: { Args: { p_parcel: string }; Returns: undefined };
      post_parcel_correct: {
        Args: { p_parcel: string; p_rev: number; p_values: Json; p_address_book?: boolean };
        Returns: number;
      };
      post_draft_labels: { Args: { p_draft: string }; Returns: Json };
      post_round_labels: { Args: { p_round: string }; Returns: Json };
      post_label_job_create: {
        Args: {
          p_round: string;
          p_scope: "all" | "tray" | "specials" | "selected";
          p_tray: number | null;
          p_ids: string[] | null;
          p_mode: "separate" | "shared-specials" | "mixed";
          p_layout: Json;
          p_first_slot: number;
          p_dividers: boolean;
          p_reverse: boolean;
          p_sheets: number;
          p_reason: string | null;
          p_request: string;
        };
        Returns: string;
      };
      post_label_job_get: { Args: { p_job: string }; Returns: Json };
      post_label_job_printed: { Args: { p_job: string }; Returns: number };
      post_label_job_applied: { Args: { p_job: string; p_ids?: string[] | null }; Returns: number };
      post_sender_get: { Args: Record<string, never>; Returns: Json };
      post_sender_save: {
        Args: { p_name: string; p_address: string; p_city: string; p_phone1: string; p_phone2: string; p_layout: Json };
        Returns: undefined;
      };
      post_label_layouts_list: { Args: Record<string, never>; Returns: Json };
      post_label_layout_save: { Args: { p_name: string; p_layout: Json }; Returns: string };
      post_label_layout_delete: { Args: { p_id: string }; Returns: undefined };
      post_label_fits_list: { Args: { p_batch: string }; Returns: string[] };
      post_label_sets_list: { Args: Record<string, never>; Returns: Json };
      post_label_set_get: { Args: { p_id: string }; Returns: Json };
      post_label_set_save: { Args: { p_id: string; p_name: string; p_doc: Json; p_rev: number }; Returns: number };
      post_label_set_delete: { Args: { p_id: string }; Returns: undefined };
      post_label_fit_approve: { Args: { p_batch: string; p_key: string; p_code: string }; Returns: undefined };
      post_round_access: { Args: { p_round: string }; Returns: Json };
      post_my_rounds: { Args: Record<string, never>; Returns: Json };
      post_month_rounds: { Args: { p_batch: string; p_month: string }; Returns: Json };
      post_round_staff: { Args: { p_round: string }; Returns: Json };
      post_round_assign: { Args: { p_round: string; p_staff: string; p_duty: "pack" | "label"; p_on?: boolean }; Returns: undefined };
      post_packing_summary: { Args: { p_round: string }; Returns: Json };
      post_tray_claim: { Args: { p_round: string; p_tray: number; p_takeover?: boolean }; Returns: Json };
      post_tray_pack: { Args: { p_round: string; p_tray: number; p_qty: number; p_version: number; p_request: string }; Returns: Json };
      post_tray_undo: { Args: { p_round: string; p_tray: number; p_version: number; p_request: string }; Returns: Json };
      post_round_cancel: { Args: { p_round: string }; Returns: undefined };
      post_round_cancel_undo: { Args: { p_round: string }; Returns: number };
      post_round_handover: { Args: { p_round: string; p_receipt_total?: number | null }; Returns: number };
      post_round_handover_undo: { Args: { p_round: string }; Returns: number };
      post_labels_on: { Args: { p_round: string; p_trays: number[]; p_on?: boolean }; Returns: number };
      post_parcel_set_status: {
        Args: { p_parcel: string; p_status: "delivered" | "returned" | "lost"; p_copies_ok?: boolean };
        Returns: undefined;
      };
      post_parcel_whatsapp_sent: { Args: { p_parcel: string }; Returns: undefined };
      tute_pace_status: { Args: Record<string, never>; Returns: { samples: number; needed: number }[] };
      post_risk_learning: {
        Args: Record<string, never>;
        Returns: { resolved: number; returned: number; needed: number }[];
      };
      post_round_risks: { Args: { p_round: string }; Returns: { parcel_id: string; risk: number; reason: string }[] };
      tute_forecast_report: {
        Args: { p_batch: string | null };
        Returns: {
          class_id: string;
          class_name: string;
          month: string;
          forecast: number;
          actual: number;
          method: TuteForecastMethod;
        }[];
      };
      tute_today: {
        Args: Record<string, never>;
        Returns: { low: number; out: number; late: number; due_soon: number };
      };
      send_tute_stock_alerts: { Args: { p_tute?: string | null }; Returns: number };
      tute_save: {
        Args: {
          p_id: string | null;
          p_name: string;
          p_code?: string;
          p_is_active?: boolean;
          p_pages?: number | null;
          p_reorder_level?: number | null;
          p_print_batch?: number;
          p_paper_id?: string | null;
          p_opening_stock?: number | null;
        };
        Returns: string;
      };
      tute_paper_options: { Args: Record<string, never>; Returns: { id: string; title: string; medium: string }[] };
      tute_settings_save: {
        Args: { p_tute: string; p_pages: number | null; p_reorder_level: number | null; p_print_batch: number };
        Returns: undefined;
      };
      tute_printer_save: {
        Args: {
          p_id: string | null;
          p_name: string;
          p_phone?: string;
          p_notes?: string;
          p_usual_days?: number;
          p_is_active?: boolean;
        };
        Returns: string;
      };
      tute_print_job_create: {
        Args: {
          p_tute: string;
          p_qty: number;
          p_printer?: string | null;
          p_due_date?: string | null;
          p_cost?: number | null;
          p_note?: string;
        };
        Returns: string;
      };
      tute_print_job_update: {
        Args: {
          p_id: string;
          p_qty: number;
          p_printer?: string | null;
          p_due_date?: string | null;
          p_cost?: number | null;
          p_note?: string;
        };
        Returns: undefined;
      };
      tute_print_job_set_status: { Args: { p_id: string; p_status: "printing" | "cancelled" }; Returns: undefined };
      tute_print_job_receive: { Args: { p_id: string; p_qty: number; p_cost?: number | null }; Returns: number };
      tute_stock_issue: {
        Args: {
          p_tute: string;
          p_qty: number;
          p_kind: "class_issue" | "damaged";
          p_class?: string | null;
          p_month?: string | null;
          p_note?: string;
        };
        Returns: number;
      };
      tute_stock_count: { Args: { p_tute: string; p_counted: number; p_note?: string }; Returns: number };
      tute_set_cover: { Args: { p_id: string; p_path?: string | null }; Returns: string | null };
      tute_give: {
        Args: { p_class: string; p_month: string; p_students: string[]; p_request: string };
        Returns: { given: number; owed: number };
      };
      tute_give_heads: {
        Args: { p_class: string; p_month: string; p_tutes: string[]; p_heads: number; p_request: string };
        Returns: undefined;
      };
      tute_give_owed: { Args: { p_class: string; p_month: string; p_tute: string }; Returns: number };
      tute_take_back: {
        Args: { p_class: string; p_month: string; p_students?: string[] | null; p_request?: string | null };
        Returns: number;
      };
      tute_give_later: { Args: { p_class: string; p_month: string; p_tute: string; p_later: boolean }; Returns: undefined };
      tute_give_board: { Args: { p_month: string }; Returns: GiveClass[] };
      tute_give_students: { Args: { p_class: string; p_month: string }; Returns: GiveStudent[] };
      tute_give_find: {
        Args: { p_month: string; p_text: string };
        Returns: { id: string; name: string; class_id: string; class_name: string }[];
      };
      tute_slips_list: { Args: Record<PropertyKey, never>; Returns: TuteSlip[] };
      tute_set_place: { Args: { p_id: string; p_shelf?: string | null; p_slot?: number | null }; Returns: undefined };
      al_results_team: {
        Args: Record<PropertyKey, never>;
        Returns: { id: string; full_name: string; is_admin: boolean }[];
      };
      al_campaign_team: {
        Args: { p_campaign: string };
        Returns: { id: string; full_name: string; is_admin: boolean; is_helper: boolean }[];
      };
      student_issues_listed: { Args: Record<PropertyKey, never>; Returns: boolean };
      student_issues_setup: { Args: Record<PropertyKey, never>; Returns: Json };
      student_issues_candidates: { Args: Record<PropertyKey, never>; Returns: { id: string; full_name: string }[] };
      student_issues_member_save: { Args: { p_user: string; p_job: string }; Returns: undefined };
      student_issues_member_remove: { Args: { p_user: string }; Returns: number };
      student_issues_find: { Args: { p_q: string }; Returns: Json };
      student_issue_about: { Args: { p_id: string }; Returns: Json };
      student_issues_import: { Args: { p_rows: Json; p_people: Json }; Returns: Json };
      student_issue_new: {
        Args: {
          p_id: string;
          p_year: number;
          p_name: string;
          p_phone: string | null;
          p_student_no: string | null;
          p_kind: string;
          p_details: string;
          p_for: string | null;
        };
        Returns: string;
      };
      student_issue_set: { Args: { p_id: string; p_field: string; p_from: string | null; p_to: string | null }; Returns: Json };
      student_issue_note: { Args: { p_id: string; p_body: string; p_request: string }; Returns: undefined };
      student_issue_entry_edit: { Args: { p_entry: number; p_body: string }; Returns: undefined };
      student_issue_edit: {
        Args: {
          p_id: string;
          p_name: string;
          p_phone: string | null;
          p_year: number | null;
          p_kind: string;
          p_details: string;
          p_tutes: string[];
        };
        Returns: undefined;
      };
      student_issue_remove: { Args: { p_id: string }; Returns: undefined };
      student_issues_undo: { Args: { p_ids: string[] }; Returns: number };
      student_help_open: { Args: Record<PropertyKey, never>; Returns: boolean };
      student_help_send: {
        Args: {
          p_id: string;
          p_sender: string;
          p_year: number;
          p_name: string;
          p_phone: string;
          p_student_no: string;
          p_kind: string;
          p_details: string;
          p_photo: boolean;
          p_other: boolean;
        };
        Returns: Json;
      };
      student_help_ticket: { Args: { p_link: string }; Returns: Json };
      student_help_rate: { Args: { p_link: string; p_stars: number }; Returns: boolean };
      student_help_again: { Args: { p_link: string; p_body: string }; Returns: boolean };
      student_help_setup: { Args: Record<PropertyKey, never>; Returns: Json };
      student_help_switch: { Args: { p_open: boolean }; Returns: undefined };
      student_help_sender: { Args: { p_id: string }; Returns: Json };
      student_help_remove: { Args: { p_ids: string[] }; Returns: string[] };
      student_help_block: { Args: { p_id: string; p_on: boolean }; Returns: undefined };
      al_my_helper_campaigns: {
        Args: Record<PropertyKey, never>;
        Returns: { id: string; title: string; exam_year: number }[];
      };
      al_helper_candidates: {
        Args: { p_campaign: string };
        Returns: { id: string; full_name: string }[];
      };
      al_helper_add: {
        Args: { p_campaign: string; p_user: string };
        Returns: undefined;
      };
      al_helper_remove: {
        Args: { p_campaign: string; p_user: string };
        Returns: number;
      };
      al_helper_save_result: {
        Args: { p_student_id: string; p_result: Json };
        Returns: string;
      };
      al_is_helper: {
        Args: { p_campaign: string };
        Returns: boolean;
      };
      mark_students_import: {
        Args: { p_rows: Json; p_save: boolean };
        Returns: {
          row_no: number;
          outcome: "new" | "updated" | "same" | "look";
          student_id: string | null;
          changes: Json;
        }[];
      };
      mark_student_save: {
        Args: {
          p_id: string | null;
          p_no: string;
          p_name: string;
          p_email: string;
          p_year: number;
          p_district: string;
          p_centre?: string | null;
          p_seen?: string | null;
        };
        Returns: string;
      };
      mark_student_merge: { Args: { p_from: string; p_into: string }; Returns: undefined };
      mark_students_search: {
        Args: { p_q: string; p_year: number | null; p_limit?: number };
        Returns: {
          id: string;
          student_no: string | null;
          full_name: string;
          district: string;
          exam_year: number;
          centre_id: string | null;
          to_check: boolean;
        }[];
      };
      mark_students_summary: {
        Args: Record<PropertyKey, never>;
        Returns: { exam_year: number; students: number; no_id: number; to_check: number }[];
      };
      mark_team: {
        Args: Record<PropertyKey, never>;
        Returns: {
          id: string;
          full_name: string;
          avatar_path: string | null;
          role_names: string[];
          marking_role: boolean;
          can_edit: boolean;
          days_off: Json;
        }[];
      };
      mark_marker_halls: { Args: Record<PropertyKey, never>; Returns: { user_id: string; halls: string[] }[] };
      mark_halls_view: { Args: Record<PropertyKey, never>; Returns: Json };
      mark_halls_set: { Args: { p_user: string; p_centres: string[] }; Returns: number };
      mark_operators_add_set: { Args: { p_on: boolean }; Returns: undefined };
      mark_exam_open: {
        Args: { p_exam: string; p_pass: number; p_grades: Json; p_parts: Json };
        Returns: undefined;
      };
      mark_exported: {
        Args: { p_exam: string; p_kind: string; p_students: number; p_emails: boolean };
        Returns: undefined;
      };
      mark_exam_lock: { Args: { p_exam: string; p_locked: boolean }; Returns: undefined };
      mark_exam_remove: { Args: { p_exam: string }; Returns: undefined };
      mark_sheets_add: { Args: { p_exam: string; p_students: string[]; p_centre: string | null }; Returns: number };
      mark_student_add: {
        Args: { p_exam: string; p_name: string; p_no: string | null; p_centre: string | null };
        Returns: string;
      };
      mark_sheet_set: { Args: { p_exam: string; p_rows: Json }; Returns: number };
      mark_answer_sheets: {
        Args: { p_exam: string };
        Returns: { paper_id: string; title: string; part: string; url: string | null; checked_at: string | null }[];
      };
      mark_form_emails: {
        Args: { p_exam: string; p_students: string[] };
        Returns: { student_id: string; email: string }[];
      };
      mark_paper_progress: {
        Args: { p_exams: string[] };
        Returns: { exam_id: string; part_kind: string; total: number; done: number; state: string }[];
      };
      mark_answer_sheet_set: { Args: { p_paper: string; p_url: string }; Returns: undefined };
      mark_online_bring_in: { Args: { p_paper: string; p_rows: Json; p_save: boolean }; Returns: Json };
      mark_sheets_take_off: { Args: { p_exam: string; p_students: string[] }; Returns: number };
      mark_sheet_remove: { Args: { p_sheet: string }; Returns: undefined };
      mark_save: {
        Args: { p_exam: string; p_rows: Json };
        Returns: {
          student_id: string;
          part_id: string;
          sheet_id: string | null;
          status: "waiting" | "marked" | "missing";
          marks: number | null;
          version: number;
          result: "saved" | "clash" | "not_yours" | "refused";
          reason: string | null;
          by_name: string | null;
        }[];
      };
      mark_assign: {
        Args: { p_exam: string; p_parts: string[]; p_students: string[]; p_user: string | null };
        Returns: number;
      };
      mark_share: {
        Args: {
          p_exam: string;
          p_parts: string[];
          p_users: string[];
          p_centre?: string | null;
          p_counts?: number[] | null;
        };
        Returns: { user_id: string; given: number; students: string[] }[];
      };
      mark_count_set: {
        Args: { p_exam: string; p_centre: string; p_part: string; p_received: number | null };
        Returns: undefined;
      };
      mark_changes: { Args: { p_exam: string; p_since: string | null }; Returns: Json };
      mark_student_progress: {
        Args: { p_student: string };
        Returns: {
          exam_id: string;
          name: string;
          exam_date: string | null;
          grades: Json;
          max_marks: number;
          on_exam: boolean;
          marked: number;
          waiting: number;
          total: number | null;
          place: number | null;
          students: number;
          average: number | null;
        }[];
      };
      mark_check_save: {
        Args: { p_sheet: string; p_part: string; p_marks: number };
        Returns: { agrees: boolean; saved_marks: number; version: number }[];
      };
      mark_check_fix: { Args: { p_sheet: string; p_part: string }; Returns: number };
      al_campaign_import: {
        Args: {
          p_campaign_id: string;
          p_file_name: string;
          p_raw_count: number;
          p_duplicates_merged: number;
          p_rows: Json;
          p_mode?: string;
          p_finalize?: boolean;
          p_import_id?: string;
        };
        Returns: number;
      };
      al_students_assign: {
        Args: { p_campaign_id: string; p_student_ids: string[]; p_assignee?: string | null };
        Returns: number;
      };
      al_students_auto_distribute: {
        Args: {
          p_campaign_id: string;
          p_member_ids: string[];
          p_preset?: string;
          p_only_unassigned?: boolean;
          p_only_valid_nic?: boolean;
        };
        Returns: number;
      };
      al_results_log_export: {
        Args: { p_campaign_id: string; p_contacts: boolean; p_students: number };
        Returns: undefined;
      };
      al_students_check_again: {
        Args: { p_campaign_id: string; p_student_ids: string[] };
        Returns: number;
      };
      al_students_undo_check_again: {
        Args: { p_campaign_id: string; p_student_ids: string[] };
        Returns: Json;
      };
      al_student_claim_next: {
        Args: { p_campaign_id: string; p_preset?: string };
        Returns: string | null;
      };
      al_public_campaign_info: {
        Args: { p_token: string };
        Returns: { id: string; exam_year: number; title: string; public_form_open: boolean }[];
      };
      al_progress_link_set: {
        Args: { p_campaign: string; p_on: boolean };
        Returns: string | null;
      };
      al_progress_contacts_set: {
        Args: { p_campaign: string; p_on: boolean };
        Returns: undefined;
      };
      al_progress_contact: {
        Args: { p_token: string; p_student: string };
        Returns: Json;
      };
      al_progress_calling_set: {
        Args: { p_campaign: string; p_on: boolean };
        Returns: undefined;
      };
      al_call_fix: {
        Args: {
          p_call: string;
          p_outcome: string | null;
          p_call_back_at: string | null;
          p_note: string;
          p_removed: boolean;
        };
        Returns: undefined;
      };
      al_calls_board: {
        Args: { p_token: string; p_device: string };
        Returns: Json;
      };
      al_call_open: {
        Args: { p_token: string; p_device: string; p_caller: string; p_student: string };
        Returns: Json;
      };
      al_call_release: {
        Args: { p_token: string; p_device: string; p_student: string };
        Returns: undefined;
      };
      al_call_details: {
        Args: {
          p_token: string;
          p_device: string;
          p_caller: string;
          p_student: string;
          p_publish_ok: boolean | null;
          p_photo_received: boolean;
        };
        Returns: undefined;
      };
      al_call_save: {
        Args: {
          p_token: string;
          p_device: string;
          p_caller: string;
          p_id: string;
          p_student: string;
          p_kind: string;
          p_age_seconds?: number;
          p_outcome?: string | null;
          p_call_back_at?: string | null;
          p_note?: string;
          p_undone?: boolean;
        };
        Returns: undefined;
      };
      al_progress_snapshot: {
        Args: { p_token: string };
        Returns: Json;
      };
      al_public_submit: {
        Args: { p_token: string; p_payload: Json };
        Returns: { submission_id: string; matched: boolean }[];
      };
      al_submission_approve: {
        Args: {
          p_submission_id: string;
          p_target_student_id?: string | null;
          p_create_if_unmatched?: boolean;
          p_note?: string;
        };
        Returns: string;
      };
      al_submission_reject: {
        Args: { p_submission_id: string; p_note?: string };
        Returns: undefined;
      };
    };
    Enums: {
      submission_status: SubmissionStatus;
    };
    CompositeTypes: {
      [_ in never]: never;
    };
  };
};

export type PostRoundStatus = "packing" | "handed_over" | "cancelled";
export type PostParcelStatus = "planned" | "packed" | "handed_over" | "delivered" | "returned" | "lost" | "void";
export type TutePrintJobStatus = "planned" | "printing" | "received" | "cancelled";
export type TuteMoveKind =
  "opening_stock" | "print_in" | "class_issue" | "post_out" | "return_in" | "damaged" | "count_fix";
/** not_counted = no count, stock move or print job yet. */
export type TuteStockStatus = "ok" | "low" | "out" | "not_scheduled" | "not_counted";
export type TuteStockRow = {
  tute_id: string;
  code: string;
  name: string;
  is_active: boolean;
  pages: number | null;
  print_batch: number;
  reorder_level: number | null;
  paper_id: string | null;
  paper_ready: boolean;
  on_hand: number;
  in_print: number;
  open_jobs: number;
  need_this: number;
  given_this: number;
  need_next: number;
  /** Needed the month after next (for "print together" hints). */
  need_after: number;
  safety: number;
  loss_extra: number;
  /** Copies to print now, rounded up to print_batch (0 = covered). */
  print_now: number;
  lead_days: number;
  print_by: string | null;
  status: TuteStockStatus;
  classes: TuteClassNeed[];
  classes_next: TuteClassNeed[];
};
export type TuteForecastMethod = "last_month" | "avg3" | "smooth" | "trend" | "start_rule" | "none";
export type SessionMode = "physical" | "online";
export type SessionState = "draft" | "published" | "running" | "closed" | "cancelled";
export type SessionCheckKind = "hall" | "link" | "staff" | "paper" | "printing" | "tutes" | "lms";
export type ShiftKind = "class" | "invigilation" | "marking" | "office" | "meeting";
export type ShiftState = "draft" | "published" | "cancelled";
export type DutyEvent = "start" | "check" | "issue" | "finish";
export type LeaveState = "pending" | "approved" | "declined" | "withdrawn";
export type ClassMode = "physical" | "online" | "both";

export type TuteClassNeed = {
  id: string;
  name: string;
  /** The class's batch name. */
  batch?: string;
  expected: number;
  online: number;
  uploaded: boolean;
  /** Paid so far this month (null before the first upload). */
  paid: number | null;
  /** Month-end estimate from how payments usually come in (null while learning). */
  pace: number | null;
  low: number;
  high: number;
  method: TuteForecastMethod;
  given: number;
  /** Copies handed out in class only (class_issue, excluding Speed Post post_out). */
  hall_given?: number;
};

/** A tute in a class folder this month (130). `heads` are copies given by counting the room. */
export type GiveLink = { link: string; id: string; later: boolean; given: number; heads: number; owed: number };
export type GiveClass = {
  id: string;
  name: string;
  batch: string;
  /** The paid list for the month is in. */
  listed: boolean;
  /** Students who come to the hall. The others get theirs by post. */
  students: number;
  waiting: number;
  posted: number;
  tutes: GiveLink[];
};
/** `end` is the last four digits of the phone, to tell two same names apart. */
export type GiveStudent = { id: string; name: string; end: string; have: string[]; owed: string[] };
export type TuteSlip = {
  no: number;
  day: string;
  month: string;
  class_id: string;
  class: string;
  by: string;
  students: number;
  tutes: { id: string; name: string; given: number; owed: number }[];
};

type PublicSchema = Database["public"];
export type Tables<T extends keyof PublicSchema["Tables"]> = PublicSchema["Tables"][T]["Row"];
export type TablesInsert<T extends keyof PublicSchema["Tables"]> = PublicSchema["Tables"][T]["Insert"];
export type TablesUpdate<T extends keyof PublicSchema["Tables"]> = PublicSchema["Tables"][T]["Update"];

export type Profile = Tables<"profiles">;
export type Section = Tables<"sections">;
export type Role = Tables<"roles">;
export type Submission = Tables<"submissions">;
export type SubmissionAttachment = Tables<"submission_attachments">;
export type RateItem = Tables<"rate_items">;
export type Announcement = Tables<"announcements">;
export type Payout = Tables<"payouts">;
export type ActivityEntry = Tables<"activity_log">;
export type AppNotification = Tables<"notifications">;
export type Task = Tables<"tasks">;
export type Exam = Tables<"exams">;
export type Paper = Tables<"papers">;
export type PaperStage = Tables<"paper_stages">;

/** One postal row as post_draft_stage takes it (built from lib/post/roster.ts PostalRow). */
export type PostDraftStageRow = {
  source_row: number;
  stable_key: string | null;
  name: string;
  address: string;
  city: string;
  mobile1: string;
  mobile2: string;
  description: string;
  display_name: string;
  phone1: string | null;
  phone2: string | null;
  card_code: string | null;
  content_month: string | null;
  sets: number;
  new_student: boolean;
  issues: string[];
};
