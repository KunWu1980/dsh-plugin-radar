/**
 * Structured error contract shared by the radar HTTP routes.
 * Every failed route response carries:
 *   { ok: false, error, code, message, retryable, retryAfter }
 * `error` is kept for older clients; new clients switch on `code` and localize
 * their own copy instead of showing the raw server message. The helper never
 * touches a successful response.
 */

export const KNOWN_CODES = new Set([
	"bad_request",
	"not_found",
	"publish_invalid",
	"publish_in_progress",
	"idempotency_conflict",
	"publish_failed",
	"timeout",
	"rate_limited",
	"unauthorized",
	"upstream_unavailable",
	"network",
	"internal",
]);

const RETRYABLE = new Set(["timeout", "rate_limited", "upstream_unavailable", "network", "publish_in_progress"]);

function retryAfterSeconds(value) {
	const seconds = Number(value);
	return Number.isFinite(seconds) && seconds > 0 ? Math.ceil(seconds) : null;
}

export function errorPayload(code, message, options = {}) {
	const key = KNOWN_CODES.has(code) ? code : "internal";
	const text = String(message || key || "Request failed");
	return {
		ok: false,
		error: text,
		code: key,
		message: text,
		retryable: typeof options.retryable === "boolean" ? options.retryable : RETRYABLE.has(key),
		retryAfter: retryAfterSeconds(options.retryAfter),
	};
}

/** Normalize an arbitrary thrown value (upstream fetch error, fs error, ...) into a known code. */
export function classifyError(error) {
	if (!error) return "internal";
	if (typeof error.code === "string" && KNOWN_CODES.has(error.code)) return error.code;
	const name = String(error.name || "");
	if (name === "AbortError" || name === "TimeoutError") return "timeout";
	const status = Number(error.status) || 0;
	if (status === 400) return "bad_request";
	if (status === 401) return "unauthorized";
	if (status === 403) return error.rateLimited ? "rate_limited" : "unauthorized";
	if (status === 404) return "not_found";
	if (status === 409) return "publish_in_progress";
	if (status === 422) return "publish_invalid";
	if (status === 429) return "rate_limited";
	if (status === 500) return "internal";
	if (status >= 500) return "upstream_unavailable";
	if (name === "TypeError" || error instanceof TypeError) return "network";
	const sys = String(error.code || error.cause?.code || "");
	if (sys === "ETIMEDOUT" || sys === "UND_ERR_CONNECT_TIMEOUT") return "timeout";
	if (sys === "ENOTFOUND" || sys === "ECONNREFUSED" || sys === "ECONNRESET" || /^E(AI_AGAIN|NETUNREACH)$/.test(sys)) return "network";
	if (sys === "ENOENT") return "not_found";
	return "internal";
}

const STATUS_BY_CODE = {
	bad_request: 400,
	not_found: 404,
	publish_invalid: 422,
	publish_in_progress: 409,
	idempotency_conflict: 409,
	publish_failed: 502,
	timeout: 504,
	rate_limited: 429,
	unauthorized: 403,
	upstream_unavailable: 502,
	network: 503,
	internal: 500,
};

/** Convert any thrown value into the route's `{ status, body }` pair. */
export function errorFromException(error) {
	const code = classifyError(error);
	const retryable = typeof error?.retryable === "boolean" ? error.retryable : RETRYABLE.has(code);
	const message = String((error && error.message) || error || code);
	return {
		status: STATUS_BY_CODE[code] || 500,
		body: errorPayload(code, message, { retryable, retryAfter: error?.retryAfter }),
	};
}
