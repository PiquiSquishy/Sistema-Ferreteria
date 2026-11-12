import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { zodResolver } from "@hookform/resolvers/zod";
import { useForm } from "react-hook-form";
import { customerApi } from "./customerApi";
import { customerSchema, type CustomerInput } from "./customer";

export function CustomersPage() {
  const [search, setSearch] = useState("");
  const [formOpen, setFormOpen] = useState(false);
  const queryClient = useQueryClient();
  const customers = useQuery({ queryKey: ["customers"], queryFn: customerApi.list });
  const form = useForm<CustomerInput>({
    resolver: zodResolver(customerSchema),
    defaultValues: { name: "", phone: "", address: "", taxId: "" },
  });
  const create = useMutation({
    mutationFn: customerApi.create,
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["customers"] });
      form.reset();
      setFormOpen(false);
    },
  });
  const visibleCustomers = (customers.data ?? []).filter((customer) =>
    `${customer.name} ${customer.phone} ${customer.taxId ?? ""}`.toLocaleLowerCase().includes(search.toLocaleLowerCase()),
  );

  return (
    <section className="page-content">
      <div className="page-heading">
        <div><p className="eyebrow">OPERACIONES / CLIENTES</p><h1>Clientes</h1><p className="subtitle">Mantén a mano los datos de las personas y empresas que compran en la tienda.</p></div>
        <button className="button button-primary" onClick={() => { create.reset(); setFormOpen((open) => !open); }}>
          {formOpen ? "Cerrar formulario" : "+ Registrar cliente"}
        </button>
      </div>

      {formOpen && <form className="form-card" onSubmit={form.handleSubmit((value) => create.mutate(value))} noValidate>
        <div className="form-heading"><div><h2>Nuevo cliente</h2><p>Completa los campos obligatorios para asociar el cliente a sus pedidos y ventas.</p></div><span className="required-note">* Obligatorio</span></div>
        <div className="form-grid">
          <label className="field field-wide"><span className="field-label">Nombre o empresa <b>*</b></span><input autoComplete="organization" {...form.register("name")} aria-invalid={!!form.formState.errors.name} />{form.formState.errors.name && <small className="field-error">{form.formState.errors.name.message}</small>}</label>
          <label className="field"><span className="field-label">Teléfono <b>*</b></span><input autoComplete="tel" {...form.register("phone")} aria-invalid={!!form.formState.errors.phone} />{form.formState.errors.phone && <small className="field-error">{form.formState.errors.phone.message}</small>}</label>
          <label className="field"><span className="field-label">NIT <small>Opcional</small></span><input {...form.register("taxId")} aria-invalid={!!form.formState.errors.taxId} />{form.formState.errors.taxId && <small className="field-error">{form.formState.errors.taxId.message}</small>}</label>
          <label className="field field-wide"><span className="field-label">Dirección <b>*</b></span><input autoComplete="street-address" {...form.register("address")} aria-invalid={!!form.formState.errors.address} />{form.formState.errors.address && <small className="field-error">{form.formState.errors.address.message}</small>}</label>
        </div>
        {create.isError && <p role="alert" className="alert alert-error">{create.error.message}</p>}
        <div className="form-actions"><button type="button" className="button button-secondary" onClick={() => { form.reset(); create.reset(); setFormOpen(false); }}>Cancelar</button><button className="button button-primary" disabled={create.isPending}>{create.isPending ? "Guardando…" : "Guardar cliente"}</button></div>
      </form>}

      <div className="list-toolbar"><div><h2>Directorio</h2><p>{customers.data ? `${customers.data.length} clientes registrados` : "Clientes registrados en el servidor"}</p></div><label className="search-box"><span aria-hidden="true">⌕</span><input placeholder="Buscar cliente" value={search} onChange={(event) => setSearch(event.target.value)} aria-label="Buscar por cliente, teléfono o NIT" /></label></div>
      {customers.isPending && <div className="state-card" role="status"><span className="loader" />Cargando clientes…</div>}
      {customers.isError && <div className="state-card alert-error" role="alert"><strong>No se pudo cargar el directorio.</strong><span>{customers.error.message}</span><button className="button button-secondary" onClick={() => void customers.refetch()}>Reintentar</button></div>}
      {customers.isSuccess && visibleCustomers.length === 0 && <div className="empty-state"><span className="empty-icon">◎</span><strong>{customers.data.length ? "No encontramos coincidencias" : "Todavía no hay clientes"}</strong><span>{customers.data.length ? "Prueba con otro nombre, teléfono o NIT." : "Registra el primer cliente para tener sus datos listos al crear una venta."}</span>{!customers.data.length && <button className="button button-secondary" onClick={() => setFormOpen(true)}>Registrar primer cliente</button>}</div>}
      {customers.isSuccess && visibleCustomers.length > 0 && <div className="table-card"><table><thead><tr><th>Cliente</th><th>Teléfono</th><th>Dirección</th><th>NIT</th></tr></thead><tbody>{visibleCustomers.map((customer) => <tr key={customer.id}><td><strong>{customer.name}</strong></td><td>{customer.phone}</td><td>{customer.address}</td><td>{customer.taxId || <span className="muted">—</span>}</td></tr>)}</tbody></table></div>}
      <p className="server-note">Los cambios se confirman desde el servidor. Si no hay conexión, el sistema no los guardará.</p>
    </section>
  );
}
