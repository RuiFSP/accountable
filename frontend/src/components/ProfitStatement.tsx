import type { ProfitAndLossFigures } from "../api/client";
import { BILL_CATEGORIES } from "../lib/bills";
import { formatUsd } from "../lib/money";
import {
  changeOf,
  figureLabel,
  figureValue,
  formatChange,
  formatMargin,
  type ChangeBasis,
  type ProfitFigure,
} from "../lib/pl";

interface Props {
  /** The chosen period's own figures. */
  figures: ProfitAndLossFigures;
  /** The period immediately before it, the same kind of period. */
  earlier: ProfitAndLossFigures;
  /** The figure a click opens the entries behind. */
  onPick: (figure: ProfitFigure) => void;
}

interface Line {
  figure: ProfitFigure;
  /** How this figure's change is said: profit's is money, margin's points. */
  basis: ChangeBasis;
  /** The three figures the statement sums to, set apart from the six. */
  total?: boolean;
}

/** The statement's lines in order: revenue, the six categories under their
 * own heading, then total expenses, profit and the margin. */
const REVENUE: Line = { figure: "revenue", basis: "percent", total: true };

const EXPENSE_LINES: Line[] = BILL_CATEGORIES.map((category) => ({
  figure: category,
  basis: "percent",
}));

const FOOT: Line[] = [
  { figure: "expenses", basis: "percent", total: true },
  { figure: "profit", basis: "money", total: true },
  { figure: "margin", basis: "points", total: true },
];

function StatementRow({
  line,
  figures,
  earlier,
  onPick,
}: {
  line: Line;
  figures: ProfitAndLossFigures;
  earlier: ProfitAndLossFigures;
  onPick: (figure: ProfitFigure) => void;
}) {
  const current = figureValue(line.figure, figures);
  const previous = figureValue(line.figure, earlier);
  const amount =
    line.figure === "margin" ? formatMargin(current) : formatUsd(current ?? 0);
  const change = formatChange(changeOf(current, previous, line.basis));
  return (
    <tr className={line.total ? "pl-row pl-row-total" : "pl-row"}>
      <th scope="row">
        <button
          type="button"
          className="pl-figure"
          onClick={() => onPick(line.figure)}
        >
          {figureLabel(line.figure)}
        </button>
      </th>
      <td className="num">{amount}</td>
      <td className="pl-change num">{change}</td>
    </tr>
  );
}

/**
 * The statement for one period: every figure from the books, with its
 * change from the period immediately before it — a percentage, "New" where
 * there is nothing to compare against, a money difference for profit and
 * percentage points for the margin (accounting decision 20). Every figure
 * reports its click, so the entries behind it can open.
 */
export default function ProfitStatement({ figures, earlier, onPick }: Props) {
  const rowProps = { figures, earlier, onPick };
  return (
    <table className="pl-statement">
      <thead>
        <tr>
          <th scope="col">Figure</th>
          <th scope="col">Amount</th>
          <th scope="col">Change</th>
        </tr>
      </thead>
      <tbody>
        <StatementRow line={REVENUE} {...rowProps} />
        <tr className="pl-group">
          <td colSpan={3}>Expenses</td>
        </tr>
        {EXPENSE_LINES.map((line) => (
          <StatementRow key={line.figure} line={line} {...rowProps} />
        ))}
        {FOOT.map((line) => (
          <StatementRow key={line.figure} line={line} {...rowProps} />
        ))}
      </tbody>
    </table>
  );
}
