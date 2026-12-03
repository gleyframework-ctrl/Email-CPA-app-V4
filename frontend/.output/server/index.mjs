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
var services = { ["ssr"]: lazyService(() => import("./_ssr/ssr.mjs").then((n) => n.n)) };
globalThis.__nitro_vite_envs__ = services;
// ../node_modules/.bun/nitro@3.0.260603-beta+ee6e46f871780ef0/node_modules/nitro/dist/runtime/internal/route-rules.mjs
var headers = ((m) => function headersRouteRule(event) {
	for (const [key, value] of Object.entries(m.options || {})) event.res.headers.set(key, value);
});
// #nitro/virtual/public-assets-data
var public_assets_data_default = {
	"/favicon.ico": {
		"type": "image/vnd.microsoft.icon",
		"etag": "\"4f95-3RXc3p2mhEAs1WBwaIvE0Y0uu0Y\"",
		"mtime": "2026-12-03T15:36:37.565Z",
		"size": 20373,
		"path": "../public/favicon.ico"
	},
	"/assets/AgentIntelligenceHubPanel-Dc8TATUz.js": {
		"type": "text/javascript; charset=utf-8",
		"etag": "\"5b62-ip4Jfb+UTiHCSN3BQlUa/+3P1H0\"",
		"mtime": "2026-12-03T15:36:28.943Z",
		"size": 23394,
		"path": "../public/assets/AgentIntelligenceHubPanel-Dc8TATUz.js"
	},
	"/assets/AppShell-iXEd1vUY.js": {
		"type": "text/javascript; charset=utf-8",
		"etag": "\"19a99-hN5aO48Y4kCd6Ye4l6eMci0Epkg\"",
		"mtime": "2026-12-03T15:36:28.944Z",
		"size": 105113,
		"path": "../public/assets/AppShell-iXEd1vUY.js"
	},
	"/assets/AreaChart-DsyTBlOU.js": {
		"type": "text/javascript; charset=utf-8",
		"etag": "\"2c42-x8EMbrPQBTu6L+Kq1e/btWFdq/Q\"",
		"mtime": "2026-12-03T15:36:28.944Z",
		"size": 11330,
		"path": "../public/assets/AreaChart-DsyTBlOU.js"
	},
	"/assets/BarChart-CYCfWfDF.js": {
		"type": "text/javascript; charset=utf-8",
		"etag": "\"13d-i51JJeivrSGUpHmdTYDdAn8JEK8\"",
		"mtime": "2026-12-03T15:36:28.944Z",
		"size": 317,
		"path": "../public/assets/BarChart-CYCfWfDF.js"
	},
	"/assets/EmailAutomationPreview-CUp1ff5_.js": {
		"type": "text/javascript; charset=utf-8",
		"etag": "\"482b-f3wPO7O21HH3e/6F8lFe95I23Pc\"",
		"mtime": "2026-12-03T15:36:28.944Z",
		"size": 18475,
		"path": "../public/assets/EmailAutomationPreview-CUp1ff5_.js"
	},
	"/assets/SectionAudioExplainer-DvfTpsmM.js": {
		"type": "text/javascript; charset=utf-8",
		"etag": "\"1129d-16K9NLPjazIqK5RbddGV1zIcWQc\"",
		"mtime": "2026-12-03T15:36:28.944Z",
		"size": 70301,
		"path": "../public/assets/SectionAudioExplainer-DvfTpsmM.js"
	},
	"/assets/Spinner-CbGB_J_N.js": {
		"type": "text/javascript; charset=utf-8",
		"etag": "\"109-wf0tHSNgqJ2DiU5PSHelGgZvwpg\"",
		"mtime": "2026-12-03T15:36:28.945Z",
		"size": 265,
		"path": "../public/assets/Spinner-CbGB_J_N.js"
	},
	"/assets/SystemActivityLogPanel-BD0Xgg-5.js": {
		"type": "text/javascript; charset=utf-8",
		"etag": "\"39ffb-sEEhdVqlQMXooszMLupVuCr8IiI\"",
		"mtime": "2026-12-03T15:36:28.945Z",
		"size": 237563,
		"path": "../public/assets/SystemActivityLogPanel-BD0Xgg-5.js"
	},
	"/assets/WorkflowProgress-CYHeK4dy.js": {
		"type": "text/javascript; charset=utf-8",
		"etag": "\"82a-gvjpW8N8X2j0y2qt4GBYW5jMSWE\"",
		"mtime": "2026-12-03T15:36:28.945Z",
		"size": 2090,
		"path": "../public/assets/WorkflowProgress-CYHeK4dy.js"
	},
	"/assets/activity-BT96XBTT.js": {
		"type": "text/javascript; charset=utf-8",
		"etag": "\"df-bG2PKNPKLkLK8JQxfyXshuuDp80\"",
		"mtime": "2026-12-03T15:36:28.945Z",
		"size": 223,
		"path": "../public/assets/activity-BT96XBTT.js"
	},
	"/assets/agentIntelligence-9szHZxmY.js": {
		"type": "text/javascript; charset=utf-8",
		"etag": "\"26a5-dvZhBIzLMbxbisIH0S6zRSc4/Uk\"",
		"mtime": "2026-12-03T15:36:28.946Z",
		"size": 9893,
		"path": "../public/assets/agentIntelligence-9szHZxmY.js"
	},
	"/assets/agent-Cvyy3umV.js": {
		"type": "text/javascript; charset=utf-8",
		"etag": "\"34e87-o9YT/SV7EVhmVTEm7lNmls+NIKE\"",
		"mtime": "2026-12-03T15:36:28.945Z",
		"size": 216711,
		"path": "../public/assets/agent-Cvyy3umV.js"
	},
	"/assets/analytics-CMWL9LQj.js": {
		"type": "text/javascript; charset=utf-8",
		"etag": "\"2ad3b-gG9w1fMs678GZ4Q0cJUC19pJ6nA\"",
		"mtime": "2026-12-03T15:36:28.946Z",
		"size": 175419,
		"path": "../public/assets/analytics-CMWL9LQj.js"
	},
	"/assets/chevron-up-B2G8iahR.js": {
		"type": "text/javascript; charset=utf-8",
		"etag": "\"75-Td0UYZMfYBrObKUmRwznDswBbfw\"",
		"mtime": "2026-12-03T15:36:28.947Z",
		"size": 117,
		"path": "../public/assets/chevron-up-B2G8iahR.js"
	},
	"/assets/calendar-clock-Bf-95yjR.js": {
		"type": "text/javascript; charset=utf-8",
		"etag": "\"16f-WeEhOMHyOzr18fdSQ1EH3BmOvXI\"",
		"mtime": "2026-12-03T15:36:28.946Z",
		"size": 367,
		"path": "../public/assets/calendar-clock-Bf-95yjR.js"
	},
	"/assets/circle-check-CKUbEHJC.js": {
		"type": "text/javascript; charset=utf-8",
		"etag": "\"a7-7U+CAR9Kb2luSiXzeK+j6ipf/3k\"",
		"mtime": "2026-12-03T15:36:28.947Z",
		"size": 167,
		"path": "../public/assets/circle-check-CKUbEHJC.js"
	},
	"/assets/clock-CiaDXZo3.js": {
		"type": "text/javascript; charset=utf-8",
		"etag": "\"9e-a4zJf96ndnmxsUw0KHa6aa7+v2Y\"",
		"mtime": "2026-12-03T15:36:28.947Z",
		"size": 158,
		"path": "../public/assets/clock-CiaDXZo3.js"
	},
	"/assets/code-xml-CQsRzn5i.js": {
		"type": "text/javascript; charset=utf-8",
		"etag": "\"16c-IvSz0ATYu1ywPYCeUejehhXppLo\"",
		"mtime": "2026-12-03T15:36:28.947Z",
		"size": 364,
		"path": "../public/assets/code-xml-CQsRzn5i.js"
	},
	"/assets/coins-Tqntj-uK.js": {
		"type": "text/javascript; charset=utf-8",
		"etag": "\"112-yKU+jIzkt3UvDHJg2j+PrAKKPuQ\"",
		"mtime": "2026-12-03T15:36:28.947Z",
		"size": 274,
		"path": "../public/assets/coins-Tqntj-uK.js"
	},
	"/assets/columns-2-ketIv_cb.js": {
		"type": "text/javascript; charset=utf-8",
		"etag": "\"b0-kt/PqhvbgBLZv22w/djV6X3H1Lk\"",
		"mtime": "2026-12-03T15:36:28.947Z",
		"size": 176,
		"path": "../public/assets/columns-2-ketIv_cb.js"
	},
	"/assets/download-BbmRQdgU.js": {
		"type": "text/javascript; charset=utf-8",
		"etag": "\"dd-xweXHa/UObxEsEJ0OiD3/EuEmoU\"",
		"mtime": "2026-12-03T15:36:28.947Z",
		"size": 221,
		"path": "../public/assets/download-BbmRQdgU.js"
	},
	"/assets/experiments-DjoNoE_z.js": {
		"type": "text/javascript; charset=utf-8",
		"etag": "\"fa15-l3O8iRi2WG/0/9OeXpAKFfmSFyA\"",
		"mtime": "2026-12-03T15:36:28.947Z",
		"size": 64021,
		"path": "../public/assets/experiments-DjoNoE_z.js"
	},
	"/assets/eye-CVHV5Dwa.js": {
		"type": "text/javascript; charset=utf-8",
		"etag": "\"f5-8nJrPjnAeHBAAZJP70McDPExnNA\"",
		"mtime": "2026-12-03T15:36:28.948Z",
		"size": 245,
		"path": "../public/assets/eye-CVHV5Dwa.js"
	},
	"/assets/file-spreadsheet-C6WDUGbD.js": {
		"type": "text/javascript; charset=utf-8",
		"etag": "\"1a1-VYQ23yOX0uGtNKGoFxh+rISLGMQ\"",
		"mtime": "2026-12-03T15:36:28.948Z",
		"size": 417,
		"path": "../public/assets/file-spreadsheet-C6WDUGbD.js"
	},
	"/assets/gauge-D0Re54IC.js": {
		"type": "text/javascript; charset=utf-8",
		"etag": "\"a5-go50ZLFqy3w1m9SqIQ8k3iGkpXo\"",
		"mtime": "2026-12-03T15:36:28.948Z",
		"size": 165,
		"path": "../public/assets/gauge-D0Re54IC.js"
	},
	"/assets/generateCategoricalChart-tPip5xVl.js": {
		"type": "text/javascript; charset=utf-8",
		"etag": "\"5cf75-h1NZCzQQaLsVRhKg5NITSs3EfYs\"",
		"mtime": "2026-12-03T15:36:28.948Z",
		"size": 380789,
		"path": "../public/assets/generateCategoricalChart-tPip5xVl.js"
	},
	"/assets/globe-CQSO8ZY2.js": {
		"type": "text/javascript; charset=utf-8",
		"etag": "\"e7-uQs3nbZ+y3Pv8J9Gz1biGE/42HE\"",
		"mtime": "2026-12-03T15:36:28.949Z",
		"size": 231,
		"path": "../public/assets/globe-CQSO8ZY2.js"
	},
	"/assets/hash-BiQpL-aL.js": {
		"type": "text/javascript; charset=utf-8",
		"etag": "\"11d-44m6/rSv/D77jvBgyNMM/ynoZUY\"",
		"mtime": "2026-12-03T15:36:28.949Z",
		"size": 285,
		"path": "../public/assets/hash-BiQpL-aL.js"
	},
	"/assets/html2canvas-CleLzlOf.js": {
		"type": "text/javascript; charset=utf-8",
		"etag": "\"30a36-VHWFzo1rwd3RGhdbgZ4IXfILiWQ\"",
		"mtime": "2026-12-03T15:36:28.949Z",
		"size": 199222,
		"path": "../public/assets/html2canvas-CleLzlOf.js"
	},
	"/assets/index-DHgBuTKE.js": {
		"type": "text/javascript; charset=utf-8",
		"etag": "\"7c4d2-iww4kafwh4RPBncfZ/jBxZ2OyGk\"",
		"mtime": "2026-12-03T15:36:28.942Z",
		"size": 509138,
		"path": "../public/assets/index-DHgBuTKE.js"
	},
	"/assets/intelligence-C_hFLZgT.js": {
		"type": "text/javascript; charset=utf-8",
		"etag": "\"144-5U9ibzqpIRV5bgqOPGr9E7kmxzU\"",
		"mtime": "2026-12-03T15:36:28.950Z",
		"size": 324,
		"path": "../public/assets/intelligence-C_hFLZgT.js"
	},
	"/assets/index.es-C5QnBiI-.js": {
		"type": "text/javascript; charset=utf-8",
		"etag": "\"24f05-ca+97Fjm/ME9fqidjTOID6Ji3m0\"",
		"mtime": "2026-12-03T15:36:28.950Z",
		"size": 151301,
		"path": "../public/assets/index.es-C5QnBiI-.js"
	},
	"/assets/jspdf.plugin.autotable-CZfN-A3H.js": {
		"type": "text/javascript; charset=utf-8",
		"etag": "\"7637-mPe+ok1O6+w8pVIVd2uK1LzLg4g\"",
		"mtime": "2026-12-03T15:36:28.951Z",
		"size": 30263,
		"path": "../public/assets/jspdf.plugin.autotable-CZfN-A3H.js"
	},
	"/assets/leads-F6lI8rub.js": {
		"type": "text/javascript; charset=utf-8",
		"etag": "\"60d2-czt2nIGjbQmvcfioUQc4FwiWRz0\"",
		"mtime": "2026-12-03T15:36:28.951Z",
		"size": 24786,
		"path": "../public/assets/leads-F6lI8rub.js"
	},
	"/assets/message-square-text-BPoPhDtQ.js": {
		"type": "text/javascript; charset=utf-8",
		"etag": "\"1f5-UIE14hEuej/6M3Q3lRC9EjWJkhQ\"",
		"mtime": "2026-12-03T15:36:28.951Z",
		"size": 501,
		"path": "../public/assets/message-square-text-BPoPhDtQ.js"
	},
	"/assets/mouse-pointer-click-meuy5SE5.js": {
		"type": "text/javascript; charset=utf-8",
		"etag": "\"193-o4B2FRBoRnkgEo0ETOjADmbwzZk\"",
		"mtime": "2026-12-03T15:36:28.951Z",
		"size": 403,
		"path": "../public/assets/mouse-pointer-click-meuy5SE5.js"
	},
	"/assets/notifications-DWcoQu-n.js": {
		"type": "text/javascript; charset=utf-8",
		"etag": "\"48e9-WgeD3gACBWEZ251bpCEU/EWKvHs\"",
		"mtime": "2026-12-03T15:36:28.951Z",
		"size": 18665,
		"path": "../public/assets/notifications-DWcoQu-n.js"
	},
	"/assets/jspdf.es.min-RlcNJhfe.js": {
		"type": "text/javascript; charset=utf-8",
		"etag": "\"6177d-b5Gl9inrVwNrK/rrp26xx06aj2U\"",
		"mtime": "2026-12-03T15:36:28.950Z",
		"size": 399229,
		"path": "../public/assets/jspdf.es.min-RlcNJhfe.js"
	},
	"/assets/offer-DYvwsMva.js": {
		"type": "text/javascript; charset=utf-8",
		"etag": "\"b2db-3wBDFWO3a/p2JDifkP34o3KJqzc\"",
		"mtime": "2026-12-03T15:36:28.951Z",
		"size": 45787,
		"path": "../public/assets/offer-DYvwsMva.js"
	},
	"/assets/optimalSendTime-BtKZ_5mn.js": {
		"type": "text/javascript; charset=utf-8",
		"etag": "\"1f49-5LB1WB3y2wZgN2yF5RBBnHhkKSI\"",
		"mtime": "2026-12-03T15:36:28.951Z",
		"size": 8009,
		"path": "../public/assets/optimalSendTime-BtKZ_5mn.js"
	},
	"/assets/pencil-Limk28SX.js": {
		"type": "text/javascript; charset=utf-8",
		"etag": "\"109-QKutq0HELY+jpMnQb3EqKMFob0c\"",
		"mtime": "2026-12-03T15:36:28.951Z",
		"size": 265,
		"path": "../public/assets/pencil-Limk28SX.js"
	},
	"/assets/party-popper-DSHfl0CY.js": {
		"type": "text/javascript; charset=utf-8",
		"etag": "\"2cf-Z9jaEm61b/VXk0ZJMWsDY8u0Fs4\"",
		"mtime": "2026-12-03T15:36:28.951Z",
		"size": 719,
		"path": "../public/assets/party-popper-DSHfl0CY.js"
	},
	"/assets/percent-BaWrBPVl.js": {
		"type": "text/javascript; charset=utf-8",
		"etag": "\"e7-Myv49bNsdTU0iO+IXiGXBeNgnj0\"",
		"mtime": "2026-12-03T15:36:28.951Z",
		"size": 231,
		"path": "../public/assets/percent-BaWrBPVl.js"
	},
	"/assets/gift-Rans3oLh.js": {
		"type": "text/javascript; charset=utf-8",
		"etag": "\"152-9TK6x+Ni7SUa6AovPLPYGgU8SGo\"",
		"mtime": "2026-12-03T15:36:28.949Z",
		"size": 338,
		"path": "../public/assets/gift-Rans3oLh.js"
	},
	"/assets/pipeline-BXj-FOvZ.js": {
		"type": "text/javascript; charset=utf-8",
		"etag": "\"3149-3rm5nqHOb9oXfACKXJ/bw7Pvgv0\"",
		"mtime": "2026-12-03T15:36:28.951Z",
		"size": 12617,
		"path": "../public/assets/pipeline-BXj-FOvZ.js"
	},
	"/assets/plus-HwzhH-3Y.js": {
		"type": "text/javascript; charset=utf-8",
		"etag": "\"8e-f6GlpE7wln0nfOV6yCS9r0kjbR4\"",
		"mtime": "2026-12-03T15:36:28.951Z",
		"size": 142,
		"path": "../public/assets/plus-HwzhH-3Y.js"
	},
	"/assets/purify.es-B_dfWLHp.js": {
		"type": "text/javascript; charset=utf-8",
		"etag": "\"7706-yqqygCvAZTr6GoSNMX+5Jf3onKw\"",
		"mtime": "2026-12-03T15:36:28.951Z",
		"size": 30470,
		"path": "../public/assets/purify.es-B_dfWLHp.js"
	},
	"/assets/repeat-BEw6HHvz.js": {
		"type": "text/javascript; charset=utf-8",
		"etag": "\"105-eCAxG+vsmqghxI9CBe7jMIbIdU8\"",
		"mtime": "2026-12-03T15:36:28.951Z",
		"size": 261,
		"path": "../public/assets/repeat-BEw6HHvz.js"
	},
	"/assets/results-B6C1asoC.js": {
		"type": "text/javascript; charset=utf-8",
		"etag": "\"7c2a-QU3YI4txxWtcZ54Ewc2vyxsLBwo\"",
		"mtime": "2026-12-03T15:36:28.952Z",
		"size": 31786,
		"path": "../public/assets/results-B6C1asoC.js"
	},
	"/assets/rotation-jl8bdikm.js": {
		"type": "text/javascript; charset=utf-8",
		"etag": "\"11af-SnsDsjbYEIwe4u0qEx/7C142Mww\"",
		"mtime": "2026-12-03T15:36:28.952Z",
		"size": 4527,
		"path": "../public/assets/rotation-jl8bdikm.js"
	},
	"/assets/rotation-BNbpBysb.js": {
		"type": "text/javascript; charset=utf-8",
		"etag": "\"6250-+ACWnHWWzspeXXxA1g2RZrEC5+c\"",
		"mtime": "2026-12-03T15:36:28.952Z",
		"size": 25168,
		"path": "../public/assets/rotation-BNbpBysb.js"
	},
	"/assets/routes-CrX0pmwL.js": {
		"type": "text/javascript; charset=utf-8",
		"etag": "\"69dd-lIylyHHcWgpX+ywLU9lGOkGh14Q\"",
		"mtime": "2026-12-03T15:36:28.952Z",
		"size": 27101,
		"path": "../public/assets/routes-CrX0pmwL.js"
	},
	"/assets/sampleLists-DRqcrTrl.js": {
		"type": "text/javascript; charset=utf-8",
		"etag": "\"158b-i54Z/w7B4JelUX5l9+xt9HFZo+0\"",
		"mtime": "2026-12-03T15:36:28.952Z",
		"size": 5515,
		"path": "../public/assets/sampleLists-DRqcrTrl.js"
	},
	"/assets/save-B91gGeaO.js": {
		"type": "text/javascript; charset=utf-8",
		"etag": "\"13c-/CroOBBaOQx96x7OVc2sQIOWioU\"",
		"mtime": "2026-12-03T15:36:28.952Z",
		"size": 316,
		"path": "../public/assets/save-B91gGeaO.js"
	},
	"/assets/search-Do9pdyDm.js": {
		"type": "text/javascript; charset=utf-8",
		"etag": "\"a3-yG1Etcsl3H0DreL1WwyEP4Ukvo4\"",
		"mtime": "2026-12-03T15:36:28.952Z",
		"size": 163,
		"path": "../public/assets/search-Do9pdyDm.js"
	},
	"/assets/seedLists-D3Im4LoS.js": {
		"type": "text/javascript; charset=utf-8",
		"etag": "\"ce1-P5Ty/V7j5tOcQ9cF0JaO/aV95us\"",
		"mtime": "2026-12-03T15:36:28.952Z",
		"size": 3297,
		"path": "../public/assets/seedLists-D3Im4LoS.js"
	},
	"/assets/seeds-tAjowdZj.js": {
		"type": "text/javascript; charset=utf-8",
		"etag": "\"4369-RNIb4o2ZBAnuS4H93JuyHknk1A0\"",
		"mtime": "2026-12-03T15:36:28.952Z",
		"size": 17257,
		"path": "../public/assets/seeds-tAjowdZj.js"
	},
	"/assets/segments-DeVWoLBr.js": {
		"type": "text/javascript; charset=utf-8",
		"etag": "\"471b-dBzPu9OSUgpCygZFaOlkjvXlTEk\"",
		"mtime": "2026-12-03T15:36:28.952Z",
		"size": 18203,
		"path": "../public/assets/segments-DeVWoLBr.js"
	},
	"/assets/senders-kKOQrO8K.js": {
		"type": "text/javascript; charset=utf-8",
		"etag": "\"447a-pBJkv+rxRgNVp2sTIsEs7tfkf48\"",
		"mtime": "2026-12-03T15:36:28.952Z",
		"size": 17530,
		"path": "../public/assets/senders-kKOQrO8K.js"
	},
	"/assets/server-Dy53veAm.js": {
		"type": "text/javascript; charset=utf-8",
		"etag": "\"147-aheZQr1Pxw+C3gRLN4jGJpEWUnQ\"",
		"mtime": "2026-12-03T15:36:28.952Z",
		"size": 327,
		"path": "../public/assets/server-Dy53veAm.js"
	},
	"/assets/shopping-cart-CKolkKYJ.js": {
		"type": "text/javascript; charset=utf-8",
		"etag": "\"119-1hnG4AEnspALJHm+d6J4/EsnyKo\"",
		"mtime": "2026-12-03T15:36:28.952Z",
		"size": 281,
		"path": "../public/assets/shopping-cart-CKolkKYJ.js"
	},
	"/assets/settings-H8rZM1yE.js": {
		"type": "text/javascript; charset=utf-8",
		"etag": "\"1f38-f6ds4yE59OjVzAuaQKVhkAATPi4\"",
		"mtime": "2026-12-03T15:36:28.952Z",
		"size": 7992,
		"path": "../public/assets/settings-H8rZM1yE.js"
	},
	"/assets/sliders-horizontal-BXlXERQj.js": {
		"type": "text/javascript; charset=utf-8",
		"etag": "\"19d-qL4Yiz+cMcdL/4+8dLyFDr9OaEs\"",
		"mtime": "2026-12-03T15:36:28.952Z",
		"size": 413,
		"path": "../public/assets/sliders-horizontal-BXlXERQj.js"
	},
	"/assets/smartphone-JpXszi9H.js": {
		"type": "text/javascript; charset=utf-8",
		"etag": "\"188-9aMsTaUGmBN235DA6PTQUYshuR8\"",
		"mtime": "2026-12-03T15:36:28.952Z",
		"size": 392,
		"path": "../public/assets/smartphone-JpXszi9H.js"
	},
	"/assets/sparkles-C3Jl05MD.js": {
		"type": "text/javascript; charset=utf-8",
		"etag": "\"1e3-cScmcm+wwPq7P4Ga/y+RNhLucKc\"",
		"mtime": "2026-12-03T15:36:28.953Z",
		"size": 483,
		"path": "../public/assets/sparkles-C3Jl05MD.js"
	},
	"/assets/styles-CXN75gAZ.css": {
		"type": "text/css; charset=utf-8",
		"etag": "\"2092e-7UxpinEq/x/X78h2L4MdhHZeD5Q\"",
		"mtime": "2026-12-03T15:36:28.953Z",
		"size": 133422,
		"path": "../public/assets/styles-CXN75gAZ.css"
	},
	"/assets/tag-D91sPR3J.js": {
		"type": "text/javascript; charset=utf-8",
		"etag": "\"13b-csifpiZD4SigPZAALFBHQbS25nQ\"",
		"mtime": "2026-12-03T15:36:28.953Z",
		"size": 315,
		"path": "../public/assets/tag-D91sPR3J.js"
	},
	"/assets/trending-up-V3NfdmaQ.js": {
		"type": "text/javascript; charset=utf-8",
		"etag": "\"a4-efcw1UFnuHLWWDkGx8b5BVSD/9A\"",
		"mtime": "2026-12-03T15:36:28.953Z",
		"size": 164,
		"path": "../public/assets/trending-up-V3NfdmaQ.js"
	},
	"/assets/upload-CVIHeTF1.js": {
		"type": "text/javascript; charset=utf-8",
		"etag": "\"2ea8-RnZryfOmnzGOpESnOtswnDoPzTM\"",
		"mtime": "2026-12-03T15:36:28.953Z",
		"size": 11944,
		"path": "../public/assets/upload-CVIHeTF1.js"
	},
	"/assets/user-bMIVrQmq.js": {
		"type": "text/javascript; charset=utf-8",
		"etag": "\"152-iiQx+4+ZG/N5T//ySw+9n+lID/E\"",
		"mtime": "2026-12-03T15:36:28.953Z",
		"size": 338,
		"path": "../public/assets/user-bMIVrQmq.js"
	},
	"/assets/workflow-qOsnrrwL.js": {
		"type": "text/javascript; charset=utf-8",
		"etag": "\"8af-dMAV8WnaZ/nY3kjC/og6RuCkWzY\"",
		"mtime": "2026-12-03T15:36:28.953Z",
		"size": 2223,
		"path": "../public/assets/workflow-qOsnrrwL.js"
	},
	"/assets/wand-sparkles-DkHTBtsA.js": {
		"type": "text/javascript; charset=utf-8",
		"etag": "\"1f6-tRV22q/tBb+jibZQk9be7L/xXAI\"",
		"mtime": "2026-12-03T15:36:28.953Z",
		"size": 502,
		"path": "../public/assets/wand-sparkles-DkHTBtsA.js"
	},
	"/assets/warmup-CZDnO3EJ.js": {
		"type": "text/javascript; charset=utf-8",
		"etag": "\"aed5-eoku8zkRvHm+qlDaTM1fbnBuEow\"",
		"mtime": "2026-12-03T15:36:28.953Z",
		"size": 44757,
		"path": "../public/assets/warmup-CZDnO3EJ.js"
	},
	"/assets/zap-DdARaIm7.js": {
		"type": "text/javascript; charset=utf-8",
		"etag": "\"fb-AhpJ2OD5lZmpiDykxOl+M7isSZg\"",
		"mtime": "2026-12-03T15:36:28.953Z",
		"size": 251,
		"path": "../public/assets/zap-DdARaIm7.js"
	},
	"/images/hero_campaign_pipeline_1795626460259.jpg": {
		"type": "image/jpeg",
		"etag": "\"81e81-Hg5+V3fI1WQrh7Rc3j7HxuNTAqY\"",
		"mtime": "2026-12-03T15:36:37.567Z",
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
