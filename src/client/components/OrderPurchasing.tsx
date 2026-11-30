import { affectsBusinessResource, useLatestRead } from "../businessRefresh";
import { useEffect, useState } from "react";
import { adminFetch } from "../adminFetch";
const money = (value: unknown) => new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" }).format(Number(value));
export type CreditApplication = { supplierCreditId: number; amountApplied: string };
type Credit = { id: number; supplierName: string; originalAmount: string; remainingAmount: string; createdAt: string; reason: string; sourceOrder: { orderNumber: string }; applications: Array<{ id: number; amountApplied: string; order: { orderNumber: string } }> };
export type Amendment = { id: number; createdAt: string; reason: string; notes: string | null; settlementType: string; settlementAmount: string; oldOrderTotal: string; newOrderTotal: string; changes: Array<{ orderLineId: number; oldQuantity: number; newQuantity: number }> };
type PurchasingOrder = { id: number; supplierName: string | null; amendments: Amendment[]; lines: Array<{ id: number; quantityPurchased: number; sellableQuantity: number; purchasedProduct?: { name: string }; inventoryBatches: Array<{ quantityReceived: number; quantitySold: number; quantityConverted: number }> }> };
async function request(path: string, body?: unknown) {
  const response = await adminFetch(`/api/orders/${path}`, body === undefined ? undefined : { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  const data = await response.json();
  if (!response.ok) throw new Error(data.error ?? "Purchasing request failed.");
  return data;
}
export function useSupplierCredits(enabled: boolean) {
  const [credits, setCredits] = useState<Credit[]>([]);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const read = useLatestRead();
  async function load() {
    read.current?.abort();
    const request = new AbortController();
    read.current = request;
    setLoading(true);
    setError("");
    try {
      const response = await adminFetch("/api/orders/supplier-credits", { signal: request.signal });
      if (!response.ok) throw new Error("Supplier credits could not be refreshed.");
      const data = await response.json() as Credit[];
      if (!request.signal.aborted) setCredits(data);
    } catch (cause) {
      if (!request.signal.aborted) setError(cause instanceof Error ? cause.message : "Supplier credits could not be refreshed.");
    } finally {
      if (!request.signal.aborted) setLoading(false);
    }
  }
  useEffect(() => {
    if (!enabled) return;
    void load();
    const refresh = (event: Event) => {
      if (affectsBusinessResource(event, "credits")) void load();
    };
    window.addEventListener("business-data-changed", refresh);
    return () => {
      read.current?.abort();
      window.removeEventListener("business-data-changed", refresh);
    };
  }, [enabled]);
  return { credits, error, loading, retry: load };
}

type CreditData = ReturnType<typeof useSupplierCredits>;

export function SupplierCreditsPanel({ data: { credits, error, loading, retry } }: { data: CreditData }) {
  return <details className="panel purchasing-panel"><summary>Supplier Credits ? {money(credits.reduce((sum, credit) => sum + Number(credit.remainingAmount), 0))} remaining</summary>
    {loading && <p role="status">Loading credits...</p>}{error && <p role="alert">{error} <button type="button" onClick={retry}>Retry</button></p>}
    {!loading && !error && !credits.length && <p>No supplier credits have been created.</p>}
    {!!credits.length && <div className="table-scroll"><table className="orders-table"><thead><tr>{["Supplier", "Original", "Remaining", "Source Order", "Created", "Applications", "Status"].map(label => <th key={label}>{label}</th>)}</tr></thead><tbody>{credits.map(credit => <tr key={credit.id}><td>{credit.supplierName}</td><td>{money(credit.originalAmount)}</td><td>{money(credit.remainingAmount)}</td><td>{credit.sourceOrder.orderNumber}<small> ? {credit.reason}</small></td><td>{new Date(credit.createdAt).toLocaleDateString()}</td><td>{credit.applications.map(item => <div key={item.id}>{item.order.orderNumber} ? {money(item.amountApplied)}</div>)}</td><td>{Number(credit.remainingAmount) === 0 ? "Used" : Number(credit.remainingAmount) < Number(credit.originalAmount) ? "Partially used" : "Available"}</td></tr>)}</tbody></table></div>}
  </details>;
}
export function OrderSupplier({ order, onChanged }: { order: PurchasingOrder; onChanged: () => Promise<void> }) {
  const [name, setName] = useState(""), [error, setError] = useState(""), [busy, setBusy] = useState(false);
  if (order.supplierName) return <p>Supplier: <strong>{order.supplierName}</strong></p>;
  return <section className="purchasing-panel"><label>Supplier <input maxLength={160} value={name} disabled={busy} onChange={event => setName(event.target.value)} /></label> <button type="button" className="secondary-button" disabled={busy || !name.trim()} onClick={() => { setBusy(true); setError(""); void request(`${order.id}/supplier`, { supplierName: name }).then(onChanged).catch(cause => setError(cause.message)).finally(() => setBusy(false)); }}>Assign Supplier</button><small>Required for supplier credits. Confirm the name; it is locked once assigned.</small>{error && <p role="alert">{error}</p>}</section>;
}
export function CreditFunding({ supplier, total, applications, onChange, disabled, data: { credits, error, loading, retry } }: { supplier: string | null; total: number; applications: CreditApplication[]; onChange: (value: CreditApplication[]) => void; disabled: boolean; data: CreditData }) {
  const available = credits.filter(credit => credit.supplierName === supplier && Number(credit.remainingAmount) > 0);
  const applied = applications.reduce((sum, item) => sum + Number(item.amountApplied), 0);
  return <section className="purchasing-panel"><h3>Funding</h3><p>Order / inventory cost: <strong>{money(total)}</strong></p><p>Supplier credit available: {loading ? "Loading..." : money(available.reduce((sum, credit) => sum + Number(credit.remainingAmount), 0))}</p>{!supplier && <p>Assign a supplier on the order to use credit.</p>}{supplier && error && <p role="alert">{error} <button type="button" onClick={retry}>Retry</button></p>}
    {available.map(credit => <label key={credit.id}>Apply credit from {credit.sourceOrder.orderNumber} (available {money(credit.remainingAmount)})<input type="number" min="0" max={Math.min(Number(credit.remainingAmount), total)} step="0.01" disabled={disabled} value={applications.find(item => item.supplierCreditId === credit.id)?.amountApplied ?? ""} onChange={event => onChange([...applications.filter(item => item.supplierCreditId !== credit.id), ...(Number(event.target.value) > 0 ? [{ supplierCreditId: credit.id, amountApplied: event.target.value }] : [])])} /></label>)}
    <p>Supplier credit applied: {money(applied)} ? Cash required: <strong>{money(total - applied)}</strong></p>{applied > total && <p role="alert">Credit exceeds order cost. Reduce the amount.</p>}<small>Credit pays for inventory; it does not reduce landed cost.</small>
  </section>;
}
export function OrderAmendmentHistory({ order }: { order: PurchasingOrder }) {
  if (!order.amendments?.length) return null;
  return <details className="panel purchasing-panel"><summary>Amended ? Original total {money(order.amendments[0].oldOrderTotal)} ? Current inventory cost {money(order.amendments.at(-1)!.newOrderTotal)}</summary>{order.amendments.map(item => <section key={item.id}><h4>{new Date(item.createdAt).toLocaleString()} ? {item.reason}</h4>{item.changes.map(change => <p key={change.orderLineId}>{order.lines.find(line => line.id === change.orderLineId)?.purchasedProduct?.name ?? `Line ${change.orderLineId}`}: canceled {change.oldQuantity - change.newQuantity} ? remaining {change.newQuantity}</p>)}<p>{item.settlementType === "SUPPLIER_CREDIT" ? "Supplier Credit" : "Cash Refund"}: {money(item.settlementAmount)}</p>{item.notes && <p>{item.notes}</p>}</section>)}</details>;
}
export function AmendOrderModal({ order, onClose, onSaved }: { order: PurchasingOrder; onClose: () => void; onSaved: () => Promise<void> }) {
  const [quantities, setQuantities] = useState<Record<number, string>>({}), [reason, setReason] = useState(""), [notes, setNotes] = useState(""), [settlementType, setSettlement] = useState("");
  const [preview, setPreview] = useState<{ token: string; settlementAmount: string; newOrderTotal: string } | null>(null), [busy, setBusy] = useState(false), [error, setError] = useState("");
  const body = { reason, notes, settlementType, lines: Object.entries(quantities).filter(([, value]) => Number(value) > 0).map(([id, value]) => ({ orderLineId: Number(id), cancelQuantity: Number(value) })) };
  async function submit() { setBusy(true); setError(""); try { const data = await request(`${order.id}/${preview ? "amendments" : "amendment-preview"}`, { ...body, token: preview?.token }); if (preview) { window.dispatchEvent(new Event("business-data-changed")); await onSaved(); onClose(); } else setPreview(data); } catch (cause) { setError(cause instanceof Error ? cause.message : "Could not amend order."); setPreview(null); } finally { setBusy(false); } }
  return <div className="modal-backdrop orders-review-backdrop"><div className="modal-surface orders-review-modal" role="dialog" aria-modal="true" aria-labelledby="amend-order-title"><header className="orders-modal-header"><h2 id="amend-order-title">Amend Order</h2><button type="button" disabled={busy} onClick={onClose} aria-label="Close amendment">?</button></header><div className="orders-review-body">
    <p>Cancel unfulfilled purchased units. Received / consumed counts below are sellable units. Settlement releases the canceled share of stored landed cost, including allocated additional costs. Confirm this matches the supplier agreement.</p>
    <fieldset disabled={busy} onChange={() => setPreview(null)}><div className="table-scroll"><table className="orders-table"><thead><tr>{["Product", "Original Purchased", "Received", "Consumed", "Current Fulfillable", "Cancel", "Remaining"].map(label => <th key={label}>{label}</th>)}</tr></thead><tbody>{order.lines.map(line => { const batch = line.inventoryBatches[0]; const consumed = (batch?.quantitySold ?? 0) + (batch?.quantityConverted ?? 0); const original = order.amendments?.flatMap(item => item.changes).find(item => item.orderLineId === line.id)?.oldQuantity ?? line.quantityPurchased; return <tr key={line.id}><td>{line.purchasedProduct?.name ?? line.id}</td><td>{original}</td><td>{batch?.quantityReceived ?? 0}</td><td>{consumed}</td><td>{line.quantityPurchased}</td><td><input aria-label={`Cancel ${line.purchasedProduct?.name ?? line.id}`} type="number" min="0" max={line.quantityPurchased} step="1" disabled={consumed > 0 || !line.quantityPurchased} value={quantities[line.id] ?? ""} onChange={event => setQuantities({ ...quantities, [line.id]: event.target.value })} /></td><td>{line.quantityPurchased - Number(quantities[line.id] || 0)}</td></tr>; })}</tbody></table></div>
    <label>Reason<input maxLength={200} value={reason} onChange={event => setReason(event.target.value)} /></label><label>Notes (optional)<textarea maxLength={2000} value={notes} onChange={event => setNotes(event.target.value)} /></label><label>Settlement<select value={settlementType} onChange={event => setSettlement(event.target.value)}><option value="">Choose settlement</option><option value="SUPPLIER_CREDIT">Supplier Credit</option><option value="CASH_REFUND">Cash Refund</option></select></label></fieldset>
    {preview && <section className="purchasing-panel"><h3>Review amendment</h3><p>Remaining inventory cost: {money(preview.newOrderTotal)}</p><p>{settlementType === "SUPPLIER_CREDIT" ? "Supplier credit created" : "Cash refunded"}: {money(preview.settlementAmount)}</p><p>Cash / Funds change: {settlementType === "SUPPLIER_CREDIT" ? "$0.00" : money(preview.settlementAmount)}</p></section>}{error && <p role="alert">{error}</p>}
    </div><footer className="orders-review-actions"><button type="button" className="secondary-button" disabled={busy} onClick={onClose}>Cancel</button><button type="button" className="primary-button" disabled={busy || !reason.trim() || !settlementType} onClick={() => void submit()}>{busy ? "Saving?" : preview ? "Confirm Amendment" : "Preview Amendment"}</button></footer></div></div>;
}
