import fs from "node:fs"
import os from "node:os"
import path from "node:path"

export type TuiPosition = "top" | "middle" | "bottom"
export type EnterAction = "copy" | "diff" | "command"
export type CustomCommand = string | string[]

export interface GitStatusConfig {
	tuiPosition?: TuiPosition
	stats?: boolean
	enterAction?: EnterAction
	customCommand?: CustomCommand | null
}

export interface ResolvedGitStatusConfig {
	tuiPosition: TuiPosition
	stats: boolean
	enterAction: EnterAction
	customCommand: CustomCommand | null
}

export const DEFAULT_CONFIG: Readonly<ResolvedGitStatusConfig> = {
	tuiPosition: "middle",
	stats: true,
	enterAction: "copy",
	customCommand: null,
}

export const DEFAULT_CONFIG_PATH = path.join(os.homedir(), ".config", "opencode", "git-status.json")

function parseEnvBool(value: string | undefined): boolean | undefined {
	if (value === undefined) return undefined
	const normalized = value.trim().toLowerCase()
	if (normalized === "true" || normalized === "1") return true
	if (normalized === "false" || normalized === "0") return false
	return undefined
}

function parseEnterAction(value: unknown): EnterAction | undefined {
	if (value === "copy" || value === "diff" || value === "command") return value
	return undefined
}

function parsePosition(value: unknown): TuiPosition | undefined {
	if (typeof value !== "string") return undefined
	const pos = value === "queue" ? "middle" : value
	if (pos === "top" || pos === "middle" || pos === "bottom") return pos
	return undefined
}

function parseCustomCommand(value: unknown): CustomCommand | null | undefined {
	if (value === null) return null
	if (typeof value === "string") {
		const trimmed = value.trim()
		return trimmed ? trimmed : null
	}
	if (Array.isArray(value) && value.length > 0 && value.every((item) => typeof item === "string")) {
		return value
	}
	return undefined
}

export function resolveConfigPath(options: { configPath?: string; env?: Record<string, string | undefined> } = {}): string {
	const env = options.env ?? process.env
	return options.configPath ?? env.OPENCODE_GIT_STATUS_CONFIG ?? DEFAULT_CONFIG_PATH
}

function readConfigFile(filePath: string): Partial<GitStatusConfig> {
	if (!fs.existsSync(filePath)) return {}
	try {
		const raw = fs.readFileSync(filePath, "utf8")
		const parsed = JSON.parse(raw) as Record<string, unknown>
		const result: Partial<GitStatusConfig> = {}
		const pos = parsePosition(parsed.tuiPosition)
		if (pos) result.tuiPosition = pos
		if (typeof parsed.stats === "boolean") result.stats = parsed.stats
		const enterAction = parseEnterAction(parsed.enterAction)
		if (enterAction) result.enterAction = enterAction
		const customCommand = parseCustomCommand(parsed.customCommand)
		if (customCommand !== undefined) result.customCommand = customCommand
		return result
	} catch {
		return {}
	}
}

export function writeConfigFile(updates: Partial<GitStatusConfig>, options: { configPath?: string; env?: Record<string, string | undefined> } = {}): void {
	const filePath = resolveConfigPath(options)
	let existing: Record<string, unknown> = {}
	try {
		if (fs.existsSync(filePath)) {
			existing = JSON.parse(fs.readFileSync(filePath, "utf8")) as Record<string, unknown>
		}
	} catch {
		existing = {}
	}
	const next: Record<string, unknown> = { ...existing, ...updates }
	if (updates.customCommand === null) delete next.customCommand
	fs.mkdirSync(path.dirname(filePath), { recursive: true })
	fs.writeFileSync(filePath, `${JSON.stringify(next, null, 2)}\n`, "utf8")
}

export function resolveConfig(
	options: { configPath?: string; env?: Record<string, string | undefined>; overrides?: Partial<GitStatusConfig> } = {},
): ResolvedGitStatusConfig {
	const env = options.env ?? process.env
	const configPath = resolveConfigPath(options)
	const fromFile = readConfigFile(configPath)
	const overrides = options.overrides ?? {}

	const pos =
		parsePosition(overrides.tuiPosition) ??
		fromFile.tuiPosition ??
		parsePosition(env.OPENCODE_GIT_STATUS_POSITION) ??
		DEFAULT_CONFIG.tuiPosition

	const stats =
		typeof overrides.stats === "boolean"
			? overrides.stats
			: typeof fromFile.stats === "boolean"
				? fromFile.stats
				: (parseEnvBool(env.OPENCODE_GIT_STATUS_STATS) ?? DEFAULT_CONFIG.stats)

	const enterAction =
		parseEnterAction(overrides.enterAction) ??
		fromFile.enterAction ??
		parseEnterAction(env.OPENCODE_GIT_STATUS_ENTER_ACTION) ??
		DEFAULT_CONFIG.enterAction

	const overrideCmd = parseCustomCommand(overrides.customCommand)
	const envCmd = parseCustomCommand(env.OPENCODE_GIT_STATUS_COMMAND)
	const customCommand =
		overrideCmd !== undefined
			? overrideCmd
			: fromFile.customCommand !== undefined
				? fromFile.customCommand
				: envCmd !== undefined
					? envCmd
					: DEFAULT_CONFIG.customCommand

	return { tuiPosition: pos, stats, enterAction, customCommand }
}
