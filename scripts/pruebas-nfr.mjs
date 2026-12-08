import { createHmac, scryptSync, randomBytes } from "node:crypto";
// Uso: con la API corriendo y el mismo JWT_SECRET en el entorno:
//   API_URL=http://127.0.0.1:3000/api JWT_SECRET=... node scripts/pruebas-nfr.mjs
// Firma tokens de prueba con JWT_SECRET y, para los permisos por rol, inicia sesión con un promotor de demostración.
// No crea ni modifica datos de negocio (solo sesiones de inicio de sesión).
const B = (process.env.API_URL ?? "http://127.0.0.1:3000/api").replace(/\/$/, "");
if (!process.env.JWT_SECRET) throw new Error("Define JWT_SECRET (el mismo que usa la API).");
const pct = (a, p) => { const s = [...a].sort((x, y) => x - y); return s[Math.min(s.length - 1, Math.ceil(p / 100 * s.length) - 1)]; };
async function load(path, n, conc, headers = {}) {
  const times = []; let i = 0, codes = {};
  const t0 = performance.now();
  await Promise.all(Array.from({ length: conc }, async () => { while (i++ < n) { const t = performance.now(); const r = await fetch(B + path, { headers }); await r.arrayBuffer(); times.push(performance.now() - t); codes[r.status] = (codes[r.status] || 0) + 1; } }));
  const secs = (performance.now() - t0) / 1000;
  return { path, n, conc, p50: +pct(times, 50).toFixed(1), p95: +pct(times, 95).toFixed(1), max: +Math.max(...times).toFixed(1), rps: Math.round(n / secs), codes };
}
for (let k = 0; k < 50; k++) await fetch(B + "/health");
console.log(JSON.stringify(await load("/health", 2000, 20)));
console.log(JSON.stringify(await load("/customers", 2000, 20)));
const check = async (name, path, init, expect) => { const r = await fetch(B + path, init); const ok = expect(r); console.log(JSON.stringify({ name, status: r.status, ok })); return r; };
const enc = (o) => Buffer.from(JSON.stringify(o)).toString("base64url");
const forged = `${enc({ alg: "HS256", typ: "JWT" })}.${enc({ sub: "x", role: "ADMIN", type: "access", exp: 9999999999 })}.${createHmac("sha256", "otra-clave-cualquiera-de-32-caracteres!!").update("a").digest("base64url")}`;
const none = `${enc({ alg: "none" })}.${enc({ sub: "x", role: "ADMIN", type: "access", exp: 9999999999 })}.`;
const sec = process.env.JWT_SECRET; const sign = (p) => { const h = enc({ alg: "HS256", typ: "JWT" }), b = enc(p); return `${h}.${b}.${createHmac("sha256", sec).update(`${h}.${b}`).digest("base64url")}`; };
const now = Math.floor(Date.now() / 1000);
await check("S1 sin token -> 401", "/customers", {}, (r) => r.status === 401);
await check("S2 token falsificado -> 401", "/customers", { headers: { Authorization: "Bearer " + forged } }, (r) => r.status === 401);
await check("S3 alg none -> 401", "/customers", { headers: { Authorization: "Bearer " + none } }, (r) => r.status === 401);
await check("S4 token vencido -> 401", "/customers", { headers: { Authorization: "Bearer " + sign({ sub: "u", role: "ADMIN", type: "access", exp: now - 5 }) } }, (r) => r.status === 401);
await check("S5 refresh usado como access -> 401", "/customers", { headers: { Authorization: "Bearer " + sign({ sub: "u", type: "refresh", exp: now + 60 }) } }, (r) => r.status === 401);
// La API busca al usuario en la base en cada petición: un token bien firmado de un usuario inexistente se rechaza con 401.
await check("S5b token firmado de usuario inexistente -> 401", "/customers", { headers: { Authorization: "Bearer " + sign({ sub: "no-existe", role: "ADMIN", type: "access", exp: now + 60 }) } }, (r) => r.status === 401);
// Para probar los permisos por rol hace falta un promotor real (datos de demostración: npm run db:seed:demo).
const promLogin = await fetch(B + "/auth/login", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ username: process.env.PROMOTER_USERNAME ?? "promotor1", password: process.env.DEMO_PASSWORD ?? "FiveStick-2026" }) });
if (promLogin.status !== 201) throw new Error(`No se pudo iniciar sesión como promotor (${promLogin.status}). Carga los datos de demostración o define PROMOTER_USERNAME y DEMO_PASSWORD.`);
const prom = { Authorization: "Bearer " + (await promLogin.json()).accessToken };
await check("S6 promotor a reportes -> 403", "/reports/sales", { headers: prom }, (r) => r.status === 403);
await check("S7 promotor a usuarios -> 403", "/auth/users", { headers: prom }, (r) => r.status === 403);
await check("S8 promotor crea producto -> 403", "/products", { method: "POST", headers: { ...prom, "Content-Type": "application/json" }, body: "{}" }, (r) => r.status === 403);
await check("S9 promotor ajusta stock -> 403", "/products/x/stock", { method: "PUT", headers: { ...prom, "Content-Type": "application/json" }, body: "{}" }, (r) => r.status === 403);
await check("S10 promotor pedidos de compra -> 403", "/purchase-orders", { headers: prom }, (r) => r.status === 403);
await check("S11 promotor consulta cobranzas (HU-V09 es de Administrador) -> 403 esperado", "/payments", { headers: prom }, (r) => r.status === 403);
const h = await fetch(B + "/health"); console.log(JSON.stringify({ name: "S12 cabeceras", nosniff: h.headers.get("x-content-type-options"), xfo: h.headers.get("x-frame-options"), referrer: h.headers.get("referrer-policy"), hsts: h.headers.get("strict-transport-security"), poweredBy: h.headers.get("x-powered-by") }));
const c = await fetch(B + "/health", { headers: { Origin: "https://malicioso.example" } }); console.log(JSON.stringify({ name: "S13 CORS origen ajeno", acao: c.headers.get("access-control-allow-origin") }));
const d = await fetch(B + "/docs"); console.log(JSON.stringify({ name: "S14 Swagger expuesto", status: d.status }));
const big = await fetch(B + "/auth/login", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ username: "a", password: "x".repeat(200000) }) }); console.log(JSON.stringify({ name: "S15 cuerpo 200KB en login", status: big.status }));
let codes = {}; for (let k = 0; k < 30; k++) { const r = await fetch(B + "/auth/login", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ username: "admin", password: "incorrecta" + k }) }); codes[r.status] = (codes[r.status] || 0) + 1; } console.log(JSON.stringify({ name: "S16 30 logins seguidos (bloqueo/limite)", codes }));
const t = []; for (let k = 0; k < 20; k++) { const s = randomBytes(16).toString("hex"); const a = performance.now(); scryptSync("contraseña-de-prueba-12", s, 64); t.push(performance.now() - a); } console.log(JSON.stringify({ name: "scrypt verificación (ms)", p50: +pct(t, 50).toFixed(1), p95: +pct(t, 95).toFixed(1) }));
