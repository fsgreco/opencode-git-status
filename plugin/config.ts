import fs from "node:fs"
import os from "node:os"
import path from "node:path"

export const POSITIONS = ["top", "middle", "bottom"] as const
const ENTER_ACTIONS = ["copy", "diff", "command"] as const

export interface GitStatusConfig {
	tuiPosition: (typeof POSITIONS)[number]
	stats: boolean
	enterAction: (typeof ENTER_ACTIONS)[number]
	customCommand: string | string[] | null
	reopenList: boolean
}

export const DEFAULT_CONFIG: Readonly<GitStatusConfig> = {
	tuiPosition: "middle",
	stats: true,
	enterAction: "copy",
	customCommand: null,
	reopenList: true,
}

export const DEFAULT_CONFIG_PATH = path.join(os.homedir(), ".config", "opencode", "git-status.json")

const ENV_BOOL: Record<string, boolean> = {
	true: true,
	"1": true,
	false: false,
	"0": false,
}

function parseEnvBool(value?: string): boolean | undefined {
	if (value === undefined) return undefined
	const key = value.trim().toLowerCase()
	return Object.hasOwn(ENV_BOOL, key) ? ENV_BOOL[key] : undefined
}

function parseEnterAction(value?: string) {
	return ENTER_ACTIONS.find((a) => a === value)
}

function parsePosition(value?: string) {
	const pos = value === "queue" ? "middle" : value
	return POSITIONS.find((p) => p === pos)
}

function parseCustomCommand(value?: any): GitStatusConfig["customCommand"] | undefined {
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
		const parsed = JSON.parse(raw)
		const result: Partial<GitStatusConfig> = {}
		const pos = parsePosition(parsed.tuiPosition)
		if (pos) result.tuiPosition = pos
		if (typeof parsed.stats === "boolean") result.stats = parsed.stats
		const enterAction = parseEnterAction(parsed.enterAction)
		if (enterAction) result.enterAction = enterAction
		const customCommand = parseCustomCommand(parsed.customCommand)
		if (customCommand !== undefined) result.customCommand = customCommand
		if (typeof parsed.reopenList === "boolean") result.reopenList = parsed.reopenList
		return result
	} catch {
		return {}
	}
}

export function writeConfigFile(updates: Partial<GitStatusConfig>, options: { configPath?: string; env?: Record<string, string | undefined> } = {}): void {
	const filePath = resolveConfigPath(options)
	let existing: Record<string, any> = {}
	try {
		if (fs.existsSync(filePath)) {
			existing = JSON.parse(fs.readFileSync(filePath, "utf8"))
		}
	} catch {
		existing = {}
	}
	const next: Record<string, any> = { ...existing, ...updates }
	if (updates.customCommand === null) delete next.customCommand
	fs.mkdirSync(path.dirname(filePath), { recursive: true })
	fs.writeFileSync(filePath, `${JSON.stringify(next, null, 2)}\n`, "utf8")
}

export function resolveConfig(
	options: { configPath?: string; env?: Record<string, string | undefined>; overrides?: Record<string, any> } = {},
): GitStatusConfig {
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

	const reopenList =
		typeof overrides.reopenList === "boolean"
			? overrides.reopenList
			: typeof fromFile.reopenList === "boolean"
				? fromFile.reopenList
				: (parseEnvBool(env.OPENCODE_GIT_STATUS_REOPEN_LIST) ?? DEFAULT_CONFIG.reopenList)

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

	return { tuiPosition: pos, stats, enterAction, customCommand, reopenList }
}
