import type {
  AnalyticsRange,
  AnalyticsResponseByRange,
  BackupImportResult,
  BackupSnapshot,
  BackupTableCounts,
  BackupTableName,
  BackupValidationResult,
  Book,
  BookCreate,
  BookFilters,
  BookLog,
  BookProgressPayload,
  BooksSummary,
  BookUpdate,
  CockpitData,
  DailyCheckin,
  DailyCheckinUpsert,
  FocusSession,
  FocusSessionCreate,
  FocusSessionMutationResult,
  FocusSessionUpdate,
  Goal,
  GoalCreate,
  GoalFilters,
  GoalProgressSource,
  GoalStatus,
  GoalUpdate,
  HabitCreate,
  HabitLogPayload,
  HabitsSummary,
  HabitTimeOfDay,
  HabitUpdate,
  HabitWithStats,
  HealthStatus,
  Milestone,
  MilestoneCreate,
  MilestoneUpdate,
  OfficeSummary,
  Pillar,
  PillarCreate,
  PillarUpdate,
  SectionId,
  Settings,
  SettingsUpdate,
  StarterTemplatePack,
  SuggestionItem,
  Task,
  TaskCreate,
  TaskFilters,
  TaskPriority,
  TaskUpdate,
  TemplateApplyPayload,
  TemplateApplyResult,
  TemplateEntityCounts,
  TemplatesListResponse,
  Want,
  WantCreate,
  WantFilters,
  WantsSummary,
  WantUpdate,
} from "../types/sourai";
import { ApiError } from "./apiError";
import {
  computeDailyAnalytics,
  computeMonthlyAnalytics,
  computeOfficeSummary,
  computeSuggestions,
  computeWeeklyAnalytics,
  computeYearlyAnalytics,
  getActiveSettings,
} from "./browserAnalytics";
import {
  BACKUP_TABLES,
  BROWSER_SCHEMA_VERSION,
  type BookLogRow,
  type BookRow,
  type BrowserDbState,
  type DailyCheckinRow,
  type FocusSessionRow,
  type GoalRow,
  type HabitRow,
  type MilestoneRow,
  type PillarRow,
  type SettingsRow,
  type TaskRow,
  type WantRow,
  addDaysIso,
  allocId,
  createInitialBrowserDbState,
  diffDaysIso,
  isValidIsoDate,
  localTodayIso,
  mutateBrowserDb,
  readBrowserDb,
  recomputeNextIds,
  slugify,
  utcNowIso,
  weekBoundsIso,
  weekdayShortLabel,
} from "./browserDb";

const PRIORITY_RANK: Record<TaskPriority, number> = {
  urgent: 4,
  high: 3,
  medium: 2,
  low: 1,
};

function toSettings(row: SettingsRow): Settings {
  return {
    id: row.id,
    app_name: row.app_name,
    theme: row.theme,
    accent_color: row.accent_color,
    sidebar_collapsed: Boolean(row.sidebar_collapsed),
    office_target_hours: row.office_target_hours,
    office_work_minutes: row.office_work_minutes,
    office_break_minutes: row.office_break_minutes,
    office_notifications_enabled: Boolean(row.office_notifications_enabled),
    created_at: row.created_at,
    updated_at: row.updated_at,
  };
}

function toPillar(row: PillarRow): Pillar {
  return {
    id: row.id,
    name: row.name,
    slug: row.slug,
    color: row.color,
    icon: row.icon,
    sort_order: row.sort_order,
    is_active: Boolean(row.is_active),
    created_at: row.created_at,
    updated_at: row.updated_at,
  };
}

function toMilestone(row: MilestoneRow): Milestone {
  return {
    id: row.id,
    goal_id: row.goal_id,
    title: row.title,
    is_completed: Boolean(row.is_completed),
    sort_order: row.sort_order,
    completed_at: row.completed_at,
    created_at: row.created_at,
    updated_at: row.updated_at,
  };
}

function serializeGoal(
  state: BrowserDbState,
  row: GoalRow,
  refDate: string
): Goal {
  const pillar = row.pillar_id
    ? state.pillars.find((p) => p.id === row.pillar_id)
    : undefined;
  const milestones = state.milestones
    .filter((m) => m.goal_id === row.id)
    .sort((a, b) => a.sort_order - b.sort_order || a.id - b.id)
    .map(toMilestone);
  const linkedTasks = state.tasks.filter((t) => t.goal_id === row.id);
  const goalSessions = state.focus_sessions.filter(
    (s) => s.goal_id === row.id && s.status === "completed"
  );

  const milestonesTotal = milestones.length;
  const milestonesCompleted = milestones.filter((m) => m.is_completed).length;
  const tasksTotal = linkedTasks.length;
  const tasksCompleted = linkedTasks.filter((t) => Boolean(t.is_completed)).length;

  let progressSource: GoalProgressSource = "none";
  let progressPct = 0;

  if (row.status === "completed") {
    progressSource = "status";
    progressPct = 100;
  } else if (row.progress_override !== null) {
    progressSource = "manual";
    progressPct = Math.max(0, Math.min(100, Math.round(row.progress_override)));
  } else if (milestonesTotal > 0) {
    progressSource = "milestones";
    progressPct = Math.round((milestonesCompleted / milestonesTotal) * 100);
  } else if (tasksTotal > 0) {
    progressSource = "tasks";
    progressPct = Math.round((tasksCompleted / tasksTotal) * 100);
  } else if (row.metric_target !== null && row.metric_target > 0) {
    progressSource = "metric";
    progressPct = Math.max(
      0,
      Math.min(
        100,
        Math.round(((row.metric_current ?? 0) / row.metric_target) * 100)
      )
    );
  }

  const focusMinutesLogged = goalSessions.reduce(
    (s, x) => s + x.actual_minutes,
    0
  );
  const sprintsBeatenCount = goalSessions.filter((s) =>
    Boolean(s.beat_timebox)
  ).length;
  const rewardWantsCount = state.wants.filter(
    (w) => w.reward_goal_id === row.id
  ).length;

  return {
    id: row.id,
    title: row.title,
    description: row.description,
    pillar_id: row.pillar_id,
    pillar_name: pillar?.name ?? null,
    pillar_color: pillar?.color ?? null,
    status: row.status,
    target_date: row.target_date,
    estimated_minutes: row.estimated_minutes,
    timebox_minutes: row.timebox_minutes,
    beat_timebox: Boolean(row.beat_timebox),
    is_sprint_50:
      row.timebox_minutes !== null &&
      row.timebox_minutes > 0 &&
      row.timebox_minutes <= 50,
    progress_override: row.progress_override,
    metric_current: row.metric_current,
    metric_target: row.metric_target,
    metric_unit: row.metric_unit,
    progress_pct: progressPct,
    progress_source: progressSource,
    milestones_total: milestonesTotal,
    milestones_completed: milestonesCompleted,
    linked_tasks_total: tasksTotal,
    linked_tasks_completed: tasksCompleted,
    focus_minutes_logged: focusMinutesLogged,
    focus_sessions_count: goalSessions.length,
    sprints_beaten_count: sprintsBeatenCount,
    milestones,
    linked_tasks: linkedTasks.map((t) => ({
      id: t.id,
      title: t.title,
      priority: t.priority,
      is_completed: Boolean(t.is_completed),
      due_date: t.due_date,
      timebox_minutes: t.timebox_minutes,
      is_sprint_50:
        t.timebox_minutes !== null &&
        t.timebox_minutes > 0 &&
        t.timebox_minutes <= 50,
      beat_timebox: Boolean(t.beat_timebox),
    })),
    reward_wants_count: rewardWantsCount,
    is_overdue: Boolean(
      row.target_date && row.status === "active" && row.target_date < refDate
    ),
    completed_at: row.completed_at,
    created_at: row.created_at,
    updated_at: row.updated_at,
  };
}

function serializeTask(state: BrowserDbState, row: TaskRow): Task {
  const pillar = row.pillar_id
    ? state.pillars.find((p) => p.id === row.pillar_id)
    : undefined;
  const goal = row.goal_id
    ? state.goals.find((g) => g.id === row.goal_id)
    : undefined;
  const focusMinutes = state.focus_sessions
    .filter((s) => s.task_id === row.id && s.status === "completed")
    .reduce((sum, s) => sum + s.actual_minutes, 0);

  return {
    id: row.id,
    title: row.title,
    notes: row.notes,
    pillar_id: row.pillar_id,
    pillar_name: pillar?.name ?? null,
    pillar_color: pillar?.color ?? null,
    goal_id: row.goal_id,
    goal_title: goal?.title ?? null,
    priority: row.priority,
    due_date: row.due_date,
    scheduled_date: row.scheduled_date,
    estimated_minutes: row.estimated_minutes,
    timebox_minutes: row.timebox_minutes,
    is_sprint_50:
      row.timebox_minutes !== null &&
      row.timebox_minutes > 0 &&
      row.timebox_minutes <= 50,
    beat_timebox: Boolean(row.beat_timebox),
    is_completed: Boolean(row.is_completed),
    completed_date: row.completed_date,
    completed_at: row.completed_at,
    focus_minutes_logged: focusMinutes,
    created_at: row.created_at,
    updated_at: row.updated_at,
  };
}

