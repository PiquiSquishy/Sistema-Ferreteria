/**
 * Datos de demostración para desarrollo y pruebas (no usar en producción).
 * Crea usuarios, clientes, proveedores, productos, compras, recepciones, pedidos, ventas,
 * cobranzas, notas de venta y ajustes, repartidos entre el 1 de octubre y hoy.
 * Usa los mismos métodos de BusinessService que la API, así que se aplican todas las reglas
 * (stock sin negativos, movimientos, saldos). Es idempotente: si ya existen los datos, no hace nada.
 *
 *   npm run db:seed:demo -w @ferreteria/api
 */
import "dotenv/config";
import "reflect-metadata";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../src/generated/prisma/client.js";
import { BusinessService } from "../src/business/business.service.js";
import { hashPassword, type Principal } from "../src/auth/auth.js";

if (process.env.NODE_ENV === "production") throw new Error("El seed de demostración no se ejecuta en producción.");
const url = process.env.DATABASE_URL;
if (!url) throw new Error("Define DATABASE_URL antes de ejecutar el seed.");
const DEMO_PASSWORD = process.env.DEMO_PASSWORD ?? "FiveStick-2026";
const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: url }) });
const business = new BusinessService(prisma as never);

// Generador pseudoaleatorio con semilla fija: los datos salen iguales en cada instalación.
let seed = 20261205;
const rand = () => { seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const pick = <T>(list: T[]) => list[Math.floor(rand() * list.length)]!;
const between = (min: number, max: number) => min + Math.floor(rand() * (max - min + 1));

const START = new Date("2026-10-01T12:00:00Z");
const TODAY = new Date(); TODAY.setUTCHours(12, 0, 0, 0);
const DAYS = Math.max(1, Math.round((TODAY.getTime() - START.getTime()) / 86_400_000));
/** Fecha del día `day` desde el 1 de octubre, en horario de atención de Bolivia (08:30–18:30, UTC−4). */
const dayAt = (day: number) => { const d = new Date(START.getTime() + day * 86_400_000); d.setUTCHours(12 + between(0, 9), between(0, 59), between(0, 59), 0); return d; };

/** Reloj que solo avanza: mantiene en orden cronológico los saldos del libro de movimientos. */
let cursor = new Date(START);
const tick = (day: number) => {
  const dayStart = new Date(START.getTime() + day * 86_400_000); dayStart.setUTCHours(12, 30, 0, 0);
  cursor = cursor < dayStart ? new Date(dayStart.getTime() + between(0, 40) * 60_000) : new Date(cursor.getTime() + between(8, 50) * 60_000);
  return new Date(cursor);
};

/** Mueve a `when` todo lo que la operación anterior creó (desde `since`). */
async function backdate(since: Date, when: Date) {
  await prisma.stockMovement.updateMany({ where: { createdAt: { gte: since } }, data: { createdAt: when } });
  await prisma.payment.updateMany({ where: { paidAt: { gte: since } }, data: { paidAt: when } });
  await prisma.sale.updateMany({ where: { createdAt: { gte: since } }, data: { createdAt: when } });
  await prisma.salesNote.updateMany({ where: { createdAt: { gte: since } }, data: { createdAt: when } });
  await prisma.customerOrder.updateMany({ where: { createdAt: { gte: since } }, data: { createdAt: when } });
  await prisma.purchaseOrder.updateMany({ where: { createdAt: { gte: since } }, data: { createdAt: when } });
  await prisma.goodsReceipt.updateMany({ where: { receivedAt: { gte: since } }, data: { receivedAt: when } });
  await prisma.product.updateMany({ where: { createdAt: { gte: since } }, data: { createdAt: when } });
}
async function at<T>(when: Date, op: () => Promise<T>) {
  const since = new Date(Date.now() - 1000);
  const result = await op();
  await backdate(since, when);
  return result;
}

const USERS = [
  { username: "gerente", displayName: "Lucía Fernández", role: "ADMIN" },
  { username: "encargado", displayName: "Jorge Vaca", role: "CLERK" },
  { username: "promotor1", displayName: "Carlos Méndez", role: "PROMOTER" },
  { username: "promotor2", displayName: "Ana Rojas", role: "PROMOTER" },
] as const;

const SUPPLIERS = [
  ["Distribuidora Ferretera del Oriente S.R.L.", "33445566", "Av. Cristo Redentor km 4, Santa Cruz", "301122017"],
  ["Aceros y Clavos Mamoré", "34621890", "Calle Nicolás Suárez 210, Trinidad", "402233015"],
  ["Pinturas del Valle S.A.", "44558899", "Av. Blanco Galindo km 6, Cochabamba", "503344012"],
  ["Eléctrica Beni", "34627711", "Av. 6 de Agosto 455, Trinidad", "604455019"],
  ["Plásticos y Tuberías Chiquitanas", "33557788", "Parque Industrial PI-12, Santa Cruz", "705566013"],
] as const;

// sku, nombre, precio, costo, mínimo, stock inicial, proveedor (índice)
const PRODUCTS: [string, string, number, number, number, number, number][] = [
  ["HER-001", "Martillo de carpintero 16 oz", 65, 42, 5, 12, 0], ["HER-002", "Destornillador plano 6\"", 18, 10.5, 8, 30, 0],
  ["HER-003", "Destornillador estrella PH2", 18, 10.5, 8, 30, 0], ["HER-004", "Alicate universal 8\"", 55, 34, 5, 10, 0],
  ["HER-005", "Llave ajustable 10\"", 70, 45, 4, 8, 0], ["HER-006", "Wincha métrica 5 m", 35, 21, 6, 20, 0],
  ["HER-007", "Serrucho 20\"", 85, 55, 3, 6, 0], ["HER-008", "Nivel de burbuja 24\"", 60, 38, 3, 5, 0],
  ["CLA-001", "Clavos de 2\" (kg)", 22, 14, 20, 60, 1], ["CLA-002", "Clavos de 3\" (kg)", 22, 14, 20, 60, 1],
  ["CLA-003", "Tornillo autorroscante 1\" (caja 100)", 28, 17, 10, 25, 1], ["CLA-004", "Alambre de amarre N.º 16 (kg)", 20, 13, 15, 40, 1],
  ["CLA-005", "Malla olímpica 1,5 m (rollo 10 m)", 420, 330, 2, 4, 1], ["CLA-006", "Fierro corrugado 3/8\" (barra 12 m)", 68, 54, 30, 80, 1],
  ["PIN-001", "Pintura látex blanca (galón)", 95, 64, 6, 18, 2], ["PIN-002", "Pintura látex marfil (galón)", 95, 64, 4, 10, 2],
  ["PIN-003", "Esmalte sintético negro (litro)", 48, 31, 5, 12, 2], ["PIN-004", "Thinner (litro)", 25, 15, 10, 24, 2],
  ["PIN-005", "Rodillo de 9\" con bandeja", 45, 27, 5, 10, 2], ["PIN-006", "Brocha de 3\"", 20, 11, 8, 20, 2],
  ["ELE-001", "Cable THW N.º 12 (rollo 100 m)", 520, 410, 2, 5, 3], ["ELE-002", "Foco LED 12 W", 22, 12, 15, 50, 3],
  ["ELE-003", "Tomacorriente doble", 25, 14, 10, 30, 3], ["ELE-004", "Interruptor simple", 18, 10, 10, 30, 3],
  ["ELE-005", "Cinta aislante 20 m", 10, 5.5, 20, 60, 3], ["ELE-006", "Breaker 2x20 A", 85, 58, 4, 8, 3],
  ["PLO-001", "Tubo PVC 1/2\" (barra 6 m)", 32, 21, 15, 40, 4], ["PLO-002", "Codo PVC 1/2\"", 4, 2.2, 40, 150, 4],
  ["PLO-003", "Llave de paso 1/2\"", 38, 24, 6, 15, 4], ["PLO-004", "Pegamento PVC 1/4 litro", 30, 19, 8, 20, 4],
  ["PLO-005", "Tanque de agua 1000 L", 980, 790, 1, 2, 4], ["CEM-001", "Cemento portland (bolsa 50 kg)", 62, 53, 40, 100, 1],
];

const CUSTOMERS = [
  ["Constructora Mojos S.R.L.", "34625501", "Av. Ganadera 820, Trinidad", "1023345016"], ["María Elena Suárez", "71122334", "Calle La Paz 145, Trinidad", ""],
  ["Roberto Áñez Moreno", "72233445", "Barrio Pompeya, calle 4 n.º 32", ""], ["Taller Eléctrico Moxos", "73344556", "Av. Bolívar 610, Trinidad", "2034456011"],
  ["Hotel Río Mamoré", "34621234", "Av. 18 de Noviembre 300, Trinidad", "3045567014"], ["Carmen Rosa Ojopi", "74455667", "Zona Fátima, calle Cochabamba 77", ""],
  ["Inmobiliaria Las Palmeras", "34628890", "Av. Panamericana 1500, Trinidad", "4056678015"], ["Luis Fernando Coímbra", "75566778", "Barrio Nueva Trinidad, mz. 12", ""],
  ["Colegio San Francisco", "34623456", "Calle Sucre 50, Trinidad", "5067789018"], ["José Luis Paz Rivero", "76677889", "Barrio Villa Vecinal, calle 9", ""],
  ["Gabriela Melgar Justiniano", "77788990", "Calle Santa Cruz 233, Trinidad", ""], ["Pinturería y Decoración Trinidad", "34626677", "Av. Cipriano Barace 410", "6078890012"],
  ["Ramiro Saucedo Vargas", "78899001", "Barrio El Carmen, calle 3", ""], ["Cooperativa Agropecuaria del Beni", "34624455", "Carretera a Varador km 2", "7089901019"],
  ["Patricia Antelo Rojas", "79900112", "Calle Joaquín de Sierra 98", ""],
] as const;

const ADJUSTMENTS = [["PIN-001", -1, "Galón dañado en el depósito", 20], ["PLO-002", 5, "Diferencia a favor en el conteo físico", 40], ["ELE-002", -2, "Focos defectuosos devueltos al proveedor", 55]] as const;

async function main() {
  if (await prisma.product.findUnique({ where: { sku: "HER-001" } })) {
    console.log("Los datos de demostración ya existen. No se hizo ningún cambio.");
    return;
  }

  // Usuarios
  const users: Record<string, Principal> = {};
  for (const u of USERS) {
    const row = await prisma.user.upsert({ where: { username: u.username }, create: { ...u, passwordHash: hashPassword(DEMO_PASSWORD) }, update: {} });
    users[u.username] = { id: row.id, username: row.username, displayName: row.displayName, role: row.role };
  }
  const admin = users.gerente!, clerk = users.encargado!, sellers = [users.promotor1!, users.promotor2!, clerk];

  // Proveedores, productos (stock inicial al 1 de octubre) y clientes
  const suppliers: { id: string }[] = [];
  for (const [name, phone, address, taxId] of SUPPLIERS) suppliers.push(await business.createSupplier({ name, phone, address, taxId }));
  const products: { id: string; sku: string; supplier: number; min: number }[] = [];
  for (const [sku, name, unitPrice, unitCost, lowStockAt, stock, supplier] of PRODUCTS) {
    const p = await at(dayAt(0), () => business.createProduct({ sku, name, unitPrice, unitCost, lowStockAt, stock }, clerk));
    products.push({ id: p.id, sku, supplier, min: lowStockAt });
  }
  const customers: { id: string }[] = [];
  for (const [name, phone, address, taxId] of CUSTOMERS) customers.push(await prisma.customer.create({ data: { name, phone, address, taxId: taxId || null } }));

  const stockOf = async (id: string) => (await prisma.product.findUniqueOrThrow({ where: { id }, select: { stock: true } })).stock;
  const counts = { sales: 0, credit: 0, payments: 0, orders: 0, purchases: 0, receipts: 0, adjustments: 0 };

  /** Compra a cada proveedor lo que esté cerca del mínimo; a veces llega incompleta. */
  async function restock(day: number, receive: boolean) {
    for (let s = 0; s < suppliers.length; s++) {
      const items: { productId: string; quantity: number }[] = [];
      for (const p of products.filter((x) => x.supplier === s)) {
        const stock = await stockOf(p.id);
        if (stock <= p.min * 2) items.push({ productId: p.id, quantity: p.min * 3 });
      }
      if (!items.length) continue;
      const order = await at(dayAt(Math.max(0, day - 3)), () => business.createPurchaseOrder({ supplierId: suppliers[s]!.id, items, notes: "Reposición de stock" }));
      counts.purchases++;
      if (!receive) continue;
      const partial = rand() < 0.25;
      const received = items.map((item, i) => ({ ...item, quantity: partial && i === 0 ? Math.max(1, Math.floor(item.quantity / 2)) : item.quantity }));
      const total = received.reduce((sum, item) => sum + item.quantity * Number(PRODUCTS.find((x) => products.find((p) => p.id === item.productId)!.sku === x[0])![3]), 0);
      const receivedAt = tick(day);
      await at(receivedAt, () => business.createReceipt({
        supplierId: suppliers[s]!.id, orderId: order.id, items: received,
        observation: partial ? "Llegó incompleto; el proveedor enviará el saldo en el próximo despacho." : undefined,
        document: { number: `F-${String(s + 1).padStart(2, "0")}-${String(1000 + counts.receipts)}`, documentDate: receivedAt.toISOString(), total: total.toFixed(2) },
      }, clerk));
      counts.receipts++;
    }
  }

  async function sell(day: number, viaOrder: boolean) {
    const seller = pick(sellers);
    const customer = pick(customers);
    const items: { productId: string; quantity: number }[] = [];
    for (let i = 0; i < between(1, 4); i++) {
      const p = pick(products);
      const stock = await stockOf(p.id);
      const quantity = Math.min(stock, p.sku.startsWith("CLA") || p.sku.startsWith("CEM") || p.sku === "PLO-002" ? between(2, 10) : between(1, 3));
      if (quantity > 0 && !items.some((x) => x.productId === p.id)) items.push({ productId: p.id, quantity });
    }
    if (!items.length) return;
    const credit = rand() < 0.3;
    let orderId: string | undefined;
    if (viaOrder) {
      const order = await at(tick(day), () => business.createOrder({ customerId: customer.id, items, notes: "Pedido por teléfono" }));
      orderId = order.id; counts.orders++;
    }
    const when = tick(day);
    const sale = await at(when, () => business.createSale({ customerId: customer.id, orderId, items: orderId ? undefined : items, paymentMethod: credit ? "CREDIT" : "CASH", dueDate: credit ? new Date(Date.now() + 30 * 86_400_000).toISOString() : undefined }, seller));
    counts.sales++;
    if (credit) {
      counts.credit++;
      const due = new Date(when.getTime() + between(15, 30) * 86_400_000);
      await prisma.sale.update({ where: { id: sale.id }, data: { dueDate: due } });
      // Cobranzas: algunas pagadas por completo, otras parciales y otras sin pagos.
      const r = rand();
      const total = Number(sale.total);
      const plan = r < 0.4 ? [total] : r < 0.75 ? [Math.round(total * 0.5 * 100) / 100] : [];
      for (const amount of plan) {
        const payDay = Math.min(DAYS - 1, day + between(5, 20));
        if (payDay <= day) continue;
        await at(dayAt(payDay), () => business.createPayment(sale.id, { amount: amount.toFixed(2), method: pick(["CASH", "TRANSFER"]), paidAt: dayAt(payDay).toISOString() }, pick(sellers)));
        counts.payments++;
      }
    }
    if (rand() < 0.7) {
      await at(when, () => business.createSalesNote(sale.id, { signed: false }));
      if (rand() < 0.85) await at(when, () => business.createSalesNote(sale.id, { signed: true }));
    }
  }

  // Línea de tiempo: ventas casi todos los días hábiles, compras cada dos semanas.
  for (let day = 1; day < DAYS; day++) {
    const weekday = new Date(START.getTime() + day * 86_400_000).getUTCDay();
    if (weekday === 0) continue;
    if (weekday === 1 && Math.floor(day / 7) % 2 === 0) await restock(day, true);
    for (const [sku, quantity, reason, adjustDay] of ADJUSTMENTS) {
      if (adjustDay !== day) continue;
      const p = products.find((x) => x.sku === sku)!;
      if (quantity < 0 && await stockOf(p.id) < -quantity) continue;
      await at(tick(day), () => business.adjustInventory(p.id, { quantity, reason }, admin));
      counts.adjustments++;
    }
    const salesToday = weekday === 6 ? between(0, 2) : between(0, 3);
    for (let i = 0; i < salesToday; i++) await sell(day, rand() < 0.2);
  }
  // Un pedido de compra reciente aún sin recibir y pedidos de clientes abiertos.
  await restock(DAYS - 2, false);
  for (let i = 0; i < 3; i++) {
    const p = pick(products); const stock = await stockOf(p.id);
    if (stock > 0) { await at(dayAt(DAYS - 1 - i), () => business.createOrder({ customerId: pick(customers).id, items: [{ productId: p.id, quantity: Math.min(stock, 2) }], notes: "Pendiente de confirmar" })); counts.orders++; }
  }

  const low = (await business.inventoryReport()).lowStock;
  console.log("Datos de demostración creados:");
  console.log(`  ${USERS.length} usuarios · ${suppliers.length} proveedores · ${products.length} productos · ${customers.length} clientes`);
  console.log(`  ${counts.sales} ventas (${counts.credit} a crédito) · ${counts.payments} cobranzas · ${counts.orders} pedidos de clientes`);
  console.log(`  ${counts.purchases} pedidos de compra · ${counts.receipts} recepciones · ${counts.adjustments} ajustes · ${low} productos con stock bajo`);
  console.log(`  Usuarios: ${USERS.map((u) => u.username).join(", ")} · contraseña: ${DEMO_PASSWORD}`);
}

try { await main(); } finally { await prisma.$disconnect(); }
