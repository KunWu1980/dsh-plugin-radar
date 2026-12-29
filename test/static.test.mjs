// Static design-review guards for the files this fix touched. These complement
// the behavioral tests in client.test.mjs and do not replace a real browser /
// screen-reader / theme check.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { parseGitSpec } from "../index.js";

const here = path.dirname(fileURLToPath(import.meta.url));
const read = (name) => fs.readFileSync(path.join(here, "..", name), "utf8").replace(/\r\n/g, "\n");
const client = read("client.js");
const index = read("index.js");
const pkg = JSON.parse(read("package.json"));

test("client uses only public host tokens and no legacy aliases", () => {
	for (const legacy of ["label-tertiary", "--dsw-alias-link", "button-primary-fill", "label-primary-foreground"]) {
		assert.equal(client.includes(legacy), false, `legacy token must be gone: ${legacy}`);
	}
	for (const token of [
		"--dsw-alias-label-primary",
		"--dsw-alias-label-secondary",
		"--dsw-alias-brand-primary",
		"--dsw-alias-border-l1",
		"--dsw-alias-border-l2",
		"--dsw-alias-bg-layer-1",
		"--dsw-alias-bg-layer-2",
		"--dsw-alias-state-success-primary",
		"--dsw-alias-state-warn-primary",
		"--dsw-alias-state-error-primary",
	]) {
		assert.ok(client.includes(token), `public token is used: ${token}`);
	}
	// links: brand-primary + underline
	assert.match(client, /const link = \{ color: C\.link, textDecoration: 'underline'/);
	// state colours never paint body copy; only the (aria-hidden) icon glyph is tinted.
	const stateTextColours = client.match(/color:\s*C\.(?:err|warn|ok)\b/g) || [];
	assert.equal(stateTextColours.length, 1, "the only state-coloured text is the decorative '!' icon");
	const iconLine = client.split("\n").find((line) => /color:\s*C\.err\b/.test(line));
	assert.ok(iconLine.includes("aria-hidden"), "that glyph is hidden from assistive tech");
});

test("critical text has a 12px floor, scales with em, and no 9/9.5px coordinates remain", () => {
	assert.equal(/fontSize:\s*\d/.test(client), false, "no numeric-px fontSize literals");
	assert.equal(/\b9(\.5)?px\b/.test(client), false, "no 9/9.5px sizes");
	assert.equal(/fontSize:\s*(9|10|11)(\.\d+)?\b/.test(client), false);
	assert.ok(client.includes("small: 'max(0.86em, 12px)'"));
	assert.ok(client.includes("tiny: 'max(0.78em, 12px)'"));
	assert.ok(client.includes("font-size:max(0.86em,12px)"));
	assert.ok(client.includes("font-size:inherit"));
});

test("no !important and the host focus outline is never suppressed", () => {
	assert.equal(client.includes("!important"), false);
	assert.equal(/outline\s*:\s*(none|0)\b/.test(client), false);
	assert.ok(client.includes(":focus-visible"));
	assert.ok(client.includes("outline-offset"));
	for (const state of [":hover:not(:disabled)", ":active:not(:disabled)", ":disabled", '[aria-busy="true"]', "pr-btn-danger"]) {
		assert.ok(client.includes(state), `button state style exists: ${state}`);
	}
});

test("confirmation is a real modal alertdialog, not second-click arming", () => {
	for (const needle of ["role: 'alertdialog'", "'aria-modal': 'true'", "'aria-labelledby'", "'aria-describedby'", "radar-confirm-title", "radar-confirm-desc", "Escape", "'Tab'", "shiftKey"]) {
		assert.ok(client.includes(needle), `dialog pattern present: ${needle}`);
	}
	assert.equal(client.includes("再点一次确认投稿"), false);
	assert.equal(client.includes("Click again to confirm"), false);
	assert.ok(client.includes("confirmCreate") && client.includes("confirmUpdate") && client.includes("confirmMarket"));
	assert.ok(client.includes("cancelRef"), "initial focus goes to Cancel");
	assert.ok(client.includes("triggerRef"), "focus returns to the trigger");
	// pending confirmation is cleared on tab switches and on new reports
	assert.ok(client.includes("const selectTab = (id) => {") && client.includes("setPendingConfirm(null)"));
	assert.ok(client.includes("// Any fresh report invalidates a half-open confirmation for stale data.\n\t\t\t\tpendingRef.current = null;\n\t\t\t\tsetPendingConfirm(null);\n\t\t\t}, [report]);"));
});

test("main tabs form a complete tablist/tab/tabpanel with roving tabIndex and keyboard support", () => {
	for (const needle of ["role: 'tablist'", "role: 'tab'", "role: 'tabpanel'", "'aria-selected'", "'aria-controls'", "'aria-labelledby'", "tabIndex: tab === id ? 0 : -1", "'aria-label': t('tabsLabel')"]) {
		assert.ok(client.includes(needle), `tab a11y present: ${needle}`);
	}
	for (const key of ["ArrowRight", "ArrowLeft", "'Home'", "'End'"]) assert.ok(client.includes(key), `tab key handler: ${key}`);
	assert.ok(client.includes("radar-tab-${id}") && client.includes("radar-panel-${id}"));
});

test("trend chart: pressed periods, table alternative with zero values, linked disclosure, hidden arrow, TrendList kept", () => {
	for (const needle of ["'aria-pressed': scope === name ? 'true' : 'false'", "role: 'group'", "aria-label': t('chartTitle')", "t('chartPeriods')", "'table'", "'caption'", "scope: 'col'", "scope: 'row'", "String(item.count ?? 0)", "chartTableToggle", "chartColPeriod", "chartColCount"]) {
		assert.ok(client.includes(needle), `chart a11y present: ${needle}`);
	}
	assert.ok(client.includes("'aria-expanded': chartOpen ? 'true' : 'false'"));
	assert.ok(client.includes("'aria-controls': 'radar-chart-panel'"));
	assert.ok(client.includes("id: 'radar-chart-panel'"));
	assert.ok(client.includes("['▸', '▾']") === false);
	assert.ok(client.includes("'aria-hidden': 'true', style: { fontSize: FS.small, color: C.dim } }, chartOpen ? '▾' : '▸'"));
	assert.ok(client.includes("function TrendList(") && client.includes("h(TrendList"));
	assert.ok(client.includes("function TrendChart("));
	// the old alternating label-dropping condition is gone
	assert.equal(client.includes("rows.length > 6 && i % 2"), false);
	// all labels render
	assert.ok(client.includes("item.label"));
});

test("async status roles, aria-live/busy, and error copy are structured", () => {
	for (const needle of ["role: 'alert'", "role: 'status'", "'aria-live': 'polite'", "'aria-busy'", "aria-atomic", "'aria-describedby'", "techDetails"]) {
		assert.ok(client.includes(needle), `live semantics present: ${needle}`);
	}
	assert.ok(client.includes("aria-busy': busy ? 'true' : 'false'"));
	assert.ok(client.includes("'aria-busy': 'true', style: { color: C.dim, padding: '24px 2px'"));
	assert.ok(client.includes("err_${known}_title"));
	assert.ok(client.includes("pub_${known}_hint"));
	assert.ok(client.includes("statusToCode"));
	assert.ok(client.includes("retryAfter"));
	// restart appears only in the dedicated route_missing recovery copy, never as a universal hint
	const restartLines = client.split("\n").filter((line) => line.includes("重启 DSH") || line.includes("restart DSH"));
	assert.equal(restartLines.length, 1);
	assert.ok(restartLines[0].trim().startsWith("route_missing:"));
	assert.ok(client.includes("'route_missing'"));
	assert.equal(client.includes("errorHint"), false);
	assert.equal(client.includes("response.json()"), false, "HTTP status is checked before parsing the body");
	assert.ok(client.includes("await response.text()"));
});

test("read and publish requests are abortable, time-bounded and latest-wins/lock-protected", () => {
	assert.ok(client.includes("const READ_TIMEOUT_MS = 45000;"));
	assert.ok(client.includes("const PUBLISH_TIMEOUT_MS = 330000;"));
	assert.ok(client.includes("new AbortController()"));
	assert.ok(client.includes("clearTimeout(timer)"));
	assert.ok(client.includes("const seqRef = React.useRef(0);"));
	assert.ok(client.includes("seqRef.current !== seq"));
	assert.ok(client.includes("const writeRef = React.useRef(null);"));
	assert.ok(client.includes("idempotencyKey: attempt.key"));
	assert.ok(client.includes("if (writeRef.current === token)"));
	assert.ok(client.includes("sessionStorage"));
	assert.ok(client.includes("isOutcomeUnknown"));
});

test("narrow windows: auto-fit KPI grid, wrapping header/rows, anywhere wrapping, container query", () => {
	assert.ok(client.includes("grid-template-columns:repeat(auto-fit,minmax(min(128px,100%),1fr))"));
	assert.ok(client.includes("@container (max-width:560px)"));
	assert.ok(client.includes("flex-wrap:wrap"));
	assert.ok(client.includes("overflowWrap: 'anywhere'"));
	assert.ok(client.includes("minWidth: 0"));
	// old non-wrapping KPI row / fixed 128px inline flex basis is gone
	assert.equal(client.includes("minWidth: 128"), false);
	const kpi = client.slice(client.indexOf("function Kpi("), client.indexOf("function CommentLine("));
	assert.equal(kpi.includes("flex:"), false, "KPI cards no longer use an inline flex basis");
});

test("global chrome: SVG icon is decorative and package/test metadata stays valid", () => {
	const icon = client.slice(client.indexOf("function RadarIcon()"));
	const svg = icon.slice(0, icon.indexOf("return {"));
	assert.ok(svg.includes("'aria-hidden': 'true'"));
	assert.ok(svg.includes("focusable: 'false'"));
	assert.equal(pkg.version, "0.4.4", "release version bumped with the design-baseline changes");
	assert.equal(pkg.dependencies, undefined, "no runtime dependency was added");
	assert.ok(pkg.scripts && pkg.scripts.test, "npm test is wired");
	for (const file of ["lib/errors.mjs", "lib/publish-gate.mjs", "index.js"]) assert.ok(pkg.files.includes(file) || pkg.files.includes("lib/*.mjs"), `${file} ships`);
});

test("server keeps summary single-flight + existing timeouts and uses the structured error contract on every route", () => {
	assert.ok(index.includes("const errorFromException") || index.includes("errorFromException"));
	assert.ok(index.includes("createPublishGate"));
	assert.equal((index.match(/errorFromException\(error\)/g) || []).length >= 3, true);
	assert.ok(index.includes("let inflight = null;"));
	assert.ok(index.includes("if (inflight) return inflight;"));
	assert.ok(index.includes("inflight = (async () => {"));
	assert.ok(index.includes("service.summary({ force: true })"));
	const publish = read("lib/publish.mjs");
	assert.ok(publish.includes("timeoutMs = 300000"));
	assert.ok(publish.includes("timeout: timeoutMs"));
});

test("second-round regressions: timeouts are unknown, reconcile clears keys, expiry gates resubmit, keys keep random first", () => {
	const publish = read("lib/publish.mjs");
	for (const needle of ["timedOut", "killed", "signal", "export function releaseError", '"timeout"', "retryable: true"]) {
		assert.ok(publish.includes(needle), `publish timeout plumbing: ${needle}`);
	}
	assert.ok(index.includes("import { release, releaseError }"));
	assert.ok(index.includes("releaseError(result)"));
	assert.ok(index.includes('code === "timeout" ? 504'), "timed-out publish maps to 504, not 502 publish_failed");
	assert.ok(client.includes("const IDEMPOTENCY_RETRY_WINDOW_MS = 9 * 60 * 1000;"));
	assert.ok(client.includes("function retryWindowOpen(attempt)"));
	assert.ok(client.includes("reconcileReport(data)"));
	assert.ok(client.includes("reconcilePending") && client.includes("reconcileMerged") && client.includes("reconcileClosed"));
	assert.ok(client.includes("unknownExpired"));
	assert.ok(client.includes("`radar:${random}:${name}`.slice(0, 200)"));
	assert.ok(client.includes("at: Date.now()"));
	assert.ok(client.includes("at: attempt.at || Date.now()"));
	for (const needle of ["hidden: tab !== 'mine'", "hidden: tab !== 'installed'", "hidden: tab !== 'trend'"]) assert.ok(client.includes(needle), `all panels mounted: ${needle}`);
	assert.ok(client.includes("noticeRef"));
	assert.ok(client.includes("focusOutcomeRef"));
	assert.ok(client.includes("focusOutcomeRef.current = 'notice'"));
});

test("codeload archive specs resolve owner/repo and pinned sha without network or manifest repository", () => {
	const archive = parseGitSpec("https://codeload.github.com/owner/dsh-books-plugin/tar.gz/0dee96b7af249f42b0247149ec6612f7f72a38d5");
	assert.equal(archive.slug, "owner/dsh-books-plugin");
	assert.equal(archive.owner, "owner");
	assert.equal(archive.repo, "dsh-books-plugin");
	assert.equal(archive.ref, "0dee96b7af249f42b0247149ec6612f7f72a38d5");
	assert.equal(parseGitSpec("github:owner/repo#abc123").slug, "owner/repo");
	assert.equal(parseGitSpec("https://github.com/owner//repo.git").slug, "owner/repo");
});

test("host augments the default CA store with system roots for local TLS interception", () => {
	assert.ok(index.includes('import * as tls from "node:tls"'));
	assert.ok(index.includes('tls.getCACertificates("system")'));
	assert.ok(index.includes("tls.setDefaultCACertificates(merged)"));
	assert.ok(index.includes("trustSystemCertificates();"));
});
