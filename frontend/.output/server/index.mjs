globalThis.__nitro_main__ = import.meta.url;
import { n as serve, t as NodeResponse } from "./_libs/srvx.mjs";
import { i as toEventHandler, n as defineHandler, o as HTTPError, r as defineLazyEventHandler, t as H3Core } from "./_libs/h3+rou3+srvx.mjs";
import { i as withoutTrailingSlash, n as joinURL, r as withLeadingSlash, t as decodePath } from "./_libs/ufo.mjs";
import { promises } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, resolve } from "node:path";
// #nitro-vite-setup
function lazyService(loader) {
	let promise, mod;
	return { fetch(req) {
		if (mod) return mod.fetch(req);
		if (!promise) promise = loader().then((_mod) => mod = _mod.default || _mod);
		return promise.then((mod) => mod.fetch(req));
	} };
}
var services = { ["ssr"]: lazyService(() => import("./_ssr/ssr.mjs")) };
globalThis.__nitro_vite_envs__ = services;
// ../node_modules/.bun/nitro@3.0.260603-beta+4a528caf3d1f2b9b/node_modules/nitro/dist/runtime/internal/route-rules.mjs
var headers = ((m) => function headersRouteRule(event) {
	for (const [key, value] of Object.entries(m.options || {})) event.res.headers.set(key, value);
});
// #nitro/virtual/public-assets-data
var public_assets_data_default = {
	"/favicon.ico": {
		"type": "image/vnd.microsoft.icon",
		"etag": "\"4f95-3RXc3p2mhEAs1WBwaIvE0Y0uu0Y\"",
		"mtime": "2026-11-24T13:07:40.885Z",
		"size": 20373,
		"path": "../public/favicon.ico"
	},
	"/assets/AppShell-DaIFi9dT.js": {
		"type": "text/javascript; charset=utf-8",
		"etag": "\"2932-WZjMMsV40LZoMpsZ5r4o3r3iFUw\"",
		"mtime": "2026-11-24T13:07:38.804Z",
		"size": 10546,
		"path": "../public/assets/AppShell-DaIFi9dT.js"
	},
	"/assets/experiments-CbN_bvCP.js": {
		"type": "text/javascript; charset=utf-8",
		"etag": "\"aec-PCo3yslknXU+cKNTfLg+igSF7/k\"",
		"mtime": "2026-11-24T13:07:38.804Z",
		"size": 2796,
		"path": "../public/assets/experiments-CbN_bvCP.js"
	},
	"/assets/experiments-C4I5xkbu.js": {
		"type": "text/javascript; charset=utf-8",
		"etag": "\"4294-RoOz9cB3/iYLhboFRjWpAIItCyw\"",
		"mtime": "2026-11-24T13:07:38.804Z",
		"size": 17044,
		"path": "../public/assets/experiments-C4I5xkbu.js"
	},
	"/assets/offer-DbME_iR_.js": {
		"type": "text/javascript; charset=utf-8",
		"etag": "\"3376-i+I/ZINEfe8Te6OjUqUDj/DfbM0\"",
		"mtime": "2026-11-24T13:07:38.804Z",
		"size": 13174,
		"path": "../public/assets/offer-DbME_iR_.js"
	},
	"/assets/pipeline-knzWuI8N.js": {
		"type": "text/javascript; charset=utf-8",
		"etag": "\"1aac-MJrU9Y8s+rxlrL4HXD22ThSpRvY\"",
		"mtime": "2026-11-24T13:07:38.804Z",
		"size": 6828,
		"path": "../public/assets/pipeline-knzWuI8N.js"
	},
	"/assets/play-2roZLAhs.js": {
		"type": "text/javascript; charset=utf-8",
		"etag": "\"b6-FF41y/dmVQyngSUQgW15NZFHBh8\"",
		"mtime": "2026-11-24T13:07:38.804Z",
		"size": 182,
		"path": "../public/assets/play-2roZLAhs.js"
	},
	"/assets/results-DKT-0yYG.js": {
		"type": "text/javascript; charset=utf-8",
		"etag": "\"3909-ZuzafIvM/dFeYiX7hlrJT85QrZg\"",
		"mtime": "2026-11-24T13:07:38.804Z",
		"size": 14601,
		"path": "../public/assets/results-DKT-0yYG.js"
	},
	"/assets/rotation-CS_IbNUg.js": {
		"type": "text/javascript; charset=utf-8",
		"etag": "\"53d7-TVWiBy1qNXya+UkHwUCs8kS9U3E\"",
		"mtime": "2026-11-24T13:07:38.804Z",
		"size": 21463,
		"path": "../public/assets/rotation-CS_IbNUg.js"
	},
	"/assets/rotation-DzuDs5TP.js": {
		"type": "text/javascript; charset=utf-8",
		"etag": "\"11d2-rz2Bi1W3G1fyLKsmOD9iVEmYxno\"",
		"mtime": "2026-11-24T13:07:38.804Z",
		"size": 4562,
		"path": "../public/assets/rotation-DzuDs5TP.js"
	},
	"/assets/routes-CH8PeIM2.js": {
		"type": "text/javascript; charset=utf-8",
		"etag": "\"7c-9yNi08tjip9ARjaWpM8UjquNA80\"",
		"mtime": "2026-11-24T13:07:38.804Z",
		"size": 124,
		"path": "../public/assets/routes-CH8PeIM2.js"
	},
	"/assets/sampleLists-1rUyG9Tu.js": {
		"type": "text/javascript; charset=utf-8",
		"etag": "\"15bb-uPLY3KZpVgfi7GsT9eiT3wn5XxU\"",
		"mtime": "2026-11-24T13:07:38.805Z",
		"size": 5563,
		"path": "../public/assets/sampleLists-1rUyG9Tu.js"
	},
	"/assets/seedLists-BgByqmgQ.js": {
		"type": "text/javascript; charset=utf-8",
		"etag": "\"ce1-qHqALCCtRz0XDAT9F5lJ+aJEd5M\"",
		"mtime": "2026-11-24T13:07:38.805Z",
		"size": 3297,
		"path": "../public/assets/seedLists-BgByqmgQ.js"
	},
	"/assets/seeds-CzpzMLBR.js": {
		"type": "text/javascript; charset=utf-8",
		"etag": "\"366c-K8khZxHZpfC6x+JYvO6evyQLnW4\"",
		"mtime": "2026-11-24T13:07:38.805Z",
		"size": 13932,
		"path": "../public/assets/seeds-CzpzMLBR.js"
	},
	"/assets/senders-BBPFl6Q5.js": {
		"type": "text/javascript; charset=utf-8",
		"etag": "\"5d5-RBP/8gCCzYuutP8fYQowZmWkuEk\"",
		"mtime": "2026-11-24T13:07:38.805Z",
		"size": 1493,
		"path": "../public/assets/senders-BBPFl6Q5.js"
	},
	"/assets/senders-DXulEa2U.js": {
		"type": "text/javascript; charset=utf-8",
		"etag": "\"2a76-CmMsTN6VWDhdnNVTH/cuoUBh/Jo\"",
		"mtime": "2026-11-24T13:07:38.805Z",
		"size": 10870,
		"path": "../public/assets/senders-DXulEa2U.js"
	},
	"/assets/settings-ByZOL7m6.js": {
		"type": "text/javascript; charset=utf-8",
		"etag": "\"af0-OvA6zlKvK1vfly+RCUSWNaa34sY\"",
		"mtime": "2026-11-24T13:07:38.805Z",
		"size": 2800,
		"path": "../public/assets/settings-ByZOL7m6.js"
	},
	"/assets/index-C9m-RuQZ.js": {
		"type": "text/javascript; charset=utf-8",
		"etag": "\"64189-MtpUdP2AWJ9Bv1Re07nymrx24Qs\"",
		"mtime": "2026-11-24T13:07:38.804Z",
		"size": 409993,
		"path": "../public/assets/index-C9m-RuQZ.js"
	},
	"/assets/upload-wBQpapu8.js": {
		"type": "text/javascript; charset=utf-8",
		"etag": "\"1a89-9sG4luthM72uZOtZAugbpqGr25g\"",
		"mtime": "2026-11-24T13:07:38.805Z",
		"size": 6793,
		"path": "../public/assets/upload-wBQpapu8.js"
	},
	"/assets/x-C0104Bjt.js": {
		"type": "text/javascript; charset=utf-8",
		"etag": "\"2de-JOu1qKKzubSgEvlcCY7h6s+Is+A\"",
		"mtime": "2026-11-24T13:07:38.805Z",
		"size": 734,
		"path": "../public/assets/x-C0104Bjt.js"
	},
	"/assets/styles-BL_FX9Zh.css": {
		"type": "text/css; charset=utf-8",
		"etag": "\"16631-sx1nA6f+lDbIXfK6vZdGxYNMWXY\"",
		"mtime": "2026-11-24T13:07:38.805Z",
		"size": 91697,
		"path": "../public/assets/styles-BL_FX9Zh.css"
	},
	"/assets/analytics-Dhj2AXqN.js": {
		"type": "text/javascript; charset=utf-8",
		"etag": "\"a4603-C0Pl3g1XwEhqhZLjAL+cfN4tXv4\"",
		"mtime": "2026-11-24T13:07:38.804Z",
		"size": 673283,
		"path": "../public/assets/analytics-Dhj2AXqN.js"
	}
};
// #nitro/virtual/public-assets-node
function readAsset(id) {
	const serverDir = dirname(fileURLToPath(globalThis.__nitro_main__));
	return promises.readFile(resolve(serverDir, public_assets_data_default[id].path));
}
// #nitro/virtual/public-assets
var publicAssetBases = {};
function isPublicAssetURL(id = "") {
	if (public_assets_data_default[id]) return true;
	for (const base in publicAssetBases) if (id.startsWith(base)) return true;
	return false;
}
function getAsset(id) {
	return public_assets_data_default[id];
}
// ../node_modules/.bun/nitro@3.0.260603-beta+4a528caf3d1f2b9b/node_modules/nitro/dist/runtime/internal/static.mjs
var METHODS = /* @__PURE__ */ new Set(["HEAD", "GET"]);
var EncodingMap = {
	gzip: ".gz",
	br: ".br",
	zstd: ".zst"
};
var static_default = defineHandler((event) => {
	if (event.req.method && !METHODS.has(event.req.method)) return;
	let id = decodePath(withLeadingSlash(withoutTrailingSlash(event.url.pathname)));
	let asset;
	const encodings = [...(event.req.headers.get("accept-encoding") || "").split(",").map((e) => EncodingMap[e.trim()]).filter(Boolean).sort(), ""];
	for (const encoding of encodings) for (const _id of [id + encoding, joinURL(id, "index.html" + encoding)]) {
		const _asset = getAsset(_id);
		if (_asset) {
			asset = _asset;
			id = _id;
			break;
		}
	}
	if (!asset) {
		if (isPublicAssetURL(id)) {
			event.res.headers.delete("Cache-Control");
			throw new HTTPError({ status: 404 });
		}
		return;
	}
	if (encodings.length > 1) event.res.headers.append("Vary", "Accept-Encoding");
	if (event.req.headers.get("if-none-match") === asset.etag) {
		event.res.status = 304;
		event.res.statusText = "Not Modified";
		return "";
	}
	const ifModifiedSinceH = event.req.headers.get("if-modified-since");
	const mtimeDate = new Date(asset.mtime);
	if (ifModifiedSinceH && asset.mtime && new Date(ifModifiedSinceH) >= mtimeDate) {
		event.res.status = 304;
		event.res.statusText = "Not Modified";
		return "";
	}
	if (asset.type) event.res.headers.set("Content-Type", asset.type);
	if (asset.etag && !event.res.headers.has("ETag")) event.res.headers.set("ETag", asset.etag);
	if (asset.mtime && !event.res.headers.has("Last-Modified")) event.res.headers.set("Last-Modified", mtimeDate.toUTCString());
	if (asset.encoding && !event.res.headers.has("Content-Encoding")) event.res.headers.set("Content-Encoding", asset.encoding);
	if (asset.size > 0 && !event.res.headers.has("Content-Length")) event.res.headers.set("Content-Length", asset.size.toString());
	return readAsset(id);
});
// #nitro/virtual/routing
var findRouteRules = /* @__PURE__ */ (() => {
	const $0 = [{
		name: "headers",
		route: "/assets/**",
		handler: headers,
		options: { "cache-control": "public, max-age=31536000, immutable" }
	}];
	return (m, p) => {
		let r = [];
		if (p.charCodeAt(p.length - 1) === 47) p = p.slice(0, -1) || "/";
		let s = p.split("/");
		if (s.length > 1) {
			if (s[1] === "assets") r.unshift({
				data: $0,
				params: { "_": s.slice(2).join("/") }
			});
		}
		return r;
	};
})();
var _lazy_v3KKt3 = defineLazyEventHandler(() => import("./_chunks/ssr-renderer.mjs"));
var findRoute = /* @__PURE__ */ (() => {
	const data = {
		route: "/**",
		handler: _lazy_v3KKt3
	};
	return ((_m, p) => {
		return {
			data,
			params: { "_": p.slice(1) }
		};
	});
})();
var globalMiddleware = [toEventHandler(static_default)].filter(Boolean);
// ../node_modules/.bun/nitro@3.0.260603-beta+4a528caf3d1f2b9b/node_modules/nitro/dist/runtime/internal/error/prod.mjs
var errorHandler = (error, event) => {
	const res = defaultHandler(error, event);
	return new NodeResponse(typeof res.body === "string" ? res.body : JSON.stringify(res.body, null, 2), res);
};
function defaultHandler(error, event) {
	const unhandled = error.unhandled ?? !HTTPError.isError(error);
	const { status = 500, statusText = "" } = unhandled ? {} : error;
	if (status === 404) {
		const url = event.url || new URL(event.req.url);
		const baseURL = "/";
		if (/^\/[^/]/.test(baseURL) && !url.pathname.startsWith(baseURL)) return {
			status: 302,
			headers: new Headers({ location: `${baseURL}${url.pathname.slice(1)}${url.search}` })
		};
	}
	const headers = new Headers(unhandled ? {} : error.headers);
	headers.set("content-type", "application/json; charset=utf-8");
	return {
		status,
		statusText,
		headers,
		body: {
			error: true,
			...unhandled ? {
				status,
				unhandled: true
			} : typeof error.toJSON === "function" ? error.toJSON() : {
				status,
				statusText,
				message: error.message
			}
		}
	};
}
// #nitro/virtual/error-handler
var errorHandlers = [errorHandler];
async function error_handler_default(error, event) {
	for (const handler of errorHandlers) try {
		const response = await handler(error, event, { defaultHandler });
		if (response) return response;
	} catch (error) {
		console.error(error);
	}
}
// #nitro/virtual/app
function createNitroApp() {
	const captureError = (error, errorCtx) => {
		if (errorCtx?.event) {
			const errors = errorCtx.event.req.context?.nitro?.errors;
			if (errors) errors.push({
				error,
				context: errorCtx
			});
		}
	};
	const h3App = createH3App({ onError(error, event) {
		return error_handler_default(error, event);
	} });
	let appHandler = (req) => {
		req.context ||= {};
		req.context.nitro = req.context.nitro || { errors: [] };
		return h3App.fetch(req);
	};
	return {
		fetch: appHandler,
		h3: h3App,
		hooks: void 0,
		captureError
	};
}
function createH3App(config) {
	const h3App = new H3Core(config);
	h3App["~findRoute"] = (event) => findRoute(event.req.method, event.url.pathname);
	h3App["~middleware"].push(...globalMiddleware);
	h3App["~getMiddleware"] = (event, route) => {
		const pathname = event.url.pathname;
		const method = event.req.method;
		const middleware = [];
		const routeRules = getRouteRules(method, pathname);
		event.context.routeRules = routeRules?.routeRules;
		if (routeRules?.routeRuleMiddleware.length) middleware.push(...routeRules.routeRuleMiddleware);
		middleware.push(...h3App["~middleware"]);
		if (route?.data?.middleware?.length) middleware.push(...route.data.middleware);
		return middleware;
	};
	return h3App;
}
// ../node_modules/.bun/nitro@3.0.260603-beta+4a528caf3d1f2b9b/node_modules/nitro/dist/runtime/internal/app.mjs
var APP_ID = "default";
function useNitroApp() {
	let instance = useNitroApp._instance;
	if (instance) return instance;
	instance = useNitroApp._instance = createNitroApp();
	globalThis.__nitro__ = globalThis.__nitro__ || {};
	globalThis.__nitro__[APP_ID] = instance;
	return instance;
}
function getRouteRules(method, pathname) {
	const m = findRouteRules(method, pathname);
	if (!m?.length) return { routeRuleMiddleware: [] };
	const routeRules = {};
	for (const layer of m) for (const rule of layer.data) {
		const currentRule = routeRules[rule.name];
		if (currentRule) {
			if (rule.options === false) {
				delete routeRules[rule.name];
				continue;
			}
			if (typeof currentRule.options === "object" && typeof rule.options === "object") currentRule.options = {
				...currentRule.options,
				...rule.options
			};
			else currentRule.options = rule.options;
			currentRule.route = rule.route;
			currentRule.params = {
				...currentRule.params,
				...layer.params
			};
		} else if (rule.options !== false) routeRules[rule.name] = {
			...rule,
			params: layer.params
		};
	}
	const middleware = [];
	const orderedRules = Object.values(routeRules).sort((a, b) => (a.handler?.order || 0) - (b.handler?.order || 0));
	for (const rule of orderedRules) {
		if (rule.options === false || !rule.handler) continue;
		middleware.push(rule.handler(rule));
	}
	return {
		routeRules,
		routeRuleMiddleware: middleware
	};
}
// ../node_modules/.bun/nitro@3.0.260603-beta+4a528caf3d1f2b9b/node_modules/nitro/dist/runtime/internal/error/hooks.mjs
function _captureError(error, type) {
	console.error(`[${type}]`, error);
	useNitroApp().captureError?.(error, { tags: [type] });
}
function trapUnhandledErrors() {
	process.on("unhandledRejection", (error) => _captureError(error, "unhandledRejection"));
	process.on("uncaughtException", (error) => _captureError(error, "uncaughtException"));
}
// #nitro/virtual/tracing
var tracingSrvxPlugins = [];
// ../node_modules/.bun/nitro@3.0.260603-beta+4a528caf3d1f2b9b/node_modules/nitro/dist/presets/node/runtime/node-server.mjs
var _parsedPort = Number.parseInt(process.env.NITRO_PORT ?? process.env.PORT ?? "");
var port = Number.isNaN(_parsedPort) ? 3e3 : _parsedPort;
var host = process.env.NITRO_HOST || process.env.HOST;
var cert = process.env.NITRO_SSL_CERT;
var key = process.env.NITRO_SSL_KEY;
var nitroApp = useNitroApp();
serve({
	port,
	hostname: host,
	tls: cert && key ? {
		cert,
		key
	} : void 0,
	fetch: nitroApp.fetch,
	plugins: [...tracingSrvxPlugins]
});
trapUnhandledErrors();
var node_server_default = {};
export { node_server_default as default };
