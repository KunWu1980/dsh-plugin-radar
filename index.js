/**
 * Plugin Radar — daily, single-window intelligence for DSH plugins.
 *
 * Gathers for one profile:
 *  - my own plugins: GitHub stars/issues/latest release + giscus comments (all DSH market comments live there)
 *  - installed plugins: updatable? (npm dist-tag or pinned git sha vs repo HEAD)
 *  - ecosystem trends: newest catalog entries, star leaders, download leaders
 *
 * Every remote call is best-effort: one dead source degrades a row, never the report.
 */
import fs from "node:fs";
import fsp from "node:fs/promises";
import path from "node:path";
import { homedir } from "node:os";
import { execFileSync } from "node:child_process";
import * as tls from "node:tls";
import { release, releaseError } from "./lib/publish.mjs";
import { createPublishGate } from "./lib/publish-gate.mjs";
import { errorFromException, errorPayload } from "./lib/errors.mjs";

const NS = "plugin-radar";
const HOME = homedir();
const STATE_DIR = path.join(HOME, ".dsh", "plugin-radar");
const CACHE_FILE = path.join(STATE_DIR, "cache.json");
const STATE_FILE = path.join(STATE_DIR, "state.json");
const MINE_FILE = path.join(STATE_DIR, "mine.json");
const SCAN_FILE = path.join(STATE_DIR, "scan.json");
const CATALOG_DIR = path.join(HOME, ".dsh", "dsh-market", "catalog-served", "v1");
const UA = "dsh-plugin-radar";
const GISCUS_REPO = "awesome-dsh-plugin/awesome-dsh-plugin";
const MARKET_REPO = GISCUS_REPO;
const GISCUS_API = "https://giscus.app/api/discussions";
const CATALOG_URLS = [
	"https://awesome-dsh-plugin.com/plugins.json",
	"https://cdn.jsdelivr.net/npm/dsh-plugin-catalog/index.json",
];

/* ------------------------------------------------------------------ config */

function readConfig(input) {
	const raw = input && typeof input === "object" ? input : {};
	const extra = Array.isArray(raw.extraPlugins) ? raw.extraPlugins.filter((x) => typeof x === "string" && x.trim()) : [];
	// 写死的自有插件名单：无论装成 link:、github: 还是归档 URL，也无论登录的是哪个账号，都算「我的」
	const mine = Array.isArray(raw.minePlugins) ? raw.minePlugins.filter((x) => typeof x === "string" && x.trim()).map((x) => x.trim()) : [];
	const mineProjects = Array.isArray(raw.mineProjects) ? raw.mineProjects : [];
	const token = String(raw.githubToken || process.env.GITHUB_TOKEN || process.env.GH_TOKEN || "").trim();
	return {
		refreshHours: clamp(Number(raw.refreshHours) || 6, 1, 72),
		trendDays: clamp(Number(raw.trendDays) || 7, 1, 90),
		trendCount: clamp(Number(raw.trendCount) || 10, 3, 30),
		timeoutMs: clamp(Number(raw.timeoutMs) || 12000, 3000, 60000),
		githubToken: token,
		useGitCredential: raw.useGitCredential !== false,
		extraPlugins: extra,
		minePlugins: mine,
		minePluginsFromConfig: mine.slice(),
		mineProjects: mineProjects,
		mineProjectsFromConfig: mineProjects.slice(),
		profileDir: raw.profileDir || process.env.DSH_PROFILE_DIR || path.join(HOME, ".dsh", "profiles", "desktop"),
	};
}

function clamp(value, min, max) {
	return Math.min(max, Math.max(min, value));
}

// Steam++/企业代理会在本机做 TLS 接管；DSH 宿主进程未带 --use-system-ca 时，
// Node 默认 CA 不认 Windows 系统根证书，fetch 会全部失败。启动时补一次系统 CA。
let systemCaApplied = false;
function trustSystemCertificates() {
	if (systemCaApplied) return true;
	try {
		if (typeof tls.getCACertificates !== "function" || typeof tls.setDefaultCACertificates !== "function") return false;
		const defaults = tls.getCACertificates("default");
		const system = tls.getCACertificates("system");
		if (!Array.isArray(system) || system.length === 0) return false;
		const merged = [...new Set([...(Array.isArray(defaults) ? defaults : []), ...system])];
		tls.setDefaultCACertificates(merged);
		systemCaApplied = true;
		return true;
	} catch {
		return false;
	}
}

// 名单也可以放插件自己的状态目录（~/.dsh/plugin-radar/mine.json），改完下次刷新即生效，不用重启。
// 兼容旧格式：字符串是「已安装插件白名单」，对象是用户确认的本地项目（可带 dir / repo）。
function normalizeMineEntry(raw) {
	if (typeof raw === "string") {
		const name = raw.trim();
		return name ? { name, repo: "", dir: "" } : null;
	}
	if (!raw || typeof raw !== "object") return null;
	const repo = raw.repo ? parseGitSpec(raw.repo)?.slug || "" : "";
	let name = String(raw.name || raw.plugin || "").trim();
	// 直接关联 GitHub 仓库时可以不填名字，用仓库名当显示名
	if (!name && repo) name = repo.split("/")[1];
	if (!name) return null;
	const rawDir = raw.dir || raw.path || "";
	const dir = rawDir ? path.resolve(String(rawDir)) : "";
	return { name, repo, dir };
}

function readMineFile() {
	const names = [];
	const projects = [];
	try {
		const data = JSON.parse(fs.readFileSync(MINE_FILE, "utf8"));
		const push = (raw) => {
			const entry = normalizeMineEntry(raw);
			if (!entry) return;
			if (typeof raw === "string" || (!entry.repo && !entry.dir)) names.push(entry.name);
			else projects.push(entry);
		};
		if (Array.isArray(data)) data.forEach(push);
		else if (data && typeof data === "object") {
			if (Array.isArray(data.plugins)) data.plugins.forEach(push);
			if (Array.isArray(data.projects)) data.projects.forEach(push);
		}
	} catch {
		/* 文件不存在或损坏时当作空名单 */
	}
	const dedupe = (list, key) => {
		const seen = new Set();
		return list.filter((item) => {
			const k = key(item).toLowerCase();
			if (!k || seen.has(k)) return false;
			seen.add(k);
			return true;
		});
	};
	return {
		names: dedupe(names, (name) => name),
		projects: dedupe(projects, (project) => `${project.name}|${project.dir}|${project.repo}`),
	};
}

async function writeMineFile(state) {
	const payload = {
		comment: "插件雷达「我的插件」名单。plugins 是强制列入的已安装插件名；projects 是本地工作区里确认过的项目（可关联 GitHub 仓库）。改完刷新面板生效，不用重启。",
		plugins: state.names || [],
		projects: (state.projects || []).map((item) => ({
			name: item.name,
			...(item.dir ? { dir: item.dir } : {}),
			...(item.repo ? { repo: item.repo } : {}),
		})),
	};
	await fsp.mkdir(path.dirname(MINE_FILE), { recursive: true });
	await fsp.writeFile(MINE_FILE, JSON.stringify(payload, null, "\t") + "\n", "utf8");
}

// 匿名 60 次/小时不够用：README 里让用户手填令牌太麻烦，本机 git 已经登录过 github.com 时直接借它的。
// 用户名一起读：/user 偶发失败时仍知道「我」是谁，不会把别人的插件也算进来或把自己的全漏掉。
let cachedCredential;
function readGitCredential(settings) {
	if (!settings.useGitCredential) return { token: "", username: "" };
	if (cachedCredential !== undefined) return cachedCredential;
	try {
		const out = execFileSync("git", ["credential", "fill"], {
			input: "protocol=https\nhost=github.com\n",
			timeout: 5000,
			windowsHide: true,
			encoding: "utf8",
		});
		const rows = String(out).split(/\r?\n/);
		const token = (rows.find((row) => row.startsWith("password=")) || "").slice(9).trim();
		const username = (rows.find((row) => row.startsWith("username=")) || "").slice(9).trim();
		cachedCredential = { token, username };
	} catch {
		cachedCredential = { token: "", username: "" };
	}
	return cachedCredential;
}

