"use client";

import { dateStrToDate } from "@/lib/dates";
import { HabitWithLogs, restorableStreak } from "@/lib/habits";

// Shown only when a recently missed check-in broke a streak: one tap marks
// the named day(s) as done. Undo by clearing them in the habit's history.
export default function RestoreStreak({
  habit,
  today,
  onSet,
  className = "",
}: {
  habit: HabitWithLogs;
  today: string;
  onSet: (habit: HabitWithLogs, date: string, count: number) => void;
  className?: string;
}) {
  const restore = habit.archived ? null : restorableStreak(habit, today);
  if (!restore) return null;

  const days = restore.dates
    .map((d) => dateStrToDate(d).toLocaleDateString(undefined, { weekday: "short", day: "numeric", month: "short" }))
    .join(" · ");

  return (
    <div
      className={`flex items-center gap-3 rounded-2xl bg-amber-50 px-3 py-2 ring-1 ring-amber-500/20 dark:bg-amber-500/10 crimson:bg-crimson-raised crimson:ring-crimson-border ${className}`}
    >
      <p className="min-w-0 flex-1 text-xs text-amber-900 dark:text-amber-200 crimson:text-crimson-text-secondary">
        <span className="block font-semibold">Forgot to check in?</span>
        <span className="block">Marks {days} as done</span>
      </p>
      <button
        type="button"
        onClick={() => restore.dates.forEach((date) => onSet(habit, date, habit.target))}
        aria-label={`Restore ${restore.streak}-day streak for ${habit.name}. Marks ${days} as done.`}
        className="shrink-0 rounded-full bg-amber-500 px-3 py-2 text-xs font-semibold text-zinc-950 shadow-sm transition hover:bg-amber-400 active:scale-95"
      >
        🔥 Restore {restore.streak}-day streak
      </button>
    </div>
  );
}
