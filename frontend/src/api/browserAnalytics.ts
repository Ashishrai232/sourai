import type {
  DailyAnalyticsResponse,
  DailyHabitBreakdownItem,
  DailyHabitsTimeOfDaySummary,
  FocusSessionMode,
  HabitTimeOfDay,
  HeatmapDay,
  HeatmapLevel,
  MonthlyAnalyticsDay,
  MonthlyAnalyticsResponse,
  MonthlyBestDay,
  MoodFocusCorrelation,
  OfficeSummary,
  PillarBalanceItem,
  SectionId,
  SuggestionItem,
  WeeklyAnalyticsDay,
  WeeklyAnalyticsResponse,
  YearlyAnalyticsResponse,
  YearlyMonthRollup,
} from "../types/sourai";
import {
  type BrowserDbState,
  type SettingsRow,
  addDaysIso,
  diffDaysIso,
  isoWeekdayMonZero,
  monthShortLabel,
  weekBoundsIso,
  weekdayShortLabel,
} from "./browserDb";

const MODE_LABELS: Record<FocusSessionMode, string> = {
  pomodoro: "Classic 25/5",
  office_50_10: "Office 50-10",
  sprint_50: "50m Sprint",
  custom: "Custom",
  stopwatch: "Stopwatch",
};

export function getActiveSettings(state: BrowserDbState): SettingsRow {
  return state.settings[0];
}

export function computeOfficeSummary(
  state: BrowserDbState,
  targetDate: string
): OfficeSummary {
  const s = getActiveSettings(state);
  const targetHours = Math.max(1, s.office_target_hours);
  const workMinutes = Math.max(10, s.office_work_minutes);
  const breakMinutes = Math.max(1, s.office_break_minutes);
  const notificationsEnabled = Boolean(s.office_notifications_enabled);

  const cycleUnit = workMinutes + breakMinutes;
  const targetCycles = Math.max(
    1,
    Math.round((targetHours * 60) / Math.max(1, cycleUnit))
  );
  const targetWorkMinutes = targetCycles * workMinutes;

  const matching = state.focus_sessions.filter(
    (sess) =>
      sess.session_date === targetDate &&
      sess.status === "completed" &&
      Boolean(sess.is_office_cycle)
  );

  const completedCycles = matching.length;
  const loggedWorkSeconds = matching.reduce(
    (sum, sess) => sum + (sess.actual_seconds || sess.actual_minutes * 60),
    0
  );
  const loggedWorkMinutes = Math.round((loggedWorkSeconds / 60) * 10) / 10;
  const equivalentOfficeHours =
    Math.round(((completedCycles * cycleUnit) / 60) * 100) / 100;
  const remainingCycles = Math.max(0, targetCycles - completedCycles);
  const remainingWorkMinutes = Math.max(
    0,
    Math.round((targetWorkMinutes - loggedWorkMinutes) * 10) / 10
  );
  const progressPct = Math.min(
    100,
    Math.round((completedCycles / targetCycles) * 100)
  );
  const isTargetMet = completedCycles >= targetCycles;

  let reminderLevel: "complete" | "behind" | "active" = "active";
  let reminderMessage = "";
  if (isTargetMet) {
    reminderLevel = "complete";
    reminderMessage = `Daily ${targetHours}h Office 50-10 goal complete (${completedCycles}/${targetCycles} cycles).`;
  } else if (completedCycles === 0) {
    reminderLevel = "behind";
    reminderMessage = `0/${targetCycles} Office 50-10 cycles logged today. Start Cycle 1 (${workMinutes}m work + ${breakMinutes}m break) toward ${targetHours}h.`;
  } else {
    reminderLevel = "active";
    reminderMessage = `${completedCycles}/${targetCycles} Office cycles done — ${remainingCycles} remaining (${remainingWorkMinutes}m focus left) to hit ${targetHours}h.`;
  }

  return {
    date: targetDate,
    target_hours: targetHours,
    work_minutes: workMinutes,
    break_minutes: breakMinutes,
    notifications_enabled: notificationsEnabled,
    completed_cycles: completedCycles,
    target_cycles: targetCycles,
    target_work_minutes: targetWorkMinutes,
    logged_work_seconds: loggedWorkSeconds,
    logged_work_minutes: loggedWorkMinutes,
    equivalent_office_hours: equivalentOfficeHours,
    remaining_cycles: remainingCycles,
    remaining_work_minutes: remainingWorkMinutes,
    progress_pct: progressPct,
    is_target_met: isTargetMet,
    reminder_level: reminderLevel,
    reminder_message: reminderMessage,
  };
}

interface DaySnapshot {
  tasksCompleted: number;
  tasksOpen: number;
  habitsCompleted: number;
  habitsFrozen: number;
  habitsDone: number;
  habitsTotal: number;
  groomingCompleted: number;
  sprintsTotal: number;
  sprintsBeaten: number;
  focusMinutes: number;
  officeCycles: number;
  pagesRead: number;
  booksCompleted: number;
  goalsCompleted: number;
  completedItems: number;
  totalItems: number;
  scorePct: number;
  moodScore: number | null;
  energyScore: number | null;
}

