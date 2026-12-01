# opencode-git-status

Minimal TUI badge for OpenCode that shows your current Git context in the sidebar.

- Shows `GIT` header with ahead/behind counts (`↑N ↓M` when non-zero) and optional `+N -M ?U` diff stats right-aligned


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

## Commands and keybinds:

- `/git-status`, click on the badge or `<leader>d` are bound to `git-status.open`.
- `/git-status refresh` to force-refresh the badge.
- Open command palette (`Ctrl+P`) and search for `git-status` commands interactively. 
	You can change settings there, they will be written to `~/.config/opencode/git-status.json` and updates live.


## Configure (optional)

Works out of the box with defaults; no config file is required.  

Run `Git status: settings` from `Ctrl+P` to configure live (it creates `~/.config/opencode/git-status.json` automatically), or create the file manually:

```json
{
  "tuiPosition": "middle",
  "stats": true,
  "enterAction": "diff",
  "customCommand": null,
  "reopenList": true
}
```

- `tuiPosition` - [options: `top`,`bottom`,`middle/queue`]
Set where do you want the badge on the right sidebar.

- `stats` - [`boolean`]
Defaults to `true`: shows `+N -M` tracked line diff stats and `?U` untracked file count.

- `enterAction` - [options: `copy`, `diff`, `command`]
This is the action triggered on pressing Enter in the changed-files picker. 
`diff` is default: Enter opens the single-file diff modal.  

	The picker title shows the active Enter action, and footer actions expose the remaining options: `ctrl+y` copy path, `ctrl+e` run command when configured, `ctrl+d` view diff when Enter does something else.

	After an action the picker reopens on the same file selected (the list is re-read). Press `esc` on the picker itself to exit. Set `reopenList` to `false` if you prefer a one-shot behavior (the picker after any action).

- `reopenList` - [`boolean`]

	Defaults to `true`: keep the changed-files picker open after the Enter action (`copy`, `diff`, or `command`) so you return to the list. When `false`, the picker closes after the action.

	From v0.1.2:
	The picker no longer offers `ctrl+o` (`/diff`): the host-wide diff viewer owns its own panel and never returned to the picker. Use the per-file diff modal (`ctrl+d` or enter) instead; the host's own `/diff` command is unaffected.

- `customCommand` - [options: `null`, string template, or `string[]`]

	Default `null`: you can set custom command and have argv access.
	Placeholders: `{file}` (relative path), `{abs}` (absolute path), `{dir}` (repo dir), `{staged}` (`--cached` for staged entries, empty otherwise). Also exported as `OPENCODE_GIT_FILE`, `OPENCODE_GIT_ABS`, `OPENCODE_GIT_DIR`, `OPENCODE_GIT_STAGED`.

	E.g.: if you use `tmux` and want a floating popup with your preferred diff viewer (e.g. Neovim with `codediff.nvim`), set `customCommand` to:

	```sh
	tmux display-popup -d {dir} -xC -yC -w95% -h90% -E "nvim {file} -c 'autocmd User CodeDiffClose qa' -c 'CodeDiff file HEAD'"
	```
	now you can run that on any file selected either by using `ctrl+e` on the picker, or by setting `enterAction: command` (and so pressing Enter on the picker will launch your custom command).


Env overrides: `OPENCODE_GIT_STATUS_CONFIG`, `OPENCODE_GIT_STATUS_POSITION`, `OPENCODE_GIT_STATUS_STATS`, `OPENCODE_GIT_STATUS_ENTER_ACTION`, `OPENCODE_GIT_STATUS_COMMAND`, `OPENCODE_GIT_STATUS_REOPEN_LIST`.

## How it works

- Status works via async `execFile("git", ["status", "--porcelain"])` (and `git diff --numstat HEAD` when dirty + `stats` enabled) to avoid frame blocking and stderr leaks, refreshed on OpenCode file/VCS/session events (zero polling) with a 2s cache per dir.
- To decide between Worktree vs branch it uses `git rev-parse --git-dir --git-common-dir --show-toplevel` (linked worktree when `--git-dir` differs from `--git-common-dir`, cached per dir).
- Branch from `ctx.data.location.vcs.info`; worktree name from `--show-toplevel` basename, hidden when no vcs info.

