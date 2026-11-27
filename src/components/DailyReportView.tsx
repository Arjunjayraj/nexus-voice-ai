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
          <h1 className="text-2xl font-semibold tracking-tight text-slate-100">
            Daily Sales &amp; Operations Report
          </h1>
          <p className="mt-1 text-sm text-slate-400">
            {storeName} · Report Date: <span className="font-mono text-slate-200">{report.date}</span>
          </p>
        </div>

        <button
          type="button"
          onClick={handleExportCsv}
          className="inline-flex min-h-[40px] items-center gap-2 whitespace-nowrap shrink-0 rounded-lg border border-white/[0.12] bg-[#101932] px-4 py-2 text-sm font-medium text-slate-100 transition-colors hover:border-blue-500/40 hover:bg-blue-600/20"
        >
          <Download className="h-4 w-4" />
          Download CSV
        </button>
      </div>

      {/* 4-column report summary */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-xl border border-white/[0.08] bg-[#0B1224] p-5">
          <p className="text-xs text-slate-400">Today&apos;s Sales Revenue</p>
          <p className="mt-2 font-mono text-2xl font-semibold text-slate-100 tabular-nums">
            {formatINR(report.totalRevenue)}
          </p>
          <p className="mt-1 text-xs text-slate-400">{report.salesCount} completed orders</p>
        </div>

        <div className="rounded-xl border border-white/[0.08] bg-[#0B1224] p-5">
          <p className="text-xs text-slate-400">Estimated Gross Profit</p>
          <p className="mt-2 font-mono text-2xl font-semibold text-emerald-300 tabular-nums">
            {formatINR(report.grossProfit)}
          </p>
          <p className="mt-1 text-xs text-slate-400">
            Margin: <span className="font-mono">{report.profitMarginPct}%</span>
          </p>
        </div>

        <div className="rounded-xl border border-white/[0.08] bg-[#0B1224] p-5">
          <p className="text-xs text-slate-400">Khata Credit Collected</p>
          <p className="mt-2 font-mono text-2xl font-semibold text-sky-300 tabular-nums">
            {formatINR(report.creditCollected)}
          </p>
          <p className="mt-1 text-xs text-slate-400">Received from customer accounts</p>
        </div>

        <div className="rounded-xl border border-white/[0.08] bg-[#0B1224] p-5">
          <p className="text-xs text-slate-400">Wholesale Purchases</p>
          <p className="mt-2 font-mono text-2xl font-semibold text-slate-100 tabular-nums">
            {formatINR(report.purchasesTotal)}
          </p>
          <p className="mt-1 text-xs text-slate-400">Today&apos;s restock expenditure</p>
        </div>
      </div>

      {/* Payment Breakdown + Top Selling SKUs */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <div className="rounded-xl border border-white/[0.08] bg-[#0B1224] p-5">
          <h2 className="text-base font-semibold text-slate-100">Payment Mode Breakdown</h2>
          <p className="mt-0.5 text-xs text-slate-400">Split across UPI, Cash, and Customer Khata</p>

          <div className="mt-5 h-3 w-full overflow-hidden rounded-full bg-slate-800 flex">
            <div style={{ width: `${upiPct}%` }} className="bg-blue-500 transition-all" />
            <div style={{ width: `${cashPct}%` }} className="bg-emerald-500 transition-all" />
            <div style={{ width: `${creditPct}%` }} className="bg-amber-400 transition-all" />
          </div>

          <div className="mt-5 space-y-3 text-sm">
            <div className="flex items-center justify-between border-b border-white/[0.06] pb-2.5">
              <div className="flex items-center gap-2 text-slate-200">
                <span className="h-2.5 w-2.5 rounded-sm bg-blue-500" />
                <span>UPI (PhonePe / GPay / QR)</span>
              </div>
              <div className="font-mono tabular-nums text-slate-100">
                {formatINR(report.upiTotal)} <span className="text-xs text-slate-400">({upiPct}%)</span>
              </div>
            </div>

            <div className="flex items-center justify-between border-b border-white/[0.06] pb-2.5">
              <div className="flex items-center gap-2 text-slate-200">
                <span className="h-2.5 w-2.5 rounded-sm bg-emerald-500" />
                <span>Cash Counter</span>
              </div>
              <div className="font-mono tabular-nums text-slate-100">
                {formatINR(report.cashTotal)} <span className="text-xs text-slate-400">({cashPct}%)</span>
              </div>
            </div>

            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 text-slate-200">
                <span className="h-2.5 w-2.5 rounded-sm bg-amber-400" />
                <span>Credit (Khata / Udhaar)</span>
              </div>
              <div className="font-mono tabular-nums text-slate-100">
                {formatINR(report.creditTotal)} <span className="text-xs text-slate-400">({creditPct}%)</span>
              </div>
            </div>
          </div>
        </div>

        <div className="rounded-xl border border-white/[0.08] bg-[#0B1224] p-5">
          <h2 className="text-base font-semibold text-slate-100">Top Selling Products Today</h2>
          <p className="mt-0.5 text-xs text-slate-400">Ranked by revenue contribution</p>

          {report.topSellingItems.length === 0 ? (
            <p className="mt-8 text-center text-sm text-slate-400">
              No sales recorded yet for {report.date}.
            </p>
          ) : (
            <div className="mt-4 divide-y divide-white/[0.06]">
              {report.topSellingItems.map((item) => (
                <div key={item.sku} className="flex items-center justify-between py-2.5 text-sm">
                  <div>
                    <div className="font-medium text-slate-100">{item.name}</div>
                    <div className="text-xs text-slate-400 font-mono">
                      {item.sku} · {item.quantity} {item.unit} sold
                    </div>
                  </div>
                  <div className="font-mono font-semibold text-sky-300 tabular-nums">
                    {formatINR(item.revenue)}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Low Stock Reorder Checklist */}
      <div className="rounded-xl border border-white/[0.08] bg-[#0B1224] p-5">
        <div className="flex items-center gap-2">
          <AlertTriangle className="h-4 w-4 text-amber-400" />
          <h2 className="text-base font-semibold text-slate-100">
            Restock Priority List ({report.lowStockItems.length})
          </h2>
        </div>

        {report.lowStockItems.length === 0 ? (
          <p className="mt-3 text-sm text-emerald-300">All products are above minimum stock levels.</p>
        ) : (
          <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {report.lowStockItems.map((item) => (
              <div
                key={item.id}
                className="rounded-lg border border-amber-500/25 bg-amber-500/5 p-3.5"
              >
                <div className="font-medium text-slate-100 text-sm">{item.name}</div>
                <div className="mt-1 font-mono text-xs text-amber-300 tabular-nums">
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
