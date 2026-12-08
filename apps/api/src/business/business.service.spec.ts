import { describe, expect, it, vi } from "vitest";
import { Prisma } from "../generated/prisma/client.js";
import { BusinessService, lines, money } from "./business.service.js";
import type { Principal } from "../auth/auth.js";

const D = (value: string | number) => new Prisma.Decimal(value);
const promoter: Principal = { id: "u-promoter", username: "promotor", displayName: "Promotor", role: "PROMOTER" };
const admin: Principal = { id: "u-admin", username: "admin", displayName: "Admin", role: "ADMIN" };

function serviceWith(prisma: Record<string, unknown>) {
  const client = { ...prisma, $transaction: vi.fn((fn: (tx: unknown) => unknown) => Promise.resolve(fn(client))) };
  return { service: new BusinessService(client as never), client };
}

describe("validaciones", () => {
  it("money acepta hasta dos decimales y rechaza negativos o texto", () => {
    expect(money("12.50").toFixed(2)).toBe("12.50");
    expect(money(7).toFixed(2)).toBe("7.00");
    expect(() => money("-1")).toThrow();
    expect(() => money("1.234")).toThrow();
    expect(() => money("abc")).toThrow();
  });

  it("lines une productos repetidos y exige cantidades enteras positivas", () => {
    expect(lines([{ productId: "a", quantity: 2 }, { productId: "a", quantity: 3 }, { productId: "b", quantity: 1 }])).toEqual([{ productId: "a", quantity: 5 }, { productId: "b", quantity: 1 }]);
    expect(() => lines([])).toThrow();
    expect(() => lines([{ productId: "a", quantity: 0 }])).toThrow();
    expect(() => lines([{ productId: "a", quantity: 1.5 }])).toThrow();
  });
});

describe("cobranzas (HU-V08)", () => {
  it("rechaza un pago que supera el saldo pendiente", async () => {
    const { service } = serviceWith({ sale: { findUnique: vi.fn().mockResolvedValue({ id: "s1", total: D("100.00"), payments: [{ amount: D("60.00") }] }) }, payment: { create: vi.fn() } });
    await expect(service.createPayment("s1", { amount: 40.01 }, promoter)).rejects.toThrow(/saldo pendiente de Bs 40.00/);
  });

  it("registra un pago parcial con el usuario que cobra y recalcula el saldo sin errores de coma flotante", async () => {
    const create = vi.fn().mockResolvedValue({ id: "p1" });
    const { service } = serviceWith({ sale: { findUnique: vi.fn().mockResolvedValue({ id: "s1", total: D("0.30"), payments: [{ amount: D("0.10") }] }) }, payment: { create } });
    const result = await service.createPayment("s1", { amount: "0.20", method: "TRANSFER" }, promoter);
    expect(result.balance).toBe(0);
    expect(result.paid).toBe(0.3);
    expect(create.mock.calls[0][0].data.registeredById).toBe("u-promoter");
  });

  it("rechaza formas de pago desconocidas", async () => {
    const { service } = serviceWith({});
    await expect(service.createPayment("s1", { amount: 10, method: "BITCOIN" }, promoter)).rejects.toThrow(/Forma de pago/);
  });
});

describe("nota de venta (HU-V06)", () => {
  it("no permite modificar una nota ya firmada", async () => {
    const { service } = serviceWith({ sale: { findUnique: vi.fn().mockResolvedValue({ id: "s1", number: 7, note: { signed: true } }) } });
    await expect(service.createSalesNote("s1", { signed: false })).rejects.toThrow(/ya está firmada/);
  });

  it("emite la nota con número correlativo a la venta", async () => {
    const create = vi.fn().mockResolvedValue({ id: "n1" });
    const { service } = serviceWith({ sale: { findUnique: vi.fn().mockResolvedValue({ id: "s1", number: 7, note: null }), update: vi.fn() }, salesNote: { create } });
    await service.createSalesNote("s1", { signed: false });
    expect(create.mock.calls[0][0].data.number).toBe("NV-000007");
  });
});

describe("historial de ventas (HU-V10)", () => {
  it("un Promotor solo consulta sus propias ventas aunque pida otro responsable", async () => {
    const findMany = vi.fn().mockResolvedValue([]);
    const { service } = serviceWith({ sale: { findMany } });
    await service.listSales({ responsibleId: "otro" }, promoter);
    expect(findMany.mock.calls[0][0].where.responsibleId).toBe("u-promoter");
  });

  it("el Administrador puede filtrar por cualquier responsable", async () => {
    const findMany = vi.fn().mockResolvedValue([]);
    const { service } = serviceWith({ sale: { findMany } });
    await service.listSales({ responsibleId: "otro" }, admin);
    expect(findMany.mock.calls[0][0].where.responsibleId).toBe("otro");
  });

  it("calcula cobrado y saldo de cada venta", async () => {
    const { service } = serviceWith({ sale: { findMany: vi.fn().mockResolvedValue([{ id: "s1", total: D("150.00"), payments: [{ amount: D("50.00") }, { amount: D("25.50") }] }]) } });
    const [sale] = await service.listSales({}, admin);
    expect(sale.paid).toBe(75.5);
    expect(sale.balance).toBe(74.5);
  });
});

describe("ventas e inventario (HU-V04, HU-V12)", () => {
  it("cancela la venta si otro proceso dejó el stock insuficiente", async () => {
    const product = { id: "p1", name: "Martillo", unitPrice: D("45.00"), stock: 1 };
    const { service } = serviceWith({
      customer: { findUnique: vi.fn().mockResolvedValue({ id: "c1" }) },
      product: { findMany: vi.fn().mockResolvedValue([product]), updateMany: vi.fn().mockResolvedValue({ count: 0 }) },
      sale: { create: vi.fn().mockResolvedValue({ id: "s1", number: 1, total: D("45.00") }) },
    });
    await expect(service.createSale({ customerId: "c1", paymentMethod: "CASH", items: [{ productId: "p1", quantity: 1 }] }, promoter)).rejects.toThrow(/Stock insuficiente/);
  });

  it("una venta a crédito exige fecha de vencimiento", async () => {
    const { service } = serviceWith({});
    await expect(service.createSale({ customerId: "c1", paymentMethod: "CREDIT", items: [{ productId: "p1", quantity: 1 }] }, promoter)).rejects.toThrow(/fecha/);
  });
});

describe("compras (HU-C02)", () => {
  it("devuelve 404 si el proveedor no existe", async () => {
    const { service } = serviceWith({ supplier: { findUnique: vi.fn().mockResolvedValue(null) }, product: { findMany: vi.fn() } });
    await expect(service.createPurchaseOrder({ supplierId: "x", items: [{ productId: "p1", quantity: 2 }] })).rejects.toThrow(/proveedor/);
  });
});
