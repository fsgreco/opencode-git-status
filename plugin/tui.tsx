import { Plugin, usePlugin } from "@opencode/plugin/tui"
import { Show, createEffect, createMemo, createSignal, onCleanup } from "solid-js"
import { type GitStatusConfig, resolveConfig } from "./config.ts"
import { openGitStatusDialog, openSettingsDialog } from "./dialogs.tsx"
import { DiffStats } from "./diff-stats.tsx"
import {
  EMPTY_STATUS,
  type GitState,
  type GitStatusData,
  type WorktreeInfo,
  fetchGitStatus,
  fetchWorktreeInfo,
  getCachedGitStatus,
  getCachedWorktree,
  invalidateGitStatusCache,
} from "./git.ts"

type PluginTheme = ReturnType<typeof usePlugin>["theme"]

function getStatusColor(state: GitState, theme: PluginTheme): string {
  if (state === "clean") {
    return (
      (theme.text as unknown as { feedback?: { success?: { base?: string } } })?.feedback?.success?.base ??
      (theme as unknown as { success?: string })?.success ??
      "#22c55e"
    )
  }
  if (state === "staged") {
    return (
      (theme.text as unknown as { feedback?: { warning?: { base?: string } } })?.feedback?.warning?.base ??
      "#f97316"
    )
  }
  if (state === "unstaged") return "#eab308"
  return theme.text.muted
}

function slotPlacement(pos: GitStatusConfig["tuiPosition"]) {
  if (pos === "top") return { prepend: "sidebar.content" as const }
  if (pos === "middle") return { append: "sidebar.content" as const }
  return { prepend: "sidebar.footer" as const }
}

function disposeSlot(slot: unknown): void {
  if (typeof slot === "function") (slot as () => void)()
  else if (slot && typeof (slot as { dispose?: unknown }).dispose === "function") {
    ;(slot as { dispose: () => void }).dispose()
  }
}

const POSITIONS: GitStatusConfig["tuiPosition"][] = ["top", "middle", "bottom"]
const REFRESH_DEBOUNCE_MS = 750
const REFRESH_EVENTS = [
  "filesystem.changed",
  "vcs.branch.updated",
  // "session.tool.success", // also fires on read-only tools; keep disabled unless needed
  "session.shell.ended",
  "session.idle",
] as const

function GitBadge(props: { showStats: boolean; refreshTick: number; onOpen: () => void }) {
  const ctx = usePlugin()

  const repo = createMemo(() => {
    const location = ctx.location ?? ctx.data.location.default()
    const vcs = ctx.data.location.vcs.info(location) as { branch?: { current?: string } } | undefined
    const branch = vcs?.branch?.current ?? null
    const dir = location?.directory ?? ""
    if (!dir || !branch) return null
    return { dir, branch }
  })

  const [worktree, setWorktree] = createSignal<WorktreeInfo | null>(null)
  const [status, setStatus] = createSignal<GitStatusData>(EMPTY_STATUS)

  createEffect(() => {
    const dir = repo()?.dir
    if (!dir) {
      setWorktree(null)
      return
    }

    const cached = getCachedWorktree(dir)
    if (cached) {
      setWorktree(cached)
      return
    }

    setWorktree(null)
    let cancelled = false
    onCleanup(() => {
      cancelled = true
    })

    void fetchWorktreeInfo(dir).then((info) => {
      if (!cancelled) setWorktree(info)
    })
  })

  createEffect(() => {
    const dir = repo()?.dir
    const showStats = props.showStats
    void props.refreshTick
    if (!dir) {
      setStatus(EMPTY_STATUS)
      return
    }

    const cached = getCachedGitStatus(dir, showStats)
    if (cached) {
      setStatus(cached)
      return
    }

    let cancelled = false
    onCleanup(() => {
      cancelled = true
    })

    void fetchGitStatus(dir, showStats).then((data) => {
      if (!cancelled) setStatus(data)
    })
  })

  const badgeInfo = createMemo(() => {
    const current = repo()
    const wt = worktree()
    if (!current || !wt) return null
    return {
      label: wt.isWorktree ? "worktree" : "branch",
      value: wt.isWorktree ? wt.rootName : current.branch,
    }
  })

  const statusColor = createMemo(() => getStatusColor(status().state, ctx.theme))

  return (
    <Show when={badgeInfo()}>
      {(info) => (
        <box flexDirection="column" onMouseUp={() => props.onOpen()}>
          <box flexDirection="row" justifyContent="space-between" gap={1}>
            <text fg={ctx.theme.text.base}>
              <b>GIT</b>
            </text>
            <Show when={props.showStats}>
              <DiffStats added={status().added} removed={status().removed} untracked={status().untracked} />
            </Show>
          </box>
          <box flexDirection="row" justifyContent="space-between" gap={1}>
            <box flexDirection="row" gap={1}>
              <text fg={statusColor()}>◉</text>
              <text fg={ctx.theme.text.base}>
                <b>{info().label}</b>
              </text>
            </box>
            <text fg={ctx.theme.text.muted} truncate>{info().value}</text>
          </box>
        </box>
      )}
    </Show>
  )
}

