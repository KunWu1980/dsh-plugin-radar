/**
 * Runs the bundled release script in a child process so a long GitHub round-trip
 * never blocks the host event loop. Electron's binary is reused through
 * ELECTRON_RUN_AS_NODE, and `--use-system-ca` keeps corporate/accelerator TLS
 * interception from failing the fetch.
 */
import { execFile } from "node:child_process";
import { fileURLToPath } from "node:url";
import { errorPayload } from "./errors.mjs";

const SCRIPT = fileURLToPath(new URL("../bin/release.mjs", import.meta.url));

export function spawnOnce(args, flags, env, cwd, timeoutMs, script = SCRIPT) {
	return new Promise((resolve) => {
		execFile(
			process.execPath,
			[...flags, script, ...args],
			{ cwd, env, timeout: timeoutMs, maxBuffer: 8 * 1024 * 1024, windowsHide: true },
			(error, stdout, stderr) => {
				// Node kills a child that exceeded `timeout` and reports
				// killed=true + signal (code is null). That is NOT a completed
				// failure: side effects (branch, release, PR, ...) may already
				// exist, so callers must treat it as an unknown outcome.
				const killed = Boolean(error && error.killed);
				resolve({
					failed: Boolean(error),
					code: error?.code ?? 0,
					killed,
					signal: error?.signal ?? null,
					timedOut: killed || error?.code === "ETIMEDOUT",
					stdout: String(stdout || ""),
					stderr: String(stderr || ""),
				});
			},
		);
	});
}

/**
 * Map a finished/stopped release run to the structured error the HTTP route
 * returns. A killed child (timeout) is retryable and explicitly NOT a
 * definite "nothing happened": the release may already have external effects.
 */
export function releaseError(result) {
	if (result && (result.timedOut || result.killed || result.signal)) {
		return errorPayload("timeout", "The release script was stopped before it reported a result; a branch, release or PR may already exist", { retryable: true });
	}
	return errorPayload("publish_failed", (result && result.error) || "release script failed", { retryable: false });
}

export async function release(pluginDir, args, { token = "", timeoutMs = 300000, script = SCRIPT } = {}) {
	const env = { ...process.env, ELECTRON_RUN_AS_NODE: "1", NODE_OPTIONS: "" };
	if (token) env.GITHUB_TOKEN = String(token);
	let result = await spawnOnce(args, ["--use-system-ca"], env, pluginDir, timeoutMs, script);
	// 个别宿主自带的 node 不认这个开关 —— 去掉再跑一次
	if (result.failed && !result.timedOut && /bad option|unknown option|not allowed in NODE_OPTIONS/i.test(result.stderr)) {
		result = await spawnOnce(args, [], env, pluginDir, timeoutMs, script);
	}
	const output = `${result.stdout}${result.stderr}`.trim();
	return {
		ok: !result.failed,
		output,
		error: result.failed ? output.split("\n").filter(Boolean).pop() || "release script failed without a message" : null,
		timedOut: Boolean(result.failed && result.timedOut),
		killed: Boolean(result.failed && result.killed),
		signal: result.failed ? result.signal : null,
	};
}