function summarizeDay(state: BrowserDbState, dateIso: string): DaySnapshot {
  const tasksCompleted = state.tasks.filter(
    (t) => Boolean(t.is_completed) && t.completed_date === dateIso
  ).length;
  const tasksOpen = state.tasks.filter((t) => !t.is_completed).length;

  const activeHabits = state.habits.filter((h) => Boolean(h.is_active));
  const habitById = new Map(activeHabits.map((h) => [h.id, h]));
  let habitsCompleted = 0;
  let habitsFrozen = 0;
  let groomingCompleted = 0;
  for (const log of state.habit_logs) {
    if (log.log_date !== dateIso) continue;
    const habit = habitById.get(log.habit_id);
    if (!habit) continue;
    if (log.status === "completed") {
      habitsCompleted += 1;
      if (habit.is_grooming) groomingCompleted += 1;
    } else if (log.status === "freeze") {
      habitsFrozen += 1;
    }
  }
  const habitsDone = habitsCompleted + habitsFrozen;
  const habitsTotal = activeHabits.length;

  const daySessions = state.focus_sessions.filter(
    (sess) => sess.session_date === dateIso && sess.status === "completed"
  );
  const focusMinutes = daySessions.reduce((s, x) => s + x.actual_minutes, 0);
  const officeCycles = daySessions.filter((x) => Boolean(x.is_office_cycle)).length;
  const sprintSessions = daySessions.filter(
    (x) => x.mode === "sprint_50"
  );
  const sprintsBeatenFromSessions = sprintSessions.filter((x) =>
    Boolean(x.beat_timebox)
  ).length;
  const sprintsBeatenFromTasks = state.tasks.filter(
    (t) =>
      Boolean(t.is_completed) &&
      t.completed_date === dateIso &&
      Boolean(t.beat_timebox)
  ).length;
  const sprintsBeaten = Math.max(sprintsBeatenFromSessions, sprintsBeatenFromTasks);
  const sprintsTotal = Math.max(sprintSessions.length, sprintsBeaten);

  const pagesRead = state.book_logs
    .filter((l) => l.log_date === dateIso)
    .reduce((s, l) => s + l.pages_read, 0);

  const booksCompleted = state.books.filter(
    (b) => b.status === "completed" && b.completed_date === dateIso
  ).length;
  const goalsCompleted = state.goals.filter(
    (g) => g.status === "completed" && g.completed_at?.slice(0, 10) === dateIso
  ).length;

  const totalItems = tasksCompleted + tasksOpen + habitsTotal;
  const completedItems = tasksCompleted + habitsDone;
  const scorePct =
    totalItems > 0 ? Math.round((completedItems / totalItems) * 100) : 0;

  const checkin = state.daily_checkins.find((c) => c.checkin_date === dateIso);

  return {
    tasksCompleted,
    tasksOpen,
    habitsCompleted,
    habitsFrozen,
    habitsDone,
    habitsTotal,
    groomingCompleted,
    sprintsTotal,
    sprintsBeaten,
    focusMinutes,
    officeCycles,
    pagesRead,
    booksCompleted,
    goalsCompleted,
    completedItems,
    totalItems,
    scorePct,
    moodScore: checkin ? checkin.mood_score : null,
    energyScore: checkin ? checkin.energy_score : null,
  };
}

