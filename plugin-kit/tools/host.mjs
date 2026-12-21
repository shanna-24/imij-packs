// Generated from src/plugins/hostCore.ts by scripts/buildKitManifest.mjs: how Imij runs a filter: its ctx, margins and the band split.
// Don't edit this file; change the source and run node scripts/buildKitManifest.mjs.

//#region src/filters/bands.ts
/**
* How many source pixels an area filter works on at once: a band of rows plus its margin. Its float working copies
* then hold about 16 bytes a pixel each (256 MiB), however large the image.
*/
const BAND_PIXELS = 16 * 2 ** 20;
/**
* The band of `inner`'s rows `y0` to `y0 + height` in a source `srcHeight` rows high: what it reads is its rows and the
* filter's margin, or for a filter that says which rows it reads, those rows of `region` (the whole run's).
*/
function bandOf(filter, srcHeight, inner, region, y0, height) {
	if (filter.rowsRead) {
		const from = inner.y + y0 - region.y;
		const [first, last] = filter.rowsRead(from, from + height, region);
		return {
			y0,
			height,
			top: Math.max(0, region.y + first),
			bottom: Math.min(srcHeight, region.y + last + 1)
		};
	}
	return {
		y0,
		height,
		top: Math.max(0, inner.y + y0 - filter.margin),
		bottom: Math.min(srcHeight, inner.y + y0 + height + filter.margin)
	};
}
/** Rows of the region per band for `filter` over a source `srcWidth` wide; Infinity when it runs whole. */
function bandRows(filter, srcWidth, srcHeight, bandPixels = BAND_PIXELS) {
	if (filter.bandable === false || srcWidth * srcHeight <= bandPixels) return Infinity;
	return Math.max(1, Math.floor(bandPixels / srcWidth) - 2 * filter.margin);
}
/** An ImageData like `like` (the browser's, the worker's or node-canvas's), of `data` or blank. */
function imageLike(like, width, height, data) {
	const Make = like.constructor;
	return data ? new Make(data, width, height) : new Make(width, height);
}
/**
* Filters `src` into `out` (sized like `inner`). A point filter maps a copy of `src`, which is then the region itself;
* an area filter reads `src` around `inner`, as `AreaFilter.apply` describes. A large area filter run is worked out
* in bands of rows, each read with the filter's margin: its reach, so each band's result is exactly the whole run's.
*/
function computeFilter(filter, src, inner, origin, out, casts, opts = {}) {
	if (filter.kind === "point") {
		out.data.set(src.data);
		if (out.data.BYTES_PER_ELEMENT === 4 && !filter.unrounded) {
			if (!filter.applyDeep) throw new Error("This filter has no 16-bit form");
			const d = out.data;
			const deep = new Uint16Array(d.length);
			for (let i = 0; i < d.length; i++) deep[i] = Math.min(65535, Math.max(0, Math.round(d[i] * 257)));
			filter.applyDeep(deep);
			for (let i = 0; i < d.length; i++) d[i] = deep[i] / 257;
		} else filter.apply(out);
		opts.onBand?.(1, 1);
		return;
	}
	const region = opts.region ?? inner;
	const rows = bandRows(filter, src.width, src.height, opts.bandPixels);
	if (rows >= inner.height) {
		filter.apply(src, inner, origin, out, casts, region);
		opts.onBand?.(1, 1);
		return;
	}
	const total = Math.ceil(inner.height / rows);
	const rowBytes = src.width * 4;
	const outRowBytes = inner.width * 4;
	for (let band = 0; band < total; band++) {
		const y0 = band * rows;
		const height = Math.min(rows, inner.height - y0);
		const { top, bottom } = bandOf(filter, src.height, inner, region, y0, height);
		const bandSrc = imageLike(src, src.width, bottom - top, src.data.slice(top * rowBytes, bottom * rowBytes));
		const bandOut = imageLike(out, inner.width, height);
		const bandCasts = casts?.subarray(top * src.width, bottom * src.width);
		filter.apply(bandSrc, {
			x: inner.x,
			y: inner.y + y0 - top,
			width: inner.width,
			height
		}, {
			x: origin.x,
			y: origin.y + top
		}, bandOut, bandCasts, {
			...region,
			y: region.y - top
		});
		out.data.set(bandOut.data, y0 * outRowBytes);
		opts.onBand?.(band + 1, total);
	}
}
//#endregion
//#region src/plugins/hostCore.ts
/**
* The newest plugin API version this host speaks. API 1 filters are given 8-bit pixels (Uint8ClampedArray, 0–255);
* API 2 filters 16-bit ones (Uint16Array, 0–65,535), in 8-bit images too (their values ×257).
*/
const HOST_API = 2;
/** The most a margin may be, in pixels. */
const MAX_MARGIN = 1024;
/** Log lines a job may write before the rest are left out. */
const MAX_LOG_LINES = 100;
const MAX_LOG_CHARS = 1e3;
/** Checks what a filter script exports, for a filter the manifest says is `kind`. */
function checkModule(module, kind) {
	const f = module?.default;
	if (!f || typeof f !== "object") return {
		ok: false,
		problem: "The script has no default export."
	};
	if (typeof f.apply !== "function") return {
		ok: false,
		problem: "The filter has no apply function."
	};
	const apply = f.apply.bind(f);
	if (kind === "point") return {
		ok: true,
		filter: {
			kind,
			apply
		}
	};
	const m = f.margin;
	if (m === void 0) return {
		ok: true,
		filter: {
			kind,
			apply,
			margin: 0
		}
	};
	if (typeof m === "function") return {
		ok: true,
		filter: {
			kind,
			apply,
			margin: m.bind(f)
		}
	};
	const checked = checkMargin(m);
	if (typeof checked === "string") return {
		ok: false,
		problem: checked
	};
	return {
		ok: true,
		filter: {
			kind,
			apply,
			margin: checked.margin
		}
	};
}
function checkMargin(m) {
	if (m === "image") return { margin: "image" };
	if (typeof m !== "number" || !Number.isFinite(m) || m < 0) return "The margin must be a number of pixels or 'image'.";
	if (m > 1024) return `The margin is over ${MAX_MARGIN.toLocaleString("en-GB")} pixels (${m}).`;
	return { margin: Math.ceil(m) };
}
/** How far around each pixel `filter` reads with these settings, on an image this size. Throws with a reason. */
function marginOf(filter, settings, image) {
	if (filter.kind === "point") return 0;
	const checked = checkMargin(typeof filter.margin === "function" ? filter.margin(settings, { ...image }) : filter.margin);
	if (typeof checked === "string") throw new Error(checked);
	return checked.margin;
}
/** A 32-bit hash of the seed and a position. */
function mix(seed, n) {
	const lo = n >>> 0, hi = Math.floor(n / 2 ** 32) >>> 0;
	let h = (seed | 0) ^ Math.imul(lo, 2654435761) ^ Math.imul(hi + 1, 2246822507);
	h = Math.imul(h ^ h >>> 16, 2146121005);
	h = Math.imul(h ^ h >>> 15, 2221713035);
	return (h ^ h >>> 16) >>> 0;
}
/** A random number generator (0–1) that gives the same numbers for the same seed and `n`, wherever it runs. */
function seededRandom(seed, n) {
	if (typeof n !== "number" || !Number.isFinite(n)) throw new Error("ctx.random needs a number, such as the pixel's position.");
	let a = mix(seed, Math.trunc(n));
	return () => {
		a = a + 1831565813 | 0;
		let t = Math.imul(a ^ a >>> 15, 1 | a);
		t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
		return ((t ^ t >>> 14) >>> 0) / 4294967296;
	};
}
/**
* `{ r, g, b, a }` from `#RRGGBB` or `#RRGGBBAA`: 0–255 for API 1. For API 2, 0–65,535 (an 8-bit colour's values
* ×257), and a 16-bit `#RRRRGGGGBBBB` or `#RRRRGGGGBBBBAAAA` is read too.
*/
function colourOf(hex, api = 1) {
	const deep = api >= 2 && typeof hex === "string" && /^#(?:[0-9a-fA-F]{12}|[0-9a-fA-F]{16})$/.test(hex);
	if (typeof hex !== "string" || !deep && !/^#(?:[0-9a-fA-F]{6}|[0-9a-fA-F]{8})$/.test(hex)) throw new Error(`ctx.colour needs a colour like #RRGGBB, not ${typeof hex === "string" ? `'${hex.slice(0, 20)}'` : typeof hex}.`);
	const n = deep ? 4 : 2;
	const v = (i) => parseInt(hex.slice(1 + i * n, 1 + (i + 1) * n), 16) * (api >= 2 && !deep ? 257 : 1);
	const top = api >= 2 ? 65535 : 255;
	return {
		r: v(0),
		g: v(1),
		b: v(2),
		a: hex.length === 1 + 4 * n ? v(3) : top
	};
}
/** One log line from `ctx.log`'s arguments. */
function logLine(args) {
	const text = args.map((a) => {
		if (typeof a === "string") return a;
		try {
			return JSON.stringify(a) ?? String(a);
		} catch {
			return String(a);
		}
	}).join(" ");
	return text.length > MAX_LOG_CHARS ? `${text.slice(0, MAX_LOG_CHARS)}…` : text;
}
/** The `ctx` a filter gets. `log` receives at most MAX_LOG_LINES lines, then one saying the rest were left out. */
function makeCtx(image, seed, log, api = 1) {
	let lines = 0;
	return Object.freeze({
		api,
		image: Object.freeze({
			width: image.width,
			height: image.height
		}),
		random: (n) => seededRandom(seed, n),
		colour: (hex) => colourOf(hex, api),
		log: (...args) => {
			lines++;
			if (lines <= 100) log(logLine(args));
			else if (lines === 101) log("(more lines left out)");
		}
	});
}
/** A block of 8-bit pixels shaped like ImageData, so the band split can make more of them. */
var Block = class {
	data;
	width;
	height;
	constructor(dataOrWidth, width, height) {
		if (typeof dataOrWidth === "number") {
			this.width = dataOrWidth;
			this.height = width;
			this.data = this.blank(dataOrWidth * width * 4);
		} else {
			this.data = dataOrWidth;
			this.width = width;
			this.height = height ?? dataOrWidth.length / 4 / width;
		}
	}
	blank(length) {
		return new Uint8ClampedArray(length);
	}
};
/** A block of 16-bit pixels, for an API 2 filter. */
var Block16 = class extends Block {
	blank(length) {
		return new Uint16Array(length);
	}
};
const notPromise = (result) => {
	if (result && typeof result.then === "function") throw new Error("apply must finish its work before it returns.");
};
const isBlank = (data) => {
	for (let i = 0; i < data.length; i++) if (data[i] !== 0) return false;
	return true;
};
/** Whether the `inner` part of `src` (what lies under the block being written) is all zeros. */
const isBlankUnder = (src, inner) => {
	for (let y = inner.y; y < inner.y + inner.height; y++) {
		const from = (y * src.width + inner.x) * 4;
		for (let i = from; i < from + inner.width * 4; i++) if (src.data[i] !== 0) return false;
	}
	return true;
};
/**
* `filter` as one of Imij's own filters (always an area filter, so a point filter's work can be split into bands
* too). A point filter changes a copy of its block in place; an area filter gets a copy of what it reads, so writing
* to `src` changes nothing, and fails if it leaves a band blank where there was something to read.
*/
function asFilter(filter, settings, ctx, margin) {
	if (filter.kind === "point") return {
		kind: "area",
		margin: 0,
		apply(src, inner, origin, out) {
			for (let y = 0; y < inner.height; y++) {
				const from = ((inner.y + y) * src.width + inner.x) * 4;
				out.data.set(src.data.subarray(from, from + inner.width * 4), y * inner.width * 4);
			}
			const block = {
				width: out.width,
				height: out.height,
				data: out.data,
				x: origin.x + inner.x,
				y: origin.y + inner.y
			};
			notPromise(filter.apply(block, settings, ctx));
		}
	};
	return {
		kind: "area",
		margin: margin === "image" ? 0 : margin,
		...margin === "image" ? { bandable: false } : {},
		apply(src, inner, origin, out) {
			const read = {
				width: src.width,
				height: src.height,
				data: src.data.slice(),
				x: origin.x,
				y: origin.y
			};
			const write = {
				width: out.width,
				height: out.height,
				data: out.data,
				x: origin.x + inner.x,
				y: origin.y + inner.y
			};
			notPromise(filter.apply(read, write, settings, ctx));
			if (isBlank(out.data) && !isBlankUnder(src, inner)) throw new Error("it wrote no pixels.");
		}
	};
}
const isSixteen = (data) => Object.prototype.toString.call(data) === "[object Uint16Array]";
/**
* Runs `job` with `filter` (of plugin API `api`), as handleFilterJob runs a built-in one. `post` gets progress; `log`
* gets ctx.log lines.
*/
function runJob(filter, job, post, log = () => {}, api = 1) {
	try {
		if (isSixteen(job.src.data) !== api >= 2) throw new Error(`an API ${api} filter was given ${isSixteen(job.src.data) ? "16" : "8"}-bit pixels.`);
		const margin = marginOf(filter, job.settings, job.image);
		const ctx = makeCtx(job.image, job.seed, log, api);
		const Make = api >= 2 ? Block16 : Block;
		const src = new Make(job.src.data, job.src.width, job.src.height);
		const out = new Make(job.inner.width, job.inner.height);
		const onBand = post && ((done, total) => total > 1 && post({
			id: job.id,
			progress: done / total
		}));
		computeFilter(asFilter(filter, job.settings, ctx, margin), src, job.inner, job.origin, out, void 0, {
			bandPixels: job.bandPixels,
			onBand,
			region: job.region
		});
		return {
			reply: {
				id: job.id,
				src: src.data,
				pixels: out.data
			},
			transfer: [src.data.buffer, out.data.buffer]
		};
	} catch (err) {
		const where = err instanceof Error ? whereIn(err.stack) : null;
		const text = err instanceof Error ? err.message : String(err);
		return {
			reply: {
				id: job.id,
				error: where ? `${text} (${where})` : text
			},
			transfer: []
		};
	}
}
/** Where in a pack's own script an error was thrown, from its stack: "sort.js line 12"; null when not in one. */
function whereIn(stack) {
	const m = /imij-plugin:\/\/[a-z0-9-]+\/([A-Za-z0-9_.-]+\.m?js):(\d+)(?::\d+)?/.exec(stack ?? "");
	return m ? `${m[1]} line ${m[2]}` : null;
}
const isObject = (v) => typeof v === "object" && v !== null && !Array.isArray(v);
const isCount = (v, min = 0) => typeof v === "number" && Number.isInteger(v) && v >= min && v <= 2 ** 30;
const isSize = (v) => isObject(v) && isCount(v.width, 1) && isCount(v.height, 1);
const isRect = (v) => isObject(v) && Number.isInteger(v.x) && Number.isInteger(v.y) && isCount(v.width, 1) && isCount(v.height, 1);
const isPoint = (v) => isObject(v) && Number.isInteger(v.x) && Number.isInteger(v.y);
const within = (r, s) => r.x >= 0 && r.y >= 0 && r.x + r.width <= s.width && r.y + r.height <= s.height;
/** The message as the host expects it, or why it isn't. */
function checkMessage(m) {
	if (!isObject(m)) return "The message is not an object.";
	if (m.type === "load") {
		if (typeof m.pack !== "string" || typeof m.script !== "string" || !/^[A-Za-z0-9][A-Za-z0-9._-]*\.js$/.test(m.script) || m.script.includes("..")) return "The load message names no script.";
		if (m.kind !== "point" && m.kind !== "area") return "The load message has no kind.";
		if (!Number.isInteger(m.api) || m.api < 1 || m.api > 2) return `This filter host speaks plugin API 1 to 2, not ${String(m.api)}.`;
		return {
			type: "load",
			pack: m.pack,
			script: m.script,
			kind: m.kind,
			api: m.api
		};
	}
	if (m.type === "margin") {
		if (!isObject(m.settings) || !isSize(m.image)) return "The margin message needs settings and an image size.";
		return {
			type: "margin",
			settings: m.settings,
			image: m.image
		};
	}
	if (m.type === "run") {
		const j = m.job;
		if (!isObject(j) || !isCount(j.id) || !isObject(j.settings) || typeof j.seed !== "number" || !isSize(j.image)) return "The job is not complete.";
		const src = j.src;
		const data = isObject(src) ? src.data : void 0;
		const bytes = Object.prototype.toString.call(data) === "[object Uint8ClampedArray]" || isSixteen(data) ? data : null;
		if (!bytes || !isSize(src) || bytes.length !== src.width * src.height * 4) return "The job's pixels don't match its size.";
		if (!isRect(j.inner) || !within(j.inner, src) || !isPoint(j.origin)) return "The job's area is outside its pixels.";
		if (j.region !== void 0 && !(isObject(j.region) && Number.isInteger(j.region.x) && Number.isInteger(j.region.y) && isCount(j.region.width, 1) && isCount(j.region.height, 1))) return "The job's region is not an area.";
		if (j.bandPixels !== void 0 && !isCount(j.bandPixels, 1)) return "The job's band size is not a number.";
		return {
			type: "run",
			job: j
		};
	}
	return "The message has an unknown type.";
}
//#endregion
export { HOST_API, MAX_LOG_LINES, MAX_MARGIN, asFilter, checkMessage, checkModule, colourOf, makeCtx, marginOf, runJob, seededRandom, whereIn };
