/**
 * Database types for MyTaskSpot, hand-written to match supabase/migrations.
 * If you change the SQL, update this file (or regenerate with
 * `npx supabase gen types typescript --project-id <ref> > src/types/database.ts`).
 */

export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[];

export type UserRole = "admin" | "agent" | "requester";
export type TicketPriority = "P0" | "P1" | "P2" | "P3";
/** L1 Customer Service → L2 Digital & Application → L3 Backend Development (011) */
export type SupportLevel = "L1" | "L2" | "L3";
export type AvatarStyle = "initials" | "man" | "woman";
/** SLA milestone state from tickets_view (response / initial resolution). */
export type MilestoneState =
  "met" | "met_late" | "paused" | "overdue" | "pending";
export type TicketStatus =
  "open" | "in_progress" | "on_hold" | "resolved" | "closed";
export type TicketSource = "web" | "email" | "recurring" | "chat";
export type RecurrenceFrequency = "daily" | "weekly" | "monthly";
export type CommentVisibility = "public" | "internal";
export type EmailStatus =
  "pending" | "sending" | "sent" | "failed" | "cancelled";
export type InboundStatus = "received" | "processed" | "ignored" | "failed";
export type TargetState =
  "done" | "paused" | "overdue" | "due_soon" | "on_track";

type Table<Row, Insert, Update = Partial<Insert>> = {
  Row: Row;
  Insert: Insert;
  Update: Update;
  Relationships: [];
};

export type ProfileRow = {
  id: string;
  email: string;
  full_name: string;
  role: UserRole;
  is_active: boolean;
  is_available: boolean;
  /** Support team the staff member belongs to (011) */
  support_level: SupportLevel;
  /** Profile picture chosen by the user (013) */
  avatar?: AvatarStyle;
  notify_prefs: Json;
  last_assigned_at: string | null;
  invited_by: string | null;
  created_at: string;
  updated_at: string;
};

export type PrioritySettingRow = {
  priority: TicketPriority;
  label: string;
  target_hours: number;
  sort_order: number;
  /** SLA durations in SUPPORT minutes (1 support day = 9h = 540 min unless 24x7). */
  response_minutes: number | null;
  initial_minutes: number | null;
  final_minutes: number | null;
  support_24x7: boolean;
  /** 0 = Sunday … 6 = Saturday */
  support_days: number[];
  support_start: string;
  support_end: string;
  updated_by: string | null;
  updated_at: string;
};

export type HolidayRow = {
  holiday_date: string;
  name: string;
  created_at: string;
};

export type AppSettingsRow = {
  id: boolean;
  due_soon_ratio: number;
  email_default_priority: TicketPriority;
  urgent_keywords: string[];
  blocked_domains: string[];
  max_tickets_per_sender_per_hour: number;
  auto_assign_sources: TicketSource[];
  sla_timezone: string;
  updated_by: string | null;
  updated_at: string;
};

export type ContactRow = {
  id: string;
  email: string;
  name: string | null;
  is_blocked: boolean;
  /** Member loyalty card number (live chat, 012) */
  loyalty_card: string | null;
  /** CRM fields (017) */
  phone: string | null;
  company: string | null;
  tags: string[];
  created_by: string | null;
  created_at: string;
  updated_at: string;
};

/** customers_view (017): contact + support history numbers */
export type CustomerRow = ContactRow & {
  ticket_count: number;
  open_count: number;
  chat_count: number;
  last_ticket_at: string | null;
  last_contact_at: string;
  /** requester login with the same email, if any */
  account_id: string | null;
};

export type CustomerNoteRow = {
  id: string;
  contact_id: string;
  author_id: string | null;
  body: string;
  created_at: string;
};

