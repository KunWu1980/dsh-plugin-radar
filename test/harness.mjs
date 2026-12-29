// Local harness: load the host plugin with a stub ctx and run the real crawl once.
const captured = { tools: [], routes: new Map() };
const ctx = {
	effect: (fn) => {
		const dispose = fn();
		return () => (typeof dispose === "function" ? dispose() : undefined);
	},
	on: () => () => {},
	logger: { info: (m) => console.log("[log]", m) },
	get: (name) =>
		name === "connection"
			? { fetch: { register: (spec) => (captured.routes.set(spec.path, spec), () => captured.routes.delete(spec.path)) } }
			: undefined,
	tools: { register: (tool) => (captured.tools.push(tool), () => {}) },
};

const mod = await import("../index.js");
mod.apply(ctx, { extraPlugins: [], refreshHours: 6, minePlugins: process.env.RADAR_MINE ? process.env.RADAR_MINE.split(",") : [] });
console.log("routes:", [...captured.routes.keys()], "tools:", captured.tools.map((t) => t.name));

const started = Date.now();
const result = await captured.tools[0].execute({ refresh: true, limit: 5 });
console.log(`\n--- ${Date.now() - started}ms --- ok=${result.ok}\n`);
console.log(result.text);

const summaryRoute = captured.routes.get("/api/plugin-radar/summary");
const response = await summaryRoute.fetch(new Request("http://localhost/api/plugin-radar/summary"));
const body = await response.json();
console.log("\nstatus", response.status, "keys", Object.keys(body));
console.log("installed:", JSON.stringify(body.installed?.map((r) => [r.name, r.version, r.latest, r.updatable, r.kind])));
console.log("mine:", JSON.stringify(body.mine?.map((r) => [r.name, r.repo, r.stars, r.comments?.count, r.downloads, r.release?.tag])));
console.log("push:", JSON.stringify(body.mine?.map((r) => [r.name, r.inCatalog, r.pushable, r.submission?.state, r.submission?.pr, r.market?.category, r.market?.en ? "en" : ""])));
console.log("trend counts:", body.trend?.added?.length, body.trend?.stars?.length, body.trend?.downloads?.length, "total", body.trend?.totalPlugins, "addedCount", body.trend?.addedCount);
console.log("series:", JSON.stringify(body.trend?.series?.week?.map((r) => r.count)), JSON.stringify(body.trend?.series?.month?.map((r) => [r.label, r.count])), JSON.stringify(body.trend?.series?.year));
console.log("changes:", JSON.stringify(body.changes), "profile:", JSON.stringify(body.profile), "sources:", JSON.stringify(body.sources));