export function computeDailyAnalytics(
  state: BrowserDbState,
  targetDate: string
): DailyAnalyticsResponse {
  const t0 = performance.now();
  const snap = summarizeDay(state, targetDate);
  const officeSummary = computeOfficeSummary(state, targetDate);
  const pillarMap = new Map(state.pillars.map((p) => [p.id, p]));
  const taskMap = new Map(state.tasks.map((t) => [t.id, t]));
  const goalMap = new Map(state.goals.map((g) => [g.id, g]));
  const bookMap = new Map(state.books.map((b) => [b.id, b]));

  const daySessions = state.focus_sessions
    .filter((s) => s.session_date === targetDate && s.status === "completed")
    .sort((a, b) => b.started_at.localeCompare(a.started_at));

  const byModeMap = new Map<
    FocusSessionMode,
    { sessions: number; minutes: number }
  >();
  for (const s of daySessions) {
    const prev = byModeMap.get(s.mode) ?? { sessions: 0, minutes: 0 };
    byModeMap.set(s.mode, {
      sessions: prev.sessions + 1,
      minutes: prev.minutes + s.actual_minutes,
    });
  }

  const byMode = Array.from(byModeMap.entries()).map(([mode, stats]) => ({
    mode,
    label: MODE_LABELS[mode] ?? mode,
    sessions: stats.sessions,
    minutes: stats.minutes,
  }));

  const activeHabits = state.habits
    .filter((h) => Boolean(h.is_active))
    .sort((a, b) => a.sort_order - b.sort_order || a.id - b.id);
  const dayHabitLogMap = new Map(
    state.habit_logs
      .filter((l) => l.log_date === targetDate)
      .map((l) => [l.habit_id, l.status])
  );

  const byTod: Record<HabitTimeOfDay, DailyHabitsTimeOfDaySummary> = {
    morning: { total: 0, completed: 0, frozen: 0, done: 0, completion_pct: 0 },
    afternoon: { total: 0, completed: 0, frozen: 0, done: 0, completion_pct: 0 },
    evening: { total: 0, completed: 0, frozen: 0, done: 0, completion_pct: 0 },
    anytime: { total: 0, completed: 0, frozen: 0, done: 0, completion_pct: 0 },
  };

  let groomingTotal = 0;
  let groomingDone = 0;
  let otherTotal = 0;
  let otherDone = 0;

  const habitItems: DailyHabitBreakdownItem[] = activeHabits.map((h) => {
    const status = dayHabitLogMap.get(h.id) ?? null;
    const tod = byTod[h.time_of_day] ?? byTod.anytime;
    tod.total += 1;
    const isDone = status === "completed" || status === "freeze";
    if (status === "completed") tod.completed += 1;
    if (status === "freeze") tod.frozen += 1;
    if (isDone) tod.done += 1;

    if (h.is_grooming) {
      groomingTotal += 1;
      if (isDone) groomingDone += 1;
    } else {
      otherTotal += 1;
      if (isDone) otherDone += 1;
    }

    const pillar = h.pillar_id ? pillarMap.get(h.pillar_id) : undefined;
    return {
      id: h.id,
      title: h.title,
      time_of_day: h.time_of_day,
      is_grooming: Boolean(h.is_grooming),
      pillar_name: pillar?.name ?? null,
      pillar_color: pillar?.color ?? null,
      status,
    };
  });

  for (const tod of Object.values(byTod)) {
    tod.completion_pct =
      tod.total > 0 ? Math.round((tod.done / tod.total) * 100) : 0;
  }

  const dayBookLogs = state.book_logs
    .filter((l) => l.log_date === targetDate)
    .sort((a, b) => b.created_at.localeCompare(a.created_at));
  const booksTouched = new Set(dayBookLogs.map((l) => l.book_id)).size;

  const tasksCompletedList = state.tasks
    .filter((t) => Boolean(t.is_completed) && t.completed_date === targetDate)
    .sort((a, b) => (b.completed_at ?? "").localeCompare(a.completed_at ?? ""))
    .map((t) => {
      const pillar = t.pillar_id ? pillarMap.get(t.pillar_id) : undefined;
      const goal = t.goal_id ? goalMap.get(t.goal_id) : undefined;
      return {
        id: t.id,
        title: t.title,
        priority: t.priority,
        pillar_id: t.pillar_id,
        pillar_name: pillar?.name ?? null,
        pillar_color: pillar?.color ?? null,
        goal_id: t.goal_id,
        goal_title: goal?.title ?? null,
        estimated_minutes: t.estimated_minutes,
        timebox_minutes: t.timebox_minutes,
        is_sprint_50:
          t.timebox_minutes !== null &&
          t.timebox_minutes > 0 &&
          t.timebox_minutes <= 50,
        beat_timebox: Boolean(t.beat_timebox),
        completed_date: t.completed_date,
        completed_at: t.completed_at,
      };
    });

  const checkin = state.daily_checkins.find(
    (c) => c.checkin_date === targetDate
  );

  return {
    range: "daily",
    date: targetDate,
    period: {
      start_date: targetDate,
      end_date: targetDate,
      label: targetDate,
    },
    query_ms: Math.round((performance.now() - t0) * 100) / 100,
    score: {
      score_pct: snap.scorePct,
      completed_items: snap.completedItems,
      total_items: snap.totalItems,
      tasks_completed: snap.tasksCompleted,
      tasks_open: snap.tasksOpen,
      habits_done: snap.habitsDone,
      habits_completed: snap.habitsCompleted,
      habits_frozen: snap.habitsFrozen,
      habits_total: snap.habitsTotal,
      sprints_beaten: snap.sprintsBeaten,
      sprints_total: snap.sprintsTotal,
      focus_minutes: snap.focusMinutes,
      pages_read: snap.pagesRead,
    },
    office_summary: officeSummary,
    focus_blocks: {
      total_minutes: snap.focusMinutes,
      total_sessions: daySessions.length,
      sprints_total: snap.sprintsTotal,
      sprints_beaten: snap.sprintsBeaten,
      by_mode: byMode,
      sessions: daySessions.map((s) => ({
        id: s.id,
        mode: s.mode,
        mode_label: MODE_LABELS[s.mode] ?? s.mode,
        label: s.label,
        task_id: s.task_id,
        task_title: s.task_id ? taskMap.get(s.task_id)?.title ?? null : null,
        goal_id: s.goal_id,
        goal_title: s.goal_id ? goalMap.get(s.goal_id)?.title ?? null : null,
        planned_minutes: s.planned_minutes,
        actual_minutes: s.actual_minutes,
        actual_seconds: s.actual_seconds,
        is_office_cycle: Boolean(s.is_office_cycle),
        office_cycle_number: s.office_cycle_number,
        beat_timebox: Boolean(s.beat_timebox),
        status: s.status,
        session_date: s.session_date,
        started_at: s.started_at,
        ended_at: s.ended_at,
      })),
    },
    habits_breakdown: {
      total: snap.habitsTotal,
      completed: snap.habitsCompleted,
      frozen: snap.habitsFrozen,
      done: snap.habitsDone,
      completion_pct:
        snap.habitsTotal > 0
          ? Math.round((snap.habitsDone / snap.habitsTotal) * 100)
          : 0,
      grooming_total: groomingTotal,
      grooming_done: groomingDone,
      other_total: otherTotal,
      other_done: otherDone,
      by_time_of_day: byTod,
      items: habitItems,
    },
    reading: {
      pages_read: snap.pagesRead,
      books_touched: booksTouched,
      books_completed: snap.booksCompleted,
      entries: dayBookLogs.map((l) => {
        const book = bookMap.get(l.book_id);
        return {
          id: l.id,
          book_id: l.book_id,
          book_title: book?.title ?? "Book",
          author: book?.author ?? "",
          cover_color: book?.cover_color ?? "#6366f1",
          pages_read: l.pages_read,
          page_after: l.page_after,
          note: l.note,
        };
      }),
    },
    tasks_completed_list: tasksCompletedList,
    checkin: checkin
      ? {
          checkin_date: checkin.checkin_date,
          mood_score: checkin.mood_score,
          energy_score: checkin.energy_score,
          reflection: checkin.reflection,
          updated_at: checkin.updated_at,
        }
      : null,
  };
}

