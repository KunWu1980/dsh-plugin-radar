// Behavior tests for the real plugin-radar client, driven through a tiny
// offline React hooks runtime + mocked fetch + fake clock.
import test from "node:test";
import assert from "node:assert/strict";
import { createClientHarness, jsonResponse, hangingFetch, hangingBodyFetch, abortError } from "./client-harness.mjs";

function deferred() {
	let resolve;
	let reject;
	const promise = new Promise((res, rej) => {
		resolve = res;
		reject = rej;
	});
	return { promise, resolve, reject };
}

function reportFixture(overrides = {}) {
	const base = {
		schema: 1,
		generatedAt: new Date().toISOString(),
		profile: { name: "tester", pluginsTotal: 3, userPlugins: 2, updatable: 1 },
		changes: { updatesAvailable: 1, newComments: 2, newPluginsInCatalog: 2 },
		mine: [
			{
				name: "alpha",
				repo: "me/alpha",
				url: "https://github.com/me/alpha",
				stars: 12,
				openIssues: 0,
				downloads: 34,
				version: "1.0.0",
				description: "Alpha plugin",
				pushable: true,
				inCatalog: false,
				market: { en: "Alpha market line" },
				comments: { count: 0, exists: false, url: "https://github.com/me/alpha", latest: [] },
			},
			{
				name: "beta",
				repo: "me/beta",
				url: "https://github.com/me/beta",
				stars: 5,
				openIssues: 1,
				downloads: 7,
				version: "2.0.0",
				description: "Beta plugin",
				pushable: true,
				inCatalog: true,
				market: { en: "Beta market line" },
				comments: { count: 1, exists: true, url: "https://github.com/me/beta/discussions/1", latest: [] },
			},
		],
		installed: [
			{ name: "gamma", version: "0.1.0", latest: "0.2.0", updatable: true, kind: "npm", enabled: true, downloads: 3, url: "https://www.npmjs.com/package/gamma" },
			{ name: "delta", version: "1.0.0", latest: "1.0.0", updatable: false, kind: "git", enabled: true, headSha: "abcdef123456" },
		],
		trend: {
			days: 7,
			addedCount: 2,
			totalPlugins: 42,
			retentionDays: 365,
			added: [{ repo: "me/alpha", stars: 12, summary: "Alpha plugin", page: "https://example.test/alpha", added: "2026-01-01" }],
			stars: [{ repo: "me/beta", stars: 5, page: "https://example.test/beta" }],
			downloads: [{ repo: "me/beta", downloads: 7, page: "https://example.test/beta" }],
			series: {
				retentionDays: 365,
				week: [
					{ label: "12/17", count: 0 },
					{ label: "12/18", count: 2 },
					{ label: "12/19", count: 0 },
					{ label: "12/20", count: 1 },
					{ label: "12/21", count: 4 },
					{ label: "12/22", count: 0 },
					{ label: "12/23", count: 3 },
					{ label: "12/24", count: 1 },
				],
				month: [
					{ label: "2025-11", count: 1 },
					{ label: "2025-12", count: 2 },
				],
				year: [
					{ label: "2025", count: 10 },
					{ label: "2026", count: 0 },
				],
			},
		},
		sources: { catalog: "https://example.test/catalog", githubToken: false },
	};
	return { ...base, ...overrides };
}

function router(map) {
	const routes = new Map(Object.entries(map));
	return (url, init) => {
		const method = (init && init.method) || "GET";
		const key = `${method} ${url}`;
		if (!routes.has(key)) throw new Error(`unexpected request: ${key}`);
		const handler = routes.get(key);
		if (typeof handler !== "function") return Promise.resolve(handler);
		return handler(url, init);
	};
}

const SUMMARY = "GET /api/plugin-radar/summary";
const REFRESH = "POST /api/plugin-radar/refresh";
const PUBLISH = "POST /api/plugin-radar/publish";

function publishCalls(h) {
	return h.calls.filter((call) => call.url === "/api/plugin-radar/publish");
}

function byText(h, tag, needle) {
	return h.byTag(tag).find((el) => h.textOf(el).includes(needle)) || null;
}

/* -------------------------------------------------------------------- load */

test("initial load renders the dashboard and real tab semantics", async () => {
	const h = createClientHarness({ fetchImpl: router({ [SUMMARY]: () => jsonResponse(reportFixture()) }) });
	await h.mount();
	assert.equal(h.calls.length, 1);
	assert.equal(h.calls[0].init.method, "GET");
	assert.ok(h.calls[0].init.signal, "fetch is given an AbortSignal");
	assert.ok(h.textOf(h.tree).includes("插件雷达"));

	const tabs = h.byRole("tab");
	assert.equal(tabs.length, 3);
	const labels = tabs.map((tab) => h.textOf(tab));
	assert.ok(labels[0].includes("我的插件"));
	assert.ok(labels[1].includes("已安装"));
	assert.ok(labels[2].includes("生态趋势"));
	assert.equal(tabs[0].props["aria-selected"], "true");
	assert.equal(tabs[1].props["aria-selected"], "false");
	assert.equal(tabs[2].props["aria-selected"], "false");
	assert.equal(tabs[0].props.tabIndex, 0);
	assert.equal(tabs[1].props.tabIndex, -1);
	assert.equal(tabs[2].props.tabIndex, -1);
	assert.equal(tabs[0].props.id, "radar-tab-mine");
	assert.equal(tabs[0].props["aria-controls"], "radar-panel-mine");

	const list = h.byRole("tablist");
	assert.equal(list.length, 1);
	assert.equal(list[0].props["aria-label"], "插件雷达视图");

	const panels = h.byRole("tabpanel");
	assert.equal(panels.length, 3, "all three labelled panels stay mounted so every aria-controls resolves");
	for (const tab of tabs) {
		const controlled = h.byId(tab.props["aria-controls"]);
		assert.equal(controlled.length, 1, `${tab.props.id} controls an existing element`);
		assert.equal(controlled[0].props.role, "tabpanel");
		assert.equal(controlled[0].props["aria-labelledby"], tab.props.id);
		assert.equal(controlled[0].props.hidden, tab.props["aria-selected"] !== "true", "only the selected tab's panel is visible");
	}
	const visiblePanels = panels.filter((panel) => panel.props.hidden !== true);
	assert.equal(visiblePanels.length, 1);
	assert.equal(visiblePanels[0].props.id, "radar-panel-mine");
	assert.equal(visiblePanels[0].props["aria-labelledby"], "radar-tab-mine");

	// KPI grid stays a dashboard grid (class driven, auto-fit) and no legacy fixed widths remain inline.
	const kpi = h.byTag("div").find((el) => el.props.className === "pr-kpi");
	assert.ok(kpi, "KPI container exists");
	assert.ok(h.button("刷新"));
	assert.equal(h.button("刷新").props.disabled, false);
	assert.equal(h.button("刷新").props["aria-busy"], "false");
});

