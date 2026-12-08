export type Role = "ADMIN" | "PROMOTER" | "CLERK";
export type User = { id: string; username: string; displayName: string; role: Role };
type SessionResponse = { accessToken: string; refreshToken: string; user: User };

const apiUrl = (import.meta.env.VITE_API_URL ?? "http://localhost:3000/api").replace(/\/$/, "");
const keys = { access: "ferreteria.access", refresh: "ferreteria.refresh", user: "ferreteria.user" };
let accessToken = sessionStorage.getItem(keys.access) ?? "";
let refreshToken = sessionStorage.getItem(keys.refresh) ?? "";

export function currentUser(): User | null {
  try { return JSON.parse(sessionStorage.getItem(keys.user) ?? "null") as User | null; }
  catch { return null; }
}
export function saveSession(session: SessionResponse) {
  accessToken = session.accessToken;
  refreshToken = session.refreshToken;
  sessionStorage.setItem(keys.access, accessToken);
  sessionStorage.setItem(keys.refresh, refreshToken);
  sessionStorage.setItem(keys.user, JSON.stringify(session.user));
  window.dispatchEvent(new Event("ferreteria-session"));
}
export function clearSession() {
  accessToken = "";
  refreshToken = "";
  Object.values(keys).forEach((key) => sessionStorage.removeItem(key));
  window.dispatchEvent(new Event("ferreteria-session"));
}

async function parseResponse<T>(response: Response): Promise<T> {
  const body = await response.json().catch(() => null) as { message?: string | string[] } | null;
  if (!response.ok) {
    const message = Array.isArray(body?.message) ? body.message.join(" ") : body?.message;
    throw new Error(message || "No se pudo completar la operación.");
  }
  return body as T;
}

async function request<T>(path: string, init: RequestInit = {}, retry = true): Promise<T> {
  let response: Response;
  try {
    response = await fetch(`${apiUrl}${path}`, {
      ...init,
      headers: { "Content-Type": "application/json", ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {}), ...init.headers },
    });
  } catch {
    throw new Error("No hay conexión con el servidor. No se guardó ningún cambio.");
  }
  if (response.status === 401 && retry && refreshToken && path !== "/auth/refresh") {
    try {
      const refreshed = await request<SessionResponse>("/auth/refresh", { method: "POST", body: JSON.stringify({ refreshToken }) }, false);
      saveSession(refreshed);
      return request<T>(path, init, false);
    } catch { clearSession(); }
  }
  return parseResponse<T>(response);
}

export const api = {
  get: <T>(path: string) => request<T>(path),
  post: <T>(path: string, body: unknown) => request<T>(path, { method: "POST", body: JSON.stringify(body) }),
  put: <T>(path: string, body: unknown) => request<T>(path, { method: "PUT", body: JSON.stringify(body) }),
  patch: <T>(path: string, body: unknown) => request<T>(path, { method: "PATCH", body: JSON.stringify(body) }),
  delete: <T>(path: string) => request<T>(path, { method: "DELETE" }),
  login: (username: string, password: string) => request<SessionResponse>("/auth/login", { method: "POST", body: JSON.stringify({ username, password }) }, false),
  logout: async () => {
    try { if (refreshToken) await request("/auth/logout", { method: "POST", body: JSON.stringify({ refreshToken }) }, false); }
    finally { clearSession(); }
  },
};
