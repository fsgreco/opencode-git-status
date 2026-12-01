# opencode-git-status

Minimal TUI badge for OpenCode that shows your current Git context in the sidebar.

- Shows `GIT` header with optional `+N -M ?U` diff stats right-aligned 


- `◉ worktree: <name>` when inside a Git linked worktree  
- `◉ branch: <name>` on a normal branch.

<!-- markdownlint-disable MD033 MD012 -->
<p align="center">
  <img src="./assets/preview.png" alt="opencode-git-status preview" />
</p>

- `◉` color reflects status from `git status --porcelain` with 2s cache: green for clean, yellow for unstaged, orange for staged.

<p align="center">
  <img src="./assets/preview-2.png" alt="opencode-git-status preview second example" />
</p>

- Open the searchable changed-files picker (grouped by Staged, Unstaged, and Untracked, or toast `"Working tree clean"`) by clicking the sidebar badge, running `/git-status`, or pressing `<leader>d`.

<p align="center">
  <img src="./assets/picker.png" alt="Changed files picker" />
</p>

- Open via click on the badge, `<leader>d`, or `/git-status`:

<p align="center">
  <img src="./assets/command.png" alt="/git-status slash command" />
</p>

- Run `Git status: settings` from `Ctrl+P` to change position, diff stats, enter action, and custom command live.

<p align="center">
  <img src="./assets/git-status-config-example.png" alt="/git-status config window" />
</p>

- Adapts to theme via `theme.text.feedback` tokens, not hardcoded.

## Install

Requires OpenCode `>= 2.4.0`.

```sh
opencode plugin add github:fsgreco/opencode-git-status
```

Pin a release tag if you prefer not to track `main`:

```sh
opencode plugin add github:fsgreco/opencode-git-status#v0.1.0
```

No server part, TUI only, loads via `package.json` `exports["./tui"]`.

## Configure (optional)

Works out of the box with defaults; no config file is required.  

Run `Git status: settings` from `Ctrl+P` to configure live (it creates `~/.config/opencode/git-status.json` automatically), or create the file manually:

```json
{
  "tuiPosition": "middle",
  "stats": true,
  "enterAction": "copy",
  "customCommand": null,
  "reopenList": true
}
```

`tuiPosition` - [options: `top`,`bottom`,`middle/queue`]

- `top` prepend `sidebar.content` after title, `middle`/`queue` append `sidebar.content`, `bottom` prepend `sidebar.footer` before path.

`stats` - [`boolean`]

- (default `true`): show `+N -M` tracked line diff stats (`git diff --numstat HEAD`) and `?U` untracked file count right-aligned on the `GIT` title row.

`enterAction` - [options: `copy`, `diff`, `command`]

- This is the action triggered on pressing Enter in the changed-files picker. `copy` is default. The picker title shows the active Enter action, and footer actions expose the remaining options (`ctrl+y` copy path, `ctrl+d` view diff, `ctrl+e` run command when configured, `ctrl+o` open `/diff`).
- After a diff, copy, or custom command the picker reopens on the same file (the list is re-read). Press `esc`/`q` on the picker itself to exit. Set `reopenList` to `false` for the old one-shot behavior.

`reopenList` - [`boolean`]

- (default `true`): keep the changed-files picker open after the Enter action (`copy`, `diff`, or `command`) so you return to the list. When `false`, the picker closes after the action.
- `ctrl+o` (`/diff`) does not return to the picker: the host diff viewer owns its own panel and exposes no close signal.

`customCommand` - [options: `null`, string template, or `string[]`]

- (default `null`): string template or `string[]` argv spawned detached when `enterAction` is `command` or via `ctrl+e`.
- Placeholders: `{file}` (relative path), `{abs}` (absolute path), `{dir}` (repo dir), `{staged}` (`--cached` for staged entries, empty otherwise). Also exported as `OPENCODE_GIT_FILE`, `OPENCODE_GIT_ABS`, `OPENCODE_GIT_DIR`, `OPENCODE_GIT_STAGED`.
- Example: if you use `tmux` and want a floating popup with your preferred diff viewer (e.g. Neovim with `codediff.nvim`), set `customCommand` to:

```sh
tmux display-popup -d {dir} -xC -yC -w95% -h90% -E "nvim {file} -c 'autocmd User CodeDiffClose qa' -c 'CodeDiff file HEAD'"
```

Commands and keybinds:

- `/git-status`, click on the badge or `<leader>d` are bound to `git-status.open`.
- `/git-status refresh` to force-refresh the badge.
- `git-status.settings`: available in `Ctrl+P` command palette; writes to `~/.config/opencode/git-status.json` and updates live.

Env overrides: `OPENCODE_GIT_STATUS_CONFIG`, `OPENCODE_GIT_STATUS_POSITION`, `OPENCODE_GIT_STATUS_STATS`, `OPENCODE_GIT_STATUS_ENTER_ACTION`, `OPENCODE_GIT_STATUS_COMMAND`, `OPENCODE_GIT_STATUS_REOPEN_LIST`.

## How it works

- Status works via async `execFile("git", ["status", "--porcelain"])` (and `git diff --numstat HEAD` when dirty + `stats` enabled) to avoid frame blocking and stderr leaks, refreshed on OpenCode file/VCS/session events (zero polling) with a 2s cache per dir.
- To decide between Worktree vs branch it uses `git rev-parse --git-dir --git-common-dir --show-toplevel` (linked worktree when `--git-dir` differs from `--git-common-dir`, cached per dir).
- Branch from `ctx.data.location.vcs.info`; worktree name from `--show-toplevel` basename, hidden when no vcs info.

