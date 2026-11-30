import { notifyBusinessChange, useLatestRead } from "../businessRefresh";
import { SupplierCreditsPanel, useSupplierCredits, OrderSupplier, CreditFunding, AmendOrderModal, OrderAmendmentHistory } from "../components/OrderPurchasing";
import type { CreditApplication, Amendment } from "../components/OrderPurchasing";
import { adminFetch } from "../adminFetch";
import { inputStyle, secondaryButtonStyle } from "../components/uiStyles";
import ProductModal from "../components/ProductModal";
import { resolveOrderInventory } from "../../shared/orderConversion";
import { analyzeLandedCosts } from "../../shared/landedCostAnalysis";
import {
  Fragment,
  useEffect,
  useRef,
  useState,
} from "react";

import type {
  FormEvent,
  ReactNode,
} from "react";
import type { LandedCostMethod } from "../../shared/landedCostAnalysis";

// ---------------------------------------------------------
// TYPES
// ---------------------------------------------------------

type Product = {
  id: number;
  itemId: string;
  name: string;
  displayName: string | null;
  shortDescription: string | null;
  imageUrl: string | null;
  type: "SEALED" | "SINGLE";
  unitType: "CASE" | "BOX" | "ITEM";
  parentProductId: number | null;
  quantityPerParent: number | null;
  sellable: boolean;
  active: boolean;
  expectedSalePrice: string | number | null;
  publicVisible: boolean;
  publicPrice: string | number | null;
  featured: boolean;
  packsPerBox: number | null;
  packDisplayName: string | null;
  defaultPackPrice: string | number | null;
};

type OrderStatus =
  | "DRAFT"
  | "FINALIZED";

type OrderReceivingStatus = "CANCELED" | "DRAFT" | "ORDERED" | "ON_THE_WAY" | "PARTIALLY_DELIVERED" | "DELIVERED";

type OrderInventoryBatch = {
  id: number;
  quantityPurchased: number;
  quantityReceived: number;
  quantitySold: number;
  quantityConverted: number;
  receiptEvents: Array<{
    id: number;
    type: "RECEIVED" | "RECLASSIFIED_INBOUND";
    quantityDelta: number;
    occurredAt: string;
  }>;
};

type OrderCorrectionChange = {
  id: number;
  orderLineId: number | null;
  field: string;
  oldValue: string | number;
  newValue: string | number;
};

type OrderCorrection = {
  id: number;
  reason: string;
  notes: string | null;
  oldOrderTotal: string | number;
  newOrderTotal: string | number;
  fundImpact: string | number;
  createdAt: string;
  changes: OrderCorrectionChange[];
  fundEntry: { id: number; amount: string | number } | null;
};

type OrderCorrectionPreview = {
  oldProductCost: number;
  newProductCost: number;
  oldOrderTotal: number;
  newOrderTotal: number;
  inventoryValueImpact: number;
  fundImpact: number;
  lines: Array<{
    orderLineId: number;
    oldProductCost: number;
    newProductCost: number;
    oldLandedCost: number;
    newLandedCost: number;
    oldLandedUnitCost: number;
    newLandedUnitCost: number;
  }>;
};

type OrderLine = {
  id: number;
  orderId: number;
  purchasedProductId: number;
  sellableProductId: number;
  quantityPurchased: number;
  productCost: string | number;
  sellableQuantity: number;
  landedCost: string | number | null;
  landedUnitCost: string | number | null;

  purchasedProduct?: Product;
  sellableProduct?: Product;
  inventoryBatches: OrderInventoryBatch[];
};

type Order = {
  supplierName: string | null;
  amendments: Amendment[];
  fundEntry: { amount: string } | null;
  creditApplications: Array<{ amountApplied: string }>;
  id: number;
  orderNumber: string;
  orderDate: string;

  shippingCost: string | number;
  tariffCost: string | number;
  otherCost: string | number;
  adjustment: string | number;

  notes: string | null;

  status: OrderStatus;
  finalizedAt: string | null;
  inTransitAt: string | null;
  receivingStatus: OrderReceivingStatus;
  receivingTotals: { purchased: number; received: number; inbound: number };

  createdAt: string;
  updatedAt: string;

  lines: OrderLine[];
  corrections: OrderCorrection[];
};

type NewOrderForm = {
  orderDate: string;
  shippingCost: string;
  tariffCost: string;
  otherCost: string;
  adjustment: string;
  notes: string;
};

type NewLineForm = {
  purchasedProductId: string;
  quantityPurchased: string;
  priceEach: string;
};

type StatusFilter =
  | "ALL"
  | "DRAFT"
  | "FINALIZED";

// ---------------------------------------------------------
// FORMATTERS
// ---------------------------------------------------------

function money(
  value:
    | string
    | number
    | null
    | undefined
) {
  return new Intl.NumberFormat(
    "en-US",
    {
      style: "currency",
      currency: "USD",
    }
  ).format(Number(value ?? 0));
}

function formatDate(value: string) {
  if (!value) {
    return "—";
  }

  return value.slice(0, 10);
}

// ---------------------------------------------------------
// COMPONENT PROPS
// ---------------------------------------------------------

type OrdersPageProps = {
  initialSelectedOrderId?: number | null;
  // Opens the existing New Order workflow immediately.
  // The Command Center uses this instead of duplicating the order form.
  initialOpenNewOrder?: boolean;

  // When true, render only the order workflow modals.
  // The normal Orders page remains unchanged when this is false.
  quickActionOnly?: boolean;

  // Called when the Command Center order workflow is closed.
  onQuickActionClose?: () => void;
};

// ---------------------------------------------------------
// ORDERS PAGE
// ---------------------------------------------------------

