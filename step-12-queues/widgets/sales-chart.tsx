import { createRoot } from "react-dom/client";
import {
  barPercent,
  formatNumber,
  parseSalesSummaryData,
  stateFromResult,
  summaryRowDetail,
  summaryRowLabel,
  summaryRowRevenue,
  type SalesSummaryData,
} from "./data";
import {
  ConnectionGate,
  EmptyPanel,
  ErrorPanel,
  LoadingPanel,
  WidgetErrorBoundary,
  useWidget,
} from "./shared";

function chartTitle(groupBy: SalesSummaryData["groupBy"]): string {
  if (groupBy === "month") return "Revenue by month";
  if (groupBy === "product") return "Top products by revenue";
  return "Top customers by revenue";
}

function SalesChart({ data }: { data: SalesSummaryData }) {
  if (data.rows.length === 0) {
    return (
      <EmptyPanel
        title="No sales to chart"
        message="This company has no sales matching this request. Try another date range or grouping in the chat."
      />
    );
  }

  const heading = chartTitle(data.groupBy);
  const maxRevenue = data.rows.reduce(
    (max, row) => Math.max(max, summaryRowRevenue(row)),
    0,
  );
  const subtitle =
    data.rowCount === 1
      ? "1 group, from recorded sale prices"
      : `${data.rowCount} groups, from recorded sale prices`;

  return (
    <div className="stockroom-widget">
      <section className="widget-card" aria-label={heading}>
        <header className="widget-header">
          <div>
            <h2 className="widget-title">{heading}</h2>
            <p className="widget-subtitle">{subtitle}</p>
          </div>
          <div>
            <span className="badge">Sales summary</span>
          </div>
        </header>
        <div className="widget-body">
          <ul className="chart-list">
            {data.rows.map((row, index) => {
              const label = summaryRowLabel(row, data.groupBy);
              const revenue = summaryRowRevenue(row);
              const detail = summaryRowDetail(row, data.groupBy);
              const percent = barPercent(revenue, maxRevenue);
              return (
                <li className="chart-row" key={`${label}-${index}`}>
                  <span className="chart-label">
                    {label}
                    {detail !== null ? (
                      <span className="chart-detail">{detail}</span>
                    ) : null}
                  </span>
                  <span className="chart-bar-track" aria-hidden="true">
                    <span
                      className="chart-bar"
                      style={{ width: `${percent}%` }}
                    />
                  </span>
                  <span className="chart-value">
                    {formatNumber(row.revenue)}
                  </span>
                </li>
              );
            })}
          </ul>
          {data.note !== null ? (
            <p className="chart-footnote">{data.note}</p>
          ) : null}
          <p className="chart-footnote">
            Bars are scaled to the largest revenue in this result. The longest
            bar is {formatNumber(maxRevenue)}.
          </p>
        </div>
      </section>
    </div>
  );
}

function SalesChartApp() {
  const connection = useWidget();
  const state = stateFromResult(connection.toolResult, parseSalesSummaryData);

  return (
    <WidgetErrorBoundary>
      <ConnectionGate
        connection={connection}
        loadingLabel="Connecting to the sales chart..."
      >
        {state.status === "loading" ? (
          <LoadingPanel label="Loading sales summary..." />
        ) : state.status === "error" ? (
          <ErrorPanel message={state.message} />
        ) : (
          <SalesChart data={state.data} />
        )}
      </ConnectionGate>
    </WidgetErrorBoundary>
  );
}

const root = document.getElementById("root");
if (root) {
  createRoot(root).render(<SalesChartApp />);
}
