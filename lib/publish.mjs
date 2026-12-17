/**
 * Runs the bundled release script in a child process so a long GitHub round-trip
 * never blocks the host event loop. Electron's binary is reused through
 * ELECTRON_RUN_AS_NODE, and `--use-system-ca` keeps corporate/accelerator TLS
 * interception from failing the fetch.
 */
import { execFile } from "node:child_process";
import { fileURLToPath } from "node:url";

const SCRIPT = fileURLToPath(new URL("../bin/release.mjs", import.meta.url));

function spawnOnce(args, flags, env, cwd, timeoutMs) {
	return new Promise((resolve) => {
		execFile(
			process.execPath,
			[...flags, SCRIPT, ...args],
			{ cwd, env, timeout: timeoutMs, maxBuffer: 8 * 1024 * 1024, windowsHide: true },
			(error, stdout, stderr) => {
				resolve({ failed: Boolean(error), code: error?.code ?? 0, stdout: String(stdout || ""), stderr: String(stderr || "") });
			},
		);
	});
}

export async function release(pluginDir, args, { token = "", timeoutMs = 300000 } = {}) {
	const env = { ...process.env, ELECTRON_RUN_AS_NODE: "1", NODE_OPTIONS: "" };
	if (token) env.GITHUB_TOKEN = String(token);
	let result = await spawnOnce(args, ["--use-system-ca"], env, pluginDir, timeoutMs);
	// 个别宿主自带的 node 不认这个开关 —— 去掉再跑一次
	if (result.failed && /bad option|unknown option|not allowed in NODE_OPTIONS/i.test(result.stderr)) {
		result = await spawnOnce(args, [], env, pluginDir, timeoutMs);
	}
	const output = `${result.stdout}${result.stderr}`.trim();
	return { ok: !result.failed, output, error: result.failed ? output.split("\n").filter(Boolean).pop() || "未知错误" : null };
}
