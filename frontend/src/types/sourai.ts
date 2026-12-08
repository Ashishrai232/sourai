export type SectionId =
  | "today"
  | "habits"
  | "goals"
  | "bookshelf"
  | "wants"
  | "progress"
  | "settings";

export type ThemeMode = "dark" | "light";

export interface HealthStatus {
  status: string;
  app: string;
  db_path: string;
  schema_version: number;
  tables: string[];
  timestamp: string;
}

export interface Settings {
  id: number;
  app_name: string;
  theme: ThemeMode;
  accent_color: string;
  sidebar_collapsed: boolean;
  office_target_hours: number;
  office_work_minutes: number;
  office_break_minutes: number;
  office_notifications_enabled: boolean;
  created_at: string;
  updated_at: string;
}

export interface SettingsUpdate {
  theme?: ThemeMode;
  accent_color?: string;
  sidebar_collapsed?: boolean;
  office_target_hours?: number;
  office_work_minutes?: number;
  office_break_minutes?: number;
  office_notifications_enabled?: boolean;
}

export interface Pillar {
  id: number;
  name: string;
  slug: string;
  color: string;
  icon: string;
  sort_order: number;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

export interface PillarCreate {
  name: string;
  color: string;
  icon?: string;
  sort_order?: number;
}

export interface PillarUpdate {
  name?: string;
  color?: string;
  icon?: string;
  sort_order?: number;
  is_active?: boolean;
}

export type SuggestionActionIntent =
  | "navigate"
  | "start_office"
  | "start_sprint"
  | "focus_checkin";

export interface SuggestionItem {
  id: string;
  section: SectionId;
  title: string;
  description: string;
  badge: string;
  priority: "low" | "medium" | "high";
  action_label: string;
  action_section: SectionId;
  action_intent?: SuggestionActionIntent;
  action_target_id?: number | null;
}

export interface NavSectionMeta {
  id: SectionId;
  label: string;
  shortLabel: string;
  subtitle: string;
}

export type TaskPriority = "low" | "medium" | "high" | "urgent";

export type TaskSort = "smart" | "priority" | "due_date" | "created_at";

export type GoalStatus = "active" | "completed" | "paused" | "archived";

export interface GoalSummary {
  id: number;
  title: string;
  description?: string;
  pillar_id: number | null;
  pillar_name?: string | null;
  pillar_color?: string | null;
  status: GoalStatus;
  target_date: string | null;
  estimated_minutes: number | null;
  timebox_minutes: number | null;
  beat_timebox: boolean;
  completed_at?: string | null;
  created_at?: string;
  updated_at?: string;
}

export interface Task {
  id: number;
  title: string;
  notes: string;
  pillar_id: number | null;
  pillar_name: string | null;
  pillar_color: string | null;
  goal_id: number | null;
  goal_title: string | null;
  priority: TaskPriority;
  due_date: string | null;
  scheduled_date: string | null;
  estimated_minutes: number | null;
  timebox_minutes: number | null;
  is_sprint_50: boolean;
  beat_timebox: boolean;
  is_completed: boolean;
  completed_date: string | null;
  completed_at: string | null;
  focus_minutes_logged: number;
  created_at: string;
  updated_at: string;
}

export interface TaskCreate {
  title: string;
  notes?: string;
  pillar_id?: number | null;
  goal_id?: number | null;
  priority?: TaskPriority;
  due_date?: string | null;
  scheduled_date?: string | null;
  estimated_minutes?: number | null;
  timebox_minutes?: number | null;
  is_sprint_50?: boolean;
}

export interface TaskUpdate {
  title?: string;
  notes?: string;
  pillar_id?: number | null;
  goal_id?: number | null;
  priority?: TaskPriority;
  due_date?: string | null;
  scheduled_date?: string | null;
  estimated_minutes?: number | null;
  timebox_minutes?: number | null;
  is_sprint_50?: boolean;
  is_completed?: boolean;
  completed_date?: string | null;
  beat_timebox?: boolean;
}

export interface TaskFilters {
  status?: "all" | "open" | "completed";
  pillar_id?: number;
  priority?: TaskPriority;
  due_date?: string;
  sprint_only?: boolean;
  q?: string;
  sort?: TaskSort;
}

export type HabitTimeOfDay = "morning" | "afternoon" | "evening" | "anytime";

export type HabitLogStatus = "completed" | "freeze" | "skipped";

export interface HabitDayLog {
  date: string;
  day_label: string;
  status: HabitLogStatus | null;
}

export interface HabitWithStats {
  id: number;
  title: string;
  description: string;
  pillar_id: number | null;
  pillar_name: string | null;
  pillar_color: string | null;
  time_of_day: HabitTimeOfDay;
  weekly_target: number;
  streak_freezes: number;
  is_grooming: boolean;
  is_active: boolean;
  sort_order: number;
  created_at: string;
  updated_at: string;
  today_status: HabitLogStatus | null;
  today_note: string;
  week_start: string;
  week_end: string;
  week_completed: number;
  week_freezes: number;
  week_effective: number;
  week_remaining: number;
  week_target_met: boolean;
  current_streak_weeks: number;
  best_streak_weeks: number;
  current_day_streak: number;
  total_completed: number;
  total_freezes: number;
  week_days: HabitDayLog[];
}

export interface HabitsTimeOfDaySummary {
  total: number;
  completed: number;
  frozen: number;
}

export interface HabitsSummary {
  total: number;
  completed_today: number;
  frozen_today: number;
  done_today: number;
  completion_pct: number;
  by_time_of_day: Record<HabitTimeOfDay, HabitsTimeOfDaySummary>;
}

export interface HabitCreate {
  title: string;
  description?: string;
  pillar_id?: number | null;
  time_of_day?: HabitTimeOfDay;
  weekly_target?: number;
  streak_freezes?: number;
  is_grooming?: boolean;
  is_active?: boolean;
  sort_order?: number;
}

export interface HabitUpdate {
  title?: string;
  description?: string;
  pillar_id?: number | null;
  time_of_day?: HabitTimeOfDay;
  weekly_target?: number;
  streak_freezes?: number;
  is_grooming?: boolean;
  is_active?: boolean;
  sort_order?: number;
}

export interface HabitLogPayload {
  date?: string;
  status?: HabitLogStatus | null;
  note?: string;
  toggle?: boolean;
}

export type FocusSessionMode =
  | "pomodoro"
  | "office_50_10"
  | "sprint_50"
  | "custom"
  | "stopwatch";

export type FocusSessionStatus = "completed" | "interrupted" | "active";

export interface FocusSession {
  id: number;
  mode: FocusSessionMode;
  label: string;
  task_id: number | null;
  task_title: string | null;
  goal_id: number | null;
  goal_title: string | null;
  planned_minutes: number;
  actual_minutes: number;
  actual_seconds: number;
  is_office_cycle: boolean;
  office_cycle_number: number | null;
  beat_timebox: boolean;
  status: FocusSessionStatus;
  session_date: string;
  started_at: string;
  ended_at: string | null;
  notes: string;
  break_minutes: number;
}

export interface FocusSessionCreate {
  mode?: FocusSessionMode;
  label?: string;
  task_id?: number | null;
  goal_id?: number | null;
  planned_minutes?: number;
  actual_minutes?: number;
  actual_seconds?: number;
  is_office_cycle?: boolean;
  office_cycle_number?: number | null;
  beat_timebox?: boolean;
  status?: FocusSessionStatus;
  session_date?: string;
  started_at?: string;
  ended_at?: string | null;
  notes?: string;
  break_minutes?: number;
  mark_task_completed?: boolean;
}

export interface FocusSessionUpdate {
  label?: string;
  task_id?: number | null;
  goal_id?: number | null;
  planned_minutes?: number;
  actual_minutes?: number;
  actual_seconds?: number;
  beat_timebox?: boolean;
  status?: FocusSessionStatus;
  notes?: string;
  break_minutes?: number;
  ended_at?: string | null;
  mark_task_completed?: boolean;
}

export interface OfficeSummary {
  date: string;
  target_hours: number;
  work_minutes: number;
  break_minutes: number;
  notifications_enabled: boolean;
  completed_cycles: number;
  target_cycles: number;
  target_work_minutes: number;
  logged_work_seconds: number;
  logged_work_minutes: number;
  equivalent_office_hours: number;
  remaining_cycles: number;
  remaining_work_minutes: number;
  progress_pct: number;
  is_target_met: boolean;
  reminder_level: "complete" | "behind" | "active";
  reminder_message: string;
}

export interface FocusSessionMutationResult {
  session: FocusSession;
  office_summary: OfficeSummary;
  updated_task: Task | null;
}

export interface DailyCheckin {
  id: number;
  checkin_date: string;
  mood_score: number;
  energy_score: number;
  reflection: string;
  created_at: string;
  updated_at: string;
}

export interface DailyCheckinUpsert {
  mood_score?: number;
  energy_score?: number;
  reflection?: string;
}

export interface CockpitScore {
  completed_items: number;
  total_items: number;
  score_pct: number;
  tasks_completed_today: number;
  tasks_open: number;
  habits_completed_today: number;
  habits_total: number;
  sprints_beaten_today: number;
  focus_minutes_today: number;
}

export interface CockpitData {
  date: string;
  tasks: Task[];
  habits: HabitWithStats[];
  habits_summary: HabitsSummary;
  checkin: DailyCheckin | null;
  office_summary: OfficeSummary;
  recent_sessions: FocusSession[];
  score: CockpitScore;
}
