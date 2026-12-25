// Offline harness for plugin-radar/client.js.
//
// Loads the real browser module inside a vm with a tiny React hooks runtime, a
// controllable clock and a mocked fetch. No network, no host, no browser.
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const SOURCE = fs.readFileSync(path.join(here, "..", "client.js"), "utf8");

class MemoryStorage {
	constructor(initial = {}) {
		this.map = new Map(Object.entries(initial));
	}
	getItem(key) {
		return this.map.has(key) ? this.map.get(key) : null;
	}
	setItem(key, value) {
		this.map.set(key, String(value));
	}
	removeItem(key) {
		this.map.delete(key);
	}
}

function sameDeps(a, b) {
	if (!a || !b || a.length !== b.length) return false;
	for (let i = 0; i < a.length; i += 1) if (!Object.is(a[i], b[i])) return false;
	return true;
}

function textOf(node) {
	if (node === null || node === undefined || node === false || node === true) return "";
	if (typeof node === "string" || typeof node === "number") return String(node);
	if (Array.isArray(node)) return node.map(textOf).filter(Boolean).join(" ");
	if (typeof node === "object" && node.props) return textOf(node.props.children);
	return "";
}

function collect(node, predicate, acc) {
	if (node === null || node === undefined) return acc;
	if (Array.isArray(node)) {
		for (const child of node) collect(child, predicate, acc);
		return acc;
	}
	if (typeof node !== "object") return acc;
	if (predicate(node)) acc.push(node);
	if (node.props) collect(node.props.children, predicate, acc);
	return acc;
}

export function jsonResponse(body, { status = 200, headers = {} } = {}) {
	const lower = Object.fromEntries(Object.entries(headers).map(([key, value]) => [String(key).toLowerCase(), String(value)]));
	return {
		ok: status >= 200 && status < 300,
		status,
		headers: { get: (name) => (Object.prototype.hasOwnProperty.call(lower, String(name).toLowerCase()) ? lower[String(name).toLowerCase()] : null) },
		text: async () => (typeof body === "string" ? body : JSON.stringify(body)),
	};
}

export function abortError() {
	const error = new Error("The operation was aborted");
	error.name = "AbortError";
	return error;
}

/** A promise that rejects only when the request signal aborts. */
export function hangingFetch() {
	return (url, init) =>
		new Promise((resolve, reject) => {
			const signal = init && init.signal;
			const onAbort = () => reject(abortError());
			if (signal && signal.aborted) onAbort();
			else if (signal) signal.addEventListener("abort", onAbort, { once: true });
		});
}

/** fetch resolves headers, but the body stream never ends until aborted. */
export function hangingBodyFetch(status = 200) {
	return (url, init) => {
		const signal = init && init.signal;
		return Promise.resolve({
			ok: status >= 200 && status < 300,
			status,
			headers: { get: () => null },
			text: () =>
				new Promise((resolve, reject) => {
					const onAbort = () => reject(abortError());
					if (signal && signal.aborted) onAbort();
					else if (signal) signal.addEventListener("abort", onAbort, { once: true });
				}),
		});
	};
}

