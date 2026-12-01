// OpenCode 2 finds a plugin configured by *path* by the files at its root —
// `<package>/index`, `<package>/tui` — not through package.json exports. This
// file is only the door for that case; the TUI part itself is src/tui.tsx.
export { default } from "./src/tui.tsx"
