import { useState, type FormEvent } from "react";
import { useNavigate } from "react-router-dom";
import { api, saveSession } from "./api";

export function LoginPage() {
  const navigate = useNavigate();
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setBusy(true); setError("");
    try { saveSession(await api.login(username, password)); navigate("/inventario", { replace: true }); }
    catch (cause) { setError(cause instanceof Error ? cause.message : "No se pudo iniciar sesión."); }
    finally { setBusy(false); }
  }
  return <main className="login-shell"><form className="login-card" onSubmit={submit}>
    <span className="brand-mark">FS</span><p className="eyebrow">FIVE STICK · GESTIÓN COMERCIAL</p><h1>Inicia sesión</h1><p className="subtitle">Ingresa con tu usuario autorizado para continuar.</p>
    <label className="field"><span className="field-label">Usuario</span><input autoComplete="username" required value={username} onChange={(e) => setUsername(e.target.value)} /></label>
    <label className="field"><span className="field-label">Contraseña</span><input type="password" autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} /></label>
    {error && <p role="alert" className="alert alert-error">{error}</p>}
    <button className="button button-primary" disabled={busy}>{busy ? "Ingresando…" : "Iniciar sesión"}</button>
  </form></main>;
}