export default function OrdersPage({
  initialSelectedOrderId = null,
  initialOpenNewOrder = false,
  quickActionOnly = false,
  onQuickActionClose,
}: OrdersPageProps = {}) {
  const [orders, setOrders] =
    useState<Order[]>([]);

  const [products, setProducts] =
    useState<Product[]>([]);

  const [loading, setLoading] =
    useState(!quickActionOnly);

  const [error, setError] =
    useState<string | null>(null);

  const [statusFilter, setStatusFilter] =
    useState<StatusFilter>("ALL");

  const [
    showNewOrderModal,
    setShowNewOrderModal,
  ] = useState(initialOpenNewOrder);

  const [
    selectedOrderId,
    setSelectedOrderId,
  ] = useState<number | null>(initialSelectedOrderId);

  const orderRead = useLatestRead();
  const [catalogReady, setCatalogReady] = useState(false);
  const [orderReady, setOrderReady] = useState(false);
  const [catalogError, setCatalogError] = useState<string | null>(null);
  const catalogRead = useLatestRead();

  const failedOrderId = useRef<number | undefined>(undefined);

  async function loadOrders(id?: number) {
    orderRead.current?.abort();
    const request = new AbortController();
    orderRead.current = request;
    failedOrderId.current = id;
    setLoading(true);
    setError(null);
    try {
      const response = await adminFetch(id === undefined ? "/api/orders" : `/api/orders/${id}`, { signal: request.signal });
      if (!response.ok) throw new Error("Orders could not be refreshed.");
      if (id === undefined) {
        const data = await response.json() as Order[];
        if (!request.signal.aborted) setOrders(data);
      } else {
        const data = await response.json() as Order;
        if (!request.signal.aborted) setOrders(current => upsertOrder(current, data));
      }
      if (!request.signal.aborted) setOrderReady(true);
    } catch (cause) {
      if (!request.signal.aborted) setError(cause instanceof Error ? cause.message : "Orders could not be refreshed.");
    } finally {
      if (!request.signal.aborted) setLoading(false);
    }
  }

  async function loadCatalog() {
    catalogRead.current?.abort();
    const request = new AbortController();
    catalogRead.current = request;
    setCatalogError(null);
    try {
      const response = await adminFetch("/api/products", { signal: request.signal });
      if (!response.ok) throw new Error("Product options could not be loaded.");
      const data = await response.json() as Product[];
      if (!request.signal.aborted) {
        setProducts(data);
        setCatalogReady(true);
      }
    } catch (cause) {
      if (!request.signal.aborted) setCatalogError(cause instanceof Error ? cause.message : "Product options could not be loaded.");
    }
  }

  useEffect(() => {
    if (!quickActionOnly) {
      void loadOrders();
      void loadCatalog();
    }
  }, [quickActionOnly]);

  function showCreatedOrder(order: Order) {
    setOrders(current => upsertOrder(current, {
      ...order,
      lines: [],
      amendments: [],
      corrections: [],
      creditApplications: [],
      fundEntry: null,
      receivingStatus: "DRAFT",
      receivingTotals: { purchased: 0, received: 0, inbound: 0 },
    }));
    setSelectedOrderId(order.id);
    setShowNewOrderModal(false);
    if (quickActionOnly) void loadCatalog();
  }

  const filteredOrders =
    orders.filter((order) => {
      if (statusFilter === "ALL") {
        return true;
      }

      return (
        order.status === statusFilter
      );
    });

  const draftOrders =
    orders.filter(
      (order) =>
        order.status === "DRAFT"
    );

  const finalizedOrders =
    orders.filter(
      (order) =>
        order.status === "FINALIZED"
    );

  const totalOrderSpend =
    finalizedOrders.reduce(
      (total, order) => {
        return (
          total +
          calculateOrderTotal(order)
        );
      },
      0
    );

  const selectedOrder =
    orders.find(
      (order) =>
        order.id === selectedOrderId
    ) ?? null;

  const credits = useSupplierCredits(!quickActionOnly || Boolean(selectedOrder?.supplierName));
  const refreshError = error || catalogError;
  const retry = () => {
    if (catalogError) void loadCatalog();
    if (error) void loadOrders(failedOrderId.current);
  };

  if (quickActionOnly) {
    const close = () => onQuickActionClose?.();
    return <>
      {showNewOrderModal && <NewOrderModal onClose={close} onCreated={async order => showCreatedOrder(order)} />}
      {selectedOrder && (catalogReady
        ? <OrderDetailModal credits={credits} order={selectedOrder} products={products} onClose={close}
            onChanged={id => loadOrders(id)} refreshError={refreshError} onRetry={retry} refreshing={loading} />
        : <ModalShell title={selectedOrder.orderNumber} subtitle="Draft order" onClose={close}>
            <p role={catalogError ? "alert" : "status"}>{catalogError ? "Draft saved. " + catalogError : "Loading product options..."}</p>
            {catalogError && <button className="secondary-button" onClick={retry}>Retry</button>}
          </ModalShell>)}
    </>;
  }

  return (
    <>
      {loading && <p role="status">{orderReady ? "Refreshing orders..." : "Loading orders..."}</p>}
      {refreshError && <p role="alert">{refreshError} <button type="button" className="secondary-button" onClick={retry}>Retry</button></p>}
      <div className="page-heading orders-heading">
        <div>
          <h2
            style={{
              margin: 0,
            }}
          >
            Purchase Orders
          </h2>

          <p className="orders-description">
            Record product purchases and
            finalize them into inventory.
          </p>
        </div>

        <button
          type="button"
          className="primary-button"
          onClick={() =>
            setShowNewOrderModal(true)
          }
        >
          + New Order
        </button>
      </div>

      <SupplierCreditsPanel data={credits} />
      <div className="orders-metrics">
        <OrderMetric
          label="Total Orders"
          value={String(orders.length)}
          detail="All purchase orders"
        />

        <OrderMetric
          label="Draft Orders"
          value={String(
            draftOrders.length
          )}
          detail="Waiting to be finalized"
        />

        <OrderMetric
          label="Finalized Orders"
          value={String(
            finalizedOrders.length
          )}
          detail="Added to inventory"
        />

        <OrderMetric
          label="Finalized Spend"
          value={money(totalOrderSpend)}
          detail="Product + additional costs"
        />
      </div>

      <div className="panel">
        <div className="panel-header orders-panel-header">
          <div>
            <h3
              style={{
                margin: 0,
                fontSize: "15px",
              }}
            >
              Orders
            </h3>

            <p className="orders-description">
              {
                filteredOrders.length
              }{" "}
              {filteredOrders.length === 1
                ? "order"
                : "orders"}
            </p>
          </div>

          <div className="orders-filters">
            <FilterButton
              label="All"
              active={
                statusFilter === "ALL"
              }
              onClick={() =>
                setStatusFilter("ALL")
              }
            />

            <FilterButton
              label="Draft"
              active={
                statusFilter === "DRAFT"
              }
              onClick={() =>
                setStatusFilter("DRAFT")
              }
            />

            <FilterButton
              label="Finalized"
              active={
                statusFilter ===
                "FINALIZED"
              }
              onClick={() =>
                setStatusFilter(
                  "FINALIZED"
                )
              }
            />
          </div>
        </div>

        {filteredOrders.length === 0 ? (
          <div className="empty-state">
            <span className="empty-icon">
              ▤
            </span>

            <strong>
              No orders found
            </strong>

            <p>
              Create a purchase order to
              begin receiving inventory.
            </p>
          </div>
        ) : (
          <div
            style={{
              overflowX: "auto",
            }}
          >
            <table className="orders-table orders-history-table">
              <thead>
                <tr>
                  <TableHeader>
                    Order
                  </TableHeader>

                  <TableHeader>
                    Date
                  </TableHeader>

                  <TableHeader>
                    Products
                  </TableHeader>

                  <TableHeader>
                    Product Cost
                  </TableHeader>

                  <TableHeader>
                    Additional
                  </TableHeader>

                  <TableHeader>
                    Total
                  </TableHeader>

                  <TableHeader>
                    Status
                  </TableHeader>

                  <TableHeader>
                    View
                  </TableHeader>
                </tr>
              </thead>

              <tbody>
                {filteredOrders.map(
                  (order) => {
                    const productCost =
                      calculateProductCost(
                        order
                      );

                    const additionalCost =
                      calculateAdditionalCost(
                        order
                      );

                    return (
                      <Fragment key={order.id}><tr
                        className="orders-row expandable-row"
                        onClick={(event) => { if (!(event.target as HTMLElement).closest("button, a, input, select, summary")) setSelectedOrderId(selectedOrderId === order.id ? null : order.id); }}
                      >
                        <TableCell>
                          <strong
                            style={{
                              color:
                                "#e5e5e7",
                            }}
                          >
                            {
                              order.orderNumber
                            }
                          </strong>
                        </TableCell>

                        <TableCell>
                          {formatDate(
                            order.orderDate
                          )}
                        </TableCell>

                        <TableCell>
                          {
                            order.lines
                              ?.length ?? 0
                          }
                        </TableCell>

                        <TableCell>
                          {money(
                            productCost
                          )}
                        </TableCell>

                        <TableCell>
                          {money(
                            additionalCost
                          )}
                        </TableCell>

                        <TableCell>
                          <strong
                            style={{
                              color:
                                "#e5e5e7",
                            }}
                          >
                            {money(
                              productCost +
                                additionalCost
                            )}
                          </strong>
                        </TableCell>

                        <TableCell>
                          <div className="orders-status-stack">{order.amendments?.length > 0 && <span className="orders-corrected-badge">Canceled Items</span>}<OrderStatusBadge
                            status={order.status}
                            receivingStatus={order.receivingStatus}
                          />{order.corrections?.length > 0 && <span className="orders-corrected-badge">Corrected{order.corrections.length > 1 ? ` ×${order.corrections.length}` : ""}</span>}</div>
                        </TableCell>

                        <TableCell>
                          <button
                            type="button"
                            aria-expanded={selectedOrderId === order.id}
                            aria-controls={`order-detail-${order.id}`}
                            aria-label={`Details for ${order.orderNumber}`}
                            onClick={() =>
                              setSelectedOrderId(
                                selectedOrderId === order.id ? null : order.id
                              )
                            }
                            style={
                              smallButtonStyle
                            }
                          >
                            {selectedOrderId === order.id ? "Collapse \u25be" : "Expand \u25b8"}
                          </button>
                        </TableCell>
                      </tr>
                      {selectedOrderId === order.id && <tr><td colSpan={8} className="expanded-row-detail">
                        <div id={`order-detail-${order.id}`}>
                          <OrderDetailModal credits={credits} inline order={order} products={products}
                            onClose={() => setSelectedOrderId(null)}
                            onChanged={id => loadOrders(id)} />
                        </div>
                      </td></tr>}
                      </Fragment>
                    );
                  }
                )}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {showNewOrderModal && (
        <NewOrderModal
          onClose={() =>
            setShowNewOrderModal(false)
          }
          onCreated={async order => showCreatedOrder(order)}
        />
      )}


    </>
  );
}

// ---------------------------------------------------------
// NEW ORDER MODAL
// ---------------------------------------------------------

function upsertOrder(orders: Order[], order: Order) {
  return [order, ...orders.filter(current => current.id !== order.id)]
    .sort((a, b) => b.orderDate.localeCompare(a.orderDate) || b.id - a.id);
}

function NewOrderModal({
  order,
  onClose,
  onCreated,
}: {
  order?: Order;
  onClose: () => void;
  onCreated: (
    order: Order
  ) => Promise<void>;
}) {
  const [form, setForm] =
    useState<NewOrderForm>({
      orderDate:
        order?.orderDate.slice(0, 10) ?? new Date()
          .toISOString()
          .slice(0, 10),
      shippingCost: order?.shippingCost.toString() ?? "",
      tariffCost: order?.tariffCost.toString() ?? "",
      otherCost: order?.otherCost.toString() ?? "",
      adjustment: order?.adjustment.toString() ?? "",
      notes: order?.notes ?? "",
    });

  const [saving, setSaving] =
    useState(false);

  const [error, setError] =
    useState<string | null>(null);

  function updateForm<
    K extends keyof NewOrderForm,
  >(
    field: K,
    value: NewOrderForm[K]
  ) {
    setForm((current) => ({
      ...current,
      [field]: value,
    }));
  }

  const submissionPending = useRef(false);

  async function handleSubmit(
    event: FormEvent<HTMLFormElement>
  ) {
    event.preventDefault();

    if (submissionPending.current) return;
    if (!form.orderDate) {
      setError(
        "Order date is required."
      );

      return;
    }

    try {
      submissionPending.current = true;
      setSaving(true);
      setError(null);

      const response = await adminFetch(
        order ? `/api/orders/${order.id}` : "/api/orders",
        {
          method: order ? "PATCH" : "POST",

          headers: {
            "Content-Type":
              "application/json",
          },

          body: JSON.stringify({
            orderDate:
              form.orderDate,

            shippingCost:
              numberOrZero(
                form.shippingCost
              ),

            tariffCost:
              numberOrZero(
                form.tariffCost
              ),

            otherCost:
              numberOrZero(
                form.otherCost
              ),

            adjustment:
              numberOrZero(
                form.adjustment
              ),

            notes:
              form.notes.trim() ||
              null,
          }),
        }
      );

      const body =
        await response
          .json()
          .catch(() => null);

      if (!response.ok) {
        throw new Error(
          body?.error ??
            "Order could not be saved."
        );
      }

      await onCreated(body);
    } catch (error) {
      console.error(
        "Order creation error:",
        error
      );

      setError(
        error instanceof Error
          ? error.message
          : "Order could not be saved."
      );
    } finally {
      submissionPending.current = false;
      setSaving(false);
    }
  }

  return (
    <ModalShell
      onClose={onClose}
      title={order ? "Edit Draft Order" : "New Order"}
      subtitle="Create a draft purchase order. Inventory is not added until the order is finalized."
    >
      <form onSubmit={handleSubmit}>
        <div style={twoColumnStyle}>
          <FormField
            label="Order Date"
          >
            <input
              type="date"
              autoFocus
              value={form.orderDate}
              onChange={(event) =>
                updateForm(
                  "orderDate",
                  event.target.value
                )
              }
              style={inputStyle}
            />
          </FormField>
        </div>

        <div style={twoColumnStyle}>
          <MoneyField
            label="Shipping"
            value={form.shippingCost}
            onChange={(value) =>
              updateForm(
                "shippingCost",
                value
              )
            }
          />

          <MoneyField
            label="Tariffs"
            value={form.tariffCost}
            onChange={(value) =>
              updateForm(
                "tariffCost",
                value
              )
            }
          />

          <MoneyField
            label="Other Costs"
            value={form.otherCost}
            onChange={(value) =>
              updateForm(
                "otherCost",
                value
              )
            }
          />

          <MoneyField
            label="Adjustment (discount / credit)"
            value={form.adjustment}
            onChange={(value) =>
              updateForm(
                "adjustment",
                value
              )
            }
            allowNegative
          />
          <p className="orders-adjustment-hint">Use a negative amount for a discount or credit, e.g. -50.00 reduces the order total by $50.</p>
        </div>

        <FormField
          label="Notes"
          hint="Optional notes about this purchase."
        >
          <textarea
            value={form.notes}
            onChange={(event) =>
              updateForm(
                "notes",
                event.target.value
              )
            }
            rows={3}
            style={{
              ...inputStyle,
              resize:
                "vertical" as const,
            }}
          />
        </FormField>

        {error && (
          <ErrorMessage
            message={error}
          />
        )}

        <ModalActions
          onCancel={onClose}
          saving={saving}
          submitLabel={order ? "Save Changes" : "Create Order"}
        />
      </form>
    </ModalShell>
  );
}

// ---------------------------------------------------------
// ORDER DETAIL MODAL
// ---------------------------------------------------------

function OrderDetailModal({
  inline = false,
  order,
  products,
  onClose,
  onChanged,
  credits,
  refreshError, onRetry, refreshing,
}: {
  inline?: boolean;
  order: Order;
  products: Product[];
  onClose: () => void;
  refreshError?: string | null;
  onRetry?: () => void;
  refreshing?: boolean;
  credits: ReturnType<typeof useSupplierCredits>;
  onChanged: (
    orderId: number
  ) => Promise<void>;
}) {
  const [showAddLine, setShowAddLine] =
    useState(false);

  const [editingLine, setEditingLine] = useState<OrderLine | null>(null);
  const [editingOrder, setEditingOrder] = useState(false);
  const [showFinalizeReview, setShowFinalizeReview] = useState(false);
  const [showReceiveItems, setShowReceiveItems] = useState(false);
  const [showCorrection, setShowCorrection] = useState(false);
  const [showAmendment, setShowAmendment] = useState(false);
  const [creditApplications, setCreditApplications] = useState<CreditApplication[]>([]);
  const [showCorrectionHistory, setShowCorrectionHistory] = useState(false);

  const [working, setWorking] =
    useState(false);

  const [error, setError] =
    useState<string | null>(null);

  const [landedCostView, setLandedCostView] =
    useState<Exclude<LandedCostMethod, "VALUE">>("STORED");

  const productCost =
    calculateProductCost(order);

  const additionalCost =
    calculateAdditionalCost(order);

  const total =
    productCost + additionalCost;

  const isDraft =
    order.status === "DRAFT";

  const simpleCorrectionBlocked = !!order.amendments?.length || !!order.creditApplications?.length || order.lines.some(line =>
    line.inventoryBatches.some(batch => batch.quantitySold > 0 || batch.quantityConverted > 0),
  );

  const landedCostAnalyses = isDraft ? null : {
    STORED: analyzeLandedCosts(order, "STORED"),
    BLEND: analyzeLandedCosts(order, "BLEND"),
    QUANTITY: analyzeLandedCosts(order, "QUANTITY"),
  };

  const activeLandedCostAnalysis =
    landedCostAnalyses?.[landedCostView] ?? null;

  async function removeLine(line: OrderLine) {
    if (!isDraft || !window.confirm("Remove this product line from the draft order?")) return;
    try {
      setWorking(true);
      setError(null);
      const response = await adminFetch(`/api/orders/${order.id}/lines/${line.id}`, {method: "DELETE"});
      if (!response.ok) {
        const body = await response.json().catch(() => null);
        throw new Error(body?.error ?? "Could not remove the product line.");
      }
      await onChanged(order.id);
    } catch (error) {
      setError(error instanceof Error ? error.message : "Could not remove the product line.");
    } finally {
      setWorking(false);
    }
  }

  async function finalizeOrder() {
    if (!isDraft) {
      return;
    }

    if (!order.lines?.length) {
      setError(
        "Add at least one product before finalizing this order."
      );

      return;
    }

    try {
      setWorking(true);
      setError(null);

      const response = await adminFetch(
        `/api/orders/${order.id}/finalize`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ creditApplications, expectedUpdatedAt: order.updatedAt }),
        }
      );

      const body =
        await response
          .json()
          .catch(() => null);

      if (!response.ok) {
        throw new Error(
          body?.error ??
            "Order could not be finalized."
        );
      }

      await onChanged(order.id);

      // Finalizing an order changes both sealed inventory and sealed funds.
      // Let the Command Center and other listening components refresh
      // immediately without requiring a full-page reload.
      notifyBusinessChange("inventory", "funds", "accounting", "position", "credits", "recommendations");
      setShowFinalizeReview(false);
    } catch (error) {
      console.error(
        "Order finalization error:",
        error
      );

      setError(
        error instanceof Error
          ? error.message
          : "Order could not be finalized."
      );
    } finally {
      setWorking(false);
    }
  }

  async function markOnTheWay() {
    if (isDraft || !window.confirm(
      "Mark this order On the Way? Any unconsumed received quantities will be reclassified as inbound. Landed cost and total owned inventory value will not change.",
    )) return;
    try {
      setWorking(true);
      setError(null);
      const response = await adminFetch(`/api/orders/${order.id}/mark-in-transit`, { method: "POST" });
      const body = await response.json().catch(() => null);
      if (!response.ok) throw new Error(body?.error ?? "Order could not be marked On the Way.");
      await onChanged(order.id);
      notifyBusinessChange("inventory", "position", "recommendations");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Order could not be marked On the Way.");
    } finally {
      setWorking(false);
    }
  }

  return (
    <ModalShell inline={inline}
      onClose={onClose}
      title={order.orderNumber}
      subtitle={`${formatDate(
        order.orderDate
      )} · ${
        order.status === "DRAFT"
          ? "Draft Order"
          : "Finalized Order"
      }`}
      wide
    >
      {isDraft && <button type="button" style={smallButtonStyle} disabled={working} onClick={() => setEditingOrder(true)}>Edit Order Information & Costs</button>}
      {refreshing && <p role="status">Refreshing order...</p>}
      {refreshError && <p role="alert">Order data could not be refreshed. <button type="button" className="secondary-button" onClick={onRetry}>Retry</button></p>}
      <OrderSupplier order={order} onChanged={() => onChanged(order.id)} />
      <OrderAmendmentHistory order={order} />
      {!isDraft && <p>Original funding ? Supplier Credit: {money(order.creditApplications?.reduce((sum, item) => sum + Number(item.amountApplied), 0) ?? 0)} ? Cash: {money(-Number(order.fundEntry?.amount ?? 0))}</p>}
      {showAmendment && <AmendOrderModal order={order} onClose={() => setShowAmendment(false)} onSaved={() => onChanged(order.id)} />}
      {!isDraft && <div className="orders-finalized-actions">
        <button type="button" className="secondary-button" disabled={working} onClick={() => setShowAmendment(true)}>Amend Order</button>
        <button type="button" className="secondary-button" disabled={working || simpleCorrectionBlocked} title={simpleCorrectionBlocked ? "Inventory from this order has already been consumed." : undefined} onClick={() => setShowCorrection(true)}>Correct Order</button>
        {order.corrections?.length > 0 && <button type="button" className="orders-corrected-badge is-button" onClick={() => setShowCorrectionHistory(true)}>Corrected{order.corrections.length > 1 ? ` ×${order.corrections.length}` : ""}</button>}
        {simpleCorrectionBlocked && <span className="orders-correction-blocked">Simple correction unavailable after consumption, amendment, or supplier-credit funding.</span>}
      </div>}
      <div className="orders-summary-grid">
        <SummaryBox
          label="Product Cost"
          value={money(productCost)}
        />

        <SummaryBox
          label="Additional Costs"
          value={money(
            additionalCost
          )}
        />

        <SummaryBox
          label="Order Total"
          value={money(total)}
        />

        <SummaryBox
          label="Status"
          value={
            order.status === "DRAFT"
              ? "Draft"
              : receivingStatusLabel(order.receivingStatus)
          }
        />
      </div>

      {!isDraft && (
        <section className="orders-receiving" aria-labelledby={`receiving-${order.id}`}>
          <div className="orders-section-header">
            <div>
              <h3 id={`receiving-${order.id}`}>Receiving &amp; Delivery</h3>
              <p className="orders-description">Finalization records ownership and cost. Receiving controls physical availability.</p>
            </div>
            <OrderStatusBadge status={order.status} receivingStatus={order.receivingStatus} />
          </div>
          <div className="orders-receiving-metrics">
            <SummaryBox label="Purchased Units" value={String(order.receivingTotals.purchased)} />
            <SummaryBox label="Received Units" value={String(order.receivingTotals.received)} />
            <SummaryBox label="Inbound Units" value={String(order.receivingTotals.inbound)} />
          </div>
          <div className="orders-receiving-lines">
            {order.lines.map(line => {
              const batch = line.inventoryBatches[0];
              const received = batch?.quantityReceived ?? 0;
              return <div key={line.id}>
                <strong>{getProductLabel(line.sellableProduct, line.sellableProductId, products)}</strong>
                <span>Purchased {line.sellableQuantity}</span>
                <span>Received {received}</span>
                <span>Inbound {line.sellableQuantity - received}</span>
              </div>;
            })}
          </div>
          <div className="orders-receiving-actions">
            {order.receivingTotals.inbound > 0 && (
              <button type="button" className="primary-button" disabled={working} onClick={() => setShowReceiveItems(true)}>Receive Items</button>
            )}
            {(order.receivingStatus === "ORDERED" || order.receivingStatus === "DELIVERED") && (
              <button type="button" className="secondary-button" disabled={working} onClick={() => void markOnTheWay()}>
                {order.receivingStatus === "DELIVERED" ? "Reclassify as On the Way" : "Mark On the Way"}
              </button>
            )}
          </div>
        </section>
      )}

      <div
        style={{
          marginTop: "24px",
        }}
      >
        <div
          className="orders-section-header"
        >
          <div>
            <h3
              style={{
                margin: 0,
                fontSize: "14px",
              }}
            >
              Products
            </h3>

            <p
              className="orders-description"
            >
              {order.lines?.length ??
                0}{" "}
              product{" "}
              {(order.lines?.length ??
                0) === 1
                ? "line"
                : "lines"}
            </p>
          </div>

          {isDraft && (
            <button
              type="button"
              style={
                smallButtonStyle
              }
              onClick={() =>
                setShowAddLine(true)
              }
            >
              + Add Product
            </button>
          )}
        </div>

        {!order.lines?.length ? (
          <div
            className="orders-empty"
          >
            No products have been added
            to this order yet.
          </div>
        ) : (
          <div
            style={{
              overflowX: "auto",
            }}
          >
            <table className="orders-table">
              <thead>
                <tr>
                  <TableHeader>
                    Product Purchased
                  </TableHeader>

                  <TableHeader>
                    Quantity Purchased
                  </TableHeader>

                  <TableHeader>
                    Purchase Price Each
                  </TableHeader>

                  <TableHeader>
                    Product Cost
                  </TableHeader>

                  <TableHeader>
                    Inventory Created
                  </TableHeader>

                  <TableHeader>
                    Landed Cost
                  </TableHeader>

                  <TableHeader>
                    Landed Cost per Sellable Unit
                  </TableHeader>
                  {isDraft && <TableHeader>Actions</TableHeader>}
                </tr>
              </thead>

              <tbody>
                {order.lines.map(
                  (line) => (
                    <tr
                      key={line.id}
                      className="orders-row"
                    >
                      <TableCell>
                        {getProductLabel(
                          line.purchasedProduct,
                          line.purchasedProductId,
                          products
                        )}
                      </TableCell>

                      <TableCell>
                        {line.quantityPurchased}
                      </TableCell>

                      <TableCell>
                        {/* Use the saved line total, not today's catalog price. */}
                        {line.quantityPurchased > 0
                          ? money(Number(line.productCost) / line.quantityPurchased)
                          : "\u2014"}
                      </TableCell>

                      <TableCell>
                        {money(line.productCost)}
                      </TableCell>

                      <TableCell>
                        {line.sellableQuantity}{" \u00d7 "}
                        {getProductLabel(
                          line.sellableProduct,
                          line.sellableProductId,
                          products
                        )}
                      </TableCell>

                      <TableCell>
                        {line.landedCost ===
                        null
                          ? "—"
                          : money(
                              line.landedCost
                            )}
                      </TableCell>

                      <TableCell>
                        {line.landedUnitCost ===
                        null
                          ? "—"
                          : money(
                              line.landedUnitCost
                            )}
                      </TableCell>
                      {isDraft && <TableCell>
                        <details className="orders-action-menu">
                          <summary aria-label="Product line actions">&hellip;</summary>
                          <div>
                            <button type="button" disabled={working} onClick={(event) => { event.currentTarget.closest("details")?.removeAttribute("open"); setEditingLine(line); }}>Edit product</button>
                            <button type="button" className="orders-remove" disabled={working} onClick={(event) => { event.currentTarget.closest("details")?.removeAttribute("open"); void removeLine(line); }}>Remove product</button>
                          </div>
                        </details>
                      </TableCell>}
                    </tr>
                  )
                )}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {!isDraft && activeLandedCostAnalysis && landedCostAnalyses && (
        <section className="orders-landed-analysis" aria-labelledby={`landed-analysis-${order.id}`}>
          <div className="orders-landed-header">
            <div>
              <h3 id={`landed-analysis-${order.id}`}>Landed Cost Analysis</h3>
              <p>
                Stored is the actual recorded accounting cost. Blend and Quantity are read-only estimates.
              </p>
            </div>
            <div className="orders-landed-control" aria-label="Landed Cost View">
              <span>Landed Cost View</span>
              <div role="group">
                {(["STORED", "BLEND", "QUANTITY"] as Array<Exclude<LandedCostMethod, "VALUE">>).map(method => (
                  <button key={method} type="button" aria-pressed={landedCostView === method}
                    className={landedCostView === method ? "is-active" : ""}
                    onClick={() => setLandedCostView(method)}>
                    {method === "STORED" ? "Stored" : method === "BLEND" ? "50/50 Blend" : "Quantity"}
                  </button>
                ))}
              </div>
            </div>
          </div>

          <div className="table-scroll">
            <table className="orders-table orders-landed-table">
              <thead><tr>
                <TableHeader>Product</TableHeader>
                <TableHeader>Sellable Qty</TableHeader>
                <TableHeader>Product Cost</TableHeader>
                <TableHeader>Allocated Shipping</TableHeader>
                <TableHeader>Total Landed Cost</TableHeader>
                <TableHeader>Landed / Unit</TableHeader>
                <TableHeader>Expected Sale Price</TableHeader>
                <TableHeader>Expected Profit / Unit</TableHeader>
                <TableHeader>Expected Margin</TableHeader>
                <TableHeader>Unit Cost Comparison</TableHeader>
              </tr></thead>
              <tbody>{order.lines.map((line, index) => {
                const analysis = activeLandedCostAnalysis.lines[index];
                const stored = landedCostAnalyses.STORED.lines[index];
                const blend = landedCostAnalyses.BLEND.lines[index];
                const quantity = landedCostAnalyses.QUANTITY.lines[index];
                const expectedPrice = line.sellableProduct?.expectedSalePrice ??
                  products.find(product => product.id === line.sellableProductId)?.expectedSalePrice ?? null;
                const expectedProfit = expectedPrice === null ? null : Number(expectedPrice) - analysis.landedUnitCost;
                const expectedMargin = expectedPrice === null || Number(expectedPrice) === 0
                  ? null : expectedProfit! / Number(expectedPrice);
                return <tr key={line.id}>
                  <TableCell>{getProductLabel(line.sellableProduct, line.sellableProductId, products)}</TableCell>
                  <TableCell>{line.sellableQuantity}</TableCell>
                  <TableCell>{money(line.productCost)}</TableCell>
                  <TableCell>{money(analysis.allocatedShipping)}</TableCell>
                  <TableCell>{money(analysis.landedCost)}</TableCell>
                  <TableCell>
                    <strong>{money(analysis.landedUnitCost)}</strong>
                    {analysis.differenceFromStoredUnitCost !== null && (
                      <span className={analysis.differenceFromStoredUnitCost >= 0 ? "orders-landed-delta is-up" : "orders-landed-delta is-down"}>
                        {analysis.differenceFromStoredUnitCost >= 0 ? "+" : ""}{money(analysis.differenceFromStoredUnitCost)} vs stored
                      </span>
                    )}
                  </TableCell>
                  <TableCell>{expectedPrice === null ? "—" : money(expectedPrice)}</TableCell>
                  <TableCell>{expectedProfit === null ? "—" : money(expectedProfit)}</TableCell>
                  <TableCell>{expectedMargin === null ? "—" : `${(expectedMargin * 100).toFixed(1)}%`}</TableCell>
                  <TableCell><div className="orders-landed-comparison">
                    <span><em>Stored</em>{money(stored.landedUnitCost)}</span>
                    <span><em>50/50</em>{money(blend.landedUnitCost)}</span>
                    <span><em>Quantity</em>{money(quantity.landedUnitCost)}</span>
                  </div></TableCell>
                </tr>;
              })}</tbody>
            </table>
          </div>
          <div className={activeLandedCostAnalysis.reconciled ? "orders-landed-reconciliation" : "orders-landed-reconciliation is-error"}>
            <span>{landedCostView === "STORED" ? "Recorded accounting total" : "Analytical estimate"}</span>
            <strong>{money(activeLandedCostAnalysis.calculatedTotal)}</strong>
            <span>Order total {money(activeLandedCostAnalysis.expectedTotal)}</span>
            <span>{activeLandedCostAnalysis.reconciled ? "Reconciled to the cent" : `Difference ${money(activeLandedCostAnalysis.reconciliationDifference)}`}</span>
          </div>
        </section>
      )}

      <div className="orders-cost-breakdown">
        <CostRow
          label="Products"
          value={money(productCost)}
        />

        <CostRow
          label="Shipping"
          value={money(
            order.shippingCost
          )}
        />

        <CostRow
          label="Tariffs"
          value={money(
            order.tariffCost
          )}
        />

        <CostRow
          label="Other Costs"
          value={money(
            order.otherCost
          )}
        />

        <CostRow
          label="Adjustment"
          value={money(
            order.adjustment
          )}
        />

        <CostRow
          label="Total"
          value={money(total)}
          strong
        />
      </div>

      {order.notes && (
        <div
          style={{
            marginTop: "22px",
          }}
        >
          <span style={fieldLabelStyle}>
            NOTES
          </span>

          <p
            style={{
              margin:
                "7px 0 0",
              color: "#a7a7ad",
              fontSize: "12px",
              lineHeight: 1.6,
            }}
          >
            {order.notes}
          </p>
        </div>
      )}

      {error && (
        <ErrorMessage
          message={error}
        />
      )}

      <div
        style={{
          display: "flex",
          justifyContent:
            "flex-end",
          gap: "10px",
          marginTop: "26px",
          paddingTop: "20px",
          borderTop:
            "1px solid #24252a",
        }}
      >
        <button
          type="button"
          onClick={onClose}
          style={
            secondaryButtonStyle
          }
        >
          Close
        </button>

        {isDraft && (
          <button
            type="button"
            className="primary-button"
            disabled={working}
            onClick={() => {
              setError(null);
              if (!order.lines?.length) {
                setError("Add at least one product before finalizing this order.");
                return;
              }
              setShowFinalizeReview(true);
            }}
          >
            {working
              ? "Finalizing..."
              : "Finalize Order"}
          </button>
        )}
      </div>

      {editingOrder && isDraft && (
        <NewOrderModal order={order} onClose={() => setEditingOrder(false)} onCreated={async () => {
          setEditingOrder(false);
          await onChanged(order.id);
        }} />
      )}
      {editingLine && isDraft && (
        <AddOrderLineModal order={order} products={products} line={editingLine}
          onClose={() => setEditingLine(null)} onAdded={async () => {
            setEditingLine(null);
            await onChanged(order.id);
          }} />
      )}
      {showAddLine && isDraft && (
        <AddOrderLineModal
          order={order}
          products={products}
          onClose={() =>
            setShowAddLine(false)
          }
          onAdded={async () => {
            setShowAddLine(false);

            await onChanged(
              order.id
            );
          }}
        />
      )}
      {showFinalizeReview && isDraft && (
        <OrderFinalizationReview
          order={order}
          products={products}
          working={working}
          error={error}
          onBack={() => setShowFinalizeReview(false)}
          funding={<CreditFunding data={credits} supplier={order.supplierName} total={total} applications={creditApplications} onChange={setCreditApplications} disabled={working} />}
          onFinalize={() => void finalizeOrder()}
        />
      )}
      {showReceiveItems && !isDraft && (
        <ReceiveItemsModal
          order={order}
          products={products}
          onClose={() => setShowReceiveItems(false)}
          onReceived={async () => {
            setShowReceiveItems(false);
            await onChanged(order.id);
            notifyBusinessChange("inventory", "position", "recommendations");
          }}
        />
      )}
      {showCorrection && !isDraft && (
        <OrderCorrectionModal order={order} products={products} onClose={() => setShowCorrection(false)} onCorrected={async () => {
          setShowCorrection(false);
          await onChanged(order.id);
          notifyBusinessChange("inventory", "funds", "accounting", "position", "recommendations");
        }} />
      )}
      {showCorrectionHistory && !isDraft && (
        <OrderCorrectionHistoryModal order={order} products={products} onClose={() => setShowCorrectionHistory(false)} />
      )}
    </ModalShell>
  );
}

function ReceiveItemsModal({
  order,
  products,
  onClose,
  onReceived,
}: {
  order: Order;
  products: Product[];
  onClose: () => void;
  onReceived: () => Promise<void>;
}) {
  const [quantities, setQuantities] = useState<Record<number, number>>(
    Object.fromEntries(order.lines.map(line => [line.id, 0])),
  );
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const remainingFor = (line: OrderLine) =>
    line.sellableQuantity - (line.inventoryBatches[0]?.quantityReceived ?? 0);

  function setQuantity(line: OrderLine, value: number) {
    const next = Number.isFinite(value) ? Math.trunc(value) : 0;
    setQuantities(current => ({
      ...current,
      [line.id]: Math.max(0, Math.min(remainingFor(line), next)),
    }));
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!order.lines.some(line => (quantities[line.id] ?? 0) > 0)) {
      setError("Enter at least one quantity to receive.");
      return;
    }
    try {
      setSaving(true);
      setError(null);
      const response = await adminFetch(`/api/orders/${order.id}/receive`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          lines: order.lines.map(line => ({
            orderLineId: line.id,
            quantity: quantities[line.id] ?? 0,
          })),
        }),
      });
      const body = await response.json().catch(() => null);
      if (!response.ok) throw new Error(body?.error ?? "Inventory receipt could not be saved.");
      await onReceived();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Inventory receipt could not be saved.");
    } finally {
      setSaving(false);
    }
  }

  return <div className="modal-backdrop" onMouseDown={event => {
    if (event.target === event.currentTarget && !saving) onClose();
  }}>
    <form className="modal-surface orders-receive-modal" role="dialog" aria-modal="true" aria-labelledby="receive-items-title" onSubmit={submit}>
      <header>
        <div><span>Physical inventory</span><h2 id="receive-items-title">Receive Items</h2><p>{order.orderNumber} · Record a full or partial delivery.</p></div>
        <button type="button" aria-label="Close" disabled={saving} onClick={onClose}>×</button>
      </header>
      <div className="orders-receive-body">
        <div className="orders-receive-toolbar">
          <p>Only received units become available for Sales, Shows, pack breakdown, and public in-stock status.</p>
          <button type="button" className="secondary-button" disabled={saving} onClick={() => setQuantities(Object.fromEntries(
            order.lines.map(line => [line.id, remainingFor(line)]),
          ))}>Receive All Remaining</button>
        </div>
        {order.lines.map(line => {
          const received = line.inventoryBatches[0]?.quantityReceived ?? 0;
          const receiveNow = quantities[line.id] ?? 0;
          return <label className="orders-receive-line" key={line.id}>
            <span><strong>{getProductLabel(line.sellableProduct, line.sellableProductId, products)}</strong><small>Purchased {line.sellableQuantity} · Previously received {received}</small></span>
            <span><em>Receive Now</em><input type="number" min="0" max={remainingFor(line)} step="1" value={receiveNow} disabled={saving || remainingFor(line) === 0} onChange={event => setQuantity(line, Number(event.target.value))} /></span>
            <span><em>Remaining After</em><b>{remainingFor(line) - receiveNow}</b></span>
          </label>;
        })}
        {error && <ErrorMessage message={error} />}
      </div>
      <footer className="orders-review-actions">
        <button type="button" style={secondaryButtonStyle} disabled={saving} onClick={onClose}>Cancel</button>
        <button type="submit" className="primary-button" disabled={saving}>{saving ? "Receiving…" : "Confirm Receipt"}</button>
      </footer>
    </form>
  </div>;
}