function localToken(settings) {
	if (settings.githubToken) return settings.githubToken;
	return readGitCredential(settings).token;
}

/* -------------------------------------------------------------------- http */

async function httpJson(url, options = {}) {
	const { timeout = 12000, headers = {}, method = "GET", body } = options;
	const controller = new AbortController();
	const timer = setTimeout(() => controller.abort(), timeout);
	try {
		const response = await fetch(url, {
			method,
			body,
			signal: controller.signal,
			headers: {
				"user-agent": UA,
				accept: "application/json, text/plain, */*",
				...(method === "GET" ? {} : { "content-type": "application/json" }),
				...headers,
			},
		});
		if (!response.ok) {
			const error = new Error(`HTTP ${response.status} ${new URL(url).pathname}`);
			error.status = response.status;
			const retryAfter = Number(response.headers?.get?.("retry-after"));
			if (Number.isFinite(retryAfter) && retryAfter > 0) error.retryAfter = retryAfter;
			if (response.status === 429 || (response.status === 403 && response.headers?.get?.("x-ratelimit-remaining") === "0")) {
				error.rateLimited = true;
			}
			throw error;
		}
		return await response.json();
	} finally {
		clearTimeout(timer);
	}
}

function ghHeaders(settings) {
	const headers = { accept: "application/vnd.github+json", "x-github-api-version": "2022-11-28" };
	if (settings.githubToken) headers.authorization = `Bearer ${settings.githubToken}`;
	return headers;
}

async function gh(settings, route) {
	return httpJson(`https://api.github.com${route}`, { timeout: settings.timeoutMs, headers: ghHeaders(settings) });
}

async function ghOptional(settings, route) {
	try {
		return await gh(settings, route);
	} catch {
		return null;
	}
}

/* --------------------------------------------------------------------- npm */

async function npmLatest(settings, name) {
	try {
		const data = await httpJson(`https://registry.npmjs.org/${encodeURIComponent(name).replace("%2F", "%2f")}/latest`, {
			timeout: settings.timeoutMs,
		});
		return { version: String(data.version || ""), at: data?.time || null, url: `https://www.npmjs.com/package/${name}` };
	} catch {
		return null;
	}
}

async function npmDownloads(settings, name) {
	try {
		const data = await httpJson(`https://api.npmjs.org/downloads/point/last-month/${name}`, { timeout: settings.timeoutMs });
		return Number(data.downloads) || 0;
	} catch {
		return null;
	}
}

/* ----------------------------------------------------------------- catalog */

let catalogMemo = { at: 0, value: null };

async function loadCatalog(settings) {
	const fresh = Date.now() - catalogMemo.at < 30 * 60 * 1000;
	if (catalogMemo.value && fresh) return catalogMemo.value;

	const local = await readLocalCatalog();
	if (local) {
		catalogMemo = { at: Date.now(), value: local };
		return local;
	}

	for (const url of CATALOG_URLS) {
		try {
			const data = await httpJson(url, { timeout: Math.max(settings.timeoutMs, 20000) });
			const plugins = normalizeCatalog(data);
			if (plugins.length) {
				const value = { plugins, updatedAt: data?.updated || data?.generatedAt || null, source: url };
				catalogMemo = { at: Date.now(), value };
				return value;
			}
		} catch {
			/* try the next mirror */
		}
	}
	return { plugins: [], updatedAt: null, source: null };
}

async function readLocalCatalog() {
	let names;
	try {
		names = await fsp.readdir(CATALOG_DIR);
	} catch {
		return null;
	}
	const files = [];
	for (const name of names) {
		if (!name.endsWith(".json")) continue;
		const full = path.join(CATALOG_DIR, name);
		try {
			const stat = await fsp.stat(full);
			files.push({ full, mtime: stat.mtimeMs, size: stat.size });
		} catch {
			/* unreadable entry */
		}
	}
	files.sort((a, b) => b.mtime - a.mtime);
	for (const file of files.slice(0, 3)) {
		try {
			const raw = JSON.parse(await fsp.readFile(file.full, "utf8"));
			const plugins = normalizeCatalog(raw);
			if (plugins.length) {
				return {
					plugins,
					updatedAt: raw?.modified || new Date(file.mtime).toISOString(),
					source: `market-cache:${path.basename(file.full)}`,
				};
			}
		} catch {
			/* try the next cache file */
		}
	}
	return null;
}

