import type { Customer, CustomerInput } from "./customer";

const apiUrl = import.meta.env.VITE_API_URL ?? "http://localhost:3000/api";

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  let response: Response;
  try {
    response = await fetch(`${apiUrl}${path}`, {
      ...init,
      headers: { "Content-Type": "application/json", ...init?.headers },
    });
  } catch {
    throw new Error("No hay conexión con el servidor. No se guardó ningún cambio.");
  }
  if (!response.ok) {
    const body = await response.json().catch(() => null) as { message?: string | string[] } | null;
    const message = Array.isArray(body?.message) ? body.message.join(" ") : body?.message;
    throw new Error(message || "No se pudo completar la operación.");
  }
  return response.json() as Promise<T>;
}

export const customerApi = {
  list: () => request<Customer[]>("/customers"),
  create: (input: CustomerInput) => request<Customer>("/customers", {
    method: "POST",
    body: JSON.stringify({ ...input, taxId: input.taxId || undefined }),
  }),
};
