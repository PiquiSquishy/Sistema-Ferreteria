import { describe, expect, it, vi } from "vitest";
import { CustomersService } from "./customers.service.js";

describe("CustomersService", () => {
  it("trims input and stores an empty optional tax id as null", async () => {
    const create = vi.fn().mockResolvedValue({ id: "customer-1" });
    const service = new CustomersService({ customer: { create } } as never);

    await service.create({ name: " Ana López ", phone: " 70000000 ", address: " Calle 1 ", taxId: " " });

    expect(create).toHaveBeenCalledWith({
      data: { name: "Ana López", phone: "70000000", address: "Calle 1", taxId: null },
    });
  });

  it("lists customers alphabetically", async () => {
    const findMany = vi.fn().mockResolvedValue([]);
    const service = new CustomersService({ customer: { findMany } } as never);

    await service.list();

    expect(findMany).toHaveBeenCalledWith({ orderBy: { name: "asc" } });
  });
});
