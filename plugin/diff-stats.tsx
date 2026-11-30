import { usePlugin } from "@opencode/plugin/tui"
import { Show } from "solid-js"

export interface DiffStatsProps {
  added: number
  removed: number
  untracked: number
}

export function DiffStats(props: DiffStatsProps) {
  const ctx = usePlugin()

  return (
    <Show when={props.added > 0 || props.removed > 0 || props.untracked > 0}>
      <box flexDirection="row" gap={1}>
        <Show when={props.added > 0}>
          <text fg={ctx.theme.diff.text.added}>+{props.added}</text>
        </Show>
        <Show when={props.removed > 0}>
          <text fg={ctx.theme.diff.text.removed}>-{props.removed}</text>
        </Show>
        <Show when={props.untracked > 0}>
          <text fg={ctx.theme.text.muted}>?{props.untracked}</text>
        </Show>
      </box>
    </Show>
  )
}