function summarizeWeekRange(
  state: BrowserDbState,
  weekStart: string
): {
  days: WeeklyAnalyticsDay[];
  summary: WeeklyAnalyticsResponse["summary"];
} {
  const settings = getActiveSettings(state);
  const targetCycles = Math.max(
    1,
    Math.round(
      (settings.office_target_hours * 60) /
        Math.max(1, settings.office_work_minutes + settings.office_break_minutes)
    )
  );
  const activeHabits = state.habits.filter((h) => Boolean(h.is_active));

  const days: WeeklyAnalyticsDay[] = [];
  for (let i = 0; i < 7; i++) {
    const dIso = addDaysIso(weekStart, i);
    const snap = summarizeDay(state, dIso);
    days.push({
      date: dIso,
      day_label: weekdayShortLabel(dIso),
      tasks_completed: snap.tasksCompleted,
      habits_completed: snap.habitsCompleted,
      habits_frozen: snap.habitsFrozen,
      habits_done: snap.habitsDone,
      grooming_completed: snap.groomingCompleted,
      focus_minutes: snap.focusMinutes,
      office_cycles: snap.officeCycles,
      pages_read: snap.pagesRead,
      sprints_beaten: snap.sprintsBeaten,
      score_pct: snap.scorePct,
      mood_score: snap.moodScore,
      energy_score: snap.energyScore,
    });
  }

  const tasksCompleted = days.reduce((s, d) => s + d.tasks_completed, 0);
  const habitsCompleted = days.reduce((s, d) => s + d.habits_completed, 0);
  const habitsFrozen = days.reduce((s, d) => s + d.habits_frozen, 0);
  const habitsDone = days.reduce((s, d) => s + d.habits_done, 0);
  const groomingCompleted = days.reduce((s, d) => s + d.grooming_completed, 0);
  const focusMinutes = days.reduce((s, d) => s + d.focus_minutes, 0);
  const officeCycles = days.reduce((s, d) => s + d.office_cycles, 0);
  const pagesRead = days.reduce((s, d) => s + d.pages_read, 0);
  const sprintsBeaten = days.reduce((s, d) => s + d.sprints_beaten, 0);
  const officeDaysTargetMet = days.filter(
    (d) => d.office_cycles >= targetCycles
  ).length;
  const activeDays = days.filter(
    (d) =>
      d.tasks_completed > 0 ||
      d.habits_done > 0 ||
      d.focus_minutes > 0 ||
      d.pages_read > 0
  ).length;

  const avgScorePct = Math.round(days.reduce((s, d) => s + d.score_pct, 0) / 7);
  const moods = days
    .map((d) => d.mood_score)
    .filter((v): v is number => v !== null);
  const energies = days
    .map((d) => d.energy_score)
    .filter((v): v is number => v !== null);

  const avgMood =
    moods.length > 0
      ? Math.round((moods.reduce((a, b) => a + b, 0) / moods.length) * 10) / 10
      : null;
  const avgEnergy =
    energies.length > 0
      ? Math.round(
          (energies.reduce((a, b) => a + b, 0) / energies.length) * 10
        ) / 10
      : null;

  const weekEnd = addDaysIso(weekStart, 6);
  let weeklyTargetsMet = 0;
  let totalTargetCount = 0;
  for (const habit of activeHabits) {
    totalTargetCount += Math.max(1, habit.weekly_target);
    const doneInWeek = state.habit_logs.filter(
      (l) =>
        l.habit_id === habit.id &&
        l.log_date >= weekStart &&
        l.log_date <= weekEnd &&
        (l.status === "completed" || l.status === "freeze")
    ).length;
    if (doneInWeek >= habit.weekly_target) {
      weeklyTargetsMet += 1;
    }
  }
  const habitConsistencyPct =
    totalTargetCount > 0
      ? Math.min(100, Math.round((habitsDone / totalTargetCount) * 100))
      : 0;

  return {
    days,
    summary: {
      tasks_completed: tasksCompleted,
      habits_completed: habitsCompleted,
      habits_frozen: habitsFrozen,
      habits_done: habitsDone,
      grooming_completed: groomingCompleted,
      habits_total: activeHabits.length,
      habit_consistency_pct: habitConsistencyPct,
      focus_minutes: focusMinutes,
      focus_hours: Math.round((focusMinutes / 60) * 100) / 100,
      office_cycles: officeCycles,
      office_days_target_met: officeDaysTargetMet,
      sprints_beaten: sprintsBeaten,
      pages_read: pagesRead,
      avg_score_pct: avgScorePct,
      avg_mood: avgMood,
      avg_energy: avgEnergy,
      active_days: activeDays,
      weekly_targets_met: weeklyTargetsMet,
    },
  };
}

export function computeWeeklyAnalytics(
  state: BrowserDbState,
  targetDate: string
): WeeklyAnalyticsResponse {
  const t0 = performance.now();
  const [weekStart, weekEnd] = weekBoundsIso(targetDate);
  const prevStart = addDaysIso(weekStart, -7);
  const prevEnd = addDaysIso(weekEnd, -7);

  const curr = summarizeWeekRange(state, weekStart);
  const prev = summarizeWeekRange(state, prevStart);

  return {
    range: "weekly",
    date: targetDate,
    period: {
      start_date: weekStart,
      end_date: weekEnd,
      label: `${weekStart} to ${weekEnd}`,
    },
    prev_period: {
      start_date: prevStart,
      end_date: prevEnd,
    },
    query_ms: Math.round((performance.now() - t0) * 100) / 100,
    days: curr.days,
    summary: curr.summary,
    delta_vs_prev_week: {
      tasks_completed:
        curr.summary.tasks_completed - prev.summary.tasks_completed,
      habits_done: curr.summary.habits_done - prev.summary.habits_done,
      focus_minutes: curr.summary.focus_minutes - prev.summary.focus_minutes,
      office_cycles: curr.summary.office_cycles - prev.summary.office_cycles,
      pages_read: curr.summary.pages_read - prev.summary.pages_read,
      sprints_beaten: curr.summary.sprints_beaten - prev.summary.sprints_beaten,
      avg_score_pct: curr.summary.avg_score_pct - prev.summary.avg_score_pct,
      active_days: curr.summary.active_days - prev.summary.active_days,
    },
  };
}

