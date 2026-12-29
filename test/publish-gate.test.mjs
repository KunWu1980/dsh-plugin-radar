// Offline unit tests for the publish gate and the structured error contract.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createPublishGate } from "../lib/publish-gate.mjs";
import { classifyError, errorFromException, errorPayload, KNOWN_CODES } from "../lib/errors.mjs";
import { release, releaseError } from "../lib/publish.mjs";

const here = path.dirname(fileURLToPath(import.meta.url));

function deferred() {
	let resolve;
	let reject;
	const promise = new Promise((res, rej) => {
		resolve = res;
		reject = rej;
	});
	return { promise, resolve, reject };
}

test("same key while in flight joins the one execution and later replays its result", async () => {
	let clock = 1000;
	const gate = createPublishGate({ now: () => clock });
	const work = deferred();
	let runs = 0;
	const execute = () => {
		runs += 1;
		return work.promise;
	};

	const first = gate.run("alpha", "key-1", execute);
	assert.equal(gate.isLocked("alpha"), true, "lock is held synchronously once run() starts");
	const second = gate.run("alpha", "key-1", execute);
	assert.equal(runs, 1, "the duplicate does not start a second release");

	work.resolve({ ok: true, pr: "pull/7" });
	const [a, b] = await Promise.all([first, second]);
	assert.deepEqual(a, { state: "completed", value: { ok: true, pr: "pull/7" } });
	assert.equal(b.state, "completed");
	assert.equal(b.replayed, true);
	assert.equal(b.joined, true);
	assert.equal(b.value, a.value, "both callers receive the same result object");
	assert.equal(runs, 1);
	assert.equal(gate.isLocked("alpha"), false, "the lock is released after completion");

	const third = await gate.run("alpha", "key-1", execute);
	assert.equal(third.state, "completed");
	assert.equal(third.replayed, true);
	assert.equal(third.joined, undefined);
	assert.equal(runs, 1, "a completed result is replayed, not executed again");

	clock += 10 * 60 * 1000;
	const afterTtl = await gate.run("alpha", "key-1", async () => {
		runs += 1;
		return { ok: true, pr: "pull/8" };
	});
	assert.equal(afterTtl.replayed, undefined);
	assert.equal(runs, 2, "the replay window expires after the TTL");
});

test("different key for the same name and different name for the same key are both 409-style conflicts", async () => {
	const gate = createPublishGate();
	const work = deferred();
	const first = gate.run("alpha", "key-a", () => work.promise);

	const otherKey = await gate.run("alpha", "key-b", async () => "should not run");
	assert.equal(otherKey.state, "conflict");
	assert.equal(otherKey.reason, "in_progress");
	assert.equal(otherKey.retryAfter, 5);

	const otherName = await gate.run("beta", "key-a", async () => "should not run");
	assert.equal(otherName.state, "conflict");
	assert.equal(otherName.reason, "key_reuse");
	assert.equal(otherName.retryAfter, 0);

	// The gate is per name: another name with its own key is allowed to run.
	const beta = await gate.run("beta", "key-b", async () => ({ ok: true, pr: "pull/2" }));
	assert.deepEqual(beta, { state: "completed", value: { ok: true, pr: "pull/2" } });

	work.resolve({ ok: true, pr: "pull/1" });
	const done = await first;
	assert.equal(done.value.pr, "pull/1");
	assert.equal(gate.isLocked("alpha"), false);
	assert.equal(gate.isLocked("beta"), false);

	// After completion a fresh key is a new submission and runs.
	let runs = 0;
	const again = await gate.run("alpha", "key-c", async () => {
		runs += 1;
		return { ok: true, pr: "pull/3" };
	});
	assert.equal(again.state, "completed");
	assert.equal(runs, 1);
});

test("a key that was used for another name conflicts even after its result is cached", async () => {
	const gate = createPublishGate();
	await gate.run("alpha", "shared", async () => ({ ok: true }));
	const conflict = await gate.run("beta", "shared", async () => ({ ok: false }));
	assert.equal(conflict.state, "conflict");
	assert.equal(conflict.reason, "key_reuse");
	assert.equal(gate.isLocked("beta"), false, "a rejected conflict does not leave a lock behind");
});

test("a failed execution releases only its own lock and does not cache a rejection", async () => {
	const gate = createPublishGate();
	let runs = 0;
	await assert.rejects(
		gate.run("alpha", "key-1", async () => {
			runs += 1;
			throw new Error("release exploded");
		}),
		/release exploded/,
	);
	assert.equal(gate.isLocked("alpha"), false);
	const ok = await gate.run("alpha", "key-1", async () => {
		runs += 1;
		return { ok: true };
	});
	assert.equal(ok.state, "completed");
	assert.equal(runs, 2, "a rejected attempt can be retried with the same key");
});

test("same-key joiners also see a rejection, and the map is cleaned up", async () => {
	const gate = createPublishGate();
	const work = deferred();
	const one = gate.run("alpha", "k", () => work.promise);
	const two = gate.run("alpha", "k", () => work.promise);
	work.reject(new Error("boom"));
	await assert.rejects(one, /boom/);
	await assert.rejects(two, /boom/);
	assert.equal(gate.isLocked("alpha"), false);
	const third = await gate.run("alpha", "k", async () => "recovered");
	assert.equal(third.state, "completed");
});

