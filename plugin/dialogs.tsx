import { usePlugin } from "@opencode/plugin/tui"
import { For, batch, createMemo, createSignal, onCleanup } from "solid-js"
import { type GitStatusConfig, writeConfigFile } from "./config.ts"
import { type ChangedFile, copyToClipboard, fetchChangedFiles, fetchFileDiff, runCustomCommand } from "./git.ts"

type PluginContext = ReturnType<typeof usePlugin>

const DIFF_PAGE_LINES = 24

function formatFileDescription(file: ChangedFile): string {
  if (file.category === "Untracked") return "new"
  const parts = [file.code]
  if (file.added > 0) parts.push(`+${file.added}`)
  if (file.removed > 0) parts.push(`-${file.removed}`)
  return parts.join(" ")
}

function formatCustomCommand(cmd: GitStatusConfig["customCommand"]): string {
  if (!cmd) return "not set"
  const raw = Array.isArray(cmd) ? cmd.join(" ") : cmd
  return raw.length > 48 ? `${raw.slice(0, 45)}...` : raw
}

const ENTER_LABELS: Record<GitStatusConfig["enterAction"], string> = {
  copy: "enter: copy path",
  diff: "enter: view diff",
  command: "enter: run command",
}

async function copyFilePath(ctx: PluginContext, filePath: string): Promise<void> {
  const ok = await copyToClipboard(filePath)
  ctx.ui.toast.show({
    message: ok ? `Copied ${filePath}` : `Clipboard unavailable (${filePath})`,
    variant: ok ? "success" : "warning",
    duration: 2000,
  })
}

function triggerCustomCommand(ctx: PluginContext, cmd: GitStatusConfig["customCommand"], dir: string, file: ChangedFile): void {
  if (!cmd) {
    ctx.ui.toast.show({
      message: "No customCommand set (configure in Git status: settings)",
      variant: "warning",
      duration: 2500,
    })
    return
  }
  const result = runCustomCommand(cmd, dir, file)
  if (!result.ok) {
    ctx.ui.toast.show({
      message: result.error ?? "Failed to run custom command",
      variant: "error",
      duration: 3000,
    })
    return
  }
  ctx.ui.toast.show({
    message: `Ran command for ${file.path}`,
    variant: "success",
    duration: 1500,
  })
}

function getDiffLineColor(line: string, theme: PluginContext["theme"]) {
  if (line.startsWith("+++") || line.startsWith("---") || line.startsWith("diff ") || line.startsWith("index ")) {
    return theme.text.muted
  }
  if (line.startsWith("@@")) return theme.diff.text.hunkHeader
  if (line.startsWith("+")) return theme.diff.text.added
  if (line.startsWith("-")) return theme.diff.text.removed
  return theme.diff.text.context
}

function FileDiffModal(props: { dir: string; file: ChangedFile }) {
  const ctx = usePlugin()
  const [diffText, setDiffText] = createSignal<string | null>(null)
  const [offset, setOffset] = createSignal(0)

  let cancelled = false
  onCleanup(() => {
    cancelled = true
  })
  void fetchFileDiff(props.dir, props.file).then((text) => {
    if (!cancelled) setDiffText(text)
  })

  const lines = createMemo(() => {
    const text = diffText()
    return text === null ? ["Loading diff..."] : text.split("\n")
  })

  const maxOffset = createMemo(() => Math.max(0, lines().length - DIFF_PAGE_LINES))
  const visibleLines = createMemo(() => lines().slice(offset(), offset() + DIFF_PAGE_LINES))
  const rangeLabel = createMemo(() => {
    const total = lines().length
    const start = Math.min(offset() + 1, total)
    const end = Math.min(offset() + DIFF_PAGE_LINES, total)
    return `${start}-${end}/${total}`
  })

  const scrollBy = (delta: number) => {
    setOffset((prev) => Math.max(0, Math.min(maxOffset(), prev + delta)))
  }

  ctx.keymap.layer(() => ({
    mode: "global",
    priority: 50,
    commands: [
      { id: "git-status.diff.down", title: "Scroll diff down", bind: "j,down", run: () => scrollBy(1) },
      { id: "git-status.diff.up", title: "Scroll diff up", bind: "k,up", run: () => scrollBy(-1) },
      { id: "git-status.diff.pagedown", title: "Page diff down", bind: "pagedown,ctrl+d", run: () => scrollBy(12) },
      { id: "git-status.diff.pageup", title: "Page diff up", bind: "pageup,ctrl+u", run: () => scrollBy(-12) },
      { id: "git-status.diff.copy", title: "Copy file path", bind: "y", run: () => void copyFilePath(ctx, props.file.path) },
      { id: "git-status.diff.close", title: "Close diff", bind: "q", run: () => ctx.ui.dialog.clear() },
    ],
  }))

  return (
    <box flexDirection="column" gap={1} paddingLeft={3} paddingRight={3} paddingTop={1} paddingBottom={1}>
      <box flexDirection="row" justifyContent="space-between" gap={1}>
        <text fg={ctx.theme.text.base} truncate>
          <b>{props.file.path}</b>
        </text>
        <text fg={ctx.theme.text.muted}>
          {props.file.category} {rangeLabel()}
        </text>
      </box>
      <box flexDirection="column">
        <For each={visibleLines()}>
          {(line) => (
            <text fg={getDiffLineColor(line, ctx.theme)} truncate>
              {line || " "}
            </text>
          )}
        </For>
      </box>
      <text fg={ctx.theme.text.muted}>j/k scroll | y copy path | q/esc close</text>
    </box>
  )
}