/* ---- Internal team chat (016) ---- */
export type TeamMessageRow = {
  id: string;
  conversation_id: string;
  sender_id: string | null;
  body: string;
  created_at: string;
};
export type TeamFileRow = {
  id: string;
  message_id: string;
  conversation_id: string;
  storage_path: string;
  file_name: string;
  content_type: string | null;
  size_bytes: number;
  created_at: string;
};
export type TeamChatSummary = {
  id: string;
  kind: "direct" | "group";
  name: string | null;
  last_message_at: string;
  unread: number;
  member_count: number;
  other_id: string | null;
  other_name: string | null;
  other_avatar: string | null;
  other_role: UserRole | null;
  last_body: string | null;
  last_sender: string | null;
  last_has_files: boolean;
};
export type DirectoryPerson = {
  id: string;
  full_name: string;
  email: string | null;
  role: UserRole;
  avatar: string | null;
  support_level: string | null;
};

export type NotificationRow = {
  id: string;
  user_id: string;
  ticket_id: string | null;
  kind: string;
  title: string;
  body: string;
  data: {
    ticket_key?: string;
    priority?: TicketPriority;
    source?: TicketSource;
    level?: SupportLevel;
    by?: string;
    /** waiting chats (015) */
    member?: string;
    claimed_by?: string;
    claimed_by_id?: string;
  };
  created_at: string;
  read_at: string | null;
};

export type ChatSessionRow = {
  id: string;
  ticket_id: string;
  contact_id: string | null;
  token_hash: string;
  member_name: string;
  member_email: string;
  loyalty_card: string;
  ip_hash: string | null;
  status: "open" | "ended";
  member_last_seen_at: string;
  member_last_message_at: string;
  staff_last_message_at: string | null;
  staff_last_read_at: string | null;
  created_at: string;
  ended_at: string | null;
};

export type IssueSeriesRow = {
  id: string;
  title: string;
  description: string;
  default_priority: TicketPriority;
  occurrence_count: number;
  first_seen_at: string | null;
  last_seen_at: string | null;
  is_active: boolean;
  created_by: string | null;
  created_at: string;
  updated_at: string;
};

export type RecurringTemplateRow = {
  id: string;
  series_id: string;
  title: string;
  description: string;
  priority: TicketPriority;
  assignee_id: string | null;
  frequency: RecurrenceFrequency;
  interval_count: number;
  weekday: number | null;
  day_of_month: number | null;
  time_of_day: string;
  timezone: string;
  next_run_at: string | null;
  last_run_at: string | null;
  is_active: boolean;
  created_by: string | null;
  created_at: string;
  updated_at: string;
};

export type TicketRow = {
  id: string;
  number: number;
  ticket_key: string;
  title: string;
  description: string;
  priority: TicketPriority;
  status: TicketStatus;
  source: TicketSource;
  is_recurring: boolean;
  series_id: string | null;
  template_id: string | null;
  occurrence_number: number | null;
  reporter_id: string | null;
  contact_id: string | null;
  assignee_id: string | null;
  target_at: string;
  target_overridden: boolean;
  hold_started_at: string | null;
  total_hold_seconds: number;
  resolved_at: string | null;
  closed_at: string | null;
  due_soon_notified_at: string | null;
  overdue_notified_at: string | null;
  email_message_id: string | null;
  created_at: string;
  updated_at: string;
  search_vector: unknown;
  // SLA milestones (010)
  response_due_at: string | null;
  initial_due_at: string | null;
  first_response_at: string | null;
  workaround_at: string | null;
  hold_sla_minutes: number;
  /** CC watchers who receive updates */
  cc_emails: string[];
  /** Support bucket (011). Change it only via the escalate_ticket RPC. */
  support_level: SupportLevel;
  escalated_at: string | null;
};

export type TicketInsert = {
  title: string;
  description?: string;
  priority?: TicketPriority;
  status?: TicketStatus;
  source?: TicketSource;
  is_recurring?: boolean;
  series_id?: string | null;
  template_id?: string | null;
  reporter_id?: string | null;
  contact_id?: string | null;
  assignee_id?: string | null;
  /** Omit or null = default from priority. */
  target_at?: string | null;
  email_message_id?: string | null;
  cc_emails?: string[];
  workaround_at?: string | null;
  created_at?: string;
};

