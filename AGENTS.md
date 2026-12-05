# TMM Patente — Project & Token-Efficiency Rules

- **Stack:** Expo 58, React Native 0.88.1, TypeScript, React Navigation (`native-stack`, `bottom-tabs`).
- **Structure:** Entry is `App.tsx`; application code lives under `src/`. Docs are in `docs/`.
- **Ignore these directories/files** when searching or listing: `src - Copy/`, `node_modules/`, `.expo/`, `android/`, `Screens.zip`.
- **Token efficiency:**
  - Search only inside `src/` and `App.tsx` first; do not read whole large files—use `StartLine`/`EndLine` for the specific component/function.
  - Do not spawn subagents for routine searches, edits, or builds; work directly in the main turn.
  - Do not call `engine-framework` MCP tools in this project (this is an Expo/RN app, not EngineFramework).
  - Keep explanations concise and verify TypeScript/Expo changes with targeted checks (`npx tsc --noEmit` when needed).
- **Session continuity:** Use `HANDOFF.md` at the repo root. When asked to update handoff, keep it under 25 lines (Current Focus, Recently Completed, Next Steps, Notes). When starting from a handoff, read `HANDOFF.md` first.
