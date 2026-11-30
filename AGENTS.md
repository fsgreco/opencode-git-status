# AGENTS.md
<!-- markdownlint-disable MD033 MD032 MD022 MD012 -->

## Scope
This repo is a single TUI plugin, no server logic.

## Source of truth
- Entry: `plugin/tui.tsx` via `package.json` `exports["./tui"]` and `opencode.json`.
- Config: `plugin/config.ts` reads `~/.config/opencode/git-status.json` then env.
- Location and VCS from `ctx.data.location` and `ctx.data.location.vcs.info`.

## Rules
- Do not spawn `git` outside `GitBadge` render path (keep 2s cache) or explicit user-triggered dialogs (`plugin/dialogs.tsx`).
- Keep TUI slot id `git-status.tui`, handle all `tuiPosition` values.
- Use `<b>` inside `<text>` for bold, never `bold` prop on `<text>` alone.
- Use `ctx.theme` tokens, no hardcoded colors except cache fallbacks.

## Verification
- Test visually in bare worktrees vs normal branch vs non-git.
- Check no `fatal: not a git repository` leaks to prompt area.
- `tuiPosition` top/middle/queue/bottom must not duplicate headers.

## Change process
Update `plugin/tui.tsx` and `plugin/config.ts` together, bump `package.json` version, keep `examples/git-status.json.example` in sync.