function OrderCorrectionModal({
  order,
  products,
  onClose,
  onCorrected,
}: {
  order: Order;
  products: Product[];
  onClose: () => void;
  onCorrected: () => Promise<void>;
}) {
  const [shippingCost, setShippingCost] = useState(String(order.shippingCost));
  const [tariffCost, setTariffCost] = useState(String(order.tariffCost));
  const [otherCost, setOtherCost] = useState(String(order.otherCost));
  const [adjustment, setAdjustment] = useState(String(order.adjustment));
  const [lineCosts, setLineCosts] = useState<Record<number, string>>(
    Object.fromEntries(order.lines.map(line => [line.id, String(line.productCost)])),
  );
  const [reason, setReason] = useState("");
  const [notes, setNotes] = useState("");
  const [preview, setPreview] = useState<OrderCorrectionPreview | null>(null);
  const [working, setWorking] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const payload = () => ({
    reason: reason.trim(),
    notes: notes.trim(),
    shippingCost,
    tariffCost,
    otherCost,
    adjustment,
    lines: order.lines.map(line => ({ orderLineId: line.id, productCost: lineCosts[line.id] })),
  });
  const change = (setter: (value: string) => void, value: string) => {
    setter(value);
    setPreview(null);
  };

  async function requestPreview() {
    try {
      setWorking(true);
      setError(null);
      const response = await adminFetch(`/api/orders/${order.id}/correction-preview`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload()),
      });
      const body = await response.json().catch(() => null);
      if (!response.ok) throw new Error(body?.error ?? "Order correction could not be previewed.");
      setPreview(body as OrderCorrectionPreview);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Order correction could not be previewed.");
    } finally {
      setWorking(false);
    }
  }

  async function commit() {
    if (!preview) return;
    try {
      setWorking(true);
      setError(null);
      const response = await adminFetch(`/api/orders/${order.id}/corrections`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload()),
      });
      const body = await response.json().catch(() => null);
      if (!response.ok) throw new Error(body?.error ?? "Order correction could not be saved.");
      await onCorrected();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Order correction could not be saved.");
    } finally {
      setWorking(false);
    }
  }

  return <div className="modal-backdrop orders-review-backdrop">
    <div className="modal-surface orders-correction-modal" role="dialog" aria-modal="true" aria-labelledby="order-correction-title">
      <header className="orders-modal-header"><div><span>Audited reconciliation</span><h2 id="order-correction-title">Correct {order.orderNumber}</h2><p>Only untouched finalized inventory can use this workflow. Quantities and receiving state will not change.</p></div><button type="button" aria-label="Close" disabled={working} onClick={onClose}>×</button></header>
      <div className="orders-correction-body">
        <section><h3>Corrected financial values</h3><div className="orders-correction-grid">
          <label>Shipping<input style={inputStyle} type="number" min="0" step="0.01" value={shippingCost} onChange={event => change(setShippingCost, event.target.value)} /></label>
          <label>Tariffs<input style={inputStyle} type="number" min="0" step="0.01" value={tariffCost} onChange={event => change(setTariffCost, event.target.value)} /></label>
          <label>Other<input style={inputStyle} type="number" min="0" step="0.01" value={otherCost} onChange={event => change(setOtherCost, event.target.value)} /></label>
          <label>Adjustment<input style={inputStyle} type="number" step="0.01" value={adjustment} onChange={event => change(setAdjustment, event.target.value)} /></label>
        </div><div className="orders-correction-lines">{order.lines.map(line => <label key={line.id}><span><strong>{getProductLabel(line.purchasedProduct, line.purchasedProductId, products)}</strong><small>{line.sellableQuantity} sellable units · current {money(line.productCost)}</small></span><span>Corrected Product Cost<input style={inputStyle} type="number" min="0.01" step="0.01" value={lineCosts[line.id]} onChange={event => { setLineCosts(current => ({ ...current, [line.id]: event.target.value })); setPreview(null); }} /></span></label>)}</div></section>
        <section className="orders-correction-reason"><h3>Audit reason</h3><label>Reason<input style={inputStyle} maxLength={200} value={reason} onChange={event => change(setReason, event.target.value)} placeholder="Why is this finalized order being corrected?" /></label><label>Notes <span>Optional</span><textarea maxLength={2000} value={notes} onChange={event => change(setNotes, event.target.value)} /></label></section>
        {preview && <section className="orders-correction-preview"><div><h3>Correction Preview</h3><p>The server recalculated official Value Allocation. Review before committing.</p></div><div className="orders-correction-summary"><SummaryBox label="Product Cost" value={`${money(preview.oldProductCost)} → ${money(preview.newProductCost)}`} /><SummaryBox label="Order Total" value={`${money(preview.oldOrderTotal)} → ${money(preview.newOrderTotal)}`} /><SummaryBox label="Inventory Value Impact" value={signedMoney(preview.inventoryValueImpact)} /><SummaryBox label="SEALED Funds Impact" value={signedMoney(preview.fundImpact)} /></div><div className="table-scroll"><table className="orders-table"><thead><tr><TableHeader>Product</TableHeader><TableHeader>Product Cost</TableHeader><TableHeader>Landed Cost</TableHeader><TableHeader>Landed / Unit</TableHeader></tr></thead><tbody>{preview.lines.map(line => { const source = order.lines.find(item => item.id === line.orderLineId)!; return <tr key={line.orderLineId}><TableCell>{getProductLabel(source.sellableProduct, source.sellableProductId, products)}</TableCell><TableCell>{money(line.oldProductCost)} → {money(line.newProductCost)}</TableCell><TableCell>{money(line.oldLandedCost)} → {money(line.newLandedCost)}</TableCell><TableCell>{money(line.oldLandedUnitCost)} → {money(line.newLandedUnitCost)}</TableCell></tr>; })}</tbody></table></div></section>}
        {error && <ErrorMessage message={error} />}
      </div>
      <footer className="orders-review-actions"><button type="button" style={secondaryButtonStyle} disabled={working} onClick={onClose}>Cancel</button>{preview ? <><button type="button" className="secondary-button" disabled={working} onClick={() => setPreview(null)}>Back to Values</button><button type="button" className="primary-button" disabled={working} onClick={() => void commit()}>{working ? "Applying…" : "Confirm & Apply Correction"}</button></> : <button type="button" className="primary-button" disabled={working || !reason.trim()} onClick={() => void requestPreview()}>{working ? "Calculating…" : "Review Correction"}</button>}</footer>
    </div>
  </div>;
}

