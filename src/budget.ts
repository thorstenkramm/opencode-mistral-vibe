// The monthly Vibe Code allowance, from the same public billing API the Mistral
// Vibe CLI reads for its footer gauge: GET {api_base}/billing/budget with the
// Mistral API key. Mirrors vibe/app_server/_billing.py: network errors, 403
// (missing see_org_inference_usage), 404 (self-hosted platform) and invalid
// JSON all read as null, and the caller then shows no gauge.

export const BUDGET_URL = "https://api.mistral.ai/v1/billing/budget"
export const BUDGET_TIMEOUT_MS = 3_000

/** The OpenCode provider the Vibe key is used with. Kept here so the TUI part
 * needs no `@opencode/plugin` (server) import; mirrors models.ts. */
export const PROVIDER_ID = "mistral"

/** One budget line of GET /v1/billing/budget. `currency` exists but is unused, like the Vibe CLI. */
export interface BudgetDetail {
  readonly usage_percentage?: unknown
  readonly initial_budget?: unknown
  readonly reset_at?: string | null
  readonly payg_enabled?: boolean | null
}

export interface BudgetResponse {
  readonly vibe_budget?: BudgetDetail | null
  readonly api_budget?: BudgetDetail | null
}

export interface BudgetSnapshot {
  /** Percent of the monthly Vibe Code allowance used; can exceed 100. */
  readonly usedPercentage: number
  /** Whether pay-as-you-go covers usage past 100%. */
  readonly paygEnabled: boolean
}

/** Parses the wire response into a snapshot, or null when there is no Vibe budget. */
export function parseBudget(data: unknown): BudgetSnapshot | null {
  const detail = (data as BudgetResponse | null | undefined)?.vibe_budget
  const used = detail?.usage_percentage
  if (typeof used !== "number" || !Number.isFinite(used)) return null
  return { usedPercentage: Math.max(0, used), paygEnabled: detail?.payg_enabled === true }
}

/** GET /v1/billing/budget with the Mistral key. Network errors and non-2xx all read as null. */
export async function fetchBudget(
  apiKey: string,
  doFetch: typeof fetch = fetch,
): Promise<BudgetSnapshot | null> {
  try {
    const response = await doFetch(BUDGET_URL, {
      headers: { authorization: `Bearer ${apiKey}` },
      signal: AbortSignal.timeout(BUDGET_TIMEOUT_MS),
    })
    if (!response.ok) return null
    return parseBudget(await response.json())
  } catch {
    return null
  }
}

// --- Footer gauge, matching the Vibe CLI's rendering (vibe/cli-rust/src/ui/footer_gauge.rs): ---
// `usage ██▍    40%`, with ` · PAYG` following when usage past 100% is billed.

const BAR_CELLS = 6
const EIGHTHS = ["▏", "▎", "▍", "▌", "▋", "▊", "▉", "█"]
const LEVELS = ["▁", "▂", "▃", "▄", "▅", "▆", "▇", "█"]

/** One step out of `steps`, rounded but never full before 100% nor empty above 0%. */
function fillStep(percent: number, steps: number): number {
  const clamped = Math.min(100, Math.max(0, percent))
  if (steps === 0 || clamped === 0) return 0
  if (clamped >= 100) return steps
  return Math.min(Math.max(Math.round((clamped / 100) * steps), 1), Math.max(1, steps - 1))
}

/** A fill on a track `cells` wide, eighth-cell precise; any use lights a step and only 100% fills it. */
export function gauge(percent: number, cells: number = BAR_CELLS): string {
  const steps = fillStep(percent, cells * 8)
  const full = Math.floor(steps / 8)
  const part = steps % 8
  let text = EIGHTHS[7].repeat(full)
  if (part > 0) text += EIGHTHS[part - 1]
  return text.padEnd(cells, " ")
}

/** One cell rising from the bottom; empty only at 0%. */
export function gaugeLevel(percent: number): string {
  const step = fillStep(percent, 8)
  return step === 0 ? " " : LEVELS[step - 1]
}

/** `40.7 -> "40%"` — floored, so `100%` always means the allowance is spent. */
export function spentLabel(usedPercentage: number): string {
  return `${Math.floor(Math.max(0, usedPercentage))}%`
}

/** Footer text: `usage ██▍    40%`; ` · PAYG` follows when usage past 100% is billed. */
export function budgetLabel(snapshot: BudgetSnapshot): string {
  const used = snapshot.usedPercentage
  const parts = [spentLabel(used), ...(snapshot.paygEnabled ? ["PAYG"] : [])]
  return `usage ${gauge(used)} ${parts.join(" · ")}`
}
