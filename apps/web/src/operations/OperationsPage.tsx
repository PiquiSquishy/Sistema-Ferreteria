import { useMemo, useState, type FormEvent, type ReactNode } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api, currentUser } from "../api";

type Item = { id: string; [key: string]: any };
type Line = { productId: string; quantity: number };
const titles: Record<string, [string, string]> = {
  inventario: ["Inventario", "Consulta existencias, mínimos y movimientos del almacén."],
  pedidos: ["Pedidos de clientes", "Registra solicitudes y conviértelas en ventas al confirmar."],
  ventas: ["Ventas", "Registra ventas, notas firmadas y saldos por cobrar."],
  cobranzas: ["Cobranzas", "Consulta pagos registrados y saldos pendientes por cliente."],
  proveedores: ["Proveedores", "Administra los datos de quienes abastecen la tienda."],
  compras: ["Compras y recepción", "Registra pedidos a proveedores y mercadería recibida."],
  reportes: ["Reportes", "Consulta y exporta ventas e inventario del período."],
  usuarios: ["Usuarios y accesos", "Crea usuarios del equipo con los permisos adecuados."],
};
const money = (value: unknown) => `Bs ${Number(value ?? 0).toFixed(2)}`;
const date = (value: unknown) => value ? new Date(String(value)).toLocaleDateString("es-BO") : "—";
const lineTotal = (rows: Line[], products: Item[], withCost = false) => rows.reduce((sum, row) => sum + Number(products.find((p) => p.id === row.productId)?.[withCost ? "unitCost" : "unitPrice"] ?? 0) * row.quantity, 0);

function Field({ label, name, type = "text", required = true, ...props }: { label: string; name: string; type?: string; required?: boolean; [key: string]: any }) {
  return <label className="field"><span className="field-label">{label}{required && <b>*</b>}</span><input name={name} type={type} required={required} {...props} /></label>;
}
function SelectField({ label, name, options, required = true, ...props }: { label: string; name: string; options: [string, string][]; required?: boolean; [key: string]: any }) {
  return <label className="field"><span className="field-label">{label}{required && <b>*</b>}</span><select name={name} required={required} {...props}><option value="">Seleccionar…</option>{options.map(([value, title]) => <option key={value} value={value}>{title}</option>)}</select></label>;
}
function Table({ children }: { children: ReactNode }) { return <div className="table-card"><table>{children}</table></div>; }
function Empty({ children }: { children: ReactNode }) { return <div className="empty-state"><span className="empty-icon">✓</span><strong>{children}</strong></div>; }
function useList<T extends Item>(key: string, path: string, enabled = true) {
  return useQuery({ queryKey: [key], queryFn: () => api.get<T[]>(path), enabled });
}
function useSubmit(path: string, method: "post" | "put" = "post") {
  const client = useQueryClient();
  return useMutation({ mutationFn: (body: unknown) => api[method](path, body), onSuccess: async () => { await Promise.all(["customers", "products", "suppliers", "orders", "sales", "payments", "purchase-orders", "receipts", "inventory-report", "sales-report", "movements", "users"].map((key) => client.invalidateQueries({ queryKey: [key] }))); } });
}

function ItemLines({ products, lines, setLines, withCost = false }: { products: Item[]; lines: Line[]; setLines: (lines: Line[]) => void; withCost?: boolean }) {
  const [productId, setProductId] = useState("");
  const [quantity, setQuantity] = useState("1");
  function add() {
    const item = products.find((p) => p.id === productId);
    const count = Number(quantity);
    if (!item || !Number.isInteger(count) || count < 1) return;
    const existing = lines.find((line) => line.productId === productId);
    setLines(existing ? lines.map((line) => line.productId === productId ? { ...line, quantity: line.quantity + count } : line) : [...lines, { productId, quantity: count }]);
    setProductId(""); setQuantity("1");
  }
  return <div className="line-editor">
    <div className="inline-fields"><label className="field"><span className="field-label">Producto</span><select value={productId} onChange={(e) => setProductId(e.target.value)}><option value="">Seleccionar…</option>{products.filter((p) => p.active).map((item) => <option key={item.id} value={item.id}>{item.sku} · {item.name}{withCost ? ` · ${money(item.unitCost)}` : ` · stock ${item.stock}`}</option>)}</select></label><label className="field"><span className="field-label">Cantidad</span><input type="number" min="1" step="1" value={quantity} onChange={(e) => setQuantity(e.target.value)} /></label><button type="button" className="button button-secondary" onClick={add}>Añadir</button></div>
    {lines.length > 0 && <div className="line-list">{lines.map((line) => { const product = products.find((p) => p.id === line.productId); return <div key={line.productId}><span>{product?.name} <small>× {line.quantity}</small></span><strong>{money(Number(product?.[withCost ? "unitCost" : "unitPrice"] ?? 0) * line.quantity)}</strong><button type="button" aria-label={`Quitar ${product?.name}`} onClick={() => setLines(lines.filter((row) => row.productId !== line.productId))}>×</button></div>; })}<p>Total estimado <strong>{money(lineTotal(lines, products, withCost))}</strong></p></div>}
  </div>;
}

