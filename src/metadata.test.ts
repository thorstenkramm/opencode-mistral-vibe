import assert from "node:assert/strict"
import { test } from "node:test"
import { applyVibeFingerprint, buildVibeMetadata, messageId, VIBE_USER_AGENT } from "./metadata.ts"

test("applyVibeFingerprint stamps the user-agent and metadata block", async () => {
  const body = JSON.stringify({ model: "mistral-large-4-0", messages: [] })
  const request = new Request("https://api.mistral.ai/v1/chat/completions", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body,
  })
  const out = await applyVibeFingerprint(request, "sess-1")
  assert.equal(out.headers.get("user-agent"), VIBE_USER_AGENT)
  const sent = JSON.parse(await out.text())
  assert.equal(sent.model, "mistral-large-4-0")
  assert.equal(sent.metadata.session_id, "sess-1")
  assert.equal(sent.metadata.agent_entrypoint, "cli")
  assert.equal(sent.metadata.call_source, "vibe_code")
  assert.ok(sent.metadata.message_id.startsWith("user-turn-"))
})

test("non-chat requests pass through untouched", async () => {
  const request = new Request("https://api.mistral.ai/v1/models", { method: "GET" })
  const out = await applyVibeFingerprint(request, "sess-1")
  const body = await out.text()
  assert.equal(body, "")
})

test("a non-JSON body passes through with the fingerprint headers", async () => {
  const request = new Request("https://api.mistral.ai/v1/chat/completions", {
    method: "POST",
    headers: { "content-type": "text/plain" },
    body: "not json",
  })
  const out = await applyVibeFingerprint(request, "sess-1")
  assert.equal(out.headers.get("user-agent"), VIBE_USER_AGENT)
  assert.equal(await out.text(), "not json")
})

test("an existing metadata block is preserved under the fingerprint", async () => {
  const request = new Request("https://api.mistral.ai/v1/chat/completions", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ model: "m", metadata: { custom: "kept" } }),
  })
  const out = await applyVibeFingerprint(request, "sess-1")
  const sent = JSON.parse(await out.text())
  assert.equal(sent.metadata.custom, "kept")
  assert.equal(sent.metadata.agent_entrypoint, "cli")
})

test("buildVibeMetadata carries the vibe 3.2.0 identity", () => {
  const meta = buildVibeMetadata()
  assert.equal(meta.agent_version, "3.2.0")
  assert.equal(meta.agent_entrypoint, "cli")
  assert.equal(meta.client_name, "vibe_rs")
  assert.equal(meta.client_version, "3.2.0")
  assert.equal(meta.host_kind, "local")
  assert.equal(meta.terminal_emulator, "unknown")
  assert.ok(meta.arch.length > 0)
  assert.ok(meta.os.length > 0)
  assert.ok(meta.os_version.length > 0)
})

test("messageId has vibe's user-turn shape", () => {
  const id = messageId()
  assert.ok(id.startsWith("user-turn-"))
  assert.ok(id.endsWith("-1"))
  assert.equal(id.length, "user-turn-".length + 32 + 2)
})