export type TicketViewRow = Omit<TicketRow, "search_vector"> & {
  reporter_name: string | null;
  reporter_email: string | null;
  assignee_name: string | null;
  assignee_email: string | null;
  contact_name: string | null;
  contact_email: string | null;
  series_title: string | null;
  series_occurrence_count: number | null;
  target_state: TargetState;
  is_overdue: boolean;
  resolved_late: boolean;
  response_state: MilestoneState;
  initial_state: MilestoneState;
  /** Latest of updated_at and the newest activity entry (011) */
  last_activity_at: string;
};

export type CommentRow = {
  id: string;
  ticket_id: string;
  author_id: string | null;
  author_contact_id: string | null;
  visibility: CommentVisibility;
  body: string;
  source: TicketSource;
  email_message_id: string | null;
  is_edited: boolean;
  created_at: string;
  updated_at: string;
};

export type ActivityRow = {
  id: number;
  ticket_id: string;
  actor_id: string | null;
  action: string;
  field: string | null;
  old_value: string | null;
  new_value: string | null;
  created_at: string;
};

export type AttachmentRow = {
  id: string;
  ticket_id: string;
  comment_id: string | null;
  storage_path: string;
  file_name: string;
  content_type: string | null;
  size_bytes: number;
  uploaded_by: string | null;
  created_at: string;
};

export type InboundEmailRow = {
  id: string;
  provider_email_id: string | null;
  message_id: string | null;
  from_email: string;
  from_name: string | null;
  to_email: string | null;
  subject: string | null;
  text_body: string | null;
  html_body: string | null;
  headers: Json;
  status: InboundStatus;
  ticket_id: string | null;
  comment_id: string | null;
  error: string | null;
  received_at: string;
  processed_at: string | null;
};

export type EmailOutboxRow = {
  id: string;
  ticket_id: string | null;
  event: string;
  recipient_email: string;
  recipient_profile_id: string | null;
  recipient_contact_id: string | null;
  payload: Json;
  dedupe_key: string | null;
  status: EmailStatus;
  attempts: number;
  next_attempt_at: string;
  last_error: string | null;
  provider_message_id: string | null;
  sent_at: string | null;
  created_at: string;
};

export type DashboardStats = {
  by_priority: Record<TicketPriority, number>;
  by_status: Record<TicketStatus, number>;
  overdue: number;
  due_soon: number;
  my_open: number;
  unassigned: number;
  recurring_open: number;
  resolved_7d: number;
  active_series: number;
};