test("only the operation holding the lock can release it (overlapping names stay isolated)", async () => {
	const gate = createPublishGate();
	const a = deferred();
	const b = deferred();
	const pa = gate.run("alpha", "ka", () => a.promise);
	const pb = gate.run("beta", "kb", () => b.promise);
	assert.equal(gate.isLocked("alpha"), true);
	assert.equal(gate.isLocked("beta"), true);
	b.resolve("beta done");
	assert.equal((await pb).value, "beta done");
	assert.equal(gate.isLocked("beta"), false);
	assert.equal(gate.isLocked("alpha"), true, "finishing beta must not release alpha");
	assert.equal((await gate.run("alpha", "other", async () => "no")).reason, "in_progress");
	a.resolve("alpha done");
	assert.equal((await pa).value, "alpha done");
	assert.equal(gate.isLocked("alpha"), false);
});

/* ---------------------------------------------------------------- errors */

test("errorPayload keeps the raw `error` string for old clients and adds the structured fields", () => {
	const body = errorPayload("rate_limited", "API rate limit exceeded", { retryAfter: 17.2 });
	assert.equal(body.ok, false);
	assert.equal(body.error, "API rate limit exceeded");
	assert.equal(body.message, "API rate limit exceeded");
	assert.equal(body.code, "rate_limited");
	assert.equal(body.retryable, true, "known transient codes default to retryable");
	assert.equal(body.retryAfter, 18, "retryAfter is rounded up to whole seconds");

	const invalid = errorPayload("publish_invalid", "missing description");
	assert.equal(invalid.retryable, false);
	assert.equal(invalid.retryAfter, null);

	const unknown = errorPayload("not-a-real-code", "??");
	assert.equal(unknown.code, "internal");
});

test("classifyError maps HTTP status, AbortError/TimeoutError and network errors", () => {
	const http = (status, extra = {}) => Object.assign(new Error(`HTTP ${status}`), { status, ...extra });
	assert.equal(classifyError(http(400)), "bad_request");
	assert.equal(classifyError(http(401)), "unauthorized");
	assert.equal(classifyError(http(403)), "unauthorized");
	assert.equal(classifyError(http(403, { rateLimited: true })), "rate_limited");
	assert.equal(classifyError(http(404)), "not_found");
	assert.equal(classifyError(http(409)), "publish_in_progress");
	assert.equal(classifyError(http(422)), "publish_invalid");
	assert.equal(classifyError(http(429)), "rate_limited");
	assert.equal(classifyError(http(500)), "internal");
	assert.equal(classifyError(http(503)), "upstream_unavailable");
	assert.equal(classifyError(new TypeError("fetch failed")), "network");
	assert.equal(classifyError(Object.assign(new Error("x"), { name: "AbortError" })), "timeout");
	assert.equal(classifyError(Object.assign(new Error("x"), { name: "TimeoutError" })), "timeout");
	assert.equal(classifyError(Object.assign(new Error("x"), { code: "ETIMEDOUT" })), "timeout");
	assert.equal(classifyError(Object.assign(new Error("x"), { code: "ECONNRESET" })), "network");
	assert.equal(classifyError(null), "internal");
});

test("errorFromException returns the route status plus structured body and preserves retry hints", () => {
	const rate = Object.assign(new Error("rate limited"), { status: 403, rateLimited: true, retryAfter: "30" });
	const out = errorFromException(rate);
	assert.equal(out.status, 429);
	assert.equal(out.body.ok, false);
	assert.equal(out.body.code, "rate_limited");
	assert.equal(out.body.error, "rate limited");
	assert.equal(out.body.retryable, true);
	assert.equal(out.body.retryAfter, 30);

	const missing = errorFromException(Object.assign(new Error("gone"), { status: 404 }));
	assert.equal(missing.status, 404);
	assert.equal(missing.body.code, "not_found");
	assert.equal(missing.body.retryable, false);

	const boom = errorFromException(new Error("kaboom"));
	assert.equal(boom.status, 500);
	assert.equal(boom.body.code, "internal");
	assert.equal(boom.body.message, "kaboom");

	const pub = errorFromException(Object.assign(new Error("nope"), { code: "publish_in_progress" }));
	assert.equal(pub.status, 409);
	assert.equal(pub.body.code, "publish_in_progress");
	assert.equal(pub.body.retryable, true);
});

test("a killed release child is an unknown timeout, not a definite publish failure", async () => {
	const dir = fs.mkdtempSync(path.join(os.tmpdir(), "plugin-radar-release-"));
	const script = path.join(dir, "sleep.mjs");
	fs.writeFileSync(script, "setTimeout(() => {}, 10000);\n", "utf8");
	try {
		const result = await release(dir, [], { timeoutMs: 150, script });
		assert.equal(result.ok, false);
		assert.equal(result.timedOut, true, "the timeout option's kill is preserved");
		assert.equal(result.killed, true);
		assert.ok(result.signal, "the kill signal is preserved");
		const body = releaseError(result);
		assert.equal(body.ok, false);
		assert.equal(body.code, "timeout");
		assert.equal(body.retryable, true, "an unknown outcome must stay retryable");
		assert.match(body.message, /may already exist/i);
	} finally {
		fs.rmSync(dir, { recursive: true, force: true });
	}
});

