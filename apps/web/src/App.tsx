import { Navigate, NavLink, Route, Routes } from "react-router-dom";
import { CustomersPage } from "./customers/CustomersPage";

export default function App() {
  return (
    <div className="app-shell">
      <aside className="sidebar">
        <a className="brand" href="/" aria-label="Five Stick inicio">
          <span className="brand-mark">FS</span>
          <span><strong>Five Stick</strong><small>Gestión comercial</small></span>
        </a>
        <p className="nav-label">OPERACIONES</p>
        <nav aria-label="Navegación principal">
          <NavLink to="/clientes" className={({ isActive }) => `nav-link ${isActive ? "active" : ""}`}>
            <span className="nav-icon" aria-hidden="true">◉</span> Clientes
          </NavLink>
        </nav>
        <div className="sidebar-footer"><span className="status-dot" /> Sistema comercial</div>
      </aside>
      <main className="main-area">
        <header className="topbar"><span>Panel de gestión</span></header>
        <Routes>
          <Route path="/" element={<Navigate to="/clientes" replace />} />
          <Route path="/clientes" element={<CustomersPage />} />
          <Route path="*" element={<Navigate to="/clientes" replace />} />
        </Routes>
      </main>
    </div>
  );
}
