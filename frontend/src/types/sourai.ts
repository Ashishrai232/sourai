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
  | "start_goal_sprint"
  | "focus_checkin"
  | "focus_book"
  | "focus_want"
  | "focus_goal"
  | "open_progress_daily"
  | "open_progress_weekly"
  | "open_progress_monthly"
  | "open_progress_yearly"
  | "open_backup"
  | "open_templates";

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

export type GoalProgressSource =
  | "status"
  | "manual"
  | "milestones"
  | "tasks"
  | "metric"
  | "none";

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
  is_sprint_50?: boolean;
  progress_pct?: number;
  completed_at?: string | null;
  created_at?: string;
  updated_at?: string;
}

export interface Milestone {
  id: number;
  goal_id: number;
  title: string;
  is_completed: boolean;
  sort_order: number;
  completed_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface MilestoneCreate {
  title: string;
  is_completed?: boolean;
  sort_order?: number;
}

export interface MilestoneUpdate {
  title?: string;
  is_completed?: boolean;
  sort_order?: number;
}

export interface GoalLinkedTaskSummary {
  id: number;
  title: string;
  priority: TaskPriority;
  is_completed: boolean;
  due_date: string | null;
  timebox_minutes?: number | null;
  is_sprint_50?: boolean;
  beat_timebox: boolean;
}

export interface Goal extends GoalSummary {
  description: string;
  pillar_name: string | null;
  pillar_color: string | null;
  is_sprint_50: boolean;
  progress_override: number | null;
  metric_current: number | null;
  metric_target: number | null;
  metric_unit: string;
  progress_pct: number;
  progress_source: GoalProgressSource;
  milestones_total: number;
  milestones_completed: number;
  linked_tasks_total: number;
  linked_tasks_completed: number;
  focus_minutes_logged: number;
  focus_sessions_count: number;
  sprints_beaten_count: number;
  milestones: Milestone[];
  linked_tasks: GoalLinkedTaskSummary[];
  reward_wants_count: number;
  is_overdue: boolean;
  completed_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface GoalCreate {
  title: string;
  description?: string;
  pillar_id?: number | null;
  status?: GoalStatus;
  target_date?: string | null;
  estimated_minutes?: number | null;
  timebox_minutes?: number | null;
  is_sprint_50?: boolean;
  progress_override?: number | null;
  metric_current?: number | null;
  metric_target?: number | null;
  metric_unit?: string;
  milestones?: Array<string | MilestoneCreate>;
}

export interface GoalUpdate {
  title?: string;
  description?: string;
  pillar_id?: number | null;
  status?: GoalStatus;
  target_date?: string | null;
  estimated_minutes?: number | null;
  timebox_minutes?: number | null;
  is_sprint_50?: boolean;
  beat_timebox?: boolean;
  progress_override?: number | null;
  metric_current?: number | null;
  metric_target?: number | null;
  metric_unit?: string;
}

export interface GoalFilters {
  status?: GoalStatus | "all";
  pillar_id?: number;
  sprint_only?: boolean;
  q?: string;
  date?: string;
}

export type BookShelfStatus = "to_read" | "reading" | "completed" | "paused";

export interface BookLog {
  id: number;
  book_id: number;
  log_date: string;
  pages_read: number;
  page_after: number;
  note: string;
  created_at: string;
}

export interface Book {
  id: number;
  title: string;
  author: string;
  status: BookShelfStatus;
  total_pages: number;
  current_page: number;
  progress_pct: number;
  remaining_pages: number;
  pillar_id: number | null;
  pillar_name: string | null;
  pillar_color: string | null;
  cover_color: string;
  rating: number | null;
  takeaways: string;
  started_date: string | null;
  completed_date: string | null;
  pages_read_today: number;
  pages_per_day: number;
  estimated_days_left: number | null;
  estimated_finish_date: string | null;
  logs_count?: number;
  recent_logs: BookLog[];
  created_at: string;
  updated_at: string;
}

export interface BooksSummary {
  total: number;
  to_read: number;
  reading: number;
  completed: number;
  paused: number;
  pages_read_today: number;
  total_pages_read: number;
  avg_rating: number | null;
}

export interface BookCreate {
  title: string;
  author?: string;
  status?: BookShelfStatus;
  total_pages?: number;
  current_page?: number;
  pillar_id?: number | null;
  cover_color?: string;
  rating?: number | null;
  takeaways?: string;
  started_date?: string | null;
  completed_date?: string | null;
}

export interface BookUpdate {
  title?: string;
  author?: string;
  status?: BookShelfStatus;
  total_pages?: number;
  current_page?: number;
  pillar_id?: number | null;
  cover_color?: string;
  rating?: number | null;
  takeaways?: string;
  started_date?: string | null;
  completed_date?: string | null;
}

export interface BookProgressPayload {
  delta_pages?: number;
  current_page?: number;
  date?: string;
  note?: string;
}

export interface BookFilters {
  status?: BookShelfStatus | "all";
  pillar_id?: number;
  q?: string;
}

export type WantPriority = "low" | "medium" | "high";

export type WantStatus = "waiting" | "approved" | "purchased" | "archived";

export interface Want {
  id: number;
  title: string;
  category: string;
  pillar_id: number | null;
  pillar_name: string | null;
  pillar_color: string | null;
  estimated_cost: number | null;
  currency: string;
  priority: WantPriority;
  why_note: string;
  cooling_off_date: string | null;
  cooling_off_days_left: number | null;
  is_cooling_off_complete: boolean;
  is_ready_to_buy: boolean;
  status: WantStatus;
  reward_goal_id: number | null;
  reward_goal_title: string | null;
  reward_goal_status: GoalStatus | null;
  is_reward_unlocked: boolean;
  purchased_date: string | null;
  created_at: string;
  updated_at: string;
}

export interface WantsSummary {
  total: number;
  waiting: number;
  approved: number;
  purchased: number;
  archived: number;
  ready_count: number;
  active_estimated_cost: number;
  purchased_cost: number;
}

export interface WantCreate {
  title: string;
  category?: string;
  pillar_id?: number | null;
  estimated_cost?: number | null;
  currency?: string;
  priority?: WantPriority;
  why_note?: string;
  cooling_off_date?: string | null;
  status?: WantStatus;
  reward_goal_id?: number | null;
  purchased_date?: string | null;
}

export interface WantUpdate {
  title?: string;
  category?: string;
  pillar_id?: number | null;
  estimated_cost?: number | null;
  currency?: string;
  priority?: WantPriority;
  why_note?: string;
  cooling_off_date?: string | null;
  status?: WantStatus;
  reward_goal_id?: number | null;
  purchased_date?: string | null;
}

export interface WantFilters {
  status?: WantStatus | "all";
  category?: string;
  priority?: WantPriority | "all";
  pillar_id?: number;
  ready_only?: boolean;
  q?: string;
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
  mark_goal_completed?: boolean;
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
  mark_goal_completed?: boolean;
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
  updated_goal?: Goal | null;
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

export type AnalyticsRange = "daily" | "weekly" | "monthly" | "yearly";

export interface AnalyticsPeriod {
  start_date: string;
  end_date: string;
  label: string;
}

export interface MonthlyAnalyticsPeriod extends AnalyticsPeriod {
  year: number;
  month: number;
}

export interface YearlyAnalyticsPeriod extends AnalyticsPeriod {
  year: number;
}

export interface DailyAnalyticsScore {
  score_pct: number;
  completed_items: number;
  total_items: number;
  tasks_completed: number;
  tasks_open: number;
  habits_done: number;
  habits_completed: number;
  habits_frozen: number;
  habits_total: number;
  sprints_beaten: number;
  sprints_total: number;
  focus_minutes: number;
  pages_read: number;
}

export interface DailyFocusModeSummary {
  mode: FocusSessionMode;
  label: string;
  sessions: number;
  minutes: number;
}

export interface DailyFocusSession {
  id: number;
  mode: FocusSessionMode;
  mode_label: string;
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
}

export interface DailyFocusBlocks {
  total_minutes: number;
  total_sessions: number;
  sprints_total: number;
  sprints_beaten: number;
  by_mode: DailyFocusModeSummary[];
  sessions: DailyFocusSession[];
}

export interface DailyHabitsTimeOfDaySummary extends HabitsTimeOfDaySummary {
  done: number;
  completion_pct: number;
}

export interface DailyHabitBreakdownItem {
  id: number;
  title: string;
  time_of_day: HabitTimeOfDay;
  is_grooming: boolean;
  pillar_name: string | null;
  pillar_color: string | null;
  status: HabitLogStatus | null;
}

export interface DailyHabitsBreakdown {
  total: number;
  completed: number;
  frozen: number;
  done: number;
  completion_pct: number;
  grooming_total: number;
  grooming_done: number;
  other_total: number;
  other_done: number;
  by_time_of_day: Record<HabitTimeOfDay, DailyHabitsTimeOfDaySummary>;
  items: DailyHabitBreakdownItem[];
}

export interface DailyReadingEntry {
  id: number;
  book_id: number;
  book_title: string;
  author: string;
  cover_color: string;
  pages_read: number;
  page_after: number;
  note: string;
}

export interface DailyReadingSummary {
  pages_read: number;
  books_touched: number;
  books_completed: number;
  entries: DailyReadingEntry[];
}

export interface DailyCompletedTaskItem {
  id: number;
  title: string;
  priority: TaskPriority;
  pillar_id: number | null;
  pillar_name: string | null;
  pillar_color: string | null;
  goal_id: number | null;
  goal_title: string | null;
  estimated_minutes: number | null;
  timebox_minutes: number | null;
  is_sprint_50: boolean;
  beat_timebox: boolean;
  completed_date: string | null;
  completed_at: string | null;
}

export interface DailyAnalyticsCheckin {
  checkin_date: string;
  mood_score: number;
  energy_score: number;
  reflection: string;
  updated_at: string;
}

export interface DailyAnalyticsResponse {
  range: "daily";
  date: string;
  period: AnalyticsPeriod;
  query_ms?: number;
  score: DailyAnalyticsScore;
  office_summary: OfficeSummary;
  focus_blocks: DailyFocusBlocks;
  habits_breakdown: DailyHabitsBreakdown;
  reading: DailyReadingSummary;
  tasks_completed_list: DailyCompletedTaskItem[];
  checkin: DailyAnalyticsCheckin | null;
}

export interface WeeklyAnalyticsDay {
  date: string;
  day_label: string;
  tasks_completed: number;
  habits_completed: number;
  habits_frozen: number;
  habits_done: number;
  grooming_completed: number;
  focus_minutes: number;
  office_cycles: number;
  pages_read: number;
  sprints_beaten: number;
  score_pct: number;
  mood_score: number | null;
  energy_score: number | null;
}

export interface WeeklyAnalyticsSummary {
  tasks_completed: number;
  habits_completed: number;
  habits_frozen: number;
  habits_done: number;
  grooming_completed: number;
  habits_total: number;
  habit_consistency_pct: number;
  focus_minutes: number;
  focus_hours: number;
  office_cycles: number;
  office_days_target_met: number;
  sprints_beaten: number;
  pages_read: number;
  avg_score_pct: number;
  avg_mood: number | null;
  avg_energy: number | null;
  active_days: number;
  weekly_targets_met: number;
}

export interface WeeklyAnalyticsDelta {
  tasks_completed: number;
  habits_done: number;
  focus_minutes: number;
  office_cycles: number;
  pages_read: number;
  sprints_beaten: number;
  avg_score_pct: number;
  active_days: number;
}

export interface WeeklyAnalyticsResponse {
  range: "weekly";
  date: string;
  period: AnalyticsPeriod;
  prev_period: {
    start_date: string;
    end_date: string;
  };
  query_ms?: number;
  days: WeeklyAnalyticsDay[];
  summary: WeeklyAnalyticsSummary;
  delta_vs_prev_week: WeeklyAnalyticsDelta;
}

export interface PillarBalanceItem {
  pillar_id: number;
  pillar_name: string;
  slug: string;
  color: string;
  icon: string;
  tasks_completed: number;
  habits_done: number;
  focus_minutes: number;
  pages_read: number;
  goals_active: number;
  goals_completed: number;
  activity_points: number;
  share_pct: number;
}

export interface MoodFocusCorrelation {
  logged_days: number;
  avg_mood: number | null;
  avg_energy: number | null;
  avg_focus_high_mood: number | null;
  avg_focus_low_mood: number | null;
  avg_focus_high_energy: number | null;
  avg_focus_low_energy: number | null;
  pearson_mood_focus: number | null;
  pearson_energy_focus: number | null;
  insight: string;
}

export interface MonthlyAnalyticsDay {
  date: string;
  day: number;
  label: string;
  score_pct: number;
  focus_minutes: number;
  tasks_completed: number;
  habits_done: number;
  office_cycles: number;
  pages_read: number;
  sprints_beaten: number;
  mood_score: number | null;
  energy_score: number | null;
}

export interface MonthlyBestDay {
  date: string;
  score_pct: number;
  focus_minutes: number;
  tasks_completed: number;
  habits_done: number;
}

export interface MonthlyAnalyticsSummary {
  days_in_month: number;
  active_days: number;
  avg_score_pct: number;
  total_tasks_completed: number;
  total_habits_done: number;
  total_focus_minutes: number;
  total_focus_hours: number;
  total_office_cycles: number;
  total_sprints_beaten: number;
  total_pages_read: number;
  books_completed: number;
  goals_completed: number;
  best_day: MonthlyBestDay | null;
}

export interface MonthlyAnalyticsResponse {
  range: "monthly";
  date: string;
  period: MonthlyAnalyticsPeriod;
  query_ms?: number;
  daily_trend: MonthlyAnalyticsDay[];
  pillar_balance: PillarBalanceItem[];
  mood_focus_correlation: MoodFocusCorrelation;
  summary: MonthlyAnalyticsSummary;
}

export type HeatmapLevel = 0 | 1 | 2 | 3 | 4;

export interface HeatmapDay {
  date: string;
  month: number;
  weekday: number;
  week_index: number;
  tasks_completed: number;
  habits_done: number;
  focus_minutes: number;
  office_cycles: number;
  pages_read: number;
  score_pct: number;
  mood_score: number | null;
  activity_score: number;
  level: HeatmapLevel;
}

export interface YearlyMonthRollup {
  month: number;
  month_key: string;
  month_label: string;
  tasks_completed: number;
  habits_done: number;
  focus_minutes: number;
  focus_hours: number;
  office_cycles: number;
  office_hours: number;
  sprints_beaten: number;
  pages_read: number;
  books_finished: number;
  goals_completed: number;
  active_days: number;
}

export interface YearlyAnalyticsSummary {
  year: number;
  total_days: number;
  active_days: number;
  longest_active_streak_days: number;
  total_focus_minutes: number;
  total_focus_hours: number;
  office_cycles: number;
  office_work_minutes: number;
  office_hours: number;
  tasks_completed: number;
  habits_done: number;
  sprints_beaten: number;
  books_finished: number;
  pages_read: number;
  goals_completed: number;
  avg_mood: number | null;
  avg_energy: number | null;
}

export interface YearlyAnalyticsResponse {
  range: "yearly";
  date: string;
  period: YearlyAnalyticsPeriod;
  query_ms?: number;
  heatmap: HeatmapDay[];
  months: YearlyMonthRollup[];
  summary: YearlyAnalyticsSummary;
}

export type AnalyticsResponse =
  | DailyAnalyticsResponse
  | WeeklyAnalyticsResponse
  | MonthlyAnalyticsResponse
  | YearlyAnalyticsResponse;

export interface AnalyticsResponseByRange {
  daily: DailyAnalyticsResponse;
  weekly: WeeklyAnalyticsResponse;
  monthly: MonthlyAnalyticsResponse;
  yearly: YearlyAnalyticsResponse;
}

export type BackupTableName =
  | "settings"
  | "pillars"
  | "goals"
  | "milestones"
  | "tasks"
  | "habits"
  | "habit_logs"
  | "focus_sessions"
  | "books"
  | "book_logs"
  | "wants"
  | "daily_checkins";

export type BackupTableCounts = Record<BackupTableName, number>;

export interface BackupSnapshot {
  app: string;
  schema_version: number;
  exported_at: string;
  counts: BackupTableCounts;
  data: Record<BackupTableName, Array<Record<string, unknown>>>;
}

export interface BackupValidationResult {
  valid: boolean;
  dry_run: boolean;
  mode?: "replace";
  schema_version?: number;
  exported_at?: string | null;
  counts?: BackupTableCounts;
  warnings: string[];
  errors: string[];
  message?: string;
}

export interface BackupImportResult {
  valid: boolean;
  dry_run: false;
  restored: boolean;
  mode: "replace";
  schema_version: number;
  current_schema_version: number;
  exported_at: string | null;
  counts: BackupTableCounts;
  total_rows: number;
  warnings: string[];
  restored_at: string;
}

export interface TemplateEntityCounts {
  habits: number;
  goals: number;
  milestones: number;
  tasks: number;
  books: number;
  wants: number;
}

export interface StarterTemplatePack {
  id: string;
  title: string;
  description: string;
  category: string;
  icon: string;
  pillar_slug: string;
  item_counts: TemplateEntityCounts;
  preview_items: string[];
  items_total: number;
  items_existing: number;
  is_applied: boolean;
}

export interface TemplatesListResponse {
  date: string;
  packs: StarterTemplatePack[];
  total_packs: number;
  applied_packs: number;
}

export interface TemplateApplyPayload {
  pack_id?: string;
  pack_ids?: string[];
  apply_all?: boolean;
  date?: string;
}

export interface TemplateApplyResult {
  date: string;
  applied_pack_ids: string[];
  created: TemplateEntityCounts;
  skipped: TemplateEntityCounts;
  created_total: number;
  skipped_total: number;
  packs: StarterTemplatePack[];
}
