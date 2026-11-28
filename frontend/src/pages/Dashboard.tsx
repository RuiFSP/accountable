import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";

import {
  api,
  type Activity,
  type ActivityCreateType,
  type DashboardPayload,
  type DueBillRow,
  type Payables,
  type SpendingMonth,
} from "../api/client";
import CashFlowChart from "../components/CashFlowChart";
import KpiCard from "../components/KpiCard";
import { ACTIVITY_COLORS } from "../lib/activity";
import { BILL_CATEGORIES, CATEGORY_COLORS } from "../lib/bills";
import {
  AXIS_TICK,
  TOOLTIP_STYLE,
  agingRows,
  chartMonths,
  funnelBars,
  monthYearLabel,
  paymentMonths,
  spendingBars,
} from "../lib/charts";
import { formatDue, formatWhen, isOverdue } from "../lib/dates";
import { formatUsd, formatUsdCompact } from "../lib/money";
import { STAGE_META } from "../lib/pipeline";

function billCount(count: number): string {
  return `${count} ${count === 1 ? "bill" : "bills"}`;
}

/** The bills due in the next 30 days, soonest first. */
function DueTimeline({ rows }: { rows: DueBillRow[] }) {
  return (
    <section className="money-block">
      <h4 className="money-block-title">Bills due soon</h4>
      <p className="money-block-sub muted">
        Unpaid bills due in the next 30 days, soonest first
      </p>
      {rows.length === 0 ? (
        <p className="muted">Nothing is due in the next 30 days.</p>
      ) : (
        <ul className="link-list">
          {rows.map((row, index) => (
            <li key={`${row.supplier}-${row.due_date}-${index}`}>
              <span>{row.supplier}</span>
              <span className="muted">{formatDue(row.due_date)}</span>
              <span className="num">{formatUsd(row.total_cents)}</span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

/** One stacked bar per month, one segment per category in its color. */
function SpendingChart({ spending }: { spending: SpendingMonth[] }) {
  const bars = spendingBars(spending);
  return (
    <section className="money-block">
      <h4 className="money-block-title">Spending by category</h4>
      <p className="money-block-sub muted">
        Paid bills, counted in the month they were paid
      </p>
      <div className="spending-bars">
        {bars.map((bar) => (
          <div key={bar.month} className="spending-bar">
            <div className="spending-stack">
              {bar.segments.map((segment) => (
                <div
                  key={segment.category}
                  className="spending-segment"
                  data-category={segment.category}
                  style={{
                    height: `${segment.share * 100}%`,
                    background: segment.color,
                  }}
                />
              ))}
            </div>
            <span className="spending-label">{bar.label}</span>
          </div>
        ))}
      </div>
      <div className="spending-legend">
        {BILL_CATEGORIES.map((category) => (
          <span key={category} className="legend-item">
            <span
              className="chip-dot"
              style={{ background: CATEGORY_COLORS[category] }}
              aria-hidden="true"
            />
            {category}
          </span>
        ))}
      </div>
    </section>
  );
}

/**
 * The Money section, one panel: the cash flow chart at the top, then both
 * halves side by side — what customers owe on the left, what the business owes
 * its suppliers on the right, their rows lined up across the section.
 */
function MoneySection({
  money,
  payables,
  cashFlow,
}: {
  money: DashboardPayload["money"];
  payables: Payables;
  cashFlow: DashboardPayload["cash_flow"];
}) {
  const aging = agingRows(money);
  const payments = paymentMonths(money);
  return (
    <section className="panel money-section">
      <div className="money-heading">
        <h2 className="money-title">Money</h2>
        <p className="money-subtitle">
          What customers owe and what we owe suppliers
        </p>
      </div>

      <CashFlowChart cashFlow={cashFlow} />

      <div className="money-halves">
        <div className="money-group money-customers">
          <h3 className="money-group-title">Customers</h3>
          <div className="money-kpis money-kpis-two">
            <KpiCard
              label="Owed by customers"
              value={formatUsd(money.owed_cents)}
              note="Issued invoices; drafts and void left out"
            />
            <KpiCard
              label="Overdue"
              value={formatUsd(money.overdue_cents)}
              note="Still owed after the due date"
              danger={money.overdue_cents > 0}
            />
          </div>

          <section className="money-block">
            <h4 className="money-block-title">How late the money is</h4>
            <p className="money-block-sub muted">
              Days past the due date, in five buckets
            </p>
            {aging.map((row, index) => (
              <div key={row.bucket} className="aging-row">
                <span className="aging-label">{row.bucket}</span>
                <div className="aging-track">
                  <div
                    className="aging-fill"
                    style={{
                      width: `${Math.round(row.share * 100)}%`,
                      background:
                        index === 0
                          ? "var(--color-cerulean)"
                          : "var(--color-raspberry)",
                    }}
                  />
                </div>
                <span className="aging-value num">{formatUsd(row.cents)}</span>
              </div>
            ))}
          </section>

          <section className="money-block">
            <h4 className="money-block-title">Payments received</h4>
            <p className="money-block-sub muted">
              Last 12 months, by the day each payment arrived
            </p>
            <div className="chart-box">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart
                  data={payments}
                  margin={{ top: 8, right: 8, left: 0, bottom: 0 }}
                >
                  <CartesianGrid stroke="var(--color-grid)" vertical={false} />
                  <XAxis
                    dataKey="label"
                    tickLine={false}
                    axisLine={false}
                    tick={AXIS_TICK}
                    interval={0}
                  />
                  <YAxis
                    tickLine={false}
                    axisLine={false}
                    width={52}
                    tick={AXIS_TICK}
                    tickFormatter={(value: number | string) =>
                      formatUsdCompact(Number(value))
                    }
                  />
                  <Tooltip
                    formatter={(value) => formatUsd(Number(value))}
                    contentStyle={TOOLTIP_STYLE}
                  />
                  <Line
                    type="monotone"
                    dataKey="cents"
                    name="Received"
                    stroke="var(--color-sea-green)"
                    strokeWidth={2.5}
                    dot={{ r: 3, fill: "var(--color-sea-green)" }}
                  />
                </LineChart>
              </ResponsiveContainer>
            </div>
          </section>
        </div>

        <div className="money-group money-suppliers">
          <h3 className="money-group-title">Suppliers</h3>
          <div className="money-kpis money-kpis-three">
            <KpiCard
              label="Bills to pay"
              value={formatUsd(payables.unpaid.total_cents)}
              note={billCount(payables.unpaid.count)}
            />
            <KpiCard
              label="Overdue"
              value={formatUsd(payables.overdue.total_cents)}
              note={billCount(payables.overdue.count)}
              danger={payables.overdue.count > 0}
            />
            <KpiCard
              label="Due in the next 30 days"
              value={formatUsd(payables.due_soon.total_cents)}
              note={billCount(payables.due_soon.count)}
            />
          </div>
          <DueTimeline rows={payables.due_soon.rows} />
          <SpendingChart spending={payables.spending} />
        </div>
      </div>
    </section>
  );
}

export default function Dashboard() {
  const queryClient = useQueryClient();
  const dashboardQuery = useQuery({
    queryKey: ["dashboard"],
    queryFn: api.dashboard.get,
  });
  const { data: contacts = [] } = useQuery({
    queryKey: ["contacts"],
    queryFn: api.contacts.list,
  });
  const { data: deals = [] } = useQuery({
    queryKey: ["deals"],
    queryFn: api.deals.list,
  });

  const payload = dashboardQuery.data;
  const revenuePoints = payload ? chartMonths(payload.won) : [];
  const funnelRows = payload ? funnelBars(payload.funnel) : [];
  const range =
    payload && payload.won.months.length >= 2
      ? `${monthYearLabel(payload.won.months[0].month)} – ${monthYearLabel(
          payload.won.months[payload.won.months.length - 1].month,
        )}`
      : "";

  const recordName = (activity: Activity): string =>
    contacts.find((contact) => contact.id === activity.contact_id)?.name ??
    deals.find((deal) => deal.id === activity.deal_id)?.name ??
    "";

  const markDone = async (activity: Activity) => {
    try {
      await api.activities.update(activity.id, {
        type: activity.type as ActivityCreateType,
        contact_id: activity.contact_id,
        deal_id: activity.deal_id,
        description: activity.description,
        happened_at: activity.happened_at,
        follow_up_date: activity.follow_up_date,
        done: true,
      });
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["dashboard"] }),
        queryClient.invalidateQueries({ queryKey: ["activities"] }),
      ]);
    } catch (error) {
      console.error(error);
    }
  };

  const followUpRow = (activity: Activity) => {
    const overdue = activity.follow_up_date
      ? isOverdue(activity.follow_up_date)
      : false;
    return (
      <li key={activity.id} className="followup-row">
        <button
          type="button"
          className="followup-check"
          aria-label={`Mark done: ${activity.description}`}
          onClick={() => void markDone(activity)}
        />
        <div className="followup-body">
          <div className="followup-desc">{activity.description}</div>
          <div className="muted">{recordName(activity)}</div>
        </div>
        {activity.follow_up_date ? (
          <span className={`followup-due num${overdue ? " overdue" : ""}`}>
            {formatDue(activity.follow_up_date)}
          </span>
        ) : null}
      </li>
    );
  };

  return (
    <div>
      <div className="page-title">
        <h1>Dashboard</h1>
        {range ? (
          <span className="page-subtitle">Sales at a glance · {range}</span>
        ) : null}
      </div>

      {dashboardQuery.isLoading ? (
        <p className="muted">Loading…</p>
      ) : !payload ? (
        <p className="form-error" role="alert">
          Could not load the dashboard.
        </p>
      ) : (
        <div className="dashboard">
          <div className="kpi-grid">
            <KpiCard
              label="Revenue won, last 12 months"
              value={formatUsd(payload.won.total_revenue_cents)}
              note={`${payload.won.total_deals} deals won`}
            />
            <KpiCard
              label="Open pipeline"
              value={formatUsd(payload.pipeline.value_cents)}
              note={`${payload.pipeline.count} open deals`}
            />
            <KpiCard
              label="Expected revenue"
              value={formatUsd(payload.pipeline.expected_cents)}
              note="value × probability, open deals"
            />
            <KpiCard
              label="Overdue follow-ups"
              value={String(payload.follow_ups.overdue_count)}
              note={`of ${payload.follow_ups.open_count} open follow-ups`}
              danger={payload.follow_ups.overdue_count > 0}
            />
          </div>

          <div className="dashboard-grid">
            <section className="panel">
              <h2>Revenue won per month</h2>
              <p className="panel-sub muted">
                Won deals, counted in the month they closed
              </p>
              <div className="chart-box">
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart
                    data={revenuePoints}
                    margin={{ top: 8, right: 8, left: 0, bottom: 0 }}
                  >
                    <CartesianGrid
                      stroke="var(--color-grid)"
                      vertical={false}
                    />
                    <XAxis
                      dataKey="label"
                      tickLine={false}
                      axisLine={false}
                      tick={AXIS_TICK}
                    />
                    <YAxis
                      tickLine={false}
                      axisLine={false}
                      width={52}
                      tick={AXIS_TICK}
                      tickFormatter={(value: number | string) =>
                        formatUsdCompact(Number(value))
                      }
                    />
                    <Tooltip
                      formatter={(value) => formatUsd(Number(value))}
                      contentStyle={TOOLTIP_STYLE}
                    />
                    <Area
                      type="monotone"
                      dataKey="revenueCents"
                      name="Revenue"
                      stroke="var(--color-sea-green)"
                      strokeWidth={2.5}
                      fill="var(--color-sea-green)"
                      fillOpacity={0.12}
                    />
                  </AreaChart>
                </ResponsiveContainer>
              </div>
            </section>

            <section className="panel">
              <h2>Sales funnel</h2>
              <p className="panel-sub muted">Open deals by stage</p>
              <div className="funnel">
                {funnelRows.map((row) => (
                  <div key={row.stage} className="funnel-row">
                    <div className="funnel-label">
                      <strong>{row.stage}</strong>
                      <span className="muted">
                        {row.count} {row.count === 1 ? "deal" : "deals"}
                      </span>
                    </div>
                    <div className="funnel-track">
                      <div
                        className="funnel-fill"
                        style={{
                          width: `${Math.round(row.share * 100)}%`,
                          background: STAGE_META[row.stage].color,
                        }}
                      />
                    </div>
                    <span className="funnel-value num">
                      {formatUsd(row.valueCents)}
                    </span>
                  </div>
                ))}
              </div>
              <div className="funnel-chips">
                <div className="chip">
                  <span
                    className="chip-dot"
                    style={{ background: "var(--color-sea-green)" }}
                  />
                  Won, 12 months{" "}
                  <strong className="num">
                    {formatUsd(payload.funnel.won_12m_cents)}
                  </strong>
                </div>
                <div className="chip">
                  <span
                    className="chip-dot"
                    style={{ background: "var(--color-raspberry)" }}
                  />
                  Lost{" "}
                  <strong className="num">
                    {formatUsd(payload.funnel.lost_cents)}
                  </strong>
                </div>
              </div>
            </section>
          </div>

          <section className="panel">
            <h2>Deals won per month</h2>
            <p className="panel-sub muted">Count of won deals</p>
            <div className="chart-box chart-box-short">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={revenuePoints}
                  margin={{ top: 8, right: 8, left: 0, bottom: 0 }}
                >
                  <CartesianGrid stroke="var(--color-grid)" vertical={false} />
                  <XAxis
                    dataKey="label"
                    tickLine={false}
                    axisLine={false}
                    tick={AXIS_TICK}
                    interval={0}
                  />
                  <YAxis
                    tickLine={false}
                    axisLine={false}
                    width={32}
                    tick={AXIS_TICK}
                    allowDecimals={false}
                  />
                  <Tooltip contentStyle={TOOLTIP_STYLE} />
                  <Bar
                    dataKey="deals"
                    name="Deals"
                    fill="var(--color-cerulean)"
                    radius={[4, 4, 0, 0]}
                  />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </section>

          <MoneySection
            money={payload.money}
            payables={payload.payables}
            cashFlow={payload.cash_flow}
          />

          <div className="dashboard-lower">
            <section className="panel">
              <h2>Recent activity</h2>
              <p className="panel-sub muted">Latest across all records</p>
              <ul className="activity-list">
                {payload.recent_activity.map((activity) => (
                  <li key={activity.id} className="activity-row">
                    <span
                      className="activity-dot"
                      style={{ background: ACTIVITY_COLORS[activity.type] }}
                      aria-hidden="true"
                    />
                    <div className="activity-body">
                      <div className="activity-desc">
                        {activity.description}
                      </div>
                      <div className="muted">{recordName(activity)}</div>
                    </div>
                    <span className="activity-when num">
                      {formatWhen(activity.happened_at)}
                    </span>
                  </li>
                ))}
              </ul>
            </section>

            <section className="panel">
              <h2>Follow-ups</h2>
              <p className="panel-sub muted">Open tasks from activities</p>
              {payload.follow_ups.open_count === 0 ? (
                <p className="muted">Nothing open.</p>
              ) : (
                <>
                  {payload.follow_ups.overdue.length > 0 ? (
                    <>
                      <h3 className="followup-group is-overdue">Overdue</h3>
                      <ul className="followup-list">
                        {payload.follow_ups.overdue.map(followUpRow)}
                      </ul>
                    </>
                  ) : null}
                  {payload.follow_ups.upcoming.length > 0 ? (
                    <>
                      <h3 className="followup-group">Upcoming</h3>
                      <ul className="followup-list">
                        {payload.follow_ups.upcoming.map(followUpRow)}
                      </ul>
                    </>
                  ) : null}
                </>
              )}
            </section>
          </div>
        </div>
      )}
    </div>
  );
}