export function createClientHarness(options = {}) {
	let definition = null;
	const windowObject = {
		__ModuleLoader__: {
			load(def) {
				definition = def;
			},
		},
	};
	if (!definition) vm.runInNewContext(SOURCE, { window: windowObject }, { filename: "plugin-radar/client.js" });
	if (!definition) throw new Error("client.js did not register with __ModuleLoader__");

	// Controllable wall clock: client code may call Date.now() for idempotency
	// expiry as well as setTimeout for request timeouts.
	let now = Date.now();
	const RealDate = Date;
	class FakeDate extends RealDate {
		constructor(...args) {
			if (args.length === 0) super(now);
			else super(...args);
		}
		static now() {
			return now;
		}
	}
	let timerSeq = 0;
	let uuidSeq = 0;
	const timers = new Map();
	const calls = [];
	const storage = options.storage || new MemoryStorage();
	let currentFetch = options.fetchImpl || (() => Promise.reject(new TypeError("fetch not configured")));

	const sandbox = {
		window: windowObject,
		console,
		Date: FakeDate,
		setTimeout: (fn, ms) => {
			timerSeq += 1;
			timers.set(timerSeq, { at: now + (Number(ms) || 0), fn });
			return timerSeq;
		},
		clearTimeout: (id) => {
			timers.delete(id);
		},
		AbortController,
		AbortSignal,
		TextEncoder,
		TextDecoder,
		crypto: { randomUUID: () => `uuid-${++uuidSeq}` },
		sessionStorage: storage,
		fetch: (url, init) => {
			calls.push({ url: String(url), init: init || {}, signal: init && init.signal });
			return currentFetch(String(url), init || {});
		},
	};
	vm.createContext(sandbox);
	vm.runInContext(SOURCE, sandbox, { filename: "plugin-radar/client.js" });
	if (!definition) throw new Error("client.js did not register with __ModuleLoader__");

	/* ------------------------------------------------------------ fake React */
	let component = null;
	let props = {};
	const slots = [];
	let cursor = 0;
	let dirty = false;
	let mounted = false;
	let tree = null;
	let active = null;
	let renderCount = 0;
	const domByEl = new WeakMap();

	const React = {
		createElement(type, config, ...children) {
			const next = { ...(config || {}) };
			if (children.length === 1) next.children = children[0];
			else if (children.length > 1) next.children = children;
			return { type, props: next };
		},
		useState(initial) {
			const i = cursor++;
			if (!slots[i]) slots[i] = { kind: "state", value: typeof initial === "function" ? initial() : initial };
			const slot = slots[i];
			const set = (next) => {
				if (!mounted) return;
				const value = typeof next === "function" ? next(slot.value) : next;
				if (Object.is(value, slot.value)) return;
				slot.value = value;
				dirty = true;
			};
			return [slot.value, set];
		},
		useRef(initial) {
			const i = cursor++;
			if (!slots[i]) slots[i] = { kind: "ref", ref: { current: initial } };
			return slots[i].ref;
		},
		useCallback(fn, deps) {
			const i = cursor++;
			const prev = slots[i];
			if (!prev || !deps || !sameDeps(prev.deps, deps)) slots[i] = { kind: "callback", fn, deps };
			return slots[i].fn;
		},
		useEffect(fn, deps) {
			const i = cursor++;
			const prev = slots[i];
			if (!prev || !deps || !sameDeps(prev.deps, deps)) slots[i] = { kind: "effect", fn, deps, pending: true, cleanup: prev && prev.cleanup };
		},
	};

	function domFor(el) {
		let dom = domByEl.get(el);
		if (!dom) {
			dom = {
				el,
				label: textOf(el),
				focus() {
					active = dom;
				},
				blur() {
					if (active === dom) active = null;
				},
				click() {},
			};
			domByEl.set(el, dom);
		}
		return dom;
	}

	function expand(node) {
		if (node === null || node === undefined || typeof node === "boolean") return null;
		if (typeof node === "string" || typeof node === "number") return node;
		if (Array.isArray(node)) return node.map(expand);
		if (typeof node === "object" && node.type) {
			if (typeof node.type === "function") return expand(node.type(node.props));
			const p = node.props || {};
			const children = p.children === undefined ? undefined : expand(p.children);
			return { type: node.type, props: { ...p, children } };
		}
		return node;
	}

	function commitRefs(node) {
		if (node === null || node === undefined) return;
		if (Array.isArray(node)) {
			for (const child of node) commitRefs(child);
			return;
		}
		if (typeof node !== "object") return;
		if (node.props) {
			const ref = node.props.ref;
			if (ref && typeof ref === "object") ref.current = domFor(node);
			else if (typeof ref === "function") ref(domFor(node));
			commitRefs(node.props.children);
		}
	}

	function runEffects() {
		for (const slot of [...slots]) {
			if (slot && slot.kind === "effect" && slot.pending) {
				slot.pending = false;
				if (typeof slot.cleanup === "function") {
					try {
						slot.cleanup();
					} catch {
						/* keep flushing */
					}
				}
				slot.cleanup = undefined;
				const result = slot.fn();
				if (typeof result === "function") slot.cleanup = result;
			}
		}
	}

	function render() {
		if (!mounted) return;
		cursor = 0;
		tree = expand(component({ ...props }));
		commitRefs(tree);
		renderCount += 1;
		runEffects();
	}

	async function flush() {
		let idle = 0;
		for (let i = 0; i < 400; i += 1) {
			await Promise.resolve();
			if (mounted && dirty) {
				dirty = false;
				render();
				idle = 0;
				continue;
			}
			idle += 1;
			if (idle > 25) break;
		}
	}

	async function advance(ms) {
		now += ms;
		for (let guard = 0; guard < 500; guard += 1) {
			let dueId = null;
			let dueAt = Infinity;
			for (const [id, timer] of timers) {
				if (timer.at <= now && (timer.at < dueAt || (timer.at === dueAt && (dueId === null || id < dueId)))) {
					dueId = id;
					dueAt = timer.at;
				}
			}
			if (dueId === null) break;
			const timer = timers.get(dueId);
			timers.delete(dueId);
			timer.fn();
			await flush();
		}
		await flush();
	}

	/* ------------------------------------------------------ module + context */
	let dict = null;
	let mainComponent = null;
	let iconComponent = null;
	const stubCtx = {
		effect(fn) {
			const dispose = fn();
			return () => {
				if (typeof dispose === "function") dispose();
			};
		},
		locale: {
			register(ns, dictionaries) {
				dict = dictionaries;
				return () => {};
			},
			bind() {
				return (key) => key;
			},
		},
		slots: {
			inject(name, fn) {
				return fn();
			},
			register(spec, comp) {
				if (spec.name === "main") mainComponent = comp;
				else iconComponent = comp;
				return () => {};
			},
		},
	};
	const mod = definition.factory((name) => {
		if (name === "react") return React;
		throw new Error(`unexpected require: ${name}`);
	});
	if (mod.inject.join(",") !== "slots,locale") throw new Error("unexpected inject list");
	mod.apply(stubCtx, options.config || {});
	if (!dict || !mainComponent) throw new Error("plugin did not register dictionaries and the main panel");

	const locale = options.locale || "zh";
	function makeT(table, initial) {
		return (key, params) => {
			let value = table[key];
			if (value === undefined) value = initial[key];
			if (value === undefined) return key;
			if (!params || typeof value !== "string") return value;
			return value.replace(/\{(\w+)\}/g, (whole, name) => (name in params ? String(params[name]) : whole));
		};
	}
	const t = makeT(locale === "zh" ? dict.zh : dict.en, dict.en);

	const api = {
		dict,
		mod,
		iconComponent,
		calls,
		storage,
		React,
		fetchState: () => currentFetch,
		setFetch(fn) {
			currentFetch = fn;
		},
		get tree() {
			return tree;
		},
		get renderCount() {
			return renderCount;
		},
		get activeText() {
			return active ? active.label : null;
		},
		get activeElement() {
			return active;
		},
		timers,
		now: () => now,
		textOf,
		domFor,
		elements(predicate) {
			return collect(tree, predicate, []);
		},
		byRole(role) {
			return collect(tree, (el) => el.props && el.props.role === role, []);
		},
		byId(id) {
			return collect(tree, (el) => el.props && el.props.id === id, []);
		},
		byTag(tag) {
			return collect(tree, (el) => el.type === tag, []);
		},
		button(text) {
			const buttons = collect(tree, (el) => el.type === "button", []);
			const found = buttons.find((el) => (text === undefined ? true : textOf(el).includes(text)));
			return found || null;
		},
		buttons() {
			return collect(tree, (el) => el.type === "button", []).map((el) => ({ el, text: textOf(el), disabled: Boolean(el.props.disabled) }));
		},
		click(el) {
			if (!el) throw new Error("click: element not found");
			const dom = domFor(el);
			return el.props.onClick({ currentTarget: dom, target: dom, preventDefault() {}, stopPropagation() {} });
		},
		clickText(text) {
			const el = api.button(text);
			if (!el) throw new Error(`button not found: ${text}`);
			return api.click(el);
		},
		key(el, key, extra = {}) {
			if (!el) throw new Error("key: element not found");
			const dom = extra.targetDom || domFor(el);
			return el.props.onKeyDown({
				key,
				shiftKey: false,
				target: dom,
				currentTarget: dom,
				preventDefault() {},
				stopPropagation() {},
				...extra,
			});
		},
		focus(el) {
			domFor(el).focus();
		},
		async mount(extraProps = {}) {
			if (!component) component = mainComponent;
			props = { t, ...extraProps };
			mounted = true;
			render();
			await flush();
		},
		async unmount() {
			if (!mounted) return;
			mounted = false;
			for (const slot of [...slots]) {
				if (slot && slot.kind === "effect" && typeof slot.cleanup === "function") {
					try {
						slot.cleanup();
					} catch {
						/* ignore */
					}
				}
				slot.cleanup = undefined;
			}
			slots.length = 0;
			dirty = false;
			await flush();
		},
		flush,
		advance,
	};
	return api;
}

export { textOf };
