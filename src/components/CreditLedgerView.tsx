import { Fragment, useState, type FormEvent } from 'react';
import { AlertCircle, CheckCircle2, ChevronDown, ChevronUp, IndianRupee, Clock, X } from 'lucide-react';
import type { CustomerCredit } from '../../shared/types.ts';
import { formatDateTime, formatINR, formatRelativeDays } from '../utils/formatters.ts';

interface CreditLedgerViewProps {
  ledger: CustomerCredit[];
  onRecordPayment: (payload: {
    customerName: string;
    amount: number;
    paymentMethod: 'cash' | 'upi';
    note?: string;
  }) => Promise<unknown>;
}

export function CreditLedgerView({ ledger, onRecordPayment }: CreditLedgerViewProps) {
  const [expandedId, setExpandedId] = useState<string | null>(ledger[0]?.id ?? null);
  const [payingCustomer, setPayingCustomer] = useState<CustomerCredit | null>(null);
  const [amountInput, setAmountInput] = useState('');
  const [paymentMethod, setPaymentMethod] = useState<'cash' | 'upi'>('upi');
  const [note, setNote] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const totalPending = ledger.reduce((sum, c) => sum + c.balanceDue, 0);
  const overdueAccounts = ledger.filter((c) => c.status === 'overdue' && c.balanceDue > 0);

  const openPaymentModal = (customer: CustomerCredit) => {
    setPayingCustomer(customer);
    setAmountInput(String(customer.balanceDue));
    setPaymentMethod('upi');
    setNote('');
    setErrorMsg(null);
  };

  const handlePaymentSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!payingCustomer) return;
    setSubmitting(true);
    setErrorMsg(null);
    try {
      await onRecordPayment({
        customerName: payingCustomer.customerName,
        amount: Number(amountInput),
        paymentMethod,
        note: note.trim() || undefined,
      });
      setPayingCustomer(null);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to record payment.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-100">
            Customer Credit Ledger (Khata)
          </h1>
          <p className="mt-1 text-sm text-slate-400">
            Total receivable:{' '}
            <span className="font-mono font-semibold text-sky-300 tabular-nums">
              {formatINR(totalPending)}
            </span>{' '}
            · {overdueAccounts.length} overdue account{overdueAccounts.length === 1 ? '' : 's'}
          </p>
        </div>
      </div>

      {/* Customer Ledger Table */}
      <div className="overflow-hidden rounded-xl border border-white/[0.08] bg-[#0B1224]">
        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-left text-sm">
            <thead>
              <tr className="border-b border-white/[0.08] bg-[#101932]/60 text-xs font-medium text-slate-400">
                <th className="px-5 py-3.5">Customer</th>
                <th className="px-4 py-3.5">Status</th>
                <th className="px-4 py-3.5 text-right">Total Credit</th>
                <th className="px-4 py-3.5 text-right">Total Repaid</th>
                <th className="px-4 py-3.5 text-right">Balance Due</th>
                <th className="px-4 py-3.5">Last Activity</th>
                <th className="px-5 py-3.5 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/[0.06]">
              {ledger.map((customer) => {
                const isExpanded = expandedId === customer.id;
                return (
                  <Fragment key={customer.id}>
                    <tr className="transition-colors hover:bg-white/[0.025]">
                      <td className="px-5 py-4">
                        <button
                          type="button"
                          onClick={() => setExpandedId(isExpanded ? null : customer.id)}
                          className="flex items-center gap-2 text-left font-medium text-slate-100 hover:text-sky-300"
                        >
                          {isExpanded ? (
                            <ChevronUp className="h-4 w-4 text-slate-400" />
                          ) : (
                            <ChevronDown className="h-4 w-4 text-slate-400" />
                          )}
                          <div>
                            <div>{customer.customerName}</div>
                            {customer.phone && (
                              <div className="font-mono text-xs font-normal text-slate-400">
                                {customer.phone}
                              </div>
                            )}
                          </div>
                        </button>
                      </td>
                      <td className="px-4 py-4">
                        {customer.status === 'settled' ? (
                          <span className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-300">
                            <CheckCircle2 className="h-3.5 w-3.5" />
                            Settled
                          </span>
                        ) : customer.status === 'overdue' ? (
                          <span className="inline-flex items-center gap-1.5 text-xs font-medium text-rose-300">
                            <AlertCircle className="h-3.5 w-3.5" />
                            Overdue
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1.5 text-xs font-medium text-amber-300">
                            <Clock className="h-3.5 w-3.5" />
                            Balance Due
                          </span>
                        )}
                      </td>
                      <td className="px-4 py-4 text-right font-mono text-slate-300 tabular-nums">
                        {formatINR(customer.totalCreditGiven)}
                      </td>
                      <td className="px-4 py-4 text-right font-mono text-emerald-300/90 tabular-nums">
                        {formatINR(customer.totalPaid)}
                      </td>
                      <td className="px-4 py-4 text-right font-mono font-semibold text-slate-100 tabular-nums">
                        {formatINR(customer.balanceDue)}
                      </td>
                      <td className="px-4 py-4 text-xs text-slate-400">
                        {formatRelativeDays(customer.lastActivityAt)}
                      </td>
                      <td className="px-5 py-4 text-right">
                        {customer.balanceDue > 0 ? (
                          <button
                            type="button"
                            onClick={() => openPaymentModal(customer)}
                            className="inline-flex items-center gap-1 whitespace-nowrap shrink-0 rounded-md bg-blue-600 px-3 py-1.5 text-xs font-medium text-white transition-colors hover:bg-blue-500"
                          >
                            <IndianRupee className="h-3 w-3" />
                            Collect Payment
                          </button>
                        ) : (
                          <span className="text-xs text-slate-500">Cleared</span>
                        )}
                      </td>
                    </tr>

                    {isExpanded && (
                      <tr className="bg-[#060B18]/70">
                        <td colSpan={7} className="px-8 py-4">
                          <div className="text-xs font-medium text-slate-400 mb-2">
                            Khata Entry History ({customer.entries.length})
                          </div>
                          <div className="space-y-2">
                            {customer.entries.map((entry) => (
                              <div
                                key={entry.id}
                                className="flex flex-wrap items-center justify-between gap-3 border-b border-white/[0.05] pb-2 last:border-0 last:pb-0 text-xs"
                              >
                                <div className="flex items-center gap-3">
                                  <span
                                    className={`font-medium ${
                                      entry.type === 'payment' ? 'text-emerald-300' : 'text-amber-300'
                                    }`}
                                  >
                                    {entry.type === 'payment' ? 'Payment Received' : 'Credit Sale'}
                                  </span>
                                  <span aria-hidden="true" className="text-slate-600">·</span>
                                  <span className="text-slate-200">{entry.description}</span>
                                </div>
                                <div className="flex items-center gap-4">
                                  <span className="font-mono text-slate-400">
                                    {formatDateTime(entry.createdAt)}
                                  </span>
                                  <span
                                    className={`font-mono font-semibold tabular-nums ${
                                      entry.type === 'payment' ? 'text-emerald-300' : 'text-slate-100'
                                    }`}
                                  >
                                    {entry.type === 'payment' ? '-' : '+'}
                                    {formatINR(entry.amount)}
                                  </span>
                                </div>
                              </div>
                            ))}
                          </div>
                        </td>
                      </tr>
                    )}
                  </Fragment>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* Collect Payment Modal */}
      {payingCustomer && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm">
          <div className="w-full max-w-md rounded-xl border border-white/[0.12] bg-[#0B1224] p-6">
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-semibold text-slate-100">
                Collect Khata Payment · {payingCustomer.customerName}
              </h3>
              <button
                type="button"
                onClick={() => setPayingCustomer(null)}
                aria-label="Close modal"
                className="rounded-lg p-1.5 text-slate-400 hover:bg-white/[0.06] hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <p className="mt-1 text-xs text-slate-400">
              Pending balance:{' '}
              <span className="font-mono font-semibold text-amber-300">
                {formatINR(payingCustomer.balanceDue)}
              </span>
            </p>

            <form onSubmit={handlePaymentSubmit} className="mt-5 space-y-4">
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1.5">
                  Payment Amount (INR)
                </label>
                <input
                  type="number"
                  min="1"
                  max={payingCustomer.balanceDue}
                  step="any"
                  required
                  value={amountInput}
                  onChange={(e) => setAmountInput(e.target.value)}
                  className="min-h-[40px] w-full rounded-lg border border-white/[0.1] bg-[#060B18] px-3 text-sm font-mono text-slate-100 focus:border-blue-500 focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1.5">
                  Payment Method
                </label>
                <div className="grid grid-cols-2 gap-2">
                  {(['upi', 'cash'] as const).map((m) => (
                    <button
                      key={m}
                      type="button"
                      onClick={() => setPaymentMethod(m)}
                      className={`rounded-lg border py-2 text-xs font-medium uppercase transition-colors ${
                        paymentMethod === m
                          ? 'border-blue-500 bg-blue-600/20 text-white'
                          : 'border-white/[0.1] bg-[#060B18] text-slate-400 hover:text-slate-200'
                      }`}
                    >
                      {m}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1.5">
                  Note (Optional)
                </label>
                <input
                  type="text"
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                  placeholder="e.g. GPay settlement"
                  className="min-h-[40px] w-full rounded-lg border border-white/[0.1] bg-[#060B18] px-3 text-sm text-slate-100 focus:border-blue-500 focus:outline-none"
                />
              </div>

              {errorMsg && <p className="text-xs text-rose-300">{errorMsg}</p>}

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setPayingCustomer(null)}
                  className="rounded-lg border border-white/[0.1] px-4 py-2 text-sm text-slate-300 hover:text-white"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-500 disabled:opacity-50"
                >
                  {submitting ? 'Confirming...' : 'Confirm Payment'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