function normalizeCatalog(raw) {
	const data = raw && raw.data && typeof raw.data === "object" ? raw.data : raw;
	const list = Array.isArray(data?.plugins) ? data.plugins : Array.isArray(data) ? data : [];
	return list
		.filter((item) => item && typeof item === "object" && (item.owner || item.name))
		.map((item) => {
			const url = String(item.url || item.page || "");
			// url 可能是 owner/repo/tree/main/packages/x 这种子目录形式，仓库只取前两段
			const segments = url
				.replace(/^https?:\/\/github\.com\//i, "")
				.replace(/[?#].*$/, "")
				.replace(/\/+$/, "")
				.split("/")
				.filter(Boolean);
			const slug = segments.slice(0, 2).join("/");
			const owner = String(item.owner || segments[0] || "");
			const name = String(item.name || segments[1] || "");
			const desc = item.description;
			return {
				name,
				owner,
				repo: slug || (owner && name ? `${owner}/${name}` : String(item.repo || "")),
				url: slug ? `https://github.com/${slug}` : url,
				page: String(item.page || ""),
				npm: item.npm ? String(item.npm) : "",
				version: item.version ? String(item.version) : "",
				category: Array.isArray(item.category) ? String(item.category[0] || "") : String(item.category || ""),
				stars: Number(item.stars) || 0,
				downloads: Number(item.downloads) || 0,
				added: item.added ? String(item.added) : "",
				summary: typeof desc === "string" ? desc : String(desc?.zh || desc?.en || ""),
			};
		});
}

function catalogIndex(catalog) {
	const byRepo = new Map();
	const byNpm = new Map();
	for (const item of catalog.plugins) {
		if (item.repo) byRepo.set(item.repo.toLowerCase(), item);
		if (item.npm) byNpm.set(item.npm.toLowerCase(), item);
	}
	return { byRepo, byNpm };
}

/* ---------------------------------------------------------------- comments */

function plainText(html) {
	return String(html || "")
		.replace(/<[^>]+>/g, " ")
		.replace(/&quot;/g, '"')
		.replace(/&#39;/g, "'")
		.replace(/&lt;/g, "<")
		.replace(/&gt;/g, ">")
		.replace(/&amp;/g, "&")
		.replace(/&nbsp;/g, " ")
		.replace(/\s+/g, " ")
		.trim();
}

async function comments(settings, repo) {
	const slug = String(repo || "").toLowerCase();
	if (!slug) return null;
	const fallback = `https://github.com/${GISCUS_REPO}/discussions?discussions_q=${encodeURIComponent(`plugin:${slug}`)}`;
	const url = `${GISCUS_API}?repo=${encodeURIComponent(GISCUS_REPO)}&term=${encodeURIComponent(`plugin:${slug}`)}`;
	try {
		const data = await httpJson(url, { timeout: settings.timeoutMs });
		const discussion = data?.discussion;
		if (!discussion) return { count: 0, replies: 0, exists: false, url: fallback, latest: [] };
		const nodes = Array.isArray(discussion.comments) ? discussion.comments : [];
		const latest = nodes
			.slice()
			.sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)))
			.slice(0, 3)
			.map((node) => ({
				author: node?.author?.login || "ghost",
				body: plainText(node?.bodyHTML).slice(0, 180),
				at: node?.createdAt || "",
				url: node?.url || "",
				replies: Number(node?.replyCount) || 0,
			}));
		return {
			count: Number(discussion.totalCommentCount) || nodes.length,
			replies: Number(discussion.totalReplyCount) || 0,
			exists: true,
			url: discussion.url || fallback,
			latest,
		};
	} catch (error) {
		// giscus answers 404 until someone writes the first comment: that is "no discussion", not a failure.
		if (error?.status === 404) return { count: 0, replies: 0, exists: false, url: fallback, latest: [] };
		return null;
	}
}

/* --------------------------------------------------------------- installed */

export function parseGitSpec(spec) {
	let value = String(spec || "").trim();
	let ref = "";
	const hash = value.indexOf("#");
	if (hash >= 0) {
		ref = value.slice(hash + 1);
		value = value.slice(0, hash);
	}
	// DSH 的归档安装规格：https://codeload.github.com/<owner>/<repo>/tar.gz/<sha>
	const archive = /^https?:\/\/codeload\.github\.com\/([^/]+)\/([^/]+)\/(?:tar\.gz|zip)\/(.+)$/i.exec(value);
	if (archive) {
		return {
			owner: archive[1],
			repo: archive[2],
			ref: (ref || archive[3]).trim(),
			slug: `${archive[1]}/${archive[2]}`,
		};
	}
	value = value
		.replace(/^github:/i, "")
		.replace(/^git\+/, "")
		.replace(/^https?:\/\/(www\.)?github\.com\//i, "")
		.replace(/\.git$/i, "")
		.replace(/^git@github\.com:/i, "");
	// 远端地址里偶尔会多打一个斜杠（owner//repo.git），不修就整条匹配失败、项目被漏掉
	value = value.replace(/\/{2,}/g, "/").replace(/^\/+/, "");
	const match = /^([\w.-]+)\/([\w.-]+)$/.exec(value);
	return match ? { owner: match[1], repo: match[2], ref: ref.trim(), slug: `${match[1]}/${match[2]}` } : null;
}

function compareVersions(a, b) {
	const pa = String(a || "0").replace(/^v/, "").split(/[.+-]/).map((x) => Number.parseInt(x, 10) || 0);
	const pb = String(b || "0").replace(/^v/, "").split(/[.+-]/).map((x) => Number.parseInt(x, 10) || 0);
	for (let i = 0; i < Math.max(pa.length, pb.length); i += 1) {
		const diff = (pa[i] || 0) - (pb[i] || 0);
		if (diff !== 0) return diff > 0 ? 1 : -1;
	}
	return 0;
}

// package.json 里的 repository 字段 → owner/repo；npm 包常写成 git+https://… 或 github:owner/repo
function repoFromManifest(manifest) {
	const field = manifest?.repository;
	const url = typeof field === "string" ? field : field?.url;
	return url ? parseGitSpec(url)?.slug || null : null;
}

// 投市场用的元数据：package.json 的 dsh.market 段（category / en / zh）
function marketMeta(manifest) {
	const meta = manifest?.dsh?.market && typeof manifest.dsh.market === "object" ? manifest.dsh.market : {};
	const pick = (key) => (typeof meta[key] === "string" ? meta[key].trim() : "");
	return { category: pick("category"), en: pick("en"), zh: pick("zh") };
}

// 本地 link: 装的插件可能还没写 repository —— 用包名在已知账号下探一次同名仓库
async function guessRepo(settings, owners, name) {
	const base = String(name).split("/").pop();
	if (!base) return null;
	for (const owner of owners) {
		const info = await ghOptional(settings, `/repos/${owner}/${base}`);
		if (info?.full_name) return String(info.full_name);
	}
	return null;
}

// 本地开发目录里的 .git/config 记着 origin —— 读本地文件比打 GitHub 更准也更省额度
async function repoFromGitConfig(dir) {
	if (!dir) return null;
	try {
		const text = await fsp.readFile(path.join(dir, ".git", "config"), "utf8");
		for (const line of text.split("\n")) {
			const match = /^\s*url\s*=\s*(.+?)\s*$/.exec(line);
			const parsed = match ? parseGitSpec(match[1]) : null;
			if (parsed?.slug) return parsed.slug;
		}
	} catch {
		/* 没有 .git 或读不到 —— 交给网络探测 */
	}
	return null;
}

async function readProfile(settings) {
	const dir = settings.profileDir;
	const pkg = JSON.parse(await fsp.readFile(path.join(dir, "package.json"), "utf8"));
	const deps = pkg?.dependencies && typeof pkg.dependencies === "object" ? pkg.dependencies : {};
	const enabled = new Set(Array.isArray(pkg?.dsh?.profile?.bundles) ? pkg.dsh.profile.bundles : []);
	const plugins = [];
	for (const [name, spec] of Object.entries(deps)) {
		if (name.startsWith("@deepseek-ai/")) continue;
		const raw = String(spec);
		const git = /^(github:|git\+|git@|https?:\/\/codeload\.github\.com\/)/i.test(raw) ? parseGitSpec(raw) : null;
		const kind = git ? "git" : /^[~^<>=*\d]|^latest$/i.test(raw) ? "npm" : "local";
		let installedVersion = null;
		let repoSlug = git ? git.slug : null;
		let manifest = null;
		try {
			const manifestFile = path.join(dir, "node_modules", ...name.split("/"), "package.json");
			const parsed = JSON.parse(await fsp.readFile(manifestFile, "utf8"));
			manifest = parsed;
			installedVersion = String(parsed.version || "") || null;
			// 有 github:/归档规格时规格本身就是最可靠的来源；本地 link: 才退回读 manifest 的 repository
			if (!repoSlug) repoSlug = repoFromManifest(parsed);
		} catch {
			/* not resolvable — still list the row */
		}
		let dirPath = /^link:/i.test(raw) ? raw.replace(/^link:/i, "").trim() : null;
		// github: 装的没有工作区路径，就用 node_modules 里那份快照——至少能投市场 / 更新条目
		if (!dirPath) {
			try {
				const snapshot = fs.realpathSync(path.join(dir, "node_modules", ...name.split("/")));
				if (fs.existsSync(path.join(snapshot, "package.json"))) dirPath = snapshot;
			} catch {
				/* 没装到本地，跳过 */
			}
		}
		plugins.push({ name, spec: raw, kind, git, repoSlug, installedVersion, enabled: enabled.has(name), dir: dirPath, manifest });
	}
	const owners = [];
	for (const plugin of plugins) if (plugin.git && !owners.includes(plugin.git.owner)) owners.push(plugin.git.owner);
	// 规格可能是 codeload 归档或 npm 包，拿不到 owner；这时用插件自己 manifest 里的 repo 补
	for (const plugin of plugins) {
		const owner = String(plugin.repoSlug || "").split("/")[0];
		if (owner && !owners.includes(owner)) owners.push(owner);
	}
	// 同一个人可能有几个账号（个人号 + 小号），查收录时都试一遍
	settings.owners = owners;
	for (const plugin of plugins) {
		if (plugin.repoSlug || plugin.kind !== "local") continue;
		const local = await repoFromGitConfig(plugin.dir);
		const hit = local || (owners.length ? await guessRepo(settings, owners, plugin.name) : null);
		if (hit) {
			plugin.repoSlug = hit;
			plugin.guessed = !local;
		}
	}
	return { name: path.basename(dir), dir, total: Object.keys(deps).length, plugins };
}

async function readManifest(dir) {
	if (!dir) return null;
	try {
		return JSON.parse(await fsp.readFile(path.join(dir, "package.json"), "utf8"));
	} catch {
		return null;
	}
}

async function readReadmeSummary(dir) {
	try {
		const text = await fsp.readFile(path.join(dir, "README.md"), "utf8");
		for (const raw of text.slice(0, 4096).split(/\r?\n/)) {
			const line = raw.trim();
			if (!line || line.startsWith("#") || line.startsWith("```") || line.startsWith(">") || line.startsWith("<")) continue;
			return line.replace(/\[([^\]]+)\]\([^)]+\)/g, "$1").slice(0, 240);
		}
	} catch {
		/* 没 README 就算了 */
	}
	return "";
}

