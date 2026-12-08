import { BadRequestException, ConflictException, Injectable, NotFoundException } from "@nestjs/common";
import { Prisma } from "../generated/prisma/client.js";
import { PrismaService } from "../prisma/prisma.service.js";
import type { Principal } from "../auth/auth.js";

type Row = Record<string, unknown>;
type Line = { productId: string; quantity: number };
const Decimal = Prisma.Decimal;
type Dec = Prisma.Decimal;
const ZERO = new Decimal(0);

/** Importe con hasta dos decimales, como Decimal para no perder precisión en saldos. */
export const money = (value: unknown, label = "importe") => {
  const raw = typeof value === "number" ? String(value) : typeof value === "string" ? value.trim() : "";
  if (!/^\d+(\.\d{1,2})?$/.test(raw)) throw new BadRequestException(`${label}: ingresa un valor válido con hasta dos decimales.`);
  return new Decimal(raw);
};
const qty = (value: unknown, label = "cantidad", min = 1) => {
  const n = Number(value);
  if (!Number.isInteger(n) || n < min) throw new BadRequestException(`${label}: debe ser un entero ${min === 0 ? "igual o mayor que cero" : "mayor que cero"}.`);
  return n;
};
const text = (value: unknown, label: string, max = 240) => {
  if (typeof value !== "string" || !value.trim() || value.trim().length > max) throw new BadRequestException(`${label} es obligatorio y admite hasta ${max} caracteres.`);
  return value.trim();
};
const optionalText = (value: unknown, max = 500) => typeof value === "string" && value.trim() ? value.trim().slice(0, max) : null;
const dateValue = (value: unknown, label: string, optional = false) => {
  if (!value && optional) return null;
  const date = new Date(String(value));
  if (!value || Number.isNaN(date.getTime())) throw new BadRequestException(`${label} debe ser una fecha válida.`);
  return date;
};
const endOfDay = (value: string) => { const date = dateValue(value, "Hasta")!; date.setUTCHours(23, 59, 59, 999); return date; };
const dateRange = (from?: string, to?: string) => from || to ? { ...(from ? { gte: dateValue(from, "Desde")! } : {}), ...(to ? { lte: endOfDay(to) } : {}) } : undefined;
const sum = (values: (Dec | number | string)[]) => values.reduce<Dec>((acc, value) => acc.add(value), ZERO);
const num = (value: Dec) => Number(value.toFixed(2));

export function lines(value: unknown): Line[] {
  if (!Array.isArray(value) || value.length === 0) throw new BadRequestException("Agrega al menos un producto.");
  const merged = new Map<string, number>();
  for (const item of value as Row[]) {
    const productId = text(item?.productId, "Producto", 100);
    merged.set(productId, (merged.get(productId) ?? 0) + qty(item.quantity));
  }
  return [...merged].map(([productId, quantity]) => ({ productId, quantity }));
}

/** Traduce errores de Prisma conocidos a respuestas HTTP comprensibles. */
function translate(error: unknown, label = "El registro"): never {
  const code = typeof error === "object" && error !== null && "code" in error ? (error as { code: unknown }).code : undefined;
  if (code === "P2002") throw new ConflictException(`${label} ya existe.`);
  if (code === "P2034") throw new ConflictException("Otra operación modificó los mismos datos al mismo tiempo. Intenta de nuevo.");
  throw error;
}

const isSerializationConflict = (error: unknown) => typeof error === "object" && error !== null && "code" in error && (error as { code: unknown }).code === "P2034";
/** Reintenta hasta 3 veces las transacciones serializables que chocan con otra simultánea. */
async function retrying<T>(operation: () => Promise<T>): Promise<T> {
  for (let attempt = 1; ; attempt++) {
    try { return await operation(); }
    catch (error) {
      if (!isSerializationConflict(error) || attempt >= 3) throw error;
      await new Promise((resolve) => setTimeout(resolve, 20 * attempt + Math.random() * 30));
    }
  }
}

