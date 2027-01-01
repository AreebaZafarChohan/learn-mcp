import { useEffect, useMemo, useState, type FormEvent } from "react";
import { createRoot } from "react-dom/client";
import {
  formatNumber,
  parseOrderWidgetPayload,
  prepareOrderPayload,
  readCreatedOrderResult,
  stateFromResult,
  type CreatedOrder,
  type OrderFormData,
  type OrderFormProduct,
} from "./data";
import {
  ConnectionGate,
  ErrorPanel,
  LoadingPanel,
  WidgetErrorBoundary,
  useWidget,
  type WidgetConnection,
} from "./shared";

type WidgetApp = NonNullable<WidgetConnection["app"]>;

type LineDraft = {
  productId: string;
  quantity: string;
};

function initialLines(data: OrderFormData): LineDraft[] {
  const known = new Set(data.products.map((product) => product.productId));
  const prefilled = data.prefill.lines
    .filter((line) => known.has(line.productId))
    .map((line) => ({
      productId: line.productId,
      quantity: String(line.quantity),
    }));
  return prefilled.length > 0 ? prefilled : [{ productId: "", quantity: "1" }];
}

function OrderCreated({
  order,
  onNewOrder,
}: {
  order: CreatedOrder;
  onNewOrder?: () => void;
}) {
  return (
    <div className="stockroom-widget">
      <section className="widget-card" aria-label="Order created">
        <header className="widget-header">
          <div>
            <h2 className="widget-title">Order created</h2>
            <p className="widget-subtitle">{order.orderId}</p>
          </div>
          <div>
            <span className="badge">Saved</span>
          </div>
        </header>
        <div className="widget-body">
          <div className="success-panel" role="status">
            <p className="success-title">Saved for {order.customerName}</p>
            <p className="success-summary">
              Order {order.orderId} on {order.orderDate}: {order.lineCount}{" "}
              line{order.lineCount === 1 ? "" : "s"}, {order.units} unit
              {order.units === 1 ? "" : "s"}, total{" "}
              {formatNumber(order.total)}.
            </p>
            <div className="table-scroll">
              <table className="success-table">
                <caption className="visually-hidden">
                  Lines saved on order {order.orderId}
                </caption>
                <thead>
                  <tr>
                    <th scope="col">Product</th>
                    <th scope="col" className="num">
                      Quantity
                    </th>
                    <th scope="col" className="num">
                      Unit price
                    </th>
                    <th scope="col" className="num">
                      Line total
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {order.lines.map((line) => (
                    <tr key={line.productId}>
                      <td>
                        {line.productName}
                        <span className="state-hint"> ({line.productId})</span>
                      </td>
                      <td className="num">{line.quantity}</td>
                      <td className="num">{formatNumber(line.unitPrice)}</td>
                      <td className="num">{formatNumber(line.lineTotal)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {onNewOrder ? (
              <div className="form-actions">
                <button type="button" className="primary" onClick={onNewOrder}>
                  Start another order
                </button>
              </div>
            ) : null}
          </div>
        </div>
      </section>
    </div>
  );
}

function OrderFormPanel({
  app,
  initial,
}: {
  app: WidgetApp;
  initial: OrderFormData;
}) {
  const [customerId, setCustomerId] = useState("");
  const [orderDate, setOrderDate] = useState("");
  const [lines, setLines] = useState<LineDraft[]>([
    { productId: "", quantity: "1" },
  ]);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [created, setCreated] = useState<CreatedOrder | null>(null);

  const resetFromInitial = () => {
    const customerKnown = initial.customers.some(
      (customer) => customer.customerId === initial.prefill.customerId,
    );
    setCustomerId(
      customerKnown && initial.prefill.customerId !== null
        ? initial.prefill.customerId
        : "",
    );
    setOrderDate(initial.prefill.orderDate ?? "");
    setLines(initialLines(initial));
    setError(null);
    setCreated(null);
  };

  useEffect(() => {
    resetFromInitial();
    // Re-run only when a new form payload arrives from the host.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initial]);

  const productById = useMemo(() => {
    const map = new Map<string, OrderFormProduct>();
    for (const product of initial.products) {
      map.set(product.productId, product);
    }
    return map;
  }, [initial.products]);

  const selectedCustomer = initial.customers.find(
    (customer) => customer.customerId === customerId,
  );

  if (created !== null) {
    return <OrderCreated order={created} onNewOrder={resetFromInitial} />;
  }

  if (initial.customers.length === 0 || initial.products.length === 0) {
    return (
      <div className="stockroom-widget">
        <div className="state-panel" role="status">
          <p className="state-title">The order form is not ready</p>
          <p className="state-text">
            {initial.customers.length === 0
              ? "This company has no customers yet, so an order cannot be created."
              : "This company has no products yet, so an order cannot be created."}
          </p>
          <p className="state-hint">Add customers and products, then ask again.</p>
        </div>
      </div>
    );
  }

  const updateLine = (index: number, patch: Partial<LineDraft>) => {
    setLines((current) =>
      current.map((line, lineIndex) =>
        lineIndex === index ? { ...line, ...patch } : line,
      ),
    );
  };

  const addLine = () => {
    if (lines.length >= initial.limits.maxLines) return;
    setLines((current) => [...current, { productId: "", quantity: "1" }]);
  };

  const removeLine = (index: number) => {
    setLines((current) =>
      current.length <= 1 ? current : current.filter((_, i) => i !== index),
    );
  };

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError(null);

    const prepared = prepareOrderPayload(
      {
        customerId,
        orderDate,
        lines: lines.map((line) => ({
          productId: line.productId,
          quantity: Number(line.quantity),
        })),
      },
      initial.limits,
    );
    if (!prepared.ok) {
      setError(prepared.message);
      return;
    }

    setSubmitting(true);
    try {
      const result = await app.callServerTool({
        name: "create_order",
        arguments: prepared.payload,
      });
      const saved = readCreatedOrderResult(result);
      if (!saved.ok) {
        setError(saved.message);
        return;
      }
      setCreated(saved.order);
    } catch (caught) {
      setError(
        caught instanceof Error && caught.message.trim() !== ""
          ? caught.message
          : "The order could not be created. Check the connection and try again.",
      );
    } finally {
      setSubmitting(false);
    }
  };

  const canRemove = lines.length > 1;

  return (
    <div className="stockroom-widget">
      <section className="widget-card" aria-label="New order form">
        <header className="widget-header">
          <div>
            <h2 className="widget-title">New order</h2>
            <p className="widget-subtitle">
              Prices are taken from the company's current catalog when the
              order is saved.
            </p>
          </div>
          <div>
            <span className="badge">Stockroom</span>
          </div>
        </header>
        <div className="widget-body">
          <form onSubmit={submit} noValidate>
            <div className="form-grid">
              <div className="field">
                <label htmlFor="order-customer">Customer</label>
                <select
                  id="order-customer"
                  value={customerId}
                  onChange={(event) => setCustomerId(event.target.value)}
                  disabled={submitting}
                  required
                >
                  <option value="">Choose a customer</option>
                  {initial.customers.map((customer) => (
                    <option key={customer.customerId} value={customer.customerId}>
                      {customer.name} — {customer.customerId}
                    </option>
                  ))}
                </select>
                <span className="field-hint">
                  {selectedCustomer !== undefined
                    ? `${selectedCustomer.city} · ${selectedCustomer.email}`
                    : "Choose one of this company's customers."}
                </span>
              </div>
              <div className="field">
                <label htmlFor="order-date">Order date (optional)</label>
                <input
                  id="order-date"
                  type="date"
                  value={orderDate}
                  onChange={(event) => setOrderDate(event.target.value)}
                  disabled={submitting}
                />
                <span className="field-hint">
                  Leave blank to use today in UTC.
                </span>
              </div>
            </div>

            <div className="lines">
              {lines.map((line, index) => {
                const product = productById.get(line.productId);
                const productFieldId = `order-line-${index}-product`;
                const quantityFieldId = `order-line-${index}-quantity`;
                return (
                  <div className="line-row" key={index}>
                    <div className="field">
                      <label htmlFor={productFieldId}>
                        Product — line {index + 1}
                      </label>
                      <select
                        id={productFieldId}
                        value={line.productId}
                        onChange={(event) =>
                          updateLine(index, { productId: event.target.value })
                        }
                        disabled={submitting}
                        required
                      >
                        <option value="">Choose a product</option>
                        {initial.products.map((item) => (
                          <option key={item.productId} value={item.productId}>
                            {item.name} — {formatNumber(item.price)}
                          </option>
                        ))}
                      </select>
                      <span className="field-hint">
                        {product !== undefined
                          ? `${product.category} · ${product.productId}`
                          : "Each product can appear once per order."}
                      </span>
                    </div>
                    <div className="field">
                      <label htmlFor={quantityFieldId}>Quantity</label>
                      <input
                        id={quantityFieldId}
                        type="number"
                        inputMode="numeric"
                        min={1}
                        max={initial.limits.maxQuantity}
                        step={1}
                        value={line.quantity}
                        onChange={(event) =>
                          updateLine(index, { quantity: event.target.value })
                        }
                        disabled={submitting}
                        required
                      />
                    </div>
                    {canRemove ? (
                      <button
                        type="button"
                        className="link-button remove-line"
                        onClick={() => removeLine(index)}
                        disabled={submitting}
                        aria-label={`Remove line ${index + 1}`}
                      >
                        Remove
                      </button>
                    ) : null}
                  </div>
                );
              })}
            </div>

            <button
              type="button"
              onClick={addLine}
              disabled={submitting || lines.length >= initial.limits.maxLines}
            >
              Add product line
            </button>
            <span className="field-hint">
              {" "}
              {lines.length} of {initial.limits.maxLines} lines, up to{" "}
              {initial.limits.maxQuantity} units per line.
            </span>

            {error !== null ? (
              <p className="form-error" role="alert">
                {error}
              </p>
            ) : null}

            <div className="form-actions">
              <button
                type="submit"
                className="primary"
                disabled={submitting}
              >
                {submitting ? "Saving order..." : "Create order"}
              </button>
            </div>
          </form>
        </div>
      </section>
    </div>
  );
}

function OrderFormApp() {
  const connection = useWidget();
  const state = useMemo(
    () => stateFromResult(connection.toolResult, parseOrderWidgetPayload),
    [connection.toolResult],
  );

  return (
    <WidgetErrorBoundary>
      <ConnectionGate
        connection={connection}
        loadingLabel="Connecting to the order form..."
      >
        {state.status === "loading" ? (
          <LoadingPanel label="Loading the order form..." />
        ) : state.status === "error" ? (
          <ErrorPanel message={state.message} />
        ) : state.data.kind === "created" ? (
          <OrderCreated order={state.data.order} />
        ) : connection.app !== null ? (
          <OrderFormPanel
            app={connection.app}
            initial={state.data.data}
          />
        ) : (
          <LoadingPanel label="Connecting to the order form..." />
        )}
      </ConnectionGate>
    </WidgetErrorBoundary>
  );
}

const root = document.getElementById("root");
if (root) {
  createRoot(root).render(<OrderFormApp />);
}
