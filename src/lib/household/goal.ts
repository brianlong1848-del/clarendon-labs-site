// ─── Goals measured by the investment accounts ───────────────────────────────
//
// Pure, so npm test covers it. "Double our investments" can be reached by
// adding money, by growth, or both; this works out how much each has to do, so
// neither the page nor the advisor has to guess.

export type Goal = { name: string; target_cents: number; by: string | null; measure?: 'investments' | null }
export type GoalPlan = {
  name: string; target_cents: number; by: string; now_cents: number; gap_cents: number; months: number
  /** Added every month to arrive on time, if the money doesn't grow at all / grows 7% a year. */
  monthly_flat_cents: number; monthly_growth_cents: number
  /** Yearly return needed with nothing added. Null when there is nothing invested yet. */
  return_alone_pct: number | null
}
export const GROWTH = 0.07

/** Whole months from `now` to the end of the goal's month (at least 1). Null once that month is over. */
export function monthsLeft(by: string, now: Date): number | null {
  const [y, m] = by.split('-').map(Number)
  const n = (y - now.getUTCFullYear()) * 12 + (m - 1 - now.getUTCMonth())
  return n < 0 ? null : Math.max(1, n)
}

export function goalPlan(goal: Goal, invested_cents: number, now = new Date()): GoalPlan | null {
  if (goal.measure !== 'investments' || !goal.by || !(goal.target_cents > 0)) return null
  const months = monthsLeft(goal.by, now)
  if (months == null) return null
  const gap = Math.max(0, goal.target_cents - invested_cents)
  const i = (1 + GROWTH) ** (1 / 12) - 1
  const grown = invested_cents * (1 + i) ** months
  return {
    name: goal.name, target_cents: goal.target_cents, by: goal.by, now_cents: invested_cents, gap_cents: gap, months,
    monthly_flat_cents: Math.ceil(gap / months),
    monthly_growth_cents: Math.ceil(Math.max(0, goal.target_cents - grown) / (((1 + i) ** months - 1) / i)),
    return_alone_pct: invested_cents > 0 ? (Math.max(1, goal.target_cents / invested_cents) ** (12 / months) - 1) * 100 : null,
  }
}

export const goalPlans = (goals: unknown, invested_cents: number, now = new Date()): GoalPlan[] =>
  (Array.isArray(goals) ? (goals as Goal[]) : []).map((g) => goalPlan(g, invested_cents, now)).filter((p): p is GoalPlan => !!p)
