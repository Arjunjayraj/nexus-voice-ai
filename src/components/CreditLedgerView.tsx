import { Fragment, useMemo, useState, type FormEvent } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  IndianRupee,
  Pencil,
  Search,
  Trash2,
  UserPlus,
  X,
} from 'lucide-react';
import type { CustomerCredit } from '../../shared/types.ts';
import { formatDateTime, formatINR, formatRelativeDays } from '../utils/formatters.ts';

export interface CustomerCreditPayload {
  customerName: string;
  phone?: string;
  status: 'settled' | 'due' | 'overdue';
  totalCreditGiven: number;
  totalPaid: number;
  balanceDue: number;
  lastActivityAt?: string;
  note?: string;
}

interface CreditLedgerViewProps {
  ledger: CustomerCredit[];
  onRecordPayment: (payload: {
    customerName: string;
    amount: number;
    paymentMethod: 'cash' | 'upi';
    note?: string;
  }) => Promise<unknown>;
  onAddCustomer: (payload: CustomerCreditPayload) => Promise<unknown>;
  onUpdateCustomer: (customerId: string, payload: CustomerCreditPayload) => Promise<unknown>;
  onDeleteCustomer: (customerId: string) => Promise<unknown>;
}

function toLocalDateTimeInput(iso?: string): string {
  const date = iso ? new Date(iso) : new Date();
  if (Number.isNaN(date.getTime())) {
    return toLocalDateTimeInput(new Date().toISOString());
  }
  const offsetMs = date.getTimezoneOffset() * 60000;
  return new Date(date.getTime() - offsetMs).toISOString().slice(0, 16);
}

