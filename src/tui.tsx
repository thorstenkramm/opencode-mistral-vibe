/** @jsxImportSource @opentui/solid */
import { Plugin } from "@opencode/plugin/tui"
import { createSignal } from "solid-js"
import { budgetLabel, fetchBudget, PROVIDER_ID, type BudgetSnapshot } from "./budget.ts"
import { createKeyCache, readVibeKey } from "./key.ts"

// How often the footer notices a model switch, and how often the budget is
// refetched. The budget only moves when requests complete, so the turn event
// also triggers a refresh shortly after each turn.
const MODEL_REFRESH_MS = 5_000
const BUDGET_REFRESH_MS = 60_000
const TURN_REFRESH_DELAY_MS = 2_000

export default Plugin.define({
  id: "opencode-mistral-vibe",
  setup(context) {
    const keys = createKeyCache(() => readVibeKey())
    const [budget, setBudget] = createSignal<BudgetSnapshot | null>(null)
    const [active, setActive] = createSignal(
      context.ui.model.current()?.providerID === PROVIDER_ID,
    )

    const refresh = async (): Promise<void> => {
      const vibe = keys.get()
      if (!vibe) return
      setBudget(await fetchBudget(vibe.key))
    }

    const checkModel = () => {
      const was = active()
      const now = context.ui.model.current()?.providerID === PROVIDER_ID
      setActive(now)
      // Switching to a Mistral model may be the first time the budget matters.
      if (now && !was) void refresh()
    }

    void refresh()
    const timers = [
      setInterval(checkModel, MODEL_REFRESH_MS),
      setInterval(() => void refresh(), BUDGET_REFRESH_MS),
    ]

    let pending: ReturnType<typeof setTimeout> | undefined
    const stopTurn = context.data.on("session.execution.succeeded", () => {
      clearTimeout(pending)
      pending = setTimeout(() => {
        checkModel()
        void refresh()
      }, TURN_REFRESH_DELAY_MS)
    })

    const release = context.ui.slot({
      append: "prompt.footer.status",
      render: () => <BudgetGauge active={active} budget={budget} />,
    })

    return () => {
      release()
      stopTurn()
      clearTimeout(pending)
      for (const timer of timers) clearInterval(timer)
    }
  },
})

/** The monthly Vibe usage, in the prompt footer, for Mistral models only. */
function BudgetGauge(props: {
  active: () => boolean
  budget: () => BudgetSnapshot | null
}) {
  return (
    <box flexShrink={0} visible={props.active() && props.budget() !== null}>
      <text>{props.budget() ? budgetLabel(props.budget()!) : ""}</text>
    </box>
  )
}