export default Plugin.define({
  id: "git-status.tui",
  setup(ctx) {
    const [config, setConfig] = createSignal<GitStatusConfig>(
      resolveConfig({ overrides: ctx.options as never }),
    )
    const [refreshTick, setRefreshTick] = createSignal(0)

    let refreshTimer: ReturnType<typeof setTimeout> | undefined
    const refreshNow = () => {
      if (refreshTimer) {
        clearTimeout(refreshTimer)
        refreshTimer = undefined
      }
      invalidateGitStatusCache()
      setRefreshTick((n) => n + 1)
    }
    const scheduleRefresh = () => {
      if (refreshTimer) clearTimeout(refreshTimer)
      refreshTimer = setTimeout(() => {
        refreshTimer = undefined
        refreshNow()
      }, REFRESH_DEBOUNCE_MS)
    }

    const unsubs = REFRESH_EVENTS.map((event) => ctx.data.on(event as never, scheduleRefresh))

    const openStatus = async () => {
      const location = ctx.location ?? ctx.data.location.default()
      const vcs = ctx.data.location.vcs.info(location) as { branch?: { current?: string } } | undefined
      const dir = location?.directory ?? ""
      const branch = vcs?.branch?.current ?? null
      if (!dir || !branch) {
        ctx.ui.toast.show({ message: "Not in a git repository", variant: "warning", duration: 2000 })
        return
      }
      await openGitStatusDialog(ctx, dir, branch, config())
      refreshNow()
    }

    const slots = POSITIONS.map((pos) =>
      ctx.ui.slot({
        ...slotPlacement(pos),
        render: () => (
          <Show when={config().tuiPosition === pos}>
            <GitBadge showStats={config().stats} refreshTick={refreshTick()} onOpen={() => void openStatus()} />
          </Show>
        ),
      }),
    )

    const updateConfig = (next: GitStatusConfig) => {
      setConfig(next)
    }

    ctx.keymap.layer(() => ({
      mode: "global",
      priority: 10,
      commands: [
        {
          id: "git-status.open",
          title: "Git status: changed files",
          group: "Git status",
          bind: "<leader>d",
          palette: true,
          slash: { name: "git-status", arguments: true },
          run: (input?: string) => {
            if (input?.trim().toLowerCase() === "refresh") {
              refreshNow()
              ctx.ui.toast.show({ message: "Git status refreshed", variant: "success", duration: 1500 })
              return
            }
            void openStatus()
          },
        },
        {
          id: "git-status.settings",
          title: "Git status: settings",
          group: "Git status",
          palette: true,
          run: () => void openSettingsDialog(ctx, config, updateConfig),
        },
      ],
    }))

    return () => {
      if (refreshTimer) clearTimeout(refreshTimer)
      for (const unsub of unsubs) unsub()
      for (const slot of slots) disposeSlot(slot)
    }
  },
})