// 扫工作区顶层目录：有 .git、package.json 或 cordis.patch.yml 的目录都列为候选。
// 不替用户决定是不是插件；勾选并确认后才写入 mine.json，可同时填写或修改关联的 GitHub 仓库。
async function scanWorkspace(settings, rootInput) {
	const rawRoot = String(rootInput || "").trim();
	if (!rawRoot) throw Object.assign(new Error("缺少工作区目录"), { code: "bad_request" });
	const root = path.resolve(rawRoot);
	let stat;
	try {
		stat = await fsp.stat(root);
	} catch {
		throw Object.assign(new Error(`工作区不存在：${root}`), { code: "not_found" });
	}
	if (!stat.isDirectory()) throw Object.assign(new Error(`不是目录：${root}`), { code: "bad_request" });

	const [profile, mineFile] = await Promise.all([
		readProfile(settings).catch(() => ({ plugins: [] })),
		Promise.resolve(readMineFile()),
	]);
	const configured = Array.isArray(settings.mineProjectsFromConfig) ? settings.mineProjectsFromConfig : [];
	const projects = [...configured.map(normalizeMineEntry).filter(Boolean), ...mineFile.projects];
	const skip = new Set(["node_modules", ".git"]);
	const entries = await fsp.readdir(root, { withFileTypes: true });
	const candidates = [];
	for (const item of entries) {
		if (!item.isDirectory() || item.name.startsWith(".") || skip.has(item.name)) continue;
		const dir = path.join(root, item.name);
		const manifest = await readManifest(dir);
		const hasGit = fs.existsSync(path.join(dir, ".git"));
		const hasPatch = fs.existsSync(path.join(dir, "cordis.patch.yml"));
		if (!manifest && !hasGit && !hasPatch) continue;
		const isPlugin = Boolean(manifest?.dsh?.bundle) || hasPatch;
		const name = String(manifest?.name || item.name);
		const detectedRepo = repoFromManifest(manifest) || (await repoFromGitConfig(dir)) || "";
		const linked = projects.find(
			(project) =>
				(String(project.name).toLowerCase() === name.toLowerCase() || String(project.name).toLowerCase() === item.name.toLowerCase()) &&
				(!project.dir || path.resolve(project.dir).toLowerCase() === dir.toLowerCase()),
		) || projects.find((project) => project.dir && path.resolve(project.dir).toLowerCase() === dir.toLowerCase());
		const installed = profile.plugins.some(
			(plugin) => plugin.name.toLowerCase() === name.toLowerCase() || (plugin.dir && path.resolve(plugin.dir).toLowerCase() === dir.toLowerCase()),
		);
		const named = mineFile.names.some((item) => item.toLowerCase() === name.toLowerCase());
		candidates.push({
			name,
			dir,
			kind: isPlugin ? "plugin" : "project",
			repo: linked?.repo || detectedRepo,
			detectedRepo,
			description: String(manifest?.description || (await readReadmeSummary(dir)) || ""),
			installed,
			inMine: Boolean(linked) || named,
			linkedRepo: linked?.repo || "",
		});
	}
	candidates.sort((a, b) => Number(a.installed) - Number(b.installed) || a.name.localeCompare(b.name));
	return { ok: true, root, candidates, scannedAt: new Date().toISOString() };
}

async function saveMineProjects(settings, payload) {
	const current = readMineFile();
	const remove = new Set(
		(Array.isArray(payload?.remove) ? payload.remove : []).map((name) => String(name || "").trim().toLowerCase()).filter(Boolean),
	);
	let projects = current.projects.filter((item) => !remove.has(String(item.name).toLowerCase()));
	const items = Array.isArray(payload?.items) ? payload.items : [];
	for (const raw of items) {
		const entry = normalizeMineEntry(raw);
		if (!entry) continue;
		if (raw?.repo && !entry.repo) throw Object.assign(new Error(`GitHub 仓库格式无效：${raw.repo}（应为 owner/repo）`), { code: "bad_request" });
		if (entry.dir && !fs.existsSync(entry.dir)) throw Object.assign(new Error(`目录不存在：${entry.dir}`), { code: "not_found" });
		const existing = projects.findIndex((item) => item.name.toLowerCase() === entry.name.toLowerCase());
		if (existing >= 0) projects[existing] = entry;
		else projects.push(entry);
	}
	await writeMineFile({ names: current.names, projects });
	return { ok: true, projects };
}

async function describeInstalled(settings, profile) {
	return Promise.all(
		profile.plugins.map(async (plugin) => {
			const row = {
				name: plugin.name,
				version: plugin.installedVersion,
				spec: plugin.spec,
				kind: plugin.kind,
				enabled: plugin.enabled,
				latest: null,
				updatable: null,
				url: null,
				downloads: null,
				note: "",
			};
			if (plugin.kind === "npm") {
				const latest = await npmLatest(settings, plugin.name);
				row.latest = latest?.version || null;
				row.url = latest?.url || null;
				row.downloads = await npmDownloads(settings, plugin.name);
				row.updatable = Boolean(row.latest && plugin.installedVersion && compareVersions(row.latest, plugin.installedVersion) > 0);
				return row;
			}
			if (plugin.kind === "git" && plugin.git) {
				row.url = `https://github.com/${plugin.git.slug}`;
				const info = await ghOptional(settings, `/repos/${plugin.git.slug}`);
				if (info) {
					row.stars = Number(info.stargazers_count) || 0;
					row.pushedAt = info.pushed_at || null;
				}
				const head = await ghOptional(settings, `/repos/${plugin.git.slug}/commits/HEAD`);
				const headSha = head?.sha ? String(head.sha) : null;
				row.headSha = headSha;
				if (headSha && plugin.git.ref) {
					const pinned = plugin.git.ref.toLowerCase();
					row.updatable = !(headSha.toLowerCase().startsWith(pinned) || pinned.startsWith(headSha.toLowerCase()));
					row.note = row.updatable ? "origin/HEAD 已前进" : "已是最新提交";
				} else {
					row.note = "未固定提交，无法判断";
				}
				return row;
			}
			row.note = "本地路径或未发布源";
			if (plugin.repoSlug) {
				row.url = `https://github.com/${plugin.repoSlug}`;
				row.note = `${plugin.guessed ? "按包名匹配" : "本地链接"} → ${plugin.repoSlug}`;
			}
			return row;
		}),
	);
}

/* ------------------------------------------------------------------- mine */

// 目录条目可能停在仓库改名前（如 dsh-douyin-kb → dsh-douyin-ob）。
// 精确 slug 对不上时，只查自己 owner 下那几行，问一次 GitHub 当前的 full_name。
const listingCache = new Map();
// 上游已经有这一条 yml（目录快照还没拉到）——读一眼就够，只要分类和规范地址
async function listingFromYml(settings, owner, repo) {
	const raw = await ghOptional(settings, `/repos/${MARKET_REPO}/contents/data/plugins/${owner}__${repo}.yml`);
	if (!raw?.content) return null;
	const text = Buffer.from(raw.content, "base64").toString("utf8");
	const category = (/^\s*category:\s*(\S+)/m.exec(text) || [])[1] || "";
	const url = (/^\s*url:\s*(\S+)/m.exec(text) || [])[1] || `https://github.com/${owner}/${repo}`;
	return { repo: `${owner}/${repo}`, owner, name: repo, category: category ? [category] : [], url, early: true };
}

