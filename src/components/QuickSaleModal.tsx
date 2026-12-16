import { useState, type FormEvent } from 'react';
import { X } from 'lucide-react';
import type { InventoryItem, PaymentMethod } from '../../shared/types.ts';
import { formatINR } from '../utils/formatters.ts';

interface QuickSaleModalProps {
  isOpen: boolean;
  inventory: InventoryItem[];
  onClose: () => void;
  onRecordSale: (payload: {
    items: Array<{ itemQuery: string; quantity: number }>;
    paymentMethod: PaymentMethod;
    customerName?: string;
    note?: string;
  }) => Promise<unknown>;
  onRecordPurchase: (payload: {
    items: Array<{ itemQuery: string; quantity: number; unitCost?: number }>;
    supplierName: string;
    paymentMethod: PaymentMethod;
    note?: string;
  }) => Promise<unknown>;
}

export function QuickSaleModal({
  isOpen,
  inventory,
  onClose,
  onRecordSale,
  onRecordPurchase,
}: QuickSaleModalProps) {
  const [mode, setMode] = useState<'sale' | 'purchase'>('sale');
  const [selectedSku, setSelectedSku] = useState(inventory[0]?.sku ?? '');
  const [quantity, setQuantity] = useState('1');
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('upi');
  const [partyName, setPartyName] = useState('');
  const [note, setNote] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  if (!isOpen) return null;

  const activeItem = inventory.find((i) => i.sku === selectedSku) ?? inventory[0];
  const qtyNum = Math.max(0, Number(quantity) || 0);
  const estTotal = activeItem
    ? qtyNum * (mode === 'sale' ? activeItem.sellingPrice : activeItem.costPrice)
    : 0;

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!activeItem) return;
    setSubmitting(true);
    setErrorMsg(null);
    try {
      if (mode === 'sale') {
        await onRecordSale({
          items: [{ itemQuery: activeItem.sku, quantity: qtyNum }],
          paymentMethod,
          customerName: partyName.trim() || undefined,
          note: note.trim() || undefined,
        });
      } else {
        await onRecordPurchase({
          items: [{ itemQuery: activeItem.sku, quantity: qtyNum }],
          supplierName: partyName.trim() || 'Wholesale Supplier',
          paymentMethod,
          note: note.trim() || undefined,
        });
      }
      onClose();
      setPartyName('');
      setNote('');
      setQuantity('1');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Transaction failed.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#241D1A]/40 p-4 backdrop-blur-xs">
      <div className="w-full max-w-md rounded-xl border border-[#E4DDD0] bg-white p-6 shadow-lg">
        <div className="flex items-center justify-between">
          <h3 className="text-lg font-semibold text-[#241D1A]">
            {mode === 'sale' ? 'Record Store Sale' : 'Record Stock Purchase'}
          </h3>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="rounded-lg p-1.5 text-[#665B52] hover:bg-[#F1ECE1] hover:text-[#241D1A]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="mt-4 grid grid-cols-2 gap-1 rounded-lg border border-[#E4DDD0] bg-[#F1ECE1] p-1">
          <button
            type="button"
            onClick={() => setMode('sale')}
            className={`rounded-md py-1.5 text-xs font-medium transition-colors ${
              mode === 'sale' ? 'bg-white text-[#241D1A] shadow-xs' : 'text-[#665B52] hover:text-[#241D1A]'
            }`}
          >
            Customer Sale
          </button>
          <button
            type="button"
            onClick={() => setMode('purchase')}
            className={`rounded-md py-1.5 text-xs font-medium transition-colors ${
              mode === 'purchase' ? 'bg-white text-[#241D1A] shadow-xs' : 'text-[#665B52] hover:text-[#241D1A]'
            }`}
          >
            Supplier Purchase
          </button>
        </div>

        <form onSubmit={handleSubmit} className="mt-4 space-y-4">
          <div>
            <label className="block text-xs font-medium text-[#4C423B] mb-1.5">Product</label>
            <select
              value={activeItem?.sku ?? ''}
              onChange={(e) => setSelectedSku(e.target.value)}
              className="min-h-[40px] w-full rounded-lg border border-[#D5CBB9] bg-[#FAF8F5] px-3 text-sm text-[#241D1A] focus:border-[#2D4A3E] focus:bg-white focus:outline-none"
            >
              {inventory.map((item) => (
                <option key={item.sku} value={item.sku}>
                  {item.name} ({item.quantity} {item.unit} avail · {formatINR(item.sellingPrice)})
                </option>
              ))}
            </select>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-[#4C423B] mb-1.5">
                Quantity ({activeItem?.unit ?? 'unit'})
              </label>
              <input
                type="number"
                min="0.5"
                step="any"
                required
                value={quantity}
                onChange={(e) => setQuantity(e.target.value)}
                className="min-h-[40px] w-full rounded-lg border border-[#D5CBB9] bg-[#FAF8F5] px-3 text-sm font-mono text-[#241D1A] focus:border-[#2D4A3E] focus:bg-white focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-[#4C423B] mb-1.5">
                Total Estimate
              </label>
              <div className="flex min-h-[40px] items-center rounded-lg border border-[#C5D5CD] bg-[#EDF3F0] px-3 font-mono text-sm font-semibold text-[#2D4A3E] tabular-nums">
                {formatINR(estTotal)}
              </div>
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-[#4C423B] mb-1.5">Payment Method</label>
            <div className="grid grid-cols-3 gap-2">
              {(['upi', 'cash', 'credit'] as const).map((m) => (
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
                  {m === 'credit' ? 'Credit / Khata' : m}
                </button>
              ))}
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-[#4C423B] mb-1.5">
              {mode === 'sale'
                ? paymentMethod === 'credit'
                  ? 'Customer Name (Required for Khata)'
                  : 'Customer Name (Optional)'
                : 'Supplier Name'}
            </label>
            <input
              type="text"
              required={mode === 'purchase' || paymentMethod === 'credit'}
              value={partyName}
              onChange={(e) => setPartyName(e.target.value)}
              placeholder={
                mode === 'sale' ? 'e.g. Ramesh Sharma' : 'e.g. Yeshwanthpur APMC Wholesale'
              }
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
              onClick={onClose}
              className="rounded-lg border border-[#D5CBB9] px-4 py-2 text-sm text-[#4C423B] hover:bg-[#F1ECE1]"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="rounded-lg bg-[#D96B43] px-4 py-2 text-sm font-medium text-white hover:bg-[#C25A34] disabled:opacity-50"
            >
              {submitting ? 'Confirming...' : mode === 'sale' ? 'Confirm Sale' : 'Confirm Purchase'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