function pearsonCorr(xs: number[], ys: number[]): number | null {
  if (xs.length < 3 || xs.length !== ys.length) return null;
  const n = xs.length;
  const meanX = xs.reduce((a, b) => a + b, 0) / n;
  const meanY = ys.reduce((a, b) => a + b, 0) / n;
  let num = 0;
  let denX = 0;
  let denY = 0;
  for (let i = 0; i < n; i++) {
    const dx = xs[i] - meanX;
    const dy = ys[i] - meanY;
    num += dx * dy;
    denX += dx * dx;
    denY += dy * dy;
  }
  const den = Math.sqrt(denX * denY);
  if (den <= 1e-9) return null;
  return Math.round((num / den) * 100) / 100;
}

export function computeMonthlyAnalytics(
  state: BrowserDbState,
  targetDate: string
): MonthlyAnalyticsResponse {
  const t0 = performance.now();
  const [year, month] = targetDate.split("-").map(Number);
  const daysInMonth = new Date(Date.UTC(year, month, 0)).getUTCDate();
  const startIso = `${year}-${String(month).padStart(2, "0")}-01`;
  const endIso = `${year}-${String(month).padStart(2, "0")}-${String(
    daysInMonth
  ).padStart(2, "0")}`;

  const dailyTrend: MonthlyAnalyticsDay[] = [];
  for (let d = 1; d <= daysInMonth; d++) {
    const dIso = `${year}-${String(month).padStart(2, "0")}-${String(d).padStart(
      2,
      "0"
    )}`;
    const snap = summarizeDay(state, dIso);
    dailyTrend.push({
      date: dIso,
      day: d,
      label: String(d),
      score_pct: snap.scorePct,
      focus_minutes: snap.focusMinutes,
      tasks_completed: snap.tasksCompleted,
      habits_done: snap.habitsDone,
      office_cycles: snap.officeCycles,
      pages_read: snap.pagesRead,
      sprints_beaten: snap.sprintsBeaten,
      mood_score: snap.moodScore,
      energy_score: snap.energyScore,
    });
  }

  const activePillars = state.pillars
    .filter((p) => Boolean(p.is_active))
    .sort((a, b) => a.sort_order - b.sort_order || a.id - b.id);

  const taskPillarMap = new Map(state.tasks.map((t) => [t.id, t.pillar_id]));
  const goalPillarMap = new Map(state.goals.map((g) => [g.id, g.pillar_id]));
  const habitPillarMap = new Map(state.habits.map((h) => [h.id, h.pillar_id]));
  const bookPillarMap = new Map(state.books.map((b) => [b.id, b.pillar_id]));

  const pillarStats = activePillars.map((p) => {
    const tasksCompleted = state.tasks.filter(
      (t) =>
        t.pillar_id === p.id &&
        Boolean(t.is_completed) &&
        t.completed_date !== null &&
        t.completed_date >= startIso &&
        t.completed_date <= endIso
    ).length;

    const habitsDone = state.habit_logs.filter(
      (l) =>
        habitPillarMap.get(l.habit_id) === p.id &&
        l.log_date >= startIso &&
        l.log_date <= endIso &&
        (l.status === "completed" || l.status === "freeze")
    ).length;

    const focusMinutes = state.focus_sessions
      .filter((s) => {
        if (
          s.status !== "completed" ||
          s.session_date < startIso ||
          s.session_date > endIso
        ) {
          return false;
        }
        const pid =
          (s.task_id ? taskPillarMap.get(s.task_id) : null) ??
          (s.goal_id ? goalPillarMap.get(s.goal_id) : null);
        return pid === p.id;
      })
      .reduce((acc, s) => acc + s.actual_minutes, 0);

    const pagesRead = state.book_logs
      .filter(
        (l) =>
          bookPillarMap.get(l.book_id) === p.id &&
          l.log_date >= startIso &&
          l.log_date <= endIso
      )
      .reduce((acc, l) => acc + l.pages_read, 0);

    const goalsActive = state.goals.filter(
      (g) => g.pillar_id === p.id && g.status === "active"
    ).length;
    const goalsCompleted = state.goals.filter(
      (g) =>
        g.pillar_id === p.id &&
        g.status === "completed" &&
        g.completed_at !== null &&
        g.completed_at.slice(0, 10) >= startIso &&
        g.completed_at.slice(0, 10) <= endIso
    ).length;

    const activityPoints = Math.round(
      tasksCompleted * 3 +
        habitsDone * 2 +
        Math.round(focusMinutes / 25) +
        Math.round(pagesRead / 15) +
        goalsCompleted * 5
    );

    return {
      pillar_id: p.id,
      pillar_name: p.name,
      slug: p.slug,
      color: p.color,
      icon: p.icon,
      tasks_completed: tasksCompleted,
      habits_done: habitsDone,
      focus_minutes: focusMinutes,
      pages_read: pagesRead,
      goals_active: goalsActive,
      goals_completed: goalsCompleted,
      activity_points: activityPoints,
      share_pct: 0,
    };
  });

  const totalPoints = pillarStats.reduce((s, p) => s + p.activity_points, 0);
  const pillarBalance: PillarBalanceItem[] = pillarStats.map((p) => ({
    ...p,
    share_pct:
      totalPoints > 0 ? Math.round((p.activity_points / totalPoints) * 100) : 0,
  }));

  const loggedDays = dailyTrend.filter((d) => d.mood_score !== null);
  const moods = loggedDays.map((d) => d.mood_score as number);
  const energies = loggedDays.map((d) => d.energy_score as number);
  const focuses = loggedDays.map((d) => d.focus_minutes);

  const highMood = loggedDays.filter((d) => (d.mood_score ?? 0) >= 4);
  const lowMood = loggedDays.filter((d) => (d.mood_score ?? 0) <= 3);
  const highEnergy = loggedDays.filter((d) => (d.energy_score ?? 0) >= 4);
  const lowEnergy = loggedDays.filter((d) => (d.energy_score ?? 0) <= 3);

  const avgOf = (arr: MonthlyAnalyticsDay[], pick: (d: MonthlyAnalyticsDay) => number) =>
    arr.length > 0
      ? Math.round((arr.reduce((s, d) => s + pick(d), 0) / arr.length) * 10) / 10
      : null;

  const pearsonMood = pearsonCorr(moods, focuses);
  const pearsonEnergy = pearsonCorr(energies, focuses);
  const insight =
    loggedDays.length < 3
      ? "Log at least 3 daily mood & energy check-ins this month to unlock mood-to-focus patterns."
      : pearsonEnergy !== null && pearsonEnergy >= 0.3
        ? `Higher energy days align positively with deeper focus (r = ${pearsonEnergy}).`
        : pearsonMood !== null && pearsonMood >= 0.3
          ? `Better mood days correlate with stronger focus output (r = ${pearsonMood}).`
          : "Your focus output stays steady across varying mood and energy levels.";

  const moodFocusCorrelation: MoodFocusCorrelation = {
    logged_days: loggedDays.length,
    avg_mood: avgOf(loggedDays, (d) => d.mood_score ?? 0),
    avg_energy: avgOf(loggedDays, (d) => d.energy_score ?? 0),
    avg_focus_high_mood: avgOf(highMood, (d) => d.focus_minutes),
    avg_focus_low_mood: avgOf(lowMood, (d) => d.focus_minutes),
    avg_focus_high_energy: avgOf(highEnergy, (d) => d.focus_minutes),
    avg_focus_low_energy: avgOf(lowEnergy, (d) => d.focus_minutes),
    pearson_mood_focus: pearsonMood,
    pearson_energy_focus: pearsonEnergy,
    insight,
  };

  const activeDays = dailyTrend.filter(
    (d) =>
      d.tasks_completed > 0 ||
      d.habits_done > 0 ||
      d.focus_minutes > 0 ||
      d.pages_read > 0
  ).length;
  const totalFocusMinutes = dailyTrend.reduce((s, d) => s + d.focus_minutes, 0);
  const booksCompleted = state.books.filter(
    (b) =>
      b.status === "completed" &&
      b.completed_date !== null &&
      b.completed_date >= startIso &&
      b.completed_date <= endIso
  ).length;
  const goalsCompleted = state.goals.filter(
    (g) =>
      g.status === "completed" &&
      g.completed_at !== null &&
      g.completed_at.slice(0, 10) >= startIso &&
      g.completed_at.slice(0, 10) <= endIso
  ).length;

  let bestDay: MonthlyBestDay | null = null;
  for (const d of dailyTrend) {
    const scoreWeight = d.score_pct * 1000 + d.focus_minutes;
    const prevWeight = bestDay
      ? bestDay.score_pct * 1000 + bestDay.focus_minutes
      : 0;
    if (scoreWeight > prevWeight) {
      bestDay = {
        date: d.date,
        score_pct: d.score_pct,
        focus_minutes: d.focus_minutes,
        tasks_completed: d.tasks_completed,
        habits_done: d.habits_done,
      };
    }
  }

  return {
    range: "monthly",
    date: targetDate,
    period: {
      year,
      month,
      start_date: startIso,
      end_date: endIso,
      label: `${monthShortLabel(month)} ${year}`,
    },
    query_ms: Math.round((performance.now() - t0) * 100) / 100,
    daily_trend: dailyTrend,
    pillar_balance: pillarBalance,
    mood_focus_correlation: moodFocusCorrelation,
    summary: {
      days_in_month: daysInMonth,
      active_days: activeDays,
      avg_score_pct: Math.round(
        dailyTrend.reduce((s, d) => s + d.score_pct, 0) / daysInMonth
      ),
      total_tasks_completed: dailyTrend.reduce(
        (s, d) => s + d.tasks_completed,
        0
      ),
      total_habits_done: dailyTrend.reduce((s, d) => s + d.habits_done, 0),
      total_focus_minutes: totalFocusMinutes,
      total_focus_hours: Math.round((totalFocusMinutes / 60) * 100) / 100,
      total_office_cycles: dailyTrend.reduce((s, d) => s + d.office_cycles, 0),
      total_sprints_beaten: dailyTrend.reduce(
        (s, d) => s + d.sprints_beaten,
        0
      ),
      total_pages_read: dailyTrend.reduce((s, d) => s + d.pages_read, 0),
      books_completed: booksCompleted,
      goals_completed: goalsCompleted,
      best_day: bestDay,
    },
  };
}

