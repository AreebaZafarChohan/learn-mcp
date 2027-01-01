import { createRoot } from "react-dom/client";
import {
  formatNumber,
  parseOrdersData,
  stateFromResult,
  type OrdersData,
} from "./data";
import {
  ConnectionGate,
  EmptyPanel,
  ErrorPanel,
  LoadingPanel,
  WidgetErrorBoundary,
  useWidget,
} from "./shared";

function OrdersTable({ data }: { data: OrdersData }) {
  if (data.orders.length === 0) {
    return (
      <EmptyPanel
        title="No orders found"
        message="This company has no orders matching this request. Try another date range, customer or product in the chat."
      />
    );
  }

  const shown = data.orders.length;
  const subtitle =
    shown === 1 ? "1 order, newest first" : `${shown} orders, newest first`;

  return (
    <div className="stockroom-widget">
      <section className="widget-card" aria-label="Orders table">
        <header className="widget-header">
          <div>
            <h2 className="widget-title">Orders</h2>
            <p className="widget-subtitle">{subtitle}</p>
          </div>
          <div>
            {data.hasMore ? (
              <span className="badge">More pages available</span>
            ) : (
              <span className="badge">All matching orders shown</span>
            )}
          </div>
        </header>
        <div className="widget-body">
          <div className="table-scroll">
            <table className="orders-table">
              <caption>
                Orders for the signed-in company, newest first
              </caption>
              <thead>
                <tr>
                  <th scope="col">Order</th>
                  <th scope="col">Date</th>
                  <th scope="col">Customer</th>
                  <th scope="col">City</th>
                  <th scope="col" className="num">
                    Lines
                  </th>
                  <th scope="col" className="num">
                    Units
                  </th>
                  <th scope="col" className="num">
                    Total
                  </th>
                </tr>
              </thead>
              <tbody>
                {data.orders.map((order) => (
                  <tr key={order.orderId}>
                    <td className="mono cell-primary">{order.orderId}</td>
                    <td className="mono">{order.orderDate}</td>
                    <td>
                      <div className="cell-primary">{order.customerName}</div>
                      <div className="cell-secondary">
                        {order.customerEmail}
                      </div>
                    </td>
                    <td>{order.customerCity}</td>
                    <td className="num">{order.lineCount}</td>
                    <td className="num">{order.units}</td>
                    <td className="num cell-primary">
                      {formatNumber(order.total)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="table-note">
            {data.hasMore
              ? "Ask for the next page in the chat to see older orders."
              : `Showing up to ${data.limit} orders per page.`}
          </p>
        </div>
      </section>
    </div>
  );
}

function OrdersTableApp() {
  const connection = useWidget();
  const state = stateFromResult(connection.toolResult, parseOrdersData);

  return (
    <WidgetErrorBoundary>
      <ConnectionGate
        connection={connection}
        loadingLabel="Connecting to the orders widget..."
      >
        {state.status === "loading" ? (
          <LoadingPanel label="Loading orders..." />
        ) : state.status === "error" ? (
          <ErrorPanel message={state.message} />
        ) : (
          <OrdersTable data={state.data} />
        )}
      </ConnectionGate>
    </WidgetErrorBoundary>
  );
}

const root = document.getElementById("root");
if (root) {
  createRoot(root).render(<OrdersTableApp />);
}