function withBalance<T extends { total: Dec; payments: { amount: Dec }[] }>(sale: T) {
  const paid = sum(sale.payments.map((payment) => payment.amount));
  const balance = Decimal.max(ZERO, sale.total.sub(paid));
  return { ...sale, paid: num(paid), balance: num(balance) };
}

@Injectable()
export class BusinessService {
  constructor(private readonly prisma: PrismaService) {}

  listProducts(search?: string) {
    const term = search?.trim();
    return this.prisma.product.findMany({ where: { active: true, ...(term ? { OR: [{ sku: { contains: term, mode: "insensitive" } }, { name: { contains: term, mode: "insensitive" } }] } : {}) }, orderBy: { name: "asc" } });
  }

  async createProduct(body: Row, user: Principal) {
    const sku = text(body.sku, "Código", 60).toUpperCase();
    const initialStock = body.stock === undefined || body.stock === "" ? 0 : qty(body.stock, "Stock inicial", 0);
    const unitPrice = money(body.unitPrice, "Precio");
    const unitCost = body.unitCost === undefined || body.unitCost === "" ? ZERO : money(body.unitCost, "Costo");
    const lowStockAt = body.lowStockAt === undefined || body.lowStockAt === "" ? 5 : qty(body.lowStockAt, "Mínimo de stock", 0);
    return this.prisma.$transaction(async (tx) => {
      const created = await tx.product.create({ data: { sku, name: text(body.name, "Nombre", 160), description: optionalText(body.description), unitPrice, unitCost, stock: initialStock, lowStockAt } });
      if (initialStock) await tx.stockMovement.create({ data: { type: "ENTRY", quantity: initialStock, balance: initialStock, reference: "STOCK-INICIAL", productId: created.id, responsibleId: user.id } });
      return created;
    }).catch((error) => translate(error, "El código de producto"));
  }

  listSuppliers(search?: string) {
    const term = search?.trim();
    return this.prisma.supplier.findMany({ where: term ? { OR: [{ name: { contains: term, mode: "insensitive" } }, { taxId: { contains: term, mode: "insensitive" } }] } : {}, orderBy: { name: "asc" } });
  }
  async createSupplier(body: Row) {
    const taxId = optionalText(body.taxId, 40);
    if (taxId && await this.prisma.supplier.findFirst({ where: { taxId }, select: { id: true } })) throw new ConflictException("Ya existe un proveedor con ese NIT.");
    return this.prisma.supplier.create({ data: { name: text(body.name, "Razón social", 160), phone: text(body.phone, "Teléfono", 40), address: text(body.address, "Dirección", 240), taxId } });
  }

  listOrders() {
    return this.prisma.customerOrder.findMany({ include: { customer: true, items: { include: { product: true } }, sale: { select: { id: true, number: true } } }, orderBy: { createdAt: "desc" } });
  }
  async createOrder(body: Row) {
    const orderLines = lines(body.items);
    const customerId = text(body.customerId, "Cliente", 100);
    return this.prisma.$transaction(async (tx) => {
      if (!await tx.customer.findUnique({ where: { id: customerId }, select: { id: true } })) throw new NotFoundException("No se encontró el cliente.");
      const products = await tx.product.findMany({ where: { id: { in: orderLines.map((line) => line.productId) }, active: true } });
      if (products.length !== orderLines.length) throw new BadRequestException("Uno o más productos no existen o están inactivos.");
      for (const line of orderLines) {
        const product = products.find((p) => p.id === line.productId)!;
        if (line.quantity > product.stock) throw new ConflictException(`Stock insuficiente para ${product.name}. Disponible: ${product.stock}.`);
      }
      return tx.customerOrder.create({ data: { customerId, notes: optionalText(body.notes), items: { create: orderLines.map((line) => ({ ...line, unitPrice: products.find((p) => p.id === line.productId)!.unitPrice })) } }, include: { customer: true, items: { include: { product: true } } } });
    });
  }