export function openFileDiffDialog(ctx: PluginContext, dir: string, file: ChangedFile): Promise<void> {
  return new Promise((resolve) => {
    batch(() => {
      ctx.ui.dialog.show(() => <FileDiffModal dir={dir} file={file} />, () => resolve())
      ctx.ui.dialog.set({ size: "large", centered: true })
    })
  })
}

export async function openGitStatusDialog(
  ctx: PluginContext,
  dir: string,
  branch: string | null,
  config: GitStatusConfig,
): Promise<void> {
  const { enterAction, customCommand } = config
  const enterLabel = ENTER_LABELS[enterAction]
  const title = branch ? `Git status (${branch}) [${enterLabel}]` : `Git status [${enterLabel}]`

  const enterHandlers: Record<GitStatusConfig["enterAction"], (file: ChangedFile) => void | Promise<void>> = {
    copy: (file) => copyFilePath(ctx, file.path),
    diff: (file) => openFileDiffDialog(ctx, dir, file),
    command: (file) => triggerCustomCommand(ctx, customCommand, dir, file),
  }

  // Keeps the list open across nested actions; only esc on the list itself exits.
  let focused: string | undefined
  let pending: (() => void | Promise<void>) | undefined

  while (true) {
    const files = await fetchChangedFiles(dir)
    if (files.length === 0) {
      ctx.ui.toast.show({ message: "Working tree clean", variant: "success", duration: 2000 })
      return
    }

    const byKey = new Map<string, ChangedFile>()
    const options = files.map((file) => {
      const value = `${file.category}:${file.path}`
      byKey.set(value, file)
      return {
        title: file.path,
        value,
        category: file.category,
        description: formatFileDescription(file),
      }
    })

    pending = undefined
    const selected = await ctx.ui.dialog.select({
      title,
      current: focused,
      options,
      actions: [
        ...(enterAction !== "copy"
          ? [
              {
                bind: "ctrl+y",
                title: "Copy path",
                onTrigger: (value: string) => {
                  const file = byKey.get(value)
                  if (file) void copyFilePath(ctx, file.path)
                },
              },
            ]
          : []),
        ...(enterAction !== "diff"
          ? [
              {
                bind: "ctrl+d",
                title: "View diff",
                onTrigger: (value: string) => {
                  const file = byKey.get(value)
                  if (!file) return
                  focused = value
                  pending = () => openFileDiffDialog(ctx, dir, file)
                  ctx.ui.dialog.clear()
                },
              },
            ]
          : []),
        ...(customCommand && enterAction !== "command"
          ? [
              {
                bind: "ctrl+e",
                title: "Run command",
                onTrigger: (value: string) => {
                  const file = byKey.get(value)
                  if (!file) return
                  focused = value
                  pending = () => triggerCustomCommand(ctx, customCommand, dir, file)
                  ctx.ui.dialog.clear()
                },
              },
            ]
          : []),
        {
          bind: "ctrl+o",
          title: "Open /diff",
          side: "right",
          selection: "none",
          onTrigger: () => {
            ctx.ui.dialog.clear()
            ctx.keymap.dispatch("diff.open")
          },
        },
      ],
    })

    if (selected) {
      const file = byKey.get(selected)
      if (!file) return
      focused = selected
      pending = () => enterHandlers[enterAction](file)
    }

    const action = pending
    if (!action) return
    await action()
    if (!config.reopenList) return
  }
}

type SettingResult = { updates: Partial<GitStatusConfig>; summary: string } | null