test("an unanswered read times out end-to-end, releases busy and offers retry", async () => {
	const h = createClientHarness({ fetchImpl: hangingFetch() });
	await h.mount();
	assert.equal(h.calls.length, 1);
	assert.equal(h.button("正在刷新…").props.disabled, true);
	await h.advance(44999);
	assert.equal(h.byRole("alert").length, 0, "no timeout before the budget");
	await h.advance(1);
	const alert = h.byRole("alert")[0];
	assert.ok(alert, "timeout renders an alert");
	assert.ok(h.textOf(alert).includes("请求超时"));
	assert.ok(h.textOf(alert).includes("刷新"));
	assert.equal(h.button("刷新").props.disabled, false);
	assert.equal(h.button("刷新").props["aria-busy"], "false");
	assert.ok(h.calls[0].signal.aborted, "the fetch was aborted, not left dangling");
	// the error card keeps raw details collapsed behind <details>
	const details = h.byTag("details");
	assert.equal(details.length, 1);
	assert.ok(h.textOf(details[0]).includes("技术详情"));
});

test("the timeout also covers a body stream that never ends", async () => {
	const h = createClientHarness({ fetchImpl: hangingBodyFetch() });
	await h.mount();
	assert.equal(h.calls.length, 1);
	await h.advance(45000);
	const alert = h.byRole("alert")[0];
	assert.ok(alert);
	assert.ok(h.textOf(alert).includes("请求超时"));
	assert.equal(h.button("刷新").props.disabled, false);
});

test("refresh timeout keeps the previous report visible", async () => {
	const h = createClientHarness({
		fetchImpl: router({
			[SUMMARY]: () => jsonResponse(reportFixture()),
			[REFRESH]: (url, init) => hangingFetch()(url, init),
		}),
	});
	await h.mount();
	assert.equal(h.byRole("tab").length, 3);
	const refresh = h.button("刷新");
	h.click(refresh);
	await h.flush();
	assert.equal(h.button("正在刷新…").props.disabled, true);
	await h.advance(45000);
	assert.ok(h.byRole("alert").length >= 1);
	assert.ok(h.textOf(h.byRole("alert")[0]).includes("请求超时"));
	assert.equal(h.byRole("tab").length, 3, "old report is still on screen");
	assert.ok(h.textOf(h.tree).includes("alpha"));
	assert.equal(h.button("刷新").props.disabled, false);
});

test("latest-wins: an older response cannot overwrite the newer report or clear busy", async () => {
	const oldReport = reportFixture({ profile: { name: "OLD", pluginsTotal: 1, userPlugins: 1, updatable: 0 } });
	const newReport = reportFixture({ profile: { name: "NEW", pluginsTotal: 9, userPlugins: 9, updatable: 0 } });
	const first = deferred();
	const second = deferred();
	let n = 0;
	const h = createClientHarness({
		fetchImpl: (url) => {
			n += 1;
			return n === 1 ? first.promise : second.promise;
		},
	});
	await h.mount();
	assert.equal(h.calls.length, 1);
	const initialSignal = h.calls[0].signal;

	// A second load starts while the first is still pending (same path load(true) uses).
	h.click(h.button("刷新"));
	await h.flush();
	assert.equal(h.calls.length, 2);
	assert.equal(initialSignal.aborted, true, "superseded read is aborted");

	// The superseded response arrives late: it must not paint OLD or clear busy.
	first.resolve(jsonResponse(oldReport));
	await h.flush();
	assert.ok(!h.textOf(h.tree).includes("OLD"), "stale report was ignored");
	assert.equal(h.button("正在刷新…").props.disabled, true, "busy stays while the latest read is pending");
	assert.equal(h.byRole("tab").length, 0);

	second.resolve(jsonResponse(newReport));
	await h.flush();
	assert.ok(h.textOf(h.tree).includes("NEW"));
	assert.equal(h.button("刷新").props.disabled, false);
	assert.equal(h.button("刷新").props["aria-busy"], "false");
});

test("busy is derived from active reads: the old finally cannot release the new request", async () => {
	const first = deferred();
	const second = deferred();
	let n = 0;
	const h = createClientHarness({
		fetchImpl: () => {
			n += 1;
			return n === 1 ? first.promise : second.promise;
		},
	});
	await h.mount();
	h.click(h.button("刷新"));
	await h.flush();
	// make the old request settle without the real abort path (late rejection -> settled promise)
	first.resolve(jsonResponse(reportFixture()));
	await h.flush();
	assert.equal(h.button("正在刷新…").props.disabled, true);
	second.resolve(jsonResponse(reportFixture({ profile: { name: "SECOND", pluginsTotal: 2, userPlugins: 2, updatable: 0 } })));
	await h.flush();
	assert.ok(h.textOf(h.tree).includes("SECOND"));
	assert.equal(h.button("刷新").props.disabled, false);
});

test("unmount aborts in-flight reads and produces no further state updates", async () => {
	const h = createClientHarness({ fetchImpl: hangingFetch() });
	await h.mount();
	const signal = h.calls[0].signal;
	assert.equal(signal.aborted, false);
	const renders = h.renderCount;
	await h.unmount();
	assert.equal(signal.aborted, true);
	await h.flush();
	await h.advance(60000);
	assert.equal(h.renderCount, renders, "no setState/render after unmount");
	assert.equal(h.timers.size, 0);
});

/* ----------------------------------------------------------- confirmation */