function OrderCorrectionHistoryModal({ order, products, onClose }: { order: Order; products: Product[]; onClose: () => void }) {
  return <div className="modal-backdrop orders-review-backdrop"><div className="modal-surface orders-correction-history" role="dialog" aria-modal="true" aria-labelledby="correction-history-title"><header className="orders-modal-header"><div><span>Immutable audit history</span><h2 id="correction-history-title">Corrections · {order.orderNumber}</h2><p>Current values appear on the order. Every prior correction remains recorded below.</p></div><button type="button" aria-label="Close" onClick={onClose}>×</button></header><div className="orders-correction-body">{order.corrections.map((correction, index) => <article className="orders-correction-history-card" key={correction.id}><header><div><span>Correction #{index + 1}</span><strong>{correction.reason}</strong><small>{formatDate(correction.createdAt)}</small></div><div><span>Order Total</span><strong>{money(correction.oldOrderTotal)} → {money(correction.newOrderTotal)}</strong><small>Funds impact {signedMoney(Number(correction.fundImpact))}</small></div></header>{correction.notes && <p>{correction.notes}</p>}<div className="orders-correction-change-list">{correction.changes.map(change => { const line = change.orderLineId === null ? null : order.lines.find(item => item.id === change.orderLineId); return <div key={change.id}><span>{line ? `${getProductLabel(line.sellableProduct, line.sellableProductId, products)} · ` : ""}{correctionFieldLabel(change.field)}</span><strong>{correctionChangeValue(change.field, change.oldValue)} → {correctionChangeValue(change.field, change.newValue)}</strong></div>; })}</div></article>)}</div><footer className="orders-review-actions"><button type="button" className="primary-button" onClick={onClose}>Close</button></footer></div></div>;
}

function signedMoney(value: number) {
  return `${value > 0 ? "+" : ""}${money(value)}`;
}

function correctionFieldLabel(field: string) {
  return ({ SHIPPING_COST: "Shipping", TARIFF_COST: "Tariffs", OTHER_COST: "Other Cost", ADJUSTMENT: "Adjustment", PRODUCT_COST: "Product Cost", LANDED_COST: "Landed Cost", LANDED_UNIT_COST: "Landed Cost / Unit" } as Record<string, string>)[field] ?? field;
}

function correctionChangeValue(field: string, value: string | number) {
  return field === "LANDED_UNIT_COST" ? `$${Number(value).toFixed(6)}` : money(value);
}

function OrderFinalizationReview({
  order,
  products,
  working,
  error,
  onBack,
  onFinalize,
  funding,
}: {
  order: Order;
  products: Product[];
  working: boolean;
  error: string | null;
  onBack: () => void;
  onFinalize: () => void;
  funding: ReactNode;
}) {
  const [method, setMethod] = useState<LandedCostMethod>("VALUE");
  const analyses = {
    VALUE: analyzeLandedCosts(order, "VALUE"),
    BLEND: analyzeLandedCosts(order, "BLEND"),
    QUANTITY: analyzeLandedCosts(order, "QUANTITY"),
  };
  const analysis = analyses[method as keyof typeof analyses];
  const productCost = calculateProductCost(order);
  const warnings: string[] = [];
  let projectedRevenueCents = 0;
  let missingPriceUnits = 0;
  const missingPriceProductIds = new Set<number>();

  order.lines.forEach((line, index) => {
    const product = line.sellableProduct ?? products.find(item => item.id === line.sellableProductId);
    const price = product?.expectedSalePrice;
    const landedUnitCost = analysis.lines[index].landedUnitCost;
    if (price === null || price === undefined || !Number.isFinite(Number(price))) {
      missingPriceProductIds.add(line.sellableProductId);
      missingPriceUnits += line.sellableQuantity;
      warnings.push(`${product?.name ?? `Product #${line.sellableProductId}`} has no expected sale price.`);
      return;
    }
    const numericPrice = Number(price);
    projectedRevenueCents += Math.round(numericPrice * 100) * line.sellableQuantity;
    if (numericPrice < landedUnitCost) {
      warnings.push(`${product?.name ?? `Product #${line.sellableProductId}`} is priced below landed cost in this view.`);
    } else if (numericPrice > 0 && (numericPrice - landedUnitCost) / numericPrice < 0.2) {
      warnings.push(`${product?.name ?? `Product #${line.sellableProductId}`} has an expected margin below 20% in this view.`);
    }
  });
  const projectionComplete = missingPriceProductIds.size === 0;
  const projectedRevenue = projectedRevenueCents / 100;
  const totalLandedCost = analysis.expectedTotal;
  const projectedGrossProfit = projectedRevenue - totalLandedCost;
  const projectedGrossMargin = projectedRevenue > 0 ? projectedGrossProfit / projectedRevenue : null;
  const projectedRoi = totalLandedCost !== 0 ? projectedGrossProfit / totalLandedCost : null;

  return <div className="modal-backdrop orders-review-backdrop">
    <div className="modal-surface orders-review-modal" role="dialog" aria-modal="true" aria-labelledby={`finalize-review-${order.id}`}>
      <header className="orders-modal-header">
        <div><h2 id={`finalize-review-${order.id}`}>Review &amp; Finalize {order.orderNumber}</h2><p>Review landed cost before ownership and funds are committed. Physical inventory will be received separately.</p></div>
        <button type="button" onClick={onBack} disabled={working} style={closeButtonStyle}>×</button>
      </header>
      <div className="orders-review-body">
        {funding}
        <section className="orders-landed-analysis orders-review-analysis">
          <div className="orders-landed-header">
            <div><h3>Landed Cost Allocation</h3><p>{method === "VALUE" ? "Official finalization method. These values will be recalculated by the server." : "Analytical view only. Finalization still uses Value Allocation."}</p></div>
            <div className="orders-landed-control" aria-label="Allocation view"><span>Allocation View</span><div role="group">
              {(["VALUE", "BLEND", "QUANTITY"] as LandedCostMethod[]).map(item => <button key={item} type="button" className={method === item ? "is-active" : ""} aria-pressed={method === item} onClick={() => setMethod(item)}>{item === "VALUE" ? "Value Allocation" : item === "BLEND" ? "50/50 Blend" : "Quantity Allocation"}</button>)}
            </div></div>
          </div>
          <div className="table-scroll"><table className="orders-table orders-review-table"><thead><tr>
            <TableHeader>Product</TableHeader><TableHeader>Sellable Qty</TableHeader><TableHeader>Product Cost</TableHeader><TableHeader>Shipping</TableHeader><TableHeader>Tariff</TableHeader><TableHeader>Other</TableHeader><TableHeader>Adjustment</TableHeader><TableHeader>Total Landed</TableHeader><TableHeader>Landed / Unit</TableHeader><TableHeader>Expected Price</TableHeader><TableHeader>Profit / Unit</TableHeader><TableHeader>Gross Margin</TableHeader>
          </tr></thead><tbody>{order.lines.map((line, index) => {
            const row = analysis.lines[index];
            const product = line.sellableProduct ?? products.find(item => item.id === line.sellableProductId);
            const rawExpectedPrice = product?.expectedSalePrice ?? null;
            const expectedPrice = rawExpectedPrice !== null && Number.isFinite(Number(rawExpectedPrice))
              ? Number(rawExpectedPrice)
              : null;
            const profit = expectedPrice === null ? null : Number(expectedPrice) - row.landedUnitCost;
            const margin = expectedPrice === null || Number(expectedPrice) === 0 ? null : profit! / Number(expectedPrice);
            return <tr key={line.id}><TableCell>{product ? `${product.itemId} — ${product.name}` : `Product #${line.sellableProductId}`}</TableCell><TableCell>{line.sellableQuantity}</TableCell><TableCell>{money(line.productCost)}</TableCell><TableCell>{money(row.allocatedShipping)}</TableCell><TableCell>{money(row.allocatedTariff)}</TableCell><TableCell>{money(row.allocatedOther)}</TableCell><TableCell>{money(row.allocatedAdjustment)}</TableCell><TableCell>{money(row.landedCost)}</TableCell><TableCell><strong>{money(row.landedUnitCost)}</strong></TableCell><TableCell>{expectedPrice === null ? "—" : money(expectedPrice)}</TableCell><TableCell>{profit === null ? "—" : money(profit)}</TableCell><TableCell>{margin === null ? "—" : `${(margin * 100).toFixed(1)}%`}</TableCell></tr>;
          })}</tbody></table></div>
        </section>
        <section className={projectionComplete ? "orders-order-projection" : "orders-order-projection is-incomplete"}>
          <div className="orders-projection-heading"><div><span>Order Projection</span><h3>Projected profitability</h3></div>{projectionComplete ? <strong>Complete pricing</strong> : <strong>Incomplete pricing</strong>}</div>
          <div className="orders-projection-metrics">
            <div><span>Projected Revenue</span><strong>{projectionComplete ? money(projectedRevenue) : "Incomplete"}</strong></div>
            <div><span>Total Landed Cost</span><strong>{money(totalLandedCost)}</strong></div>
            <div><span>Projected Gross Profit</span><strong>{projectionComplete ? money(projectedGrossProfit) : "Incomplete"}</strong></div>
            <div><span>Projected Gross Margin</span><strong>{projectionComplete && projectedGrossMargin !== null ? `${(projectedGrossMargin * 100).toFixed(1)}%` : "—"}</strong></div>
            <div><span>Projected ROI</span><strong>{projectionComplete && projectedRoi !== null ? `${(projectedRoi * 100).toFixed(1)}%` : "—"}</strong></div>
          </div>
          {!projectionComplete && <p>{missingPriceProductIds.size} {missingPriceProductIds.size === 1 ? "product" : "products"} covering {missingPriceUnits} {missingPriceUnits === 1 ? "unit is" : "units are"} missing expected pricing. Finalization remains available.</p>}
        </section>
        {warnings.length > 0 && <section className="orders-review-warnings"><strong>Review warnings</strong><ul>{warnings.map((message, index) => <li key={`${index}-${message}`}>{message}</li>)}</ul></section>}
        <section className="orders-review-reconciliation"><h3>Order Reconciliation</h3><div><CostRow label="Product Cost" value={money(productCost)} /><CostRow label="Shipping" value={money(order.shippingCost)} /><CostRow label="Tariffs" value={money(order.tariffCost)} /><CostRow label="Other" value={money(order.otherCost)} /><CostRow label="Adjustment" value={money(order.adjustment)} /><CostRow label="Total Landed Cost" value={money(analysis.expectedTotal)} strong /></div><div><CostRow label="Total allocated to products" value={money(analysis.calculatedTotal)} /><CostRow label="Difference" value={money(analysis.reconciliationDifference)} strong /></div></section>
        {error && <ErrorMessage message={error} />}
      </div>
      <footer className="orders-review-actions"><button type="button" style={secondaryButtonStyle} disabled={working} onClick={onBack}>Back to Order</button><div><span>Finalizes with Value Allocation</span><button type="button" className="primary-button" disabled={working} onClick={onFinalize}>{working ? "Finalizing..." : "Finalize Order"}</button></div></footer>
    </div>
  </div>;
}

// ---------------------------------------------------------
// ADD ORDER LINE
// ---------------------------------------------------------

function AddOrderLineModal({
  order,
  line,
  products,
  onClose,
  onAdded,
}: {
  order: Order;
  line?: OrderLine;
  products: Product[];
  onClose: () => void;
  onAdded: () => Promise<void>;
}) {
  const [catalogProducts, setCatalogProducts] = useState(products);
  const catalogRefresh = useLatestRead();
  const [showCreateProduct, setShowCreateProduct] = useState(false);
  const activeProducts =
    catalogProducts.filter(
      (product) => product.active && product.type === "SEALED"
    );

  const [form, setForm] = useState<NewLineForm>({
    purchasedProductId: (line?.purchasedProductId ?? activeProducts[0]?.id)?.toString() ?? "",
    quantityPurchased: line?.quantityPurchased.toString() ?? "1",
    priceEach: line ? (Number(line.productCost) / line.quantityPurchased).toFixed(2) : "",
  });

  let inventoryPreview = null;
  let conversionError: string | null = null;
  try {
    inventoryPreview = resolveOrderInventory(
      catalogProducts, Number(form.purchasedProductId), Number(form.quantityPurchased)
    );
  } catch (error) {
    conversionError = error instanceof Error ? error.message : "Invalid conversion.";
  }
  // Older lines may have totals that do not divide into an exact cent price.
  // Preserve that total unless the user changes quantity or price.
  const preserveLineTotal = line !== undefined &&
    form.quantityPurchased === line.quantityPurchased.toString() &&
    form.priceEach === (Number(line.productCost) / line.quantityPurchased).toFixed(2);
  const productCost = preserveLineTotal ? Number(line.productCost)
    : Math.round(Number(form.priceEach) * 100) * Number(form.quantityPurchased) / 100;

  const [saving, setSaving] =
    useState(false);

  const [error, setError] =
    useState<string | null>(null);

  function updateForm<
    K extends keyof NewLineForm,
  >(
    field: K,
    value: NewLineForm[K]
  ) {
    setForm((current) => ({
      ...current,
      [field]: value,
    }));
  }

  async function handleSubmit(
    event: FormEvent<HTMLFormElement>
  ) {
    event.preventDefault();

    const purchasedProductId =
      Number(
        form.purchasedProductId
      );

    const quantityPurchased = Number(form.quantityPurchased);
    const priceEach = Number(form.priceEach);
    if (conversionError) {
      setError(conversionError);
      return;
    }
    if (!Number.isFinite(priceEach) || priceEach <= 0) {
      setError("Purchase price each must be greater than zero.");
      return;
    }

    try {
      setSaving(true);
      setError(null);

      const response = await adminFetch(
        line ? `/api/orders/${order.id}/lines/${line.id}` : `/api/orders/${order.id}/lines`,
        {
          method: line ? "PATCH" : "POST",

          headers: {
            "Content-Type":
              "application/json",
          },

          body: JSON.stringify({
            purchasedProductId,
            quantityPurchased,
            ...(preserveLineTotal ? {productCost: line.productCost} : {priceEach}),
          }),
        }
      );

      const body =
        await response
          .json()
          .catch(() => null);

      if (!response.ok) {
        throw new Error(
          body?.error ??
            "Product could not be added to the order."
        );
      }

      await onAdded();
    } catch (error) {
      console.error(
        "Order line creation error:",
        error
      );

      setError(
        error instanceof Error
          ? error.message
          : "Product could not be added."
      );
    } finally {
      setSaving(false);
    }
  }

  return (
    <ModalShell
      onClose={onClose}
      title={line ? "Edit Product Line" : "Add Product"}
      subtitle={`${line ? "Update" : "Add"} a product line in ${order.orderNumber}. Inventory conversion uses the current catalog.`}
    >
      <form onSubmit={handleSubmit}>
        <FormField
          label="Purchased Product"
          hint="The product exactly as it was purchased."
        >
          <div className="orders-product-select-row">
            <select
              value={form.purchasedProductId}
              onChange={(event) => updateForm("purchasedProductId", event.target.value)}
              style={inputStyle}
            >
              {activeProducts.map((product) => (
                <option key={product.id} value={product.id}>
                  {product.itemId} — {product.name}
                </option>
              ))}
            </select>
            <button type="button" className="secondary-button" onClick={() => setShowCreateProduct(true)}>
              + Create New Product
            </button>
          </div>
        </FormField>

        <div style={twoColumnStyle}>
          <FormField
            label="Purchased Quantity"
          >
            <input
              type="number"
              min="1"
              step="1"
              value={
                form.quantityPurchased
              }
              onChange={(event) =>
                updateForm(
                  "quantityPurchased",
                  event.target.value
                )
              }
              style={inputStyle}
            />
          </FormField>

          <MoneyField
            label="Purchase Price Each"
            value={form.priceEach}
            onChange={(value) =>
              updateForm(
                "priceEach",
                value
              )
            }
          />
        </div>

        <div style={twoColumnStyle}>
          <SummaryBox label="Total Product Cost" value={money(Number.isFinite(productCost) ? productCost : 0)} />
          <SummaryBox
            label="Inventory Created on Finalization"
            value={inventoryPreview
              ? `${inventoryPreview.quantity} \u00d7 ${inventoryPreview.product.name}`
              : "Conversion unavailable"}
          />
        </div>
        {conversionError && <ErrorMessage message={conversionError} />}

        {error && (
          <ErrorMessage
            message={error}
          />
        )}

        <ModalActions
          onCancel={onClose}
          saving={saving}
          submitLabel={line ? "Save Changes" : "Add Product"}
        />
      </form>
      {showCreateProduct && (
        <ProductModal
          mode="add"
          products={catalogProducts}
          onClose={() => setShowCreateProduct(false)}
          onSaved={async (createdProduct) => {
            setCatalogProducts(current => [...current, createdProduct]);
            if (createdProduct.unitType === "CASE") {
              const request = new AbortController();
              catalogRefresh.current?.abort();
              catalogRefresh.current = request;
              try {
                const response = await adminFetch("/api/products", { signal: request.signal });
                if (!response.ok) throw new Error();
                const data = await response.json() as Product[];
                if (request.signal.aborted) return;
                setCatalogProducts(data);
              } catch {
                if (!request.signal.aborted) setError("Product saved. Matching Box options could not be refreshed.");
              }
            }
            updateForm("purchasedProductId", String(createdProduct.id));
            setShowCreateProduct(false);
          }}
        />
      )}
    </ModalShell>
  );
}

// ---------------------------------------------------------
// CALCULATIONS
// ---------------------------------------------------------

function calculateProductCost(
  order: Order
) {
  return (
    order.lines?.reduce(
      (total, line) =>
        total +
        Number(
          line.productCost ?? 0
        ),
      0
    ) ?? 0
  );
}

function calculateAdditionalCost(
  order: Order
) {
  return (
    Number(
      order.shippingCost ?? 0
    ) +
    Number(
      order.tariffCost ?? 0
    ) +
    Number(
      order.otherCost ?? 0
    ) +
    Number(
      order.adjustment ?? 0
    )
  );
}

function calculateOrderTotal(
  order: Order
) {
  return (
    calculateProductCost(order) +
    calculateAdditionalCost(order)
  );
}

function numberOrZero(
  value: string
) {
  if (value.trim() === "") {
    return 0;
  }

  const parsed = Number(value);

  return Number.isFinite(parsed)
    ? parsed
    : 0;
}

function getProductLabel(
  includedProduct:
    | Product
    | undefined,
  productId: number,
  products: Product[]
) {
  const product =
    includedProduct ??
    products.find(
      (item) =>
        item.id === productId
    );

  if (!product) {
    return `Product #${productId}`;
  }

  return `${product.itemId} — ${product.name}`;
}

// ---------------------------------------------------------
// SHARED ORDER UI
// ---------------------------------------------------------

function OrderMetric({
  label,
  value,
  detail,
}: {
  label: string;
  value: string;
  detail: string;
}) {
  return (
    <article className="metric-card">
      <span className="metric-label">
        {label}
      </span>

      <strong className="metric-value">
        {value}
      </strong>

      <span className="metric-detail">
        {detail}
      </span>
    </article>
  );
}

function FilterButton({
  label,
  active,
  onClick,
}: {
  label: string;
  active: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={active ? "orders-filter is-active" : "orders-filter"}
      aria-pressed={active}
    >
      {label}
    </button>
  );
}

function OrderStatusBadge({
  status,
  receivingStatus,
}: {
  status: OrderStatus;
  receivingStatus?: OrderReceivingStatus;
}) {
  const finalized =
    status === "FINALIZED";

  return (
    <span
      className={finalized ? `orders-status is-finalized is-${(receivingStatus ?? "DELIVERED").toLowerCase()}` : "orders-status is-draft"}
    >
      {finalized
        ? receivingStatusLabel(receivingStatus ?? "DELIVERED")
        : "Draft"}
    </span>
  );
}

function receivingStatusLabel(status: OrderReceivingStatus) {
  if (status === "CANCELED") return "Canceled";
  if (status === "ON_THE_WAY") return "On the Way";
  if (status === "PARTIALLY_DELIVERED") return "Partially Delivered";
  if (status === "DELIVERED") return "Delivered";
  if (status === "ORDERED") return "Ordered";
  return "Draft";
}

function TableHeader({
  children,
}: {
  children: ReactNode;
}) {
  return (
    <th className="orders-th">
      {children}
    </th>
  );
}

function TableCell({
  children,
}: {
  children: ReactNode;
}) {
  return (
    <td className="orders-td">
      {children}
    </td>
  );
}

function FormField({
  label,
  hint,
  children,
}: {
  label: string;
  hint?: string;
  children: ReactNode;
}) {
  return (
    <div
      style={{
        marginBottom: "12px",
      }}
    >
      <label style={fieldLabelStyle}>
        {label}
      </label>

      {children}

      {hint && (
        <p
          style={{
            margin: "6px 0 0",
            color: "#696a71",
            fontSize: "11px",
            lineHeight: 1.5,
          }}
        >
          {hint}
        </p>
      )}
    </div>
  );
}

function MoneyField({
  label,
  value,
  onChange,
  allowNegative = false,
}: {
  label: string;
  value: string;
  onChange: (
    value: string
  ) => void;
  allowNegative?: boolean;
}) {
  return (
    <FormField label={label}>
      <div
        style={{
          position: "relative",
        }}
      >
        <span style={currencyStyle}>
          $
        </span>

        <input
          type="number"
          min={
            allowNegative
              ? undefined
              : "0"
          }
          step="0.01"
          value={value}
          onChange={(event) =>
            onChange(
              event.target.value
            )
          }
          placeholder="0.00"
          style={{
            ...inputStyle,
            paddingLeft: "28px",
          }}
        />
      </div>
    </FormField>
  );
}

function ModalShell({
  title,
  subtitle,
  children,
  onClose,
  wide = false,
  inline = false,
}: {
  title: string;
  subtitle: string;
  children: ReactNode;
  onClose: () => void;
  wide?: boolean;
  inline?: boolean;
}) {
  if (inline) return <section className="inline-order-detail" aria-label={title}>
    <header className="orders-modal-header"><div><h3>{title}</h3><p>{subtitle}</p></div></header>
    <div className="inline-order-body">{children}</div>
  </section>;
  return (
    <div
      className="modal-backdrop"
      onMouseDown={(event) => {
        if (
          event.target ===
          event.currentTarget
        ) {
          onClose();
        }
      }}
    >
      <div
        className="modal-surface orders-modal"
        style={{
          maxWidth: wide
            ? "920px"
            : "620px",
        }}
      >
        <div className="orders-modal-header">
          <div>
            <h2
              style={{
                margin: 0,
                fontSize: "18px",
              }}
            >
              {title}
            </h2>

            <p
              style={{
                margin: "6px 0 0",
                color: "#777880",
                fontSize: "12px",
              }}
            >
              {subtitle}
            </p>
          </div>

          <button
            type="button"
            onClick={onClose}
            style={closeButtonStyle}
          >
            ×
          </button>
        </div>

        <div
          style={{
            padding: "24px",
            maxHeight: "75vh",
            overflowY: "auto",
          }}
        >
          {children}
        </div>
      </div>
    </div>
  );
}

function ModalActions({
  onCancel,
  saving,
  submitLabel,
}: {
  onCancel: () => void;
  saving: boolean;
  submitLabel: string;
}) {
  return (
    <div className="orders-modal-actions">
      <button
        type="button"
        onClick={onCancel}
        disabled={saving}
        style={
          secondaryButtonStyle
        }
      >
        Cancel
      </button>

      <button
        type="submit"
        className="primary-button"
        disabled={saving}
      >
        {saving
          ? "Saving..."
          : submitLabel}
      </button>
    </div>
  );
}

function ErrorMessage({
  message,
}: {
  message: string;
}) {
  return (
    <div className="orders-error">
      {message}
    </div>
  );
}

function SummaryBox({
  label,
  value,
}: {
  label: string;
  value: string;
}) {
  return (
    <div className="orders-summary-box">
      <span
        style={{
          color: "#777880",
          fontSize: "10px",
          fontWeight: 700,
          letterSpacing: "0.07em",
          textTransform: "uppercase",
        }}
      >
        {label}
      </span>

      <strong
        style={{
          marginTop: "6px",
          color: "#e5e5e7",
          fontSize: "17px",
        }}
      >
        {value}
      </strong>
    </div>
  );
}

function CostRow({
  label,
  value,
  strong = false,
}: {
  label: string;
  value: string;
  strong?: boolean;
}) {
  return (
    <div
      style={{
        display: "flex",
        justifyContent:
          "space-between",
        gap: "20px",
        padding: "8px 0",

        borderTop: strong
          ? "1px solid #303137"
          : "none",

        marginTop: strong
          ? "5px"
          : 0,

        paddingTop: strong
          ? "13px"
          : "8px",
      }}
    >
      <span
        style={{
          color: strong
            ? "#d0d0d3"
            : "#777880",

          fontSize: "12px",
          fontWeight: strong
            ? 700
            : 400,
        }}
      >
        {label}
      </span>

      <strong
        style={{
          color: "#e5e5e7",
          fontSize: "12px",
        }}
      >
        {value}
      </strong>
    </div>
  );
}

// ---------------------------------------------------------
// STYLES
// ---------------------------------------------------------

const smallButtonStyle = {
  boxSizing:
    "border-box" as const,
  padding: "7px 10px",
  border:
    "1px solid #303137",
  borderRadius: "7px",
  background: "#1d1e23",
  color: "#c8c8cd",
  cursor: "pointer",
  fontSize: "11px",
  fontWeight: 650,
};


const fieldLabelStyle = {
  display: "block",
  marginBottom: "7px",
  color: "#d0d0d3",
  fontSize: "12px",
  fontWeight: 650,
};

const twoColumnStyle = {
  display: "grid",
  gridTemplateColumns:
    "repeat(auto-fit, minmax(200px, 1fr))",
  gap: "14px",
};

const currencyStyle = {
  position:
    "absolute" as const,
  left: "13px",
  top: "50%",
  transform:
    "translateY(-50%)",
  color: "#777880",
};

const closeButtonStyle = {
  border: 0,
  background: "transparent",
  color: "#777880",
  cursor: "pointer",
  fontSize: "20px",
};