async function findListing(settings, catalog, index, slug) {
	const key = String(slug || "").toLowerCase();
	if (!key) return null;
	const direct = index.byRepo.get(key);
	if (direct) return direct;
	const hit = listingCache.get(key);
	if (hit && Date.now() - hit.at < settings.refreshHours * 3600000) return hit.row;
	const owner = key.split("/")[0];
	// 目录快照可能比上游仓库旧几天。先直接问上游有没有 owner__repo.yml —— 一次请求就能定论
	const repo = key.split("/")[1];
	// 文件名里的 owner 大小写跟仓库一致，装的时候钉的小写未必对得上 —— 先试一遍，再拿代码搜索兜底
	const probe = [...new Set([owner, settings.tokenLogin, ...(settings.owners || []).map((row) => String(row).toLowerCase())].filter(Boolean))].slice(
		0,
		3,
	);
	for (const who of probe) {
		const early = await listingFromYml(settings, who, repo);
		if (early) {
			listingCache.set(key, { row: early, at: Date.now() });
			return early;
		}
	}
	const searched = await ghOptional(settings, `/search/code?q=repo:${MARKET_REPO}+filename:${repo}.yml`);
	const path = String(searched?.items?.[0]?.path || "");
	const match = new RegExp(`^data/plugins/(.+?)__${repo.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\.yml$`).exec(path);
	if (match) {
		const early = await listingFromYml(settings, match[1], repo);
		if (early) {
			listingCache.set(key, { row: early, at: Date.now() });
			return early;
		}
	}
	const candidates = catalog.plugins.filter((row) => String(row.owner).toLowerCase() === owner).slice(0, 6);
	let found = null;
	for (const row of candidates) {
		const info = await ghOptional(settings, `/repos/${row.repo}`);
		if (info?.full_name && String(info.full_name).toLowerCase() === key) {
			found = row;
			break;
		}
	}
	listingCache.set(key, { row: found, at: Date.now() });
	return found;
}

// 市场收录状态：目录里有 = 已收录；否则看有没有我们开过的投稿 PR
async function submissionOf(settings, slug, listed) {
	if (listed) return { state: "listed", pr: null, url: null, at: null };
	if (!slug) return { state: "none", pr: null, url: null, at: null };
	const [owner, repo] = slug.split("/");
	if (!owner || !repo) return { state: "none", pr: null, url: null, at: null };
	const list = await ghOptional(settings, `/repos/${MARKET_REPO}/pulls?state=all&head=${owner}:market/add-${repo}&per_page=1`);
	const row = Array.isArray(list) ? list[0] : null;
	if (!row) return { state: "none", pr: null, url: null, at: null };
	return {
		state: row.merged_at ? "merged" : row.state === "open" ? "pending" : "closed",
		pr: Number(row.number) || null,
		url: row.html_url || null,
		at: row.merged_at || row.updated_at || null,
	};
}

async function describeMine(settings, profile, catalog, index, seen) {
	const mine = [];
	const added = new Set();
	// 「我」是谁：优先用 /user 的登录名（可信），其次 github: 规格里钉的 owner。
	// 两个都没有时才退化用各插件 manifest 的 owner——那种情况无法分辨，只能宁可多列不可漏。
	const owners = new Set();
	if (settings.tokenLogin) owners.add(String(settings.tokenLogin).toLowerCase());
	// 只有拿不到登录名时才退而用规格里的 owner；否则 github: 装的第三方插件会把别人的仓库也拉进来
	if (!owners.size) {
		for (const plugin of profile.plugins) if (plugin.git) owners.add(plugin.git.owner.toLowerCase());
	}
	if (!owners.size) {
		for (const plugin of profile.plugins) {
			const owner = String(plugin.repoSlug || "").split("/")[0];
			if (owner) owners.add(owner.toLowerCase());
		}
	}
	// 配置里写死的名单优先于一切推断：装成什么规格、登录哪个账号都不影响
	const projectNames = (settings.mineProjects || []).map((project) => String(project.name).toLowerCase());
	const forced = new Set([...(settings.minePlugins || []), ...projectNames].map((name) => String(name).toLowerCase()));
	for (const plugin of profile.plugins) {
		const pinned = forced.has(plugin.name.toLowerCase());
		const slug = plugin.git ? plugin.git.slug : plugin.repoSlug;
		// 本地开发、还没推到任何仓库的插件：也列出来，只是 GitHub 那几格是空的
		if (!slug) {
			if (plugin.kind !== "local" && !pinned) continue;
			const key = `local:${plugin.name.toLowerCase()}`;
			if (added.has(key)) continue;
			added.add(key);
			mine.push({
				name: plugin.name,
				repo: "",
				url: "",
				local: true,
				version: plugin.installedVersion || null,
				npm: "",
				stars: 0,
				openIssues: 0,
				downloads: null,
				description: "",
				release: null,
				comments: null,
				newComments: 0,
				catalog: null,
				note: pinned ? "名单内 · 未匹配到仓库" : plugin.dir ? `本地开发 · ${path.basename(plugin.dir)}` : "本地开发 · 未匹配仓库",
				pinned,
				market: marketMeta(plugin.manifest),
				pushable: Boolean(plugin.dir),
				submission: { state: "none", pr: null, url: null, at: null },
			});
			continue;
		}
		if (added.has(slug.toLowerCase())) continue;
		if (!pinned && owners.size && !owners.has(slug.split("/")[0].toLowerCase())) continue;
		added.add(slug.toLowerCase());
		mine.push(await mineEntry(settings, slug, plugin, catalog, index, seen));
	}
	const addedNames = new Set(mine.map((entry) => String(entry.name).toLowerCase()));
	for (const project of settings.mineProjects || []) {
		if (!project || !project.name || addedNames.has(project.name.toLowerCase())) continue;
		const manifest = await readManifest(project.dir);
		const slug = project.repo || (await repoFromGitConfig(project.dir)) || repoFromManifest(manifest) || "";
		if (slug) {
			if (added.has(slug.toLowerCase())) continue;
			const entry = await mineEntry(
				settings,
				slug,
				{ name: project.name, kind: "local", spec: project.dir ? `project:${project.dir}` : "project", repoSlug: slug, dir: project.dir || null, installedVersion: null, enabled: false, manifest },
				catalog,
				index,
				seen,
			);
			entry.project = true;
			entry.installed = false;
			entry.pushable = false;
			entry.local = false;
			entry.note = project.dir ? `本地项目 · 未安装 · ${path.basename(project.dir)}` : "关联仓库 · 未安装";
			added.add(slug.toLowerCase());
			addedNames.add(project.name.toLowerCase());
			mine.push(entry);
		} else {
			addedNames.add(project.name.toLowerCase());
			mine.push({
				name: project.name,
				repo: "",
				url: "",
				local: true,
				project: true,
				installed: false,
				version: null,
				npm: "",
				stars: 0,
				openIssues: 0,
				downloads: null,
				description: manifest?.description || "",
				release: null,
				comments: null,
				newComments: 0,
				catalog: null,
				note: project.dir ? `本地项目 · 未关联仓库 · ${path.basename(project.dir)}` : "本地项目 · 未关联仓库",
				market: marketMeta(manifest),
				pushable: false,
				submission: { state: "none", pr: null, url: null, at: null },
			});
		}
	}
	for (const extra of settings.extraPlugins) {
		if (profile.plugins.some((p) => p.git && p.git.slug.toLowerCase() === extra.toLowerCase())) continue;
		if (added.has(extra.toLowerCase())) continue;
		if (/^npm:/i.test(extra)) {
			mine.push(await mineEntry(settings, null, { name: extra.slice(4), spec: extra, kind: "npm", npm: extra.slice(4) }, catalog, index, seen));
			continue;
		}
		if (parseGitSpec(extra)) {
			added.add(extra.toLowerCase());
			mine.push(await mineEntry(settings, extra, null, catalog, index, seen));
		}
	}
	return mine;
}