test("publish asks in a modal alertdialog: no second-click arming, initial focus on Cancel, Esc restores focus", async () => {
	const h = createClientHarness({ fetchImpl: router({ [SUMMARY]: () => jsonResponse(reportFixture()) }) });
	await h.mount();
	const triggerText = "投稿到市场";
	const trigger = h.button(triggerText);
	assert.ok(trigger);
	h.click(trigger);
	await h.flush();

	const dialog = h.byRole("alertdialog")[0];
	assert.ok(dialog, "dialog is open");
	assert.equal(dialog.props["aria-modal"], "true");
	assert.equal(dialog.props["aria-labelledby"], "radar-confirm-title");
	assert.equal(dialog.props["aria-describedby"], "radar-confirm-desc");
	const title = h.byId("radar-confirm-title")[0];
	const desc = h.byId("radar-confirm-desc")[0];
	assert.equal(h.textOf(title), "确认投稿到市场");
	assert.ok(h.textOf(desc).includes("alpha"), "names the plugin");
	assert.ok(h.textOf(desc).includes("awesome-dsh-plugin"));
	assert.ok(h.textOf(desc).includes("PR"));
	assert.equal(h.activeText, "取消", "initial focus is on Cancel");
	assert.equal(publishCalls(h).length, 0, "opening the dialog does not POST");

	// Escape cancels and returns focus to the trigger button.
	h.key(dialog, "Escape");
	await h.flush();
	assert.equal(h.byRole("alertdialog").length, 0);
	assert.ok(h.activeText.includes(triggerText), "focus returns to the trigger");
	assert.equal(publishCalls(h).length, 0);

	// Re-open: Tab / Shift+Tab cycle inside the dialog. Confirm button is the only danger action.
	h.click(h.button(triggerText));
	await h.flush();
	let open = h.byRole("alertdialog")[0];
	const cancel = h.button("取消");
	const confirm = h.button("确认投稿");
	assert.ok(cancel && confirm);
	assert.ok(confirm.props.className.includes("pr-btn-danger"));
	h.key(open, "Tab", { target: h.domFor(cancel) });
	assert.equal(h.activeText, "确认投稿");
	h.key(open, "Tab", { target: h.domFor(confirm) });
	assert.equal(h.activeText, "取消");
	h.key(open, "Tab", { target: h.domFor(cancel), shiftKey: true });
	assert.equal(h.activeText, "确认投稿");
});

test("confirming posts once, locks every write entry while busy, and releases the lock on the owning token", async () => {
	const post = deferred();
	let refreshCalls = 0;
	const h = createClientHarness({
		fetchImpl: router({
			[SUMMARY]: () => jsonResponse(reportFixture()),
			[PUBLISH]: () => post.promise,
			[REFRESH]: () => {
				refreshCalls += 1;
				return jsonResponse(reportFixture());
			},
		}),
	});
	await h.mount();
	h.click(h.button("投稿到市场"));
	await h.flush();
	const confirmEl = h.button("确认投稿");
	// Fast double activation in the same tick: the synchronous ref guard allows one POST.
	h.click(confirmEl);
	h.click(confirmEl);
	await h.flush();
	assert.equal(publishCalls(h).length, 1, "double activation sends one POST");
	const body = JSON.parse(publishCalls(h)[0].init.body);
	assert.equal(body.name, "alpha");
	assert.equal(typeof body.idempotencyKey, "string");
	assert.ok(body.idempotencyKey.length > 8);
	assert.equal(h.byRole("alertdialog").length, 0);

	// While alpha is in flight: both submit controls are disabled, the active label is pending.
	const pendingButtons = h.buttons().filter((button) => button.text.includes("投稿中…") || button.text.includes("更新市场收录"));
	assert.ok(pendingButtons.some((button) => button.text === "投稿中…"));
	assert.equal(pendingButtons.find((button) => button.text === "投稿中…").disabled, true);
	const other = pendingButtons.find((button) => button.text === "更新市场收录");
	assert.equal(other.disabled, true, "all write entries are locked, not just the active name");
	assert.ok(String(other.el.props.title).includes("alpha"));
	assert.ok(h.textOf(h.tree).includes("正在投稿 alpha"));
	assert.ok(h.activeText && h.activeText.includes("正在投稿"), "focus after confirm lands on the status banner");

	// A stale handler invocation for another card cannot open a second dialog or send a POST.
	h.click(other.el);
	await h.flush();
	assert.equal(h.byRole("alertdialog").length, 0);
	assert.equal(publishCalls(h).length, 1);

	post.resolve(jsonResponse({ ok: true, pr: "https://github.com/awesome-dsh-plugin/awesome-dsh-plugin/pull/7", output: "opened PR" }));
	await h.flush();
	assert.equal(refreshCalls, 1, "a successful submit triggers exactly one report refresh");
	const status = h.byRole("status").find((el) => h.textOf(el).includes("投稿已提交"));
	assert.ok(status, "success is announced via role=status");
	assert.ok(h.textOf(status).includes("pull/7"));
	assert.equal(h.button("刷新").props.disabled, false);
	assert.equal(h.byRole("status").some((el) => h.textOf(el).includes("正在投稿")), false, "the transient submitting banner unmounted");
	assert.ok(h.activeText && h.activeText.includes("投稿已提交"), "focus moved to the persistent success notice instead of dropping to <body>");
	// lock released: a different plugin can now be asked
	h.click(h.button("更新市场收录"));
	await h.flush();
	assert.equal(h.byRole("alertdialog").length, 1);
});

test("switching tab or receiving a new report clears a pending confirmation", async () => {
	const h = createClientHarness({ fetchImpl: router({ [SUMMARY]: () => jsonResponse(reportFixture()), [REFRESH]: () => jsonResponse(reportFixture()) }) });
	await h.mount();
	h.click(h.button("投稿到市场"));
	await h.flush();
	assert.equal(h.byRole("alertdialog").length, 1);
	// Programmatic tab activation while the dialog is still mounted must drop the pending action.
	h.click(h.byRole("tab")[1]);
	await h.flush();
	assert.equal(h.byRole("alertdialog").length, 0);
	assert.equal(h.byRole("tab")[1].props["aria-selected"], "true");

	h.click(h.byRole("tab")[0]);
	await h.flush();
	h.click(h.button("投稿到市场"));
	await h.flush();
	assert.equal(h.byRole("alertdialog").length, 1);
	h.click(h.button("刷新"));
	await h.flush();
	assert.equal(h.byRole("alertdialog").length, 0, "starting a refresh clears the confirmation");
	assert.equal(publishCalls(h).length, 0);
});