  /** HU-V10: el Administrador ve todas las ventas; Promotor y Encargado solo las que registraron. */
  async listSales(filters: { from?: string; to?: string; customerId?: string; responsibleId?: string }, user?: Principal) {
    const responsibleId = user && user.role !== "ADMIN" ? user.id : filters.responsibleId;
    const sales = await this.prisma.sale.findMany({
      where: { ...(filters.customerId ? { customerId: filters.customerId } : {}), ...(responsibleId ? { responsibleId } : {}), ...(dateRange(filters.from, filters.to) ? { createdAt: dateRange(filters.from, filters.to) } : {}) },
      include: { customer: true, responsible: { select: { id: true, displayName: true, role: true } }, items: { include: { product: true } }, payments: true, note: true },
      orderBy: { createdAt: "desc" },
    });
    return sales.map(withBalance);
  }

  /** HU-V08: ventas con saldo pendiente, visibles para todos los roles que registran cobranzas. */
  async listPendingSales() {
    const sales = await this.prisma.sale.findMany({ where: { paymentMethod: "CREDIT" }, include: { customer: true, payments: true }, orderBy: [{ dueDate: "asc" }, { number: "asc" }] });
    return sales.map(withBalance).filter((sale) => sale.balance > 0).map(({ payments: _payments, ...sale }) => sale);
  }

  async createSale(body: Row, user: Principal) {
    const customerId = text(body.customerId, "Cliente", 100);
    const paymentMethod = body.paymentMethod;
    if (paymentMethod !== "CASH" && paymentMethod !== "CREDIT") throw new BadRequestException("Selecciona contado o crédito.");
    const dueDate = paymentMethod === "CREDIT" ? dateValue(body.dueDate, "Fecha de vencimiento") : null;
    const today = new Date(); today.setUTCHours(0, 0, 0, 0);
    if (paymentMethod === "CREDIT" && (!dueDate || dueDate < today)) throw new BadRequestException("Una venta a crédito requiere una fecha de vencimiento de hoy en adelante.");
    let saleLines: Line[];
    let orderId: string | null = null;
    if (body.orderId) {
      const order = await this.prisma.customerOrder.findUnique({ where: { id: text(body.orderId, "Pedido", 100) }, include: { items: true } });
      if (!order || order.status !== "OPEN") throw new ConflictException("El pedido no existe o ya fue procesado.");
      if (customerId !== order.customerId) throw new BadRequestException("El cliente debe coincidir con el pedido.");
      orderId = order.id;
      saleLines = order.items.map((item) => ({ productId: item.productId, quantity: item.quantity }));
    } else saleLines = lines(body.items);
    const result = await this.prisma.$transaction(async (tx) => {
      if (!await tx.customer.findUnique({ where: { id: customerId }, select: { id: true } })) throw new NotFoundException("No se encontró el cliente.");
      const products = await tx.product.findMany({ where: { id: { in: saleLines.map((line) => line.productId) }, active: true } });
      if (products.length !== saleLines.length) throw new BadRequestException("Uno o más productos no existen o están inactivos.");
      let total = ZERO;
      const saleItems = saleLines.map((line) => {
        const product = products.find((p) => p.id === line.productId)!;
        total = total.add(product.unitPrice.mul(line.quantity));
        return { ...line, unitPrice: product.unitPrice };
      });
      const sale = await tx.sale.create({ data: { customerId, responsibleId: user.id, total, paymentMethod, dueDate, ...(orderId ? { orderId } : {}), items: { create: saleItems } }, include: { customer: true, responsible: { select: { displayName: true } }, items: { include: { product: true } } } });
      for (const line of saleLines) {
        const product = products.find((p) => p.id === line.productId)!;
        // HU-V12: el descuento condicional impide que dos ventas simultáneas dejen stock negativo.
        const changed = await tx.product.updateMany({ where: { id: line.productId, stock: { gte: line.quantity } }, data: { stock: { decrement: line.quantity } } });
        if (changed.count !== 1) throw new ConflictException(`Stock insuficiente para ${product.name}; la venta fue cancelada.`);
        const after = await tx.product.findUniqueOrThrow({ where: { id: line.productId }, select: { stock: true } });
        await tx.stockMovement.create({ data: { type: "EXIT", quantity: line.quantity, balance: after.stock, reference: `VENTA-${sale.number}`, productId: line.productId, responsibleId: user.id } });
      }
      if (paymentMethod === "CASH") await tx.payment.create({ data: { saleId: sale.id, amount: total, method: "CASH", registeredById: user.id } });
      if (orderId) {
        const converted = await tx.customerOrder.updateMany({ where: { id: orderId, status: "OPEN" }, data: { status: "CONVERTED" } });
        if (converted.count !== 1) throw new ConflictException("El pedido ya fue procesado por otra venta.");
      }
      return sale;
    }).catch((error) => translate(error, "La venta del pedido"));
    return { ...result, paid: paymentMethod === "CASH" ? num(result.total) : 0, balance: paymentMethod === "CASH" ? 0 : num(result.total) };
  }

