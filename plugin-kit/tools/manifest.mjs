// Generated from src/plugins/manifest.ts by scripts/buildKitManifest.mjs: the rules Imij checks a pack's manifest.json with.
// Don't edit this file; change the source and run node scripts/buildKitManifest.mjs.

//#region src/actions/schema.ts
/** A colour as #RRGGBB or #RRGGBBAA. */
const HEX = "^#[0-9a-fA-F]{6}([0-9a-fA-F]{2})?$";
const described = (schema, description) => description ? {
	...schema,
	description
} : schema;
const obj = (properties, required = []) => ({
	type: "object",
	properties,
	required,
	additionalProperties: false
});
const int = (minimum, maximum, description) => described({
	type: "integer",
	minimum,
	maximum
}, description);
const num = (minimum, maximum, description) => described({
	type: "number",
	minimum,
	maximum
}, description);
const str = (opts = {}) => ({
	type: "string",
	...opts
});
/** `fallback` is how the action behaves when the value is left out; it must match the action's own `?? fallback`. */
const bool = (fallback, description) => described({
	type: "boolean",
	...fallback === void 0 ? {} : { default: fallback }
}, description);
/**
* `schema` with how the action behaves when the value is left out, for a value that is always the same; it must match
* the action's own `?? fallback`. A value that depends on the image, the colours or the layer gets none.
*/
const defaulted = (schema, fallback) => ({
	...schema,
	default: fallback
});
/** Every way `value` breaks `schema`, as short sentences naming the field; empty when it is valid. */
function validate(schema, value, path = "value") {
	switch (schema.type) {
		case "object": {
			if (typeof value !== "object" || value === null || Array.isArray(value)) return [`${path} must be an object`];
			const v = value;
			const at = (k) => path === "value" ? k : `${path}.${k}`;
			const errors = [];
			for (const k of schema.required) if (v[k] === void 0) errors.push(`${at(k)} is required`);
			for (const [k, item] of Object.entries(v)) {
				const sub = Object.hasOwn(schema.properties, k) ? schema.properties[k] : void 0;
				if (!sub) errors.push(`${at(k)} is not allowed`);
				else if (item !== void 0) errors.push(...validate(sub, item, at(k)));
			}
			return errors;
		}
		case "number":
		case "integer": {
			const kind = schema.type === "integer" ? "an integer" : "a number";
			if (typeof value !== "number" || !Number.isFinite(value)) return [`${path} must be ${kind}`];
			if (schema.type === "integer" && !Number.isInteger(value)) return [`${path} must be an integer`];
			return value < schema.minimum || value > schema.maximum ? [`${path} must be between ${schema.minimum} and ${schema.maximum}`] : [];
		}
		case "string":
			if (typeof value !== "string") return [`${path} must be text`];
			if (schema.enum && !schema.enum.includes(value)) return [`${path} must be one of: ${schema.enum.join(", ")}`];
			if (schema.maxLength !== void 0 && value.length > schema.maxLength) return [`${path} must be at most ${schema.maxLength} characters`];
			if (schema.pattern && !new RegExp(schema.pattern).test(value)) return [`${path} has the wrong format`];
			return [];
		case "boolean": return typeof value === "boolean" ? [] : [`${path} must be true or false`];
		case "array": {
			if (!Array.isArray(value)) return [`${path} must be a list`];
			const { minItems = 0, maxItems = Infinity } = schema;
			if (value.length < minItems || value.length > maxItems) return [`${path} must have ${minItems} to ${maxItems} items`];
			return value.flatMap((item, i) => validate(schema.items, item, `${path}[${i}]`));
		}
	}
}
//#endregion
//#region src/plugins/manifest.ts
/**
* A filter pack's `manifest.json`: its rules, and what its settings become (the action's schema, the dialog's
* defaults). Pure, and importing only the action schema, so the plugin kit's validator uses the same rules
* (plugin-kit/tools/manifest.mjs is generated from this file). See the filter plugins design, *Pack format*.
*/
/** The plugin script API this Imij speaks. Imij runs every version it has ever shipped. */
const PLUGIN_API = 1;
/** The manifest format this Imij reads (`imijPack`). */
const MANIFEST_FORMAT = 1;
const LIMITS = {
	packBytes: 20 * 2 ** 20,
	scriptBytes: 2 * 2 ** 20,
	filters: 50,
	settings: 20,
	description: 200,
	name: 40,
	margin: 1024,
	choices: 20
};
/** The Filter menu's own groups; a pack may also name a new one. */
const BUILT_IN_GROUPS = [
	"Artistic",
	"Blur",
	"Colour",
	"Distort",
	"Light and Shadow",
	"Noise",
	"Photo",
	"Render",
	"Stylise"
];
/** The files a pack may hold besides its scripts. */
const OTHER_FILES = [
	"manifest.json",
	"README.md",
	"LICENSE",
	"LICENSE.md",
	"LICENSE.txt",
	"signature"
];
const PACK_ID = /^[a-z][a-z0-9-]{2,23}$/;
const FILTER_ID = /^[a-z][A-Za-z0-9]{0,23}$/;
const SETTING_KEY = /^[a-z][A-Za-z0-9]{0,23}$/;
const CHOICE_VALUE = /^[A-Za-z0-9_-]{1,32}$/;
const SCRIPT = /^[A-Za-z0-9_-][A-Za-z0-9._-]{0,60}\.js$/;
const SEMVER = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(-[0-9A-Za-z.-]+)?$/;
const VERSION = /^(0|[1-9]\d*)\.(0|[1-9]\d*)(\.(0|[1-9]\d*))?$/;
const HEX_RE = new RegExp(HEX);
/** The action ID of a pack's filter: permanent once the pack is published. */
const actionId = (pack, filter) => `plugin.${pack}.${filter}`;
/** Its MCP tool name (at most 56 characters, within the 64 tool names allow). */
const toolName = (pack, filter) => `plugin_${pack}_${filter}`;
/** Compares dotted version numbers (a missing part is 0; a pre-release tag counts before its release). */
function compareVersions(a, b) {
	const parts = (v) => {
		const [main, pre] = v.split("-", 2);
		return {
			nums: main.split(".").map((n) => Number.parseInt(n, 10) || 0),
			pre
		};
	};
	const x = parts(a), y = parts(b);
	for (let i = 0; i < Math.max(x.nums.length, y.nums.length); i++) {
		const d = (x.nums[i] ?? 0) - (y.nums[i] ?? 0);
		if (d) return Math.sign(d);
	}
	if (x.pre === y.pre) return 0;
	if (x.pre === void 0) return 1;
	if (y.pre === void 0) return -1;
	return x.pre < y.pre ? -1 : 1;
}
/** "1.3 or later" style: the major and minor of a version. */
const shortVersion = (v) => v.split("-")[0].split(".").slice(0, 2).join(".");
/** Whether `pack` needs a newer Imij than `appVersion` (its `minImij`, or a plugin API this Imij doesn't speak). */
const tooNew = (pack, appVersion, api = 1) => compareVersions(pack.minImij, appVersion) > 0 || pack.api > api;
const HIDDEN = /[\u0000-\u001f\u007f-\u009f­؜ᅟᅠ឴឵᠎​-‏‪-‮⁠-⁯ㅤ︀-️﻿ﾠ￰-￻]/u;
/** Alphabets whose letters look like Latin ones: mixing one with Latin in a name is how lookalike names are made. */
const LOOKALIKE_SCRIPTS = /[\p{Script=Cyrillic}\p{Script=Greek}\p{Script=Armenian}\p{Script=Cherokee}\p{Script=Coptic}\p{Script=Lisu}]/u;
/**
* Latin letters that pass for plain ones: dotless ı and ȷ, the IPA letters (ɑ, ɡ, ɪ…), the small capitals and other
* phonetic letters (ᴏ, ɢ, ʀ…), and Latin Extended-D (ꝋ, ꞯ…). No pack name needs them; a lookalike name does.
*/
const LATIN_LOOKALIKES = /[\u0131\u0237\u0250-\u02af\u1d00-\u1dbf\ua720-\ua7ff]/u;
/**
* Why `text` isn't plain text a person (or an AI) can read as it is, or null: hidden or reordering characters,
* markup, characters that change under normalisation (fullwidth or styled letters), Latin mixed with an alphabet
* whose letters look the same, Latin letters that pass for plain ones, or marks added to Latin letters.
*/
function notPlainText(text) {
	if (HIDDEN.test(text)) return "has hidden or control characters";
	if (/[<>]/.test(text)) return "can't contain < or >";
	if (text.normalize("NFKC") !== text) return "has styled or fullwidth characters";
	if (/\p{Script=Latin}/u.test(text) && LOOKALIKE_SCRIPTS.test(text)) return "mixes Latin letters with lookalike letters from another alphabet";
	if (LATIN_LOOKALIKES.test(text)) return "has letters that look like other letters";
	if (/\p{Script=Latin}\p{M}/u.test(text)) return "has marks added to letters";
	if (text !== text.trim()) return "starts or ends with spaces";
	return null;
}
const isObj = (v) => typeof v === "object" && v !== null && !Array.isArray(v);
const isNum = (v) => typeof v === "number" && Number.isFinite(v);
var Problem = class extends Error {};
const fail = (message) => {
	throw new Problem(message);
};
/** A plain-text field of 1 to `max` characters. */
function text(where, value, max) {
	if (typeof value !== "string" || value.length === 0) return fail(`${where} is missing`);
	if (value.length > max) fail(`${where} is longer than ${max} characters`);
	const why = notPlainText(value);
	if (why) fail(`${where} ${why}`);
	return value;
}
function onlyFields(where, o, allowed) {
	for (const k of Object.keys(o)) if (!allowed.includes(k)) fail(`${where} has an unknown field "${k}"`);
}
function setting(where, raw) {
	if (!isObj(raw)) return fail(`${where} isn't an object`);
	if (typeof raw.key !== "string" || !SETTING_KEY.test(raw.key)) fail(`${where}: "key" must be a camelCase name of up to 24 letters and digits`);
	const key = raw.key;
	const at = `${where} "${key}"`;
	const base = {
		key,
		label: text(`${at}: "label"`, raw.label, LIMITS.name),
		...raw.description === void 0 ? {} : { description: text(`${at}: "description"`, raw.description, LIMITS.description) }
	};
	const common = [
		"key",
		"label",
		"description",
		"type",
		"default"
	];
	switch (raw.type) {
		case "number":
		case "integer": {
			onlyFields(at, raw, [
				...common,
				"min",
				"max",
				"step",
				"unit",
				...raw.type === "number" ? ["decimals"] : []
			]);
			const { min, max, step } = raw;
			if (!isNum(min) || !isNum(max) || min >= max) fail(`${at}: "min" and "max" must be numbers, with min below max`);
			if (!isNum(step) || step <= 0) fail(`${at}: "step" must be a number above 0`);
			if (!isNum(raw.default) || raw.default < min || raw.default > max) fail(`${at}: "default" must be between ${min} and ${max}`);
			if (raw.type === "integer" && ![
				min,
				max,
				step,
				raw.default
			].every(Number.isInteger)) fail(`${at}: an integer setting needs whole numbers`);
			const unit = raw.unit === void 0 ? {} : { unit: text(`${at}: "unit"`, raw.unit, 8) };
			if (raw.type === "integer") return {
				...base,
				type: "integer",
				min,
				max,
				step,
				default: raw.default,
				...unit
			};
			if (raw.decimals !== void 0 && !(Number.isInteger(raw.decimals) && raw.decimals >= 0 && raw.decimals <= 4)) fail(`${at}: "decimals" must be 0 to 4`);
			return {
				...base,
				type: "number",
				min,
				max,
				step,
				default: raw.default,
				...unit,
				...raw.decimals === void 0 ? {} : { decimals: raw.decimals }
			};
		}
		case "boolean":
			onlyFields(at, raw, common);
			if (typeof raw.default !== "boolean") fail(`${at}: "default" must be true or false`);
			return {
				...base,
				type: "boolean",
				default: raw.default
			};
		case "choice": {
			onlyFields(at, raw, [...common, "choices"]);
			if (!Array.isArray(raw.choices) || raw.choices.length < 2 || raw.choices.length > LIMITS.choices) return fail(`${at}: "choices" must list 2 to ${LIMITS.choices} choices`);
			const choices = raw.choices.map((c, i) => {
				if (!isObj(c) || typeof c.value !== "string" || !CHOICE_VALUE.test(c.value)) return fail(`${at}: choice ${i + 1} needs a "value" of letters, digits, - or _`);
				onlyFields(`${at}: choice "${c.value}"`, c, ["value", "label"]);
				return {
					value: c.value,
					label: text(`${at}: choice "${c.value}" "label"`, c.label, LIMITS.name)
				};
			});
			if (new Set(choices.map((c) => c.value)).size !== choices.length) fail(`${at}: two choices have the same value`);
			if (!choices.some((c) => c.value === raw.default)) fail(`${at}: "default" must be one of the choices' values`);
			return {
				...base,
				type: "choice",
				choices,
				default: raw.default
			};
		}
		case "colour":
			onlyFields(at, raw, common);
			if (typeof raw.default !== "string" || !HEX_RE.test(raw.default)) fail(`${at}: "default" must be a colour like #RRGGBB or #RRGGBBAA`);
			return {
				...base,
				type: "colour",
				default: raw.default
			};
		default: return fail(`${at}: "type" must be number, integer, boolean, choice or colour`);
	}
}
function filterOf(raw, index, scripts) {
	if (!isObj(raw)) return fail(`filter ${index + 1} isn't an object`);
	if (typeof raw.id !== "string" || !FILTER_ID.test(raw.id)) fail(`filter ${index + 1}: "id" must be a camelCase name of up to 24 letters and digits`);
	const at = `filter '${raw.id}'`;
	onlyFields(at, raw, [
		"id",
		"name",
		"description",
		"script",
		"kind",
		"menu",
		"group",
		"layer",
		"settings"
	]);
	const name = text(`${at}: "name"`, raw.name, LIMITS.name);
	const description = text(`${at}: "description"`, raw.description, LIMITS.description);
	if (typeof raw.script !== "string" || !SCRIPT.test(raw.script)) fail(`${at} has no script`);
	if (!scripts.has(raw.script)) fail(`${at}'s script ${raw.script} isn't in the pack`);
	if (raw.kind !== "point" && raw.kind !== "area") fail(`${at}: "kind" must be point or area`);
	if (raw.menu !== "adjust" && raw.menu !== "filter") fail(`${at}: "menu" must be adjust or filter`);
	let group;
	if (raw.menu === "filter") group = text(`${at}: "group"`, raw.group, LIMITS.name);
	else if (raw.group !== void 0) fail(`${at}: only a filter in the Filter menu has a "group"`);
	if (raw.layer !== void 0 && typeof raw.layer !== "boolean") fail(`${at}: "layer" must be true or false`);
	const rawSettings = raw.settings ?? [];
	if (!Array.isArray(rawSettings)) return fail(`${at}: "settings" must be a list`);
	if (rawSettings.length > LIMITS.settings) fail(`${at} has more than ${LIMITS.settings} settings`);
	const settings = rawSettings.map((s, i) => setting(`${at}: setting ${i + 1}`, s));
	const keys = /* @__PURE__ */ new Set();
	for (const s of settings) {
		if (keys.has(s.key)) fail(`${at} has two settings called "${s.key}"`);
		keys.add(s.key);
	}
	return {
		id: raw.id,
		name,
		description,
		script: raw.script,
		kind: raw.kind,
		menu: raw.menu,
		...group === void 0 ? {} : { group },
		layer: raw.layer !== false,
		settings
	};
}
/**
* Checks a pack's manifest (`json`, already parsed) against the files the pack holds (`files`, relative names).
* Messages name the file and the field: "manifest.json: filter 'grain' has no script".
*/
function parseManifest(json, files, appVersion) {
	try {
		if (!isObj(json)) return fail("it isn't a JSON object");
		if (json.imijPack !== 1) {
			if (isNum(json.imijPack) && json.imijPack > 1) return {
				ok: false,
				problem: "manifest.json: it was written for a newer Imij",
				tooNew: { needs: "a newer version" }
			};
			fail(`"imijPack" must be 1`);
		}
		if (typeof json.id !== "string" || !PACK_ID.test(json.id)) fail("\"id\" must be 3 to 24 lowercase letters, digits and hyphens, starting with a letter");
		const name = text("\"name\"", json.name, LIMITS.name);
		if (typeof json.version !== "string" || !SEMVER.test(json.version)) fail("\"version\" must be a version like 1.0.0");
		if (typeof json.minImij !== "string" || !VERSION.test(json.minImij)) fail("\"minImij\" must be a version like 1.1.0");
		if (!Number.isInteger(json.api) || json.api < 1) fail("\"api\" must be a whole number from 1");
		if (appVersion !== void 0 && tooNew({
			minImij: json.minImij,
			api: json.api
		}, appVersion)) {
			const needs = json.api > 1 ? "a newer version" : shortVersion(json.minImij);
			return {
				ok: false,
				problem: `Needs Imij ${needs} or later`,
				tooNew: { needs }
			};
		}
		onlyFields("the manifest", json, [
			"imijPack",
			"id",
			"name",
			"version",
			"author",
			"homepage",
			"minImij",
			"api",
			"filters"
		]);
		const author = text("\"author\"", json.author, LIMITS.name);
		let homepage;
		if (json.homepage !== void 0) {
			if (typeof json.homepage !== "string" || json.homepage.length > 200 || !/^https:\/\/[^\s<>"]+$/.test(json.homepage)) fail("\"homepage\" must be an https:// link");
			homepage = json.homepage;
		}
		if (!Array.isArray(json.filters) || json.filters.length === 0) return fail("\"filters\" must list at least one filter");
		if (json.filters.length > LIMITS.filters) fail(`a pack can have at most ${LIMITS.filters} filters`);
		const scripts = new Set(files.filter((f) => SCRIPT.test(f)));
		const filters = json.filters.map((f, i) => filterOf(f, i, scripts));
		const ids = /* @__PURE__ */ new Set();
		for (const f of filters) {
			if (ids.has(f.id)) fail(`two filters are called '${f.id}'`);
			ids.add(f.id);
		}
		const named = new Set(filters.map((f) => f.script));
		for (const file of files) if (!OTHER_FILES.includes(file) && !named.has(file)) fail(`${file} isn't a script the manifest names, or a file a pack may hold`);
		return {
			ok: true,
			pack: {
				imijPack: 1,
				id: json.id,
				name,
				version: json.version,
				author,
				...homepage ? { homepage } : {},
				minImij: json.minImij,
				api: json.api,
				filters
			}
		};
	} catch (err) {
		if (err instanceof Problem) return {
			ok: false,
			problem: `manifest.json: ${err.message}`
		};
		throw err;
	}
}
/** A setting's action schema (`src/actions/schema.ts`), with its default and description. */
function settingSchema(s) {
	switch (s.type) {
		case "number": return defaulted(num(s.min, s.max, s.description), s.default);
		case "integer": return defaulted(int(s.min, s.max, s.description), s.default);
		case "boolean": return bool(s.default, s.description);
		case "choice": return defaulted(str({
			enum: s.choices.map((c) => c.value),
			...s.description ? { description: s.description } : {}
		}), s.default);
		case "colour": return defaulted(str({
			pattern: HEX,
			...s.description ? { description: s.description } : {}
		}), s.default);
	}
}
/** The filter's action schema: every setting optional (left out, it takes its default). */
const settingsSchema = (filter) => obj(Object.fromEntries(filter.settings.map((s) => [s.key, settingSchema(s)])));
/** Every setting at its default: the action's example, and what a step leaving all of them out gets. */
const defaults = (filter) => Object.fromEntries(filter.settings.map((s) => [s.key, s.default]));
/**
* `values` (a macro step's, an AI call's or the command line's) checked against the installed version's settings:
* missing settings take their defaults; an unknown or bad one is a problem naming the filter.
*/
function checkValues(filter, values) {
	const given = values ?? {};
	if (!isObj(given)) return { problem: `${filter.name}: the settings must be an object` };
	for (const key of Object.keys(given)) if (!filter.settings.some((s) => s.key === key)) return { problem: `${filter.name}: unknown setting '${key}'` };
	const out = {};
	for (const s of filter.settings) {
		const v = given[s.key];
		if (v === void 0) {
			out[s.key] = s.default;
			continue;
		}
		const errors = validate(settingSchema(s), v, s.label);
		if (errors.length) return { problem: `${filter.name}: ${errors[0]}` };
		out[s.key] = v;
	}
	return { values: out };
}
/**
* A plugin filter spec as a file stores it (a filter layer's values), or null when it isn't one Imij could have
* written. Its pack needn't be installed: the layer is kept, and shows its saved result, when it isn't.
*/
function parsePluginSpec(value) {
	if (typeof value !== "object" || value === null) return null;
	const { params, seed } = value;
	if (typeof params !== "object" || params === null) return null;
	const p = params;
	const text = (v, max) => typeof v === "string" && v.length > 0 && v.length <= max;
	if (typeof p.pack !== "string" || !PACK_ID.test(p.pack) || typeof p.filter !== "string" || !FILTER_ID.test(p.filter)) return null;
	if (typeof p.packVersion !== "string" || !SEMVER.test(p.packVersion) || !text(p.packName, 100) || !text(p.filterName, 100)) return null;
	if (p.homepage !== void 0 && !text(p.homepage, 500)) return null;
	if (p.menu !== void 0 && p.menu !== "adjust" && p.menu !== "filter") return null;
	if (typeof p.settings !== "object" || p.settings === null || Array.isArray(p.settings)) return null;
	const settings = {};
	const entries = Object.entries(p.settings);
	if (entries.length > 64) return null;
	for (const [key, v] of entries) {
		if (!SETTING_KEY.test(key)) return null;
		if (!(typeof v === "boolean" || typeof v === "number" && Number.isFinite(v) || typeof v === "string" && v.length <= 200)) return null;
		settings[key] = v;
	}
	if (seed !== void 0 && !(typeof seed === "number" && Number.isInteger(seed) && seed >= 0 && seed < 2 ** 32)) return null;
	return {
		name: "plugin",
		params: {
			pack: p.pack,
			filter: p.filter,
			packVersion: p.packVersion,
			...p.homepage ? { homepage: p.homepage } : {},
			packName: p.packName,
			filterName: p.filterName,
			...p.menu ? { menu: p.menu } : {},
			settings
		},
		...seed === void 0 ? {} : { seed }
	};
}
//#endregion
export { BUILT_IN_GROUPS, LIMITS, MANIFEST_FORMAT, OTHER_FILES, PLUGIN_API, actionId, checkValues, compareVersions, defaults, notPlainText, parseManifest, parsePluginSpec, settingsSchema, shortVersion, tooNew, toolName };
