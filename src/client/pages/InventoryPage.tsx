import type { InventorySummaryItem as InventoryItem } from "../queries/adminTypes";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { adminQuery } from "../queries/adminQueries";
import { setConfirmedAdminData, useAdminInvalidation } from "../queries/queryClient";
import { DEFAULT_INVENTORY_FILTER, DEFAULT_INVENTORY_SORT, MAX_REORDER_POINT, needsReorder, selectInventory, physicalStock, estimates, validReorderPoint } from "../../shared/inventoryOperations";
import type { InventoryFilter, InventorySort, SheetColumn } from "../../shared/inventoryOperations";
import "./InventoryPage.css";
import { adminFetch } from "../adminFetch";
import { controlStyle } from "../components/uiStyles";
import { Fragment, useEffect, useState, useRef } from "react";
import type { ReactNode } from "react";
import PublicListingManager from "../components/PublicListingManager";

type PackInventoryItem = {
  sourceBoxProductId: number;
  itemId: string;
  sourceBoxProductName: string;
  packDisplayName: string;
  packsOnHand: number;
  remainingCostBasis: number;
  costPerPack: number;
  defaultPackPrice: number | null;
  expectedRetailValue: number | null;
  potentialGrossProfit: number | null;
  potentialGrossMargin: number | null;
  poolCount: number;
};

type PackBreakdownPreview = {
  availableBoxes: number;
  quantityBoxes: number;
  packsPerBox: number;
  packDisplayName: string;
  packsCreated: number;
  transferredCostBasis: number;
  costPerPack: number;
  defaultPackPrice: number | null;
  expectedRetailValue: number | null;
};

type InventoryDetail = {
  product: {id: number; itemId: string; name: string};
  batches: {
    batchId: number;
    orderNumber: string;
    orderDate: string;
    quantityPurchased: number;
    quantityReceived: number;
    quantityInbound: number;
    quantitySold: number;
    quantityConverted: number;
    quantityRemaining: number;
    landedCost: number;
    landedUnitCost: number;
    allocatedCost: number;
    remainingValue: number;
    onHandValue: number;
    inboundValue: number;
    correctionCount: number;
    corrections: Array<{
      id: number;
      reason: string;
      notes: string | null;
      createdAt: string;
      oldOrderTotal: number;
      newOrderTotal: number;
      changes: Array<{ id: number; field: string; oldValue: number; newValue: number }>;
    }>;
  }[];
};

const usd = new Intl.NumberFormat("en-US", {
  style: "currency", currency: "USD",
});
const money = (value: number) => usd.format(value);