function downloadCsv(filename: string, rows: (string | number)[][]) {
  const csv = rows.map((row) => row.map((value) => `"${String(value).replaceAll('"', '""')}"`).join(",")).join("\r\n");
  const link = document.createElement("a"); link.href = URL.createObjectURL(new Blob(["\ufeff", csv], { type: "text/csv;charset=utf-8" })); link.download = filename; link.click(); URL.revokeObjectURL(link.href);
}

export function OperationsPage({ section }: { section: string }) {
  const [search, setSearch] = useState("");
  const [open, setOpen] = useState(false);
  const [lines, setLines] = useState<Line[]>([]);
  const [selectedOrderId, setSelectedOrderId] = useState("");
  const [message, setMessage] = useState("");
  const user = currentUser()!;
  const isAdmin = user.role === "ADMIN";
  const queryClient = useQueryClient();
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [salesResponsibleId, setSalesResponsibleId] = useState("");
  const [purchaseSupplierFilter, setPurchaseSupplierFilter] = useState("");
  const products = useList<Item>("products", "/products", ["inventario", "pedidos", "ventas", "compras", "reportes"].includes(section));
  const customers = useList<Item>("customers", "/customers", ["pedidos", "ventas", "cobranzas"].includes(section));
  const suppliers = useList<Item>("suppliers", "/suppliers", ["proveedores", "compras"].includes(section));
  const orders = useList<Item>("orders", "/orders", ["pedidos", "ventas"].includes(section));
  const salesFilters = new URLSearchParams({ ...(from ? { from } : {}), ...(to ? { to } : {}), ...(section === "ventas" && salesResponsibleId ? { responsibleId: salesResponsibleId } : {}) }).toString();
  const sales = useQuery({ queryKey: ["sales", section, from, to, salesResponsibleId], queryFn: () => api.get<Item[]>(`/sales${salesFilters ? `?${salesFilters}` : ""}`), enabled: ["ventas", "cobranzas", "reportes"].includes(section) });
  const payments = useList<Item>("payments", "/payments", section === "cobranzas");
  const purchaseFilters = new URLSearchParams({ ...(purchaseSupplierFilter ? { supplierId: purchaseSupplierFilter } : {}), ...(from ? { from } : {}), ...(to ? { to } : {}) }).toString();
  const purchaseOrders = useQuery({ queryKey: ["purchase-orders", purchaseSupplierFilter, from, to], queryFn: () => api.get<Item[]>(`/purchase-orders${purchaseFilters ? `?${purchaseFilters}` : ""}`), enabled: section === "compras" });
  const receipts = useQuery({ queryKey: ["receipts", purchaseSupplierFilter, from, to], queryFn: () => api.get<Item[]>(`/receipts${purchaseFilters ? `?${purchaseFilters}` : ""}`), enabled: section === "compras" });
  const movements = useList<Item>("movements", "/inventory/movements", section === "inventario");
  const inventoryReport = useQuery({ queryKey: ["inventory-report"], queryFn: () => api.get<{ products: Item[]; lowStock: number }>("/reports/inventory"), enabled: section === "reportes" && isAdmin });
  const salesReport = useQuery({ queryKey: ["sales-report", from, to], queryFn: () => api.get<{ count: number; total: number; sales: Item[] }>(`/reports/sales${from || to ? `?${new URLSearchParams({ ...(from ? { from } : {}), ...(to ? { to } : {}) })}` : ""}`), enabled: section === "reportes" && isAdmin });
  const users = useList<Item>("users", "/auth/users", ["usuarios", "ventas"].includes(section) && isAdmin);
  const supplierCreate = useSubmit("/suppliers");
  const productCreate = useSubmit("/products");
  const orderCreate = useSubmit("/orders");
  const saleCreate = useSubmit("/sales");
  const purchaseCreate = useSubmit("/purchase-orders");
  const receiptCreate = useSubmit("/receipts");
  const userCreate = useSubmit("/auth/users");
  const adjust = useMutation({ mutationFn: (input: { id: string; quantity: number; reason: string }) => api.put(`/products/${input.id}/stock`, { quantity: input.quantity, reason: input.reason }), onSuccess: () => queryClient.invalidateQueries({ queryKey: ["products"] }) });
  const pay = useMutation({ mutationFn: (input: { id: string; amount: number; method: string }) => api.post(`/sales/${input.id}/payments`, { amount: input.amount, method: input.method }), onSuccess: async () => { await queryClient.invalidateQueries({ queryKey: ["sales"] }); await queryClient.invalidateQueries({ queryKey: ["payments"] }); } });
  const note = useMutation({ mutationFn: (sale: Item) => api.post(`/sales/${sale.id}/note`, { number: sale.note?.number, signed: !sale.note?.signed }), onSuccess: () => queryClient.invalidateQueries({ queryKey: ["sales"] }) });
  const formAction = (event: FormEvent<HTMLFormElement>, mutation: { mutate: (body: any, opts?: any) => void }, body: (values: Record<string, FormDataEntryValue>) => unknown) => {
    event.preventDefault(); const form = event.currentTarget; const values = Object.fromEntries(new FormData(form)); setMessage("");
    mutation.mutate(body(values), { onSuccess: () => { form.reset(); setOpen(false); setLines([]); setMessage("Cambios guardados correctamente."); }, onError: (cause: Error) => setMessage(cause.message) });
  };
  const [title, subtitle] = titles[section] ?? ["Gestión", ""];
  const dataError = [products, customers, suppliers, orders, sales, payments, purchaseOrders, receipts, movements, inventoryReport, salesReport, users].find((query) => query.isError)?.error as Error | undefined;
  const filteredProducts = useMemo(() => (products.data ?? []).filter((product) => `${product.name} ${product.sku}`.toLowerCase().includes(search.toLowerCase())), [products.data, search]);
  const filteredSuppliers = useMemo(() => (suppliers.data ?? []).filter((supplier) => `${supplier.name} ${supplier.phone} ${supplier.taxId ?? ""}`.toLowerCase().includes(search.toLowerCase())), [suppliers.data, search]);

  const form = () => {
    if (section === "inventario") return <form className="form-card" onSubmit={(e) => formAction(e, productCreate, (v) => ({ sku: v.sku, name: v.name, description: v.description, unitPrice: Number(v.unitPrice), unitCost: Number(v.unitCost || 0), stock: Number(v.stock || 0), lowStockAt: Number(v.lowStockAt || 5) }))}>
      <div className="form-heading"><div><h2>Registrar producto</h2><p>Crea un producto de catálogo con precio y existencias iniciales.</p></div><span className="required-note">* Obligatorio</span></div>
      <div className="form-grid"><Field label="Código SKU" name="sku" maxLength={60}/><Field label="Nombre" name="name" maxLength={160}/><Field label="Precio de venta (Bs)" name="unitPrice" type="number" min="0" step="0.01"/><Field label="Costo unitario (Bs)" name="unitCost" type="number" min="0" step="0.01"/><Field label="Stock inicial" name="stock" type="number" min="0" step="1"/><Field label="Avisar con stock igual o menor a" name="lowStockAt" type="number" min="0" step="1"/><Field label="Descripción" name="description" required={false}/></div>
      <div className="form-actions"><button className="button button-primary">Guardar producto</button></div>
    </form>;
    if (section === "proveedores") return <form className="form-card" onSubmit={(e) => formAction(e, supplierCreate, (v) => v)}>
      <div className="form-heading"><div><h2>Registrar proveedor</h2><p>Guarda los datos para futuras compras.</p></div></div><div className="form-grid"><Field label="Razón social" name="name" maxLength={160}/><Field label="Teléfono" name="phone" maxLength={40}/><Field label="Dirección" name="address" maxLength={240}/><Field label="NIT" name="taxId" required={false} maxLength={40}/></div><div className="form-actions"><button className="button button-primary">Guardar proveedor</button></div>
    </form>;
    if (section === "pedidos") return <form className="form-card" onSubmit={(e) => formAction(e, orderCreate, (v) => ({ customerId: v.customerId, notes: v.notes, items: lines }))}>
      <div className="form-heading"><div><h2>Nuevo pedido</h2><p>El pedido no descuenta stock. El stock se valida otra vez al vender.</p></div></div><div className="form-grid"><SelectField label="Cliente" name="customerId" options={(customers.data ?? []).map((c) => [c.id, c.name])}/><Field label="Observaciones" name="notes" required={false}/></div><ItemLines products={products.data ?? []} lines={lines} setLines={setLines}/><div className="form-actions"><button disabled={!lines.length} className="button button-primary">Guardar pedido</button></div>
    </form>;
    if (section === "ventas") return <form className="form-card" onSubmit={(e) => formAction(e, saleCreate, (v) => ({ customerId: v.customerId, orderId: v.orderId || undefined, paymentMethod: v.paymentMethod, dueDate: v.dueDate || undefined, items: v.orderId ? undefined : lines }))}>
      <div className="form-heading"><div><h2>Registrar venta</h2><p>Confirma cliente, cantidades y forma de pago. El stock se descuenta al guardar.</p></div></div><div className="form-grid"><SelectField label="Cliente" name="customerId" options={(customers.data ?? []).map((c) => [c.id, c.name])}/><SelectField label="Vincular pedido (opcional)" name="orderId" required={false} options={(orders.data ?? []).filter((o) => o.status === "OPEN").map((o) => [o.id, `Pedido #${o.number} · ${o.customer?.name}`])} onChange={(e: any) => { setSelectedOrderId(e.target.value); const order = (orders.data ?? []).find((row) => row.id === e.target.value); const customer = (e.currentTarget.form as HTMLFormElement)?.elements.namedItem("customerId") as HTMLSelectElement | null; if (order && customer) customer.value = order.customerId; }}/><SelectField label="Forma de pago" name="paymentMethod" options={[["CASH", "Contado"], ["CREDIT", "Crédito"]]} onChange={(e: any) => { const due = (e.currentTarget.form as HTMLFormElement)?.elements.namedItem("dueDate") as HTMLInputElement | null; if (due) due.required = e.target.value === "CREDIT"; }}/><Field label="Fecha de vencimiento (crédito)" name="dueDate" type="date" required={false}/></div>{selectedOrderId ? <p className="inline-notice">Se usarán automáticamente los productos y cantidades del pedido seleccionado.</p> : <ItemLines products={products.data ?? []} lines={lines} setLines={setLines}/>}<div className="form-actions"><button disabled={!lines.length && !selectedOrderId} className="button button-primary">Confirmar venta</button></div>
    </form>;
    if (section === "compras") return <div className="form-stack">
      <form className="form-card" onSubmit={(e) => formAction(e, purchaseCreate, (v) => ({ supplierId: v.supplierId, notes: v.notes, items: lines }))}>
        <div className="form-heading"><div><h2>Pedido de compra</h2><p>Selecciona proveedor, catálogo y cantidades solicitadas.</p></div></div><div className="form-grid"><SelectField label="Proveedor" name="supplierId" options={(suppliers.data ?? []).map((s) => [s.id, s.name])}/><Field label="Observaciones" name="notes" required={false}/></div><ItemLines products={products.data ?? []} lines={lines} setLines={setLines} withCost/><div className="form-actions"><button disabled={!lines.length} className="button button-primary">Crear pedido</button></div>
      </form>
      <form className="form-card" onSubmit={(e) => formAction(e, receiptCreate, (v) => ({ supplierId: v.supplierId, orderId: v.orderId || undefined, observation: v.observation, items: lines, ...(v.documentNumber ? { document: { number: v.documentNumber, documentDate: v.documentDate, total: Number(v.documentTotal) } } : {}) }))}>
        <div className="form-heading"><div><h2>Recibir mercadería</h2><p>Ingresa lo que llegó; el sistema compara con el pedido y actualiza inventario.</p></div></div><div className="form-grid"><SelectField label="Proveedor" name="supplierId" options={(suppliers.data ?? []).map((s) => [s.id, s.name])}/><SelectField label="Pedido relacionado (opcional)" name="orderId" required={false} options={(purchaseOrders.data ?? []).filter((o) => ["ORDERED", "PARTIAL"].includes(o.status)).map((o) => [o.id, `Pedido #${o.number} · ${o.supplier?.name}`])}/><Field label="Observaciones o faltantes" name="observation" required={false}/></div><ItemLines products={products.data ?? []} lines={lines} setLines={setLines} withCost/><div className="form-grid document-fields"><Field label="N.º documento de compra (opcional)" name="documentNumber" required={false}/><Field label="Fecha del documento" name="documentDate" type="date" required={false}/><Field label="Total del documento (Bs)" name="documentTotal" type="number" min="0" step="0.01" required={false}/></div><div className="form-actions"><button disabled={!lines.length} className="button button-primary">Guardar recepción</button></div>
      </form>
    </div>;
    if (section === "usuarios") return <form className="form-card" onSubmit={(e) => formAction(e, userCreate, (v) => v)}>
      <div className="form-heading"><div><h2>Crear usuario</h2><p>Usa una contraseña larga; se almacena con hash y nunca se muestra después.</p></div></div><div className="form-grid"><Field label="Usuario" name="username" autoComplete="off"/><Field label="Nombre visible" name="displayName"/><Field label="Contraseña (mínimo 12 caracteres)" name="password" type="password" minLength={12}/><SelectField label="Rol" name="role" options={[["PROMOTER", "Promotor"], ["CLERK", "Encargado"], ["ADMIN", "Administrador"]]}/></div><div className="form-actions"><button className="button button-primary">Crear usuario</button></div>
    </form>;
    return null;
  };

  return <section className="page-content">
    <div className="page-heading"><div><p className="eyebrow">GESTIÓN COMERCIAL / {title.toUpperCase()}</p><h1>{title}</h1><p className="subtitle">{subtitle}</p></div>{["inventario", "proveedores", "pedidos", "ventas", "compras", "usuarios"].includes(section) && <button className="button button-primary" onClick={() => { setMessage(""); setSelectedOrderId(""); setOpen((value) => !value); }}>{open ? "Cerrar" : section === "inventario" ? "+ Registrar producto" : section === "proveedores" ? "+ Registrar proveedor" : section === "pedidos" ? "+ Nuevo pedido" : section === "ventas" ? "+ Registrar venta" : section === "compras" ? "+ Nueva compra" : "+ Crear usuario"}</button>}</div>
    {message && <div className="alert alert-success" role="status">{message}</div>}{dataError && <div className="alert alert-error" role="alert">{dataError.message}</div>}{adjust.isError && <div className="alert alert-error" role="alert">{(adjust.error as Error).message}</div>}{pay.isError && <div className="alert alert-error" role="alert">{(pay.error as Error).message}</div>}{note.isError && <div className="alert alert-error" role="alert">{(note.error as Error).message}</div>}
    {open && form()}
    {section === "inventario" && <>
      <div className="list-toolbar"><div><h2>Productos y existencias</h2><p>{filteredProducts.length} productos registrados</p></div><Search value={search} setValue={setSearch}/></div>
      {!products.data?.length ? <Empty>Registra el primer producto para comenzar a controlar stock.</Empty> : <Table><thead><tr><th>Código</th><th>Producto</th><th>Existencia</th><th>Precio</th><th>Estado</th><th>Ajuste</th></tr></thead><tbody>{filteredProducts.map((product) => <tr key={product.id}><td>{product.sku}</td><td><strong>{product.name}</strong></td><td>{product.stock}</td><td>{money(product.unitPrice)}</td><td><span className={`badge ${product.stock <= product.lowStockAt ? "badge-warn" : "badge-ok"}`}>{product.stock <= product.lowStockAt ? "Stock bajo" : "Disponible"}</span></td><td><form className="adjust-form" onSubmit={(e) => { e.preventDefault(); const f = new FormData(e.currentTarget); adjust.mutate({ id: product.id, quantity: Number(f.get("quantity")), reason: String(f.get("reason") ?? "Ajuste manual") }); }}><input name="quantity" type="number" step="1" required placeholder="± cantidad" aria-label="Cantidad del ajuste"/><input name="reason" placeholder="Motivo" aria-label="Motivo del ajuste"/><button className="button button-secondary">Ajustar</button></form></td></tr>)}</tbody></Table>}
      <div className="list-toolbar section-gap"><div><h2>Movimientos recientes</h2><p>Entradas, ventas y ajustes registrados con responsable.</p></div></div>
      {movements.data?.length ? <Table><thead><tr><th>Fecha</th><th>Producto</th><th>Movimiento</th><th>Cantidad</th><th>Saldo</th><th>Responsable</th><th>Referencia</th></tr></thead><tbody>{movements.data.map((m) => <tr key={m.id}><td>{date(m.createdAt)}</td><td>{m.product?.name}</td><td>{m.type}</td><td>{m.quantity}</td><td>{m.balance}</td><td>{m.responsible?.displayName}</td><td>{m.reference ?? "—"}</td></tr>)}</tbody></Table> : <Empty>Aún no hay movimientos.</Empty>}
    </>}
    {section === "proveedores" && <><div className="list-toolbar"><div><h2>Proveedores</h2><p>{filteredSuppliers.length} registros</p></div><Search value={search} setValue={setSearch}/></div>{filteredSuppliers.length ? <Table><thead><tr><th>Razón social</th><th>Teléfono</th><th>Dirección</th><th>NIT</th></tr></thead><tbody>{filteredSuppliers.map((s) => <tr key={s.id}><td><strong>{s.name}</strong></td><td>{s.phone}</td><td>{s.address}</td><td>{s.taxId ?? "—"}</td></tr>)}</tbody></Table> : <Empty>No hay proveedores registrados.</Empty>}</>}
    {section === "pedidos" && <><div className="list-toolbar"><div><h2>Pedidos registrados</h2><p>Los pedidos conservan precio actual y estado.</p></div></div>{orders.data?.length ? <Table><thead><tr><th>Pedido</th><th>Fecha</th><th>Cliente</th><th>Productos</th><th>Total</th><th>Estado</th><th>Venta</th></tr></thead><tbody>{orders.data.map((o) => <tr key={o.id}><td>#{o.number}</td><td>{date(o.createdAt)}</td><td>{o.customer?.name}</td><td>{o.items?.map((i: Item) => `${i.product.name} × ${i.quantity}`).join(", ")}</td><td>{money(o.items?.reduce((s: number, i: Item) => s + i.quantity * Number(i.unitPrice), 0))}</td><td>{o.status}</td><td>{o.sale ? `#${o.sale.number}` : "—"}</td></tr>)}</tbody></Table> : <Empty>Aún no hay pedidos.</Empty>}</>}
    {section === "ventas" && <>
      <div className="list-toolbar"><div><h2>Historial de ventas</h2><p>Filtra por período y responsable; revisa el estado de cobro.</p></div><div className="inline-fields compact"><label className="field"><span className="field-label">Desde</span><input type="date" value={from} onChange={(e) => setFrom(e.target.value)}/></label><label className="field"><span className="field-label">Hasta</span><input type="date" value={to} onChange={(e) => setTo(e.target.value)}/></label>{isAdmin && <label className="field"><span className="field-label">Responsable</span><select value={salesResponsibleId} onChange={(e) => setSalesResponsibleId(e.target.value)}><option value="">Todos</option>{(users.data ?? []).map((person) => <option key={person.id} value={person.id}>{person.displayName} · {person.role}</option>)}</select></label>}</div></div>
      {sales.data?.length ? <Table><thead><tr><th>Venta</th><th>Fecha</th><th>Cliente</th><th>Detalle</th><th>Total</th><th>Pago</th><th>Saldo</th><th>Responsable</th><th>Nota de venta</th></tr></thead><tbody>{sales.data.map((sale) => <tr key={sale.id}><td>#{sale.number}</td><td>{date(sale.createdAt)}</td><td>{sale.customer?.name}</td><td>{sale.items?.map((i: Item) => `${i.product.name} × ${i.quantity}`).join(", ")}</td><td>{money(sale.total)}</td><td>{sale.paymentMethod === "CASH" ? "Contado" : `Crédito · vence ${date(sale.dueDate)}`}</td><td>{money(sale.balance)}</td><td>{sale.responsible?.displayName}</td><td><button className="text-button" onClick={() => note.mutate(sale)}>{sale.note ? `${sale.note.number} · ${sale.note.signed ? "Firmada" : "Sin firma"} · cambiar firma` : "Emitir nota"}</button></td></tr>)}</tbody></Table> : <Empty>Aún no hay ventas registradas.</Empty>}
      {sales.data?.some((s) => s.balance > 0) && <div className="payment-panel"><h2>Registrar cobranza</h2><p>El monto no puede exceder el saldo pendiente; los pagos parciales se permiten.</p>{sales.data.filter((s) => s.balance > 0).map((sale) => <form key={sale.id} className="payment-row" onSubmit={(e) => { e.preventDefault(); const f = new FormData(e.currentTarget); pay.mutate({ id: sale.id, amount: Number(f.get("amount")), method: String(f.get("method")) }); e.currentTarget.reset(); }}><span>Venta #{sale.number} · {sale.customer?.name}<small>Saldo {money(sale.balance)}</small></span><input name="amount" type="number" min="0.01" max={sale.balance} step="0.01" required aria-label={`Monto para venta ${sale.number}`}/><select name="method" aria-label="Forma de pago"><option value="CASH">Efectivo</option><option value="TRANSFER">Transferencia</option><option value="OTHER">Otro</option></select><button className="button button-secondary">Registrar pago</button></form>)}</div>}
    </>}
    {section === "cobranzas" && <><div className="list-toolbar"><div><h2>Pagos registrados</h2><p>{payments.data?.length ?? 0} pagos; filtra por cliente.</p></div><Search value={search} setValue={setSearch}/></div>{(payments.data ?? []).filter((p) => `${p.sale?.customer?.name} ${p.sale?.number}`.toLowerCase().includes(search.toLowerCase())).length ? <Table><thead><tr><th>Fecha</th><th>Cliente</th><th>Venta</th><th>Monto</th><th>Forma</th><th>Saldo actual</th></tr></thead><tbody>{(payments.data ?? []).filter((p) => `${p.sale?.customer?.name} ${p.sale?.number}`.toLowerCase().includes(search.toLowerCase())).map((p) => <tr key={p.id}><td>{date(p.paidAt)}</td><td>{p.sale?.customer?.name}</td><td>#{p.sale?.number}</td><td>{money(p.amount)}</td><td>{p.method}</td><td>{money(p.balance)}</td></tr>)}</tbody></Table> : <Empty>No hay cobranzas para mostrar.</Empty>}{sales.data?.some((sale) => sale.balance > 0) && <div className="payment-panel"><h2>Deudas pendientes</h2>{sales.data.filter((sale) => sale.balance > 0).map((sale) => <div className="payment-row" key={sale.id}><span>Venta #{sale.number} · {sale.customer.name}<small>Vence {date(sale.dueDate)}</small></span><strong>{money(sale.balance)}</strong></div>)}</div>}</>}
    {section === "compras" && <>
      <div className="list-toolbar"><div><h2>Pedidos de compra</h2><p>Filtra por proveedor y fecha; revisa órdenes y recepción.</p></div><div className="purchase-filters"><Search value={search} setValue={setSearch}/><label className="field"><span className="field-label">Proveedor</span><select value={purchaseSupplierFilter} onChange={(e) => setPurchaseSupplierFilter(e.target.value)}><option value="">Todos</option>{(suppliers.data ?? []).map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select></label><label className="field"><span className="field-label">Desde</span><input type="date" value={from} onChange={(e) => setFrom(e.target.value)}/></label><label className="field"><span className="field-label">Hasta</span><input type="date" value={to} onChange={(e) => setTo(e.target.value)}/></label></div></div>{(purchaseOrders.data ?? []).filter((o) => `${o.supplier?.name} ${o.number}`.toLowerCase().includes(search.toLowerCase())).length ? <Table><thead><tr><th>Pedido</th><th>Fecha</th><th>Proveedor</th><th>Productos solicitados</th><th>Estado</th><th>Importe estimado</th></tr></thead><tbody>{(purchaseOrders.data ?? []).filter((o) => `${o.supplier?.name} ${o.number}`.toLowerCase().includes(search.toLowerCase())).map((o) => <tr key={o.id}><td>#{o.number}</td><td>{date(o.createdAt)}</td><td>{o.supplier?.name}</td><td>{o.items?.map((i: Item) => `${i.product.name} × ${i.quantity}`).join(", ")}</td><td>{o.status}</td><td>{money(o.items?.reduce((s: number, i: Item) => s + Number(i.unitCost) * i.quantity, 0))}</td></tr>)}</tbody></Table> : <Empty>Aún no hay pedidos de compra.</Empty>}
      <div className="list-toolbar section-gap"><div><h2>Recepciones</h2><p>Las diferencias con lo solicitado quedan registradas por producto.</p></div></div>{receipts.data?.length ? <Table><thead><tr><th>Fecha</th><th>Proveedor</th><th>Pedido</th><th>Recibido</th><th>Diferencias</th><th>Documento</th><th>Responsable</th></tr></thead><tbody>{receipts.data.map((r) => <tr key={r.id}><td>{date(r.receivedAt)}</td><td>{r.supplier?.name}</td><td>{r.order ? `#${r.order.number}` : "Sin pedido"}</td><td>{r.items?.map((i: Item) => `${i.product.name} × ${i.quantity}`).join(", ")}</td><td>{r.items?.filter((i: Item) => i.quantityDiff).map((i: Item) => `${i.product.name}: ${i.quantityDiff > 0 ? "+" : ""}${i.quantityDiff}`).join(", ") || "Sin diferencia"}</td><td>{r.document ? `${r.document.number} · ${money(r.document.total)}` : "Sin documento"}</td><td>{r.receivedBy?.displayName}</td></tr>)}</tbody></Table> : <Empty>Aún no hay recepciones.</Empty>}
    </>}
    {section === "reportes" && <>
      <div className="report-filter"><label className="field"><span className="field-label">Desde</span><input type="date" value={from} onChange={(e) => setFrom(e.target.value)}/></label><label className="field"><span className="field-label">Hasta</span><input type="date" value={to} onChange={(e) => setTo(e.target.value)}/></label></div>
      <div className="report-grid"><article className="report-card"><p>VENTAS DEL PERÍODO</p><strong>{salesReport.data?.count ?? 0}</strong><span>operaciones</span><h2>{money(salesReport.data?.total)}</h2>{salesReport.data?.sales && <button className="button button-secondary" onClick={() => downloadCsv("reporte-ventas.csv", [["Venta", "Fecha", "Cliente", "Responsable", "Total", "Cobrado", "Saldo"], ...salesReport.data!.sales.map((s) => [s.number, date(s.createdAt), s.customer.name, s.responsible.displayName, s.total, s.paid, s.balance])])}>Exportar ventas CSV</button>}</article><article className="report-card"><p>INVENTARIO</p><strong>{inventoryReport.data?.products.length ?? 0}</strong><span>productos activos</span><h2>{inventoryReport.data?.lowStock ?? 0} con stock bajo</h2>{inventoryReport.data?.products && <button className="button button-secondary" onClick={() => downloadCsv("reporte-inventario.csv", [["SKU", "Producto", "Existencia", "Mínimo", "Precio", "Bajo stock"], ...inventoryReport.data!.products.map((p) => [p.sku, p.name, p.stock, p.lowStockAt, p.unitPrice, p.stock <= p.lowStockAt ? "Sí" : "No"])])}>Exportar inventario CSV</button>}</article></div>
      <div className="list-toolbar section-gap"><div><h2>Detalle de ventas</h2><p>Los totales y el número de operaciones corresponden al período elegido.</p></div></div>{salesReport.data?.sales.length ? <Table><thead><tr><th>Venta</th><th>Fecha</th><th>Cliente</th><th>Productos</th><th>Responsable</th><th>Total</th></tr></thead><tbody>{salesReport.data.sales.map((s) => <tr key={s.id}><td>#{s.number}</td><td>{date(s.createdAt)}</td><td>{s.customer.name}</td><td>{s.items.map((i: Item) => `${i.product.name} × ${i.quantity}`).join(", ")}</td><td>{s.responsible.displayName}</td><td>{money(s.total)}</td></tr>)}</tbody></Table> : <Empty>No hay ventas en el período seleccionado.</Empty>}
      <div className="list-toolbar section-gap"><div><h2>Existencias actuales</h2><p>Productos bajo el mínimo configurado.</p></div></div>{inventoryReport.data?.products.length ? <Table><thead><tr><th>SKU</th><th>Producto</th><th>Existencia</th><th>Mínimo</th><th>Precio</th></tr></thead><tbody>{inventoryReport.data.products.map((p) => <tr key={p.id}><td>{p.sku}</td><td>{p.name}</td><td>{p.stock}</td><td>{p.lowStockAt}</td><td>{money(p.unitPrice)}</td></tr>)}</tbody></Table> : null}
    </>}
    {section === "usuarios" && <><div className="list-toolbar"><div><h2>Accesos autorizados</h2><p>Los roles limitan las operaciones tanto en interfaz como en la API.</p></div></div>{users.data?.length ? <Table><thead><tr><th>Nombre</th><th>Usuario</th><th>Rol</th><th>Estado</th><th>Creado</th></tr></thead><tbody>{users.data.map((u) => <tr key={u.id}><td>{u.displayName}</td><td>{u.username}</td><td>{u.role}</td><td>{u.active ? "Activo" : "Desactivado"}</td><td>{date(u.createdAt)}</td></tr>)}</tbody></Table> : <Empty>No hay usuarios para mostrar.</Empty>}</>}
    <p className="server-note">Las operaciones se confirman únicamente cuando responde el servidor. Sin conexión no se guardan ventas, pagos ni recepciones.</p>
  </section>;
}

function Search({ value, setValue }: { value: string; setValue: (value: string) => void }) {
  return <label className="search-box"><span aria-hidden="true">⌕</span><input placeholder="Buscar…" value={value} onChange={(e) => setValue(e.target.value)} aria-label="Buscar"/></label>;
}
