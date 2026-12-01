import assert from "node:assert/strict"
import { test } from "node:test"
import { budgetLabel, fetchBudget, gauge, gaugeLevel, parseBudget, spentLabel } from "./budget.ts"

const WIRE = {
  vibe_budget: {
    usage_percentage: 42.5,
    initial_budget: 300,
    currency: "EUR",
    reset_at: "2026-11-01T00:00:00Z",
    payg_enabled: false,
  },
  api_budget: { usage_percentage: 3, initial_budget: 50, currency: "EUR" },
}

test("parseBudget reads the Vibe budget and ignores the rest", () => {
  assert.deepEqual(parseBudget(WIRE), { usedPercentage: 42.5, paygEnabled: false })
})

test("parseBudget reads PAYG", () => {
  assert.deepEqual(parseBudget({ vibe_budget: { usage_percentage: 0, payg_enabled: true } }), {
    usedPercentage: 0,
    paygEnabled: true,
  })
})

test("parseBudget reads null when there is no Vibe budget", () => {
  assert.equal(parseBudget({}), null)
  assert.equal(parseBudget({ api_budget: { usage_percentage: 3 } }), null)
  assert.equal(parseBudget({ vibe_budget: null }), null)
  assert.equal(parseBudget(null), null)
})

test("parseBudget reads null for a non-numeric usage percentage", () => {
  assert.equal(parseBudget({ vibe_budget: { usage_percentage: "42.5" } }), null)
  assert.equal(parseBudget({ vibe_budget: { usage_percentage: Number.NaN } }), null)
  assert.equal(parseBudget({ vibe_budget: {} }), null)
})

test("parseBudget clamps a negative usage percentage", () => {
  assert.deepEqual(parseBudget({ vibe_budget: { usage_percentage: -5 } }), {
    usedPercentage: 0,
    paygEnabled: false,
  })
})

test("fetchBudget sends the key as a bearer token", async () => {
  let seen: { url: string; headers: Record<string, string> } | undefined
  const doFetch = (async (url: unknown, init?: RequestInit) => {
    seen = { url: String(url), headers: init?.headers as Record<string, string> }
    return new Response(JSON.stringify(WIRE), { status: 200 })
  }) as typeof fetch
  const snapshot = await fetchBudget("secret", doFetch)
  assert.deepEqual(snapshot, { usedPercentage: 42.5, paygEnabled: false })
  assert.equal(seen?.url, "https://api.mistral.ai/v1/billing/budget")
  assert.equal(seen?.headers.authorization, "Bearer secret")
})

test("fetchBudget reads null on a non-2xx response", async () => {
  const doFetch = (async () => new Response("forbidden", { status: 403 })) as typeof fetch
  assert.equal(await fetchBudget("secret", doFetch), null)
})

test("fetchBudget reads null when the request fails", async () => {
  const doFetch = (async () => {
    throw new Error("offline")
  }) as typeof fetch
  assert.equal(await fetchBudget("secret", doFetch), null)
})

test("gauge renders a six-cell, eighth-precise track", () => {
  assert.equal(gauge(0), " ".repeat(6))
  assert.equal(gauge(42.5), "██▌   ")
  assert.equal(gauge(40), "██▍   ")
  assert.equal(gauge(100), "█".repeat(6))
  assert.equal(gauge(0, 1), " ")
  assert.equal(gauge(50, 1), "▌")
})

test("gaugeLevel rises one cell through the eighths", () => {
  assert.equal(gaugeLevel(0), " ")
  assert.equal(gaugeLevel(10), "▁")
  assert.equal(gaugeLevel(50), "▄")
  assert.equal(gaugeLevel(100), "█")
})

test("spentLabel floors, so 100% always means the allowance is spent", () => {
  assert.equal(spentLabel(42.5), "42%")
  assert.equal(spentLabel(0), "0%")
  assert.equal(spentLabel(130), "130%")
})

test("budgetLabel renders the Vibe CLI's usage gauge", () => {
  assert.equal(budgetLabel({ usedPercentage: 42.5, paygEnabled: false }), "usage ██▌    42%")
  assert.equal(budgetLabel({ usedPercentage: 40, paygEnabled: false }), "usage ██▍    40%")
  assert.equal(budgetLabel({ usedPercentage: 0, paygEnabled: false }), `usage ${" ".repeat(6)} 0%`)
  assert.equal(budgetLabel({ usedPercentage: 100, paygEnabled: false }), "usage ██████ 100%")
  assert.equal(budgetLabel({ usedPercentage: 130, paygEnabled: true }), "usage ██████ 130% · PAYG")
  assert.equal(budgetLabel({ usedPercentage: 130, paygEnabled: false }), "usage ██████ 130%")
})