export async function openSettingsDialog(
  ctx: PluginContext,
  getCurrent: () => GitStatusConfig,
  onUpdate: (next: GitStatusConfig) => void,
): Promise<void> {
  const settingHandlers: Record<keyof GitStatusConfig, (current: GitStatusConfig) => Promise<SettingResult>> = {
    tuiPosition: async (current) => {
      const picked = await ctx.ui.dialog.select<GitStatusConfig["tuiPosition"]>({
        title: "Git status position",
        current: current.tuiPosition,
        options: [
          { title: "Top", value: "top", description: "Prepend to sidebar.content" },
          { title: "Middle", value: "middle", description: "Append to sidebar.content" },
          { title: "Bottom", value: "bottom", description: "Prepend to sidebar.footer" },
        ],
      })
      if (!picked) return null
      return { updates: { tuiPosition: picked }, summary: `Position set to ${picked}` }
    },
    stats: async (current) => {
      const nextStats = !current.stats
      return {
        updates: { stats: nextStats },
        summary: `Diff stats ${nextStats ? "enabled" : "disabled"}`,
      }
    },
    reopenList: async (current) => {
      const nextReopen = !current.reopenList
      return {
        updates: { reopenList: nextReopen },
        summary: `List reopen ${nextReopen ? "enabled" : "disabled"}`,
      }
    },
    enterAction: async (current) => {
      const picked = await ctx.ui.dialog.select<GitStatusConfig["enterAction"]>({
        title: "Git status enter action",
        current: current.enterAction,
        options: [
          { title: "Copy path", value: "copy", description: "Copy selected file path to clipboard" },
          { title: "View diff", value: "diff", description: "Open read-only single-file diff modal" },
          {
            title: "Run command",
            value: "command",
            description: current.customCommand
              ? `Run: ${formatCustomCommand(current.customCommand)}`
              : "Run customCommand (not set yet)",
          },
        ],
      })
      if (!picked) return null
      return { updates: { enterAction: picked }, summary: `Enter action set to ${picked}` }
    },
    customCommand: async (current) => {
      const entered = await ctx.ui.dialog.prompt({
        title: "Custom command ({file} {abs} {dir} {staged})",
        placeholder: current.customCommand
          ? formatCustomCommand(current.customCommand)
          : 'e.g. code {abs} or tmux display-popup -E "git diff {staged} -- {file} | delta"',
      })
      if (entered === undefined) return null
      const trimmed = entered.trim()
      if (trimmed) {
        const shouldSwitchEnter = !current.customCommand && current.enterAction !== "command"
        return {
          updates: shouldSwitchEnter ? { customCommand: trimmed, enterAction: "command" } : { customCommand: trimmed },
          summary: shouldSwitchEnter ? "Custom command saved (enter: command)" : "Custom command saved",
        }
      }
      const shouldFallbackEnter = current.enterAction === "command"
      return {
        updates: shouldFallbackEnter ? { customCommand: null, enterAction: "copy" } : { customCommand: null },
        summary: shouldFallbackEnter ? "Custom command cleared (enter: copy)" : "Custom command cleared",
      }
    },
  }

  let focused: keyof GitStatusConfig | undefined

  while (true) {
    const current = getCurrent()
    const choice = await ctx.ui.dialog.select<keyof GitStatusConfig>({
      title: "Git status settings",
      current: focused,
      options: [
        {
          title: "Position",
          value: "tuiPosition",
          description: `Current: ${current.tuiPosition} (top / middle / bottom)`,
        },
        {
          title: "Diff stats",
          value: "stats",
          description: current.stats ? "[x] enabled" : "[ ] disabled",
        },
        {
          title: "Reopen list",
          value: "reopenList",
          description: current.reopenList
            ? "[x] enabled (return after each action)"
            : "[ ] disabled (exit after each action)",
        },
        {
          title: "Enter action",
          value: "enterAction",
          description: `Current: ${current.enterAction} (copy / diff / command)`,
        },
        {
          title: "Custom command",
          value: "customCommand",
          description: formatCustomCommand(current.customCommand),
        },
      ],
    })

    if (!choice) return
    focused = choice

    const result = await settingHandlers[choice](current)
    if (!result) continue

    const next: GitStatusConfig = { ...current, ...result.updates }
    try {
      writeConfigFile(result.updates)
    } catch {
      ctx.ui.toast.show({ message: "Failed to save git-status.json", variant: "error", duration: 3000 })
      continue
    }
    onUpdate(next)
    ctx.ui.toast.show({ message: `Git status: ${result.summary}`, variant: "success", duration: 2000 })
  }
}
