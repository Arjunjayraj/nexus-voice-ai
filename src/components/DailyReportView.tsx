import { AlertTriangle, Download } from 'lucide-react';
import type { DailySalesReport } from '../../shared/types.ts';
import { formatINR } from '../utils/formatters.ts';

interface DailyReportViewProps {
  report: DailySalesReport;
  storeName: string;
}

export function DailyReportView({ report, storeName }: DailyReportViewProps) {
  const handleExportCsv = () => {
    const rows = [
      ['Store', storeName],
      ['Date', report.date],
      ['Sales Count', String(report.salesCount)],
      ['Total Revenue (INR)', String(report.totalRevenue)],
      ['Total Cost (INR)', String(report.totalCost)],
      ['Gross Profit (INR)', String(report.grossProfit)],
      ['Profit Margin (%)', String(report.profitMarginPct)],
      ['Cash Sales (INR)', String(report.cashTotal)],
      ['UPI Sales (INR)', String(report.upiTotal)],
      ['Credit Sales (INR)', String(report.creditTotal)],
      ['Credit Collected (INR)', String(report.creditCollected)],
      ['Purchases (INR)', String(report.purchasesTotal)],
      [],
      ['Top Selling Item', 'SKU', 'Quantity', 'Unit', 'Revenue (INR)'],
      ...report.topSellingItems.map((i) => [
        i.name,
        i.sku,
        String(i.quantity),
        i.unit,
        String(i.revenue),
      ]),
    ];

    const csv = rows.map((r) => r.map((cell) => `"${cell.replace(/"/g, '""')}"`).join(',')).join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `nexus-daily-report-${report.date}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  };

  const totalPayments = Math.max(1, report.cashTotal + report.upiTotal + report.creditTotal);
  const cashPct = Math.round((report.cashTotal / totalPayments) * 100);
  const upiPct = Math.round((report.upiTotal / totalPayments) * 100);
  const creditPct = Math.max(0, 100 - cashPct - upiPct);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-[#241D1A]">
            Daily Sales &amp; Operations Report
          </h1>
          <p className="mt-1 text-sm text-[#665B52]">
            {storeName} · Report Date: <span className="font-mono text-[#241D1A]">{report.date}</span>
          </p>
        </div>

        <button
          type="button"
          onClick={handleExportCsv}
          className="inline-flex min-h-[40px] items-center gap-2 whitespace-nowrap shrink-0 rounded-lg border border-[#D5CBB9] bg-white px-4 py-2 text-sm font-medium text-[#2D4A3E] transition-colors hover:border-[#2D4A3E] hover:bg-[#EDF3F0]"
        >
          <Download className="h-4 w-4" />
          Download CSV
        </button>
      </div>

      {/* 4-column report summary */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-xl border border-[#E4DDD0] bg-white p-5">
          <p className="text-xs text-[#665B52]">Today&apos;s Sales Revenue</p>
          <p className="mt-2 font-mono text-2xl font-semibold text-[#241D1A] tabular-nums">
            {formatINR(report.totalRevenue)}
          </p>
          <p className="mt-1 text-xs text-[#665B52]">{report.salesCount} completed orders</p>
        </div>

        <div className="rounded-xl border border-[#E4DDD0] bg-white p-5">
          <p className="text-xs text-[#665B52]">Estimated Gross Profit</p>
          <p className="mt-2 font-mono text-2xl font-semibold text-[#2D4A3E] tabular-nums">
            {formatINR(report.grossProfit)}
          </p>
          <p className="mt-1 text-xs text-[#665B52]">
            Margin: <span className="font-mono text-[#241D1A]">{report.profitMarginPct}%</span>
          </p>
        </div>

        <div className="rounded-xl border border-[#E4DDD0] bg-white p-5">
          <p className="text-xs text-[#665B52]">Khata Credit Collected</p>
          <p className="mt-2 font-mono text-2xl font-semibold text-[#2D4A3E] tabular-nums">
            {formatINR(report.creditCollected)}
          </p>
          <p className="mt-1 text-xs text-[#665B52]">Received from customer accounts</p>
        </div>

        <div className="rounded-xl border border-[#E4DDD0] bg-white p-5">
          <p className="text-xs text-[#665B52]">Wholesale Purchases</p>
          <p className="mt-2 font-mono text-2xl font-semibold text-[#241D1A] tabular-nums">
            {formatINR(report.purchasesTotal)}
          </p>
          <p className="mt-1 text-xs text-[#665B52]">Today&apos;s restock expenditure</p>
        </div>
      </div>

      {/* Payment Breakdown + Top Selling SKUs */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <div className="rounded-xl border border-[#E4DDD0] bg-white p-5">
          <h2 className="text-base font-semibold text-[#241D1A]">Payment Mode Breakdown</h2>
          <p className="mt-0.5 text-xs text-[#665B52]">Split across UPI, Cash, and Customer Khata</p>

          <div className="mt-5 h-3 w-full overflow-hidden rounded-full bg-[#F1ECE1] flex">
            <div style={{ width: `${upiPct}%` }} className="bg-[#2D4A3E] transition-all" />
            <div style={{ width: `${cashPct}%` }} className="bg-[#6B8F7E] transition-all" />
            <div style={{ width: `${creditPct}%` }} className="bg-[#D96B43] transition-all" />
          </div>

          <div className="mt-5 space-y-3 text-sm">
            <div className="flex items-center justify-between border-b border-[#E4DDD0] pb-2.5">
              <div className="flex items-center gap-2 text-[#4C423B]">
                <span className="h-2.5 w-2.5 rounded-sm bg-[#2D4A3E]" />
                <span>UPI (PhonePe / GPay / QR)</span>
              </div>
              <div className="font-mono tabular-nums text-[#241D1A]">
                {formatINR(report.upiTotal)} <span className="text-xs text-[#665B52]">({upiPct}%)</span>
              </div>
            </div>

            <div className="flex items-center justify-between border-b border-[#E4DDD0] pb-2.5">
              <div className="flex items-center gap-2 text-[#4C423B]">
                <span className="h-2.5 w-2.5 rounded-sm bg-[#6B8F7E]" />
                <span>Cash Counter</span>
              </div>
              <div className="font-mono tabular-nums text-[#241D1A]">
                {formatINR(report.cashTotal)} <span className="text-xs text-[#665B52]">({cashPct}%)</span>
              </div>
            </div>

            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 text-[#4C423B]">
                <span className="h-2.5 w-2.5 rounded-sm bg-[#D96B43]" />
                <span>Credit (Khata / Udhaar)</span>
              </div>
              <div className="font-mono tabular-nums text-[#241D1A]">
                {formatINR(report.creditTotal)} <span className="text-xs text-[#665B52]">({creditPct}%)</span>
              </div>
            </div>
          </div>
        </div>

        <div className="rounded-xl border border-[#E4DDD0] bg-white p-5">
          <h2 className="text-base font-semibold text-[#241D1A]">Top Selling Products Today</h2>
          <p className="mt-0.5 text-xs text-[#665B52]">Ranked by revenue contribution</p>

          {report.topSellingItems.length === 0 ? (
            <p className="mt-8 text-center text-sm text-[#665B52]">
              No sales recorded yet for {report.date}.
            </p>
          ) : (
            <div className="mt-4 divide-y divide-[#E4DDD0]">
              {report.topSellingItems.map((item) => (
                <div key={item.sku} className="flex items-center justify-between py-2.5 text-sm">
                  <div>
                    <div className="font-medium text-[#241D1A]">{item.name}</div>
                    <div className="text-xs text-[#665B52] font-mono">
                      {item.sku} · {item.quantity} {item.unit} sold
                    </div>
                  </div>
                  <div className="font-mono font-semibold text-[#2D4A3E] tabular-nums">
                    {formatINR(item.revenue)}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Low Stock Reorder Checklist */}
      <div className="rounded-xl border border-[#E4DDD0] bg-white p-5">
        <div className="flex items-center gap-2">
          <AlertTriangle className="h-4 w-4 text-[#D96B43]" />
          <h2 className="text-base font-semibold text-[#241D1A]">
            Restock Priority List ({report.lowStockItems.length})
          </h2>
        </div>

        {report.lowStockItems.length === 0 ? (
          <p className="mt-3 text-sm text-[#2D4A3E]">All products are above minimum stock levels.</p>
        ) : (
          <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {report.lowStockItems.map((item) => (
              <div
                key={item.id}
                className="rounded-lg border border-[#F1C7B6] bg-[#FDF2ED] p-3.5"
              >
                <div className="font-medium text-[#241D1A] text-sm">{item.name}</div>
                <div className="mt-1 font-mono text-xs text-[#A74A29] tabular-nums">
                  {item.quantity} {item.unit} left · Min {item.minStockLevel}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