export function CreditLedgerView({
  ledger,
  onRecordPayment,
  onAddCustomer,
  onUpdateCustomer,
  onDeleteCustomer,
}: CreditLedgerViewProps) {
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'due' | 'overdue' | 'settled'>('all');
  const [expandedId, setExpandedId] = useState<string | null>(ledger[0]?.id ?? null);

  // Payment modal state
  const [payingCustomer, setPayingCustomer] = useState<CustomerCredit | null>(null);
  const [amountInput, setAmountInput] = useState('');
  const [paymentMethod, setPaymentMethod] = useState<'cash' | 'upi'>('upi');
  const [paymentNote, setPaymentNote] = useState('');

  // Add / Edit Customer modal state
  const [customerModalMode, setCustomerModalMode] = useState<'add' | 'edit' | null>(null);
  const [editingCustomer, setEditingCustomer] = useState<CustomerCredit | null>(null);
  const [customerNameInput, setCustomerNameInput] = useState('');
  const [phoneInput, setPhoneInput] = useState('');
  const [statusInput, setStatusInput] = useState<'settled' | 'due' | 'overdue'>('due');
  const [totalCreditInput, setTotalCreditInput] = useState('0');
  const [totalRepaidInput, setTotalRepaidInput] = useState('0');
  const [balanceDueInput, setBalanceDueInput] = useState('0');
  const [balanceManuallyEdited, setBalanceManuallyEdited] = useState(false);
  const [lastActivityInput, setLastActivityInput] = useState(toLocalDateTimeInput());
  const [customerNoteInput, setCustomerNoteInput] = useState('');

  // Delete confirmation modal state
  const [deletingCustomer, setDeletingCustomer] = useState<CustomerCredit | null>(null);

  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const filteredLedger = useMemo(() => {
    const q = search.trim().toLowerCase();
    return ledger.filter((customer) => {
      if (statusFilter !== 'all' && customer.status !== statusFilter) return false;
      if (!q) return true;
      return (
        customer.customerName.toLowerCase().includes(q) ||
        (customer.phone && customer.phone.toLowerCase().includes(q))
      );
    });
  }, [ledger, search, statusFilter]);

  const totalPending = ledger.reduce((sum, c) => sum + c.balanceDue, 0);
  const overdueAccounts = ledger.filter((c) => c.status === 'overdue' && c.balanceDue > 0);

  const openPaymentModal = (customer: CustomerCredit) => {
    setPayingCustomer(customer);
    setAmountInput(String(customer.balanceDue));
    setPaymentMethod('upi');
    setPaymentNote('');
    setErrorMsg(null);
  };

  const openAddCustomerModal = () => {
    setCustomerModalMode('add');
    setEditingCustomer(null);
    setCustomerNameInput('');
    setPhoneInput('');
    setTotalCreditInput('0');
    setTotalRepaidInput('0');
    setBalanceDueInput('0');
    setStatusInput('settled');
    setBalanceManuallyEdited(false);
    setLastActivityInput(toLocalDateTimeInput());
    setCustomerNoteInput('');
    setErrorMsg(null);
  };

  const openEditCustomerModal = (customer: CustomerCredit) => {
    setCustomerModalMode('edit');
    setEditingCustomer(customer);
    setCustomerNameInput(customer.customerName);
    setPhoneInput(customer.phone || '');
    setTotalCreditInput(String(customer.totalCreditGiven));
    setTotalRepaidInput(String(customer.totalPaid));
    setBalanceDueInput(String(customer.balanceDue));
    setStatusInput(customer.status);
    setBalanceManuallyEdited(true);
    setLastActivityInput(toLocalDateTimeInput(customer.lastActivityAt));
    setCustomerNoteInput('');
    setErrorMsg(null);
  };

  const syncDerivedBalanceAndStatus = (nextCreditRaw: string, nextRepaidRaw: string) => {
    if (balanceManuallyEdited) return;
    const credit = Math.max(0, Number(nextCreditRaw) || 0);
    const repaid = Math.max(0, Number(nextRepaidRaw) || 0);
    const derivedBalance = Number(Math.max(0, credit - repaid).toFixed(2));
    setBalanceDueInput(String(derivedBalance));
    if (derivedBalance === 0) {
      setStatusInput('settled');
    } else if (statusInput === 'settled') {
      setStatusInput('due');
    }
  };

  const handleTotalCreditChange = (val: string) => {
    setTotalCreditInput(val);
    syncDerivedBalanceAndStatus(val, totalRepaidInput);
  };

  const handleTotalRepaidChange = (val: string) => {
    setTotalRepaidInput(val);
    syncDerivedBalanceAndStatus(totalCreditInput, val);
  };

  const handleBalanceDueChange = (val: string) => {
    setBalanceManuallyEdited(true);
    setBalanceDueInput(val);
    const parsed = Math.max(0, Number(val) || 0);
    if (parsed === 0) {
      setStatusInput('settled');
    } else if (statusInput === 'settled') {
      setStatusInput('due');
    }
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
        note: paymentNote.trim() || undefined,
      });
      setPayingCustomer(null);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to record payment.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleCustomerSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!customerNameInput.trim()) return;
    setSubmitting(true);
    setErrorMsg(null);

    const parsedDate = lastActivityInput ? new Date(lastActivityInput) : new Date();
    const lastActivityIso = Number.isNaN(parsedDate.getTime())
      ? new Date().toISOString()
      : parsedDate.toISOString();

    const payload: CustomerCreditPayload = {
      customerName: customerNameInput.trim(),
      phone: phoneInput.trim() || undefined,
      status: statusInput,
      totalCreditGiven: Math.max(0, Number(totalCreditInput) || 0),
      totalPaid: Math.max(0, Number(totalRepaidInput) || 0),
      balanceDue: Math.max(0, Number(balanceDueInput) || 0),
      lastActivityAt: lastActivityIso,
      note: customerNoteInput.trim() || undefined,
    };

    try {
      if (customerModalMode === 'edit' && editingCustomer) {
        await onUpdateCustomer(editingCustomer.id, payload);
      } else {
        await onAddCustomer(payload);
      }
      setCustomerModalMode(null);
      setEditingCustomer(null);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to save customer.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleDeleteConfirm = async () => {
    if (!deletingCustomer) return;
    setSubmitting(true);
    setErrorMsg(null);
    try {
      await onDeleteCustomer(deletingCustomer.id);
      if (expandedId === deletingCustomer.id) {
        setExpandedId(null);
      }
      setDeletingCustomer(null);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to delete customer.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header Row */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-[#241D1A]">
            Customer Credit Ledger (Khata)
          </h1>
          <p className="mt-1 text-sm text-[#665B52]">
            {ledger.length} customer{ledger.length === 1 ? '' : 's'} · Total receivable:{' '}
            <span className="font-mono font-semibold text-[#D96B43] tabular-nums">
              {formatINR(totalPending)}
            </span>{' '}
            · {overdueAccounts.length} overdue account{overdueAccounts.length === 1 ? '' : 's'}
          </p>
        </div>

        <button
          type="button"
          onClick={openAddCustomerModal}
          className="inline-flex min-h-[40px] items-center gap-2 whitespace-nowrap shrink-0 rounded-lg bg-[#D96B43] px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-[#C25A34]"
        >
          <UserPlus className="h-4 w-4" />
          Add Customer
        </button>
      </div>

      {/* Filters Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#E4DDD0] bg-white p-4">
        <div className="relative flex-1 min-w-[240px]">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#8E8276]" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by customer name or phone number..."
            className="min-h-[40px] w-full rounded-lg border border-[#D5CBB9] bg-[#FAF8F5] pl-9 pr-3 text-sm text-[#241D1A] placeholder:text-[#8E8276] focus:border-[#2D4A3E] focus:bg-white focus:outline-none"
          />
        </div>

        <div className="flex items-center gap-2">
          <select
            value={statusFilter}
            onChange={(e) =>
              setStatusFilter(e.target.value as 'all' | 'due' | 'overdue' | 'settled')
            }
            aria-label="Filter by status"
            className="min-h-[40px] rounded-lg border border-[#D5CBB9] bg-white px-3 text-sm text-[#241D1A] focus:border-[#2D4A3E] focus:outline-none"
          >
            <option value="all">All Statuses</option>
            <option value="due">Balance Due</option>
            <option value="overdue">Overdue</option>
            <option value="settled">Settled</option>
          </select>
        </div>
      </div>

      {/* Customer Ledger Table */}
      <div className="overflow-hidden rounded-xl border border-[#E4DDD0] bg-white">
        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-left text-sm">
            <thead>
              <tr className="border-b border-[#E4DDD0] bg-[#F1ECE1] text-xs font-medium text-[#665B52]">
                <th className="px-5 py-3.5">Customer</th>
                <th className="px-4 py-3.5">Status</th>
                <th className="px-4 py-3.5 text-right">Total Credit</th>
                <th className="px-4 py-3.5 text-right">Total Repaid</th>
                <th className="px-4 py-3.5 text-right">Balance Due</th>
                <th className="px-4 py-3.5">Last Activity</th>
                <th className="px-5 py-3.5 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E4DDD0]/80">
              {filteredLedger.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-5 py-10 text-center text-sm text-[#665B52]">
                    {ledger.length === 0
                      ? 'No customers in the credit ledger yet. Click "Add Customer" to create one.'
                      : 'No customers match your search or status filter.'}
                  </td>
                </tr>
              ) : (
                filteredLedger.map((customer) => {
                  const isExpanded = expandedId === customer.id;
                  return (
                    <Fragment key={customer.id}>
                      <tr className="transition-colors hover:bg-[#FAF8F5]">
                        <td className="px-5 py-4">
                          <button
                            type="button"
                            onClick={() => setExpandedId(isExpanded ? null : customer.id)}
                            className="flex items-center gap-2 text-left font-medium text-[#241D1A] hover:text-[#2D4A3E]"
                          >
                            {isExpanded ? (
                              <ChevronUp className="h-4 w-4 text-[#8E8276]" />
                            ) : (
                              <ChevronDown className="h-4 w-4 text-[#8E8276]" />
                            )}
                            <div>
                              <div>{customer.customerName}</div>
                              {customer.phone && (
                                <div className="font-mono text-xs font-normal text-[#665B52]">
                                  {customer.phone}
                                </div>
                              )}
                            </div>
                          </button>
                        </td>
                        <td className="px-4 py-4">
                          {customer.status === 'settled' ? (
                            <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[#2D4A3E]">
                              <CheckCircle2 className="h-3.5 w-3.5" />
                              Settled
                            </span>
                          ) : customer.status === 'overdue' ? (
                            <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#A74A29]">
                              <AlertCircle className="h-3.5 w-3.5 text-[#D96B43]" />
                              Overdue
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[#4C423B]">
                              <Clock className="h-3.5 w-3.5 text-[#665B52]" />
                              Balance Due
                            </span>
                          )}
                        </td>
                        <td className="px-4 py-4 text-right font-mono text-[#665B52] tabular-nums">
                          {formatINR(customer.totalCreditGiven)}
                        </td>
                        <td className="px-4 py-4 text-right font-mono text-[#2D4A3E] tabular-nums">
                          {formatINR(customer.totalPaid)}
                        </td>
                        <td className="px-4 py-4 text-right font-mono font-semibold text-[#241D1A] tabular-nums">
                          {formatINR(customer.balanceDue)}
                        </td>
                        <td
                          className="px-4 py-4 text-xs text-[#665B52]"
                          title={formatDateTime(customer.lastActivityAt)}
                        >
                          {formatRelativeDays(customer.lastActivityAt)}
                        </td>
                        <td className="px-5 py-4 text-right">
                          <div className="inline-flex items-center justify-end gap-1.5">
                            {customer.balanceDue > 0 && (
                              <button
                                type="button"
                                onClick={() => openPaymentModal(customer)}
                                className="inline-flex items-center gap-1 whitespace-nowrap shrink-0 rounded-md bg-[#D96B43] px-2.5 py-1.5 text-xs font-medium text-white transition-colors hover:bg-[#C25A34]"
                              >
                                <IndianRupee className="h-3 w-3" />
                                Collect
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => openEditCustomerModal(customer)}
                              aria-label={`Edit ${customer.customerName}`}
                              title="Edit customer details & balances"
                              className="inline-flex items-center gap-1 whitespace-nowrap shrink-0 rounded-md border border-[#D5CBB9] bg-white px-2.5 py-1.5 text-xs font-medium text-[#2D4A3E] transition-colors hover:border-[#2D4A3E] hover:bg-[#EDF3F0]"
                            >
                              <Pencil className="h-3 w-3" />
                              Edit
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setErrorMsg(null);
                                setDeletingCustomer(customer);
                              }}
                              aria-label={`Delete ${customer.customerName}`}
                              title="Delete customer"
                              className="inline-flex items-center justify-center rounded-md border border-[#D5CBB9] bg-white p-1.5 text-[#665B52] transition-colors hover:border-[#E8BBA8] hover:bg-[#FDF2ED] hover:text-[#A74A29]"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </td>
                      </tr>

                      {isExpanded && (
                        <tr className="bg-[#FAF8F5]">
                          <td colSpan={7} className="px-8 py-4">
                            <div className="text-xs font-medium text-[#665B52] mb-2">
                              Khata Entry History ({customer.entries.length})
                            </div>
                            {customer.entries.length === 0 ? (
                              <p className="text-xs text-[#8E8276]">
                                No individual ledger entries recorded yet.
                              </p>
                            ) : (
                              <div className="space-y-2">
                                {customer.entries.map((entry) => (
                                  <div
                                    key={entry.id}
                                    className="flex flex-wrap items-center justify-between gap-3 border-b border-[#E4DDD0] pb-2 last:border-0 last:pb-0 text-xs"
                                  >
                                    <div className="flex items-center gap-3">
                                      <span
                                        className={`font-medium ${
                                          entry.type === 'payment' ? 'text-[#2D4A3E]' : 'text-[#A74A29]'
                                        }`}
                                      >
                                        {entry.type === 'payment' ? 'Payment Received' : 'Credit Sale'}
                                      </span>
                                      <span aria-hidden="true" className="text-[#8E8276]">·</span>
                                      <span className="text-[#4C423B]">{entry.description}</span>
                                    </div>
                                    <div className="flex items-center gap-4">
                                      <span className="font-mono text-[#665B52]">
                                        {formatDateTime(entry.createdAt)}
                                      </span>
                                      <span
                                        className={`font-mono font-semibold tabular-nums ${
                                          entry.type === 'payment' ? 'text-[#2D4A3E]' : 'text-[#241D1A]'
                                        }`}
                                      >
                                        {entry.type === 'payment' ? '-' : '+'}
                                        {formatINR(entry.amount)}
                                      </span>
                                    </div>
                                  </div>
                                ))}
                              </div>
                            )}
                          </td>
                        </tr>
                      )}
                    </Fragment>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Add / Edit Customer Modal */}
      {customerModalMode && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#241D1A]/40 p-4 backdrop-blur-xs">
          <div className="w-full max-w-lg rounded-xl border border-[#E4DDD0] bg-white p-6 shadow-lg max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-semibold text-[#241D1A]">
                {customerModalMode === 'edit'
                  ? `Edit Customer · ${editingCustomer?.customerName}`
                  : 'Add Customer to Credit Ledger'}
              </h3>
              <button
                type="button"
                onClick={() => setCustomerModalMode(null)}
                aria-label="Close modal"
                className="rounded-lg p-1.5 text-[#665B52] hover:bg-[#F1ECE1] hover:text-[#241D1A]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <p className="mt-1 text-xs text-[#665B52]">
              Manually add or adjust customer details, credit totals, status, and activity timestamp.
            </p>

            <form onSubmit={handleCustomerSubmit} className="mt-5 space-y-4">
              <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
                <div>
                  <label className="block text-xs font-medium text-[#4C423B] mb-1">
                    Customer Name *
                  </label>
                  <input
                    type="text"
                    required
                    maxLength={120}
                    value={customerNameInput}
                    onChange={(e) => setCustomerNameInput(e.target.value)}
                    placeholder="e.g. Suresh Shetty"
                    className="min-h-[40px] w-full rounded-lg border border-[#D5CBB9] bg-[#FAF8F5] px-3 text-sm text-[#241D1A] focus:border-[#2D4A3E] focus:bg-white focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#4C423B] mb-1">
                    Phone Number (Optional)
                  </label>
                  <input
                    type="tel"
                    maxLength={30}
                    value={phoneInput}
                    onChange={(e) => setPhoneInput(e.target.value)}
                    placeholder="e.g. +91 98450 11223"
                    className="min-h-[40px] w-full rounded-lg border border-[#D5CBB9] bg-[#FAF8F5] px-3 text-sm font-mono text-[#241D1A] focus:border-[#2D4A3E] focus:bg-white focus:outline-none"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-3">
                <div>
                  <label className="block text-xs font-medium text-[#4C423B] mb-1">
                    Total Credit (₹)
                  </label>
                  <input
                    type="number"
                    min="0"
                    step="any"
                    required
                    value={totalCreditInput}
                    onChange={(e) => handleTotalCreditChange(e.target.value)}
                    className="min-h-[40px] w-full rounded-lg border border-[#D5CBB9] bg-[#FAF8F5] px-3 text-sm font-mono text-[#241D1A] focus:border-[#2D4A3E] focus:bg-white focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#4C423B] mb-1">
                    Total Repaid (₹)
                  </label>
                  <input
                    type="number"
                    min="0"
                    step="any"
                    required
                    value={totalRepaidInput}
                    onChange={(e) => handleTotalRepaidChange(e.target.value)}
                    className="min-h-[40px] w-full rounded-lg border border-[#D5CBB9] bg-[#FAF8F5] px-3 text-sm font-mono text-[#241D1A] focus:border-[#2D4A3E] focus:bg-white focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#4C423B] mb-1">
                    Balance Due (₹)
                  </label>
                  <input
                    type="number"
                    min="0"
                    step="any"
                    required
                    value={balanceDueInput}
                    onChange={(e) => handleBalanceDueChange(e.target.value)}
                    className="min-h-[40px] w-full rounded-lg border border-[#D5CBB9] bg-[#FAF8F5] px-3 text-sm font-mono font-semibold text-[#241D1A] focus:border-[#2D4A3E] focus:bg-white focus:outline-none"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
                <div>
                  <label className="block text-xs font-medium text-[#4C423B] mb-1">
                    Status
                  </label>
                  <select
                    value={statusInput}
                    onChange={(e) =>
                      setStatusInput(e.target.value as 'settled' | 'due' | 'overdue')
                    }
                    className="min-h-[40px] w-full rounded-lg border border-[#D5CBB9] bg-[#FAF8F5] px-3 text-sm text-[#241D1A] focus:border-[#2D4A3E] focus:bg-white focus:outline-none"
                  >
                    <option value="due">Balance Due</option>
                    <option value="overdue">Overdue</option>
                    <option value="settled">Settled</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#4C423B] mb-1">
                    Last Activity
                  </label>
                  <input
                    type="datetime-local"
                    value={lastActivityInput}
                    onChange={(e) => setLastActivityInput(e.target.value)}
                    className="min-h-[40px] w-full rounded-lg border border-[#D5CBB9] bg-[#FAF8F5] px-3 text-sm font-mono text-[#241D1A] focus:border-[#2D4A3E] focus:bg-white focus:outline-none"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-[#4C423B] mb-1">
                  Note / Entry Description (Optional)
                </label>
                <input
                  type="text"
                  maxLength={240}
                  value={customerNoteInput}
                  onChange={(e) => setCustomerNoteInput(e.target.value)}
                  placeholder="e.g. Opening khata balance or catering bill"
                  className="min-h-[40px] w-full rounded-lg border border-[#D5CBB9] bg-[#FAF8F5] px-3 text-sm text-[#241D1A] focus:border-[#2D4A3E] focus:bg-white focus:outline-none"
                />
              </div>

              {errorMsg && (
                <p className="rounded-lg border border-[#F1C7B6] bg-[#FDF2ED] px-3 py-2 text-xs text-[#A74A29]">
                  {errorMsg}
                </p>
              )}

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setCustomerModalMode(null)}
                  className="rounded-lg border border-[#D5CBB9] px-4 py-2 text-sm text-[#4C423B] hover:bg-[#F1ECE1]"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="rounded-lg bg-[#D96B43] px-4 py-2 text-sm font-medium text-white hover:bg-[#C25A34] disabled:opacity-50"
                >
                  {submitting
                    ? 'Saving...'
                    : customerModalMode === 'edit'
                      ? 'Save Changes'
                      : 'Add Customer'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Collect Payment Modal */}
      {payingCustomer && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#241D1A]/40 p-4 backdrop-blur-xs">
          <div className="w-full max-w-md rounded-xl border border-[#E4DDD0] bg-white p-6 shadow-lg">
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-semibold text-[#241D1A]">
                Collect Khata Payment · {payingCustomer.customerName}
              </h3>
              <button
                type="button"
                onClick={() => setPayingCustomer(null)}
                aria-label="Close modal"
                className="rounded-lg p-1.5 text-[#665B52] hover:bg-[#F1ECE1] hover:text-[#241D1A]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <p className="mt-1 text-xs text-[#665B52]">
              Pending balance:{' '}
              <span className="font-mono font-semibold text-[#D96B43]">
                {formatINR(payingCustomer.balanceDue)}
              </span>
            </p>

            <form onSubmit={handlePaymentSubmit} className="mt-5 space-y-4">
              <div>
                <label className="block text-xs font-medium text-[#4C423B] mb-1.5">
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
                  className="min-h-[40px] w-full rounded-lg border border-[#D5CBB9] bg-[#FAF8F5] px-3 text-sm font-mono text-[#241D1A] focus:border-[#2D4A3E] focus:bg-white focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-[#4C423B] mb-1.5">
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
                          ? 'border-[#2D4A3E] bg-[#EDF3F0] text-[#2D4A3E]'
                          : 'border-[#D5CBB9] bg-white text-[#665B52] hover:text-[#241D1A]'
                      }`}
                    >
                      {m}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-[#4C423B] mb-1.5">
                  Note (Optional)
                </label>
                <input
                  type="text"
                  value={paymentNote}
                  onChange={(e) => setPaymentNote(e.target.value)}
                  placeholder="e.g. GPay settlement"
                  className="min-h-[40px] w-full rounded-lg border border-[#D5CBB9] bg-[#FAF8F5] px-3 text-sm text-[#241D1A] focus:border-[#2D4A3E] focus:bg-white focus:outline-none"
                />
              </div>

              {errorMsg && (
                <p className="rounded-lg border border-[#F1C7B6] bg-[#FDF2ED] px-3 py-2 text-xs text-[#A74A29]">
                  {errorMsg}
                </p>
              )}

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setPayingCustomer(null)}
                  className="rounded-lg border border-[#D5CBB9] px-4 py-2 text-sm text-[#4C423B] hover:bg-[#F1ECE1]"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="rounded-lg bg-[#D96B43] px-4 py-2 text-sm font-medium text-white hover:bg-[#C25A34] disabled:opacity-50"
                >
                  {submitting ? 'Confirming...' : 'Confirm Payment'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Delete Customer Confirmation Modal */}
      {deletingCustomer && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#241D1A]/40 p-4 backdrop-blur-xs">
          <div className="w-full max-w-md rounded-xl border border-[#E4DDD0] bg-white p-6 shadow-lg">
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-semibold text-[#241D1A]">
                Remove Customer from Ledger?
              </h3>
              <button
                type="button"
                onClick={() => setDeletingCustomer(null)}
                aria-label="Close modal"
                className="rounded-lg p-1.5 text-[#665B52] hover:bg-[#F1ECE1] hover:text-[#241D1A]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <p className="mt-2 text-sm text-[#4C423B]">
              Are you sure you want to delete{' '}
              <span className="font-semibold text-[#241D1A]">{deletingCustomer.customerName}</span>{' '}
              from your Khata credit ledger?
            </p>
            {deletingCustomer.balanceDue > 0 && (
              <p className="mt-2 rounded-lg border border-[#F1C7B6] bg-[#FDF2ED] px-3 py-2 text-xs text-[#A74A29]">
                Note: This customer still has an outstanding balance of{' '}
                <span className="font-mono font-semibold">
                  {formatINR(deletingCustomer.balanceDue)}
                </span>
                .
              </p>
            )}

            {errorMsg && (
              <p className="mt-3 rounded-lg border border-[#F1C7B6] bg-[#FDF2ED] px-3 py-2 text-xs text-[#A74A29]">
                {errorMsg}
              </p>
            )}

            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setDeletingCustomer(null)}
                className="rounded-lg border border-[#D5CBB9] px-4 py-2 text-sm text-[#4C423B] hover:bg-[#F1ECE1]"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={submitting}
                onClick={() => void handleDeleteConfirm()}
                className="rounded-lg bg-[#A74A29] px-4 py-2 text-sm font-medium text-white hover:bg-[#8E3C1F] disabled:opacity-50"
              >
                {submitting ? 'Deleting...' : 'Delete Customer'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
