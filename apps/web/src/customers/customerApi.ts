import { api } from "../api";
import type { Customer, CustomerInput } from "./customer";

export const customerApi = {
  list: () => api.get<Customer[]>("/customers"),
  create: (input: CustomerInput) => api.post<Customer>("/customers", { ...input, taxId: input.taxId || undefined }),
};