  async createPayment(saleId: string, body: Row, user: Principal) {
    const amount = money(body.amount, "Monto");
    if (amount.lte(0)) throw new BadRequestException("El monto debe ser mayor a cero.");
    const paidAt = dateValue(body.paidAt ?? new Date().toISOString(), "Fecha de pago")!;
    if (paidAt.getTime() > Date.now() + 60_000) throw new BadRequestException("La fecha de pago no puede ser futura.");
    const method = body.method ?? "CASH";
    if (method !== "CASH" && method !== "TRANSFER" && method !== "OTHER") throw new BadRequestException("Forma de pago inválida.");
    return retrying(() => this.prisma.$transaction(async (tx) => {
      const sale = await tx.sale.findUnique({ where: { id: saleId }, include: { payments: true } });
      if (!sale) throw new NotFoundException("No se encontró la venta.");
      const current = sum(sale.payments.map((payment) => payment.amount));
      const balance = sale.total.sub(current);
      if (amount.gt(balance)) throw new ConflictException(`El pago supera el saldo pendiente de Bs ${balance.toFixed(2)}.`);
      const payment = await tx.payment.create({ data: { saleId, amount, method, paidAt, registeredById: user.id } });
      return { payment, paid: num(current.add(amount)), balance: num(balance.sub(amount)) };
    }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable })).catch((error) => translate(error));
  }

  /** HU-V06: la nota se emite una vez; una nota firmada ya no se puede modificar ni "desfirmar". */
  async createSalesNote(saleId: string, body: Row) {
    const sale = await this.prisma.sale.findUnique({ where: { id: saleId }, include: { note: true } });
    if (!sale) throw new NotFoundException("No se encontró la venta.");
    if (sale.note?.signed) throw new ConflictException("La nota de venta ya está firmada y no se puede modificar.");
    const signed = body.signed === true;
    const include = { sale: { include: { customer: true, items: { include: { product: true } } } } };
    return this.prisma.$transaction(async (tx) => {
      const note = sale.note
        ? await tx.salesNote.update({ where: { saleId }, data: { signed }, include })
        : await tx.salesNote.create({ data: { saleId, number: `NV-${sale.number.toString().padStart(6, "0")}`, signed }, include });
      if (signed) await tx.sale.update({ where: { id: saleId }, data: { signed: true } });
      return note;
    }).catch((error) => translate(error, "El número de nota"));
  }

  async listPayments(customerId?: string) {
    const rows = await this.prisma.payment.findMany({ where: customerId ? { sale: { customerId } } : {}, include: { registeredBy: { select: { displayName: true } }, sale: { include: { customer: true, responsible: { select: { displayName: true } }, payments: true } } }, orderBy: { paidAt: "desc" } });
    return rows.map(({ sale, ...row }) => { const { payments: _payments, ...rest } = withBalance(sale); return { ...row, balance: rest.balance, sale: rest }; });
  }

  async adjustInventory(productId: string, body: Row, user: Principal) {
    const change = Number(body.quantity);
    if (!Number.isInteger(change) || change === 0) throw new BadRequestException("El ajuste debe ser un entero distinto de cero.");
    const reason = text(body.reason, "Motivo del ajuste", 100);
    return this.prisma.$transaction(async (tx) => {
      const product = await tx.product.findUnique({ where: { id: productId } });
      if (!product) throw new NotFoundException("No se encontró el producto.");
      const changed = await tx.product.updateMany({ where: { id: productId, stock: { gte: Math.max(0, -change) } }, data: { stock: { increment: change } } });
      if (changed.count !== 1) throw new ConflictException("El ajuste no puede dejar stock negativo.");
      const updated = await tx.product.findUniqueOrThrow({ where: { id: productId } });
      await tx.stockMovement.create({ data: { type: "ADJUSTMENT", quantity: change, balance: updated.stock, reference: reason, productId, responsibleId: user.id } });
      return updated;
    });
  }
  /** Sin filtro devuelve los 200 movimientos más recientes; con producto, su libro completo. */
  listMovements(productId?: string) {
    return this.prisma.stockMovement.findMany({ where: productId ? { productId } : {}, include: { product: true, responsible: { select: { displayName: true } } }, orderBy: { createdAt: "desc" }, ...(productId ? {} : { take: 200 }) });
  }

  listPurchaseOrders(filters: { supplierId?: string; from?: string; to?: string } = {}) {
    const range = dateRange(filters.from, filters.to);
    return this.prisma.purchaseOrder.findMany({ where: { ...(filters.supplierId ? { supplierId: filters.supplierId } : {}), ...(range ? { createdAt: range } : {}) }, include: { supplier: true, items: { include: { product: true } }, receipts: { include: { items: true, document: true } } }, orderBy: { createdAt: "desc" } });
  }
  async createPurchaseOrder(body: Row) {
    const orderLines = lines(body.items);
    const supplierId = text(body.supplierId, "Proveedor", 100);
    const costs = new Map<string, Dec>();
    for (const item of body.items as Row[]) if (item.unitCost !== undefined && item.unitCost !== "") costs.set(String(item.productId), money(item.unitCost, "Costo"));
    return this.prisma.$transaction(async (tx) => {
      if (!await tx.supplier.findUnique({ where: { id: supplierId }, select: { id: true } })) throw new NotFoundException("No se encontró el proveedor.");
      const products = await tx.product.findMany({ where: { id: { in: orderLines.map((line) => line.productId) }, active: true } });
      if (products.length !== orderLines.length) throw new BadRequestException("Uno o más productos no existen o están inactivos.");
      return tx.purchaseOrder.create({ data: { supplierId, notes: optionalText(body.notes), items: { create: orderLines.map((line) => ({ ...line, unitCost: costs.get(line.productId) ?? products.find((p) => p.id === line.productId)!.unitCost })) } }, include: { supplier: true, items: { include: { product: true } } } });
    });
  }

  async createReceipt(body: Row, user: Principal) {
    const received = lines(body.items);
    const orderId = body.orderId ? text(body.orderId, "Pedido de compra", 100) : null;
    const supplierId = text(body.supplierId, "Proveedor", 100);
    const itemObservations = (body.itemObservations ?? {}) as Record<string, unknown>;
    const doc = body.document as Row | undefined;
    const document = doc ? { number: text(doc.number, "Número de documento", 80), documentDate: dateValue(doc.documentDate, "Fecha del documento")!, total: money(doc.total, "Total del documento") } : null;
    return retrying(() => this.prisma.$transaction(async (tx) => {
      if (!await tx.supplier.findUnique({ where: { id: supplierId }, select: { id: true } })) throw new NotFoundException("No se encontró el proveedor.");
      const products = await tx.product.findMany({ where: { id: { in: received.map((line) => line.productId) }, active: true } });
      if (products.length !== received.length) throw new BadRequestException("Uno o más productos no existen o están inactivos.");
      const order = orderId ? await tx.purchaseOrder.findUnique({ where: { id: orderId }, include: { items: true } }) : null;
      if (orderId && (!order || order.supplierId !== supplierId || order.status === "RECEIVED" || order.status === "CANCELLED")) throw new ConflictException("El pedido de compra no existe, ya se recibió por completo o no coincide con el proveedor.");
      const previousReceipts = orderId ? await tx.goodsReceipt.findMany({ where: { orderId }, include: { items: true } }) : [];
      const alreadyReceived = new Map<string, number>();
      for (const previous of previousReceipts) for (const item of previous.items) alreadyReceived.set(item.productId, (alreadyReceived.get(item.productId) ?? 0) + item.quantity);
      const expected = new Map<string, number>();
      for (const item of order?.items ?? []) expected.set(item.productId, Math.max(0, item.quantity - (alreadyReceived.get(item.productId) ?? 0)));
      const receipt = await tx.goodsReceipt.create({
        data: {
          supplierId, orderId, receivedById: user.id, observation: optionalText(body.observation),
          items: { create: received.map((line) => ({ ...line, quantityDiff: order ? line.quantity - (expected.get(line.productId) ?? 0) : 0, observation: optionalText(itemObservations[line.productId], 300) })) },
          ...(document ? { document: { create: document } } : {}),
        },
        include: { supplier: true, items: { include: { product: true } }, document: true },
      });
      // HU-C06: solo se incrementan los productos recibidos, con su movimiento de entrada.
      for (const line of received) {
        const product = await tx.product.update({ where: { id: line.productId }, data: { stock: { increment: line.quantity } } });
        await tx.stockMovement.create({ data: { type: "ENTRY", quantity: line.quantity, balance: product.stock, reference: order ? `COMPRA-${order.number}` : `RECEPCIÓN-${receipt.id.slice(-8)}`, productId: line.productId, responsibleId: user.id } });
      }
      if (order) {
        const receivedTotals = new Map<string, number>(alreadyReceived);
        for (const line of received) receivedTotals.set(line.productId, (receivedTotals.get(line.productId) ?? 0) + line.quantity);
        const complete = order.items.every((item) => (receivedTotals.get(item.productId) ?? 0) >= item.quantity);
        await tx.purchaseOrder.update({ where: { id: order.id }, data: { status: complete ? "RECEIVED" : "PARTIAL" } });
      }
      return receipt;
    }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable })).catch((error) => translate(error, "El número de documento"));
  }
  listReceipts(filters: { supplierId?: string; from?: string; to?: string }) {
    const range = dateRange(filters.from, filters.to);
    return this.prisma.goodsReceipt.findMany({ where: { ...(filters.supplierId ? { supplierId: filters.supplierId } : {}), ...(range ? { receivedAt: range } : {}) }, include: { supplier: true, receivedBy: { select: { displayName: true } }, items: { include: { product: true } }, document: true, order: true }, orderBy: { receivedAt: "desc" } });
  }
  async createPurchaseDocument(receiptId: string, body: Row) {
    const receipt = await this.prisma.goodsReceipt.findUnique({ where: { id: receiptId } });
    if (!receipt) throw new NotFoundException("No se encontró la recepción.");
    const data = { number: text(body.number, "Número de documento", 80), documentDate: dateValue(body.documentDate, "Fecha del documento")!, total: money(body.total, "Total") };
    return this.prisma.purchaseDocument.upsert({ where: { receiptId }, create: { receiptId, ...data }, update: data }).catch((error) => translate(error, "El número de documento"));
  }

  async salesReport(filters: { from?: string; to?: string }) {
    const sales = await this.listSales(filters);
    const total = sum(sales.map((sale) => sale.total));
    const collected = sum(sales.map((sale) => sale.paid));
    return { from: filters.from ?? null, to: filters.to ?? null, count: sales.length, total: num(total), collected: num(collected), pending: num(total.sub(collected)), sales };
  }
  async inventoryReport() {
    const products = await this.prisma.product.findMany({ where: { active: true }, orderBy: [{ stock: "asc" }, { name: "asc" }] });
    const value = sum(products.map((product) => product.unitCost.mul(product.stock)));
    return { products, lowStock: products.filter((product) => product.stock <= product.lowStockAt).length, stockValue: num(value) };
  }
}