function serializeHabit(
  state: BrowserDbState,
  row: HabitRow,
  refDate: string
): HabitWithStats {
  const pillar = row.pillar_id
    ? state.pillars.find((p) => p.id === row.pillar_id)
    : undefined;
  const logs = state.habit_logs.filter((l) => l.habit_id === row.id);
  const logByDate = new Map(logs.map((l) => [l.log_date, l]));

  const todayLog = logByDate.get(refDate);
  const [weekStart, weekEnd] = weekBoundsIso(refDate);
  const weekDays = Array.from({ length: 7 }, (_, i) => {
    const dIso = addDaysIso(weekStart, i);
    const l = logByDate.get(dIso);
    return {
      date: dIso,
      day_label: weekdayShortLabel(dIso),
      status: l ? l.status : null,
    };
  });

  const weekCompleted = weekDays.filter((d) => d.status === "completed").length;
  const weekFreezes = weekDays.filter((d) => d.status === "freeze").length;
  const weekEffective = weekCompleted + weekFreezes;
  const target = Math.max(1, Math.min(7, row.weekly_target));
  const weekRemaining = Math.max(0, target - weekEffective);

  // Day streak backwards from refDate (or yesterday if today not logged yet)
  let dayStreak = 0;
  let cursor = refDate;
  const todayStatus = todayLog?.status ?? null;
  if (todayStatus !== "completed" && todayStatus !== "freeze") {
    cursor = addDaysIso(refDate, -1);
  }
  for (let i = 0; i < 365; i++) {
    const l = logByDate.get(cursor);
    if (l && (l.status === "completed" || l.status === "freeze")) {
      dayStreak += 1;
      cursor = addDaysIso(cursor, -1);
    } else {
      break;
    }
  }

  // Weekly forgiving streak
  let currentStreakWeeks = 0;
  let bestStreakWeeks = 0;
  let running = 0;
  for (let w = 25; w >= 1; w--) {
    const ws = addDaysIso(weekStart, -7 * w);
    const we = addDaysIso(ws, 6);
    const count = logs.filter(
      (l) =>
        l.log_date >= ws &&
        l.log_date <= we &&
        (l.status === "completed" || l.status === "freeze")
    ).length;
    if (count >= target) {
      running += 1;
      if (running > bestStreakWeeks) bestStreakWeeks = running;
    } else {
      running = 0;
    }
  }
  const thisWeekMet = weekEffective >= target;
  if (thisWeekMet) {
    running += 1;
    if (running > bestStreakWeeks) bestStreakWeeks = running;
  }
  currentStreakWeeks = running;

  return {
    id: row.id,
    title: row.title,
    description: row.description,
    pillar_id: row.pillar_id,
    pillar_name: pillar?.name ?? null,
    pillar_color: pillar?.color ?? null,
    time_of_day: row.time_of_day,
    weekly_target: target,
    streak_freezes: row.streak_freezes,
    is_grooming: Boolean(row.is_grooming),
    is_active: Boolean(row.is_active),
    sort_order: row.sort_order,
    created_at: row.created_at,
    updated_at: row.updated_at,
    today_status: todayStatus,
    today_note: todayLog?.note ?? "",
    week_start: weekStart,
    week_end: weekEnd,
    week_completed: weekCompleted,
    week_freezes: weekFreezes,
    week_effective: weekEffective,
    week_remaining: weekRemaining,
    week_target_met: thisWeekMet,
    current_streak_weeks: currentStreakWeeks,
    best_streak_weeks: bestStreakWeeks,
    current_day_streak: dayStreak,
    total_completed: logs.filter((l) => l.status === "completed").length,
    total_freezes: logs.filter((l) => l.status === "freeze").length,
    week_days: weekDays,
  };
}

function computeHabitsSummary(habits: HabitWithStats[]): HabitsSummary {
  const byTod: Record<
    HabitTimeOfDay,
    { total: number; completed: number; frozen: number }
  > = {
    morning: { total: 0, completed: 0, frozen: 0 },
    afternoon: { total: 0, completed: 0, frozen: 0 },
    evening: { total: 0, completed: 0, frozen: 0 },
    anytime: { total: 0, completed: 0, frozen: 0 },
  };
  let completedToday = 0;
  let frozenToday = 0;
  for (const h of habits) {
    const slot = byTod[h.time_of_day] ?? byTod.anytime;
    slot.total += 1;
    if (h.today_status === "completed") {
      completedToday += 1;
      slot.completed += 1;
    } else if (h.today_status === "freeze") {
      frozenToday += 1;
      slot.frozen += 1;
    }
  }
  const doneToday = completedToday + frozenToday;
  return {
    total: habits.length,
    completed_today: completedToday,
    frozen_today: frozenToday,
    done_today: doneToday,
    completion_pct:
      habits.length > 0 ? Math.round((doneToday / habits.length) * 100) : 0,
    by_time_of_day: byTod,
  };
}

function serializeFocusSession(
  state: BrowserDbState,
  row: FocusSessionRow
): FocusSession {
  const task = row.task_id
    ? state.tasks.find((t) => t.id === row.task_id)
    : undefined;
  const goal = row.goal_id
    ? state.goals.find((g) => g.id === row.goal_id)
    : undefined;
  return {
    id: row.id,
    mode: row.mode,
    label: row.label,
    task_id: row.task_id,
    task_title: task?.title ?? null,
    goal_id: row.goal_id,
    goal_title: goal?.title ?? null,
    planned_minutes: row.planned_minutes,
    actual_minutes: row.actual_minutes,
    actual_seconds: row.actual_seconds,
    is_office_cycle: Boolean(row.is_office_cycle),
    office_cycle_number: row.office_cycle_number,
    beat_timebox: Boolean(row.beat_timebox),
    status: row.status,
    session_date: row.session_date,
    started_at: row.started_at,
    ended_at: row.ended_at,
    notes: row.notes,
    break_minutes: row.break_minutes,
  };
}

function toBookLog(row: BookLogRow): BookLog {
  return { ...row };
}

function serializeBook(
  state: BrowserDbState,
  row: BookRow,
  refDate: string
): Book {
  const pillar = row.pillar_id
    ? state.pillars.find((p) => p.id === row.pillar_id)
    : undefined;
  const logs = state.book_logs
    .filter((l) => l.book_id === row.id)
    .sort((a, b) => b.log_date.localeCompare(a.log_date) || b.id - a.id);

  const totalPages = Math.max(1, row.total_pages);
  const currentPage = Math.max(0, Math.min(totalPages, row.current_page));
  const remainingPages = Math.max(0, totalPages - currentPage);
  const progressPct = Math.min(100, Math.round((currentPage / totalPages) * 100));
  const pagesReadToday = logs
    .filter((l) => l.log_date === refDate)
    .reduce((s, l) => s + l.pages_read, 0);

  const windowStart = addDaysIso(refDate, -13);
  const recentWindowLogs = logs.filter(
    (l) => l.log_date >= windowStart && l.log_date <= refDate
  );
  const activeReadingDays = new Set(recentWindowLogs.map((l) => l.log_date)).size;
  const recentPages = recentWindowLogs.reduce((s, l) => s + l.pages_read, 0);
  const pagesPerDay =
    activeReadingDays > 0
      ? Math.round((recentPages / activeReadingDays) * 10) / 10
      : 0;
  const estimatedDaysLeft =
    remainingPages > 0 && pagesPerDay > 0
      ? Math.max(1, Math.ceil(remainingPages / pagesPerDay))
      : null;
  const estimatedFinishDate =
    estimatedDaysLeft !== null ? addDaysIso(refDate, estimatedDaysLeft) : null;

  return {
    id: row.id,
    title: row.title,
    author: row.author,
    status: row.status,
    total_pages: totalPages,
    current_page: currentPage,
    progress_pct: progressPct,
    remaining_pages: remainingPages,
    pillar_id: row.pillar_id,
    pillar_name: pillar?.name ?? null,
    pillar_color: pillar?.color ?? null,
    cover_color: row.cover_color,
    rating: row.rating,
    takeaways: row.takeaways,
    started_date: row.started_date,
    completed_date: row.completed_date,
    pages_read_today: pagesReadToday,
    pages_per_day: pagesPerDay,
    estimated_days_left: estimatedDaysLeft,
    estimated_finish_date: estimatedFinishDate,
    logs_count: logs.length,
    recent_logs: logs.slice(0, 8).map(toBookLog),
    created_at: row.created_at,
    updated_at: row.updated_at,
  };
}

function serializeWant(
  state: BrowserDbState,
  row: WantRow,
  refDate: string
): Want {
  const pillar = row.pillar_id
    ? state.pillars.find((p) => p.id === row.pillar_id)
    : undefined;
  const rewardGoal = row.reward_goal_id
    ? state.goals.find((g) => g.id === row.reward_goal_id)
    : undefined;

  const daysLeft = row.cooling_off_date
    ? Math.max(0, diffDaysIso(refDate, row.cooling_off_date))
    : null;
  const coolingComplete =
    row.cooling_off_date === null || row.cooling_off_date <= refDate;
  const rewardUnlocked =
    rewardGoal === undefined || rewardGoal.status === "completed";
  const readyToBuy =
    row.status !== "purchased" &&
    row.status !== "archived" &&
    coolingComplete &&
    rewardUnlocked;

  return {
    id: row.id,
    title: row.title,
    category: row.category,
    pillar_id: row.pillar_id,
    pillar_name: pillar?.name ?? null,
    pillar_color: pillar?.color ?? null,
    estimated_cost: row.estimated_cost,
    currency: row.currency,
    priority: row.priority,
    why_note: row.why_note,
    cooling_off_date: row.cooling_off_date,
    cooling_off_days_left: daysLeft,
    is_cooling_off_complete: coolingComplete,
    is_ready_to_buy: readyToBuy,
    status: row.status,
    reward_goal_id: row.reward_goal_id,
    reward_goal_title: rewardGoal?.title ?? null,
    reward_goal_status: rewardGoal?.status ?? null,
    is_reward_unlocked: rewardUnlocked,
    purchased_date: row.purchased_date,
    created_at: row.created_at,
    updated_at: row.updated_at,
  };
}

function toCheckin(row: DailyCheckinRow): DailyCheckin {
  return { ...row };
}

interface PackDef {
  id: string;
  title: string;
  description: string;
  category: string;
  icon: string;
  pillar_slug: string;
  habits: Array<{
    title: string;
    time_of_day: HabitTimeOfDay;
    weekly_target: number;
    streak_freezes: number;
    is_grooming: number;
    description: string;
    pillar_slug?: string;
  }>;
  goals: Array<{
    ref: string;
    title: string;
    description: string;
    status: GoalStatus;
    target_date_offset_days?: number;
    estimated_minutes?: number;
    timebox_minutes?: number;
    metric_current?: number;
    metric_target?: number;
    metric_unit?: string;
    milestones: string[];
  }>;
  tasks: Array<{
    title: string;
    priority: TaskPriority;
    due_offset_days?: number;
    scheduled_offset_days?: number;
    estimated_minutes?: number;
    timebox_minutes?: number;
    notes?: string;
    goal_ref?: string;
  }>;
  books: Array<{
    title: string;
    author: string;
    total_pages: number;
    cover_color: string;
    status: "to_read" | "reading" | "completed" | "paused";
  }>;
  wants: Array<{
    title: string;
    category: string;
    priority: "low" | "medium" | "high";
    status: "waiting" | "approved" | "purchased" | "archived";
    cooling_off_offset_days: number;
    why_note: string;
    reward_goal_ref?: string;
  }>;
}