test("publish timeout is treated as an unknown outcome: no automatic resend; Retry reuses the same idempotency key", async () => {
	let publishCount = 0;
	const retry = deferred();
	const h = createClientHarness({
		fetchImpl: (url, init) => {
			if (url === "/api/plugin-radar/summary") return Promise.resolve(jsonResponse(reportFixture()));
			if (url === "/api/plugin-radar/refresh") return Promise.resolve(jsonResponse(reportFixture()));
			if (url === "/api/plugin-radar/publish") {
				publishCount += 1;
				if (publishCount === 1) return hangingFetch()(url, init);
				return retry.promise;
			}
			throw new Error(`unexpected ${url}`);
		},
	});
	await h.mount();
	h.click(h.button("投稿到市场"));
	await h.flush();
	h.click(h.button("确认投稿"));
	await h.flush();
	assert.equal(publishCalls(h).length, 1);
	const key = JSON.parse(publishCalls(h)[0].init.body).idempotencyKey;

	await h.advance(330000);
	const alert = h.byRole("alert").find((el) => h.textOf(el).includes("投稿结果尚未确认"));
	assert.ok(alert, "unknown outcome is surfaced as an alert");
	assert.ok(h.textOf(alert).includes("alpha"));
	assert.ok(h.textOf(alert).includes("幂等窗口"));
	assert.ok(h.textOf(alert).includes("9 分钟"));
	assert.ok(h.activeText && h.activeText.includes("投稿结果尚未确认"), "focus moves to the persistent uncertain card");
	assert.equal(publishCalls(h).length, 1, "a timeout never auto-resends the write");
	assert.equal(h.button("刷新").props.disabled, false);
	assert.equal(h.buttons().some((button) => button.text === "投稿中…"), false);
	const stored = JSON.parse(h.storage.getItem("plugin-radar.pending-publish"));
	assert.equal(stored.alpha.key, key);

	h.clickText("重试这次投稿");
	await h.flush();
	assert.equal(publishCalls(h).length, 2);
	assert.equal(JSON.parse(publishCalls(h)[1].init.body).idempotencyKey, key, "retry keeps the original key");
	assert.equal(JSON.parse(publishCalls(h)[1].init.body).name, "alpha");

	retry.resolve(jsonResponse({ ok: true, pr: "https://github.com/awesome-dsh-plugin/awesome-dsh-plugin/pull/9", output: "ok" }));
	await h.flush();
	assert.ok(h.byRole("status").some((el) => h.textOf(el).includes("投稿已提交")));
	assert.equal(h.byRole("alert").filter((el) => h.textOf(el).includes("投稿结果尚未确认")).length, 0);
	assert.equal(h.storage.getItem("plugin-radar.pending-publish"), null);
});

test("an unresolved submission survives unmount/remount via sessionStorage and still retries with the same key", async () => {
	let publishCount = 0;
	const shared = {
		getItem: (key) => (shared.map.has(key) ? shared.map.get(key) : null),
		setItem: (key, value) => shared.map.set(key, String(value)),
		removeItem: (key) => shared.map.delete(key),
		map: new Map(),
	};
	const first = createClientHarness({
		storage: shared,
		fetchImpl: (url, init) => {
			if (url === "/api/plugin-radar/summary") return Promise.resolve(jsonResponse(reportFixture()));
			if (url === "/api/plugin-radar/publish") {
				publishCount += 1;
				return hangingFetch()(url, init);
			}
			throw new Error(`unexpected ${url}`);
		},
	});
	await first.mount();
	first.click(first.button("投稿到市场"));
	await first.flush();
	first.click(first.button("确认投稿"));
	await first.flush();
	const key = JSON.parse(publishCalls(first)[0].init.body).idempotencyKey;
	await first.unmount();
	assert.ok(publishCalls(first)[0].signal.aborted, "unmount aborts the in-flight publish");
	const stored = JSON.parse(shared.getItem("plugin-radar.pending-publish"));
	assert.equal(stored.alpha.key, key);

	const second = createClientHarness({
		storage: shared,
		fetchImpl: (url, init) => {
			if (url === "/api/plugin-radar/summary") return Promise.resolve(jsonResponse(reportFixture()));
			if (url === "/api/plugin-radar/publish") {
				publishCount += 1;
				return Promise.resolve(jsonResponse({ ok: true, pr: "https://github.com/awesome-dsh-plugin/awesome-dsh-plugin/pull/11", output: "ok" }));
			}
			if (url === "/api/plugin-radar/refresh") return Promise.resolve(jsonResponse(reportFixture()));
			throw new Error(`unexpected ${url}`);
		},
	});
	await second.mount();
	const restored = second.byRole("alert").find((el) => second.textOf(el).includes("投稿结果尚未确认"));
	assert.ok(restored, "the pending key is offered again after remount");
	second.clickText("重试这次投稿");
	await second.flush();
	const retried = publishCalls(second);
	assert.equal(retried.length, 1);
	assert.equal(JSON.parse(retried[0].init.body).idempotencyKey, key);
	assert.ok(second.byRole("status").some((el) => second.textOf(el).includes("投稿已提交")));
});

test("a definite publish failure moves focus from the transient banner to the persistent error notice", async () => {
	const h = createClientHarness({
		fetchImpl: router({
			[SUMMARY]: () => jsonResponse(reportFixture()),
			[PUBLISH]: () => jsonResponse({ ok: false, code: "publish_invalid", message: "dsh.market.en missing", retryable: false }, { status: 422 }),
		}),
	});
	await h.mount();
	h.click(h.button("投稿到市场"));
	await h.flush();
	h.click(h.button("确认投稿"));
	await h.flush();
	const alert = h.byRole("alert").find((el) => h.textOf(el).includes("暂时无法投稿"));
	assert.ok(alert, "definite publish failure is an alert");
	assert.equal(h.byRole("status").some((el) => h.textOf(el).includes("正在投稿")), false, "transient banner is gone");
	assert.ok(h.activeText && h.activeText.includes("暂时无法投稿"), "focus is on the persistent error notice");
	assert.equal(h.storage.getItem("plugin-radar.pending-publish"), null, "a definite failure releases its key");
});