async function mineEntry(settings, slugOverride, plugin, catalog, index, seen) {
	const git = plugin?.git || (slugOverride ? parseGitSpec(slugOverride) : null);
	const npmName = plugin?.npm || (plugin?.kind === "npm" ? plugin.name : "");
	const entry = {
		name: plugin?.name || (npmName ? npmName : git ? `${git.owner}/${git.repo}` : "unknown"),
		repo: git ? git.slug : "",
		url: git ? `https://github.com/${git.slug}` : "",
		version: plugin?.installedVersion || null,
		npm: npmName || "",
		stars: 0,
		openIssues: 0,
		downloads: null,
		description: "",
		release: null,
		comments: null,
		newComments: 0,
		catalog: null,
	};

	if (git) {
		const [info, release, talk] = await Promise.all([
			ghOptional(settings, `/repos/${git.slug}`),
			ghOptional(settings, `/repos/${git.slug}/releases?per_page=1`),
			comments(settings, git.slug),
		]);
		if (info) {
			entry.stars = Number(info.stargazers_count) || 0;
			entry.openIssues = Number(info.open_issues_count) || 0;
			entry.description = String(info.description || "");
			entry.url = info.html_url || entry.url;
			entry.homepage = info.homepage || "";
			entry.pushedAt = info.pushed_at || null;
		}
		const first = Array.isArray(release) ? release[0] : null;
		if (first) {
			entry.release = {
				tag: String(first.tag_name || ""),
				at: first.published_at || first.created_at || "",
				url: first.html_url || "",
				notes: plainText(first.body).slice(0, 400),
			};
		}
		entry.comments = talk;
		const catalogRow = await findListing(settings, catalog, index, git.slug);
		if (catalogRow) entry.catalog = catalogRow;
		if (!npmName && catalogRow?.npm) {
			entry.npm = catalogRow.npm;
		}
	}

	if (entry.npm) {
		const [latest, downloads] = await Promise.all([npmLatest(settings, entry.npm), npmDownloads(settings, entry.npm)]);
		entry.latest = latest?.version || null;
		entry.downloads = downloads;
		if (!entry.catalog) entry.catalog = index.byNpm.get(entry.npm.toLowerCase()) || null;
	}

	if (entry.comments) {
		const previous = Number(seen[entry.repo] ?? Number.NaN);
		entry.newComments = Number.isFinite(previous) ? Math.max(0, entry.comments.count - previous) : 0;
	}
	const catalogRow = entry.catalog;
	if (catalogRow) {
		entry.catalog = {
			repo: catalogRow.repo,
			stars: catalogRow.stars,
			downloads: catalogRow.downloads,
			added: catalogRow.added,
			page: catalogRow.page,
			url: catalogRow.url,
		};
	}
	// 有仓库但目录里查不到 —— 市场还没收录，值得提醒一句
	entry.inCatalog = Boolean(catalogRow);
	entry.market = marketMeta(plugin?.manifest);
	entry.pushable = Boolean(plugin?.dir);
	entry.submission = await submissionOf(settings, entry.repo, entry.inCatalog);
	return entry;
}

/* ------------------------------------------------------------------ trends */

// 上架时间的分布：周看 12 周、月看 12 个月、年只留最近一年（跨年的窗口就两个柱子）。
// 数据全部来自目录的 added 字段，不用自己攒历史，也就不存在“补数据”的问题。
const DAY_MS = 86400000;
function buildSeries(plugins) {
	const counts = new Map();
	for (const item of plugins) {
		const day = String(item.added || "").slice(0, 10);
		if (day) counts.set(day, (counts.get(day) || 0) + 1);
	}
	const days = [...counts.keys()].sort();
	const sum = (from, to) => {
		let total = 0;
		for (const day of days) {
			if (day >= from && day < to) total += counts.get(day);
		}
		return total;
	};
	const iso = (date) => date.toISOString().slice(0, 10);
	const today = new Date();
	today.setHours(0, 0, 0, 0);

	const week = [];
	for (let i = 11; i >= 0; i -= 1) {
		const start = new Date(today.getTime() - ((today.getDay() + 6) % 7 + i * 7) * DAY_MS);
		const end = new Date(start.getTime() + 7 * DAY_MS);
		week.push({ label: `${start.getMonth() + 1}/${start.getDate()}`, count: sum(iso(start), iso(end)) });
	}

	const month = [];
	for (let i = 11; i >= 0; i -= 1) {
		const start = new Date(today.getFullYear(), today.getMonth() - i, 1);
		const end = new Date(today.getFullYear(), today.getMonth() - i + 1, 1);
		month.push({ label: `${start.getFullYear()}-${String(start.getMonth() + 1).padStart(2, "0")}`, count: sum(iso(start), iso(end)) });
	}

	const year = [];
	const first = new Date(today.getTime() - 365 * DAY_MS);
	const tomorrow = new Date(today.getTime() + DAY_MS);
	for (let y = first.getFullYear(); y <= today.getFullYear(); y += 1) {
		const start = new Date(Math.max(new Date(y, 0, 1).getTime(), first.getTime()));
		const end = min(new Date(y + 1, 0, 1), tomorrow);
		year.push({ label: String(y), count: sum(iso(start), iso(end)) });
	}

	return { week, month, year, retentionDays: 365 };
}

function min(a, b) {
	return a.getTime() <= b.getTime() ? a : b;
}

function buildTrend(settings, catalog) {
	const cutoff = new Date(Date.now() - settings.trendDays * 86400000).toISOString().slice(0, 10);
	const withDate = catalog.plugins.filter((item) => item.added);
	const series = buildSeries(withDate);
	const fresh = withDate
		.filter((item) => item.added.slice(0, 10) >= cutoff)
		.sort((a, b) => b.stars - a.stars || String(b.added).localeCompare(String(a.added)))
		.slice(0, settings.trendCount);
	const stars = catalog.plugins
		.slice()
		.sort((a, b) => b.stars - a.stars)
		.slice(0, settings.trendCount);
	const downloads = catalog.plugins
		.filter((item) => item.downloads > 0)
		.slice()
		.sort((a, b) => b.downloads - a.downloads)
		.slice(0, settings.trendCount);
	const shape = (item) => ({
		name: item.name || item.repo,
		repo: item.repo,
		url: item.url,
		page: item.page,
		npm: item.npm,
		stars: item.stars,
		downloads: item.downloads,
		added: item.added,
		summary: item.summary.slice(0, 140),
	});
	return {
		days: settings.trendDays,
		totalPlugins: catalog.plugins.length,
		catalogUpdatedAt: catalog.updatedAt,
		catalogSource: catalog.source,
		addedCount: withDate.filter((item) => item.added.slice(0, 10) >= cutoff).length,
		series,
		added: fresh.map(shape),
		stars: stars.map(shape),
		downloads: downloads.map(shape),
	};
}

/* --------------------------------------------------------------- gathering */

async function collect(settings) {
	const credential = readGitCredential(settings);
	const configuredToken = settings.githubToken || "";
	settings.githubToken = configuredToken || credential.token;
	// 每次抓取重读一次名单：配置文件里的优先，其次状态目录的 mine.json（改了不用重启）
	const fromConfig = settings.minePluginsFromConfig || [];
	const fileMine = readMineFile();
	settings.minePlugins = fromConfig.length ? fromConfig : fileMine.names;
	const projectsByName = new Map();
	for (const item of [...(settings.mineProjectsFromConfig || []).map(normalizeMineEntry).filter(Boolean), ...fileMine.projects]) {
		projectsByName.set(item.name.toLowerCase(), item);
	}
	settings.mineProjects = [...projectsByName.values()];
	if (!settings.tokenLogin) {
		if (credential.username && (!configuredToken || configuredToken === credential.token)) {
			settings.tokenLogin = credential.username.toLowerCase();
		} else if (settings.githubToken) {
			settings.tokenLogin = String((await ghOptional(settings, "/user"))?.login || "").toLowerCase();
		}
	}
	const [catalog, profile] = await Promise.all([loadCatalog(settings), readProfile(settings)]);
	const index = catalogIndex(catalog);
	const previous = await readState();
	const seen = previous.seen && typeof previous.seen === "object" ? previous.seen : {};
	const [installed, mine] = await Promise.all([
		describeInstalled(settings, profile),
		describeMine(settings, profile, catalog, index, seen),
	]);
	const trend = buildTrend(settings, catalog);
	const updates = installed.filter((row) => row.updatable === true);
	const scanState = await readJson(SCAN_FILE);
	const scanRoot = scanState?.root || (settings.mineProjects[0]?.dir ? path.dirname(settings.mineProjects[0].dir) : "");
	const nextSeen = { ...seen };
	for (const entry of mine) {
		if (entry.comments && entry.repo) nextSeen[entry.repo] = entry.comments.count;
	}
	await writeJson(STATE_FILE, { seen: nextSeen, updatedAt: new Date().toISOString() });
	return {
		schema: 1,
		generatedAt: new Date().toISOString(),
		profile: { name: profile.name, pluginsTotal: profile.total, userPlugins: profile.plugins.length, updatable: updates.length },
		changes: {
			updatesAvailable: updates.length,
			newComments: mine.reduce((sum, entry) => sum + (entry.newComments || 0), 0),
			newPluginsInCatalog: trend.addedCount,
		},
		mine,
		installed,
		trend,
		scanRoot,
		sources: { catalog: catalog.source, catalogUpdatedAt: catalog.updatedAt, githubToken: Boolean(settings.githubToken) },
	};
}

