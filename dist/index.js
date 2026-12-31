//#region src/rt.ts
var e, t;
function n(n) {
	t = n, e = n.react;
}
//#endregion
//#region src/targets.ts
var r = [
	{
		id: "subject",
		label: "Subject",
		tip: "The photo's main subject, whatever it is",
		model: "subject",
		classes: [],
		finding: "Finding the subject",
		nothing: "No clear subject found in this photo."
	},
	{
		id: "sky",
		label: "Sky",
		tip: "The sky, clouds included",
		model: "scene",
		classes: [2],
		finding: "Finding the sky",
		nothing: "No sky found in this photo."
	},
	{
		id: "people",
		label: "People",
		tip: "Every person in the photo",
		model: "scene",
		classes: [12],
		finding: "Finding people",
		nothing: "No people found in this photo."
	},
	{
		id: "water",
		label: "Water",
		tip: "Sea, lakes, rivers, pools and waterfalls",
		model: "scene",
		classes: [
			21,
			26,
			60,
			109,
			113,
			128
		],
		finding: "Finding water",
		nothing: "No water found in this photo."
	},
	{
		id: "mountains",
		label: "Mountains",
		tip: "Mountains and hills",
		model: "scene",
		classes: [16, 68],
		finding: "Finding mountains",
		nothing: "No mountains found in this photo."
	},
	{
		id: "buildings",
		label: "Buildings",
		tip: "Buildings, houses, towers and huts",
		model: "scene",
		classes: [
			1,
			25,
			48,
			79,
			84
		],
		finding: "Finding buildings",
		nothing: "No buildings found in this photo."
	},
	{
		id: "vegetation",
		label: "Vegetation",
		tip: "Trees, grass, plants and flowers",
		model: "scene",
		classes: [
			4,
			9,
			17,
			66,
			72
		],
		finding: "Finding vegetation",
		nothing: "No vegetation found in this photo."
	}
], i = new Map(r.map((e) => [e.id, e])), a = (e) => typeof e == "string" && i.has(e);
function o(e) {
	let t = i.get(e);
	if (!t) throw RangeError(`no target ${e}`);
	return t;
}
r.filter((e) => e.model === "scene");
var s = "subject", c = (e, t, n) => e < t ? t : e > n ? n : e, l = (e, t) => typeof e == "number" && Number.isFinite(e) ? e : t;
function u(e) {
	return {
		target: a(e.target) ? e.target : s,
		edge: Math.round(c(l(e.edge, 0), -100, 100)),
		feather: Math.round(c(l(e.feather, 10), 0, 100))
	};
}
//#endregion
//#region src/detections.ts
var d = "detections", f = 2048, p = 1, m = 2, h = 3, g = 16, ee = g * 4195328;
function _(e) {
	let t = 2166136261;
	for (let n = 0; n < e.length; n++) t ^= e.charCodeAt(n), t = Math.imul(t, 16777619);
	return (t >>> 0).toString(16).padStart(8, "0");
}
function v({ fileRevision: e }) {
	return e?.includes(".") ? e : void 0;
}
function y(e) {
	let t = v(e);
	return `${e.copyOf ?? e.id}|${e.relPath}|${e.fileSize}|${e.rotation ?? 0}${t ? `|${t}` : ""}`;
}
function b(e, t, n) {
	return _(`${e}|${t}|${n}|${f}|1`);
}
var x = .001;
function S(e) {
	let { data: t } = e, n = Math.max(1, Math.round(t.length * x)), r = 0;
	for (let e = 0; e < t.length; e++) if (t[e] >= 128 && ++r >= n) return !0;
	return !1;
}
var C = new TextEncoder(), w = new TextDecoder();
function te(e) {
	let t = e.map((e) => [e.target, e.rev].map((e) => C.encode(e))), n = h;
	e.forEach((e, r) => {
		n += t[r].reduce((e, t) => e + 2 + t.length, 0) + 8 + e.data.length;
	});
	let r = new Uint8Array(n), i = new DataView(r.buffer);
	r[0] = p, i.setUint16(1, e.length, !0);
	let a = h;
	return e.forEach((e, n) => {
		for (let e of t[n]) i.setUint16(a, e.length, !0), r.set(e, a + 2), a += 2 + e.length;
		i.setUint32(a, e.width, !0), i.setUint32(a + 4, e.height, !0), r.set(e.data, a + 8), a += 8 + e.data.length;
	}), r;
}
function ne(e) {
	if (e.length < h || e[0] !== p) return null;
	let t = new DataView(e.buffer, e.byteOffset, e.byteLength), n = t.getUint16(1, !0);
	if (n > g) return null;
	let r = [], i = h;
	for (let o = 0; o < n; o++) {
		let n = [];
		for (let r = 0; r < 2; r++) {
			if (i + 2 > e.length) return null;
			let r = t.getUint16(i, !0);
			if (i + 2 + r > e.length) return null;
			n.push(w.decode(e.subarray(i + 2, i + 2 + r))), i += 2 + r;
		}
		if (i + 8 > e.length) return null;
		let o = t.getUint32(i, !0), s = t.getUint32(i + 4, !0);
		i += 8;
		let c = o * s, l = n[0];
		if (!a(l) || o > 2048 || s > 2048 || i + c > e.length) return null;
		r.push({
			target: l,
			rev: n[1],
			width: o,
			height: s,
			data: e.slice(i, i + c)
		}), i += c;
	}
	return r;
}
async function re(e, t, n) {
	let r = t.writable.getWriter();
	r.write(new Uint8Array(e)).then(() => r.close()).catch(() => void 0);
	let i = t.readable.getReader(), a = [], o = 0;
	for (;;) {
		let { done: e, value: t } = await i.read();
		if (e) break;
		if (o += t.length, o > n) return await i.cancel().catch(() => void 0), null;
		a.push(t);
	}
	let s = new Uint8Array(o), c = 0;
	for (let e of a) s.set(e, c), c += e.length;
	return s;
}
async function ie(e) {
	let t = await re(te(e), new CompressionStream("deflate"), Infinity);
	if (!t) throw RangeError("detections too large to pack");
	let n = new Uint8Array(1 + t.length);
	return n[0] = m, n.set(t, 1), n;
}
async function ae(e) {
	if (e.length < 2 || e[0] !== m) return null;
	try {
		let t = await re(e.subarray(1), new DecompressionStream("deflate"), ee);
		return t && ne(t);
	} catch {
		return null;
	}
}
//#endregion
//#region src/models.ts
var T = {
	scene: {
		url: "https://huggingface.co/srom5/pp-mobileseg-base-ade20k-onnx/resolve/3d2263fef56e6e9ad46292c76df5bde354ff9261/pp-mobileseg-base.onnx",
		sha256: "7ce5e6dd5ca4496bab5b995dc14b6c5218d48f75c0abbb5c90093473614c033f",
		bytes: 24139151,
		name: "Scene model",
		inputSize: 512,
		downloading: "Downloading the scene model"
	},
	subject: {
		url: "https://github.com/danielgatis/rembg/releases/download/v0.0.0/u2netp.onnx",
		sha256: "309c8469258dda742793dce0ebea8e6dd393174f89934733ecc8b14c76f4ddd8",
		bytes: 4574861,
		name: "Subject model",
		inputSize: 320,
		downloading: "Downloading the subject model"
	}
}, E = /* @__PURE__ */ new Map();
function D(e) {
	let n = E.get(e);
	if (!n) {
		let { url: r, sha256: i, bytes: a, name: o } = T[e];
		n = t.network.cachedFile({
			url: r,
			sha256: i,
			bytes: a,
			name: o
		}), E.set(e, n);
	}
	return n;
}
function oe() {
	E.clear();
}
var se = (e) => {
	let t = T[e].bytes / 1e6;
	return `${t < 10 ? t.toFixed(1) : Math.round(t)} MB`;
}, O = 4096, k = null;
function ce() {
	if (k) return k;
	k = /* @__PURE__ */ new Uint8ClampedArray(4097);
	for (let e = 0; e <= O; e++) {
		let t = e / O;
		k[e] = Math.round(255 * (t <= .0031308 ? 12.92 * t : 1.055 * t ** (1 / 2.4) - .055));
	}
	return k;
}
function le(e) {
	let t = ce(), n = e.width * e.height, r = new Uint8ClampedArray(4 * n), i = e.data;
	for (let e = 0; e < n; e++) {
		for (let n = 0; n < 3; n++) {
			let a = i[4 * e + n];
			r[4 * e + n] = t[a > 0 ? a < 1 ? Math.round(a * O) : O : 0];
		}
		r[4 * e + 3] = 255;
	}
	return {
		data: r,
		width: e.width,
		height: e.height
	};
}
//#endregion
//#region src/seg/model-worker.ts?worker&inline
var ue = "(function(){let e=[{id:`subject`,label:`Subject`,tip:`The photo's main subject, whatever it is`,model:`subject`,classes:[],finding:`Finding the subject`,nothing:`No clear subject found in this photo.`},{id:`sky`,label:`Sky`,tip:`The sky, clouds included`,model:`scene`,classes:[2],finding:`Finding the sky`,nothing:`No sky found in this photo.`},{id:`people`,label:`People`,tip:`Every person in the photo`,model:`scene`,classes:[12],finding:`Finding people`,nothing:`No people found in this photo.`},{id:`water`,label:`Water`,tip:`Sea, lakes, rivers, pools and waterfalls`,model:`scene`,classes:[21,26,60,109,113,128],finding:`Finding water`,nothing:`No water found in this photo.`},{id:`mountains`,label:`Mountains`,tip:`Mountains and hills`,model:`scene`,classes:[16,68],finding:`Finding mountains`,nothing:`No mountains found in this photo.`},{id:`buildings`,label:`Buildings`,tip:`Buildings, houses, towers and huts`,model:`scene`,classes:[1,25,48,79,84],finding:`Finding buildings`,nothing:`No buildings found in this photo.`},{id:`vegetation`,label:`Vegetation`,tip:`Trees, grass, plants and flowers`,model:`scene`,classes:[4,9,17,66,72],finding:`Finding vegetation`,nothing:`No vegetation found in this photo.`}];new Map(e.map(e=>[e.id,e]));let t=e.filter(e=>e.model===`scene`),n=1024;function r(e,t){let r=Math.min(1,n/Math.max(e,t));return{width:Math.max(1,Math.round(e*r)),height:Math.max(1,Math.round(t*r))}}function i(e,t,n,r){let i=new Float32Array(n).fill(-1/0);for(let r=0;r<t;r++){let t=r*n;for(let r=0;r<n;r++)e[t+r]>i[r]&&(i[r]=e[t+r])}let a=(t,r)=>{let a=r*n;for(let r=0;r<n;r++){let n=e[a+r]-i[r];n>-20&&(t[r]+=Math.exp(n))}},o=new Float32Array(n);for(let e=0;e<t;e++)a(o,e);return r.map(e=>{let r=new Float32Array(n);for(let n of e)n<t&&a(r,n);for(let e=0;e<n;e++)r[e]=Math.min(1,r[e]/o[e]);return r})}function a(e,t,n,r,i){let a=new Float32Array(r*i),o=t/r,s=n/i;for(let c=0;c<i;c++){let i=Math.min(n-1,Math.max(0,(c+.5)*s-.5)),l=Math.floor(i),u=Math.min(n-1,l+1),d=i-l;for(let n=0;n<r;n++){let i=Math.min(t-1,Math.max(0,(n+.5)*o-.5)),s=Math.floor(i),f=Math.min(t-1,s+1),p=i-s,m=e[l*t+s]*(1-p)+e[l*t+f]*p,h=e[u*t+s]*(1-p)+e[u*t+f]*p;a[c*r+n]=m*(1-d)+h*d}}return a}function o(e,t,n,r){let i=new Float64Array((t+1)*(n+1));for(let r=0;r<n;r++){let n=0;for(let a=0;a<t;a++)n+=e[r*t+a],i[(r+1)*(t+1)+a+1]=i[r*(t+1)+a+1]+n}let a=new Float32Array(t*n);for(let e=0;e<n;e++){let o=Math.max(0,e-r),s=Math.min(n,e+r+1);for(let n=0;n<t;n++){let c=Math.max(0,n-r),l=Math.min(t,n+r+1),u=i[s*(t+1)+l]-i[o*(t+1)+l]-i[s*(t+1)+c]+i[o*(t+1)+c];a[e*t+n]=u/((l-c)*(s-o))}}return a}function s(e,t,n,r,i,a){let s=n*r,[c,l,u]=e,d=(e,t)=>{let n=new Float32Array(s);for(let r=0;r<s;r++)n[r]=e[r]*t[r];return n},f=e=>o(e,n,r,i),p=[f(c),f(l),f(u)],m=f(t),h=[f(d(c,t)),f(d(l,t)),f(d(u,t))],g=f(d(c,c)),_=f(d(c,l)),v=f(d(c,u)),y=f(d(l,l)),b=f(d(l,u)),x=f(d(u,u)),S=[new Float32Array(s),new Float32Array(s),new Float32Array(s)],C=new Float32Array(s);for(let e=0;e<s;e++){let t=h[0][e]-p[0][e]*m[e],n=h[1][e]-p[1][e]*m[e],r=h[2][e]-p[2][e]*m[e],i=g[e]-p[0][e]*p[0][e]+a,o=_[e]-p[0][e]*p[1][e],s=v[e]-p[0][e]*p[2][e],c=y[e]-p[1][e]*p[1][e]+a,l=b[e]-p[1][e]*p[2][e],u=x[e]-p[2][e]*p[2][e]+a,d=c*u-l*l,f=s*l-o*u,w=o*l-s*c,T=i*u-s*s,E=o*s-i*l,D=i*c-o*o,O=i*d+o*f+s*w,k=(d*t+f*n+w*r)/O,A=(f*t+T*n+E*r)/O,j=(w*t+E*n+D*r)/O;S[0][e]=k,S[1][e]=A,S[2][e]=j,C[e]=m[e]-k*p[0][e]-A*p[1][e]-j*p[2][e]}let w=S.map(f),T=f(C),E=new Float32Array(s);for(let e=0;e<s;e++)E[e]=w[0][e]*c[e]+w[1][e]*l[e]+w[2][e]*u[e]+T[e];return E}function c(e,t){let n=[new Float32Array(t),new Float32Array(t),new Float32Array(t)];for(let r=0;r<t;r++)for(let t=0;t<3;t++)n[t][r]=e[4*r+t]/255;return n}function l(e,t,n,r){let i=new Float32Array(t*n);for(let a=0;a<n;a++)for(let n=0;n<t;n++){let o=0;for(let i=Math.max(0,n-r);i<=Math.min(t-1,n+r);i++)o=Math.max(o,e[a*t+i]);i[a*t+n]=o}let a=new Float32Array(t*n);for(let e=0;e<t;e++)for(let o=0;o<n;o++){let s=0;for(let a=Math.max(0,o-r);a<=Math.min(n-1,o+r);a++)s=Math.max(s,i[a*t+e]);a[o*t+e]=s}return a}function u(e,t,r,i){let{width:o,height:l}=i,u=t===o&&r===l?e:a(e,t,r,o,l);return s(c(i.data,o*l),u,o,l,Math.max(1,Math.round(6*Math.max(o,l)/n)),4e-4).map(e=>Math.min(1,Math.max(0,e)))}let d=[.485,.456,.406],f=[.229,.224,.225];function p(e,t,n,r,i=255){let o=r*r,s=new Float32Array(3*o),c=new Float32Array(t*n);for(let l=0;l<3;l++){for(let r=0;r<t*n;r++)c[r]=e[4*r+l]/i;let u=a(c,t,n,r,r);for(let e=0;e<o;e++)s[l*o+e]=(u[e]-d[l])/f[l]}return s}function m(e,t,n,r,i){if(r===t&&i===n)return Uint8ClampedArray.from(e);let o=new Uint8ClampedArray(4*r*i),s=new Float32Array(t*n);for(let c=0;c<4;c++){for(let r=0;r<t*n;r++)s[r]=e[4*r+c];let l=a(s,t,n,r,i);for(let e=0;e<r*i;e++)o[4*e+c]=l[e]}return o}function h(e,t=512){if(e<=t)return[0];let n=Math.ceil((e-t)/(t/2))+1;return Array.from({length:n},(r,i)=>Math.round(i*(e-t)/(n-1)))}function g(e,t,n,r,i){let a=262144,o=new Float32Array(3*a);for(let s=0;s<512;s++){let c=Math.min(n-1,i+s);for(let n=0;n<512;n++){let i=4*(c*t+Math.min(t-1,r+n));for(let t=0;t<3;t++)o[t*a+s*512+n]=(e[i+t]/255-d[t])/f[t]}}return o}let _=e=>Math.max(.05,Math.min(1,(e+1)/64));async function v(e,t,n,o,s){let{width:c,height:u}=r(n,o),d=m(t,n,o,c,u),f=262144,v=await e(p(d,c,u,512)),y=i(v.output,v.planes,f,s),b=y.map(e=>a(e,512,512,c,u));if(c<=512&&u<=512)return{width:c,height:u,shares:b,guide:d};let x=s.map(()=>new Float32Array(c*u)),S=new Float32Array(c*u);for(let t of h(u))for(let n of h(c)){let r=await e(g(d,c,u,n,t)),a=i(r.output,r.planes,f,s);for(let e=0;e<512&&t+e<u;e++){let r=_(Math.min(e,511-e));for(let i=0;i<512&&n+i<c;i++){let o=r*_(Math.min(i,511-i)),l=(t+e)*c+n+i;for(let t=0;t<s.length;t++)x[t][l]+=o*a[t][e*512+i];S[l]+=o}}}return{width:c,height:u,shares:x.map((e,t)=>{let n=a(l(y[t],512,512,12),512,512,c,u);for(let t=0;t<c*u;t++)e[t]=Math.min(e[t]/S[t],n[t]);return e}),guide:d}}function y(e,t){let n=1;for(let r=0;r<t;r++)for(let t=0;t<3;t++)e[4*r+t]>n&&(n=e[4*r+t]);return n}function b(e){let t=1/0,n=-1/0;for(let r=0;r<e.length;r++)e[r]<t&&(t=e[r]),e[r]>n&&(n=e[r]);let r=new Float32Array(e.length),i=n-t;if(!(i>1e-6))return r;for(let n=0;n<e.length;n++)r[n]=(e[n]-t)/i;return r}async function x(e,t,n,i){let{width:o,height:s}=r(n,i),c=m(t,n,i,o,s),l=await e(p(c,o,s,320,y(c,o*s)));return{width:o,height:s,shares:[a(b(Float32Array.from({length:102400},(e,t)=>l.output[t])),320,320,o,s)],guide:c}}var S=class{model;run;kept=[];constructor(e,t){this.model=e,this.run=t}async answer(e){let n=`${e.key}|${e.width}x${e.height}|${e.final?`final`:`preview`}`,r=this.kept.find(e=>e.key===n);if(r)return r.raw;let i=this.model===`scene`?await v(this.run,e.rgba,e.width,e.height,t.map(e=>e.classes)):await x(this.run,e.rgba,e.width,e.height);return this.kept.unshift({key:n,raw:i}),this.kept.length=Math.min(this.kept.length,2),i}async detect(e){let n=await this.answer(e),r=this.model===`scene`?t.findIndex(t=>t.id===e.target):0;if(r<0)throw Error(`the ${this.model} model doesn't find ${e.target}`);let i=u(n.shares[r],n.width,n.height,{data:n.guide,width:n.width,height:n.height}),o=n.width===e.width&&n.height===e.height?i:a(i,n.width,n.height,e.width,e.height),s=new Uint8Array(o.length);for(let e=0;e<o.length;e++)s[e]=Math.round(o[e]*255);return{width:e.width,height:e.height,data:s}}};let C=null,w=(e,t=[])=>postMessage(e,{transfer:t}),T=e=>e instanceof Error?e.message:String(e);async function E(e){let t=await import(\n/* @vite-ignore */\ne.ortUrl);t.env.wasm.wasmPaths=e.wasmBase,t.env.wasm.proxy=!1,t.env.wasm.numThreads=e.threads,t.env.wasm.initTimeout=e.initTimeoutMs;let n=await t.InferenceSession.create(new Uint8Array(e.bytes),{executionProviders:[`wasm`]}),[r]=n.inputNames,[i]=n.outputNames;C=new S(e.model,async e=>{let a=Math.round(Math.sqrt(e.length/3)),o=(await n.run({[r]:new t.Tensor(`float32`,e,[1,3,a,a])}))[i];return{output:o.data,planes:o.dims[1]}})}async function D(e){if(!C)throw Error(`the model isn't loaded`);let t=await C.detect(e);w({kind:`detection`,id:e.id,width:t.width,height:t.height,data:t.data},[t.data.buffer])}onmessage=e=>{let t=e.data;t.kind===`init`?E(t).then(()=>w({kind:`ready`}),e=>w({kind:`error`,message:T(e)})):D(t).catch(e=>w({kind:`error`,id:t.id,message:T(e)}))}})();\n//# sourceMappingURL=model-worker-G9lR0IbJ.js.map", de = typeof self < "u" && self.Blob && new Blob(["(self.URL || self.webkitURL).revokeObjectURL(self.location.href);", ue], { type: "text/javascript;charset=utf-8" });
function fe(e) {
	let t;
	try {
		if (t = de && (self.URL || self.webkitURL).createObjectURL(de), !t) throw "";
		let n = new Worker(t, { name: e?.name });
		return n.addEventListener("error", () => {
			(self.URL || self.webkitURL).revokeObjectURL(t);
		}), n;
	} catch {
		return new Worker("data:text/javascript;charset=utf-8," + encodeURIComponent(ue), { name: e?.name });
	}
}
//#endregion
//#region src/seg/estimator.ts
function pe() {
	return typeof crossOriginIsolated > "u" || !crossOriginIsolated ? 1 : Math.max(1, Math.min(4, (navigator.hardwareConcurrency || 2) - 1));
}
var me = {
	initMs: 6e4,
	runMs: 18e4,
	idleMs: 6e4
}, A = (e) => Error(e), he = class {
	options;
	worker = null;
	starting = null;
	queue = Promise.resolve();
	idle = null;
	next = 1;
	cancelRun = null;
	disposed = !1;
	open;
	times;
	title;
	constructor(e) {
		this.options = e, this.title = `The ${e.model} model`, this.open = e.open ?? (() => new fe({ name: `AI Select ${e.model} model` })), this.times = e.times ?? me;
	}
	async startWith(e) {
		let n = await this.options.loadModel(), r = this.open(), i = t.assetUrl("dist/ort/ort.wasm.min.mjs"), a = {
			kind: "init",
			model: this.options.model,
			ortUrl: i,
			wasmBase: new URL(".", i).href,
			threads: e,
			initTimeoutMs: this.times.initMs,
			bytes: n
		};
		try {
			return await new Promise((e, t) => {
				let i = setTimeout(() => t(A(`${this.title} took too long to load.`)), this.times.initMs + 5e3);
				r.onmessage = ({ data: n }) => {
					clearTimeout(i), n.kind === "ready" ? e() : t(A(`${this.title} wouldn't load: ${n.kind === "error" ? n.message : "no answer"}`));
				}, r.onerror = (e) => {
					clearTimeout(i), t(A(`${this.title}'s worker stopped: ${e.message || "unknown error"}`));
				}, r.postMessage(a, [n]);
			}), r;
		} catch (e) {
			throw r.terminate(), e;
		}
	}
	ready() {
		if (this.worker) return Promise.resolve(this.worker);
		let e = this.options.threads ?? pe();
		return this.starting ??= this.startWith(e).catch((t) => e > 1 ? this.startWith(1) : Promise.reject(t)).then((e) => this.worker = e).finally(() => this.starting = null), this.starting;
	}
	run(e, t) {
		let n = this.next++, r = t.rgba.slice();
		return new Promise((i, a) => {
			let o = setTimeout(() => {
				this.stop(), a(A("The detection took too long and was stopped."));
			}, this.times.runMs);
			this.cancelRun = () => {
				clearTimeout(o), a(A("The detection was stopped."));
			}, e.onmessage = ({ data: e }) => {
				e.kind !== "ready" && e.id === n && (clearTimeout(o), e.kind === "detection" ? i({
					width: e.width,
					height: e.height,
					data: e.data
				}) : a(A(`The detection failed: ${e.message}`)));
			}, e.onerror = (e) => {
				clearTimeout(o), this.stop(), a(A(`${this.title}'s worker stopped: ${e.message || "unknown error"}`));
			};
			let s = {
				kind: "run",
				id: n,
				key: t.key,
				final: t.final,
				target: t.target,
				rgba: r,
				width: t.width,
				height: t.height
			};
			e.postMessage(s, [r.buffer]);
		});
	}
	detect(e) {
		let t = this.queue.then(async () => {
			this.idle && clearTimeout(this.idle);
			try {
				return await this.run(await this.ready(), e);
			} finally {
				this.cancelRun = null, this.disposed || (this.idle = setTimeout(() => this.stop(), this.times.idleMs));
			}
		});
		return this.queue = t.catch(() => void 0), t;
	}
	stop() {
		this.worker?.terminate(), this.worker = null;
	}
	dispose() {
		this.disposed = !0, this.idle && clearTimeout(this.idle), this.cancelRun?.(), this.stop();
	}
}, ge = .015, _e = .01, ve = 3, ye = (e, t, n) => Math.round(Math.min(100, Math.abs(e)) / 100 * ge * Math.max(t, n)), be = (e, t, n) => Math.min(100, Math.max(0, e)) / 100 * _e * Math.max(t, n);
function xe(e, t, n, r, i, a, o, s, c, l) {
	let u = 2 * a + 1, d = i + 2 * a, f = o ? 0 : 255, p = o ? (e, t) => e > t ? e : t : (e, t) => e < t ? e : t;
	for (let t = 0; t < d; t++) s[t] = t < a || t >= a + i ? f : e[n + (t - a) * r];
	for (let e = 0; e < d; e++) c[e] = e % u === 0 ? s[e] : p(c[e - 1], s[e]);
	for (let e = d - 1; e >= 0; e--) l[e] = e === d - 1 || (e + 1) % u === 0 ? s[e] : p(l[e + 1], s[e]);
	for (let e = 0; e < i; e++) t[n + e * r] = p(l[e], c[e + u - 1]);
}
function Se({ width: e, height: t, data: n }, r, i) {
	if (r < 1) return n.slice();
	let a = Math.max(e, t) + 2 * r, o = new Uint8Array(a), s = new Uint8Array(a), c = new Uint8Array(a), l = new Uint8Array(n.length);
	for (let a = 0; a < t; a++) xe(n, l, a * e, 1, e, r, i, o, s, c);
	let u = new Uint8Array(n.length);
	for (let n = 0; n < e; n++) xe(l, u, n, e, t, r, i, o, s, c);
	return u;
}
function Ce(e, t, n, r, i, a) {
	let o = e[n], s = e[n + (i - 1) * r], c = 0;
	for (let t = -a; t <= a; t++) c += t < 0 ? o : t >= i ? s : e[n + t * r];
	let l = 1 / (2 * a + 1);
	for (let u = 0; u < i; u++) {
		t[n + u * r] = c * l;
		let d = u - a, f = u + a + 1;
		c += (f >= i ? s : e[n + f * r]) - (d < 0 ? o : e[n + d * r]);
	}
}
function we(e, t, n, r) {
	let i = new Float32Array(e), a = new Float32Array(e.length);
	for (let e = 0; e < ve; e++) {
		for (let e = 0; e < n; e++) Ce(i, a, e * t, 1, t, r);
		for (let e = 0; e < t; e++) Ce(a, i, e, t, n, r);
	}
	let o = new Uint8Array(e.length);
	for (let e = 0; e < o.length; e++) o[e] = Math.round(i[e] < 0 ? 0 : i[e] > 255 ? 255 : i[e]);
	return o;
}
function Te(e, t) {
	let { width: n, height: r } = e, i = ye(t.edge, n, r), a = t.edge === 0 || i < 1 ? e.data.slice() : Se(e, i, t.edge > 0), o = be(t.feather, n, r);
	return o < .5 ? a : we(a, n, r, Math.round(o));
}
//#endregion
//#region src/shape-worker.ts?worker&inline
var Ee = "(function(){let e=(e,t,n)=>Math.round(Math.min(100,Math.abs(e))/100*.015*Math.max(t,n)),t=(e,t,n)=>Math.min(100,Math.max(0,e))/100*.01*Math.max(t,n);function n(e,t,n,r,i,a,o,s,c,l){let u=2*a+1,d=i+2*a,f=o?0:255,p=o?(e,t)=>e>t?e:t:(e,t)=>e<t?e:t;for(let t=0;t<d;t++)s[t]=t<a||t>=a+i?f:e[n+(t-a)*r];for(let e=0;e<d;e++)c[e]=e%u===0?s[e]:p(c[e-1],s[e]);for(let e=d-1;e>=0;e--)l[e]=e===d-1||(e+1)%u===0?s[e]:p(l[e+1],s[e]);for(let e=0;e<i;e++)t[n+e*r]=p(l[e],c[e+u-1])}function r({width:e,height:t,data:r},i,a){if(i<1)return r.slice();let o=Math.max(e,t)+2*i,s=new Uint8Array(o),c=new Uint8Array(o),l=new Uint8Array(o),u=new Uint8Array(r.length);for(let o=0;o<t;o++)n(r,u,o*e,1,e,i,a,s,c,l);let d=new Uint8Array(r.length);for(let r=0;r<e;r++)n(u,d,r,e,t,i,a,s,c,l);return d}function i(e,t,n,r,i,a){let o=e[n],s=e[n+(i-1)*r],c=0;for(let t=-a;t<=a;t++)c+=t<0?o:t>=i?s:e[n+t*r];let l=1/(2*a+1);for(let u=0;u<i;u++){t[n+u*r]=c*l;let d=u-a,f=u+a+1;c+=(f>=i?s:e[n+f*r])-(d<0?o:e[n+d*r])}}function a(e,t,n,r){let a=new Float32Array(e),o=new Float32Array(e.length);for(let e=0;e<3;e++){for(let e=0;e<n;e++)i(a,o,e*t,1,t,r);for(let e=0;e<t;e++)i(o,a,e,t,n,r)}let s=new Uint8Array(e.length);for(let e=0;e<s.length;e++)s[e]=Math.round(a[e]<0?0:a[e]>255?255:a[e]);return s}function o(n,i){let{width:o,height:s}=n,c=e(i.edge,o,s),l=i.edge===0||c<1?n.data.slice():r(n,c,i.edge>0),u=t(i.feather,o,s);return u<.5?l:a(l,o,s,Math.round(u))}onmessage=({data:e})=>{let{id:t,width:n,height:r,data:i,values:a}=e;try{let e=o({width:n,height:r,data:i},a);postMessage({id:t,coverage:e},{transfer:[e.buffer]})}catch(e){postMessage({id:t,error:e instanceof Error?e.message:String(e)})}}})();\n//# sourceMappingURL=shape-worker-D6q_2TAM.js.map", De = typeof self < "u" && self.Blob && new Blob(["(self.URL || self.webkitURL).revokeObjectURL(self.location.href);", Ee], { type: "text/javascript;charset=utf-8" });
function Oe(e) {
	let t;
	try {
		if (t = De && (self.URL || self.webkitURL).createObjectURL(De), !t) throw "";
		let n = new Worker(t, { name: e?.name });
		return n.addEventListener("error", () => {
			(self.URL || self.webkitURL).revokeObjectURL(t);
		}), n;
	} catch {
		return new Worker("data:text/javascript;charset=utf-8," + encodeURIComponent(Ee), { name: e?.name });
	}
}
//#endregion
//#region src/shape-client.ts
var ke = 1;
function j(e) {
	return e.reason ?? new DOMException("The coverage was stopped.", "AbortError");
}
function Ae(e, t, n) {
	return new Promise((r, i) => {
		queueMicrotask(() => {
			if (n.aborted) return i(j(n));
			try {
				let a = Te(e, t);
				if (n.aborted) return i(j(n));
				r(a);
			} catch (e) {
				i(e);
			}
		});
	});
}
function je(e, t, n) {
	return n.aborted ? Promise.reject(j(n)) : typeof Worker > "u" ? Ae(e, t, n) : new Promise((r, i) => {
		let a;
		try {
			a = new Oe({ name: "AI Select edge" });
		} catch {
			Ae(e, t, n).then(r, i);
			return;
		}
		let o = ke++, s = () => {
			n.removeEventListener("abort", c), a.terminate();
		}, c = () => {
			s(), i(j(n));
		};
		n.addEventListener("abort", c, { once: !0 }), a.onmessage = ({ data: e }) => {
			e.id === o && (s(), "coverage" in e ? r(e.coverage) : i(Error(e.error)));
		}, a.onerror = (e) => {
			e.preventDefault(), s(), i(Error(e.message || "the edge worker failed"));
		};
		let l = e.data.slice(), u = {
			id: o,
			width: e.width,
			height: e.height,
			data: l,
			values: {
				edge: t.edge,
				feather: t.feather
			}
		};
		a.postMessage(u, { transfer: [l.buffer] });
	});
}
//#endregion
//#region src/state.ts
var Me = {
	models: {
		scene: "unknown",
		subject: "unknown"
	},
	progress: {
		scene: 0,
		subject: 0
	},
	finding: [],
	empty: [],
	error: null
}, M = Me, N = /* @__PURE__ */ new Set(), P = () => M;
function F(e) {
	M = {
		...M,
		...typeof e == "function" ? e(M) : e
	};
	for (let e of N) e();
}
function Ne(e) {
	return N.add(e), () => void N.delete(e);
}
var Pe = () => e.useSyncExternalStore(Ne, P), I = (e, t) => F((n) => ({ models: {
	...n.models,
	[e]: t
} })), L = (e, t) => `${e}|${t}`;
function Fe(e, t, n) {
	let r = L(e, t);
	n !== !M.empty.includes(r) && F((e) => ({ empty: n ? e.empty.filter((e) => e !== r) : [...e.empty, r].slice(-64) }));
}
function Ie() {
	M = Me;
	for (let e of N) e();
}
var Le = 8, Re = 16, ze = (e) => new he({
	model: e,
	loadModel: () => D(e).load()
}), R = /* @__PURE__ */ new Map(), z = /* @__PURE__ */ new Map(), B = /* @__PURE__ */ new Map(), V = /* @__PURE__ */ new Map(), Be = /* @__PURE__ */ new WeakMap(), H = /* @__PURE__ */ new Map(), U = /* @__PURE__ */ new Map(), W = /* @__PURE__ */ new Set(), G = /* @__PURE__ */ new Set(), Ve = [];
function K() {
	for (let e of Ve.splice(0)) e();
}
var q = (e) => U.get(e) ?? 0, J = 0, He = (e) => {
	let t = R.get(e);
	return t || (t = ze(e), R.set(e, t)), t;
}, Y = () => t.stores.useDevelopStore.getState().photoId, Ue = () => t.stores.useUIStore.getState().activeModule === "develop", We = (e) => t.stores.useCatalogStore.getState().photos.find((t) => t.id === e);
function Ge(e) {
	let t = z.get(e);
	t ? z.delete(e) : t = {
		kept: /* @__PURE__ */ new Map(),
		loading: null
	}, z.set(e, t);
	for (let e of z.keys()) {
		if (z.size <= Le) break;
		z.delete(e);
	}
	return t;
}
async function Ke(e, n) {
	n.loading ??= (async () => {
		try {
			await H.get(e);
			let r = await t.develop.getPhotoData(d, e);
			for (let e of r && await ae(r) || []) n.kept.has(e.target) || n.kept.set(e.target, {
				detection: e,
				final: !0
			});
		} catch {}
	})(), await n.loading;
}
function qe(e, n) {
	let r = [...n.kept.values()].filter((e) => e.final).map((e) => e.detection);
	if (r.length === 0) return;
	let i = (H.get(e) ?? Promise.resolve()).then(async () => t.develop.putPhotoData(d, await ie(r), e)).catch(() => {});
	H.set(e, i), i.then(() => {
		H.get(e) === i && H.delete(e);
	});
}
async function Je(e) {
	for (; G.has(e) && Y() === e && Ue();) await new Promise((e) => Ve.push(e));
}
async function Ye(e) {
	let n = Y() === e && !G.has(e), r = n ? await t.develop.captureFloatFrame(t.stores.useDevelopStore.getState().params, {
		point: "mask",
		maxEdge: f
	}) : await (async () => {
		let n = await t.catalog.getEditState(e), r = n?.stack[n.currentIndex];
		return r ? t.develop.renderPhotoFloatFrame(e, r.params, {
			point: "mask",
			maxEdge: f,
			...r.paramBag ? { paramBag: r.paramBag } : {}
		}) : null;
	})();
	return !r || n && Y() !== e ? null : {
		pixels: le(r),
		final: r.finalSource !== !1
	};
}
var Xe = (e) => e instanceof Error ? e.message : String(e);
async function Ze(e, n, r, i) {
	let { model: a } = o(n), s = L(e.id, n), c = J;
	F((e) => ({ finding: [...e.finding, s] }));
	try {
		if (await Je(e.id), c !== J) return null;
		let o = q(e.id), s = await Ye(e.id);
		if (!s) return Y() === e.id && W.add(e.id), null;
		let { data: l, width: u, height: d } = s.pixels, f = {
			target: n,
			rev: r,
			...await He(a).detect({
				key: y(e),
				final: s.final,
				target: n,
				rgba: l,
				width: u,
				height: d
			})
		};
		return !s.final && q(e.id) !== o ? (setTimeout(() => t.develop.refreshMaskCoverage("ai"), 0), f) : (i.kept.set(n, {
			detection: f,
			final: s.final
		}), s.final && qe(e.id, i), f);
	} catch (e) {
		return c === J && F({ error: Xe(e) }), null;
	} finally {
		c === J && F((e) => ({ finding: e.finding.filter((e) => e !== s) }));
	}
}
async function Qe(e, t) {
	let { model: n } = o(t), r = b(t, T[n].sha256, y(e)), i = Ge(e.id);
	await Ke(e.id, i);
	let a = i.kept.get(t);
	if (a?.detection.rev === r) return a.detection;
	let s = `${e.id}|${r}`, c = V.get(s);
	if (c) return c;
	if (await D(n).status() !== "ready") return P().models[n] !== "downloading" && I(n, "missing"), null;
	P().models[n] !== "ready" && I(n, "ready");
	let l = Ze(e, t, r, i).finally(() => V.delete(s));
	return V.set(s, l), l;
}
function $e(e, t) {
	return t.aborted ? Promise.resolve(null) : new Promise((n) => {
		let r = () => n(null);
		t.addEventListener("abort", r, { once: !0 }), e.then((e) => {
			t.removeEventListener("abort", r), n(t.aborted ? null : e);
		}, () => n(null));
	});
}
function et(e, t, n) {
	B.delete(e), B.set(e, {
		rev: t,
		bitmap: n
	});
	for (let e of B.keys()) {
		if (B.size <= Re) break;
		B.delete(e);
	}
}
async function tt(e) {
	try {
		let { photoId: t, componentId: n, signal: r } = e;
		if (r.aborted) return null;
		let i = u(e.values), a = We(t);
		if (!a) return null;
		let o = await $e(Qe(a, i.target), r);
		if (!o || r.aborted) return null;
		let s = Be.get(o);
		s === void 0 && (s = S(o), Be.set(o, s)), Fe(t, i.target, s);
		let { width: c, height: l } = o, d = `${t}/${n}`, f = `${o.rev}|${i.edge}|${i.feather}`, p = B.get(d);
		if (p?.rev === f) return {
			width: c,
			height: l,
			data: p.bitmap.data.slice()
		};
		let m = i.edge === 0 && i.feather === 0 ? o.data.slice() : await je(o, i, r);
		return r.aborted ? null : (et(d, f, {
			width: c,
			height: l,
			data: m
		}), {
			width: c,
			height: l,
			data: m.slice()
		});
	} catch {
		return null;
	}
}
function nt() {
	let { useCatalogStore: e, useDevelopStore: n, useUIStore: r } = t.stores, i = n.subscribe((e, n) => {
		if (e.photoId === n.photoId ? e.photoId !== null && e.sourceSize !== n.sourceSize && e.sourceSize.width > 0 && G.delete(e.photoId) : G.clear(), (e.photoId !== n.photoId || e.sourceSize !== n.sourceSize) && K(), e.photoId === null || e.photoId !== n.photoId || e.sourceSize === n.sourceSize) return;
		U.set(e.photoId, q(e.photoId) + 1);
		let r = W.delete(e.photoId), i = z.get(e.photoId);
		for (let [e, t] of i?.kept ?? []) t.final || (i?.kept.delete(e), r = !0);
		if (r) {
			for (let t of B.keys()) t.startsWith(`${e.photoId}/`) && B.delete(t);
			t.develop.refreshMaskCoverage("ai");
		}
	}), a = e.subscribe((e, t) => {
		let n = Y();
		if (n === null || e.photos === t.photos) return;
		let r = e.photos.find((e) => e.id === n), i = t.photos.find((e) => e.id === n);
		r && i && r !== i && v(r) !== v(i) && G.add(n);
	}), o = r.subscribe((e, t) => {
		e.activeModule !== t.activeModule && K();
	});
	return () => {
		i(), a(), o();
	};
}
function rt() {
	J++;
	for (let e of R.values()) e.dispose();
	R.clear(), z.clear(), B.clear(), V.clear(), U.clear(), W.clear(), G.clear(), K();
}
//#endregion
//#region src/actions.ts
async function it(e) {
	if (P().models[e] === "unknown") try {
		let t = await D(e).status();
		P().models[e] === "unknown" && I(e, t);
	} catch {
		I(e, "missing");
	}
}
var X = /* @__PURE__ */ new Set();
async function at(e) {
	if (P().models[e] === "downloading") return;
	let n = new AbortController();
	X.add(n), I(e, "downloading"), F((t) => ({
		progress: {
			...t.progress,
			[e]: 0
		},
		error: null
	}));
	try {
		if (await D(e).download({
			signal: n.signal,
			onProgress: (t, n) => F((r) => ({ progress: {
				...r.progress,
				[e]: n > 0 ? t / n : 0
			} }))
		}), n.signal.aborted) return;
		I(e, "ready"), t.develop.refreshMaskCoverage("ai");
	} catch (t) {
		if (n.signal.aborted) return;
		I(e, "missing"), t instanceof DOMException && t.name === "AbortError" || F({ error: t instanceof Error ? t.message : String(t) });
	} finally {
		X.delete(n);
	}
}
function ot() {
	for (let e of X) e.abort();
	X.clear();
}
//#endregion
//#region src/controls.tsx
var Z = {
	find: "What to select. The subject is found by one model, and the sky and the parts of a scene by another.",
	edge: "Grow (right) or shrink (left) the selection's outline.",
	feather: "Softens the edge of the selection."
}, st = r.map((e) => ({
	value: e.id,
	label: e.label
})), ct = {
	scene: "Downloads the scene model ({size}) once and keeps it. It runs on this computer: your photos are never uploaded.",
	subject: "Downloads the subject model ({size}) once and keeps it. It runs on this computer: your photos are never uploaded."
};
function lt({ values: n, setValues: r, commit: i }) {
	let { Slider: s } = t.components, { Button: c, ProgressBar: l, Row: d, Select: f, Stack: p, Text: m } = t.ui, h = t.i18n.useT(), { target: g, edge: ee, feather: _ } = u(n), v = o(g), y = T[v.model], b = Pe(), x = t.stores.useDevelopStore((e) => e.photoId), S = b.models[v.model], C = x === null ? null : L(x, g), w = C !== null && b.finding.includes(C), te = C !== null && !w && b.empty.includes(C);
	return e.useEffect(() => void it(v.model), [v.model]), /* @__PURE__ */ e.createElement(p, { gap: 6 }, /* @__PURE__ */ e.createElement(f, {
		ariaLabel: h("Find"),
		title: h(`${Z.find} {target}: {detail}.`, {
			target: h(v.label),
			detail: h(v.tip)
		}),
		value: g,
		options: st.map((e) => ({
			...e,
			label: h(e.label)
		})),
		onChange: (e) => {
			a(e) && (r({ target: e }), i("AI Select Find"));
		}
	}), /* @__PURE__ */ e.createElement(p, { gap: 2 }, /* @__PURE__ */ e.createElement(s, {
		title: h(Z.edge),
		label: h("Edge"),
		value: ee,
		min: -100,
		max: 100,
		step: 1,
		defaultValue: 0,
		onChange: (e) => r({ edge: e }),
		onCommit: () => i("AI Select Edge")
	}), /* @__PURE__ */ e.createElement(s, {
		title: h(Z.feather),
		label: h("Feather"),
		value: _,
		min: 0,
		max: 100,
		step: 1,
		defaultValue: 10,
		onChange: (e) => r({ feather: e }),
		onCommit: () => i("AI Select Feather")
	})), S === "missing" && /* @__PURE__ */ e.createElement(c, {
		variant: "primary",
		size: "sm",
		title: h(ct[v.model], { size: se(v.model) }),
		onClick: () => void at(v.model)
	}, h("Download model")), S === "downloading" && /* @__PURE__ */ e.createElement(p, { gap: 4 }, /* @__PURE__ */ e.createElement(m, { tone: "secondary" }, h(y.downloading)), /* @__PURE__ */ e.createElement(l, {
		value: b.progress[v.model],
		label: h(y.downloading)
	})), w && /* @__PURE__ */ e.createElement(p, { gap: 4 }, /* @__PURE__ */ e.createElement(m, { tone: "secondary" }, h(v.finding)), /* @__PURE__ */ e.createElement(l, {
		indeterminate: !0,
		label: h(v.finding)
	})), te && /* @__PURE__ */ e.createElement(m, { tone: "secondary" }, h(v.nothing)), b.error && /* @__PURE__ */ e.createElement(d, {
		gap: 6,
		align: "flex-start"
	}, /* @__PURE__ */ e.createElement("div", { style: { flex: 1 } }, /* @__PURE__ */ e.createElement(m, {
		tone: "secondary",
		selectable: !0
	}, b.error)), /* @__PURE__ */ e.createElement(c, {
		variant: "ghost",
		size: "sm",
		"aria-label": h("Dismiss"),
		onClick: () => F({ error: null })
	}, "✕")));
}
//#endregion
//#region src/index.tsx
var Q = "defaultTarget", ut = { fields: [{
	key: Q,
	label: "A new selection finds",
	type: "select",
	default: s,
	options: r.map((e) => ({
		value: e.id,
		label: e.label
	}))
}] }, $ = null;
function dt() {
	let e = t.settings.get(Q, s);
	return a(e) ? e : s;
}
function ft(e) {
	n(e), e.registerSettings(ut), e.develop.registerMaskComponentKind({
		name: "ai",
		label: "AI Select",
		icon: "◈",
		commitLabel: "AI Select",
		create: () => ({
			target: dt(),
			edge: 0,
			feather: 10
		}),
		Controls: lt,
		coverage: tt
	}), $ = nt();
}
function pt() {
	$?.(), $ = null, ot(), rt(), oe(), Ie(), t?.develop.unregisterMaskComponentKind("ai");
}
//#endregion
export { Q as DEFAULT_TARGET_SETTING, ut as SETTINGS, ft as activate, pt as deactivate };

//# sourceMappingURL=index.js.map