const STARTER_PACK_DEFS: PackDef[] = [
  {
    id: "grooming_daily",
    title: "Morning & Evening Self-Grooming Routine",
    description:
      "Six daily morning, afternoon, and evening skincare, oral care, hydration, and prep habits.",
    category: "self-grooming",
    pillar_slug: "self-grooming-style",
    icon: "sparkles",
    habits: [
      {
        title: "Cleanse, Vitamin C & SPF 50",
        time_of_day: "morning",
        weekly_target: 6,
        streak_freezes: 1,
        is_grooming: 1,
        description: "Quick morning skincare shield before starting the day",
      },
      {
        title: "Oral care & cold water rinse",
        time_of_day: "morning",
        weekly_target: 7,
        streak_freezes: 1,
        is_grooming: 1,
        description: "Brush, floss/rinse, and refresh face",
      },
      {
        title: "Hydrate 500ml water & posture check",
        time_of_day: "morning",
        weekly_target: 6,
        streak_freezes: 1,
        is_grooming: 0,
        description: "Start hydrated with shoulders relaxed",
        pillar_slug: "health-fitness",
      },
      {
        title: "Midday freshen-up, lip balm & posture reset",
        time_of_day: "afternoon",
        weekly_target: 5,
        streak_freezes: 1,
        is_grooming: 1,
        description: "5-minute grooming and screen break between focus blocks",
      },
      {
        title: "Night cleanse & moisturizer",
        time_of_day: "evening",
        weekly_target: 6,
        streak_freezes: 1,
        is_grooming: 1,
        description: "Wash off the day and lock in hydration before sleep",
      },
      {
        title: "Outfit & grooming prep for tomorrow",
        time_of_day: "evening",
        weekly_target: 5,
        streak_freezes: 1,
        is_grooming: 1,
        description: "Lay out clothes and essentials to remove morning friction",
      },
    ],
    goals: [],
    tasks: [],
    books: [],
    wants: [],
  },
  {
    id: "office_sprint_starter",
    title: "Office 50-10 Starter Sprint + Daily Tasks",
    description:
      "One 5-hour Office 50-10 deep-work goal with 3 milestones and 3 daily priority tasks.",
    category: "focus",
    pillar_slug: "work-focus",
    icon: "timer",
    habits: [],
    goals: [
      {
        ref: "office_50_10_goal",
        title: "Build a 5-hour Office 50-10 deep work streak",
        description:
          "Hit five 50-minute focus / 10-minute break cycles per workday.",
        status: "active",
        target_date_offset_days: 14,
        estimated_minutes: 60,
        timebox_minutes: 50,
        milestones: [
          "Complete first 3 Office 50-10 cycles in one day",
          "Hit a full 5/5 Office 50-10 day",
          "Log 3 consecutive weekday target-met days",
        ],
      },
    ],
    tasks: [
      {
        title: "Clear top priority deep-work block",
        priority: "urgent",
        due_offset_days: 0,
        scheduled_offset_days: 0,
        estimated_minutes: 60,
        timebox_minutes: 50,
        goal_ref: "office_50_10_goal",
      },
      {
        title: "Inbox & weekly plan triage",
        priority: "high",
        due_offset_days: 0,
        scheduled_offset_days: 0,
        estimated_minutes: 60,
        timebox_minutes: 50,
        notes: "Batch process messages and lock next actions in 50 mins",
      },
      {
        title: "Review tomorrow's top 3 priorities",
        priority: "medium",
        due_offset_days: 0,
        scheduled_offset_days: 0,
        notes: "End-of-day shutdown review so tomorrow starts focused",
      },
    ],
    books: [],
    wants: [],
  },
  {
    id: "mind_reading_starter",
    title: "Mind & Reading Starter Pack",
    description:
      "An evening reading habit, a 12-book annual goal with milestones, 2 classic books, and a linked reward want.",
    category: "growth",
    pillar_slug: "mind-reading",
    icon: "book-open",
    habits: [
      {
        title: "Read 15 pages before sleep",
        time_of_day: "evening",
        weekly_target: 5,
        streak_freezes: 1,
        is_grooming: 0,
        description: "Phone-free evening wind-down reading block",
      },
    ],
    goals: [
      {
        ref: "mind_reading_goal",
        title: "Read 12 high-impact books this year",
        description:
          "Build a consistent reading cadence and capture actionable takeaways.",
        status: "active",
        metric_current: 0,
        metric_target: 12,
        metric_unit: "books",
        milestones: [
          "Finish first book with 3 key takeaways",
          "Build a 7-day daily reading streak",
          "Complete 3 books across 3 pillars",
        ],
      },
    ],
    tasks: [],
    books: [
      {
        title: "Atomic Habits",
        author: "James Clear",
        total_pages: 320,
        cover_color: "#6366f1",
        status: "to_read",
      },
      {
        title: "Deep Work",
        author: "Cal Newport",
        total_pages: 304,
        cover_color: "#06b6d4",
        status: "to_read",
      },
    ],
    wants: [
      {
        title: "Minimalist desk reading lamp",
        category: "lifestyle",
        priority: "medium",
        status: "waiting",
        cooling_off_offset_days: 14,
        why_note: "Warm focused evening light for phone-free reading",
        reward_goal_ref: "mind_reading_goal",
      },
    ],
  },
];

function inspectPackState(
  state: BrowserDbState,
  pack: PackDef
): StarterTemplatePack {
  const habitTitles = new Set(
    state.habits.map((h) => h.title.trim().toLowerCase())
  );
  const goalTitles = new Set(
    state.goals.map((g) => g.title.trim().toLowerCase())
  );
  const taskTitles = new Set(
    state.tasks.map((t) => t.title.trim().toLowerCase())
  );
  const bookKeys = new Set(
    state.books.map(
      (b) => `${b.title.trim().toLowerCase()}::${b.author.trim().toLowerCase()}`
    )
  );
  const wantTitles = new Set(
    state.wants.map((w) => w.title.trim().toLowerCase())
  );

  let existing = 0;
  for (const h of pack.habits) {
    if (habitTitles.has(h.title.trim().toLowerCase())) existing += 1;
  }
  for (const g of pack.goals) {
    if (goalTitles.has(g.title.trim().toLowerCase())) existing += 1;
  }
  for (const t of pack.tasks) {
    if (taskTitles.has(t.title.trim().toLowerCase())) existing += 1;
  }
  for (const b of pack.books) {
    if (
      bookKeys.has(
        `${b.title.trim().toLowerCase()}::${b.author.trim().toLowerCase()}`
      )
    ) {
      existing += 1;
    }
  }
  for (const w of pack.wants) {
    if (wantTitles.has(w.title.trim().toLowerCase())) existing += 1;
  }

  const milestonesCount = pack.goals.reduce(
    (s, g) => s + g.milestones.length,
    0
  );
  const itemsTotal =
    pack.habits.length +
    pack.goals.length +
    pack.tasks.length +
    pack.books.length +
    pack.wants.length;

  return {
    id: pack.id,
    title: pack.title,
    description: pack.description,
    category: pack.category,
    icon: pack.icon,
    pillar_slug: pack.pillar_slug,
    item_counts: {
      habits: pack.habits.length,
      goals: pack.goals.length,
      milestones: milestonesCount,
      tasks: pack.tasks.length,
      books: pack.books.length,
      wants: pack.wants.length,
    },
    preview_items: [
      ...pack.habits.map((h) => h.title),
      ...pack.goals.map((g) => g.title),
      ...pack.tasks.map((t) => t.title),
      ...pack.books.map((b) => b.title),
      ...pack.wants.map((w) => w.title),
    ].slice(0, 6),
    items_total: itemsTotal,
    items_existing: existing,
    is_applied: itemsTotal > 0 && existing >= itemsTotal,
  };
}

function emptyCounts(): TemplateEntityCounts {
  return {
    habits: 0,
    goals: 0,
    milestones: 0,
    tasks: 0,
    books: 0,
    wants: 0,
  };
}

function resolvePillarBySlug(
  state: BrowserDbState,
  slug: string
): number | null {
  const bySlug = state.pillars.find(
    (p) => Boolean(p.is_active) && p.slug === slug
  );
  if (bySlug) return bySlug.id;
  const firstActive = state.pillars.find((p) => Boolean(p.is_active));
  return firstActive?.id ?? null;
}

function validateSnapshotObject(
  payload: unknown
): {
  valid: boolean;
  snapshot: BackupSnapshot | null;
  counts: BackupTableCounts;
  warnings: string[];
  errors: string[];
} {
  const zeroCounts: BackupTableCounts = {
    settings: 0,
    pillars: 0,
    goals: 0,
    milestones: 0,
    tasks: 0,
    habits: 0,
    habit_logs: 0,
    focus_sessions: 0,
    books: 0,
    book_logs: 0,
    wants: 0,
    daily_checkins: 0,
  };

  if (!payload || typeof payload !== "object") {
    return {
      valid: false,
      snapshot: null,
      counts: zeroCounts,
      warnings: [],
      errors: ["Backup JSON must be an object."],
    };
  }

  const obj = payload as Record<string, unknown>;
  const errors: string[] = [];
  const warnings: string[] = [];

  if (obj.app !== undefined && obj.app !== "SOURAI") {
    errors.push(`Unsupported app identifier: ${String(obj.app)}`);
  }
  const schemaVersion =
    typeof obj.schema_version === "number" ? obj.schema_version : 0;
  if (schemaVersion < 1 || schemaVersion > BROWSER_SCHEMA_VERSION) {
    errors.push(`Unsupported schema_version: ${String(obj.schema_version)}`);
  }
  if (!obj.data || typeof obj.data !== "object") {
    errors.push("Missing top-level 'data' object.");
    return {
      valid: false,
      snapshot: null,
      counts: zeroCounts,
      warnings,
      errors,
    };
  }

  const data = obj.data as Record<string, unknown>;
  const counts = { ...zeroCounts };
  for (const table of BACKUP_TABLES) {
    const rows = data[table];
    if (!Array.isArray(rows)) {
      if (table === "settings" || table === "pillars") {
        errors.push(`Missing required table array: data.${table}`);
      } else {
        warnings.push(`Missing optional table data.${table}; defaulting to []`);
      }
      counts[table] = 0;
    } else {
      counts[table] = rows.length;
    }
  }

  return {
    valid: errors.length === 0,
    snapshot: obj as unknown as BackupSnapshot,
    counts,
    warnings,
    errors,
  };
}