async function readJson(file) {
	try {
		return JSON.parse(await fsp.readFile(file, "utf8"));
	} catch {
		return null;
	}
}

async function writeJson(file, value) {
	await fsp.mkdir(path.dirname(file), { recursive: true });
	await fsp.writeFile(file, JSON.stringify(value), "utf8");
}

async function readState() {
	return (await readJson(STATE_FILE)) || { seen: {} };
}

function isFresh(report, settings) {
	const at = Date.parse(report?.generatedAt || "");
	if (!Number.isFinite(at)) return false;
	return Date.now() - at < settings.refreshHours * 3600000;
}

function createService(settings) {
	let inflight = null;
	let memory = null;

	async function summary({ force = false } = {}) {
		const cached = memory || (await readJson(CACHE_FILE));
		if (!force && cached && isFresh(cached, settings)) {
			memory = cached;
			return cached;
		}
		if (inflight) return inflight;
		inflight = (async () => {
			try {
				const report = await collect(settings);
				memory = report;
				await writeJson(CACHE_FILE, report);
				return report;
			} catch (error) {
				if (cached) {
					const failure = errorFromException(error);
					memory = {
						...cached,
						stale: true,
						error: failure.body.message,
						errorCode: failure.body.code,
						errorRetryable: failure.body.retryable,
						errorRetryAfter: failure.body.retryAfter,
					};
					return memory;
				}
				throw error;
			} finally {
				inflight = null;
			}
		})();
		return inflight;
	}

	return { summary, cached: () => memory };
}

/* ------------------------------------------------------------------ market */