export type Database = {
  public: {
    Tables: {
      profiles: Table<
        ProfileRow,
        Partial<ProfileRow> & { id: string; email: string },
        Partial<Omit<ProfileRow, "id">>
      >;
      priority_settings: Table<
        PrioritySettingRow,
        PrioritySettingRow,
        Partial<Omit<PrioritySettingRow, "priority">>
      >;
      public_holidays: Table<
        HolidayRow,
        { holiday_date: string; name?: string },
        Partial<Pick<HolidayRow, "name">>
      >;
      app_settings: Table<
        AppSettingsRow,
        Partial<AppSettingsRow>,
        Partial<Omit<AppSettingsRow, "id">>
      >;
      contacts: Table<
        ContactRow,
        Partial<ContactRow> & { email: string },
        Partial<Omit<ContactRow, "id">>
      >;
      customer_notes: Table<
        CustomerNoteRow,
        { contact_id: string; body: string },
        never
      >;
      issue_series: Table<
        IssueSeriesRow,
        Partial<IssueSeriesRow> & { title: string },
        Partial<Omit<IssueSeriesRow, "id">>
      >;
      recurring_templates: Table<
        RecurringTemplateRow,
        Partial<RecurringTemplateRow> & {
          series_id: string;
          title: string;
          frequency: RecurrenceFrequency;
        },
        Partial<Omit<RecurringTemplateRow, "id">>
      >;
      tickets: Table<
        Omit<TicketRow, "search_vector">,
        TicketInsert,
        Partial<Omit<TicketInsert, "created_at">>
      >;
      ticket_comments: Table<
        CommentRow,
        Partial<CommentRow> & { ticket_id: string; body: string },
        Partial<Pick<CommentRow, "body" | "visibility">>
      >;
      ticket_activity: Table<ActivityRow, never, never>;
      conversations: Table<
        { id: string; kind: "direct" | "group"; name: string | null; direct_key: string | null; created_by: string | null; created_at: string; last_message_at: string },
        never,
        never
      >;
      conversation_members: Table<
        { conversation_id: string; user_id: string; role: "owner" | "member"; joined_at: string; last_read_at: string },
        never,
        { last_read_at?: string }
      >;
      team_messages: Table<
        TeamMessageRow,
        { conversation_id: string; sender_id: string; body: string },
        never
      >;
      team_message_files: Table<
        TeamFileRow,
        Omit<TeamFileRow, "id" | "created_at">,
        never
      >;
      notifications: Table<
        NotificationRow,
        never,
        Partial<Pick<NotificationRow, "read_at">>
      >;
      chat_sessions: Table<
        ChatSessionRow,
        never,
        Partial<
          Pick<
            ChatSessionRow,
            "staff_last_read_at" | "status" | "member_last_seen_at"
          >
        >
      >;
      ticket_attachments: Table<
        AttachmentRow,
        Partial<AttachmentRow> & {
          ticket_id: string;
          storage_path: string;
          file_name: string;
        },
        Partial<Omit<AttachmentRow, "id">>
      >;
      inbound_emails: Table<
        InboundEmailRow,
        Partial<InboundEmailRow> & { from_email: string },
        Partial<Omit<InboundEmailRow, "id">>
      >;
      email_outbox: Table<
        EmailOutboxRow,
        Partial<EmailOutboxRow> & { event: string; recipient_email: string },
        Partial<Omit<EmailOutboxRow, "id">>
      >;
    };
    Views: {
      tickets_view: {
        Row: TicketViewRow;
        Relationships: [];
      };
      customers_view: {
        Row: CustomerRow;
        Relationships: [];
      };
    };
    Functions: {
      get_dashboard_stats: { Args: Record<string, never>; Returns: Json };
      get_my_role: { Args: Record<string, never>; Returns: UserRole | null };
      get_due_soon_ratio: { Args: Record<string, never>; Returns: number };
      sla_tz: { Args: Record<string, never>; Returns: string };
      customer_tags: { Args: Record<string, never>; Returns: { tag: string; uses: number }[] };
      import_customers: {
        Args: { p_rows: Json };
        Returns: { added: number; updated: number; skipped: number; problems: { row: number; reason: string }[] };
      };
      chat_directory: { Args: Record<string, never>; Returns: DirectoryPerson[] };
      my_team_chats: { Args: Record<string, never>; Returns: TeamChatSummary[] };
      team_chat_unread: { Args: Record<string, never>; Returns: number };
      start_direct_chat: { Args: { p_user: string }; Returns: string };
      create_team_group: { Args: { p_name: string; p_members: string[] }; Returns: string };
      add_team_group_members: { Args: { p_conv: string; p_members: string[] }; Returns: number };
      leave_team_group: { Args: { p_conv: string }; Returns: undefined };
      claim_chat: {
        Args: { p_ticket_id: string };
        Returns: { ok: boolean; by: string; ticket_key: string };
      };
      start_chat_ticket: {
        Args: {
          p_name: string;
          p_email: string;
          p_card: string;
          p_description: string;
          p_token_hash: string;
          p_ip_hash?: string | null;
        };
        Returns: { session_id: string; ticket_id: string; ticket_key: string }[];
      };
      escalate_ticket: {
        Args: {
          p_ticket_id: string;
          p_level: SupportLevel;
          p_note: string;
          p_assignee_id?: string | null;
        };
        Returns: string | null;
      };
    };
    Enums: {
      user_role: UserRole;
      ticket_priority: TicketPriority;
      support_level: SupportLevel;
      ticket_status: TicketStatus;
      ticket_source: TicketSource;
      recurrence_frequency: RecurrenceFrequency;
      comment_visibility: CommentVisibility;
      email_status: EmailStatus;
      inbound_status: InboundStatus;
    };
    CompositeTypes: Record<string, never>;
  };
};