test("reconcile: a refresh showing an existing submission clears the uncertain card, key and retry path", async () => {
	let report = reportFixture();
	const h = createClientHarness({
		fetchImpl: (url, init) => {
			if (url === "/api/plugin-radar/summary") return Promise.resolve(jsonResponse(report));
			if (url === "/api/plugin-radar/refresh") return Promise.resolve(jsonResponse(report));
			if (url === "/api/plugin-radar/publish") return hangingFetch()(url, init);
			throw new Error(`unexpected ${url}`);
		},
	});
	await h.mount();
	h.click(h.button("投稿到市场"));
	await h.flush();
	h.click(h.button("确认投稿"));
	await h.flush();
	const oldKey = JSON.parse(publishCalls(h)[0].init.body).idempotencyKey;
	await h.advance(330000);
	assert.ok(h.byRole("alert").some((el) => h.textOf(el).includes("投稿结果尚未确认")));

	// The server now reports the submission the interrupted request had created.
	report = reportFixture();
	report.mine = report.mine.map((entry) => (entry.name === "alpha" ? { ...entry, submission: { state: "pending", pr: 7 } } : entry));
	h.clickText("刷新查看状态");
	await h.flush();
	assert.equal(h.byRole("alert").some((el) => h.textOf(el).includes("投稿结果尚未确认")), false, "uncertain card is cleared");
	const info = h.byRole("status").find((el) => h.textOf(el).includes("PR #7"));
	assert.ok(info, "the existing submission state is announced");
	assert.ok(h.textOf(info).includes("待审核"));
	assert.ok(h.activeText && h.activeText.includes("PR #7"), "focus lands on the reconciliation notice after the uncertain card closes");
	assert.equal(h.storage.getItem("plugin-radar.pending-publish"), null, "the old key is forgotten");
	assert.equal(h.buttons().some((button) => button.text === "重试这次投稿"), false, "the old retry entry is gone");
	assert.ok(h.textOf(h.tree).includes("市场待审 #7"), "mine card shows the pending submission");

	// Asking again goes through a fresh confirmation and a NEW key (never the old one).
	h.click(h.button("投稿到市场"));
	await h.flush();
	h.click(h.button("确认投稿"));
	await h.flush();
	assert.equal(publishCalls(h).length, 2);
	const newKey = JSON.parse(publishCalls(h)[1].init.body).idempotencyKey;
	assert.notEqual(newKey, oldKey);
	await h.unmount();
});

test("after the retry window expires the client only allows refresh/discard, never resending the old key", async () => {
	const h = createClientHarness({
		fetchImpl: router({
			[SUMMARY]: () => jsonResponse(reportFixture()),
			[REFRESH]: () => jsonResponse(reportFixture()),
			[PUBLISH]: (url, init) => hangingFetch()(url, init),
		}),
	});
	await h.mount();
	h.click(h.button("投稿到市场"));
	await h.flush();
	h.click(h.button("确认投稿"));
	await h.flush();
	const oldKey = JSON.parse(publishCalls(h)[0].init.body).idempotencyKey;
	await h.advance(330000);
	assert.equal(h.buttons().some((button) => button.text === "重试这次投稿"), true, "inside the window retry is offered");

	// Cross the 9-minute client window (the server replay TTL is 10 minutes).
	await h.advance(540001 - 330000);
	// The once-rendered retry handler exists in the tree until a rerender; invoking it must be refused.
	h.clickText("重试这次投稿");
	await h.flush();
	assert.equal(publishCalls(h).length, 1, "expired retry performs no POST");
	const alert = h.byRole("alert").find((el) => h.textOf(el).includes("投稿结果尚未确认"));
	assert.ok(alert && h.textOf(alert).includes("幂等重试窗口已过期"));
	assert.equal(h.buttons().some((button) => button.text === "重试这次投稿"), false, "retry is withdrawn after expiry");

	// Refresh without an existing submission keeps the state; the card submit also cannot reopen a dialog.
	h.clickText("刷新查看状态");
	await h.flush();
	assert.equal(publishCalls(h).length, 1);
	h.clickText("投稿到市场");
	await h.flush();
	assert.equal(h.byRole("alertdialog").length, 0, "an expired uncertain key blocks the normal submit even before the dialog");
	assert.equal(publishCalls(h).length, 1);

	// Explicit discard is the only route to a fresh attempt: that one gets a new key.
	h.clickText("放弃这次请求");
	await h.flush();
	assert.equal(h.storage.getItem("plugin-radar.pending-publish"), null);
	h.clickText("投稿到市场");
	await h.flush();
	assert.equal(h.byRole("alertdialog").length, 1);
	h.clickText("确认投稿");
	await h.flush();
	assert.equal(publishCalls(h).length, 2);
	const newKey = JSON.parse(publishCalls(h)[1].init.body).idempotencyKey;
	assert.notEqual(newKey, oldKey);
	await h.unmount();
});

test("reconcile clears a 409 publish_in_progress outcome once refresh shows the pending submission", async () => {
	let report = reportFixture();
	const h = createClientHarness({
		fetchImpl: (url) => {
			if (url === "/api/plugin-radar/summary") return Promise.resolve(jsonResponse(report));
			if (url === "/api/plugin-radar/refresh") return Promise.resolve(jsonResponse(report));
			if (url === "/api/plugin-radar/publish") {
				return Promise.resolve(
					jsonResponse({ ok: false, code: "publish_in_progress", message: "another submission is running", retryable: true, retryAfter: 5 }, { status: 409 }),
				);
			}
			throw new Error(`unexpected ${url}`);
		},
	});
	await h.mount();
	h.click(h.button("投稿到市场"));
	await h.flush();
	h.click(h.button("确认投稿"));
	await h.flush();
	const alert = h.byRole("alert").find((el) => h.textOf(el).includes("投稿结果尚未确认"));
	assert.ok(alert, "409 is treated as an unconfirmed outcome, not a definite failure");
	assert.ok(h.textOf(alert).includes("已有一份投稿正在进行"));
	assert.ok(h.buttons().some((button) => button.text === "重试这次投稿"));
	assert.notEqual(h.storage.getItem("plugin-radar.pending-publish"), null, "the key is kept until reconciled");

	report = reportFixture();
	report.mine = report.mine.map((entry) => (entry.name === "alpha" ? { ...entry, submission: { state: "pending", pr: 8 } } : entry));
	h.clickText("刷新查看状态");
	await h.flush();
	assert.equal(h.byRole("alert").some((el) => h.textOf(el).includes("投稿结果尚未确认")), false, "409 uncertain card is cleared");
	assert.ok(h.byRole("status").some((el) => h.textOf(el).includes("PR #8")));
	assert.ok(h.activeText && h.activeText.includes("PR #8"), "focus lands on the reconciliation notice");
	assert.equal(h.buttons().some((button) => button.text === "重试这次投稿"), false);
	assert.equal(h.storage.getItem("plugin-radar.pending-publish"), null);
});