export default function InventoryPage() {
  const invalidate = useAdminInvalidation();
  const [search, setSearch] = useState("");
  const [sort, setSort] = useState<InventorySort>(DEFAULT_INVENTORY_SORT);
  const [stockFilter, setStockFilter] = useState<InventoryFilter>(DEFAULT_INVENTORY_FILTER);
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [showPublicListings, setShowPublicListings] = useState(false);
  const [breakdown, setBreakdown] = useState<InventoryItem | null>(null);
  const [editingReorder, setEditingReorder] = useState<number | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  const client = useQueryClient();
  const inventory = useQuery(adminQuery.ownedInventory());
  const packs = useQuery(adminQuery.ownedPackInventory<PackInventoryItem[]>());
  const batches = useQuery({ ...adminQuery.inventoryDetail<InventoryDetail>(selectedId), enabled: selectedId !== null });
  const items = (inventory.data ?? []).filter(item => item.productType === "SEALED");
  const sellingItems = items.filter(item => item.catalogEligible);
  const packInventory = packs.data ?? [];
  const detail = batches.data ?? null;
  const detailError = batches.error?.message ?? null;
  const error = inventory.error?.message ?? packs.error?.message;
  const loading = inventory.isFetching || packs.isFetching;
  const ready = inventory.data !== undefined && packs.data !== undefined;
  function refreshInventory() {
    void inventory.refetch();
    void packs.refetch();
    if (selectedId !== null) void batches.refetch();
  }

  const visibleItems = selectInventory(stockFilter === "reorder" ? sellingItems : items, stockFilter, sort, search);
  // Sum monetary API values in cents; batch accounting remains on the backend.
  const totalValue = (items.reduce((sum, item) => sum + Math.round(item.inventoryValue * 100), 0) +
    packInventory.reduce((sum, item) => sum + Math.round(item.remainingCostBasis * 100), 0)) / 100;
  const totalOnHandValue = (items.reduce((sum, item) => sum + Math.round(item.onHandInventoryValue * 100), 0) +
    packInventory.reduce((sum, item) => sum + Math.round(item.remainingCostBasis * 100), 0)) / 100;
  const totalInboundValue = items.reduce((sum, item) => sum + Math.round(item.inboundInventoryValue * 100), 0) / 100;
  const totalRetail = (items.reduce((sum, item) => sum + Math.round(item.retailValue * 100), 0) +
    packInventory.reduce((sum, item) => sum + Math.round((item.expectedRetailValue ?? 0) * 100), 0)) / 100;

  const pricedCost = (items.reduce((sum, item) => sum + (item.expectedSalePrice == null ? 0 : Math.round(item.onHandInventoryValue * 100)), 0) +
    packInventory.reduce((sum, item) => sum + (item.expectedRetailValue == null ? 0 : Math.round(item.remainingCostBasis * 100)), 0)) / 100;

  return (
    <div className="inventory-page">
      <div className="page-heading">
        <div><h2>Sealed Inventory</h2><p>Owned inventory is recorded at finalization; only received units are physically available.</p></div>
        <div className="inventory-page-actions">
          <button className="primary-button" type="button" onClick={() => setShowPublicListings(true)}>Manage Public Listings</button>
          <button className="secondary-button" type="button" disabled={loading} onClick={refreshInventory}>Refresh</button>
        </div>
      </div>
      {error && <p role="alert">{error}</p>}
      {message && <p className="inventory-success" role="status">{message}</p>}
      {loading && <p role="status">{ready ? "Refreshing inventory..." : "Loading inventory..."}</p>}
      {ready && <>
        <details className="inventory-financial-summary"><summary>Inventory value and retail estimates</summary><div className="metric-grid inventory-metrics">
          <Metric detail="Received sealed stock and derived packs" label="On-Hand Inventory at Cost" value={money(totalOnHandValue)} />
          <Metric detail="Owned inventory still on the way" label="Inventory In Transit at Cost" value={money(totalInboundValue)} />
          <Metric detail="On hand + in transit" label="Total Owned Inventory Cost" value={money(totalValue)} />
          <Metric detail="Priced on-hand products and packs only" label="Expected Retail Value" value={money(totalRetail)} />
          <Metric detail={totalRetail > 0 ? `${((totalRetail - pricedCost) / totalRetail * 100).toFixed(1)}% potential margin` : "Margin unavailable without retail value"} label="Potential Gross Profit" value={money(totalRetail - pricedCost)} />
        </div></details>
        <section className="panel">
          <div className="panel-header inventory-toolbar">
            <input aria-label="Search inventory" placeholder="Search Item ID or product" value={search} onChange={(event) => setSearch(event.target.value)} style={controlStyle} />
            <select className="stock-mobile-sort" aria-label="Sort inventory" style={controlStyle}
              value={typeof sort === "object" ? sort.column + (sort.descending ? "-" : "+") : "quantity-"}
              onChange={event => setSort({ column: event.target.value.slice(0, -1) as SheetColumn, descending: event.target.value.endsWith("-") })}>
              {columns.map(([key, label]) => <Fragment key={key}>
                <option value={key + "-"}>{label} (descending)</option><option value={key + "+"}>{label} (ascending)</option>
              </Fragment>)}
            </select>
            <div className="inventory-quick-filters" role="group" aria-label="Stock filter">
              {([["stock", "In Stock"], ["all", "All"], ["reorder", "Needs Reorder"], ["out", "Out of Stock"], ["inbound", "Inbound"]] as const).map(([value, label]) =>
                <button type="button" key={value} aria-pressed={stockFilter === value} onClick={() => setStockFilter(value)}>{label}{value === "reorder" && " (" + sellingItems.filter(needsReorder).length + ")"}</button>)}
            </div>
          </div>
          <div className="inventory-caption">{visibleItems.length} of {items.length} products
            <span data-stock="Plenty">Plenty</span><span data-stock="Low">Low</span>
            <span data-stock="Dangerously Low">Dangerously low</span><span data-stock="Out of Stock">Out of stock</span>
            <span>Reorder accounts for inbound units</span><span>Click a sale price to edit. Clear to unset.</span>
          </div>
          {visibleItems.length === 0 ? <div className="empty-state"><strong>{items.length === 0 ? "No sealed inventory yet" : "No matching products"}</strong><p>{items.length === 0 ? "Create a sellable sealed product to start tracking stock." : "Try another search or stock filter."}</p></div> :
            <div className="table-scroll"><table className="inventory-table">
              <thead><tr>{columns.map(([column, label]) => {
                const active = typeof sort === "object" ? sort.column === column : column === "quantity";
                const descending = typeof sort === "object" ? sort.descending : true;
                return <th key={column} aria-sort={active ? descending ? "descending" : "ascending" : "none"}>
                  <button type="button" onClick={() => setSort({ column, descending: active ? !descending : column !== "product" })}>
                    {label}{active && (descending ? " \u2193" : " \u2191")}
                  </button>
                </th>;
              })}</tr></thead>
              <tbody>{visibleItems.map((item) => <Fragment key={item.productId}>
              <StockRow item={item} expanded={selectedId === item.productId}
                toggle={() => setSelectedId(selectedId === item.productId ? null : item.productId)}>
                <details className="inventory-row-actions"><summary aria-label={`Actions for ${item.productName}`}>&hellip;</summary><div>
                  <button type="button" aria-expanded={selectedId === item.productId} aria-controls={`inventory-batches-${item.productId}`} onClick={() => {
                    setSelectedId(selectedId === item.productId ? null : item.productId);
                  }}>{selectedId === item.productId ? "Hide batches" : `View batches (${item.batchCount})`}</button>
                  {item.catalogEligible && <button type="button" onClick={() => setEditingReorder(item.productId)}>Edit reorder point</button>}
                  {item.catalogEligible && item.unitType === "BOX" && <button type="button" disabled={item.unitsOnHand <= 0} onClick={() => { setMessage(null); setBreakdown(item); }}>Break Down</button>}
                </div></details>
              </StockRow>
              {editingReorder === item.productId && <tr className="inventory-detail-row"><td colSpan={7}>
                <ReorderPointEditor key={item.productId} item={item} onClose={() => setEditingReorder(null)} onSaved={(reorderPoint) => {
                  for (const { queryKey } of [adminQuery.inventory(), adminQuery.ownedInventory()]) {
                    setConfirmedAdminData(client, queryKey, current => current?.map(product =>
                      product.productId === item.productId ? { ...product, reorderPoint } : product
                    ));
                  }
                  setEditingReorder(null); setMessage(`Reorder point saved for ${item.productName}.`);
                  invalidate("recommendations");
                }} />
              </td></tr>}
              {selectedId === item.productId && <tr className="inventory-detail-row">
                <td colSpan={7} className="inventory-expanded">
                  <section id={`inventory-batches-${item.productId}`} aria-label={`Batches for ${item.productName}`}
                    className="inventory-batch-section">
                    <h4 style={{margin: "0 0 6px", color: "#e5e5e7"}}>{item.productName} — Purchase Batches</h4>
                    <p style={{margin: "0 0 16px", color: "#898a91", fontSize: "12px"}}>Oldest purchase first (FIFO). Each batch keeps its own historical cost.</p>
                    {detailError && <p role="alert">{detailError} <button type="button" className="secondary-button" onClick={() => void batches.refetch()}>Retry</button></p>}
                    {!detail || detail.product.id !== item.productId ?
                      (!detailError && <p role="status">Loading batches...</p>) : detail.batches.length === 0 ?
                      <p>No inventory batches yet.</p> :
                      <div style={{display: "grid", gap: "12px"}}>
                        {detail.batches.map((batch) => <article key={batch.batchId}
                          className="inventory-batch-card">
                          <div style={{display: "flex", justifyContent: "space-between", flexWrap: "wrap", gap: "8px", marginBottom: "14px"}}>
                            <strong style={{fontSize: "13px", color: "#e5e5e7"}}>Batch #{batch.batchId} · {batch.orderNumber}</strong>
                            <span style={{fontSize: "12px", color: "#a7a7ad"}}>Purchased {batch.orderDate.slice(0, 10)}{batch.quantityRemaining === 0 ? " · Depleted" : ""}</span>
                          </div>
                          <dl className="inventory-batch-values">
                            <BatchValue label="Purchased / Owned" value={String(batch.quantityPurchased)} />
                            <BatchValue label="Physically Received" value={String(batch.quantityReceived)} />
                            <BatchValue label="Inbound" value={String(batch.quantityInbound)} />
                            <BatchValue label="Sold" value={String(batch.quantitySold)} />
                            <BatchValue label="Converted to Packs" value={String(batch.quantityConverted)} />
                            <BatchValue label="On Hand" value={String(batch.quantityRemaining)} />
                            <BatchValue label="Original Landed Cost" value={money(batch.landedCost)} />
                            <BatchValue label="Cost per Unit" value={money(batch.landedUnitCost)} />
                            <BatchValue label="COGS Allocated" value={money(batch.allocatedCost)} />
                            <BatchValue label="On-Hand Cost" value={money(batch.onHandValue)} />
                            <BatchValue label="Inbound Cost" value={money(batch.inboundValue)} />
                            <BatchValue label="Total Owned Cost" value={money(batch.remainingValue)} />
                          </dl>
                          {batch.correctionCount > 0 && <details className="inventory-correction-history"><summary><span className="orders-corrected-badge">Corrected{batch.correctionCount > 1 ? ` ×${batch.correctionCount}` : ""}</span> View cost history</summary><div>{batch.corrections.map((correction, index) => <article key={correction.id}><strong>Correction #{index + 1} · {correction.reason}</strong><small>{new Date(correction.createdAt).toLocaleDateString()} · Order total {money(correction.oldOrderTotal)} → {money(correction.newOrderTotal)}</small>{correction.changes.map(change => <span key={change.id}>{inventoryCorrectionLabel(change.field)}: {inventoryCorrectionValue(change.field, change.oldValue)} → {inventoryCorrectionValue(change.field, change.newValue)}</span>)}</article>)}</div></details>}
                        </article>)}
                      </div>}
                  </section>
                </td>
              </tr>}
              </Fragment>)}
            </tbody></table></div>}
        </section>
        <PackInventorySection items={packInventory} />
      </>}
      {showPublicListings && (
        <PublicListingManager onClose={() => setShowPublicListings(false)} />
      )}
      {breakdown && <PackBreakdownModal item={breakdown} onClose={() => setBreakdown(null)} onComplete={(text) => {
        setBreakdown(null);
        setMessage(text);
        setSelectedId(null);
        invalidate("inventory", "position", "recommendations");
      }} />}
    </div>
  );
}

function Metric({label, value, detail}: {label: string; value: string; detail: string}) {
  return <article className="metric-card"><span className="metric-label">{label}</span><strong className="metric-value">{value}</strong><span className="metric-detail">{detail}</span></article>;
}

function BatchValue({label, value}: {label: string; value: string}) {
  return <div>
    <dt style={{color: "#898a91", fontSize: "11px", marginBottom: "5px"}}>{label}</dt>
    <dd style={{margin: 0, color: "#e5e5e7", fontSize: "13px", fontVariantNumeric: "tabular-nums"}}>{value}</dd>
  </div>;
}

const columns: [SheetColumn, string][] = [
  ["product", "Product"], ["quantity", "Quantity"], ["cost", "Avg Landed Cost"],
  ["price", "Expected Sale Price"], ["profit", "Profit / Unit"], ["margin", "Margin"], ["total", "Total Expected Profit"],
];

function StockRow({ item, expanded, toggle, children }: {
  item: InventoryItem; expanded: boolean; toggle: () => void; children: ReactNode;
}) {
  const client = useQueryClient();
  const invalidate = useAdminInvalidation();
  const [draft, setDraft] = useState<string | null>(null);
  const [status, setStatus] = useState("");
  const [failure, setFailure] = useState("");
  const editing = useRef(false);
  const originalPrice = useRef<number | null>(null);
  useEffect(() => {
    if (status !== "Saved") return;
    const timer = window.setTimeout(() => setStatus(""), 1800);
    return () => window.clearTimeout(timer);
  }, [status]);
  const confirmed = item.expectedSalePrice ?? null;
  const price = draft === null ? confirmed : draft.trim() === "" ? null : Number(draft);
  const valid = draft === null || price === null || (Number.isFinite(price) && /^(?:\d+\.?\d{0,2}|\.\d{1,2})$/.test(draft.trim()) && price >= 0 && price <= 99999999.99);
  const { cost, profit, margin, total } = estimates(item, valid ? price : confirmed);
  const condition = physicalStock(item);
  const label = "Expected sale price for " + item.productName;
  const amount = (value: number | null) => value === null ? "\u2014" : money(value);

  async function commit() {
    if (!editing.current) return;
    editing.current = false;
    if (!valid) { setDraft(null); setFailure("Use up to two decimals. Retry."); return; }
    if (price === originalPrice.current || price === confirmed) { setDraft(null); return; }
    setStatus("Saving...");
    try {
      const response = await adminFetch(`/api/inventory/${item.productId}/expected-sale-price`, {
        method: "PATCH", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ expectedSalePrice: price, previousPrice: originalPrice.current }),
      });
      if (response.status === 409) invalidate("inventory", "products");
      const result = await response.json();
      if (!response.ok || result.expectedSalePrice !== price || result.productId !== item.productId) {
        throw new Error(result.error ?? "Price not confirmed.");
      }
      for (const { queryKey } of [adminQuery.inventory(), adminQuery.ownedInventory()]) {
        setConfirmedAdminData(client, queryKey, current => current?.map(row => {
          if (row.productId !== item.productId) return row;
          const retailValue = Math.round((price ?? 0) * 100) * row.unitsOnHand / 100;
          const potentialGrossProfit = retailValue - row.onHandInventoryValue;
          return { ...row, expectedSalePrice: price, retailValue, potentialGrossProfit,
            potentialGrossMargin: retailValue ? potentialGrossProfit / retailValue : 0 };
        }));
      }
      invalidate("products", "inventory", "position", "recommendations");
      setStatus("Saved");
    } catch (error) {
      setStatus("");
      setFailure(error instanceof Error ? error.message : "Save failed. Retry.");
    } finally {
      setDraft(null);
    }
  }

  return <tr className="expandable-row" aria-selected={expanded} onClick={event => {
    if (!(event.target as HTMLElement).closest("button, a, input, select, summary, details")) toggle();
  }}>
    <td data-label="Product"><div className="stock-product">{children}<div><strong>{item.productName}</strong>
      <small className="inventory-item-id">{item.itemId}{!item.catalogEligible && " / Outside selling catalog"}
        {item.unitsInbound > 0 && ` / ${item.unitsInbound} inbound`}</small></div></div></td>
    <td data-label="Quantity"><strong className="inventory-on-hand" data-stock={condition}
      title={`${condition}. Reorder point: ${item.reorderPoint}. ${item.catalogEligible && needsReorder(item) ? "Needs reorder" : ""}`}
      aria-label={`${item.unitsOnHand} on hand, ${condition}`}>{item.unitsOnHand}</strong></td>
    <td data-label="Avg Landed Cost">{amount(cost)}</td>
    <td data-label="Expected Sale Price">{draft === null || status === "Saving..." ? <button className="stock-price" type="button" aria-label={label + ": " + (price === null ? "Unset" : money(price))}
      disabled={status === "Saving..."} onClick={() => {
        setFailure(""); setStatus(""); editing.current = true; originalPrice.current = confirmed; setDraft(confirmed?.toFixed(2) ?? "");
      }}>{price === null ? "Set price" : money(price)}</button> :
      <input className="stock-price" aria-label={label} inputMode="decimal" autoFocus onFocus={e => e.target.select()}
        value={draft} aria-invalid={!valid} onChange={e => setDraft(e.target.value)} onBlur={() => void commit()}
        onKeyDown={e => {
          if (e.key === "Escape") { editing.current = false; setDraft(null); }
          if (e.key === "Enter") { e.preventDefault(); void commit(); }
        }} />}
      {status && <small role="status">{status}</small>}
      {failure && <small role="alert">{failure}</small>}
    </td>
    <td data-label="Profit / Unit" className={profit !== null && profit < 0 ? "loss" : ""}>{amount(profit)}</td>
    <td data-label="Margin" className={margin !== null && margin < 0 ? "loss" : ""}>{margin === null ? "\u2014" : margin.toFixed(1) + "%"}</td>
    <td data-label="Total Expected Profit" className={total !== null && total < 0 ? "loss" : ""}>{amount(total)}</td>
  </tr>;
}

function inventoryCorrectionLabel(field: string) {
  return ({ SHIPPING_COST: "Shipping", TARIFF_COST: "Tariffs", OTHER_COST: "Other Cost", ADJUSTMENT: "Adjustment", PRODUCT_COST: "Product Cost", LANDED_COST: "Landed Cost", LANDED_UNIT_COST: "Landed Cost / Unit" } as Record<string, string>)[field] ?? field;
}

function inventoryCorrectionValue(field: string, value: number) {
  return field === "LANDED_UNIT_COST" ? `$${value.toFixed(6)}` : money(value);
}

function PackInventorySection({items}: {items: PackInventoryItem[]}) {
  const totalPacks = items.reduce((sum, item) => sum + item.packsOnHand, 0);
  const totalCost = items.reduce((sum, item) => sum + Math.round(item.remainingCostBasis * 100), 0) / 100;
  return <section className="panel pack-inventory-panel" aria-labelledby="pack-inventory-title">
    <div className="panel-header pack-inventory-header"><div><span>Inventory transformation</span><h3 id="pack-inventory-title">Pack Inventory</h3><p>Current PackPool inventory prepared from sealed boxes. This is a breakout of inventory already included in the totals above.</p></div><div><strong>{totalPacks}</strong><span>Packs on hand</span><small>{money(totalCost)} cost basis</small></div></div>
    {items.length === 0 ? <div className="empty-state"><strong>No pack inventory yet</strong><p>Use Break Down on a Box product to configure and prepare packs before a Show.</p></div> : <div className="table-scroll"><table className="pack-inventory-table">
      <thead><tr><th>Derived Pack Inventory</th><th>Packs On Hand</th><th>Remaining Cost</th><th>Cost / Pack</th><th>Default Price</th><th>Expected Retail</th><th>Potential Profit</th><th>Potential Margin</th></tr></thead>
      <tbody>{items.map(item => <tr key={item.sourceBoxProductId}><td><strong>{item.packDisplayName}</strong><small>From {item.sourceBoxProductName} · {item.itemId} · {item.poolCount} pool{item.poolCount === 1 ? "" : "s"}</small></td><td>{item.packsOnHand}</td><td>{money(item.remainingCostBasis)}</td><td>{money(item.costPerPack)}</td><td>{item.defaultPackPrice === null ? "—" : money(item.defaultPackPrice)}</td><td>{item.expectedRetailValue === null ? "—" : money(item.expectedRetailValue)}</td><td>{item.potentialGrossProfit === null ? "—" : money(item.potentialGrossProfit)}</td><td>{item.potentialGrossMargin === null ? "—" : `${(item.potentialGrossMargin * 100).toFixed(1)}%`}</td></tr>)}</tbody>
    </table></div>}
  </section>;
}

function PackBreakdownModal({item, onClose, onComplete}: {
  item: InventoryItem;
  onClose: () => void;
  onComplete: (message: string) => void;
}) {
  const initiallyConfigured = item.packsPerBox !== null && item.packDisplayName !== null;
  const [quantity, setQuantity] = useState("1");
  const [packsPerBox, setPacksPerBox] = useState(item.packsPerBox?.toString() ?? "");
  const [packDisplayName, setPackDisplayName] = useState(item.packDisplayName ?? item.productName.replace(/\s+Box$/i, "") + " Pack");
  const [defaultPackPrice, setDefaultPackPrice] = useState(item.defaultPackPrice?.toString() ?? "");
  const [preview, setPreview] = useState<PackBreakdownPreview | null>(null);
  const [previewing, setPreviewing] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const amount = Number(quantity);
    const packCount = Number(packsPerBox);
    const packPrice = defaultPackPrice === "" ? null : Number(defaultPackPrice);
    if (!Number.isSafeInteger(amount) || amount <= 0 || amount > item.unitsOnHand) {
      setPreview(null);
      setPreviewing(false);
      setError(`Enter a whole number from 1 to ${item.unitsOnHand}.`);
      return;
    }
    if (!Number.isSafeInteger(packCount) || packCount <= 0 || !packDisplayName.trim()) {
      setPreview(null);
      setPreviewing(false);
      setError(null);
      return;
    }
    if (packPrice !== null && (!Number.isFinite(packPrice) || packPrice < 0)) {
      setPreview(null);
      setPreviewing(false);
      setError("Default pack price must be a valid non-negative amount.");
      return;
    }
    const controller = new AbortController();
    const timeout = window.setTimeout(async () => {
      try {
        setPreviewing(true);
        setError(null);
        const response = await adminFetch("/api/pack-pools/break-down-preview", {
          method: "POST",
          headers: {"Content-Type": "application/json"},
          body: JSON.stringify({
            sourceBoxProductId: item.productId,
            quantityBoxes: amount,
            ...(!initiallyConfigured ? {
              packsPerBox: packCount,
              packDisplayName: packDisplayName.trim(),
              defaultPackPrice: packPrice,
            } : {}),
          }),
          signal: controller.signal,
        });
        const body = await response.json().catch(() => null);
        if (!response.ok) throw new Error(body?.error ?? "Breakdown preview could not be calculated.");
        if (!controller.signal.aborted) setPreview(body as PackBreakdownPreview);
      } catch (cause) {
        if (!controller.signal.aborted) {
          setPreview(null);
          setError(cause instanceof Error ? cause.message : "Breakdown preview could not be calculated.");
        }
      } finally {
        if (!controller.signal.aborted) setPreviewing(false);
      }
    }, 150);
    return () => { window.clearTimeout(timeout); controller.abort(); };
  }, [defaultPackPrice, initiallyConfigured, item.productId, item.unitsOnHand, packDisplayName, packsPerBox, quantity]);

  async function confirm() {
    const amount = Number(quantity);
    if (!preview || preview.quantityBoxes !== amount) return;
    try {
      setSaving(true);
      setError(null);
      const response = await adminFetch("/api/pack-pools/break-down", {
        method: "POST",
        headers: {"Content-Type": "application/json"},
        // No Show Visit is sent: this creates normal prep inventory.
        body: JSON.stringify({
          sourceBoxProductId: item.productId,
          quantityBoxes: amount,
          ...(!initiallyConfigured ? {
            packsPerBox: Number(packsPerBox),
            packDisplayName: packDisplayName.trim(),
            defaultPackPrice: defaultPackPrice === "" ? null : Number(defaultPackPrice),
          } : {}),
        }),
      });
      const body = await response.json().catch(() => null);
      if (!response.ok) throw new Error(body?.error ?? "Box inventory could not be broken down.");
      onComplete(`Converted ${amount} × ${item.productName} into ${preview.packsCreated} ${preview.packDisplayName}.`);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Box inventory could not be broken down.");
      setSaving(false);
    }
  }

  return <div className="modal-backdrop inventory-breakdown-backdrop" role="presentation" onMouseDown={event => { if (event.target === event.currentTarget && !saving) onClose(); }}>
    <section className="modal-surface inventory-breakdown-modal" role="dialog" aria-modal="true" aria-labelledby="inventory-breakdown-title">
      <header><div><span>Inventory transformation</span><h2 id="inventory-breakdown-title">Break Down Box</h2><p>Transfer sealed box inventory and its exact FIFO cost basis into Pack Inventory.</p></div><button type="button" aria-label="Close" disabled={saving} onClick={onClose}>×</button></header>
      <div className="inventory-breakdown-body">
        <div className="inventory-breakdown-products"><div><span>Source Box</span><strong>{item.productName}</strong><small>{item.unitsOnHand} currently available</small></div><b aria-hidden="true">→</b><div><span>Derived Pack Inventory</span><strong>{packDisplayName.trim() || "Configure below"}</strong><small>{packsPerBox ? `1 Box = ${packsPerBox} Packs` : "Pack metadata required"}</small></div></div>
        {!initiallyConfigured && <div className="inventory-breakdown-configuration">
          <strong>Configure this Box</strong><p>This configuration is saved on the Box Product and reused for future breakdowns.</p>
          <label><span>Packs per Box</span><input type="number" min="1" step="1" value={packsPerBox} disabled={saving} onChange={event => setPacksPerBox(event.target.value)} placeholder="18" /></label>
          <label><span>Pack Display Name</span><input value={packDisplayName} maxLength={160} disabled={saving} onChange={event => setPackDisplayName(event.target.value)} placeholder="Gem 6 Pack" /></label>
          <label><span>Default Pack Price <small>Optional</small></span><input type="number" min="0" step="0.01" value={defaultPackPrice} disabled={saving} onChange={event => setDefaultPackPrice(event.target.value)} placeholder="0.00" /></label>
        </div>}
        <label className="inventory-breakdown-quantity"><span>Boxes to break down</span><input type="number" min="1" max={item.unitsOnHand} step="1" value={quantity} disabled={saving} onChange={event => setQuantity(event.target.value)} /></label>
        {previewing ? <p className="inventory-breakdown-loading" role="status">Calculating FIFO cost transfer…</p> : preview && <dl className="inventory-breakdown-preview">
          <BreakdownValue label="Packs Created" value={String(preview.packsCreated)} />
          <BreakdownValue label="Transferred FIFO Cost" value={money(preview.transferredCostBasis)} />
          <BreakdownValue label="Cost per Pack" value={money(preview.costPerPack)} />
          <BreakdownValue label="Default Pack Price" value={preview.defaultPackPrice === null ? "Not set" : money(preview.defaultPackPrice)} />
          <BreakdownValue label="Expected Retail Created" value={preview.expectedRetailValue === null ? "Unavailable" : money(preview.expectedRetailValue)} />
        </dl>}
        <p className="inventory-breakdown-note">This moves inventory cost only. It creates no Sale, revenue, or FundEntry and is not attached to a Show.</p>
        {error && <p className="inventory-breakdown-error" role="alert">{error}</p>}
      </div>
      <footer><button type="button" className="secondary-button" disabled={saving} onClick={onClose}>Cancel</button><button type="button" className="primary-button" disabled={saving || previewing || !preview} onClick={() => void confirm()}>{saving ? "Breaking Down…" : preview ? `${initiallyConfigured ? "Break Down" : "Save & Break Down"} — Create ${preview.packsCreated} Packs` : initiallyConfigured ? "Break Down" : "Save & Break Down"}</button></footer>
    </section>
  </div>;
}

