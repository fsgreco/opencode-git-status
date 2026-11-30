import { usePlugin } from "@opencode/plugin/tui"
import { Show } from "solid-js"

export interface DiffStatsProps {
  added: number
  removed: number
  untracked: number
}

export function DiffStats(props: DiffStatsProps) {
  const ctx = usePlugin()

  const addedColor = () =>
    (ctx.theme.text as unknown as { feedback?: { success?: { base?: string } } })?.feedback?.success?.base ??
    (ctx.theme as unknown as { success?: string })?.success ??
    "#22c55e"

  const removedColor = () =>
    (ctx.theme.text as unknown as { feedback?: { error?: { base?: string }; danger?: { base?: string } } })?.feedback?.error?.base ??
    (ctx.theme.text as unknown as { feedback?: { danger?: { base?: string } } })?.feedback?.danger?.base ??
    (ctx.theme as unknown as { error?: string })?.error ??
    "#ef4444"

  return (
    <Show when={props.added > 0 || props.removed > 0 || props.untracked > 0}>
      <box flexDirection="row" gap={1}>
        <Show when={props.added > 0}>
          <text fg={addedColor()}>+{props.added}</text>
        </Show>
        <Show when={props.removed > 0}>
          <text fg={removedColor()}>-{props.removed}</text>
        </Show>
        <Show when={props.untracked > 0}>
          <text fg={ctx.theme.text.muted}>?{props.untracked}</text>
        </Show>
      </box>
    </Show>
  )
}