export const browserApi = {
  async getHealth(): Promise<HealthStatus> {
    return readBrowserDb(() => ({
      status: "ok",
      app: "SOURAI",
      db_path: "Browser IndexedDB",
      schema_version: BROWSER_SCHEMA_VERSION,
      tables: [...BACKUP_TABLES],
      timestamp: utcNowIso(),
    }));
  },

  async getSettings(): Promise<Settings> {
    return readBrowserDb((state) => toSettings(getActiveSettings(state)));
  },

  async updateSettings(patch: SettingsUpdate): Promise<Settings> {
    return mutateBrowserDb((state) => {
      const s = getActiveSettings(state);
      if (patch.theme !== undefined) s.theme = patch.theme;
      if (patch.accent_color !== undefined) s.accent_color = patch.accent_color;
      if (patch.sidebar_collapsed !== undefined) {
        s.sidebar_collapsed = patch.sidebar_collapsed ? 1 : 0;
      }
      if (patch.office_target_hours !== undefined) {
        s.office_target_hours = Math.max(1, Math.min(16, patch.office_target_hours));
      }
      if (patch.office_work_minutes !== undefined) {
        s.office_work_minutes = Math.max(10, Math.min(120, patch.office_work_minutes));
      }
      if (patch.office_break_minutes !== undefined) {
        s.office_break_minutes = Math.max(1, Math.min(60, patch.office_break_minutes));
      }
      if (patch.office_notifications_enabled !== undefined) {
        s.office_notifications_enabled = patch.office_notifications_enabled ? 1 : 0;
      }
      s.updated_at = utcNowIso();
      return toSettings(s);
    });
  },

  async getPillars(includeInactive = false): Promise<Pillar[]> {
    return readBrowserDb((state) =>
      state.pillars
        .filter((p) => includeInactive || Boolean(p.is_active))
        .sort((a, b) => a.sort_order - b.sort_order || a.id - b.id)
        .map(toPillar)
    );
  },

  async createPillar(payload: PillarCreate): Promise<Pillar> {
    return mutateBrowserDb((state) => {
      const now = utcNowIso();
      const name = payload.name.trim();
      if (!name) throw new ApiError(400, "Pillar name cannot be empty.");
      const baseSlug = slugify(name);
      let slug = baseSlug;
      let suffix = 2;
      while (state.pillars.some((p) => p.slug === slug)) {
        slug = `${baseSlug}-${suffix++}`;
      }
      const row: PillarRow = {
        id: allocId(state, "pillars"),
        name,
        slug,
        color: payload.color || "#6366f1",
        icon: payload.icon ?? "sparkles",
        sort_order: payload.sort_order ?? state.pillars.length + 1,
        is_active: 1,
        created_at: now,
        updated_at: now,
      };
      state.pillars.push(row);
      return toPillar(row);
    });
  },

  async updatePillar(id: number, patch: PillarUpdate): Promise<Pillar> {
    return mutateBrowserDb((state) => {
      const row = state.pillars.find((p) => p.id === id);
      if (!row) throw new ApiError(404, "Pillar not found.");
      if (patch.name !== undefined) row.name = patch.name.trim();
      if (patch.color !== undefined) row.color = patch.color;
      if (patch.icon !== undefined) row.icon = patch.icon;
      if (patch.sort_order !== undefined) row.sort_order = patch.sort_order;
      if (patch.is_active !== undefined) row.is_active = patch.is_active ? 1 : 0;
      row.updated_at = utcNowIso();
      return toPillar(row);
    });
  },

  async deletePillar(id: number): Promise<{ deleted: boolean; id: number }> {
    return mutateBrowserDb((state) => {
      const idx = state.pillars.findIndex((p) => p.id === id);
      if (idx === -1) throw new ApiError(404, "Pillar not found.");
      state.pillars.splice(idx, 1);
      for (const t of state.tasks) if (t.pillar_id === id) t.pillar_id = null;
      for (const g of state.goals) if (g.pillar_id === id) g.pillar_id = null;
      for (const h of state.habits) if (h.pillar_id === id) h.pillar_id = null;
      for (const b of state.books) if (b.pillar_id === id) b.pillar_id = null;
      for (const w of state.wants) if (w.pillar_id === id) w.pillar_id = null;
      return { deleted: true, id };
    });
  },

  async getSuggestions(section: SectionId, date?: string): Promise<SuggestionItem[]> {
    const refDate = date ?? localTodayIso();
    return readBrowserDb((state) => computeSuggestions(state, section, refDate));
  },

  async getCockpit(date?: string): Promise<CockpitData> {
    const refDate = date ?? localTodayIso();
    return readBrowserDb((state) => {
      const tasks = state.tasks
        .map((t) => serializeTask(state, t))
        .sort((a, b) => {
          if (a.is_completed !== b.is_completed) return a.is_completed ? 1 : -1;
          const pDiff = PRIORITY_RANK[b.priority] - PRIORITY_RANK[a.priority];
          if (pDiff !== 0) return pDiff;
          return (a.due_date ?? "9999-12-31").localeCompare(
            b.due_date ?? "9999-12-31"
          );
        });
      const habits = state.habits
        .filter((h) => Boolean(h.is_active))
        .sort((a, b) => a.sort_order - b.sort_order || a.id - b.id)
        .map((h) => serializeHabit(state, h, refDate));
      const habitsSummary = computeHabitsSummary(habits);
      const checkinRow = state.daily_checkins.find(
        (c) => c.checkin_date === refDate
      );
      const officeSummary = computeOfficeSummary(state, refDate);
      const recentSessions = state.focus_sessions
        .filter((s) => s.session_date === refDate)
        .sort((a, b) => b.started_at.localeCompare(a.started_at))
        .slice(0, 10)
        .map((s) => serializeFocusSession(state, s));

      const tasksCompletedToday = tasks.filter(
        (t) => t.is_completed && t.completed_date === refDate
      ).length;
      const tasksOpen = tasks.filter((t) => !t.is_completed).length;
      const completedItems = tasksCompletedToday + habitsSummary.done_today;
      const totalItems = tasksCompletedToday + tasksOpen + habitsSummary.total;
      const focusMinutesToday = state.focus_sessions
        .filter((s) => s.session_date === refDate && s.status === "completed")
        .reduce((sum, s) => sum + s.actual_minutes, 0);
      const sprintsBeatenToday = state.focus_sessions.filter(
        (s) =>
          s.session_date === refDate &&
          s.status === "completed" &&
          Boolean(s.beat_timebox)
      ).length;

      return {
        date: refDate,
        tasks,
        habits,
        habits_summary: habitsSummary,
        checkin: checkinRow ? toCheckin(checkinRow) : null,
        office_summary: officeSummary,
        recent_sessions: recentSessions,
        score: {
          completed_items: completedItems,
          total_items: totalItems,
          score_pct:
            totalItems > 0
              ? Math.round((completedItems / totalItems) * 100)
              : 0,
          tasks_completed_today: tasksCompletedToday,
          tasks_open: tasksOpen,
          habits_completed_today: habitsSummary.done_today,
          habits_total: habitsSummary.total,
          sprints_beaten_today: sprintsBeatenToday,
          focus_minutes_today: focusMinutesToday,
        },
      };
    });
  },

  async getGoals(filters?: GoalStatus | "all" | GoalFilters): Promise<Goal[]> {
    const resolved: GoalFilters =
      typeof filters === "string" ? { status: filters } : (filters ?? {});
    const refDate = resolved.date ?? localTodayIso();
    return readBrowserDb((state) => {
      const q = resolved.q?.trim().toLowerCase() ?? "";
      return state.goals
        .filter((g) => {
          if (resolved.status && resolved.status !== "all" && g.status !== resolved.status) {
            return false;
          }
          if (resolved.pillar_id !== undefined && g.pillar_id !== resolved.pillar_id) {
            return false;
          }
          if (
            resolved.sprint_only &&
            !(g.timebox_minutes !== null && g.timebox_minutes <= 50)
          ) {
            return false;
          }
          if (
            q &&
            !g.title.toLowerCase().includes(q) &&
            !g.description.toLowerCase().includes(q)
          ) {
            return false;
          }
          return true;
        })
        .map((g) => serializeGoal(state, g, refDate));
    });
  },

  async getGoal(id: number, date?: string): Promise<Goal> {
    const refDate = date ?? localTodayIso();
    return readBrowserDb((state) => {
      const row = state.goals.find((g) => g.id === id);
      if (!row) throw new ApiError(404, "Goal not found.");
      return serializeGoal(state, row, refDate);
    });
  },

  async createGoal(payload: GoalCreate): Promise<Goal> {
    return mutateBrowserDb((state) => {
      const now = utcNowIso();
      const refDate = localTodayIso();
      const status = payload.status ?? "active";
      const timebox =
        payload.timebox_minutes !== undefined
          ? payload.timebox_minutes
          : payload.is_sprint_50
            ? 50
            : null;
      const goalRow: GoalRow = {
        id: allocId(state, "goals"),
        title: payload.title.trim(),
        description: payload.description?.trim() ?? "",
        pillar_id: payload.pillar_id ?? null,
        status,
        target_date: payload.target_date ?? null,
        estimated_minutes:
          payload.estimated_minutes ?? (payload.is_sprint_50 ? 60 : null),
        timebox_minutes: timebox,
        beat_timebox: 0,
        progress_override: payload.progress_override ?? null,
        metric_current: payload.metric_current ?? null,
        metric_target: payload.metric_target ?? null,
        metric_unit: payload.metric_unit ?? "",
        completed_at: status === "completed" ? now : null,
        created_at: now,
        updated_at: now,
      };
      state.goals.push(goalRow);
      if (payload.milestones) {
        payload.milestones.forEach((m, idx) => {
          const title = typeof m === "string" ? m : m.title;
          const isCompleted =
            typeof m === "string" ? false : Boolean(m.is_completed);
          state.milestones.push({
            id: allocId(state, "milestones"),
            goal_id: goalRow.id,
            title: title.trim(),
            is_completed: isCompleted ? 1 : 0,
            sort_order: typeof m === "string" ? idx : (m.sort_order ?? idx),
            completed_at: isCompleted ? now : null,
            created_at: now,
            updated_at: now,
          });
        });
      }
      return serializeGoal(state, goalRow, refDate);
    });
  },

  async updateGoal(id: number, patch: GoalUpdate): Promise<Goal> {
    return mutateBrowserDb((state) => {
      const row = state.goals.find((g) => g.id === id);
      if (!row) throw new ApiError(404, "Goal not found.");
      const now = utcNowIso();
      if (patch.title !== undefined) row.title = patch.title.trim();
      if (patch.description !== undefined) row.description = patch.description;
      if (patch.pillar_id !== undefined) row.pillar_id = patch.pillar_id;
      if (patch.status !== undefined) {
        row.status = patch.status;
        row.completed_at =
          patch.status === "completed" ? (row.completed_at ?? now) : null;
      }
      if (patch.target_date !== undefined) row.target_date = patch.target_date;
      if (patch.estimated_minutes !== undefined) {
        row.estimated_minutes = patch.estimated_minutes;
      }
      if (patch.timebox_minutes !== undefined) {
        row.timebox_minutes = patch.timebox_minutes;
      } else if (patch.is_sprint_50 !== undefined) {
        row.timebox_minutes = patch.is_sprint_50 ? 50 : null;
      }
      if (patch.beat_timebox !== undefined) {
        row.beat_timebox = patch.beat_timebox ? 1 : 0;
      }
      if (patch.progress_override !== undefined) {
        row.progress_override = patch.progress_override;
      }
      if (patch.metric_current !== undefined) {
        row.metric_current = patch.metric_current;
      }
      if (patch.metric_target !== undefined) {
        row.metric_target = patch.metric_target;
      }
      if (patch.metric_unit !== undefined) row.metric_unit = patch.metric_unit;
      row.updated_at = now;
      return serializeGoal(state, row, localTodayIso());
    });
  },

  async deleteGoal(id: number): Promise<{ deleted: boolean; id: number }> {
    return mutateBrowserDb((state) => {
      const idx = state.goals.findIndex((g) => g.id === id);
      if (idx === -1) throw new ApiError(404, "Goal not found.");
      state.goals.splice(idx, 1);
      state.milestones = state.milestones.filter((m) => m.goal_id !== id);
      for (const t of state.tasks) if (t.goal_id === id) t.goal_id = null;
      for (const w of state.wants) {
        if (w.reward_goal_id === id) w.reward_goal_id = null;
      }
      for (const s of state.focus_sessions) {
        if (s.goal_id === id) s.goal_id = null;
      }
      return { deleted: true, id };
    });
  },

  async createMilestone(
    goalId: number,
    payload: MilestoneCreate
  ): Promise<{ milestone: Milestone; goal: Goal }> {
    return mutateBrowserDb((state) => {
      const goal = state.goals.find((g) => g.id === goalId);
      if (!goal) throw new ApiError(404, "Goal not found.");
      const now = utcNowIso();
      const completed = Boolean(payload.is_completed);
      const row: MilestoneRow = {
        id: allocId(state, "milestones"),
        goal_id: goalId,
        title: payload.title.trim(),
        is_completed: completed ? 1 : 0,
        sort_order:
          payload.sort_order ??
          state.milestones.filter((m) => m.goal_id === goalId).length,
        completed_at: completed ? now : null,
        created_at: now,
        updated_at: now,
      };
      state.milestones.push(row);
      return {
        milestone: toMilestone(row),
        goal: serializeGoal(state, goal, localTodayIso()),
      };
    });
  },

  async updateMilestone(
    id: number,
    patch: MilestoneUpdate
  ): Promise<{ milestone: Milestone; goal: Goal }> {
    return mutateBrowserDb((state) => {
      const row = state.milestones.find((m) => m.id === id);
      if (!row) throw new ApiError(404, "Milestone not found.");
      const now = utcNowIso();
      if (patch.title !== undefined) row.title = patch.title.trim();
      if (patch.sort_order !== undefined) row.sort_order = patch.sort_order;
      if (patch.is_completed !== undefined) {
        row.is_completed = patch.is_completed ? 1 : 0;
        row.completed_at = patch.is_completed ? now : null;
      }
      row.updated_at = now;
      const goal = state.goals.find((g) => g.id === row.goal_id)!;
      return {
        milestone: toMilestone(row),
        goal: serializeGoal(state, goal, localTodayIso()),
      };
    });
  },

  async toggleMilestone(
    id: number
  ): Promise<{ milestone: Milestone; goal: Goal }> {
    return mutateBrowserDb((state) => {
      const row = state.milestones.find((m) => m.id === id);
      if (!row) throw new ApiError(404, "Milestone not found.");
      const next = !row.is_completed;
      const now = utcNowIso();
      row.is_completed = next ? 1 : 0;
      row.completed_at = next ? now : null;
      row.updated_at = now;
      const goal = state.goals.find((g) => g.id === row.goal_id)!;
      return {
        milestone: toMilestone(row),
        goal: serializeGoal(state, goal, localTodayIso()),
      };
    });
  },

  async deleteMilestone(
    id: number
  ): Promise<{ deleted: boolean; id: number; goal: Goal }> {
    return mutateBrowserDb((state) => {
      const idx = state.milestones.findIndex((m) => m.id === id);
      if (idx === -1) throw new ApiError(404, "Milestone not found.");
      const goalId = state.milestones[idx].goal_id;
      state.milestones.splice(idx, 1);
      const goal = state.goals.find((g) => g.id === goalId)!;
      return {
        deleted: true,
        id,
        goal: serializeGoal(state, goal, localTodayIso()),
      };
    });
  },

  async getBooks(
    filters?: BookFilters,
    date?: string
  ): Promise<{ books: Book[]; summary: BooksSummary }> {
    const refDate = date ?? localTodayIso();
    return readBrowserDb((state) => {
      const q = filters?.q?.trim().toLowerCase() ?? "";
      const allSerialized = state.books.map((b) =>
        serializeBook(state, b, refDate)
      );
      const filtered = allSerialized.filter((b) => {
        if (filters?.status && filters.status !== "all" && b.status !== filters.status) {
          return false;
        }
        if (filters?.pillar_id !== undefined && b.pillar_id !== filters.pillar_id) {
          return false;
        }
        if (
          q &&
          !b.title.toLowerCase().includes(q) &&
          !b.author.toLowerCase().includes(q)
        ) {
          return false;
        }
        return true;
      });
      const ratings = allSerialized
        .map((b) => b.rating)
        .filter((r): r is number => r !== null);
      const summary: BooksSummary = {
        total: allSerialized.length,
        to_read: allSerialized.filter((b) => b.status === "to_read").length,
        reading: allSerialized.filter((b) => b.status === "reading").length,
        completed: allSerialized.filter((b) => b.status === "completed").length,
        paused: allSerialized.filter((b) => b.status === "paused").length,
        pages_read_today: state.book_logs
          .filter((l) => l.log_date === refDate)
          .reduce((s, l) => s + l.pages_read, 0),
        total_pages_read: allSerialized.reduce((s, b) => s + b.current_page, 0),
        avg_rating:
          ratings.length > 0
            ? Math.round(
                (ratings.reduce((a, b) => a + b, 0) / ratings.length) * 10
              ) / 10
            : null,
      };
      return { books: filtered, summary };
    });
  },

  async createBook(payload: BookCreate): Promise<Book> {
    return mutateBrowserDb((state) => {
      const now = utcNowIso();
      const refDate = localTodayIso();
      const totalPages = Math.max(1, payload.total_pages ?? 250);
      const currentPage = Math.max(
        0,
        Math.min(totalPages, payload.current_page ?? 0)
      );
      const status =
        payload.status ?? (currentPage >= totalPages ? "completed" : "to_read");
      const row: BookRow = {
        id: allocId(state, "books"),
        title: payload.title.trim(),
        author: payload.author?.trim() ?? "",
        status,
        total_pages: totalPages,
        current_page: currentPage,
        pillar_id: payload.pillar_id ?? null,
        cover_color: payload.cover_color ?? "#6366f1",
        rating: payload.rating ?? null,
        takeaways: payload.takeaways ?? "",
        started_date:
          payload.started_date ?? (status === "reading" ? refDate : null),
        completed_date:
          payload.completed_date ?? (status === "completed" ? refDate : null),
        created_at: now,
        updated_at: now,
      };
      state.books.push(row);
      return serializeBook(state, row, refDate);
    });
  },

  async updateBook(id: number, patch: BookUpdate): Promise<Book> {
    return mutateBrowserDb((state) => {
      const row = state.books.find((b) => b.id === id);
      if (!row) throw new ApiError(404, "Book not found.");
      const refDate = localTodayIso();
      if (patch.title !== undefined) row.title = patch.title.trim();
      if (patch.author !== undefined) row.author = patch.author.trim();
      if (patch.total_pages !== undefined) {
        row.total_pages = Math.max(1, patch.total_pages);
      }
      if (patch.current_page !== undefined) {
        row.current_page = Math.max(0, Math.min(row.total_pages, patch.current_page));
      }
      if (patch.status !== undefined) {
        row.status = patch.status;
        if (patch.status === "reading" && !row.started_date) {
          row.started_date = refDate;
        }
        if (patch.status === "completed") {
          row.current_page = row.total_pages;
          if (!row.completed_date) row.completed_date = refDate;
        }
      }
      if (patch.pillar_id !== undefined) row.pillar_id = patch.pillar_id;
      if (patch.cover_color !== undefined) row.cover_color = patch.cover_color;
      if (patch.rating !== undefined) row.rating = patch.rating;
      if (patch.takeaways !== undefined) row.takeaways = patch.takeaways;
      if (patch.started_date !== undefined) row.started_date = patch.started_date;
      if (patch.completed_date !== undefined) {
        row.completed_date = patch.completed_date;
      }
      row.updated_at = utcNowIso();
      return serializeBook(state, row, refDate);
    });
  },

  async logBookProgress(
    id: number,
    payload: BookProgressPayload
  ): Promise<{ book: Book; log: BookLog | null }> {
    return mutateBrowserDb((state) => {
      const row = state.books.find((b) => b.id === id);
      if (!row) throw new ApiError(404, "Book not found.");
      const refDate = payload.date ?? localTodayIso();
      const prevPage = row.current_page;
      let nextPage = prevPage;
      if (payload.current_page !== undefined) {
        nextPage = Math.max(0, Math.min(row.total_pages, payload.current_page));
      } else if (payload.delta_pages !== undefined) {
        nextPage = Math.max(
          0,
          Math.min(row.total_pages, prevPage + payload.delta_pages)
        );
      }
      const delta = Math.max(0, nextPage - prevPage);
      row.current_page = nextPage;
      if (nextPage > 0 && row.status === "to_read") {
        row.status = "reading";
        if (!row.started_date) row.started_date = refDate;
      }
      if (nextPage >= row.total_pages) {
        row.status = "completed";
        if (!row.completed_date) row.completed_date = refDate;
      }
      row.updated_at = utcNowIso();

      let createdLog: BookLogRow | null = null;
      if (delta > 0) {
        createdLog = {
          id: allocId(state, "book_logs"),
          book_id: id,
          log_date: refDate,
          pages_read: delta,
          page_after: nextPage,
          note: payload.note ?? "",
          created_at: utcNowIso(),
        };
        state.book_logs.push(createdLog);
      }
      return {
        book: serializeBook(state, row, refDate),
        log: createdLog ? toBookLog(createdLog) : null,
      };
    });
  },

  async deleteBook(id: number): Promise<{ deleted: boolean; id: number }> {
    return mutateBrowserDb((state) => {
      const idx = state.books.findIndex((b) => b.id === id);
      if (idx === -1) throw new ApiError(404, "Book not found.");
      state.books.splice(idx, 1);
      state.book_logs = state.book_logs.filter((l) => l.book_id !== id);
      return { deleted: true, id };
    });
  },

  async getWants(
    filters?: WantFilters,
    date?: string
  ): Promise<{ wants: Want[]; summary: WantsSummary }> {
    const refDate = date ?? localTodayIso();
    return readBrowserDb((state) => {
      const q = filters?.q?.trim().toLowerCase() ?? "";
      const allSerialized = state.wants.map((w) =>
        serializeWant(state, w, refDate)
      );
      const filtered = allSerialized.filter((w) => {
        if (filters?.status && filters.status !== "all" && w.status !== filters.status) {
          return false;
        }
        if (filters?.category && w.category !== filters.category) return false;
        if (
          filters?.priority &&
          filters.priority !== "all" &&
          w.priority !== filters.priority
        ) {
          return false;
        }
        if (filters?.pillar_id !== undefined && w.pillar_id !== filters.pillar_id) {
          return false;
        }
        if (filters?.ready_only && !w.is_ready_to_buy) return false;
        if (
          q &&
          !w.title.toLowerCase().includes(q) &&
          !w.why_note.toLowerCase().includes(q)
        ) {
          return false;
        }
        return true;
      });
      const summary: WantsSummary = {
        total: allSerialized.length,
        waiting: allSerialized.filter((w) => w.status === "waiting").length,
        approved: allSerialized.filter((w) => w.status === "approved").length,
        purchased: allSerialized.filter((w) => w.status === "purchased").length,
        archived: allSerialized.filter((w) => w.status === "archived").length,
        ready_count: allSerialized.filter((w) => w.is_ready_to_buy).length,
        active_estimated_cost: allSerialized
          .filter((w) => w.status === "waiting" || w.status === "approved")
          .reduce((s, w) => s + (w.estimated_cost ?? 0), 0),
        purchased_cost: allSerialized
          .filter((w) => w.status === "purchased")
          .reduce((s, w) => s + (w.estimated_cost ?? 0), 0),
      };
      return { wants: filtered, summary };
    });
  },

  async createWant(payload: WantCreate): Promise<Want> {
    return mutateBrowserDb((state) => {
      const now = utcNowIso();
      const refDate = localTodayIso();
      const row: WantRow = {
        id: allocId(state, "wants"),
        title: payload.title.trim(),
        category: payload.category ?? "general",
        pillar_id: payload.pillar_id ?? null,
        estimated_cost: payload.estimated_cost ?? null,
        currency: payload.currency ?? "USD",
        priority: payload.priority ?? "medium",
        why_note: payload.why_note ?? "",
        cooling_off_date: payload.cooling_off_date ?? addDaysIso(refDate, 14),
        status: payload.status ?? "waiting",
        reward_goal_id: payload.reward_goal_id ?? null,
        purchased_date: payload.purchased_date ?? null,
        created_at: now,
        updated_at: now,
      };
      state.wants.push(row);
      return serializeWant(state, row, refDate);
    });
  },

  async updateWant(id: number, patch: WantUpdate): Promise<Want> {
    return mutateBrowserDb((state) => {
      const row = state.wants.find((w) => w.id === id);
      if (!row) throw new ApiError(404, "Want not found.");
      const refDate = localTodayIso();
      if (patch.title !== undefined) row.title = patch.title.trim();
      if (patch.category !== undefined) row.category = patch.category;
      if (patch.pillar_id !== undefined) row.pillar_id = patch.pillar_id;
      if (patch.estimated_cost !== undefined) {
        row.estimated_cost = patch.estimated_cost;
      }
      if (patch.currency !== undefined) row.currency = patch.currency;
      if (patch.priority !== undefined) row.priority = patch.priority;
      if (patch.why_note !== undefined) row.why_note = patch.why_note;
      if (patch.cooling_off_date !== undefined) {
        row.cooling_off_date = patch.cooling_off_date;
      }
      if (patch.status !== undefined) {
        row.status = patch.status;
        if (patch.status === "purchased" && !row.purchased_date) {
          row.purchased_date = refDate;
        }
      }
      if (patch.reward_goal_id !== undefined) {
        row.reward_goal_id = patch.reward_goal_id;
      }
      if (patch.purchased_date !== undefined) {
        row.purchased_date = patch.purchased_date;
      }
      row.updated_at = utcNowIso();
      return serializeWant(state, row, refDate);
    });
  },

  async deleteWant(id: number): Promise<{ deleted: boolean; id: number }> {
    return mutateBrowserDb((state) => {
      const idx = state.wants.findIndex((w) => w.id === id);
      if (idx === -1) throw new ApiError(404, "Want not found.");
      state.wants.splice(idx, 1);
      return { deleted: true, id };
    });
  },

  async getTasks(filters?: TaskFilters): Promise<Task[]> {
    return readBrowserDb((state) => {
      const q = filters?.q?.trim().toLowerCase() ?? "";
      return state.tasks
        .map((t) => serializeTask(state, t))
        .filter((t) => {
          if (filters?.status === "open" && t.is_completed) return false;
          if (filters?.status === "completed" && !t.is_completed) return false;
          if (filters?.pillar_id !== undefined && t.pillar_id !== filters.pillar_id) {
            return false;
          }
          if (filters?.priority && t.priority !== filters.priority) return false;
          if (filters?.due_date && t.due_date !== filters.due_date) return false;
          if (filters?.sprint_only && !t.is_sprint_50) return false;
          if (
            q &&
            !t.title.toLowerCase().includes(q) &&
            !t.notes.toLowerCase().includes(q)
          ) {
            return false;
          }
          return true;
        });
    });
  },

  async createTask(payload: TaskCreate): Promise<Task> {
    return mutateBrowserDb((state) => {
      const now = utcNowIso();
      const timebox =
        payload.timebox_minutes !== undefined
          ? payload.timebox_minutes
          : payload.is_sprint_50
            ? 50
            : null;
      const row: TaskRow = {
        id: allocId(state, "tasks"),
        title: payload.title.trim(),
        notes: payload.notes ?? "",
        pillar_id: payload.pillar_id ?? null,
        goal_id: payload.goal_id ?? null,
        priority: payload.priority ?? "medium",
        due_date: payload.due_date ?? null,
        scheduled_date: payload.scheduled_date ?? null,
        estimated_minutes:
          payload.estimated_minutes ?? (payload.is_sprint_50 ? 60 : null),
        timebox_minutes: timebox,
        beat_timebox: 0,
        is_completed: 0,
        completed_date: null,
        completed_at: null,
        created_at: now,
        updated_at: now,
      };
      state.tasks.push(row);
      return serializeTask(state, row);
    });
  },

  async updateTask(id: number, patch: TaskUpdate): Promise<Task> {
    return mutateBrowserDb((state) => {
      const row = state.tasks.find((t) => t.id === id);
      if (!row) throw new ApiError(404, "Task not found.");
      const now = utcNowIso();
      const refDate = localTodayIso();
      if (patch.title !== undefined) row.title = patch.title.trim();
      if (patch.notes !== undefined) row.notes = patch.notes;
      if (patch.pillar_id !== undefined) row.pillar_id = patch.pillar_id;
      if (patch.goal_id !== undefined) row.goal_id = patch.goal_id;
      if (patch.priority !== undefined) row.priority = patch.priority;
      if (patch.due_date !== undefined) row.due_date = patch.due_date;
      if (patch.scheduled_date !== undefined) {
        row.scheduled_date = patch.scheduled_date;
      }
      if (patch.estimated_minutes !== undefined) {
        row.estimated_minutes = patch.estimated_minutes;
      }
      if (patch.timebox_minutes !== undefined) {
        row.timebox_minutes = patch.timebox_minutes;
      } else if (patch.is_sprint_50 !== undefined) {
        row.timebox_minutes = patch.is_sprint_50 ? 50 : null;
      }
      if (patch.beat_timebox !== undefined) {
        row.beat_timebox = patch.beat_timebox ? 1 : 0;
      }
      if (patch.is_completed !== undefined) {
        row.is_completed = patch.is_completed ? 1 : 0;
        row.completed_date = patch.is_completed
          ? (patch.completed_date ?? refDate)
          : null;
        row.completed_at = patch.is_completed ? now : null;
      }
      row.updated_at = now;
      return serializeTask(state, row);
    });
  },

  async toggleTask(id: number, date?: string): Promise<Task> {
    return mutateBrowserDb((state) => {
      const row = state.tasks.find((t) => t.id === id);
      if (!row) throw new ApiError(404, "Task not found.");
      const now = utcNowIso();
      const next = !row.is_completed;
      row.is_completed = next ? 1 : 0;
      row.completed_date = next ? (date ?? localTodayIso()) : null;
      row.completed_at = next ? now : null;
      row.updated_at = now;
      return serializeTask(state, row);
    });
  },

  async deleteTask(id: number): Promise<{ deleted: boolean; id: number }> {
    return mutateBrowserDb((state) => {
      const idx = state.tasks.findIndex((t) => t.id === id);
      if (idx === -1) throw new ApiError(404, "Task not found.");
      state.tasks.splice(idx, 1);
      for (const s of state.focus_sessions) {
        if (s.task_id === id) s.task_id = null;
      }
      return { deleted: true, id };
    });
  },

  async getHabits(
    date?: string,
    timeOfDay?: HabitTimeOfDay,
    includeInactive = false
  ): Promise<{
    date: string;
    habits: HabitWithStats[];
    summary: HabitsSummary;
  }> {
    const refDate = date ?? localTodayIso();
    return readBrowserDb((state) => {
      const allActive = state.habits
        .filter((h) => includeInactive || Boolean(h.is_active))
        .sort((a, b) => a.sort_order - b.sort_order || a.id - b.id)
        .map((h) => serializeHabit(state, h, refDate));
      const filtered = timeOfDay
        ? allActive.filter((h) => h.time_of_day === timeOfDay)
        : allActive;
      return {
        date: refDate,
        habits: filtered,
        summary: computeHabitsSummary(allActive),
      };
    });
  },

  async createHabit(payload: HabitCreate): Promise<HabitWithStats> {
    return mutateBrowserDb((state) => {
      const now = utcNowIso();
      const row: HabitRow = {
        id: allocId(state, "habits"),
        title: payload.title.trim(),
        description: payload.description ?? "",
        pillar_id: payload.pillar_id ?? null,
        time_of_day: payload.time_of_day ?? "anytime",
        weekly_target: Math.max(1, Math.min(7, payload.weekly_target ?? 5)),
        streak_freezes: Math.max(0, payload.streak_freezes ?? 1),
        is_grooming: payload.is_grooming ? 1 : 0,
        is_active: payload.is_active === false ? 0 : 1,
        sort_order: payload.sort_order ?? state.habits.length + 1,
        created_at: now,
        updated_at: now,
      };
      state.habits.push(row);
      return serializeHabit(state, row, localTodayIso());
    });
  },

  async updateHabit(id: number, patch: HabitUpdate): Promise<HabitWithStats> {
    return mutateBrowserDb((state) => {
      const row = state.habits.find((h) => h.id === id);
      if (!row) throw new ApiError(404, "Habit not found.");
      if (patch.title !== undefined) row.title = patch.title.trim();
      if (patch.description !== undefined) row.description = patch.description;
      if (patch.pillar_id !== undefined) row.pillar_id = patch.pillar_id;
      if (patch.time_of_day !== undefined) row.time_of_day = patch.time_of_day;
      if (patch.weekly_target !== undefined) {
        row.weekly_target = Math.max(1, Math.min(7, patch.weekly_target));
      }
      if (patch.streak_freezes !== undefined) {
        row.streak_freezes = Math.max(0, patch.streak_freezes);
      }
      if (patch.is_grooming !== undefined) {
        row.is_grooming = patch.is_grooming ? 1 : 0;
      }
      if (patch.is_active !== undefined) row.is_active = patch.is_active ? 1 : 0;
      if (patch.sort_order !== undefined) row.sort_order = patch.sort_order;
      row.updated_at = utcNowIso();
      return serializeHabit(state, row, localTodayIso());
    });
  },

  async deleteHabit(id: number): Promise<{ deleted: boolean; id: number }> {
    return mutateBrowserDb((state) => {
      const idx = state.habits.findIndex((h) => h.id === id);
      if (idx === -1) throw new ApiError(404, "Habit not found.");
      state.habits.splice(idx, 1);
      state.habit_logs = state.habit_logs.filter((l) => l.habit_id !== id);
      return { deleted: true, id };
    });
  },

  async logHabit(
    id: number,
    payload: HabitLogPayload = {}
  ): Promise<HabitWithStats> {
    return mutateBrowserDb((state) => {
      const row = state.habits.find((h) => h.id === id);
      if (!row) throw new ApiError(404, "Habit not found.");
      const logDate = payload.date ?? localTodayIso();
      const existingIdx = state.habit_logs.findIndex(
        (l) => l.habit_id === id && l.log_date === logDate
      );

      if (payload.status === null) {
        if (existingIdx !== -1) state.habit_logs.splice(existingIdx, 1);
      } else if (payload.status === undefined) {
        if (existingIdx !== -1) {
          state.habit_logs.splice(existingIdx, 1);
        } else {
          state.habit_logs.push({
            id: allocId(state, "habit_logs"),
            habit_id: id,
            log_date: logDate,
            status: "completed",
            note: payload.note ?? "",
            created_at: utcNowIso(),
          });
        }
      } else {
        if (existingIdx !== -1) {
          if (state.habit_logs[existingIdx].status === payload.status && payload.toggle !== false) {
            state.habit_logs.splice(existingIdx, 1);
          } else {
            state.habit_logs[existingIdx].status = payload.status;
            if (payload.note !== undefined) {
              state.habit_logs[existingIdx].note = payload.note;
            }
          }
        } else {
          state.habit_logs.push({
            id: allocId(state, "habit_logs"),
            habit_id: id,
            log_date: logDate,
            status: payload.status,
            note: payload.note ?? "",
            created_at: utcNowIso(),
          });
        }
      }
      return serializeHabit(state, row, logDate);
    });
  },

  async getFocusSessions(params?: {
    date?: string;
    mode?: string;
    status?: string;
    limit?: number;
  }): Promise<{ sessions: FocusSession[]; office_summary: OfficeSummary }> {
    const refDate = params?.date ?? localTodayIso();
    return readBrowserDb((state) => {
      const sessions = state.focus_sessions
        .filter((s) => {
          if (params?.date && s.session_date !== params.date) return false;
          if (params?.mode && s.mode !== params.mode) return false;
          if (params?.status && s.status !== params.status) return false;
          return true;
        })
        .sort((a, b) => b.started_at.localeCompare(a.started_at))
        .slice(0, params?.limit ?? 50)
        .map((s) => serializeFocusSession(state, s));

      return {
        sessions,
        office_summary: computeOfficeSummary(state, refDate),
      };
    });
  },

  async createFocusSession(
    payload: FocusSessionCreate
  ): Promise<FocusSessionMutationResult> {
    return mutateBrowserDb((state) => {
      const now = utcNowIso();
      const sessionDate = payload.session_date ?? localTodayIso();
      const mode = payload.mode ?? "pomodoro";
      const isOffice = Boolean(
        payload.is_office_cycle ?? mode === "office_50_10"
      );
      const officeCycleNumber =
        payload.office_cycle_number ??
        (isOffice
          ? state.focus_sessions.filter(
              (s) =>
                s.session_date === sessionDate &&
                Boolean(s.is_office_cycle) &&
                s.status === "completed"
            ).length + 1
          : null);

      const plannedMinutes = payload.planned_minutes ?? (mode === "office_50_10" || mode === "sprint_50" ? 50 : 25);
      const actualSeconds =
        payload.actual_seconds ?? (payload.actual_minutes ?? plannedMinutes) * 60;
      const actualMinutes =
        payload.actual_minutes ?? Math.round(actualSeconds / 60);
      const beatTimebox = Boolean(
        payload.beat_timebox ??
          (mode === "sprint_50" &&
            payload.status === "completed" &&
            actualSeconds <= 50 * 60)
      );

      const row: FocusSessionRow = {
        id: allocId(state, "focus_sessions"),
        mode,
        label: payload.label ?? "",
        task_id: payload.task_id ?? null,
        goal_id: payload.goal_id ?? null,
        planned_minutes: plannedMinutes,
        actual_minutes: actualMinutes,
        actual_seconds: actualSeconds,
        is_office_cycle: isOffice ? 1 : 0,
        office_cycle_number: officeCycleNumber,
        beat_timebox: beatTimebox ? 1 : 0,
        status: payload.status ?? "completed",
        session_date: sessionDate,
        started_at: payload.started_at ?? now,
        ended_at: payload.ended_at ?? (payload.status === "active" ? null : now),
        notes: payload.notes ?? "",
        break_minutes: payload.break_minutes ?? (isOffice ? 10 : 5),
      };
      state.focus_sessions.push(row);

      let updatedTask: Task | null = null;
      if (payload.mark_task_completed && row.task_id) {
        const taskRow = state.tasks.find((t) => t.id === row.task_id);
        if (taskRow) {
          taskRow.is_completed = 1;
          taskRow.completed_date = sessionDate;
          taskRow.completed_at = now;
          if (beatTimebox) taskRow.beat_timebox = 1;
          taskRow.updated_at = now;
          updatedTask = serializeTask(state, taskRow);
        }
      }

      let updatedGoal: Goal | null = null;
      if (payload.mark_goal_completed && row.goal_id) {
        const goalRow = state.goals.find((g) => g.id === row.goal_id);
        if (goalRow) {
          goalRow.status = "completed";
          goalRow.completed_at = now;
          if (beatTimebox) goalRow.beat_timebox = 1;
          goalRow.updated_at = now;
          updatedGoal = serializeGoal(state, goalRow, sessionDate);
        }
      }

      return {
        session: serializeFocusSession(state, row),
        office_summary: computeOfficeSummary(state, sessionDate),
        updated_task: updatedTask,
        updated_goal: updatedGoal,
      };
    });
  },

  async updateFocusSession(
    id: number,
    patch: FocusSessionUpdate
  ): Promise<FocusSessionMutationResult> {
    return mutateBrowserDb((state) => {
      const row = state.focus_sessions.find((s) => s.id === id);
      if (!row) throw new ApiError(404, "Focus session not found.");
      const now = utcNowIso();
      if (patch.label !== undefined) row.label = patch.label;
      if (patch.task_id !== undefined) row.task_id = patch.task_id;
      if (patch.goal_id !== undefined) row.goal_id = patch.goal_id;
      if (patch.planned_minutes !== undefined) {
        row.planned_minutes = patch.planned_minutes;
      }
      if (patch.actual_minutes !== undefined) {
        row.actual_minutes = patch.actual_minutes;
      }
      if (patch.actual_seconds !== undefined) {
        row.actual_seconds = patch.actual_seconds;
      }
      if (patch.beat_timebox !== undefined) {
        row.beat_timebox = patch.beat_timebox ? 1 : 0;
      }
      if (patch.status !== undefined) row.status = patch.status;
      if (patch.notes !== undefined) row.notes = patch.notes;
      if (patch.break_minutes !== undefined) {
        row.break_minutes = patch.break_minutes;
      }
      if (patch.ended_at !== undefined) row.ended_at = patch.ended_at;

      let updatedTask: Task | null = null;
      if (patch.mark_task_completed && row.task_id) {
        const t = state.tasks.find((x) => x.id === row.task_id);
        if (t) {
          t.is_completed = 1;
          t.completed_date = row.session_date;
          t.completed_at = now;
          if (row.beat_timebox) t.beat_timebox = 1;
          t.updated_at = now;
          updatedTask = serializeTask(state, t);
        }
      }

      let updatedGoal: Goal | null = null;
      if (patch.mark_goal_completed && row.goal_id) {
        const g = state.goals.find((x) => x.id === row.goal_id);
        if (g) {
          g.status = "completed";
          g.completed_at = now;
          if (row.beat_timebox) g.beat_timebox = 1;
          g.updated_at = now;
          updatedGoal = serializeGoal(state, g, row.session_date);
        }
      }

      return {
        session: serializeFocusSession(state, row),
        office_summary: computeOfficeSummary(state, row.session_date),
        updated_task: updatedTask,
        updated_goal: updatedGoal,
      };
    });
  },

  async deleteFocusSession(
    id: number
  ): Promise<{ deleted: boolean; id: number }> {
    return mutateBrowserDb((state) => {
      const idx = state.focus_sessions.findIndex((s) => s.id === id);
      if (idx === -1) throw new ApiError(404, "Focus session not found.");
      state.focus_sessions.splice(idx, 1);
      return { deleted: true, id };
    });
  },

  async getOfficeSummary(date?: string): Promise<OfficeSummary> {
    const refDate = date ?? localTodayIso();
    return readBrowserDb((state) => computeOfficeSummary(state, refDate));
  },

  async getCheckin(
    date?: string
  ): Promise<{
    date: string;
    checkin: DailyCheckin | null;
    recent: DailyCheckin[];
  }> {
    const refDate = date ?? localTodayIso();
    return readBrowserDb((state) => {
      const current = state.daily_checkins.find(
        (c) => c.checkin_date === refDate
      );
      const recent = [...state.daily_checkins]
        .sort((a, b) => b.checkin_date.localeCompare(a.checkin_date))
        .slice(0, 7)
        .map(toCheckin);
      return {
        date: refDate,
        checkin: current ? toCheckin(current) : null,
        recent,
      };
    });
  },

  async upsertCheckin(
    date: string,
    payload: DailyCheckinUpsert
  ): Promise<DailyCheckin> {
    return mutateBrowserDb((state) => {
      const now = utcNowIso();
      let row = state.daily_checkins.find((c) => c.checkin_date === date);
      if (row) {
        if (payload.mood_score !== undefined) row.mood_score = payload.mood_score;
        if (payload.energy_score !== undefined) {
          row.energy_score = payload.energy_score;
        }
        if (payload.reflection !== undefined) row.reflection = payload.reflection;
        row.updated_at = now;
      } else {
        row = {
          id: allocId(state, "daily_checkins"),
          checkin_date: date,
          mood_score: payload.mood_score ?? 3,
          energy_score: payload.energy_score ?? 3,
          reflection: payload.reflection ?? "",
          created_at: now,
          updated_at: now,
        };
        state.daily_checkins.push(row);
      }
      return toCheckin(row);
    });
  },

  async getAnalytics<R extends AnalyticsRange>(
    range: R,
    date?: string
  ): Promise<AnalyticsResponseByRange[R]> {
    const refDate = date && isValidIsoDate(date) ? date : localTodayIso();
    return readBrowserDb((state) => {
      if (range === "daily") {
        return computeDailyAnalytics(
          state,
          refDate
        ) as AnalyticsResponseByRange[R];
      }
      if (range === "weekly") {
        return computeWeeklyAnalytics(
          state,
          refDate
        ) as AnalyticsResponseByRange[R];
      }
      if (range === "monthly") {
        return computeMonthlyAnalytics(
          state,
          refDate
        ) as AnalyticsResponseByRange[R];
      }
      return computeYearlyAnalytics(
        state,
        refDate
      ) as AnalyticsResponseByRange[R];
    });
  },

  async exportBackup(): Promise<{
    snapshot: BackupSnapshot;
    filename: string;
  }> {
    return readBrowserDb((state) => {
      const now = utcNowIso();
      const data = {} as Record<
        BackupTableName,
        Array<Record<string, unknown>>
      >;
      const counts = {} as BackupTableCounts;
      for (const table of BACKUP_TABLES) {
        const rows = JSON.parse(
          JSON.stringify(state[table])
        ) as Array<Record<string, unknown>>;
        data[table] = rows;
        counts[table] = rows.length;
      }
      const snapshot: BackupSnapshot = {
        app: "SOURAI",
        schema_version: BROWSER_SCHEMA_VERSION,
        exported_at: now,
        counts,
        data,
      };
      return {
        snapshot,
        filename: `sourai-backup-${localTodayIso()}.json`,
      };
    });
  },

  async validateBackup(payload: unknown): Promise<BackupValidationResult> {
    const res = validateSnapshotObject(payload);
    return {
      valid: res.valid,
      dry_run: true,
      mode: "replace",
      schema_version: res.snapshot?.schema_version,
      exported_at: res.snapshot?.exported_at ?? null,
      counts: res.counts,
      warnings: res.warnings,
      errors: res.errors,
      message: res.valid
        ? "Backup snapshot is valid and ready to restore."
        : res.errors[0] ?? "Invalid backup payload.",
    };
  },

  async importBackup(payload: unknown): Promise<BackupImportResult> {
    const res = validateSnapshotObject(payload);
    if (!res.valid || !res.snapshot) {
      throw new ApiError(
        400,
        res.errors[0] ?? "Invalid backup payload.",
        "invalid_backup"
      );
    }
    return mutateBrowserDb((state) => {
      const fresh = createInitialBrowserDbState();
      const incoming = res.snapshot!.data;
      let totalRows = 0;

      const stateTables = state as unknown as Record<
        BackupTableName,
        Array<Record<string, unknown>>
      >;
      for (const table of BACKUP_TABLES) {
        const rawRows = Array.isArray(incoming[table]) ? incoming[table] : [];
        stateTables[table] =
          rawRows.length > 0
            ? (JSON.parse(JSON.stringify(rawRows)) as Array<
                Record<string, unknown>
              >)
            : table === "settings"
              ? (JSON.parse(JSON.stringify(fresh.settings)) as Array<
                  Record<string, unknown>
                >)
              : [];
        totalRows += stateTables[table].length;
      }
      recomputeNextIds(state);

      return {
        valid: true,
        dry_run: false,
        restored: true,
        mode: "replace",
        schema_version: res.snapshot!.schema_version,
        current_schema_version: BROWSER_SCHEMA_VERSION,
        exported_at: res.snapshot!.exported_at ?? null,
        counts: res.counts,
        total_rows: totalRows,
        warnings: res.warnings,
        restored_at: utcNowIso(),
      };
    });
  },

  async getTemplates(date?: string): Promise<TemplatesListResponse> {
    const refDate = date ?? localTodayIso();
    return readBrowserDb((state) => {
      const packs = STARTER_PACK_DEFS.map((p) => inspectPackState(state, p));
      return {
        date: refDate,
        packs,
        total_packs: packs.length,
        applied_packs: packs.filter((p) => p.is_applied).length,
      };
    });
  },

  async applyTemplates(
    payload: TemplateApplyPayload
  ): Promise<TemplateApplyResult> {
    const refDate = payload.date ?? localTodayIso();
    return mutateBrowserDb((state) => {
      const now = utcNowIso();
      let selected: PackDef[];
      if (payload.apply_all) {
        selected = STARTER_PACK_DEFS;
      } else if (payload.pack_ids && payload.pack_ids.length > 0) {
        selected = STARTER_PACK_DEFS.filter((p) =>
          payload.pack_ids!.includes(p.id)
        );
      } else if (payload.pack_id) {
        selected = STARTER_PACK_DEFS.filter((p) => p.id === payload.pack_id);
      } else {
        selected = STARTER_PACK_DEFS;
      }

      const created = emptyCounts();
      const skipped = emptyCounts();
      const appliedPackIds: string[] = [];

      for (const pack of selected) {
        appliedPackIds.push(pack.id);
        const defaultPillarId = resolvePillarBySlug(state, pack.pillar_slug);
        const goalRefMap = new Map<string, number>();

        for (const g of pack.goals) {
          const existing = state.goals.find(
            (x) => x.title.trim().toLowerCase() === g.title.trim().toLowerCase()
          );
          if (existing) {
            goalRefMap.set(g.ref, existing.id);
            skipped.goals += 1;
            continue;
          }
          const goalRow: GoalRow = {
            id: allocId(state, "goals"),
            title: g.title,
            description: g.description,
            pillar_id: defaultPillarId,
            status: g.status,
            target_date:
              g.target_date_offset_days !== undefined
                ? addDaysIso(refDate, g.target_date_offset_days)
                : null,
            estimated_minutes: g.estimated_minutes ?? null,
            timebox_minutes: g.timebox_minutes ?? null,
            beat_timebox: 0,
            progress_override: null,
            metric_current: g.metric_current ?? null,
            metric_target: g.metric_target ?? null,
            metric_unit: g.metric_unit ?? "",
            completed_at: null,
            created_at: now,
            updated_at: now,
          };
          state.goals.push(goalRow);
          goalRefMap.set(g.ref, goalRow.id);
          created.goals += 1;

          g.milestones.forEach((mTitle, idx) => {
            state.milestones.push({
              id: allocId(state, "milestones"),
              goal_id: goalRow.id,
              title: mTitle,
              is_completed: 0,
              sort_order: idx,
              completed_at: null,
              created_at: now,
              updated_at: now,
            });
            created.milestones += 1;
          });
        }

        for (const h of pack.habits) {
          const exists = state.habits.some(
            (x) => x.title.trim().toLowerCase() === h.title.trim().toLowerCase()
          );
          if (exists) {
            skipped.habits += 1;
            continue;
          }
          const hPillar = h.pillar_slug
            ? resolvePillarBySlug(state, h.pillar_slug)
            : defaultPillarId;
          state.habits.push({
            id: allocId(state, "habits"),
            title: h.title,
            description: h.description,
            pillar_id: hPillar,
            time_of_day: h.time_of_day,
            weekly_target: h.weekly_target,
            streak_freezes: h.streak_freezes,
            is_grooming: h.is_grooming,
            is_active: 1,
            sort_order: state.habits.length + 1,
            created_at: now,
            updated_at: now,
          });
          created.habits += 1;
        }

        for (const t of pack.tasks) {
          const exists = state.tasks.some(
            (x) => x.title.trim().toLowerCase() === t.title.trim().toLowerCase()
          );
          if (exists) {
            skipped.tasks += 1;
            continue;
          }
          state.tasks.push({
            id: allocId(state, "tasks"),
            title: t.title,
            notes: t.notes ?? "",
            pillar_id: defaultPillarId,
            goal_id: t.goal_ref ? (goalRefMap.get(t.goal_ref) ?? null) : null,
            priority: t.priority,
            due_date:
              t.due_offset_days !== undefined
                ? addDaysIso(refDate, t.due_offset_days)
                : null,
            scheduled_date:
              t.scheduled_offset_days !== undefined
                ? addDaysIso(refDate, t.scheduled_offset_days)
                : null,
            estimated_minutes: t.estimated_minutes ?? null,
            timebox_minutes: t.timebox_minutes ?? null,
            beat_timebox: 0,
            is_completed: 0,
            completed_date: null,
            completed_at: null,
            created_at: now,
            updated_at: now,
          });
          created.tasks += 1;
        }

        for (const b of pack.books) {
          const exists = state.books.some(
            (x) =>
              x.title.trim().toLowerCase() === b.title.trim().toLowerCase() &&
              x.author.trim().toLowerCase() === b.author.trim().toLowerCase()
          );
          if (exists) {
            skipped.books += 1;
            continue;
          }
          state.books.push({
            id: allocId(state, "books"),
            title: b.title,
            author: b.author,
            status: b.status,
            total_pages: b.total_pages,
            current_page: 0,
            pillar_id: defaultPillarId,
            cover_color: b.cover_color,
            rating: null,
            takeaways: "",
            started_date: null,
            completed_date: null,
            created_at: now,
            updated_at: now,
          });
          created.books += 1;
        }

        for (const w of pack.wants) {
          const exists = state.wants.some(
            (x) => x.title.trim().toLowerCase() === w.title.trim().toLowerCase()
          );
          if (exists) {
            skipped.wants += 1;
            continue;
          }
          state.wants.push({
            id: allocId(state, "wants"),
            title: w.title,
            category: w.category,
            pillar_id: defaultPillarId,
            estimated_cost: null,
            currency: "USD",
            priority: w.priority,
            why_note: w.why_note,
            cooling_off_date: addDaysIso(refDate, w.cooling_off_offset_days),
            status: w.status,
            reward_goal_id: w.reward_goal_ref
              ? (goalRefMap.get(w.reward_goal_ref) ?? null)
              : null,
            purchased_date: null,
            created_at: now,
            updated_at: now,
          });
          created.wants += 1;
        }
      }

      const packs = STARTER_PACK_DEFS.map((p) => inspectPackState(state, p));
      const createdTotal =
        created.habits +
        created.goals +
        created.milestones +
        created.tasks +
        created.books +
        created.wants;
      const skippedTotal =
        skipped.habits +
        skipped.goals +
        skipped.milestones +
        skipped.tasks +
        skipped.books +
        skipped.wants;

      return {
        date: refDate,
        applied_pack_ids: appliedPackIds,
        created,
        skipped,
        created_total: createdTotal,
        skipped_total: skippedTotal,
        packs,
      };
    });
  },
};
