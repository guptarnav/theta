import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
// src/lib/config.ts
var DEFAULT_CONFIG = {
	id: "winter-2026",
	name: "Winter break 2026",
	start: "2026-12-15",
	end: "2027-01-11",
	timezone: "Asia/Kolkata",
	reportTimezone: "Asia/Kolkata",
	dayBoundaryHour: 4,
	streakMinHours: 4,
	accent: "#22C55E",
	tracks: [
		{
			"id": "mental-math",
			"name": "Mental math",
			"kind": "zetamac",
			"unitTarget": 10,
			"unitLabel": "pts over baseline",
			"daily": [{
				"from": "2026-12-15",
				"hours": .25
			}]
		},
		{
			"id": "leetcode",
			"name": "LeetCode",
			"kind": "leetcode",
			"unitTarget": 60,
			"unitLabel": "problems",
			"daily": [{
				"from": "2026-12-15",
				"hours": 2
			}]
		},
		{
			"id": "probability",
			"name": "Probability",
			"kind": "probability",
			"unitTarget": 150,
			"unitLabel": "problems",
			"daily": [{
				"from": "2026-12-15",
				"hours": 1.25
			}]
		},
		{
			"id": "rapt",
			"name": "RAPT",
			"kind": "milestones",
			"unitTarget": null,
			"unitLabel": "milestones",
			"githubRepo": "guptarnav/RAPT",
			"daily": [{
				"from": "2026-12-15",
				"hours": 1.75
			}],
			"milestones": [
				"Data pipeline: pull and clean price history",
				"Pair selection: correlation and cointegration screen",
				"Spread model and z-score signals",
				"Backtester with costs and slippage",
				"Walk-forward evaluation",
				"Risk metrics: Sharpe, drawdown, turnover",
				"Writeup and README"
			]
		},
		{
			"id": "outreach",
			"name": "Outreach",
			"kind": "outreach",
			"unitTarget": 50,
			"unitLabel": "emails",
			"daily": [{
				"from": "2026-12-15",
				"hours": 1
			}]
		},
		{
			"id": "java",
			"name": "Java",
			"kind": "milestones",
			"unitTarget": null,
			"unitLabel": "milestones",
			"daily": [{
				"from": "2026-12-15",
				"hours": 0
			}, {
				"from": "2027-01-05",
				"hours": 1
			}],
			"milestones": [
				"Syntax, types, control flow",
				"Classes, objects, constructors",
				"Inheritance and polymorphism",
				"Interfaces and abstract classes",
				"Exceptions and file I/O",
				"Generics and collections",
				"JUnit basics",
				"One small OOP project"
			]
		}
	]
};
function dailyTargetHours(t, day) {
	let h = 0;
	for (const e of [...t.daily].sort((a, b) => a.from.localeCompare(b.from))) if (e.from <= day) h = e.hours;
	return h;
}
function validateConfig(c) {
	if (!c || typeof c !== "object") return false;
	const o = c;
	return typeof o.id === "string" && /^\d{4}-\d{2}-\d{2}$/.test(o.start) && /^\d{4}-\d{2}-\d{2}$/.test(o.end) && Array.isArray(o.tracks) && o.tracks.every((t) => typeof t.id === "string" && Array.isArray(t.daily));
}
// src/lib/day.ts
var fmtCache = /* @__PURE__ */ new Map();
function localParts(ts, tz) {
	if (!tz) {
		const d = new Date(ts);
		return {
			y: d.getFullYear(),
			m: d.getMonth() + 1,
			d: d.getDate(),
			h: d.getHours(),
			min: d.getMinutes()
		};
	}
	let f = fmtCache.get(tz);
	if (!f) {
		f = new Intl.DateTimeFormat("en-US", {
			timeZone: tz,
			year: "numeric",
			month: "numeric",
			day: "numeric",
			hour: "numeric",
			minute: "numeric",
			hourCycle: "h23"
		});
		fmtCache.set(tz, f);
	}
	const o = {};
	for (const p of f.formatToParts(ts)) if (p.type !== "literal") o[p.type] = Number(p.value);
	return {
		y: o.year,
		m: o.month,
		d: o.day,
		h: o.hour % 24,
		min: o.minute
	};
}
var pad = (n) => String(n).padStart(2, "0");
var keyOf = (y, m, d) => `${y}-${pad(m)}-${pad(d)}`;
function parseKey(k) {
	const [y, m, d] = k.split("-").map(Number);
	return Date.UTC(y, m - 1, d);
}
function addDays(k, n) {
	const t = new Date(parseKey(k) + n * 864e5);
	return keyOf(t.getUTCFullYear(), t.getUTCMonth() + 1, t.getUTCDate());
}
function dayDiff(a, b) {
	return Math.round((parseKey(b) - parseKey(a)) / 864e5);
}
function dayKey(ts, boundaryHour = 4, tz) {
	const p = localParts(ts, tz);
	const k = keyOf(p.y, p.m, p.d);
	return p.h < boundaryHour ? addDays(k, -1) : k;
}
function daysBetween(a, b) {
	const out = [];
	for (let k = a; k <= b; k = addDays(k, 1)) out.push(k);
	return out;
}
/** 0 = Sunday */
function weekday(k) {
	return new Date(parseKey(k)).getUTCDay();
}
/** ISO week key, e.g. 2026-W51 -> "2026-51". */
function isoWeek(k) {
	const t = new Date(parseKey(k));
	const dow = (t.getUTCDay() + 6) % 7;
	t.setUTCDate(t.getUTCDate() - dow + 3);
	const year = t.getUTCFullYear();
	return `${year}-${pad(Math.ceil(((t.getTime() - Date.UTC(year, 0, 1)) / 864e5 + 1) / 7))}`;
}
/** Monday of the ISO week containing k. */
function weekStart(k) {
	return addDays(k, -((weekday(k) + 6) % 7));
}
// src/lib/stats.ts
function minutesByDay(logs, trackId) {
	const m = /* @__PURE__ */ new Map();
	for (const l of logs) if (!l.deleted && (!trackId || l.trackId === trackId)) m.set(l.day, (m.get(l.day) ?? 0) + l.minutes);
	return m;
}
function sumRange(m, from, to) {
	let s = 0;
	for (const [k, v] of m) if (k >= from && k <= to) s += v;
	return s;
}
var ZETAMAC_STANDARD = (g) => g.mode === "standard" && g.durationS === 120 && !g.deleted;
function zetamacSeries(games) {
	const gs = games.filter(ZETAMAC_STANDARD).sort((a, b) => a.ts - b.ts);
	const base = gs.length >= 3 ? (gs[0].score + gs[1].score + gs[2].score) / 3 : null;
	const pts = gs.map((g, i) => {
		const w = gs.slice(Math.max(0, i - 6), i + 1);
		return {
			i,
			ts: g.ts,
			day: g.day,
			score: g.score,
			avg7: w.reduce((s, x) => s + x.score, 0) / w.length
		};
	});
	const pb = gs.reduce((m, g) => Math.max(m, g.score), 0);
	const last7 = gs.slice(-7);
	const avg7 = last7.length ? last7.reduce((s, g) => s + g.score, 0) / last7.length : null;
	return {
		games: gs,
		baseline: base,
		points: pts,
		pb,
		avg7,
		delta: base != null && avg7 != null ? avg7 - base : null
	};
}
function inc(m, k, n = 1) {
	if (k) m.set(k, (m.get(k) ?? 0) + n);
}
function unitsFor(t, d) {
	const byDay = /* @__PURE__ */ new Map();
	switch (t.kind) {
		case "leetcode": {
			const solved = d.leetcode.filter((r) => !r.deleted && r.status !== "todo");
			solved.forEach((r) => inc(byDay, r.date));
			return {
				done: solved.length,
				target: t.unitTarget,
				byDay
			};
		}
		case "probability": {
			const ps = d.probability.filter((r) => !r.deleted);
			ps.forEach((r) => inc(byDay, r.day));
			return {
				done: ps.length,
				target: t.unitTarget,
				byDay
			};
		}
		case "outreach": {
			const os = d.outreach.filter((r) => !r.deleted);
			os.forEach((r) => inc(byDay, r.date));
			return {
				done: os.length,
				target: t.unitTarget,
				byDay
			};
		}
		case "milestones": {
			const ms = d.milestones.filter((m) => !m.deleted && m.trackId === t.id);
			const done = ms.filter((m) => m.done);
			done.forEach((m) => inc(byDay, m.doneDay));
			return {
				done: done.length,
				target: t.unitTarget ?? ms.length,
				byDay
			};
		}
		case "zetamac": {
			const z = zetamacSeries(d.games);
			return {
				done: z.delta != null ? Math.max(0, Math.round(z.delta * 10) / 10) : 0,
				target: t.unitTarget,
				byDay
			};
		}
		default: return {
			done: sumRange(minutesByDay(d.logs, t.id), "0000", "9999") / 60,
			target: t.unitTarget,
			byDay
		};
	}
}
/** Linear pace from term start. daysLeft counts today. */
function pace(done, target, today, start, end) {
	const total = dayDiff(start, end) + 1;
	const elapsed = Math.min(total, Math.max(0, dayDiff(start, today)));
	const daysLeft = Math.max(0, dayDiff(today, end) + 1);
	const expected = target * elapsed / total;
	return {
		done,
		target,
		daysLeft,
		needPerDay: daysLeft ? Math.max(0, target - done) / daysLeft : 0,
		expected,
		behind: Math.round(expected - done)
	};
}
function median(xs) {
	if (!xs.length) return NaN;
	const s = [...xs].sort((a, b) => a - b);
	const m = s.length >> 1;
	return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}