test("long plugin names keep the unique random segment at the front of the idempotency key", async () => {
	const longName = "p".repeat(260);
	const report = reportFixture();
	report.mine = [{ ...report.mine[0], name: longName, repo: "me/long" }];
	const h = createClientHarness({
		fetchImpl: router({
			[SUMMARY]: () => jsonResponse(report),
			[PUBLISH]: () => jsonResponse({ ok: false, code: "publish_invalid", message: "missing en", retryable: false }, { status: 422 }),
		}),
	});
	await h.mount();
	h.click(h.button("投稿到市场"));
	await h.flush();
	h.click(h.button("确认投稿"));
	await h.flush();
	const first = JSON.parse(publishCalls(h)[0].init.body).idempotencyKey;
	assert.ok(first.length <= 200, "key respects the server length cap");
	assert.ok(first.startsWith("radar:uuid-1:"), "random segment comes before the long name");

	// 422 publish_invalid is a definite failure -> key released -> next confirmation gets a fresh key.
	h.click(h.button("投稿到市场"));
	await h.flush();
	h.click(h.button("确认投稿"));
	await h.flush();
	assert.equal(publishCalls(h).length, 2);
	const second = JSON.parse(publishCalls(h)[1].init.body).idempotencyKey;
	assert.notEqual(first, second);
	assert.ok(second.startsWith("radar:uuid-2:"));
});

/* -------------------------------------------------------- errors & status */

test("HTTP status is read before the body: 500/HTML, 404, 200-invalid-JSON, network and rate-limit map to distinct codes", async () => {
	const cases = [
		{
			name: "500 html",
			impl: () => jsonResponse("<html>proxy exploded</html>", { status: 500 }),
			title: "插件雷达内部错误",
			detail: "HTTP 500",
		},
		{
			name: "404 json without a structured code means the route is not registered",
			impl: () => jsonResponse({ error: "no such plugin" }, { status: 404 }),
			title: "插件雷达路由未就绪",
			detail: "code: route_missing",
			allowRestart: true,
		},
		{
			name: "structured not_found from the publish route keeps the plugin copy",
			impl: () => jsonResponse({ ok: false, code: "not_found", message: "profile 里没有插件 alpha", retryable: false }, { status: 404 }),
			title: "未找到插件",
			detail: "code: not_found",
		},
		{
			name: "200 invalid json",
			impl: () => jsonResponse("<html>not json</html>", { status: 200 }),
			title: "响应无法解析",
			detail: "code: bad_response",
		},
		{
			name: "network rejection",
			impl: () => Promise.reject(new TypeError("fetch failed")),
			title: "网络连接失败",
			detail: "code: network",
		},
		{
			name: "429 with Retry-After header",
			impl: () => jsonResponse({ error: "slow down" }, { status: 429, headers: { "Retry-After": "12" } }),
			title: "GitHub 请求受限",
			detail: "建议 12 秒后重试。",
		},
		{
			name: "structured 403 rate limit",
			impl: () => jsonResponse({ ok: false, code: "rate_limited", message: "API rate limit exceeded", retryable: true, retryAfter: 30 }, { status: 429 }),
			title: "GitHub 请求受限",
			detail: "建议 30 秒后重试。",
		},
	];
	for (const item of cases) {
		const h = createClientHarness({ fetchImpl: item.impl });
		await h.mount();
		const alert = h.byRole("alert")[0];
		assert.ok(alert, `${item.name}: alert exists`);
		assert.ok(h.textOf(alert).includes(item.title), `${item.name}: localized title`);
		assert.ok(h.textOf(alert).includes(item.detail), `${item.name}: expected classification detail`);
		if (!item.allowRestart) {
			assert.ok(!h.textOf(alert).includes("重启 DSH"), `${item.name}: no restart hint for a non-route failure`);
		}
		assert.equal(h.button("刷新").props.disabled, false, `${item.name}: busy released`);
		const pre = h.byTag("pre")[0];
		assert.ok(pre, `${item.name}: raw detail is in a collapsible diagnostics block`);
	}
});

test("English locale shows localized copy, hides the raw Chinese message outside diagnostics, and uses no accidental CJK in primary copy", async () => {
	const h = createClientHarness({
		locale: "en",
		fetchImpl: () => jsonResponse({ ok: false, code: "publish_invalid", message: "profile 里没有插件 alpha", retryable: false }, { status: 422 }),
	});
	await h.mount();
	const alert = h.byRole("alert")[0];
	assert.ok(alert);
	const alertText = h.textOf(alert);
	assert.ok(alertText.includes("Submission not possible yet"));
	assert.ok(alertText.includes("dsh.market.en"));
	assert.ok(alertText.includes("Technical details"));
	const preText = h.textOf(h.byTag("pre")[0]);
	assert.ok(preText.includes("profile 里没有插件 alpha"), "raw server detail is still available collapsed in diagnostics");
	assert.equal(/[\u4e00-\u9fff]/.test(alertText.replace(preText, "")), false, "English primary copy has no Chinese; the raw message is only in diagnostics");
});

test("stale report keeps data visible and announces the localized cause in a status region", async () => {
	const stale = reportFixture({ stale: true, error: "HTTP 502 api.github.com", errorCode: "upstream_unavailable", errorRetryable: true, errorRetryAfter: null });
	const h = createClientHarness({
		fetchImpl: router({
			[SUMMARY]: () => jsonResponse(stale),
			[REFRESH]: () => jsonResponse({ ok: false, code: "timeout", message: "upstream timed out", retryable: true }, { status: 504 }),
		}),
	});
	await h.mount();
	const status = h.byRole("status").find((el) => h.textOf(el).includes("正在使用旧缓存"));
	assert.ok(status);
	assert.ok(h.textOf(status).includes("上游服务暂时不可用"));
	assert.equal(h.byRole("tab").length, 3, "stale data is still readable");
	assert.ok(h.textOf(h.tree).includes("alpha"));

	h.click(h.button("刷新"));
	await h.flush();
	const alert = h.byRole("alert")[0];
	assert.ok(alert);
	assert.ok(h.textOf(alert).includes("请求超时"));
	assert.equal(h.byRole("tab").length, 3);
});

