// Prueba funcional de los flujos principales contra una API con base de datos y datos de demostración.
// Uso: API_URL=http://127.0.0.1:3100/api DEMO_PASSWORD=FiveStick-2026 node scripts/prueba-flujos.mjs
// Crea una venta a crédito, un pago, una nota de venta, un pedido de compra y una recepción de prueba.
const API = (process.env.API_URL ?? "http://127.0.0.1:3000/api").replace(/\/$/, "");
const PASSWORD = process.env.DEMO_PASSWORD ?? "FiveStick-2026";
let ok = 0, failed = 0;

async function call(method, path, token, body) {
  const response = await fetch(`${API}${path}`, { method, headers: { "Content-Type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}) }, body: body === undefined ? undefined : JSON.stringify(body) });
  const data = await response.json().catch(() => null);
  return { status: response.status, data };
}
function check(name, condition, detail = "") {
  if (condition) { ok++; console.log(`  ✓ ${name}`); } else { failed++; console.log(`  ✗ ${name} ${detail}`); }
}
async function login(username) {
  const r = await call("POST", "/auth/login", null, { username, password: PASSWORD });
  if (r.status !== 201) throw new Error(`No se pudo iniciar sesión como ${username}: ${r.status} ${JSON.stringify(r.data)}`);
  return r.data.accessToken;
}

const health = await call("GET", "/health");
check("health verifica la base de datos", health.status === 200 && health.data?.database === "ok", JSON.stringify(health.data));

const admin = await login("gerente"), clerk = await login("encargado"), promoter = await login("promotor1");

console.log("Permisos por rol");
check("Promotor no consulta cobranzas (HU-V09)", (await call("GET", "/payments", promoter)).status === 403);
check("Promotor no ve reportes", (await call("GET", "/reports/sales", promoter)).status === 403);
check("Promotor no crea productos", (await call("POST", "/products", promoter, {})).status === 403);
const mine = await call("GET", "/sales", promoter);
const me = (await call("GET", "/auth/me", promoter)).data;
check("Promotor solo ve sus ventas (HU-V10)", mine.status === 200 && mine.data.every((s) => s.responsible.id === me.id), `${mine.data?.length} ventas`);
const all = await call("GET", "/sales", admin);
check("Administrador ve todas las ventas", all.data.length > mine.data.length, `${all.data.length} vs ${mine.data.length}`);
check("Promotor ve ventas pendientes para cobrar (HU-V08)", (await call("GET", "/sales/pending", promoter)).status === 200);

console.log("Venta a crédito, cobranza y nota");
const products = (await call("GET", "/products", promoter)).data;
const customers = (await call("GET", "/customers", promoter)).data;
const product = products.find((p) => p.stock >= 2);
const due = new Date(Date.now() + 15 * 86_400_000).toISOString().slice(0, 10);
const sale = await call("POST", "/sales", promoter, { customerId: customers[0].id, paymentMethod: "CREDIT", dueDate: due, items: [{ productId: product.id, quantity: 2 }] });
check("registra venta a crédito con total del servidor (HU-V04, HU-V07)", sale.status === 201 && Number(sale.data.total) === Number(product.unitPrice) * 2, JSON.stringify(sale.data));
const after = (await call("GET", "/products", promoter)).data.find((p) => p.id === product.id);
check("descuenta stock (HU-V12)", after.stock === product.stock - 2);
const total = Number(sale.data.total);
check("rechaza pago mayor al saldo", (await call("POST", `/sales/${sale.data.id}/payments`, promoter, { amount: (total + 1).toFixed(2) })).status === 409);
const half = Math.floor(total / 2 * 100) / 100;
const pay = await call("POST", `/sales/${sale.data.id}/payments`, clerk, { amount: half.toFixed(2), method: "TRANSFER" });
check("registra pago parcial y recalcula saldo", pay.status === 201 && Math.abs(pay.data.balance - (total - half)) < 0.001, JSON.stringify(pay.data));
const payments = (await call("GET", `/payments?customerId=${customers[0].id}`, admin)).data;
check("el pago guarda quién lo registró", payments.some((p) => p.registeredBy?.displayName === "Jorge Vaca"));
check("emite nota de venta", (await call("POST", `/sales/${sale.data.id}/note`, promoter, { signed: false })).status === 201);
check("marca la nota como firmada", (await call("POST", `/sales/${sale.data.id}/note`, promoter, { signed: true })).status === 201);
check("una nota firmada no se puede desfirmar (HU-V06)", (await call("POST", `/sales/${sale.data.id}/note`, promoter, { signed: false })).status === 409);
check("no vende más que el stock", (await call("POST", "/sales", promoter, { customerId: customers[0].id, paymentMethod: "CASH", items: [{ productId: product.id, quantity: 100000 }] })).status === 409);

console.log("Compras");
const suppliers = (await call("GET", "/suppliers", clerk)).data;
check("pedido de compra con proveedor inexistente da 404", (await call("POST", "/purchase-orders", admin, { supplierId: "no-existe", items: [{ productId: product.id, quantity: 1 }] })).status === 404);
const po = await call("POST", "/purchase-orders", admin, { supplierId: suppliers[0].id, items: [{ productId: product.id, quantity: 10, unitCost: "12.40" }] });
check("crea pedido de compra con costo por línea (HU-C02)", po.status === 201 && Number(po.data.items[0].unitCost) === 12.4, JSON.stringify(po.data?.items));
const receipt = await call("POST", "/receipts", clerk, { supplierId: suppliers[0].id, orderId: po.data.id, items: [{ productId: product.id, quantity: 6 }], observation: "Faltan 4" });
check("recepción parcial registra la diferencia (HU-C03, HU-C04)", receipt.status === 201 && receipt.data.items[0].quantityDiff === -4);
const orders = (await call("GET", "/purchase-orders", admin)).data;
check("el pedido queda como recibido parcial", orders.find((o) => o.id === po.data.id)?.status === "PARTIAL");
const docNumber = `PRUEBA-${Date.now()}`;
check("asocia documento de compra (HU-C05)", (await call("POST", `/receipts/${receipt.data.id}/document`, clerk, { number: docNumber, documentDate: new Date().toISOString(), total: "74.40" })).status === 201);

console.log("Reportes");
const report = await call("GET", "/reports/sales", admin);
check("reporte de ventas con cobrado y pendiente (HU-V11)", report.status === 200 && Math.abs(report.data.total - report.data.collected - report.data.pending) < 0.01);
const inventory = await call("GET", "/reports/inventory", admin);
check("reporte de inventario con stock bajo y valor (HU-C08)", inventory.status === 200 && typeof inventory.data.stockValue === "number");

console.log("Seguridad");
let last = 0;
for (let i = 0; i < 6; i++) last = (await call("POST", "/auth/login", null, { username: "promotor2", password: "incorrecta-123456" })).status;
check("bloquea tras 5 intentos fallidos con 429 (RNF-10)", last === 429, `último estado ${last}`);
const headers = await fetch(`${API}/health`);
check("no expone X-Powered-By", !headers.headers.get("x-powered-by"));

console.log(`\n${ok} correctas, ${failed} fallidas`);
process.exit(failed ? 1 : 0);
