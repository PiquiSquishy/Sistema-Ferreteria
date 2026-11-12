import { useEffect, useState } from "react";
import { Navigate, NavLink, Route, Routes, useNavigate } from "react-router-dom";
import { api, currentUser, type Role, type User } from "./api";
import { CustomersPage } from "./customers/CustomersPage";
import { LoginPage } from "./LoginPage";
import { OperationsPage } from "./operations/OperationsPage";

const navItems: { to: string; label: string; icon: string; roles: Role[] }[] = [
  { to: "/clientes", label: "Clientes", icon: "◉", roles: ["ADMIN", "PROMOTER", "CLERK"] },
  { to: "/inventario", label: "Inventario", icon: "▦", roles: ["ADMIN", "PROMOTER", "CLERK"] },
  { to: "/pedidos", label: "Pedidos", icon: "▤", roles: ["ADMIN", "PROMOTER", "CLERK"] },
  { to: "/ventas", label: "Ventas", icon: "↗", roles: ["ADMIN", "PROMOTER", "CLERK"] },
  { to: "/cobranzas", label: "Cobranzas", icon: "＄", roles: ["ADMIN", "PROMOTER", "CLERK"] },
  { to: "/proveedores", label: "Proveedores", icon: "♧", roles: ["ADMIN", "CLERK"] },
  { to: "/compras", label: "Compras", icon: "⇩", roles: ["ADMIN", "CLERK"] },
  { to: "/reportes", label: "Reportes", icon: "▥", roles: ["ADMIN"] },
  { to: "/usuarios", label: "Usuarios", icon: "♙", roles: ["ADMIN"] },
];

function PrivateApp({ user }: { user: User }) {
  const navigate = useNavigate();
  const [name, setName] = useState(user.displayName);
  useEffect(() => {
    const update = () => setName(currentUser()?.displayName ?? "");
    window.addEventListener("ferreteria-session", update);
    return () => window.removeEventListener("ferreteria-session", update);
  }, []);
  async function logout() { await api.logout(); navigate("/login", { replace: true }); }
  return <div className="app-shell">
    <aside className="sidebar">
      <a className="brand" href="/inventario" aria-label="Five Stick inicio"><span className="brand-mark">FS</span><span><strong>Five Stick</strong><small>Gestión comercial</small></span></a>
      <p className="nav-label">OPERACIONES</p>
      <nav aria-label="Navegación principal">{navItems.filter((item) => item.roles.includes(user.role)).map((item) => <NavLink key={item.to} to={item.to} className={({ isActive }) => `nav-link ${isActive ? "active" : ""}`}><span className="nav-icon" aria-hidden="true">{item.icon}</span>{item.label}</NavLink>)}</nav>
      <div className="sidebar-footer">Sistema comercial</div>
    </aside>
    <main className="main-area">
      <header className="topbar"><span>{name} · {user.role === "ADMIN" ? "Administrador" : user.role === "CLERK" ? "Encargado" : "Promotor"}</span><button className="button button-secondary" onClick={logout}>Cerrar sesión</button></header>
      <Routes>
        <Route path="/" element={<Navigate to="/inventario" replace />} />
        <Route path="/clientes" element={<CustomersPage />} />
        {navItems.filter((item) => item.to !== "/clientes").map((item) => <Route key={item.to} path={item.to} element={item.roles.includes(user.role) ? <OperationsPage section={item.to.slice(1)} /> : <Navigate to="/inventario" replace />} />)}
        <Route path="*" element={<Navigate to="/inventario" replace />} />
      </Routes>
    </main>
  </div>;
}

export default function App() {
  const [user, setUser] = useState<User | null>(currentUser);
  useEffect(() => {
    const update = () => setUser(currentUser());
    window.addEventListener("ferreteria-session", update);
    return () => window.removeEventListener("ferreteria-session", update);
  }, []);
  return <Routes>
    <Route path="/login" element={user ? <Navigate to="/inventario" replace /> : <LoginPage />} />
    <Route path="/*" element={user ? <PrivateApp user={user} /> : <Navigate to="/login" replace />} />
  </Routes>;
}