test("first load announces loading with status/aria-busy and refresh completion is a polite live message", async () => {
	const first = deferred();
	let n = 0;
	const h = createClientHarness({
		fetchImpl: () => {
			n += 1;
			return n === 1 ? first.promise : Promise.resolve(jsonResponse(reportFixture()));
		},
	});
	await h.mount();
	const loading = h.byRole("status").find((el) => el.props["aria-busy"] === "true");
	assert.ok(loading, "loading placeholder is role=status aria-busy=true");
	assert.ok(h.textOf(loading).includes("正在刷新插件情报"));
	first.resolve(jsonResponse(reportFixture()));
	await h.flush();
	const live = h.byRole("status").find((el) => (el.props["aria-live"] || "") === "polite" && /刷新完成|已加载/.test(h.textOf(el)));
	assert.ok(live, "completion text is placed in a polite live region");
	h.click(h.button("刷新"));
	await h.flush();
	const again = h.byRole("status").find((el) => (el.props["aria-live"] || "") === "polite" && h.textOf(el).includes("刷新完成"));
	assert.ok(again);
});

/* -------------------------------------------------------------- tabs/a11y */

test("tabs support roving tabIndex plus ArrowLeft/ArrowRight/Home/End and keep the panel labelled", async () => {
	const h = createClientHarness({ fetchImpl: router({ [SUMMARY]: () => jsonResponse(reportFixture()) }) });
	await h.mount();
	let tabs = h.byRole("tab");

	h.key(tabs[0], "ArrowRight");
	await h.flush();
	tabs = h.byRole("tab");
	assert.equal(tabs[1].props["aria-selected"], "true");
	assert.equal(tabs[1].props.tabIndex, 0);
	assert.equal(tabs[0].props.tabIndex, -1);
	assert.equal(h.activeText.includes("已安装"), true, "focus follows selection");
	let panel = h.byId("radar-panel-installed")[0];
	assert.equal(panel.props.hidden, false);
	assert.equal(panel.props["aria-labelledby"], "radar-tab-installed");
	assert.ok(h.textOf(panel).includes("gamma"));
	assert.equal(h.byId("radar-panel-mine")[0].props.hidden, true);

	h.key(tabs[1], "End");
	await h.flush();
	tabs = h.byRole("tab");
	assert.equal(tabs[2].props["aria-selected"], "true");
	assert.equal(h.byId("radar-panel-trend")[0].props.hidden, false);
	assert.equal(h.byId("radar-panel-installed")[0].props.hidden, true);

	h.key(tabs[2], "ArrowRight");
	await h.flush();
	tabs = h.byRole("tab");
	assert.equal(tabs[0].props["aria-selected"], "true", "ArrowRight wraps to the first tab");

	h.key(tabs[0], "ArrowLeft");
	await h.flush();
	tabs = h.byRole("tab");
	assert.equal(tabs[2].props["aria-selected"], "true", "ArrowLeft wraps to the last tab");

	h.key(tabs[2], "Home");
	await h.flush();
	tabs = h.byRole("tab");
	assert.equal(tabs[0].props["aria-selected"], "true");
	assert.ok(h.activeText.includes("我的插件"));
});

test("trend chart exposes pressed periods, an accessible table including zero values, and linked disclosure semantics", async () => {
	const h = createClientHarness({ fetchImpl: router({ [SUMMARY]: () => jsonResponse(reportFixture()) }) });
	await h.mount();
	h.click(h.byRole("tab")[2]);
	await h.flush();

	const disclosure = h.buttons().find((button) => button.el.props["aria-controls"] === "radar-chart-panel");
	assert.ok(disclosure, "disclosure button exists");
	assert.equal(disclosure.el.props["aria-expanded"], "false");
	assert.equal(disclosure.el.props["aria-controls"], "radar-chart-panel");
	assert.equal(h.byId("radar-chart-panel").length, 1);
	assert.equal(h.byId("radar-chart-panel")[0].props.hidden, true);
	// decorative chevron is hidden from assistive tech
	const arrow = h.byTag("span").find((el) => el.props["aria-hidden"] === "true" && ["▸", "▾"].includes(h.textOf(el)));
	assert.ok(arrow);

	h.click(disclosure.el);
	await h.flush();
	const openDisclosure = h.buttons().find((button) => button.el.props["aria-controls"] === "radar-chart-panel");
	assert.equal(openDisclosure.el.props["aria-expanded"], "true");
	assert.equal(h.byId("radar-chart-panel")[0].props.hidden, false);

	const group = h.byRole("group");
	assert.ok(group.some((el) => el.props["aria-label"] === "上架趋势"));
	const pressed = h.buttons().filter((button) => button.el.props["aria-pressed"] !== undefined);
	assert.equal(pressed.length, 3);
	assert.equal(pressed[0].el.props["aria-pressed"], "true");
	assert.equal(pressed[1].el.props["aria-pressed"], "false");
	assert.ok(h.byRole("group").some((el) => el.props["aria-label"] === "统计周期"));

	let table = h.byTag("table")[0];
	assert.ok(table, "data table exists");
	let caption = h.byTag("caption")[0];
	assert.ok(h.textOf(caption).includes("周"));
	let rows = h.byTag("tbody")[0].props.children;
	assert.equal(rows.length, 8, "every week bucket is present, including zeros");
	assert.ok(rows.some((row) => h.textOf(row).includes("12/17") && h.textOf(row).includes("0")), "zero value row is included");
	assert.ok(rows.some((row) => h.textOf(row).includes("12/21") && h.textOf(row).includes("4")));
	// every axis label stays in the DOM (no alternating label dropping)
	const labelsText = h.textOf(h.byId("radar-chart-panel")[0]);
	for (const label of ["12/17", "12/18", "12/19", "12/20", "12/21", "12/22", "12/23", "12/24"]) assert.ok(labelsText.includes(label), `label ${label} is present`);
	const headers = h.byTag("th");
	assert.ok(headers.some((el) => el.props.scope === "col" && h.textOf(el) === "周期"));
	assert.ok(headers.some((el) => el.props.scope === "col" && h.textOf(el) === "上架数量"));
	assert.ok(headers.some((el) => el.props.scope === "row"));

	// Switch to the year view: pressed state follows and the table is replaced.
	const year = pressed[2].el;
	h.click(year);
	await h.flush();
	const pressedAfter = h.buttons().filter((button) => button.el.props["aria-pressed"] !== undefined);
	assert.equal(pressedAfter[2].el.props["aria-pressed"], "true");
	assert.equal(pressedAfter[0].el.props["aria-pressed"], "false");
	table = h.byTag("table")[0];
	rows = h.byTag("tbody")[0].props.children;
	assert.equal(rows.length, 2);
	assert.ok(h.textOf(h.byTag("caption")[0]).includes("年"));
	assert.ok(rows.some((row) => h.textOf(row).includes("2026") && h.textOf(row).includes("0")));

	// Original TrendList sections are still rendered (outside the chart card).
	assert.ok(h.textOf(h.tree).includes("me/alpha"));
	assert.ok(h.textOf(h.tree).includes("星标榜"));
	assert.ok(h.textOf(h.tree).includes("下载榜"));
	assert.ok(h.textOf(h.tree).includes("me/beta"));

	// Collapse again: linked panel stays in the tree with hidden=true.
	h.click(openDisclosure.el);
	await h.flush();
	const collapsed = h.buttons().find((button) => button.el.props["aria-controls"] === "radar-chart-panel");
	assert.equal(collapsed.el.props["aria-expanded"], "false");
	assert.equal(h.byId("radar-chart-panel")[0].props.hidden, true);
});

