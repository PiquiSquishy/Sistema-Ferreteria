import { describe, expect, it } from "vitest";
import { customerSchema } from "./customer";

describe("customerSchema", () => {
  it("accepts the required customer fields with optional NIT", () => {
    expect(customerSchema.safeParse({ name: "Ana", phone: "70000000", address: "Calle 1", taxId: "" }).success).toBe(true);
  });

  it("rejects missing required fields", () => {
    const result = customerSchema.safeParse({ name: "Ana", phone: "", address: "Calle 1" });
    expect(result.success).toBe(false);
    if (!result.success) expect(result.error.issues.some((issue) => issue.path[0] === "phone")).toBe(true);
  });
});