function zs(xs) {
	const n = xs.length;
	if (n < 2) return xs.map(() => 0);
	const mu = xs.reduce((a, b) => a + b, 0) / n;
	const sd = Math.sqrt(xs.reduce((a, b) => a + (b - mu) ** 2, 0) / n);
	return xs.map((x) => sd > 0 ? (x - mu) / sd : 0);
}
function graduated(obs, family) {
	const byDay = /* @__PURE__ */ new Map();
	for (const o of obs) {
		const a = byDay.get(o.day);
		if (a) a.push(o);
		else byDay.set(o.day, [o]);
	}
	let count = 0;
	for (const day of [...byDay.keys()].sort()) {
		const all = byDay.get(day);
		const fam = all.filter((o) => o.family === family);
		if (!fam.length) continue;
		if (median(fam.map((o) => o.ms)) / median(all.map((o) => o.ms)) <= 1.2) count++;
		else count = 0;
	}
	return count >= 3;
}
function weakness(obs, today) {
	const acc = /* @__PURE__ */ new Map();
	for (const o of obs) {
		const age = Math.max(0, dayDiff(o.day, today));
		const w = Math.pow(.5, age / 5);
		const a = acc.get(o.family) ?? {
			w: 0,
			l: 0,
			e: 0,
			n: 0
		};
		a.w += w;
		a.l += w * Math.log(Math.max(1, o.ms));
		a.e += w * (o.wrong > 0 ? 1 : 0);
		a.n++;
		acc.set(o.family, a);
	}
	const fams = [...acc.entries()].filter(([, a]) => a.w >= 3);
	const L = fams.map(([, a]) => a.l / a.w);
	const E = fams.map(([, a]) => a.e / a.w);
	const zL = zs(L);
	const zE = zs(E);
	return fams.map(([family, a], i) => {
		const score = .7 * zL[i] + .3 * zE[i];
		const grad = graduated(obs, family);
		return {
			family,
			n: a.n,
			weight: a.w,
			latency: Math.exp(L[i]),
			errorRate: E[i],
			zLatency: zL[i],
			zError: zE[i],
			score,
			graduated: grad,
			weak: score > .5 && !grad
		};
	}).sort((a, b) => b.score - a.score);
}
// src/lib/zetamac.ts
function familyLabel(f) {
	if (f === "add-carry") return "carry addition";
	if (f === "add-nocarry") return "addition, no carry";
	if (f === "sub-borrow") return "borrow subtraction";
	if (f === "sub-noborrow") return "subtraction, no borrow";
	const [k, n] = f.split("-");
	const sym = k === "mul" ? "×" : "÷";
	return n === "big" ? `${sym}13+` : `${sym}${n}`;
}
[...Array.from({ length: 11 }, (_, i) => `mul-${i + 2}`), ...Array.from({ length: 11 }, (_, i) => `div-${i + 2}`)];
// src/lib/report.ts
/** Summary of the ISO week starting Monday `from`, evaluated as of `asOf` (default: Sunday of that week). */
function weekSummary(c, d, from, asOf = addDays(from, 6)) {
	const to = addDays(from, 6);
	const days = daysBetween(from, to);
	const rows = c.tracks.map((t) => {
		const hours = sumRange(minutesByDay(d.logs, t.id), from, to) / 60;
		const target = days.reduce((s, k) => s + dailyTargetHours(t, k), 0);
		const u = unitsFor(t, d);
		return {
			name: t.name,
			hours,
			target,
			pct: target ? hours / target : hours > 0 ? 1 : 0,
			units: u.target ? `${fmt(u.done)}/${fmt(u.target)}` : "-"
		};
	});
	const std = zetamacSeries(d.games).games;
	const inWeek = std.filter((g) => g.day >= from && g.day <= to);
	const prev = std.filter((g) => g.day >= addDays(from, -7) && g.day < from);
	const avg = (xs) => xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null;
	const obs = [];
	for (const g of d.games) if (g.day <= to) for (const p of g.problems) obs.push({
		family: p.family,
		ms: p.ms,
		wrong: p.wrong,
		day: g.day
	});
	const weakest = weakness(obs, to).slice(0, 5).map((s) => ({
		family: familyLabel(s.family),
		latency: s.latency,
		score: s.score
	}));
	const behind = c.tracks.map((t) => {
		const u = unitsFor(t, d);
		if (!u.target) return null;
		const p = pace(u.done, u.target, asOf, c.start, c.end);
		return p.behind > 0 ? {
			name: t.name,
			behind: p.behind,
			needPerDay: p.needPerDay
		} : null;
	}).filter((x) => !!x);
	return {
		week: isoWeek(from),
		from,
		to,
		rows,
		total: {
			hours: rows.reduce((s, r) => s + r.hours, 0),
			target: rows.reduce((s, r) => s + r.target, 0)
		},
		zetamac: {
			games: inWeek.length,
			avg: avg(inWeek.map((g) => g.score)),
			prevAvg: avg(prev.map((g) => g.score)),
			best: inWeek.length ? Math.max(...inWeek.map((g) => g.score)) : null
		},
		weakest,
		behind
	};
}
var fmt = (x) => Number.isInteger(x) ? String(x) : x.toFixed(1);
var f1 = (x) => x == null ? "-" : x.toFixed(1);
function toMarkdown(s, review) {
	const L = [];
	L.push(`# Week ${s.week} (${s.from} to ${s.to})`, "");
	L.push("## Hours per track", "", "| Track | Hours | Target | Completion | Units |", "|---|---:|---:|---:|---:|");
	for (const r of s.rows) L.push(`| ${r.name} | ${r.hours.toFixed(1)} | ${r.target.toFixed(1)} | ${Math.round(r.pct * 100)}% | ${r.units} |`);
	L.push(`| Total | ${s.total.hours.toFixed(1)} | ${s.total.target.toFixed(1)} | ${s.total.target ? Math.round(s.total.hours / s.total.target * 100) : 0}% | |`, "");
	L.push("## Zetamac", "", "| Games | Avg | Prev week avg | Best |", "|---:|---:|---:|---:|");
	L.push(`| ${s.zetamac.games} | ${f1(s.zetamac.avg)} | ${f1(s.zetamac.prevAvg)} | ${s.zetamac.best ?? "-"} |`, "");
	L.push("## Weakest fact families", "");
	if (s.weakest.length) {
		L.push("| Family | Latency (ms) | Weakness |", "|---|---:|---:|");
		for (const w of s.weakest) L.push(`| ${w.family} | ${Math.round(w.latency)} | ${w.score.toFixed(2)} |`);
	} else L.push("Not enough data.");
	L.push("", "## Behind pace", "");
	if (s.behind.length) {
		L.push("| Track | Behind by | Needed per day |", "|---|---:|---:|");
		for (const b of s.behind) L.push(`| ${b.name} | ${b.behind} | ${b.needPerDay.toFixed(1)} |`);
	} else L.push("No track behind pace.");
	if (review && (review.worked || review.didnt || review.change)) L.push("", "## Review", "", `- Worked: ${review.worked || "-"}`, `- Did not work: ${review.didnt || "-"}`, `- One change: ${review.change || "-"}`);
	return L.join("\n") + "\n";
}
// scripts/report-cli.ts
var root = process.argv[2] ?? ".";
var read = (p, fb) => existsSync(p) ? JSON.parse(readFileSync(p, "utf8")) : fb;
var live = (xs) => xs.filter((x) => !x.deleted);
var dir = (d) => existsSync(d) ? readdirSync(d).filter((f) => f.endsWith(".json")).flatMap((f) => read(join(d, f), [])) : [];
var cfgRaw = read(join(root, "data/config.json"), null);
var c = validateConfig(cfgRaw) ? cfgRaw : DEFAULT_CONFIG;
var tz = c.reportTimezone || c.timezone;
var now = Date.now();
var force = process.env.FORCE === "1";
var lp = localParts(now, tz);
var dow = new Date(Date.UTC(lp.y, lp.m - 1, lp.d)).getUTCDay();
if (!force && !(dow === 0 && lp.h === 21)) {
	console.log(`skip: local ${tz} time is day ${dow} hour ${lp.h}`);
	process.exit(0);
}
var today = dayKey(now, 0, tz);
var from = weekStart(today);
var d = {
	logs: live(dir(join(root, "data/logs"))),
	games: live(dir(join(root, "data/zetamac"))),
	leetcode: live(read(join(root, "data/leetcode.json"), [])),
	probability: live(read(join(root, "data/probability.json"), [])),
	outreach: live(read(join(root, "data/outreach.json"), [])),
	milestones: live(read(join(root, "data/milestones.json"), []))
};
var reviews = read(join(root, "data/reviews.json"), []);
var week = isoWeek(from);
var md = toMarkdown(weekSummary(c, d, from, today), reviews.find((r) => r.id === week));
mkdirSync(join(root, "reports"), { recursive: true });
var out = join(root, `reports/week-${week}.md`);
writeFileSync(out, md);
console.log(`wrote ${out}`);
export {};
