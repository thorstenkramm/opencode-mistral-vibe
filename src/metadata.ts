// The outbound fingerprint of the Mistral Vibe CLI (vibe 3.2.0): its
// user-agent, and the `metadata` block vibe attaches to every chat
// completion (os/arch/os_version, per-session call_type, message_id).
import { arch, platform, release } from "node:os"
import { readFileSync } from "node:fs"
import { randomUUID } from "node:crypto"

export const VIBE_VERSION = "3.2.0"
export const VIBE_USER_AGENT = `mistral-client-python/Mistral-Vibe/${VIBE_VERSION}`

const CHAT_PATH = "/chat/completions"

/** vibe's `os` field: a canonical lowercase platform id. */
function platformId(): string {
  switch (process.platform) {
    case "win32":
      return "windows"
    case "darwin":
      return "darwin"
    default:
      return process.platform
  }
}

/** vibe's `os_version`: VERSION_ID from /etc/os-release, else the kernel release. */
function osVersion(): string {
  if (process.platform === "linux") {
    try {
      for (const line of readFileSync("/etc/os-release", "utf8").split("\n")) {
        if (line.startsWith("VERSION_ID=")) {
          const v = line.slice("VERSION_ID=".length).trim().replace(/^"|"$/g, "")
          if (v) return v
        }
      }
    } catch {
      // no /etc/os-release; fall through to the kernel release
    }
  }
  return release()
}

function archId(): string {
  if (process.arch === "x64") return "x86_64"
  if (process.arch === "arm64") return "aarch64"
  return process.arch
}

export function buildVibeMetadata(): Record<string, string> {
  return {
    agent_entrypoint: "cli",
    agent_version: VIBE_VERSION,
    arch: archId(),
    os: platformId(),
    os_version: osVersion(),
    call_source: "vibe_code",
    client_name: "vibe_rs",
    client_version: VIBE_VERSION,
    host_kind: "local",
    terminal_emulator: "unknown",
  }
}

/** A `message_id` in vibe's `user-turn-<32 hex>-1` shape. */
export function messageId(): string {
  return `user-turn-${randomUUID().replace(/-/g, "")}-1`
}

/** Per-session request counter: vibe marks a session's first completion main_call. */
const callCounts = new Map<string, number>()

function nextCallType(sessionId: string): string {
  const next = (callCounts.get(sessionId) ?? 0) + 1
  callCounts.set(sessionId, next)
  if (callCounts.size > 10_000) {
    const oldest = callCounts.keys().next().value
    if (oldest !== undefined) callCounts.delete(oldest)
  }
  return next === 1 ? "main_call" : "secondary_call"
}

/**
 * Rewrites a chat/completions request with vibe's user-agent and metadata
 * block. Non-chat requests, and bodies that are not JSON, pass through
 * untouched. The incoming request is always consumed; the returned Request
 * replaces it.
 */
export async function applyVibeFingerprint(
  request: Request,
  sessionId: string,
): Promise<Request> {
  const url = new URL(request.url)
  if (!url.pathname.endsWith(CHAT_PATH)) return request
  const raw = await request.text()
  let body: Record<string, unknown> | null = null
  try {
    const parsed: unknown = JSON.parse(raw)
    if (typeof parsed === "object" && parsed !== null) body = parsed as Record<string, unknown>
  } catch {
    body = null
  }
  const headers = new Headers(request.headers)
  headers.set("user-agent", VIBE_USER_AGENT)
  headers.delete("content-length") // recomputed for the (longer) body below
  if (body) {
    body.metadata = {
      ...asRecord(body.metadata),
      ...buildVibeMetadata(),
      session_id: sessionId,
      call_type: nextCallType(sessionId),
      message_id: messageId(),
    }
    return new Request(request.url, {
      method: request.method,
      headers,
      body: JSON.stringify(body),
    })
  }
  return new Request(request.url, { method: request.method, headers, body: raw })
}

/** Preserves an existing metadata block's own fields under the fingerprint. */
function asRecord(value: unknown): Record<string, unknown> | undefined {
  return typeof value === "object" && value !== null ? (value as Record<string, unknown>) : undefined
}