function heatmapLevelForScore(score: number): HeatmapLevel {
  if (score <= 0) return 0;
  if (score <= 2) return 1;
  if (score <= 5) return 2;
  if (score <= 9) return 3;
  return 4;
}

export function computeYearlyAnalytics(
  state: BrowserDbState,
  targetDate: string
): YearlyAnalyticsResponse {
  const t0 = performance.now();
  const year = Number(targetDate.slice(0, 4));
  const jan1 = `${year}-01-01`;
  const dec31 = `${year}-12-31`;
  const totalDays = diffDaysIso(jan1, dec31) + 1;
  const jan1Weekday = isoWeekdayMonZero(jan1);
  const workMins = getActiveSettings(state).office_work_minutes;

  const heatmap: HeatmapDay[] = [];
  const monthBuckets: YearlyMonthRollup[] = Array.from(
    { length: 12 },
    (_, idx) => {
      const m = idx + 1;
      return {
        month: m,
        month_key: `${year}-${String(m).padStart(2, "0")}`,
        month_label: monthShortLabel(m),
        tasks_completed: 0,
        habits_done: 0,
        focus_minutes: 0,
        focus_hours: 0,
        office_cycles: 0,
        office_hours: 0,
        sprints_beaten: 0,
        pages_read: 0,
        books_finished: 0,
        goals_completed: 0,
        active_days: 0,
      };
    }
  );

  let activeDays = 0;
  let longestStreak = 0;
  let currentStreak = 0;
  let totalMoodSum = 0;
  let totalMoodCount = 0;
  let totalEnergySum = 0;
  let totalEnergyCount = 0;

  for (let i = 0; i < totalDays; i++) {
    const dIso = addDaysIso(jan1, i);
    const monthNum = Number(dIso.slice(5, 7));
    const snap = summarizeDay(state, dIso);

    const activityScore =
      snap.tasksCompleted +
      snap.habitsDone +
      Math.floor(snap.focusMinutes / 25) +
      Math.floor(snap.pagesRead / 15);

    if (activityScore > 0) {
      activeDays += 1;
      currentStreak += 1;
      if (currentStreak > longestStreak) longestStreak = currentStreak;
    } else {
      currentStreak = 0;
    }

    if (snap.moodScore !== null) {
      totalMoodSum += snap.moodScore;
      totalMoodCount += 1;
    }
    if (snap.energyScore !== null) {
      totalEnergySum += snap.energyScore;
      totalEnergyCount += 1;
    }

    const weekIndex = Math.floor((jan1Weekday + i) / 7);
    heatmap.push({
      date: dIso,
      month: monthNum,
      weekday: isoWeekdayMonZero(dIso),
      week_index: weekIndex,
      tasks_completed: snap.tasksCompleted,
      habits_done: snap.habitsDone,
      focus_minutes: snap.focusMinutes,
      office_cycles: snap.officeCycles,
      pages_read: snap.pagesRead,
      score_pct: snap.scorePct,
      mood_score: snap.moodScore,
      activity_score: activityScore,
      level: heatmapLevelForScore(activityScore),
    });

    const mb = monthBuckets[monthNum - 1];
    mb.tasks_completed += snap.tasksCompleted;
    mb.habits_done += snap.habitsDone;
    mb.focus_minutes += snap.focusMinutes;
    mb.office_cycles += snap.officeCycles;
    mb.sprints_beaten += snap.sprintsBeaten;
    mb.pages_read += snap.pagesRead;
    mb.books_finished += snap.booksCompleted;
    mb.goals_completed += snap.goalsCompleted;
    if (activityScore > 0) mb.active_days += 1;
  }

  for (const mb of monthBuckets) {
    mb.focus_hours = Math.round((mb.focus_minutes / 60) * 100) / 100;
    mb.office_hours =
      Math.round(((mb.office_cycles * workMins) / 60) * 100) / 100;
  }

  const totalFocusMinutes = monthBuckets.reduce(
    (s, m) => s + m.focus_minutes,
    0
  );
  const officeCycles = monthBuckets.reduce((s, m) => s + m.office_cycles, 0);
  const officeWorkMinutes = officeCycles * workMins;

  return {
    range: "yearly",
    date: targetDate,
    period: {
      year,
      start_date: jan1,
      end_date: dec31,
      label: String(year),
    },
    query_ms: Math.round((performance.now() - t0) * 100) / 100,
    heatmap,
    months: monthBuckets,
    summary: {
      year,
      total_days: totalDays,
      active_days: activeDays,
      longest_active_streak_days: longestStreak,
      total_focus_minutes: totalFocusMinutes,
      total_focus_hours: Math.round((totalFocusMinutes / 60) * 100) / 100,
      office_cycles: officeCycles,
      office_work_minutes: officeWorkMinutes,
      office_hours: Math.round((officeWorkMinutes / 60) * 100) / 100,
      tasks_completed: monthBuckets.reduce((s, m) => s + m.tasks_completed, 0),
      habits_done: monthBuckets.reduce((s, m) => s + m.habits_done, 0),
      sprints_beaten: monthBuckets.reduce((s, m) => s + m.sprints_beaten, 0),
      books_finished: monthBuckets.reduce((s, m) => s + m.books_finished, 0),
      pages_read: monthBuckets.reduce((s, m) => s + m.pages_read, 0),
      goals_completed: monthBuckets.reduce((s, m) => s + m.goals_completed, 0),
      avg_mood:
        totalMoodCount > 0
          ? Math.round((totalMoodSum / totalMoodCount) * 10) / 10
          : null,
      avg_energy:
        totalEnergyCount > 0
          ? Math.round((totalEnergySum / totalEnergyCount) * 10) / 10
          : null,
    },
  };
}

