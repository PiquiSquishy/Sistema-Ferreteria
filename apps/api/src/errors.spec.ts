import { describe, expect, it } from "vitest";
import { validate } from "class-validator";
import { plainToInstance } from "class-transformer";
import { CreateCustomerDto } from "./customers/dto/create-customer.dto.js";
import { validationExceptionFactory } from "./errors.js";

describe("mensajes de validación en español", () => {
  it("traduce las restricciones del DTO de clientes", async () => {
    const dto = plainToInstance(CreateCustomerDto, { name: "", phone: "1", address: "x".repeat(300), taxId: 5 });
    const response = validationExceptionFactory(await validate(dto)).getResponse() as { message: string[]; error: string };
    expect(response.error).toBe("Solicitud no válida");
    expect(response.message).toContain("El nombre debe tener al menos 2 caracteres.");
    expect(response.message).toContain("El teléfono debe tener al menos 3 caracteres.");
    expect(response.message).toContain("La dirección no puede tener más de 240 caracteres.");
    expect(response.message).toContain("El NIT debe ser texto.");
    expect(response.message.join(" ")).not.toMatch(/must|should/);
  });
});
