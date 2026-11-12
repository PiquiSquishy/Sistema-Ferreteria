import { BadRequestException, ConflictException, Injectable, NotFoundException } from "@nestjs/common";
import { Prisma } from "../generated/prisma/client.js";
import { PrismaService } from "../prisma/prisma.service.js";
import type { Principal } from "../auth/auth.js";

type Row = Record<string, unknown>;
type Line = { productId: string; quantity: number };
const money = (value: unknown, label = "importe") => {
  const n = Number(value);
  if (!Number.isFinite(n) || n < 0) throw new BadRequestException(`${label}: ingresa un valor válido.`);
  return n;
};
const qty = (value: unknown, label = "cantidad") => {
  const n = Number(value);
  if (!Number.isInteger(n) || n <= 0) throw new BadRequestException(`${label}: debe ser un entero mayor que cero.`);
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
function lines(value: unknown): Line[] {
  if (!Array.isArray(value) || value.length === 0) throw new BadRequestException("Agrega al menos un producto.");
  const merged = new Map<string, number>();
  for (const item of value as Row[]) {
    const productId = text(item.productId, "Producto", 100);
    merged.set(productId, (merged.get(productId) ?? 0) + qty(item.quantity));
  }
  return [...merged].map(([productId, quantity]) => ({ productId, quantity }));
}
function translateUniqueConflict(error: unknown, label: string): never {
  if (typeof error === "object" && error !== null && "code" in error && error.code === "P2002") throw new ConflictException(`${label} ya existe.`);
  throw error;
}

@Injectable()
export class BusinessService {
  constructor(private readonly prisma: PrismaService) {}

  listProducts(search?: string) {
    return this.prisma.product.findMany({ where: { active: true, ...(search?.trim() ? { OR: [{ sku: { contains: search.trim(), mode: "insensitive" } }, { name: { contains: search.trim(), mode: "insensitive" } }] } : {}) }, orderBy: { name: "asc" } });
  }

  async createProduct(body: Row, user: Principal) {
    const sku = text(body.sku, "Código", 60).toUpperCase();
    const initialStock = body.stock === undefined ? 0 : Number(body.stock);
    if (!Number.isInteger(initialStock) || initialStock < 0) throw new BadRequestException("El stock inicial debe ser un entero igual o mayor que cero.");
    const unitPrice = money(body.unitPrice, "Precio");
    const unitCost = body.unitCost === undefined ? 0 : money(body.unitCost, "Costo");
    const product = await this.prisma.$transaction(async (tx) => {
      const created = await tx.product.create({ data: { sku, name: text(body.name, "Nombre", 160), description: optionalText(body.description), unitPrice, unitCost, stock: initialStock, lowStockAt: body.lowStockAt === undefined ? 5 : qty(body.lowStockAt, "Mínimo de stock") } });
      if (initialStock) await tx.stockMovement.create({ data: { type: "ENTRY", quantity: initialStock, balance: initialStock, reference: "STOCK-INICIAL", productId: created.id, responsibleId: user.id } });
      return created;
    }).catch((error) => translateUniqueConflict(error, "El código de producto"));
    return product;
  }

  listSuppliers(search?: string) {
    return this.prisma.supplier.findMany({ where: search?.trim() ? { OR: [{ name: { contains: search.trim(), mode: "insensitive" } }, { taxId: { contains: search.trim(), mode: "insensitive" } }] } : {}, orderBy: { name: "asc" } });
  }
  createSupplier(body: Row) {
    return this.prisma.supplier.create({ data: { name: text(body.name, "Razón social", 160), phone: text(body.phone, "Teléfono", 40), address: text(body.address, "Dirección", 240), taxId: optionalText(body.taxId, 40) } });
  }

  listOrders() {
    return this.prisma.customerOrder.findMany({ include: { customer: true, items: { include: { product: true } }, sale: { select: { id: true, number: true } } }, orderBy: { createdAt: "desc" } });
  }
  async createOrder(body: Row) {
    const orderLines = lines(body.items);
    const customerId = text(body.customerId, "Cliente", 100);
    return this.prisma.$transaction(async (tx) => {
      const products = await tx.product.findMany({ where: { id: { in: orderLines.map((line) => line.productId) }, active: true } });
      if (products.length !== orderLines.length) throw new BadRequestException("Uno o más productos no existen o están inactivos.");
      for (const line of orderLines) {
        const product = products.find((p) => p.id === line.productId)!;
        if (line.quantity > product.stock) throw new ConflictException(`Stock insuficiente para ${product.name}. Disponible: ${product.stock}.`);
      }
      if (!await tx.customer.findUnique({ where: { id: customerId }, select: { id: true } })) throw new NotFoundException("No se encontró el cliente.");
      return tx.customerOrder.create({ data: { customerId, notes: optionalText(body.notes), items: { create: orderLines.map((line) => ({ ...line, unitPrice: products.find((p) => p.id === line.productId)!.unitPrice })) } }, include: { customer: true, items: { include: { product: true } } } });
    });
  }

  listSales(filters: { from?: string; to?: string; customerId?: string; responsibleId?: string }) {
    return this.prisma.sale.findMany({ where: { ...(filters.customerId ? { customerId: filters.customerId } : {}), ...(filters.responsibleId ? { responsibleId: filters.responsibleId } : {}), ...(filters.from || filters.to ? { createdAt: { ...(filters.from ? { gte: dateValue(filters.from, "Desde")! } : {}), ...(filters.to ? { lte: endOfDay(filters.to) } : {}) } } : {}) }, include: { customer: true, responsible: { select: { id: true, displayName: true, role: true } }, items: { include: { product: true } }, payments: true, note: true }, orderBy: { createdAt: "desc" } }).then((sales) => sales.map((sale) => ({ ...sale, paid: sale.payments.reduce((sum, payment) => sum + Number(payment.amount), 0), balance: Math.max(0, Number(sale.total) - sale.payments.reduce((sum, payment) => sum + Number(payment.amount), 0)) })));
  }

  async createSale(body: Row, user: Principal) {
    const customerId = text(body.customerId, "Cliente", 100);
    const paymentMethod = body.paymentMethod;
    if (paymentMethod !== "CASH" && paymentMethod !== "CREDIT") throw new BadRequestException("Selecciona contado o crédito.");
    const dueDate = dateValue(body.dueDate, "Fecha de vencimiento", paymentMethod === "CASH");
    const today = new Date(); today.setUTCHours(0, 0, 0, 0);
    if (paymentMethod === "CREDIT" && (!dueDate || dueDate < today)) throw new BadRequestException("Una venta a crédito requiere fecha de vencimiento no vencida.");
    let saleLines: Line[];
    let orderId: string | null = null;
    let orderCustomerId: string | null = null;
    if (body.orderId) {
      const order = await this.prisma.customerOrder.findUnique({ where: { id: text(body.orderId, "Pedido", 100) }, include: { items: true } });
      if (!order || order.status !== "OPEN") throw new ConflictException("El pedido no existe o ya fue procesado.");
      orderId = order.id;
      orderCustomerId = order.customerId;
      saleLines = order.items.map((item) => ({ productId: item.productId, quantity: item.quantity }));
      if (customerId !== order.customerId) throw new BadRequestException("El cliente debe coincidir con el pedido.");
    } else saleLines = lines(body.items);
    const result = await this.prisma.$transaction(async (tx) => {
      const products = await tx.product.findMany({ where: { id: { in: saleLines.map((line) => line.productId) }, active: true } });
      if (products.length !== saleLines.length) throw new BadRequestException("Uno o más productos no existen o están inactivos.");
      if (!await tx.customer.findUnique({ where: { id: customerId }, select: { id: true } })) throw new NotFoundException("No se encontró el cliente.");
      let total = new Prisma.Decimal(0);
      const saleItems = saleLines.map((line) => {
        const product = products.find((p) => p.id === line.productId)!;
        total = total.add(product.unitPrice.mul(line.quantity));
        return { ...line, unitPrice: product.unitPrice };
      });
      for (const line of saleLines) {
        const product = products.find((p) => p.id === line.productId)!;
        const changed = await tx.product.updateMany({ where: { id: line.productId, stock: { gte: line.quantity } }, data: { stock: { decrement: line.quantity } } });
        if (changed.count !== 1) throw new ConflictException(`Stock insuficiente para ${product.name}; la operación fue cancelada.`);
        const after = await tx.product.findUniqueOrThrow({ where: { id: line.productId }, select: { stock: true } });
        await tx.stockMovement.create({ data: { type: "EXIT", quantity: line.quantity, balance: after.stock, reference: "VENTA", productId: line.productId, responsibleId: user.id } });
      }
      const sale = await tx.sale.create({ data: { customerId, responsibleId: user.id, total, paymentMethod, dueDate, ...(orderId ? { orderId } : {}), items: { create: saleItems } }, include: { customer: true, responsible: { select: { displayName: true } }, items: { include: { product: true } } } });
      if (paymentMethod === "CASH") await tx.payment.create({ data: { saleId: sale.id, amount: total, method: "CASH" } });
      if (orderId) await tx.customerOrder.update({ where: { id: orderId }, data: { status: "CONVERTED" } });
      return sale;
    }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
    return { ...result, paid: paymentMethod === "CASH" ? Number(result.total) : 0, balance: paymentMethod === "CASH" ? 0 : Number(result.total) };
  }

  async createPayment(saleId: string, body: Row) {
    const amount = money(body.amount, "Monto");
    if (!amount) throw new BadRequestException("El monto debe ser mayor a cero.");
    const paidAt = dateValue(body.paidAt ?? new Date().toISOString(), "Fecha de pago")!;
    const method = body.method ?? "CASH";
    if (!["CASH", "TRANSFER", "OTHER"].includes(String(method))) throw new BadRequestException("Forma de pago inválida.");
    return this.prisma.$transaction(async (tx) => {
      const sale = await tx.sale.findUnique({ where: { id: saleId }, include: { payments: true } });
      if (!sale) throw new NotFoundException("No se encontró la venta.");
      const current = sale.payments.reduce((sum, payment) => sum + Number(payment.amount), 0);
      const balance = Number(sale.total) - current;
      if (amount > balance + 0.0001) throw new ConflictException(`El pago supera el saldo pendiente de ${balance.toFixed(2)}.`);
      const payment = await tx.payment.create({ data: { saleId, amount, method: method as "CASH" | "TRANSFER" | "OTHER", paidAt } });
      return { payment, paid: current + amount, balance: Math.max(0, balance - amount) };
    }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
  }

  async createSalesNote(saleId: string, body: Row) {
    const sale = await this.prisma.sale.findUnique({ where: { id: saleId } });
    if (!sale) throw new NotFoundException("No se encontró la venta.");
    const number = optionalText(body.number, 80) ?? `NV-${sale.number.toString().padStart(6, "0")}`;
    const signed = body.signed === true;
    return this.prisma.salesNote.upsert({ where: { saleId }, create: { saleId, number, signed }, update: { number, signed }, include: { sale: { include: { customer: true, items: { include: { product: true } } } } } });
  }

  listPayments(customerId?: string) {
    return this.prisma.payment.findMany({ where: customerId ? { sale: { customerId } } : {}, include: { sale: { include: { customer: true, responsible: { select: { displayName: true } }, payments: true } } }, orderBy: { paidAt: "desc" } }).then((rows) => rows.map((row) => ({ ...row, balance: Math.max(0, Number(row.sale.total) - row.sale.payments.reduce((sum, payment) => sum + Number(payment.amount), 0)) })));
  }

  async adjustInventory(productId: string, body: Row, user: Principal) {
    const change = Number(body.quantity);
    if (!Number.isInteger(change) || change === 0) throw new BadRequestException("El ajuste debe ser un entero distinto de cero.");
    return this.prisma.$transaction(async (tx) => {
      const product = await tx.product.findUnique({ where: { id: productId } });
      if (!product) throw new NotFoundException("No se encontró el producto.");
      const stock = product.stock + change;
      if (stock < 0) throw new ConflictException("El ajuste no puede dejar stock negativo.");
      const updated = await tx.product.update({ where: { id: productId }, data: { stock } });
      await tx.stockMovement.create({ data: { type: "ADJUSTMENT", quantity: change, balance: stock, reference: optionalText(body.reason, 100), productId, responsibleId: user.id } });
      return updated;
    });
  }
  listMovements(productId?: string) { return this.prisma.stockMovement.findMany({ where: productId ? { productId } : {}, include: { product: true, responsible: { select: { displayName: true } } }, orderBy: { createdAt: "desc" } }); }

  listPurchaseOrders(filters: { supplierId?: string; from?: string; to?: string } = {}) {
    return this.prisma.purchaseOrder.findMany({ where: { ...(filters.supplierId ? { supplierId: filters.supplierId } : {}), ...(filters.from || filters.to ? { createdAt: { ...(filters.from ? { gte: dateValue(filters.from, "Desde")! } : {}), ...(filters.to ? { lte: endOfDay(filters.to) } : {}) } } : {}) }, include: { supplier: true, items: { include: { product: true } }, receipts: true }, orderBy: { createdAt: "desc" } });
  }
  createPurchaseOrder(body: Row) {
    const orderLines = lines(body.items);
    return this.prisma.$transaction(async (tx) => {
      const products = await tx.product.findMany({ where: { id: { in: orderLines.map((line) => line.productId) }, active: true } });
      if (products.length !== orderLines.length) throw new BadRequestException("Uno o más productos no existen.");
      return tx.purchaseOrder.create({ data: { supplierId: text(body.supplierId, "Proveedor", 100), notes: optionalText(body.notes), items: { create: orderLines.map((line) => ({ ...line, unitCost: body.unitCost === undefined ? products.find((p) => p.id === line.productId)!.unitCost : money(body.unitCost, "Costo") })) } }, include: { supplier: true, items: { include: { product: true } } } });
    });
  }

  async createReceipt(body: Row, user: Principal) {
    const received = lines(body.items);
    const orderId = body.orderId ? text(body.orderId, "Pedido de compra", 100) : null;
    const supplierId = text(body.supplierId, "Proveedor", 100);
    return this.prisma.$transaction(async (tx) => {
      const products = await tx.product.findMany({ where: { id: { in: received.map((line) => line.productId) }, active: true } });
      if (products.length !== received.length) throw new BadRequestException("Uno o más productos no existen.");
      const order = orderId ? await tx.purchaseOrder.findUnique({ where: { id: orderId }, include: { items: true } }) : null;
      if (orderId && (!order || order.supplierId !== supplierId || ["RECEIVED", "CANCELLED"].includes(order.status))) throw new ConflictException("El pedido de compra no existe, ya se recibió por completo o no coincide con el proveedor.");
      const previousReceipts = orderId ? await tx.goodsReceipt.findMany({ where: { orderId }, include: { items: true } }) : [];
      const alreadyReceived = new Map<string, number>();
      for (const previous of previousReceipts) for (const item of previous.items) alreadyReceived.set(item.productId, (alreadyReceived.get(item.productId) ?? 0) + item.quantity);
      const expected = new Map<string, number>();
      for (const item of order?.items ?? []) expected.set(item.productId, Math.max(0, item.quantity - (alreadyReceived.get(item.productId) ?? 0)));
      if (!await tx.supplier.findUnique({ where: { id: supplierId }, select: { id: true } })) throw new NotFoundException("No se encontró el proveedor.");
      const receipt = await tx.goodsReceipt.create({ data: { supplierId, orderId, receivedById: user.id, observation: optionalText(body.observation), items: { create: received.map((line) => ({ ...line, quantityDiff: order ? line.quantity - (expected.get(line.productId) ?? 0) : 0, observation: optionalText((body.itemObservations as Record<string, unknown> | undefined)?.[line.productId], 300) })) }, ...(body.document ? { document: { create: { number: text((body.document as Row).number, "Número de documento", 80), documentDate: dateValue((body.document as Row).documentDate, "Fecha del documento")!, total: money((body.document as Row).total, "Total del documento") } } } : {}) }, include: { supplier: true, items: { include: { product: true } }, document: true } });
      for (const line of received) {
        const product = await tx.product.update({ where: { id: line.productId }, data: { stock: { increment: line.quantity } } });
        await tx.stockMovement.create({ data: { type: "ENTRY", quantity: line.quantity, balance: product.stock, reference: `RECEPCIÓN-${receipt.id.slice(-8)}`, productId: line.productId, responsibleId: user.id } });
      }
      if (order) {
        const receivedTotals = new Map<string, number>(alreadyReceived);
        for (const line of received) receivedTotals.set(line.productId, (receivedTotals.get(line.productId) ?? 0) + line.quantity);
        const complete = order.items.every((item) => (receivedTotals.get(item.productId) ?? 0) >= item.quantity);
        await tx.purchaseOrder.update({ where: { id: order.id }, data: { status: complete ? "RECEIVED" : "PARTIAL" } });
      }
      return receipt;
    }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
  }
  listReceipts(filters: { supplierId?: string; from?: string; to?: string }) {
    return this.prisma.goodsReceipt.findMany({ where: { ...(filters.supplierId ? { supplierId: filters.supplierId } : {}), ...(filters.from || filters.to ? { receivedAt: { ...(filters.from ? { gte: dateValue(filters.from, "Desde")! } : {}), ...(filters.to ? { lte: endOfDay(filters.to) } : {}) } } : {}) }, include: { supplier: true, receivedBy: { select: { displayName: true } }, items: { include: { product: true } }, document: true, order: true }, orderBy: { receivedAt: "desc" } });
  }
  async createPurchaseDocument(receiptId: string, body: Row) {
    const receipt = await this.prisma.goodsReceipt.findUnique({ where: { id: receiptId } });
    if (!receipt) throw new NotFoundException("No se encontró la recepción.");
    return this.prisma.purchaseDocument.upsert({ where: { receiptId }, create: { receiptId, number: text(body.number, "Número de documento", 80), documentDate: dateValue(body.documentDate, "Fecha del documento")!, total: money(body.total, "Total") }, update: { number: text(body.number, "Número de documento", 80), documentDate: dateValue(body.documentDate, "Fecha del documento")!, total: money(body.total, "Total") } });
  }

  async salesReport(filters: { from?: string; to?: string }) {
    const sales = await this.listSales(filters);
    return { from: filters.from ?? null, to: filters.to ?? null, count: sales.length, total: sales.reduce((sum, sale) => sum + Number(sale.total), 0), sales };
  }
  inventoryReport() {
    return this.prisma.product.findMany({ where: { active: true }, orderBy: [{ stock: "asc" }, { name: "asc" }] }).then((products) => ({ products, lowStock: products.filter((product) => product.stock <= product.lowStockAt).length }));
  }
}