// 把本地开发中的插件投到市场目录：跑 bin/release.mjs（建库 → 提交 → 图标 → 投稿 PR）
async function pushToMarket(settings, service, name) {
	const profile = await readProfile(settings);
	const plugin = profile.plugins.find((row) => row.name === name);
	if (!plugin) return errorPayload("not_found", `profile 里没有插件 ${name}`);
	if (!plugin.dir) return errorPayload("publish_invalid", `找不到 ${name} 的本地目录，无法投稿`);
	if (!fs.existsSync(plugin.dir)) return errorPayload("publish_invalid", `目录不存在：${plugin.dir}`);
	const meta = marketMeta(plugin.manifest);
	// 描述来源：优先 package.json 的 dsh.market.en，其次仓库的英文简介
	let en = meta.en;
	if (!en && plugin.repoSlug) {
		const info = await ghOptional(settings, `/repos/${plugin.repoSlug}`);
		en = String(info?.description || "").trim();
	}
	if (!en) return errorPayload("publish_invalid", "没有可用的市场描述：在 package.json 的 dsh.market.en 写一句英文，或给仓库补一句英文简介");
	// 已收录的条目要改原来的 yml（仓库改过名时文件还是旧名），不能按新名另建一条
	const catalog = await loadCatalog(settings);
	const listing = await findListing(settings, catalog, catalogIndex(catalog), plugin.repoSlug || "");
	const repo = listing
		? listing.repo.split("/")[1]
		: plugin.repoSlug
			? plugin.repoSlug.split("/")[1]
			: String(plugin.manifest?.name || name).replace(/^@[^/]+\//, "");
	const category = meta.category || listing?.category || "tools";
	const args = ["--dir", plugin.dir, "--repo", repo, "--category", category, "--en", en];
	if (meta.zh) args.push("--zh", meta.zh);
	if (plugin.repoSlug) args.push("--url", `https://github.com/${plugin.repoSlug}`);
	// github: 装的是 node_modules 快照，只投目录条目，别拿它覆盖仓库里的源码树
	if (!/^link:/i.test(plugin.spec)) args.push("--no-publish");
	const icon = path.join(plugin.dir, "assets", "icon-180.png");
	if (fs.existsSync(icon)) args.push("--icon-file", icon);
	const result = await release(plugin.dir, args, { token: localToken(settings) });
	// 新开 PR 与「PR 已存在」两种输出都带同一个链接，直接按 URL 抓
	const match = /https:\/\/github\.com\/awesome-dsh-plugin\/awesome-dsh-plugin\/pull\/\d+/.exec(result.output);
	service.summary({ force: true }).catch(() => null);
	const base = {
		repo: `${repo}（category ${category}）`,
		pr: match ? match[0] : null,
		output: result.output.split("\n").slice(-6).join("\n"),
	};
	if (result.ok) return { ok: true, ...base, error: null };
	// A timed-out/killed child may already have created the branch/release/PR.
	// Return a retryable "unknown outcome" instead of a definite failure.
	return { ...releaseError(result), ...base };
}

/* ------------------------------------------------------------------ digest */

function digest(report, limit = 5) {
	const lines = [];
	const short = (text, size) => (String(text || "").length > size ? `${String(text).slice(0, size)}…` : String(text || ""));
	lines.push(`# 插件雷达 · ${new Date(report.generatedAt).toLocaleString("zh-CN")}`);
	lines.push("");
	lines.push(
		`概览：我的插件 ${report.mine.length} 个，已安装用户插件 ${report.profile.userPlugins} 个，可更新 ${report.changes.updatesAvailable} 个；新评论 ${report.changes.newComments} 条；近 ${report.trend.days} 天新增插件 ${report.trend.addedCount} 个。`,
	);
	lines.push("");
	lines.push("## 我的插件");
	if (!report.mine.length) lines.push("- 未发现 github: 来源的自有插件，可在 config.extraPlugins 中补充。");
	for (const entry of report.mine.slice(0, limit)) {
		const hasDownloads = entry.downloads !== null && entry.downloads !== undefined;
		const head = entry.local
			? `- **${entry.name}** 本地开发 · 未匹配仓库（在 package.json 补 repository 可自动识别）`
			: `- **${entry.name}** ⭐ ${entry.stars} · issue ${entry.openIssues}${hasDownloads ? ` · 月下载 ${entry.downloads}` : ""}`;
		const bits = [];
		const submission = entry.submission || {};
		if (submission.state === "pending") bits.push(`市场待审 PR#${submission.pr}`);
		else if (submission.state === "merged") bits.push("市场投稿已合并·等目录重建");
		else if (submission.state === "closed") bits.push("市场投稿已关闭");
		else if (entry.repo && entry.inCatalog === false && entry.installed !== false && !entry.project) bits.push("市场未收录");
		if (entry.project) bits.push("关联项目");
		if (entry.installed === false) bits.push("未安装");
		if (entry.latest) bits.push(`npm ${entry.latest}`);
		if (entry.release?.tag) bits.push(`release ${entry.release.tag}`);
		if (entry.comments) bits.push(entry.comments.exists ? `评论 ${entry.comments.count} 条（新 ${entry.newComments}）` : "评论 0 条（暂无讨论）");
		lines.push(`${head}${bits.length ? ` — ${bits.join(" · ")}` : ""}`);
		const last = entry.comments?.latest?.[0];
		if (last) lines.push(`  - 最新评论 @${last.author}（${last.at.slice(0, 10)}）：${short(last.body, 120)}`);
	}
	lines.push("");
	lines.push("## 已安装插件更新");
	const updates = report.installed.filter((row) => row.updatable === true);
	if (!updates.length) lines.push("- 全部是最新版。");
	for (const row of updates) lines.push(`- **${row.name}** ${row.version || "?"} → ${row.latest || row.headSha?.slice(0, 7) || "?"}${row.url ? `（${row.url}）` : ""}`);
	lines.push("");
	lines.push(`## 生态趋势（近 ${report.trend.days} 天）`);
	for (const item of report.trend.added.slice(0, limit)) lines.push(`- 新上架 ${item.repo} ⭐ ${item.stars} — ${short(item.summary, 90)}`);
	lines.push(`- 星标榜首：${report.trend.stars.slice(0, 5).map((item) => `${item.repo}(⭐${item.stars})`).join("、")}`);
	lines.push(`- 下载榜首：${report.trend.downloads.slice(0, 5).map((item) => `${item.npm || item.repo}(${item.downloads})`).join("、")}`);
	return lines.join("\n");
}

/* -------------------------------------------------------------------- wire */

export const inject = ["tools"];

function jsonResponse(value, status = 200, headers = {}) {
	return new Response(JSON.stringify(value), { status, headers: { "content-type": "application/json; charset=utf-8", ...headers } });
}

export function apply(ctx, config) {
	trustSystemCertificates();
	const settings = readConfig(config);
	const service = createService(settings);
	const publishGate = createPublishGate();

	ctx.effect(() => {
		let stopped = false;
		const disposers = [];
		let registered = false;
		const registerRoutes = () => {
			if (registered || stopped) return true;
			let connection;
			try {
				connection = ctx.get("connection");
			} catch {
				connection = undefined;
			}
			if (!connection?.fetch?.register) return false;
			disposers.push(
				connection.fetch.register({
					path: "/api/plugin-radar/summary",
					methods: ["GET"],
					requestBody: "buffered",
					fetch: async () => {
						try {
							return jsonResponse(await service.summary());
						} catch (error) {
							const failure = errorFromException(error);
							return jsonResponse(failure.body, failure.status);
						}
					},
				}),
			);
			disposers.push(
				connection.fetch.register({
					path: "/api/plugin-radar/refresh",
					methods: ["POST"],
					requestBody: "buffered",
					fetch: async () => {
						try {
							return jsonResponse(await service.summary({ force: true }));
						} catch (error) {
							const failure = errorFromException(error);
							return jsonResponse(failure.body, failure.status);
						}
					},
				}),
			);
			disposers.push(
				connection.fetch.register({
					path: "/api/plugin-radar/scan",
					methods: ["POST"],
					requestBody: "buffered",
					fetch: async (request) => {
						let body = null;
						try {
							body = await request.json();
						} catch {
							return jsonResponse(errorPayload("bad_request", "Request body must be valid JSON"), 400);
						}
						try {
							const result = await scanWorkspace(settings, body?.root);
							await writeJson(SCAN_FILE, { root: result.root, at: result.scannedAt });
							return jsonResponse(result);
						} catch (error) {
							if (error?.code === "bad_request" || error?.code === "not_found") {
								return jsonResponse(errorPayload(error.code, error.message), error.code === "not_found" ? 404 : 400);
							}
							const failure = errorFromException(error);
							return jsonResponse(failure.body, failure.status);
						}
					},
				}),
			);
			disposers.push(
				connection.fetch.register({
					path: "/api/plugin-radar/mine",
					methods: ["POST"],
					requestBody: "buffered",
					fetch: async (request) => {
						let body = null;
						try {
							body = await request.json();
						} catch {
							return jsonResponse(errorPayload("bad_request", "Request body must be valid JSON"), 400);
						}
						if (!body || typeof body !== "object" || Array.isArray(body)) {
							return jsonResponse(errorPayload("bad_request", "Request body must be an object"), 400);
						}
						try {
							const result = await saveMineProjects(settings, body);
							service.summary({ force: true }).catch(() => null);
							return jsonResponse(result);
						} catch (error) {
							if (error?.code === "bad_request" || error?.code === "not_found") {
								return jsonResponse(errorPayload(error.code, error.message), error.code === "not_found" ? 404 : 400);
							}
							const failure = errorFromException(error);
							return jsonResponse(failure.body, failure.status);
						}
					},
				}),
			);
			disposers.push(
				connection.fetch.register({
					path: "/api/plugin-radar/publish",
					methods: ["POST"],
					requestBody: "buffered",
					fetch: async (request) => {
						let body = null;
						try {
							body = await request.json();
						} catch {
							return jsonResponse(errorPayload("bad_request", "Request body must be valid JSON"), 400);
						}
						const name = typeof body?.name === "string" ? body.name.trim() : "";
						if (!name) return jsonResponse(errorPayload("bad_request", "Missing plugin name"), 400);
						const idempotencyKey = typeof body?.idempotencyKey === "string" ? body.idempotencyKey.trim().slice(0, 200) : "";
						try {
							const outcome = await publishGate.run(name, idempotencyKey, () => pushToMarket(settings, service, name));
							if (outcome.state === "conflict") {
								if (outcome.reason === "key_reuse") {
									return jsonResponse(
										errorPayload("idempotency_conflict", "This idempotency key already belongs to a different submission", { retryable: false }),
										409,
									);
								}
								return jsonResponse(
									errorPayload("publish_in_progress", `A submission for ${name} is already in progress`, {
										retryable: true,
										retryAfter: outcome.retryAfter,
									}),
									409,
									{ "retry-after": String(outcome.retryAfter || 5) },
								);
							}
							const result = outcome.value;
							if (result && result.ok) return jsonResponse(result, 200);
							const code = result && result.code ? result.code : "publish_failed";
							const status = code === "not_found" ? 404 : code === "publish_invalid" ? 422 : code === "publish_failed" ? 502 : code === "timeout" ? 504 : 400;
							const payload = {
								...(result || {}),
								...errorPayload(code, (result && (result.message || result.error)) || "Submission failed", {
									retryable: result?.retryable === true,
									retryAfter: result?.retryAfter,
								}),
							};
							return jsonResponse(payload, status);
						} catch (error) {
							const failure = errorFromException(error);
							return jsonResponse(failure.body, failure.status);
						}
					},
				}),
			);
			registered = true;
			return true;
		};
		if (!registerRoutes()) {
			ctx.logger?.info?.("[plugin-radar] waiting for the connection service to register /api/plugin-radar/* routes");
			const unsubscribe = ctx.on?.("internal/service", () => registerRoutes());
			if (typeof unsubscribe === "function") disposers.push(unsubscribe);
			let attempts = 0;
			const timer = setInterval(() => {
				attempts += 1;
				if (registerRoutes() || attempts > 120) clearInterval(timer);
			}, 500);
			if (timer.unref) timer.unref();
			disposers.push(() => clearInterval(timer));
		}
		return () => {
			stopped = true;
			const pending = disposers.splice(0);
			return Promise.allSettled(pending.map((dispose) => (typeof dispose === "function" ? dispose() : dispose)));
		};
	}, "plugin-radar /api routes");

	ctx.effect(() =>
		ctx.tools.register({
			name: "plugin_radar",
			description:
				"Daily intelligence for DSH plugins in one place: my own plugins (stars, issues, latest release, giscus comments on the market site), installed plugins that have updates, and ecosystem trends (new catalog entries, star/download leaders). Use it when the user asks about their plugin's downloads/comments, whether an installed plugin is outdated, or what is new in the DSH plugin ecosystem.",
			parameters: {
				type: "object",
				additionalProperties: false,
				properties: {
					refresh: { type: "boolean", description: "Force a fresh crawl instead of using the cached report (default false)." },
					limit: { type: "number", description: "How many rows per section to show (default 5, max 20)." },
				},
			},
			output: {
				schema: { type: "object", additionalProperties: false, properties: { ok: { type: "boolean" }, text: { type: "string" } }, required: ["ok", "text"] },
				render: (_args, value) => [{ type: "text", text: String(value?.text || "") }],
			},
			timeoutMs: 180000,
			async execute(args) {
				try {
					const report = await service.summary({ force: args?.refresh === true });
					const limit = clamp(Number(args?.limit) || 5, 1, 20);
					return { ok: true, text: digest(report, limit) };
				} catch (error) {
					return { ok: false, text: `插件雷达抓取失败：${String((error && error.message) || error)}` };
				}
			},
		}),
	);
}