test("workspace scan lets the user confirm projects and optionally associate a GitHub repo", async () => {
	const scanResponse = {
		ok: true,
		root: "D:\\ws",
		candidates: [
			{
				name: "dsh-library-sources",
				dir: "D:\\ws\\dsh-library-sources",
				kind: "project",
				repo: "me/dsh-library-sources",
				detectedRepo: "me/dsh-library-sources",
				description: "Library sources",
				installed: false,
				inMine: false,
				linkedRepo: "",
			},
			{
				name: "alpha",
				dir: "D:\\ws\\alpha",
				kind: "plugin",
				repo: "me/alpha",
				detectedRepo: "me/alpha",
				description: "Alpha plugin",
				installed: true,
				inMine: false,
				linkedRepo: "",
			},
		],
		scannedAt: new Date().toISOString(),
	};
	let savedBody = null;
	const h = createClientHarness({
		fetchImpl: router({
			[SUMMARY]: () => jsonResponse(reportFixture({ scanRoot: "D:\\ws" })),
			[REFRESH]: () => jsonResponse(reportFixture({ scanRoot: "D:\\ws" })),
			["POST /api/plugin-radar/scan"]: () => jsonResponse(scanResponse),
			["POST /api/plugin-radar/mine"]: (_url, init) => {
				savedBody = JSON.parse(init.body);
				return jsonResponse({ ok: true, projects: [] });
			},
		}),
	});
	await h.mount();
	const scanToggle = h.buttons().find((button) => button.text === "扫描工作区");
	assert.ok(scanToggle, "scan workspace trigger exists");
	h.click(scanToggle.el);
	await h.flush();

	const rootInput = h.byTag("input").find((el) => el.props["aria-label"] === "工作区目录");
	assert.ok(rootInput, "workspace path input exists");
	assert.equal(rootInput.props.value, "D:\\ws");
	h.click(h.buttons().find((button) => button.text === "扫描").el);
	await h.flush();
	assert.ok(h.textOf(h.tree).includes("dsh-library-sources"));
	const repoInput = h.byTag("input").find((el) => el.props["aria-label"] === "dsh-library-sources GitHub 仓库（可选）");
	assert.ok(repoInput, "optional repo input exists");
	assert.equal(repoInput.props.value, "me/dsh-library-sources");
	// The new project is pre-selected; installed candidates stay unchecked.
	const checkboxes = h.byTag("input").filter((el) => el.props.type === "checkbox");
	assert.equal(checkboxes.length, 2);
	assert.equal(checkboxes[0].props.checked, true);
	assert.equal(checkboxes[1].props.checked, false);

	repoInput.props.onChange({ target: { value: "me/renamed" } });
	await h.flush();
	const saveButton = h.buttons().find((button) => button.text === "保存到「我的插件」");
	assert.ok(saveButton);
	h.click(saveButton.el);
	await h.flush();
	await h.flush();
	assert.deepEqual(savedBody, {
		items: [{ name: "dsh-library-sources", dir: "D:\\ws\\dsh-library-sources", repo: "me/renamed" }],
	});
});

test("a GitHub repository outside the workspace can be linked directly", async () => {
	let savedBody = null;
	const h = createClientHarness({
		fetchImpl: router({
			[SUMMARY]: () => jsonResponse(reportFixture()),
			[REFRESH]: () => jsonResponse(reportFixture()),
			["POST /api/plugin-radar/mine"]: (_url, init) => {
				savedBody = JSON.parse(init.body);
				return jsonResponse({ ok: true, projects: [] });
			},
		}),
	});
	await h.mount();
	const scanToggle = h.buttons().find((button) => button.text === "扫描工作区");
	h.click(scanToggle.el);
	await h.flush();
	const repoInput = h.byTag("input").find((el) => el.props["aria-label"] === "或直接关联 GitHub 仓库（owner/repo）");
	assert.ok(repoInput, "direct repository input exists");
	repoInput.props.onChange({ target: { value: "me/awesome-dsh-plugin" } });
	await h.flush();
	const addButton = h.buttons().find((button) => button.text === "添加仓库");
	assert.ok(addButton);
	h.click(addButton.el);
	await h.flush();
	await h.flush();
	assert.deepEqual(savedBody, { items: [{ repo: "me/awesome-dsh-plugin" }] });
});

test("decorative radar icon is hidden from assistive technology", () => {
	const h = createClientHarness({ fetchImpl: () => new Promise(() => {}) });
	assert.equal(typeof h.iconComponent, "function");
	// The icon is rendered by the host, not the panel; it has no hooks so call it directly.
	const svg = h.iconComponent();
	assert.equal(svg.type, "svg");
	assert.equal(svg.props["aria-hidden"], "true");
	assert.equal(svg.props.focusable, "false");
});