function BreakdownValue({label, value}: {label: string; value: string}) {
  return <div><dt>{label}</dt><dd>{value}</dd></div>;
}

function ReorderPointEditor({ item, onClose, onSaved }: { item: InventoryItem; onClose: () => void; onSaved: (value: number) => void }) {
  const [value, setValue] = useState(String(item.reorderPoint));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  return <form className="inventory-reorder-editor" onSubmit={async event => {
    event.preventDefault();
    const point = Number(value);
    if (!value.trim() || !validReorderPoint(point)) { setError(`Enter a whole number from 0 to ${MAX_REORDER_POINT}.`); return; }
    setSaving(true); setError(null);
    try {
      const response = await adminFetch(`/api/inventory/${item.productId}/reorder-point`, {
        method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ reorderPoint: point }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error ?? "Reorder point could not be saved.");
      onSaved(result.reorderPoint);
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Reorder point could not be saved."); setSaving(false); }
  }}>
    <label htmlFor={`reorder-${item.productId}`}>Reorder point for {item.productName}</label>
    <p>Flag stock at or below this quantity. Incoming units that bring stock above this point clear Needs Reorder.</p>
    <input id={`reorder-${item.productId}`} aria-invalid={!!error} aria-describedby={error ? `reorder-error-${item.productId}` : undefined} autoFocus type="number" min={0} max={MAX_REORDER_POINT} step={1} required value={value} disabled={saving} onChange={event => setValue(event.target.value)} />
    <button className="primary-button" disabled={saving} type="submit">{saving ? "Saving..." : "Save reorder point"}</button>
    <button className="secondary-button" disabled={saving} type="button" onClick={onClose}>Cancel</button>
    {error && <p id={`reorder-error-${item.productId}`} role="alert">{error}</p>}
  </form>;
}
