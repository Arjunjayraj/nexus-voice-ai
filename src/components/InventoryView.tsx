import { useMemo, useState, type FormEvent } from 'react';
import { AlertTriangle, CheckCircle2, PackagePlus, Search, SlidersHorizontal, X } from 'lucide-react';
import type { InventoryItem } from '../../shared/types.ts';
import { formatINR } from '../utils/formatters.ts';

interface InventoryViewProps {
  inventory: InventoryItem[];
  onUpdateInventory: (payload: {
    itemQuery: string;
    operation: 'add' | 'subtract' | 'set';
    quantity: number;
    sellingPrice?: number;
    costPrice?: number;
    minStockLevel?: number;
    unit?: string;
    category?: string;
    createIfMissing?: boolean;
  }) => Promise<unknown>;
}

export function InventoryView({ inventory, onUpdateInventory }: InventoryViewProps) {
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState('all');
  const [lowStockOnly, setLowStockOnly] = useState(false);

  const [editingItem, setEditingItem] = useState<InventoryItem | null>(null);
  const [isNewModalOpen, setIsNewModalOpen] = useState(false);

  const [operation, setOperation] = useState<'add' | 'subtract' | 'set'>('add');
  const [qtyInput, setQtyInput] = useState('10');
  const [sellingPriceInput, setSellingPriceInput] = useState('');
  const [newName, setNewName] = useState('');
  const [newCategory, setNewCategory] = useState('Kitchen Staples');
  const [newUnit, setNewUnit] = useState('kg');
  const [newCost, setNewCost] = useState('');
  const [newPrice, setNewPrice] = useState('');
  const [newMinStock, setNewMinStock] = useState('10');
  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);

  const categories = useMemo(() => {
    const set = new Set(inventory.map((i) => i.category));
    return ['all', ...Array.from(set)];
  }, [inventory]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return inventory.filter((item) => {
      if (category !== 'all' && item.category !== category) return false;
      if (lowStockOnly && item.quantity > item.minStockLevel) return false;
      if (!q) return true;
      return (
        item.name.toLowerCase().includes(q) ||
        item.sku.toLowerCase().includes(q) ||
        item.localNames.some((a) => a.toLowerCase().includes(q))
      );
    });
  }, [category, inventory, lowStockOnly, search]);

  const lowStockCount = inventory.filter((i) => i.quantity <= i.minStockLevel).length;
  const totalValuation = inventory.reduce((sum, i) => sum + i.quantity * i.costPrice, 0);

  const openEditModal = (item: InventoryItem) => {
    setEditingItem(item);
    setOperation('add');
    setQtyInput('10');
    setSellingPriceInput(String(item.sellingPrice));
    setFeedback(null);
  };

  const handleAdjustSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!editingItem) return;
    setSubmitting(true);
    setFeedback(null);
    try {
      await onUpdateInventory({
        itemQuery: editingItem.sku,
        operation,
        quantity: Number(qtyInput),
        sellingPrice: sellingPriceInput ? Number(sellingPriceInput) : undefined,
      });
      setEditingItem(null);
    } catch (err) {
      setFeedback(err instanceof Error ? err.message : 'Failed to update stock.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleNewSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!newName.trim()) return;
    setSubmitting(true);
    setFeedback(null);
    try {
      await onUpdateInventory({
        itemQuery: newName.trim(),
        operation: 'set',
        quantity: Number(qtyInput || 0),
        sellingPrice: Number(newPrice || 100),
        costPrice: Number(newCost || 80),
        minStockLevel: Number(newMinStock || 10),
        unit: newUnit,
        category: newCategory,
        createIfMissing: true,
      });
      setIsNewModalOpen(false);
      setNewName('');
    } catch (err) {
      setFeedback(err instanceof Error ? err.message : 'Failed to create item.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header & Summary Strip */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-[#241D1A]">
            Inventory Catalog
          </h1>
          <p className="mt-1 text-sm text-[#665B52]">
            {inventory.length} active SKUs · Stock cost valuation{' '}
            <span className="font-mono font-medium text-[#241D1A] tabular-nums">
              {formatINR(totalValuation)}
            </span>{' '}
            ·{' '}
            <span className={lowStockCount > 0 ? 'font-medium text-[#D96B43]' : 'font-medium text-[#2D4A3E]'}>
              {lowStockCount} low-stock alert{lowStockCount === 1 ? '' : 's'}
            </span>
          </p>
        </div>

        <button
          type="button"
          onClick={() => {
            setIsNewModalOpen(true);
            setQtyInput('20');
            setFeedback(null);
          }}
          className="inline-flex min-h-[40px] items-center gap-2 whitespace-nowrap shrink-0 rounded-lg bg-[#D96B43] px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-[#C25A34]"
        >
          <PackagePlus className="h-4 w-4" />
          Add New SKU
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
            placeholder="Search by product, SKU, or Indian language alias..."
            className="min-h-[40px] w-full rounded-lg border border-[#D5CBB9] bg-[#FAF8F5] pl-9 pr-3 text-sm text-[#241D1A] placeholder:text-[#8E8276] focus:border-[#2D4A3E] focus:bg-white focus:outline-none"
          />
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            value={category}
            onChange={(e) => setCategory(e.target.value)}
            aria-label="Filter by category"
            className="min-h-[40px] rounded-lg border border-[#D5CBB9] bg-white px-3 text-sm text-[#241D1A] focus:border-[#2D4A3E] focus:outline-none"
          >
            {categories.map((cat) => (
              <option key={cat} value={cat}>
                {cat === 'all' ? 'All Categories' : cat}
              </option>
            ))}
          </select>

          <button
            type="button"
            onClick={() => setLowStockOnly((prev) => !prev)}
            className={`inline-flex min-h-[40px] items-center gap-2 whitespace-nowrap shrink-0 rounded-lg border px-3.5 text-sm font-medium transition-colors ${
              lowStockOnly
                ? 'border-[#D96B43] bg-[#FDF2ED] text-[#A74A29]'
                : 'border-[#D5CBB9] bg-white text-[#4C423B] hover:bg-[#F1ECE1]'
            }`}
          >
            <SlidersHorizontal className="h-3.5 w-3.5" />
            Low Stock Only ({lowStockCount})
          </button>
        </div>
      </div>

      {/* Inventory Table */}
      <div className="overflow-hidden rounded-xl border border-[#E4DDD0] bg-white">
        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-left text-sm">
            <thead>
              <tr className="border-b border-[#E4DDD0] bg-[#F1ECE1] text-xs font-medium text-[#665B52]">
                <th className="px-5 py-3.5">SKU &amp; Product</th>
                <th className="px-4 py-3.5">Category</th>
                <th className="px-4 py-3.5 text-right">Stock Level</th>
                <th className="px-4 py-3.5">Health</th>
                <th className="px-4 py-3.5 text-right">Cost</th>
                <th className="px-4 py-3.5 text-right">Selling Price</th>
                <th className="px-5 py-3.5 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E4DDD0]/80">
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-5 py-10 text-center text-sm text-[#665B52]">
                    No inventory items match the selected filter.
                  </td>
                </tr>
              ) : (
                filtered.map((item) => {
                  const isLow = item.quantity <= item.minStockLevel;
                  const pct = Math.min(100, Math.round((item.quantity / Math.max(1, item.minStockLevel * 2.5)) * 100));
                  return (
                    <tr
                      key={item.id}
                      className="transition-colors hover:bg-[#FAF8F5]"
                    >
                      <td className="px-5 py-3.5">
                        <div className="font-medium text-[#241D1A]">{item.name}</div>
                        <div className="mt-0.5 text-xs text-[#665B52]">
                          <span className="font-mono">{item.sku}</span>
                          <span aria-hidden="true"> · </span>
                          <span className="truncate">{item.localNames.slice(0, 3).join(', ')}</span>
                        </div>
                      </td>
                      <td className="px-4 py-3.5 text-[#4C423B]">{item.category}</td>
                      <td className="px-4 py-3.5 text-right font-mono tabular-nums">
                        <span className={isLow ? 'font-semibold text-[#D96B43]' : 'text-[#241D1A]'}>
                          {item.quantity}
                        </span>{' '}
                        <span className="text-xs text-[#665B52]">{item.unit}</span>
                      </td>
                      <td className="px-4 py-3.5">
                        <div className="flex items-center gap-2">
                          <div className="h-1.5 w-20 overflow-hidden rounded-full bg-[#E4DDD0]">
                            <div
                              className={`h-full rounded-full ${
                                isLow ? 'bg-[#D96B43]' : 'bg-[#2D4A3E]'
                              }`}
                              style={{ width: `${pct}%` }}
                            />
                          </div>
                          <span
                            className={`inline-flex items-center gap-1 text-xs font-medium ${
                              isLow ? 'text-[#A74A29]' : 'text-[#2D4A3E]'
                            }`}
                          >
                            {isLow ? (
                              <>
                                <AlertTriangle className="h-3.5 w-3.5 text-[#D96B43]" />
                                <span>Low (Min {item.minStockLevel})</span>
                              </>
                            ) : (
                              <>
                                <CheckCircle2 className="h-3.5 w-3.5 text-[#2D4A3E]" />
                                <span>Nominal</span>
                              </>
                            )}
                          </span>
                        </div>
                      </td>
                      <td className="px-4 py-3.5 text-right font-mono text-[#665B52] tabular-nums">
                        {formatINR(item.costPrice)}
                      </td>
                      <td className="px-4 py-3.5 text-right font-mono font-medium text-[#241D1A] tabular-nums">
                        {formatINR(item.sellingPrice)}
                      </td>
                      <td className="px-5 py-3.5 text-right">
                        <button
                          type="button"
                          onClick={() => openEditModal(item)}
                          className="whitespace-nowrap shrink-0 rounded-md border border-[#D5CBB9] bg-white px-3 py-1.5 text-xs font-medium text-[#2D4A3E] transition-colors hover:border-[#2D4A3E] hover:bg-[#EDF3F0]"
                        >
                          Adjust Stock
                        </button>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Adjust Stock Modal */}
      {editingItem && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#241D1A]/40 p-4 backdrop-blur-xs">
          <div className="w-full max-w-md rounded-xl border border-[#E4DDD0] bg-white p-6 shadow-lg">
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-semibold text-[#241D1A]">
                Adjust Stock · {editingItem.name}
              </h3>
              <button
                type="button"
                onClick={() => setEditingItem(null)}
                aria-label="Close modal"
                className="rounded-lg p-1.5 text-[#665B52] hover:bg-[#F1ECE1] hover:text-[#241D1A]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <p className="mt-1 text-xs text-[#665B52]">
              Current balance:{' '}
              <span className="font-mono font-medium text-[#241D1A]">
                {editingItem.quantity} {editingItem.unit}
              </span>
            </p>

            <form onSubmit={handleAdjustSubmit} className="mt-5 space-y-4">
              <div className="grid grid-cols-3 gap-2">
                {(['add', 'subtract', 'set'] as const).map((op) => (
                  <button
                    key={op}
                    type="button"
                    onClick={() => setOperation(op)}
                    className={`rounded-lg border py-2 text-xs font-medium capitalize transition-colors ${
                      operation === op
                        ? 'border-[#2D4A3E] bg-[#EDF3F0] text-[#2D4A3E]'
                        : 'border-[#D5CBB9] bg-white text-[#665B52] hover:text-[#241D1A]'
                    }`}
                  >
                    {op === 'add' ? 'Add Stock' : op === 'subtract' ? 'Deduct' : 'Set Exact'}
                  </button>
                ))}
              </div>

              <div>
                <label className="block text-xs font-medium text-[#4C423B] mb-1.5">
                  Quantity ({editingItem.unit})
                </label>
                <input
                  type="number"
                  min="0"
                  step="any"
                  required
                  value={qtyInput}
                  onChange={(e) => setQtyInput(e.target.value)}
                  className="min-h-[40px] w-full rounded-lg border border-[#D5CBB9] bg-[#FAF8F5] px-3 text-sm font-mono text-[#241D1A] focus:border-[#2D4A3E] focus:bg-white focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-[#4C423B] mb-1.5">
                  Selling Price (INR)
                </label>
                <input
                  type="number"
                  min="1"
                  step="any"
                  value={sellingPriceInput}
                  onChange={(e) => setSellingPriceInput(e.target.value)}
                  className="min-h-[40px] w-full rounded-lg border border-[#D5CBB9] bg-[#FAF8F5] px-3 text-sm font-mono text-[#241D1A] focus:border-[#2D4A3E] focus:bg-white focus:outline-none"
                />
              </div>

              {feedback && (
                <p className="rounded-lg border border-[#F1C7B6] bg-[#FDF2ED] px-3 py-2 text-xs text-[#A74A29]">
                  {feedback}
                </p>
              )}

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setEditingItem(null)}
                  className="rounded-lg border border-[#D5CBB9] px-4 py-2 text-sm text-[#4C423B] hover:bg-[#F1ECE1]"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="rounded-lg bg-[#D96B43] px-4 py-2 text-sm font-medium text-white hover:bg-[#C25A34] disabled:opacity-50"
                >
                  {submitting ? 'Saving...' : 'Save Stock'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Add New SKU Modal */}
      {isNewModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#241D1A]/40 p-4 backdrop-blur-xs">
          <div className="w-full max-w-md rounded-xl border border-[#E4DDD0] bg-white p-6 shadow-lg">
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-semibold text-[#241D1A]">Add New Inventory Product</h3>
              <button
                type="button"
                onClick={() => setIsNewModalOpen(false)}
                aria-label="Close modal"
                className="rounded-lg p-1.5 text-[#665B52] hover:bg-[#F1ECE1] hover:text-[#241D1A]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleNewSubmit} className="mt-5 space-y-3.5">
              <div>
                <label className="block text-xs font-medium text-[#4C423B] mb-1">Product Name</label>
                <input
                  type="text"
                  required
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                  placeholder="e.g. Mysore Pak Sweet Box"
                  className="min-h-[40px] w-full rounded-lg border border-[#D5CBB9] bg-[#FAF8F5] px-3 text-sm text-[#241D1A] focus:border-[#2D4A3E] focus:bg-white focus:outline-none"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-[#4C423B] mb-1">Category</label>
                  <input
                    type="text"
                    value={newCategory}
                    onChange={(e) => setNewCategory(e.target.value)}
                    className="min-h-[40px] w-full rounded-lg border border-[#D5CBB9] bg-[#FAF8F5] px-3 text-sm text-[#241D1A] focus:border-[#2D4A3E] focus:bg-white focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#4C423B] mb-1">Unit</label>
                  <input
                    type="text"
                    value={newUnit}
                    onChange={(e) => setNewUnit(e.target.value)}
                    placeholder="kg / plate / cup"
                    className="min-h-[40px] w-full rounded-lg border border-[#D5CBB9] bg-[#FAF8F5] px-3 text-sm text-[#241D1A] focus:border-[#2D4A3E] focus:bg-white focus:outline-none"
                  />
                </div>
              </div>
              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-medium text-[#4C423B] mb-1">Initial Qty</label>
                  <input
                    type="number"
                    min="0"
                    required
                    value={qtyInput}
                    onChange={(e) => setQtyInput(e.target.value)}
                    className="min-h-[40px] w-full rounded-lg border border-[#D5CBB9] bg-[#FAF8F5] px-3 text-sm font-mono text-[#241D1A] focus:border-[#2D4A3E] focus:bg-white focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#4C423B] mb-1">Cost (₹)</label>
                  <input
                    type="number"
                    min="1"
                    required
                    value={newCost}
                    onChange={(e) => setNewCost(e.target.value)}
                    placeholder="68"
                    className="min-h-[40px] w-full rounded-lg border border-[#D5CBB9] bg-[#FAF8F5] px-3 text-sm font-mono text-[#241D1A] focus:border-[#2D4A3E] focus:bg-white focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#4C423B] mb-1">Price (₹)</label>
                  <input
                    type="number"
                    min="1"
                    required
                    value={newPrice}
                    onChange={(e) => setNewPrice(e.target.value)}
                    placeholder="95"
                    className="min-h-[40px] w-full rounded-lg border border-[#D5CBB9] bg-[#FAF8F5] px-3 text-sm font-mono text-[#241D1A] focus:border-[#2D4A3E] focus:bg-white focus:outline-none"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-medium text-[#4C423B] mb-1">
                  Min Reorder Threshold
                </label>
                <input
                  type="number"
                  min="1"
                  value={newMinStock}
                  onChange={(e) => setNewMinStock(e.target.value)}
                  className="min-h-[40px] w-full rounded-lg border border-[#D5CBB9] bg-[#FAF8F5] px-3 text-sm font-mono text-[#241D1A] focus:border-[#2D4A3E] focus:bg-white focus:outline-none"
                />
              </div>

              {feedback && (
                <p className="rounded-lg border border-[#F1C7B6] bg-[#FDF2ED] px-3 py-2 text-xs text-[#A74A29]">
                  {feedback}
                </p>
              )}

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setIsNewModalOpen(false)}
                  className="rounded-lg border border-[#D5CBB9] px-4 py-2 text-sm text-[#4C423B] hover:bg-[#F1ECE1]"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="rounded-lg bg-[#D96B43] px-4 py-2 text-sm font-medium text-white hover:bg-[#C25A34] disabled:opacity-50"
                >
                  {submitting ? 'Adding...' : 'Create Product'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
