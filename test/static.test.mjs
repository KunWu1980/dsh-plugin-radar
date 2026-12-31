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
	for (const state of [":hover:not(:disabled)", ":active:not(:disabled)", ":disabled", '[aria-busy="true"]']) {
		assert.ok(client.includes(state), `button state style exists: ${state}`);
	}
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
	for (const needle of ["role: 'alert'", "role: 'status'", "'aria-live': 'polite'", "'aria-busy'", "aria-atomic", "techDetails"]) {
		assert.ok(client.includes(needle), `live semantics present: ${needle}`);
	}
	assert.ok(client.includes("aria-busy': busy ? 'true' : 'false'"));
	assert.ok(client.includes("'aria-busy': 'true', style: { color: C.dim, padding: '24px 2px'"));
	assert.ok(client.includes("err_${known}_title"));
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

test("read requests are abortable, time-bounded and latest-wins", () => {
	assert.ok(client.includes("const READ_TIMEOUT_MS = 45000;"));
	assert.ok(client.includes("new AbortController()"));
	assert.ok(client.includes("clearTimeout(timer)"));
	assert.ok(client.includes("const seqRef = React.useRef(0);"));
	assert.ok(client.includes("seqRef.current !== seq"));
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
	assert.equal(pkg.version, "0.5.0", "release version bumped with the design-baseline changes");
	assert.equal(pkg.dependencies, undefined, "no runtime dependency was added");
	assert.ok(pkg.scripts && pkg.scripts.test, "npm test is wired");
	for (const file of ["lib/errors.mjs", "index.js"]) assert.ok(pkg.files.includes(file) || pkg.files.includes("lib/*.mjs"), `${file} ships`);
	assert.equal(pkg.files.includes("bin/release.mjs"), false, "publish script no longer ships");
});

test("server keeps summary single-flight + existing timeouts and uses the structured error contract on every route", () => {
	assert.ok(index.includes("const errorFromException") || index.includes("errorFromException"));
	assert.equal(index.includes("createPublishGate"), false);
	assert.equal(index.includes("/api/plugin-radar/publish"), false, "the write route is gone");
	assert.equal((index.match(/errorFromException\(error\)/g) || []).length >= 3, true);
	assert.ok(index.includes("let inflight = null;"));
	assert.ok(index.includes("if (inflight) return inflight;"));
	assert.ok(index.includes("inflight = (async () => {"));
	assert.ok(index.includes("service.summary({ force: true })"));
});

test("the removed write path leaves no publish UI or bundle code behind", () => {
	for (const needle of ["publish", "submitMarket", "confirmTitle", "writeBusy", "pr-overlay", "sessionStorage"]) {
		assert.equal(client.includes(needle), false, `client no longer contains ${needle}`);
	}
	assert.equal(index.includes("pushToMarket"), false);
	assert.equal(index.includes("lib/publish"), false);
	for (const needle of ["hidden: tab !== 'mine'", "hidden: tab !== 'installed'", "hidden: tab !== 'trend'"]) assert.ok(client.includes(needle), `all panels mounted: ${needle}`);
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
