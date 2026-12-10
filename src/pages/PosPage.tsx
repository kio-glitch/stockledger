import React, { useMemo, useState } from 'react';
import {
  CheckCircle2,
  Minus,
  Plus,
  Printer,
  Search,
  ShoppingCart,
  Trash2,
  X,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { useData } from '../contexts/DataContext';
import { useToast } from '../contexts/ToastContext';
import { processSaleCheckout } from '../services/salesService';
import { getFriendlyErrorMessage } from '../services/firestoreError';
import { PaymentMethod, Product, Sale } from '../types';
import { formatCurrency, formatNumber } from '../utils/format';

interface CartItem {
  product: Product;
  quantity: number;
}

export function PosPage() {
  const { appUser } = useAuth();
  const { products, settings } = useData();
  const { showToast } = useToast();

  const [search, setSearch] = useState('');
  const [category, setCategory] = useState('All');
  const [cart, setCart] = useState<CartItem[]>([]);
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>(PaymentMethod.CASH);
  const [customerName, setCustomerName] = useState('');
  const [processing, setProcessing] = useState(false);
  const [receiptSale, setReceiptSale] = useState<Sale | null>(null);

  const symbol = settings.currencySymbol || '$';

  const activeProducts = useMemo(() => products.filter((p) => !p.isArchived), [products]);

  const categories = useMemo(() => {
    const set = new Set<string>();
    activeProducts.forEach((p) => {
      if (p.category) set.add(p.category);
    });
    return ['All', ...Array.from(set).sort()];
  }, [activeProducts]);

  const filteredProducts = useMemo(() => {
    const term = search.trim().toLowerCase();
    return activeProducts
      .filter((p) => (category === 'All' ? true : p.category === category))
      .filter((p) => {
        if (!term) return true;
        return p.name.toLowerCase().includes(term) || p.sku.toLowerCase().includes(term);
      });
  }, [activeProducts, search, category]);

  const addToCart = (product: Product) => {
    if (product.stockQuantity <= 0) {
      showToast('Out of stock', 'error', `${product.name} has 0 units available.`);
      return;
    }
    setCart((prev) => {
      const idx = prev.findIndex((i) => i.product.id === product.id);
      if (idx >= 0) {
        const currentQty = prev[idx].quantity;
        if (currentQty >= product.stockQuantity) {
          showToast(
            'Stock limit reached',
            'error',
            `Only ${product.stockQuantity} units available for ${product.name}.`
          );
          return prev;
        }
        const next = [...prev];
        next[idx] = { ...next[idx], quantity: currentQty + 1 };
        return next;
      }
      return [...prev, { product, quantity: 1 }];
    });
  };

  const updateCartQty = (productId: string, nextQty: number) => {
    setCart((prev) =>
      prev
        .map((item) => {
          if (item.product.id !== productId) return item;
          const live = activeProducts.find((p) => p.id === productId) || item.product;
          if (nextQty > live.stockQuantity) {
            showToast('Insufficient stock', 'error', `Maximum available is ${live.stockQuantity}.`);
            return { ...item, quantity: live.stockQuantity };
          }
          return { ...item, quantity: nextQty };
        })
        .filter((item) => item.quantity > 0)
    );
  };

  const cartTotals = useMemo(() => {
    let subtotal = 0;
    let totalUnits = 0;
    for (const line of cart) {
      subtotal += line.product.sellingPrice * line.quantity;
      totalUnits += line.quantity;
    }
    return {
      subtotal: Number(subtotal.toFixed(2)),
      totalUnits,
    };
  }, [cart]);

  const handleCheckout = async () => {
    if (!appUser || processing || cart.length === 0) return;
    setProcessing(true);
    try {
      const completed = await processSaleCheckout({
        items: cart.map((c) => ({ productId: c.product.id, quantity: c.quantity })),
        paymentMethod,
        customerName,
        user: appUser,
      });
      setCart([]);
      setCustomerName('');
      setReceiptSale(completed);
      showToast(
        'Sale completed',
        'success',
        `Invoice ${completed.invoiceNumber} · ${formatCurrency(completed.totalAmount, symbol)}`
      );
    } catch (err) {
      showToast('Checkout failed', 'error', getFriendlyErrorMessage(err));
    } finally {
      setProcessing(false);
    }
  };

  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
      {/* Product Catalog Pane */}
      <div className="space-y-4 lg:col-span-8">
        <div className="flex flex-col gap-3 rounded-xl border border-slate-200 bg-white p-4 sm:flex-row sm:items-center dark:border-slate-800 dark:bg-slate-900">
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Scan SKU or search product name..."
              className="w-full rounded-lg border border-slate-200 bg-slate-50 py-2 pl-9 pr-3 text-sm focus:border-teal-600 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-800"
            />
          </div>
          <div className="flex items-center gap-1 overflow-x-auto pb-1 sm:pb-0">
            {categories.map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => setCategory(cat)}
                className={`rounded-lg px-3 py-1.5 text-xs font-medium whitespace-nowrap shrink-0 transition-colors ${
                  category === cat
                    ? 'bg-teal-700 text-white'
                    : 'bg-slate-100 text-slate-600 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700'
                }`}
              >
                {cat}
              </button>
            ))}
          </div>
        </div>

        {filteredProducts.length === 0 ? (
          <div className="rounded-xl border border-slate-200 bg-white p-12 text-center dark:border-slate-800 dark:bg-slate-900">
            <p className="text-sm font-medium text-slate-700 dark:text-slate-300">
              No products available
            </p>
            <p className="mt-1 text-xs text-slate-500">
              Add products in Product Management or adjust your filter.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3">
            {filteredProducts.map((p) => {
              const outOfStock = p.stockQuantity <= 0;
              const inCartQty = cart.find((c) => c.product.id === p.id)?.quantity || 0;
              return (
                <button
                  key={p.id}
                  type="button"
                  disabled={outOfStock}
                  onClick={() => addToCart(p)}
                  className={`flex flex-col justify-between rounded-xl border p-4 text-left transition-colors ${
                    outOfStock
                      ? 'cursor-not-allowed border-slate-200 bg-slate-100/60 opacity-60 dark:border-slate-800 dark:bg-slate-900/40'
                      : 'border-slate-200 bg-white hover:border-teal-600 dark:border-slate-800 dark:bg-slate-900 dark:hover:border-teal-500'
                  }`}
                >
                  <div>
                    <div className="flex items-start justify-between gap-2">
                      <p className="font-medium text-sm text-slate-900 dark:text-slate-100 line-clamp-2">
                        {p.name}
                      </p>
                      {inCartQty > 0 && (
                        <span className="rounded bg-teal-700 px-1.5 py-0.5 font-mono text-[11px] font-semibold text-white shrink-0">
                          {inCartQty}
                        </span>
                      )}
                    </div>
                    <p className="mt-1 font-mono text-xs text-slate-500">
                      {p.sku} · {p.category}
                    </p>
                  </div>

                  <div className="mt-4 flex items-baseline justify-between border-t border-slate-100 pt-3 dark:border-slate-800">
                    <span className="font-mono text-base font-bold tabular-nums text-slate-900 dark:text-white">
                      {formatCurrency(p.sellingPrice, symbol)}
                    </span>
                    <span
                      className={`font-mono text-xs font-medium tabular-nums ${
                        outOfStock
                          ? 'text-rose-600 dark:text-rose-400'
                          : p.stockQuantity <= p.lowStockThreshold
                            ? 'text-amber-600 dark:text-amber-400'
                            : 'text-slate-500 dark:text-slate-400'
                      }`}
                    >
                      {outOfStock ? 'Out of stock' : `${formatNumber(p.stockQuantity)} avail`}
                    </span>
                  </div>
                </button>
              );
            })}
          </div>
        )}
      </div>

      {/* Cart & Checkout Pane */}
      <aside className="flex flex-col rounded-xl border border-slate-200 bg-white p-5 lg:col-span-4 dark:border-slate-800 dark:bg-slate-900 h-fit sticky top-20">
        <div className="flex items-center justify-between border-b border-slate-200 pb-3 dark:border-slate-800">
          <div className="flex items-center gap-2">
            <ShoppingCart className="h-4 w-4 text-teal-700" />
            <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
              Current Order
            </h2>
          </div>
          {cart.length > 0 && (
            <button
              type="button"
              onClick={() => setCart([])}
              className="text-xs font-medium text-rose-600 hover:underline dark:text-rose-400"
            >
              Clear Cart
            </button>
          )}
        </div>

        {cart.length === 0 ? (
          <div className="py-12 text-center text-xs text-slate-500 dark:text-slate-400">
            Select products from the catalog to build an order.
          </div>
        ) : (
          <div className="my-4 max-h-72 divide-y divide-slate-100 overflow-y-auto pr-1 dark:divide-slate-800">
            {cart.map(({ product, quantity }) => (
              <div key={product.id} className="flex items-center justify-between gap-2 py-2.5">
                <div className="min-w-0 flex-1">
                  <p className="truncate text-xs font-medium text-slate-900 dark:text-slate-100">
                    {product.name}
                  </p>
                  <p className="font-mono text-[11px] text-slate-500">
                    {formatCurrency(product.sellingPrice, symbol)} each
                  </p>
                </div>

                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => updateCartQty(product.id, quantity - 1)}
                    className="rounded border border-slate-200 p-1 hover:bg-slate-100 dark:border-slate-700 dark:hover:bg-slate-800"
                    aria-label="Decrease quantity"
                  >
                    <Minus className="h-3 w-3" />
                  </button>
                  <span className="w-7 text-center font-mono text-xs font-semibold tabular-nums">
                    {quantity}
                  </span>
                  <button
                    type="button"
                    onClick={() => updateCartQty(product.id, quantity + 1)}
                    className="rounded border border-slate-200 p-1 hover:bg-slate-100 dark:border-slate-700 dark:hover:bg-slate-800"
                    aria-label="Increase quantity"
                  >
                    <Plus className="h-3 w-3" />
                  </button>
                  <button
                    type="button"
                    onClick={() => updateCartQty(product.id, 0)}
                    className="ml-1 rounded p-1 text-slate-400 hover:text-rose-600"
                    aria-label="Remove item"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}

        <div className="space-y-3 border-t border-slate-200 pt-4 dark:border-slate-800">
          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
              Customer Name (Optional)
            </label>
            <input
              type="text"
              value={customerName}
              onChange={(e) => setCustomerName(e.target.value)}
              placeholder="Walk-in Customer"
              className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-sm dark:border-slate-700 dark:bg-slate-800"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
              Payment Method
            </label>
            <div className="mt-1 grid grid-cols-2 gap-1.5">
              {Object.values(PaymentMethod).map((method) => (
                <button
                  key={method}
                  type="button"
                  onClick={() => setPaymentMethod(method)}
                  className={`rounded-lg border px-2.5 py-2 text-xs font-medium transition-colors ${
                    paymentMethod === method
                      ? 'border-teal-700 bg-teal-50 text-teal-800 dark:border-teal-500 dark:bg-teal-950/50 dark:text-teal-300'
                      : 'border-slate-200 text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800'
                  }`}
                >
                  {method}
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-1.5 border-t border-slate-100 pt-3 text-sm dark:border-slate-800">
            <div className="flex justify-between text-xs text-slate-500">
              <span>Units</span>
              <span className="font-mono tabular-nums">{cartTotals.totalUnits}</span>
            </div>
            <div className="flex justify-between text-base font-bold text-slate-900 dark:text-white">
              <span>Total</span>
              <span className="font-mono tabular-nums">
                {formatCurrency(cartTotals.subtotal, symbol)}
              </span>
            </div>
          </div>

          <button
            type="button"
            disabled={processing || cart.length === 0}
            onClick={handleCheckout}
            className="w-full rounded-lg bg-teal-700 px-4 py-2.5 text-sm font-semibold text-white hover:bg-teal-800 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {processing ? 'Processing Transaction...' : 'Complete Sale'}
          </button>
        </div>
      </aside>

      {/* Instant Printable Receipt Modal */}
      {receiptSale && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-md rounded-xl border border-slate-200 bg-white p-6 shadow-xl dark:border-slate-800 dark:bg-slate-900">
            <div className="no-print flex items-center justify-between border-b border-slate-200 pb-3 dark:border-slate-800">
              <div className="flex items-center gap-2 text-emerald-700 dark:text-emerald-400">
                <CheckCircle2 className="h-5 w-5" />
                <h2 className="font-display text-base font-semibold">Transaction Recorded</h2>
              </div>
              <button
                type="button"
                onClick={() => setReceiptSale(null)}
                className="rounded p-1 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="mt-4 space-y-3 text-sm">
              <div className="text-center">
                <p className="font-display text-base font-bold">{settings.storeName}</p>
                {settings.storeAddress && (
                  <p className="text-xs text-slate-500">{settings.storeAddress}</p>
                )}
                {settings.receiptHeader && (
                  <p className="mt-1 text-xs text-slate-500">{settings.receiptHeader}</p>
                )}
              </div>

              <div className="border-y border-dashed border-slate-200 py-2 text-xs dark:border-slate-700">
                <p className="flex justify-between">
                  <span className="text-slate-500">Invoice</span>
                  <span className="font-mono font-semibold">{receiptSale.invoiceNumber}</span>
                </p>
                <p className="flex justify-between">
                  <span className="text-slate-500">Payment</span>
                  <span>{receiptSale.paymentMethod}</span>
                </p>
                {receiptSale.customerName && (
                  <p className="flex justify-between">
                    <span className="text-slate-500">Customer</span>
                    <span>{receiptSale.customerName}</span>
                  </p>
                )}
              </div>

              <div className="space-y-1.5 text-xs">
                {receiptSale.items.map((item) => (
                  <div key={item.productId} className="flex justify-between">
                    <span>
                      {item.quantity} x {item.productName}
                    </span>
                    <span className="font-mono tabular-nums">
                      {formatCurrency(item.subtotal, symbol)}
                    </span>
                  </div>
                ))}
              </div>

              <div className="flex justify-between border-t border-slate-200 pt-2 font-bold dark:border-slate-700">
                <span>Total Paid</span>
                <span className="font-mono tabular-nums">
                  {formatCurrency(receiptSale.totalAmount, symbol)}
                </span>
              </div>

              {settings.receiptFooter && (
                <p className="text-center text-xs text-slate-500">{settings.receiptFooter}</p>
              )}
            </div>

            <div className="no-print mt-5 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => window.print()}
                className="inline-flex items-center gap-2 rounded-lg border border-slate-200 px-3.5 py-2 text-xs font-medium hover:bg-slate-50 dark:border-slate-700 dark:hover:bg-slate-800"
              >
                <Printer className="h-3.5 w-3.5" />
                Print Receipt
              </button>
              <button
                type="button"
                onClick={() => setReceiptSale(null)}
                className="rounded-lg bg-teal-700 px-4 py-2 text-xs font-medium text-white hover:bg-teal-800"
              >
                New Sale
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