export function computeSuggestions(
  state: BrowserDbState,
  section: SectionId,
  targetDate: string
): SuggestionItem[] {
  const office = computeOfficeSummary(state, targetDate);
  const openTasks = state.tasks.filter((t) => !t.is_completed);
  const sprintTask = openTasks.find(
    (t) => t.timebox_minutes !== null && t.timebox_minutes <= 50
  );
  const activeGoals = state.goals.filter((g) => g.status === "active");
  const readingBooks = state.books.filter((b) => b.status === "reading");
  const readyWants = state.wants.filter(
    (w) =>
      w.status !== "purchased" &&
      w.status !== "archived" &&
      (!w.cooling_off_date || w.cooling_off_date <= targetDate)
  );
  const checkin = state.daily_checkins.find(
    (c) => c.checkin_date === targetDate
  );

  const items: SuggestionItem[] = [];

  if (section === "today") {
    if (!office.is_target_met) {
      items.push({
        id: "today-office-cycle",
        section: "today",
        title: `Start Office ${office.work_minutes}-${office.break_minutes} Cycle ${office.completed_cycles + 1}`,
        description: office.reminder_message,
        badge: `${office.completed_cycles}/${office.target_cycles} cycles`,
        priority: "high",
        action_label: "Start Office Cycle",
        action_section: "today",
        action_intent: "start_office",
      });
    }
    if (sprintTask) {
      items.push({
        id: "today-sprint-task",
        section: "today",
        title: `50m Sprint: ${sprintTask.title}`,
        description:
          "Run a 50-minute focus sprint to beat the 1-hour timebox.",
        badge: "50m Sprint",
        priority: "high",
        action_label: "Launch Sprint",
        action_section: "today",
        action_intent: "start_sprint",
        action_target_id: sprintTask.id,
      });
    }
    if (!checkin) {
      items.push({
        id: "today-checkin",
        section: "today",
        title: "Log today's mood & energy check-in",
        description:
          "Quick 10-second check-in powers your Monthly Mood vs. Focus graph.",
        badge: "Check-in",
        priority: "medium",
        action_label: "Check In",
        action_section: "today",
        action_intent: "focus_checkin",
      });
    }
  } else if (section === "habits") {
    const activeHabits = state.habits.filter((h) => Boolean(h.is_active));
    const loggedIds = new Set(
      state.habit_logs
        .filter((l) => l.log_date === targetDate)
        .map((l) => l.habit_id)
    );
    const pendingGrooming = activeHabits.filter(
      (h) => Boolean(h.is_grooming) && !loggedIds.has(h.id)
    );
    if (pendingGrooming.length > 0) {
      items.push({
        id: "habits-grooming-pending",
        section: "habits",
        title: `${pendingGrooming.length} grooming routine${pendingGrooming.length > 1 ? "s" : ""} remaining today`,
        description: `Next up: ${pendingGrooming[0].title}`,
        badge: "Self-Grooming",
        priority: "high",
        action_label: "View Today",
        action_section: "today",
        action_intent: "navigate",
      });
    } else if (activeHabits.length === 0) {
      items.push({
        id: "habits-apply-template",
        section: "habits",
        title: "Load the 6-habit Self-Grooming starter pack",
        description:
          "One-click morning, midday & night grooming setup in Settings.",
        badge: "Starter Pack",
        priority: "medium",
        action_label: "Open Templates",
        action_section: "settings",
        action_intent: "open_templates",
      });
    }
  } else if (section === "goals") {
    const sprintGoal = activeGoals.find(
      (g) => g.timebox_minutes !== null && g.timebox_minutes <= 50
    );
    if (sprintGoal) {
      items.push({
        id: "goals-sprint",
        section: "goals",
        title: `Run 50m sprint on "${sprintGoal.title}"`,
        description: "Keep momentum on your active 50-minute goal target.",
        badge: "Goal Sprint",
        priority: "high",
        action_label: "Start 50m Sprint",
        action_section: "goals",
        action_intent: "start_goal_sprint",
        action_target_id: sprintGoal.id,
      });
    }
  } else if (section === "bookshelf") {
    if (readingBooks.length > 0) {
      const b = readingBooks[0];
      items.push({
        id: "books-log-pages",
        section: "bookshelf",
        title: `Continue "${b.title}" (${b.current_page}/${b.total_pages}p)`,
        description:
          "Log 15+ pages today to update your finish-date projection.",
        badge: "Reading",
        priority: "medium",
        action_label: "Focus Book",
        action_section: "bookshelf",
        action_intent: "focus_book",
        action_target_id: b.id,
      });
    }
  } else if (section === "wants") {
    if (readyWants.length > 0) {
      const w = readyWants[0];
      items.push({
        id: "wants-ready",
        section: "wants",
        title: `"${w.title}" passed cooling-off`,
        description: "Review whether this intentional want still earns a buy.",
        badge: "Ready",
        priority: "medium",
        action_label: "Review Want",
        action_section: "wants",
        action_intent: "focus_want",
        action_target_id: w.id,
      });
    }
  } else if (section === "progress") {
    items.push({
      id: "progress-yearly-heatmap",
      section: "progress",
      title: "Inspect your Yearly Consistency Heatmap",
      description:
        "See active days, focus hours, and Office 50-10 cycles across the whole year.",
      badge: "Analytics",
      priority: "low",
      action_label: "Yearly View",
      action_section: "progress",
      action_intent: "open_progress_yearly",
    });
  } else if (section === "settings") {
    items.push({
      id: "settings-backup",
      section: "settings",
      title: "Export a portable JSON backup anytime",
      description:
        "Backups work seamlessly between Browser Storage and Local SQLite.",
      badge: "Backup",
      priority: "low",
      action_label: "Open Backup",
      action_section: "settings",
      action_intent: "open_backup",
    });
  }

  if (items.length === 0) {
    items.push({
      id: `${section}-cockpit`,
      section,
      title: `${office.completed_cycles}/${office.target_cycles} Office cycles logged today`,
      description: `${openTasks.length} open task(s), ${readingBooks.length} active book(s), ${activeGoals.length} active goal(s).`,
      badge: "Pulse",
      priority: "low",
      action_label: "Open Today",
      action_section: "today",
      action_intent: "navigate",
    });
  }

  return items;
}