test("releaseError keeps completed script failures as non-retryable publish_failed", () => {
	const body = releaseError({ failed: true, timedOut: false, killed: false, signal: null, error: "no token", output: "no token" });
	assert.equal(body.ok, false);
	assert.equal(body.code, "publish_failed");
	assert.equal(body.retryable, false);
	assert.equal(body.error, "no token");
	const index = fs.readFileSync(path.join(here, "..", "index.js"), "utf8");
	assert.ok(index.includes("import { release, releaseError }"));
	assert.ok(index.includes("releaseError(result)"));
	assert.ok(index.includes('code === "timeout" ? 504'), "timeout is returned as 504, not 502 publish_failed");
	assert.equal(errorPayload("timeout", "x").retryable, true);
});

test("the client error-copy table covers every server code", () => {
	const source = fs.readFileSync(path.join(here, "..", "client.js"), "utf8");
	const table = source.match(/const ERR = \{([\s\S]*?)\n\t\t\};/);
	assert.ok(table, "client ERR table found");
	const codes = [...table[1].matchAll(/^\t\t\t([a-z_]+): \[/gm)].map((match) => match[1]);
	assert.ok(codes.length >= 13);
	const clientOnly = new Set(["bad_response", "route_missing", "unknown"]);
	for (const code of codes) assert.ok(KNOWN_CODES.has(code) || clientOnly.has(code), `server knows the client code ${code}`);
	// every server code the client knows how to name should exist in the client table too
	for (const code of ["bad_request", "not_found", "publish_invalid", "publish_in_progress", "publish_failed", "timeout", "rate_limited", "unauthorized", "upstream_unavailable", "network", "internal"]) {
		assert.ok(codes.includes(code), `client has copy for ${code}`);
	}
});

test("publish route uses the per-name gate, stable key, 409 mapping and Retry-After header", () => {
	const source = fs.readFileSync(path.join(here, "..", "index.js"), "utf8");
	assert.ok(source.includes("const publishGate = createPublishGate();"));
	assert.ok(source.includes("publishGate.run(name, idempotencyKey, () => pushToMarket(settings, service, name))"));
	assert.ok(source.includes('body?.idempotencyKey'));
	assert.ok(source.includes('code === "not_found" ? 404'));
	assert.ok(source.includes('errorPayload("publish_in_progress"'));
	assert.ok(source.includes('errorPayload("idempotency_conflict"'));
	assert.ok(source.includes('"retry-after"'));
	// existing summary/single-flight refresh timeouts are still in place
	assert.ok(source.includes("let inflight = null;"));
	assert.ok(source.includes("if (inflight) return inflight;"));
	assert.ok(source.includes("service.summary({ force: true })"));
	assert.ok(source.includes('errorFromException(error)'));
	assert.ok(source.includes("timeout"));
});

test("the real plugin apply() wires the routes and rejects malformed publish bodies with structured JSON (no network)", async () => {
	const routes = new Map();
	let tools = 0;
	const ctx = {
		effect(fn) {
			const dispose = fn();
			return () => {
				if (typeof dispose === "function") dispose();
			};
		},
		on: () => () => {},
		logger: { info() {} },
		get: (name) =>
			name === "connection"
				? {
						fetch: {
							register(spec) {
								routes.set(spec.path, spec);
								return () => routes.delete(spec.path);
							},
						},
					}
				: undefined,
		tools: {
			register() {
				tools += 1;
				return () => {};
			},
		},
	};
	const mod = await import("../index.js");
	const dispose = mod.apply(ctx, { extraPlugins: [], refreshHours: 6 });
	assert.deepEqual([...routes.keys()].sort(), ["/api/plugin-radar/mine", "/api/plugin-radar/publish", "/api/plugin-radar/refresh", "/api/plugin-radar/scan", "/api/plugin-radar/summary"]);
	assert.equal(tools, 1);
	const publish = routes.get("/api/plugin-radar/publish");
	assert.deepEqual(publish.methods, ["POST"]);

	const badJson = await publish.fetch(new Request("http://localhost/api/plugin-radar/publish", { method: "POST", body: "{bad" }));
	assert.equal(badJson.status, 400);
	const badJsonBody = await badJson.json();
	assert.equal(badJsonBody.ok, false);
	assert.equal(badJsonBody.code, "bad_request");
	assert.equal(badJsonBody.retryable, false);
	assert.equal(typeof badJsonBody.error, "string", "raw error string is kept for older clients");

	const noName = await publish.fetch(new Request("http://localhost/api/plugin-radar/publish", { method: "POST", body: JSON.stringify({ idempotencyKey: "x" }) }));
	assert.equal(noName.status, 400);
	assert.equal((await noName.json()).code, "bad_request");
	if (typeof dispose === "function") await dispose();
});
