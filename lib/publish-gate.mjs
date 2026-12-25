/**
 * Process-wide write gate for market submissions.
 *
 * - One in-flight submission per plugin name. A second caller (another card,
 *   a double click, or another browser tab hitting the same host) gets a
 *   conflict instead of starting a second release.
 * - A caller-supplied idempotency key makes a repeated request replay the
 *   in-flight execution or the completed result for a short window instead of
 *   running the release again. Two different names must never share a key and
 *   two different keys must never share an in-flight submission: both are 409.
 * - The lock is released only by the operation that acquired it.
 */

export function createPublishGate({ now = () => Date.now(), ttlMs = 10 * 60 * 1000, conflictRetryAfter = 5 } = {}) {
	const locks = new Map(); // name -> { token, key }
	const results = new Map(); // idempotency key -> { name, value, at }
	const inflight = new Map(); // idempotency key -> { name, promise }

	const prune = () => {
		const at = now();
		for (const [key, entry] of results) {
			if (at - entry.at >= ttlMs) results.delete(key);
		}
	};

	const conflict = (reason, retryAfter) => ({ state: "conflict", reason, retryAfter });

	return {
		async run(name, key, execute) {
			prune();
			if (typeof name !== "string" || !name) throw new TypeError("publish gate needs a plugin name");
			if (typeof execute !== "function") throw new TypeError("publish gate needs an execute function");
			const idem = typeof key === "string" && key ? key : null;

			if (idem) {
				const seen = results.get(idem);
				if (seen) {
					if (seen.name !== name) return conflict("key_reuse", 0);
					return { state: "completed", value: seen.value, replayed: true };
				}
				const pending = inflight.get(idem);
				if (pending) {
					if (pending.name !== name) return conflict("key_reuse", 0);
					// Same caller retrying while the first request is still running:
					// join it and deliver the single outcome to both.
					const value = await pending.promise;
					return { state: "completed", value, replayed: true, joined: true };
				}
			}
			if (locks.has(name)) return conflict("in_progress", conflictRetryAfter);

			const token = {};
			locks.set(name, { token, key: idem });
			const execution = (async () => execute())();
			if (idem) inflight.set(idem, { name, promise: execution });
			try {
				const value = await execution;
				if (idem) results.set(idem, { name, value, at: now() });
				return { state: "completed", value };
			} finally {
				const held = locks.get(name);
				if (held && held.token === token) locks.delete(name);
				if (idem) {
					const pending = inflight.get(idem);
					if (pending && pending.promise === execution) inflight.delete(idem);
				}
				prune();
			}
		},
		isLocked(name) {
			return locks.has(name);
		},
	};
}
