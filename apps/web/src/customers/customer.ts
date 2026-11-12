import { z } from "zod";

export const customerSchema = z.object({
  name: z.string().trim().min(2, "Escribe el nombre del cliente.").max(160),
  phone: z.string().trim().min(3, "Escribe un teléfono.").max(40),
  address: z.string().trim().min(3, "Escribe una dirección.").max(240),
  taxId: z.string().trim().max(40).optional().or(z.literal("")),
});

export type CustomerInput = z.infer<typeof customerSchema>;
export type Customer = CustomerInput & { id: string; createdAt: string };
