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
var services = { ["ssr"]: lazyService(() => import("./_ssr/ssr.mjs").then((n) => n.m)) };
globalThis.__nitro_vite_envs__ = services;
// ../node_modules/.bun/nitro@3.0.260603-beta+ee6e46f871780ef0/node_modules/nitro/dist/runtime/internal/route-rules.mjs
var headers = ((m) => function headersRouteRule(event) {
	for (const [key, value] of Object.entries(m.options || {})) event.res.headers.set(key, value);
});
// #nitro/virtual/public-assets-data
var public_assets_data_default = {
	"/assets/AgentIntelligenceHubPanel-B0ZslG6t.js": {
		"type": "text/javascript; charset=utf-8",
		"etag": "\"5c78-i2TIBl0ujPLTQZgOkv+M+ChhuZ4\"",
		"mtime": "2026-12-06T15:12:56.136Z",
		"size": 23672,
		"path": "../public/assets/AgentIntelligenceHubPanel-B0ZslG6t.js"
	},
	"/favicon.ico": {
		"type": "image/vnd.microsoft.icon",
		"etag": "\"4f95-3RXc3p2mhEAs1WBwaIvE0Y0uu0Y\"",
		"mtime": "2026-12-06T15:13:05.593Z",
		"size": 20373,
		"path": "../public/favicon.ico"
	},
	"/assets/AppShell-CUTSXjVe.js": {
		"type": "text/javascript; charset=utf-8",
		"etag": "\"1b955-272r/7+Au7J0mUjsuw4MxP6asqk\"",
		"mtime": "2026-12-06T15:12:56.136Z",
		"size": 112981,
		"path": "../public/assets/AppShell-CUTSXjVe.js"
	},
	"/assets/AreaChart-DYawO6c5.js": {
		"type": "text/javascript; charset=utf-8",
		"etag": "\"2c42-vCMJk3d9/1QLygd3bzQrBo2yTZE\"",
		"mtime": "2026-12-06T15:12:56.136Z",
		"size": 11330,
		"path": "../public/assets/AreaChart-DYawO6c5.js"
	},
	"/assets/BarChart-BdZPpKgf.js": {
		"type": "text/javascript; charset=utf-8",
		"etag": "\"13d-CEKyLaEE5jgZXVT5J/sOCwrupQg\"",
		"mtime": "2026-12-06T15:12:56.136Z",
		"size": 317,
		"path": "../public/assets/BarChart-BdZPpKgf.js"
	},
	"/assets/EmailAutomationPreview-on1p-mcu.js": {
		"type": "text/javascript; charset=utf-8",
		"etag": "\"522c-ToEuR05z24BmnXq3JsMOk8JZY0o\"",
		"mtime": "2026-12-06T15:12:56.136Z",
		"size": 21036,
		"path": "../public/assets/EmailAutomationPreview-on1p-mcu.js"
	},
	"/assets/SectionAudioExplainer-CmfelsY1.js": {
		"type": "text/javascript; charset=utf-8",
		"etag": "\"1129d-uuF64TEm8Fcp2z2SKyDLQQhXcHE\"",
		"mtime": "2026-12-06T15:12:56.136Z",
		"size": 70301,
		"path": "../public/assets/SectionAudioExplainer-CmfelsY1.js"
	},
	"/assets/Spinner-BWqLkIVg.js": {
		"type": "text/javascript; charset=utf-8",
		"etag": "\"109-65769wR+lkUBafwzIu9g/bgNq5c\"",
		"mtime": "2026-12-06T15:12:56.141Z",
		"size": 265,
		"path": "../public/assets/Spinner-BWqLkIVg.js"
	},
	"/assets/SystemActivityLogPanel-M_MQ9kPt.js": {
		"type": "text/javascript; charset=utf-8",
		"etag": "\"3503a-oLtlAWJ+xrIAvwIq143yplprrlE\"",
		"mtime": "2026-12-06T15:12:56.141Z",
		"size": 217146,
		"path": "../public/assets/SystemActivityLogPanel-M_MQ9kPt.js"
	},
	"/assets/WorkflowProgress-DAU0JJ9B.js": {
		"type": "text/javascript; charset=utf-8",
		"etag": "\"82a-SHGkSF0J014/PG2D8bBFfx3WSwg\"",
		"mtime": "2026-12-06T15:12:56.141Z",
		"size": 2090,
		"path": "../public/assets/WorkflowProgress-DAU0JJ9B.js"
	},
	"/assets/agent-CQZLhi9n.js": {
		"type": "text/javascript; charset=utf-8",
		"etag": "\"34203-yaCYazA6TlxhAWknlXesPxLhsfM\"",
		"mtime": "2026-12-06T15:12:56.141Z",
		"size": 213507,
		"path": "../public/assets/agent-CQZLhi9n.js"
	},
	"/assets/agentIntelligence-BFUtbt9E.js": {
		"type": "text/javascript; charset=utf-8",
		"etag": "\"2749-sNLOmn4da2WsWzeWMi2mHq7Hzow\"",
		"mtime": "2026-12-06T15:12:56.142Z",
		"size": 10057,
		"path": "../public/assets/agentIntelligence-BFUtbt9E.js"
	},
	"/assets/alert-dialog-DMnO-7HH.js": {
		"type": "text/javascript; charset=utf-8",
		"etag": "\"1085-0MnqyN37vKXN0pKWAuwYBWbBG0c\"",
		"mtime": "2026-12-06T15:12:56.142Z",
		"size": 4229,
		"path": "../public/assets/alert-dialog-DMnO-7HH.js"
	},
	"/assets/analytics-Cih1mEqP.js": {
		"type": "text/javascript; charset=utf-8",
		"etag": "\"2eff2-M94s2tCUJBkzav2qIQzrqnlV9t4\"",
		"mtime": "2026-12-06T15:12:56.142Z",
		"size": 192498,
		"path": "../public/assets/analytics-Cih1mEqP.js"
	},
	"/assets/button-BigXmCWL.js": {
		"type": "text/javascript; charset=utf-8",
		"etag": "\"513d-FRWHD+z432oCOpeQ4TnvrCMXi3A\"",
		"mtime": "2026-12-06T15:12:56.147Z",
		"size": 20797,
		"path": "../public/assets/button-BigXmCWL.js"
	},
	"/assets/chevron-up-BRJ1E4vL.js": {
		"type": "text/javascript; charset=utf-8",
		"etag": "\"75-tHOQysyHRcckhi2LBAnjmHy73IM\"",
		"mtime": "2026-12-06T15:12:56.147Z",
		"size": 117,
		"path": "../public/assets/chevron-up-BRJ1E4vL.js"
	},
	"/assets/circle-check-B7mcipym.js": {
		"type": "text/javascript; charset=utf-8",
		"etag": "\"a7-Ln7RZCSxuYZtaW9MaZOWLAbQeAM\"",
		"mtime": "2026-12-06T15:12:56.147Z",
		"size": 167,
		"path": "../public/assets/circle-check-B7mcipym.js"
	},
	"/assets/clock-BYGo2ELL.js": {
		"type": "text/javascript; charset=utf-8",
		"etag": "\"9e-k7aEh2dECdJyIdfvJJIAAw4I7Ao\"",
		"mtime": "2026-12-06T15:12:56.147Z",
		"size": 158,
		"path": "../public/assets/clock-BYGo2ELL.js"
	},
	"/assets/code-xml-CL7gzK_6.js": {
		"type": "text/javascript; charset=utf-8",
		"etag": "\"c5-1ILXq5zLB4QtjPG/l0mgT9iPWE8\"",
		"mtime": "2026-12-06T15:12:56.147Z",
		"size": 197,
		"path": "../public/assets/code-xml-CL7gzK_6.js"
	},
	"/assets/coins-JiuhGHsA.js": {
		"type": "text/javascript; charset=utf-8",
		"etag": "\"257-UMs58aq/X7g4VgMXnN3zvi4nbHk\"",
		"mtime": "2026-12-06T15:12:56.147Z",
		"size": 599,
		"path": "../public/assets/coins-JiuhGHsA.js"
	},
	"/assets/download-Dv6_29x3.js": {
		"type": "text/javascript; charset=utf-8",
		"etag": "\"dd-El4o2Mso9lhLSZDGQMQUEHWw6qk\"",
		"mtime": "2026-12-06T15:12:56.147Z",
		"size": 221,
		"path": "../public/assets/download-Dv6_29x3.js"
	},
	"/assets/experiments-ZYfIFQRO.js": {
		"type": "text/javascript; charset=utf-8",
		"etag": "\"101f7-VHOQ5J21S48EYhniIAITudppg5Y\"",
		"mtime": "2026-12-06T15:12:56.148Z",
		"size": 66039,
		"path": "../public/assets/experiments-ZYfIFQRO.js"
	},
	"/assets/columns-2-D8VEZJQ5.js": {
		"type": "text/javascript; charset=utf-8",
		"etag": "\"b0-7r/Sd6b2BPhdmSbtNDNDTZYEBF4\"",
		"mtime": "2026-12-06T15:12:56.147Z",
		"size": 176,
		"path": "../public/assets/columns-2-D8VEZJQ5.js"
	},
	"/assets/eye-BhcAMKJp.js": {
		"type": "text/javascript; charset=utf-8",
		"etag": "\"f5-Fpn/B689jxCaHDiX1FLLN2rGG2M\"",
		"mtime": "2026-12-06T15:12:56.148Z",
		"size": 245,
		"path": "../public/assets/eye-BhcAMKJp.js"
	},
	"/assets/file-spreadsheet-XxxIszbo.js": {
		"type": "text/javascript; charset=utf-8",
		"etag": "\"1a1-FQlXUp8RhOIx56TwGVkLIJbSnO4\"",
		"mtime": "2026-12-06T15:12:56.148Z",
		"size": 417,
		"path": "../public/assets/file-spreadsheet-XxxIszbo.js"
	},
	"/assets/gauge-Dbjm2Gbr.js": {
		"type": "text/javascript; charset=utf-8",
		"etag": "\"a5-bjDI6ukYGtGfuxtg0b5HMvSQuSc\"",
		"mtime": "2026-12-06T15:12:56.148Z",
		"size": 165,
		"path": "../public/assets/gauge-Dbjm2Gbr.js"
	},
	"/assets/generateCategoricalChart-CcHr3Ndo.js": {
		"type": "text/javascript; charset=utf-8",
		"etag": "\"5cf75-CtIL+9g92d8XYz+rkiYNGVA2Ybc\"",
		"mtime": "2026-12-06T15:12:56.148Z",
		"size": 380789,
		"path": "../public/assets/generateCategoricalChart-CcHr3Ndo.js"
	},
	"/assets/globe-fSZEplM6.js": {
		"type": "text/javascript; charset=utf-8",
		"etag": "\"19c-sgt6M8YZJrnY2djzH9zca7nk6Es\"",
		"mtime": "2026-12-06T15:12:56.151Z",
		"size": 412,
		"path": "../public/assets/globe-fSZEplM6.js"
	},
	"/assets/hash-Dz7E7OHW.js": {
		"type": "text/javascript; charset=utf-8",
		"etag": "\"11d-tLolU5lXaSwzIZc+qrxOmsyHczM\"",
		"mtime": "2026-12-06T15:12:56.151Z",
		"size": 285,
		"path": "../public/assets/hash-Dz7E7OHW.js"
	},
	"/assets/html2canvas-DpekSlF2.js": {
		"type": "text/javascript; charset=utf-8",
		"etag": "\"30a36-dADvDkLmPwCoVpdbToV+gj1bUUk\"",
		"mtime": "2026-12-06T15:12:56.151Z",
		"size": 199222,
		"path": "../public/assets/html2canvas-DpekSlF2.js"
	},
	"/assets/index-BGL8QU_8.js": {
		"type": "text/javascript; charset=utf-8",
		"etag": "\"7c4b6-lJFyXBMtWbAsxLwrZBT4O3kiOhQ\"",
		"mtime": "2026-12-06T15:12:56.135Z",
		"size": 509110,
		"path": "../public/assets/index-BGL8QU_8.js"
	},
	"/assets/intelligence-BpzapuAW.js": {
		"type": "text/javascript; charset=utf-8",
		"etag": "\"144-3yjjJF5ZFUDv0atYIusGcQTlGgs\"",
		"mtime": "2026-12-06T15:12:56.155Z",
		"size": 324,
		"path": "../public/assets/intelligence-BpzapuAW.js"
	},
	"/assets/jspdf.es.min-vNIVdtPd.js": {
		"type": "text/javascript; charset=utf-8",
		"etag": "\"6177d-l7NorvKFhJCQZNv0CIIclaeNC2Q\"",
		"mtime": "2026-12-06T15:12:56.155Z",
		"size": 399229,
		"path": "../public/assets/jspdf.es.min-vNIVdtPd.js"
	},
	"/assets/jspdf.plugin.autotable-CZfN-A3H.js": {
		"type": "text/javascript; charset=utf-8",
		"etag": "\"7637-mPe+ok1O6+w8pVIVd2uK1LzLg4g\"",
		"mtime": "2026-12-06T15:12:56.156Z",
		"size": 30263,
		"path": "../public/assets/jspdf.plugin.autotable-CZfN-A3H.js"
	},
	"/assets/index.es-B8GrFxCc.js": {
		"type": "text/javascript; charset=utf-8",
		"etag": "\"24f05-tISyQklwVh+ftmjkf9UpPu38ib4\"",
		"mtime": "2026-12-06T15:12:56.152Z",
		"size": 151301,
		"path": "../public/assets/index.es-B8GrFxCc.js"
	},
	"/assets/leads-26YFzz1q.js": {
		"type": "text/javascript; charset=utf-8",
		"etag": "\"60d2-mPJKaU3mO+6tlPh9yoIemRl8Vrs\"",
		"mtime": "2026-12-06T15:12:56.156Z",
		"size": 24786,
		"path": "../public/assets/leads-26YFzz1q.js"
	},
	"/assets/mouse-pointer-click-BqFeXtYQ.js": {
		"type": "text/javascript; charset=utf-8",
		"etag": "\"193-DRWkCZJEpgYci96kZpYbflCHKYs\"",
		"mtime": "2026-12-06T15:12:56.156Z",
		"size": 403,
		"path": "../public/assets/mouse-pointer-click-BqFeXtYQ.js"
	},
	"/assets/notifications-ONZZwuWT.js": {
		"type": "text/javascript; charset=utf-8",
		"etag": "\"48e9-Sjp4R5rafzHG6DOYoNHgA57lPkE\"",
		"mtime": "2026-12-06T15:12:56.156Z",
		"size": 18665,
		"path": "../public/assets/notifications-ONZZwuWT.js"
	},
	"/assets/offer-CjqHX_lN.js": {
		"type": "text/javascript; charset=utf-8",
		"etag": "\"af5a-VGuX67gN4q/VWN02MxNhcuBwm78\"",
		"mtime": "2026-12-06T15:12:56.156Z",
		"size": 44890,
		"path": "../public/assets/offer-CjqHX_lN.js"
	},
	"/assets/optimalSendTime-yXIdL8_s.js": {
		"type": "text/javascript; charset=utf-8",
		"etag": "\"2288-+UPONTrvxzDEJu/IywZuRzRRGXM\"",
		"mtime": "2026-12-06T15:12:56.156Z",
		"size": 8840,
		"path": "../public/assets/optimalSendTime-yXIdL8_s.js"
	},
	"/assets/party-popper-CSyXXtih.js": {
		"type": "text/javascript; charset=utf-8",
		"etag": "\"2cf-b5ScAnOwMYXrs17uMrLpmXTbdUM\"",
		"mtime": "2026-12-06T15:12:56.161Z",
		"size": 719,
		"path": "../public/assets/party-popper-CSyXXtih.js"
	},
	"/assets/pencil-zlyzK5yX.js": {
		"type": "text/javascript; charset=utf-8",
		"etag": "\"109-mDYD78hCOQgpeaZD6BJc7ua0bqI\"",
		"mtime": "2026-12-06T15:12:56.161Z",
		"size": 265,
		"path": "../public/assets/pencil-zlyzK5yX.js"
	},
	"/assets/percent-BJL-tPoU.js": {
		"type": "text/javascript; charset=utf-8",
		"etag": "\"e7-k3N/1bU4Wf3BZX4+2zsED2RbQs0\"",
		"mtime": "2026-12-06T15:12:56.161Z",
		"size": 231,
		"path": "../public/assets/percent-BJL-tPoU.js"
	},
	"/assets/pipeline-CjQe49ox.js": {
		"type": "text/javascript; charset=utf-8",
		"etag": "\"50ff-Hq6n5l2g2sJl3r0JNq1HvqyQ1uo\"",
		"mtime": "2026-12-06T15:12:56.161Z",
		"size": 20735,
		"path": "../public/assets/pipeline-CjQe49ox.js"
	},
	"/assets/plus-BKr3nV8j.js": {
		"type": "text/javascript; charset=utf-8",
		"etag": "\"8e-sTV08WnIhDyilK4yoNF94XLUOvE\"",
		"mtime": "2026-12-06T15:12:56.161Z",
		"size": 142,
		"path": "../public/assets/plus-BKr3nV8j.js"
	},
	"/assets/purify.es-B_dfWLHp.js": {
		"type": "text/javascript; charset=utf-8",
		"etag": "\"7706-yqqygCvAZTr6GoSNMX+5Jf3onKw\"",
		"mtime": "2026-12-06T15:12:56.161Z",
		"size": 30470,
		"path": "../public/assets/purify.es-B_dfWLHp.js"
	},
	"/assets/repeat-Dhufl9wB.js": {
		"type": "text/javascript; charset=utf-8",
		"etag": "\"105-cUYWvHPlPtLpRrsFJnKTJrdz120\"",
		"mtime": "2026-12-06T15:12:56.161Z",
		"size": 261,
		"path": "../public/assets/repeat-Dhufl9wB.js"
	},
	"/assets/results-BiFfO98F.js": {
		"type": "text/javascript; charset=utf-8",
		"etag": "\"83e9-7E7UqV39v6wyZ4zUCU0NP5Pgcu4\"",
		"mtime": "2026-12-06T15:12:56.161Z",
		"size": 33769,
		"path": "../public/assets/results-BiFfO98F.js"
	},
	"/assets/rotation-BHwtK-QD.js": {
		"type": "text/javascript; charset=utf-8",
		"etag": "\"6250-qMTota+QXdKPUMLHVoafQ3yeApQ\"",
		"mtime": "2026-12-06T15:12:56.161Z",
		"size": 25168,
		"path": "../public/assets/rotation-BHwtK-QD.js"
	},
	"/assets/rotation-CclDuD7_.js": {
		"type": "text/javascript; charset=utf-8",
		"etag": "\"11af-SXdqdn4QG5IM1MtpA5uDbuxl/Zo\"",
		"mtime": "2026-12-06T15:12:56.162Z",
		"size": 4527,
		"path": "../public/assets/rotation-CclDuD7_.js"
	},
	"/assets/routes-DmKIojaZ.js": {
		"type": "text/javascript; charset=utf-8",
		"etag": "\"69dd-Wx+yJglfOwUILFWixpI/BWyUi2I\"",
		"mtime": "2026-12-06T15:12:56.162Z",
		"size": 27101,
		"path": "../public/assets/routes-DmKIojaZ.js"
	},
	"/assets/sampleLists-BtkQ4rex.js": {
		"type": "text/javascript; charset=utf-8",
		"etag": "\"158b-KiIV0udVRdxwKoxbXGVWLon7OgU\"",
		"mtime": "2026-12-06T15:12:56.162Z",
		"size": 5515,
		"path": "../public/assets/sampleLists-BtkQ4rex.js"
	},
	"/assets/save-DgGqNIGf.js": {
		"type": "text/javascript; charset=utf-8",
		"etag": "\"13c-43yUf1h7qJYtk0hVj0r4vQsGMP8\"",
		"mtime": "2026-12-06T15:12:56.162Z",
		"size": 316,
		"path": "../public/assets/save-DgGqNIGf.js"
	},
	"/assets/search-DPP8bz-z.js": {
		"type": "text/javascript; charset=utf-8",
		"etag": "\"a3-z1IF9F1Aieose3AHJwtXD3toqzM\"",
		"mtime": "2026-12-06T15:12:56.162Z",
		"size": 163,
		"path": "../public/assets/search-DPP8bz-z.js"
	},
	"/assets/seedLists-C2n-oHeX.js": {
		"type": "text/javascript; charset=utf-8",
		"etag": "\"ce1-N1Hcpv+4QPRq7XsGvvzeX+sUEiY\"",
		"mtime": "2026-12-06T15:12:56.162Z",
		"size": 3297,
		"path": "../public/assets/seedLists-C2n-oHeX.js"
	},
	"/assets/seeds-BmE1x_t4.js": {
		"type": "text/javascript; charset=utf-8",
		"etag": "\"4369-jdWUAA4cEzQd37m5AvXNCgC76LY\"",
		"mtime": "2026-12-06T15:12:56.162Z",
		"size": 17257,
		"path": "../public/assets/seeds-BmE1x_t4.js"
	},
	"/assets/segments-Dnj_kshf.js": {
		"type": "text/javascript; charset=utf-8",
		"etag": "\"52dc-FQJ/rFe6hE24+x6jjtVR6z3z9OY\"",
		"mtime": "2026-12-06T15:12:56.162Z",
		"size": 21212,
		"path": "../public/assets/segments-Dnj_kshf.js"
	},
	"/assets/senders-D61XZqSH.js": {
		"type": "text/javascript; charset=utf-8",
		"etag": "\"447a-MEg0H1N2Og7InDRKwsJplosIv3c\"",
		"mtime": "2026-12-06T15:12:56.167Z",
		"size": 17530,
		"path": "../public/assets/senders-D61XZqSH.js"
	},
	"/assets/server-CngVd-ur.js": {
		"type": "text/javascript; charset=utf-8",
		"etag": "\"147-LL+1BDYaKuLP2mDTmNaTpxIuCa8\"",
		"mtime": "2026-12-06T15:12:56.167Z",
		"size": 327,
		"path": "../public/assets/server-CngVd-ur.js"
	},
	"/assets/settings-DJlkpwkK.js": {
		"type": "text/javascript; charset=utf-8",
		"etag": "\"1f48-+UA3vgRfJ4EaOAs0j5pJl5SPqzU\"",
		"mtime": "2026-12-06T15:12:56.167Z",
		"size": 8008,
		"path": "../public/assets/settings-DJlkpwkK.js"
	},
	"/assets/shopping-cart-DdX0Xx99.js": {
		"type": "text/javascript; charset=utf-8",
		"etag": "\"119-Wyjj54uq+JjjPuzBTGkNkfpr3i0\"",
		"mtime": "2026-12-06T15:12:56.167Z",
		"size": 281,
		"path": "../public/assets/shopping-cart-DdX0Xx99.js"
	},
	"/assets/sliders-horizontal-BOHGC3uB.js": {
		"type": "text/javascript; charset=utf-8",
		"etag": "\"19d-HaHfqYMTvEUFgwPT2Ue7nm33UZc\"",
		"mtime": "2026-12-06T15:12:56.167Z",
		"size": 413,
		"path": "../public/assets/sliders-horizontal-BOHGC3uB.js"
	},
	"/assets/sparkles-BaGAqZIb.js": {
		"type": "text/javascript; charset=utf-8",
		"etag": "\"1e3-/xODp3DicvNDIopQ7tw9u1/NT2A\"",
		"mtime": "2026-12-06T15:12:56.170Z",
		"size": 483,
		"path": "../public/assets/sparkles-BaGAqZIb.js"
	},
	"/assets/tag-ChAoKHiG.js": {
		"type": "text/javascript; charset=utf-8",
		"etag": "\"13b-3szt3knS7qdGAjEth8wMK0INrcw\"",
		"mtime": "2026-12-06T15:12:56.170Z",
		"size": 315,
		"path": "../public/assets/tag-ChAoKHiG.js"
	},
	"/assets/trending-up-B8UlRea2.js": {
		"type": "text/javascript; charset=utf-8",
		"etag": "\"a4-9vGMp96qrdWH547a8ie64YaqioY\"",
		"mtime": "2026-12-06T15:12:56.170Z",
		"size": 164,
		"path": "../public/assets/trending-up-B8UlRea2.js"
	},
	"/assets/styles-C0K3-CDW.css": {
		"type": "text/css; charset=utf-8",
		"etag": "\"21b3a-izQD2fkilZTIsEUSd8zC121E6vg\"",
		"mtime": "2026-12-06T15:12:56.170Z",
		"size": 138042,
		"path": "../public/assets/styles-C0K3-CDW.css"
	},
	"/assets/upload-BmRrhrFI.js": {
		"type": "text/javascript; charset=utf-8",
		"etag": "\"3007-6X6FZHkjKGZ9gtNz+Qhdyg7RRoA\"",
		"mtime": "2026-12-06T15:12:56.170Z",
		"size": 12295,
		"path": "../public/assets/upload-BmRrhrFI.js"
	},
	"/assets/user-Ct1RI45b.js": {
		"type": "text/javascript; charset=utf-8",
		"etag": "\"152-VLaLtxzhW4lnAo+AL8DYr/vgsWU\"",
		"mtime": "2026-12-06T15:12:56.170Z",
		"size": 338,
		"path": "../public/assets/user-Ct1RI45b.js"
	},
	"/assets/wand-sparkles-D0q8UxIE.js": {
		"type": "text/javascript; charset=utf-8",
		"etag": "\"1f6-85I99xWfqyI+TJFpwsjnLzmIoow\"",
		"mtime": "2026-12-06T15:12:56.170Z",
		"size": 502,
		"path": "../public/assets/wand-sparkles-D0q8UxIE.js"
	},
	"/assets/warmup-DFRnACRV.js": {
		"type": "text/javascript; charset=utf-8",
		"etag": "\"c6f6-hpZXgt/+/VxqtofHG/J+6ZFT944\"",
		"mtime": "2026-12-06T15:12:56.170Z",
		"size": 50934,
		"path": "../public/assets/warmup-DFRnACRV.js"
	},
	"/assets/workflow-BgmpPcej.js": {
		"type": "text/javascript; charset=utf-8",
		"etag": "\"8af-Lv3cFkM2b5Ez85qISx2NxWZRHDo\"",
		"mtime": "2026-12-06T15:12:56.170Z",
		"size": 2223,
		"path": "../public/assets/workflow-BgmpPcej.js"
	},
	"/assets/zap-uT8BJ3Cb.js": {
		"type": "text/javascript; charset=utf-8",
		"etag": "\"fb-KBl7VmxSrRVMlMYr9WVgu3us4BY\"",
		"mtime": "2026-12-06T15:12:56.170Z",
		"size": 251,
		"path": "../public/assets/zap-uT8BJ3Cb.js"
	},
	"/images/hero_campaign_pipeline_1795626460259.jpg": {
		"type": "image/jpeg",
		"etag": "\"81e81-Hg5+V3fI1WQrh7Rc3j7HxuNTAqY\"",
		"mtime": "2026-12-06T15:13:05.596Z",
		"size": 532097,
		"path": "../public/images/hero_campaign_pipeline_1795626460259.jpg"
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
// ../node_modules/.bun/nitro@3.0.260603-beta+ee6e46f871780ef0/node_modules/nitro/dist/runtime/internal/static.mjs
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
var _lazy_9Si4jq = defineLazyEventHandler(() => import("./_chunks/ssr-renderer.mjs"));
var findRoute = /* @__PURE__ */ (() => {
	const data = {
		route: "/**",
		handler: _lazy_9Si4jq
	};
	return ((_m, p) => {
		return {
			data,
			params: { "_": p.slice(1) }
		};
	});
})();
var globalMiddleware = [toEventHandler(static_default)].filter(Boolean);
// ../node_modules/.bun/nitro@3.0.260603-beta+ee6e46f871780ef0/node_modules/nitro/dist/runtime/internal/error/prod.mjs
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
// ../node_modules/.bun/nitro@3.0.260603-beta+ee6e46f871780ef0/node_modules/nitro/dist/runtime/internal/app.mjs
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
// ../node_modules/.bun/nitro@3.0.260603-beta+ee6e46f871780ef0/node_modules/nitro/dist/runtime/internal/error/hooks.mjs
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
// ../node_modules/.bun/nitro@3.0.260603-beta+ee6e46f871780ef0/node_modules/nitro/dist/presets/node/runtime/node-server.mjs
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
