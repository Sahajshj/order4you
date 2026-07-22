'use client';

import React, { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { createClient } from '@/utils/supabase/client';
import { ShoppingBag, Plus, Minus, X, MessageSquare, AlertCircle, ClipboardList } from 'lucide-react';

interface Tenant {
  id: string;
  name: string;
  logo_url: string | null;
  primary_color: string;
  currency: string;
  tax_percent: number;
}

interface Table {
  id: string;
  name: string;
  tenant_id: string;
  qr_token: string;
}

interface Category {
  id: string;
  name: string;
  sort_order: number;
}

interface MenuItem {
  id: string;
  name: string;
  description: string | null;
  price_cents: number;
  image_url: string | null;
  category_id: string;
  is_available: boolean;
}

interface CartItem extends MenuItem {
  quantity: number;
  itemNotes?: string;
}

interface OrderDashboardProps {
  tenant: Tenant;
  table: Table;
  categories: Category[];
  items: MenuItem[];
}

export function formatPrice(cents: number, currency: string) {
  return new Intl.NumberFormat(currency === 'EUR' ? 'de-DE' : 'en-US', {
    style: 'currency',
    currency: currency,
  }).format(cents / 100);
}

export default function OrderDashboard({ tenant, table, categories, items }: OrderDashboardProps) {
  const router = useRouter();
  
  // Set the cookie on the client side for RLS to pick it up on API calls
  useEffect(() => {
    localStorage.setItem('order4you_qr_token', table.qr_token);
    document.cookie = `order4you_qr_token=${table.qr_token}; path=/; max-age=86400; SameSite=Lax`;
  }, [table.qr_token]);

  const [selectedCategory, setSelectedCategory] = useState<string>('all');
  const [cart, setCart] = useState<CartItem[]>([]);
  const [isCartOpen, setIsCartOpen] = useState(false);
  const [orderNotes, setOrderNotes] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Active menu item notes drawer/popup state
  const [activeItemForNotes, setActiveItemForNotes] = useState<CartItem | null>(null);
  const [tempNotesText, setTempNotesText] = useState('');
  const [hasOrders, setHasOrders] = useState(false);

  useEffect(() => {
    const orders = JSON.parse(localStorage.getItem('order4you_active_orders') || '[]');
    setHasOrders(orders.length > 0);
  }, []);

  const filteredItems = selectedCategory === 'all'
    ? items
    : items.filter(item => item.category_id === selectedCategory);

  const addToCart = (item: MenuItem) => {
    setCart(prev => {
      const existing = prev.find(i => i.id === item.id);
      if (existing) {
        return prev.map(i => i.id === item.id ? { ...i, quantity: i.quantity + 1 } : i);
      }
      return [...prev, { ...item, quantity: 1 }];
    });
  };

  const updateQuantity = (itemId: string, delta: number) => {
    setCart(prev => {
      const existing = prev.find(i => i.id === itemId);
      if (!existing) return prev;
      if (existing.quantity + delta <= 0) {
        return prev.filter(i => i.id !== itemId);
      }
      return prev.map(i => i.id === itemId ? { ...i, quantity: i.quantity + delta } : i);
    });
  };

  const openNotesDialog = (item: CartItem) => {
    setActiveItemForNotes(item);
    setTempNotesText(item.itemNotes || '');
  };

  const saveItemNotes = () => {
    if (activeItemForNotes) {
      setCart(prev =>
        prev.map(i => i.id === activeItemForNotes.id ? { ...i, itemNotes: tempNotesText } : i)
      );
      setActiveItemForNotes(null);
    }
  };

  const cartCount = cart.reduce((sum, item) => sum + item.quantity, 0);
  const subtotalCents = cart.reduce((sum, item) => sum + (item.price_cents * item.quantity), 0);
  const taxCents = Math.round(subtotalCents * (tenant.tax_percent / 100));
  const totalCents = subtotalCents + taxCents;

  const handlePlaceOrder = async () => {
    if (cart.length === 0) return;
    setIsSubmitting(true);
    setErrorMsg(null);

    const supabase = createClient(table.qr_token);

    try {
      // 1. Insert order
      const { data: order, error: orderErr } = await supabase
        .from('orders')
        .insert({
          tenant_id: tenant.id,
          table_id: table.id,
          status: 'pending',
          notes: orderNotes || null,
        })
        .select()
        .single();

      if (orderErr || !order) {
        throw new Error(orderErr?.message || 'Failed to initialize order.');
      }

      // 2. Insert order items
      const orderItems = cart.map(item => ({
        order_id: order.id,
        menu_item_id: item.id,
        name_snapshot: item.name,
        price_snapshot: item.price_cents,
        quantity: item.quantity,
        notes: item.itemNotes || null,
      }));

      const { error: itemsErr } = await supabase
        .from('order_items')
        .insert(orderItems);

      if (itemsErr) {
        // Cleanup order if items fail to insert (though Postgres foreign keys cascade or handle it, we throw error)
        throw new Error(itemsErr.message);
      }

      // 3. Clear cart and redirect
      setCart([]);
      setIsCartOpen(false);
      
      // Save order id in localStorage so they can view status easily
      const activeOrders = JSON.parse(localStorage.getItem('order4you_active_orders') || '[]');
      activeOrders.push(order.id);
      localStorage.setItem('order4you_active_orders', JSON.stringify(activeOrders));

      router.push(`/order/status/${order.id}`);
    } catch (err: any) {
      setErrorMsg(err.message || 'Something went wrong while placing your order.');
      setIsSubmitting(false);
    }
  };

  return (
    <div 
      style={{ '--tenant-primary': tenant.primary_color } as React.CSSProperties} 
      className="min-h-screen bg-slate-50 flex flex-col font-sans antialiased pb-24"
    >
      {/* Header Banner */}
      <header className="sticky top-0 z-10 bg-white border-b border-slate-100 px-4 py-4 flex items-center justify-between shadow-sm">
        <div className="flex items-center gap-3">
          {tenant.logo_url && (
            <img 
              src={tenant.logo_url} 
              alt={tenant.name} 
              className="w-10 h-10 rounded-xl object-cover border border-slate-100" 
            />
          )}
          <div>
            <h1 className="font-bold text-slate-800 leading-tight">{tenant.name}</h1>
            <span className="inline-flex items-center text-xs font-semibold text-slate-500 bg-slate-100 px-2 py-0.5 rounded-full mt-0.5">
              {table.name}
            </span>
          </div>
        </div>

        <Link 
          href={`/order/${table.qr_token}/my-orders`}
          className="text-xs font-extrabold text-slate-600 bg-slate-50 border border-slate-200/80 hover:bg-slate-100 px-3.5 py-2.5 rounded-xl flex items-center gap-1.5 transition-all shadow-2xs relative active:scale-98"
        >
          <ClipboardList className="w-3.5 h-3.5 text-slate-500" />
          <span>My Orders</span>
          {hasOrders && (
            <span className="absolute -top-1 -right-1 w-2.5 h-2.5 bg-green-500 border-2 border-white rounded-full animate-pulse" />
          )}
        </Link>
      </header>

      {/* Hero Header */}
      <div className="bg-gradient-to-r from-slate-100 to-slate-50 px-4 py-6 border-b border-slate-200/50">
        <h2 className="text-xl font-extrabold text-slate-900">Welcome!</h2>
        <p className="text-sm text-slate-600 mt-1">Tap items below to add to your order. We will bring them straight to your table.</p>
      </div>

      {/* Categories Horizontal Scroller */}
      <div className="sticky top-[73px] z-10 bg-slate-50/95 backdrop-blur-md py-3 px-4 flex gap-2 overflow-x-auto no-scrollbar border-b border-slate-100">
        <button
          onClick={() => setSelectedCategory('all')}
          className={`flex-shrink-0 px-4 py-2 text-xs font-bold rounded-full transition-all-custom shadow-xs ${
            selectedCategory === 'all'
              ? 'bg-tenant-primary text-white scale-102'
              : 'bg-white text-slate-600 border border-slate-200/80 hover:bg-slate-50'
          }`}
        >
          All Items
        </button>
        {categories.map(cat => (
          <button
            key={cat.id}
            onClick={() => setSelectedCategory(cat.id)}
            className={`flex-shrink-0 px-4 py-2 text-xs font-bold rounded-full transition-all-custom shadow-xs ${
              selectedCategory === cat.id
                ? 'bg-tenant-primary text-white scale-102'
                : 'bg-white text-slate-600 border border-slate-200/80 hover:bg-slate-50'
            }`}
          >
            {cat.name}
          </button>
        ))}
      </div>

      {/* Menu Grid / List */}
      <main className="px-4 py-4 flex-1">
        <div className="grid grid-cols-1 gap-4 max-w-2xl mx-auto">
          {filteredItems.length === 0 ? (
            <div className="text-center py-12 text-slate-500">
              No items available in this category.
            </div>
          ) : (
            filteredItems.map(item => (
              <div 
                key={item.id} 
                className="bg-white rounded-2xl border border-slate-100 p-3 shadow-xs hover:shadow-sm transition-all-custom flex gap-3 relative overflow-hidden"
              >
                {item.image_url && (
                  <img 
                    src={item.image_url} 
                    alt={item.name} 
                    className="w-24 h-24 sm:w-28 sm:h-28 rounded-xl object-cover flex-shrink-0 border border-slate-100"
                  />
                )}
                <div className="flex-1 flex flex-col justify-between min-w-0">
                  <div>
                    <h3 className="font-bold text-slate-800 text-sm sm:text-base leading-tight truncate">{item.name}</h3>
                    {item.description && (
                      <p className="text-xs text-slate-500 mt-1 line-clamp-2 leading-relaxed">
                        {item.description}
                      </p>
                    )}
                  </div>
                  <div className="flex items-center justify-between mt-2">
                    <span className="font-extrabold text-slate-900 text-sm sm:text-base">
                      {formatPrice(item.price_cents, tenant.currency)}
                    </span>
                    <button
                      onClick={() => addToCart(item)}
                      className="bg-tenant-primary text-white p-1.5 rounded-full hover:opacity-90 active:scale-95 shadow-md flex items-center justify-center transition-all-custom"
                    >
                      <Plus className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              </div>
            ))
          )}
        </div>
      </main>

      {/* Floating Cart Button */}
      {cartCount > 0 && (
        <div className="fixed bottom-6 left-1/2 -translate-x-1/2 z-20 w-full max-w-md px-4">
          <button
            onClick={() => setIsCartOpen(true)}
            className="w-full bg-tenant-primary text-white py-3.5 px-6 rounded-full shadow-xl font-bold flex items-center justify-between hover:opacity-95 active:scale-98 transition-all-custom scale-100 hover:scale-102"
          >
            <div className="flex items-center gap-2.5">
              <ShoppingBag className="w-5 h-5" />
              <span className="bg-white/20 px-2 py-0.5 rounded-full text-xs">
                {cartCount}
              </span>
            </div>
            <span>View Order</span>
            <span className="font-extrabold">
              {formatPrice(totalCents, tenant.currency)}
            </span>
          </button>
        </div>
      )}

      {/* Cart Drawer / Bottom Sheet */}
      {isCartOpen && (
        <div className="fixed inset-0 z-30 bg-slate-900/40 backdrop-blur-xs flex justify-end flex-col">
          <div className="fixed inset-0 -z-10" onClick={() => setIsCartOpen(false)} />
          
          <div className="bg-white rounded-t-3xl max-h-[85vh] flex flex-col shadow-2xl w-full max-w-lg mx-auto overflow-hidden animate-slide-up">
            {/* Drawer Header */}
            <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <ShoppingBag className="w-5 h-5 text-tenant-primary" />
                <h3 className="font-bold text-slate-800 text-lg">Your Order</h3>
              </div>
              <button 
                onClick={() => setIsCartOpen(false)}
                className="p-1 text-slate-400 hover:text-slate-600 rounded-full hover:bg-slate-100"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Cart Items List */}
            <div className="flex-1 overflow-y-auto px-5 py-3 space-y-4 max-h-[45vh]">
              {cart.map(item => (
                <div key={item.id} className="flex flex-col border-b border-slate-100/60 pb-3 last:border-0 last:pb-0">
                  <div className="flex justify-between items-start">
                    <div className="min-w-0 pr-4">
                      <h4 className="font-bold text-slate-800 text-sm truncate">{item.name}</h4>
                      <p className="text-xs text-slate-500 font-medium mt-0.5">
                        {formatPrice(item.price_cents, tenant.currency)} each
                      </p>
                    </div>
                    <span className="font-extrabold text-slate-900 text-sm">
                      {formatPrice(item.price_cents * item.quantity, tenant.currency)}
                    </span>
                  </div>

                  <div className="flex items-center justify-between mt-2.5">
                    <button
                      onClick={() => openNotesDialog(item)}
                      className={`text-xs flex items-center gap-1 font-semibold px-2.5 py-1 rounded-md transition-all-custom ${
                        item.itemNotes 
                          ? 'text-tenant-primary bg-tenant-primary/10'
                          : 'text-slate-500 bg-slate-100 hover:bg-slate-200'
                      }`}
                    >
                      <MessageSquare className="w-3.5 h-3.5" />
                      {item.itemNotes ? 'Edit note' : 'Add note'}
                    </button>

                    <div className="flex items-center border border-slate-200 rounded-lg p-0.5 bg-slate-50">
                      <button
                        onClick={() => updateQuantity(item.id, -1)}
                        className="p-1 hover:bg-white text-slate-600 rounded transition-all"
                      >
                        <Minus className="w-3.5 h-3.5" />
                      </button>
                      <span className="px-3 text-xs font-bold text-slate-800">
                        {item.quantity}
                      </span>
                      <button
                        onClick={() => updateQuantity(item.id, 1)}
                        className="p-1 hover:bg-white text-slate-600 rounded transition-all"
                      >
                        <Plus className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>

                  {item.itemNotes && (
                    <div className="mt-2 text-xs text-slate-600 italic bg-amber-50/50 p-2 border border-amber-100/50 rounded-lg">
                      Note: &ldquo;{item.itemNotes}&rdquo;
                    </div>
                  )}
                </div>
              ))}
            </div>

            {/* General Order Notes & Summary */}
            <div className="bg-slate-50/80 px-5 py-4 border-t border-slate-100 space-y-4">
              <div>
                <label className="block text-xs font-bold text-slate-600 uppercase tracking-wider mb-1">
                  General Order Notes
                </label>
                <input
                  type="text"
                  placeholder="e.g. Allergy details, napkins, etc."
                  value={orderNotes}
                  onChange={(e) => setOrderNotes(e.target.value)}
                  className="w-full text-xs px-3 py-2 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-tenant-primary bg-white shadow-inner"
                />
              </div>

              {/* Price calculations */}
              <div className="space-y-1.5 text-xs text-slate-600 font-semibold">
                <div className="flex justify-between">
                  <span>Subtotal</span>
                  <span>{formatPrice(subtotalCents, tenant.currency)}</span>
                </div>
                {tenant.tax_percent > 0 && (
                  <div className="flex justify-between">
                    <span>Tax ({tenant.tax_percent}%)</span>
                    <span>{formatPrice(taxCents, tenant.currency)}</span>
                  </div>
                )}
                <div className="flex justify-between text-sm font-bold text-slate-800 pt-1.5 border-t border-slate-200/60">
                  <span>Total</span>
                  <span className="text-tenant-primary">{formatPrice(totalCents, tenant.currency)}</span>
                </div>
              </div>

              {errorMsg && (
                <div className="p-2.5 bg-red-50 border border-red-100 text-red-700 rounded-lg text-xs flex gap-1.5 items-start">
                  <AlertCircle className="w-4 h-4 flex-shrink-0 mt-0.5" />
                  <span>{errorMsg}</span>
                </div>
              )}

              {/* Submit Button */}
              <button
                onClick={handlePlaceOrder}
                disabled={isSubmitting}
                className="w-full bg-tenant-primary text-white py-3 rounded-xl font-bold shadow-lg hover:opacity-95 disabled:opacity-50 active:scale-98 transition-all-custom text-sm flex items-center justify-center gap-2"
              >
                {isSubmitting ? (
                  <>
                    <svg className="animate-spin h-4 w-4 text-white" fill="none" viewBox="0 0 24 24">
                      <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
                      <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z" />
                    </svg>
                    Placing Order...
                  </>
                ) : (
                  'Confirm & Send to Kitchen'
                )}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Item Notes Modal Dialog */}
      {activeItemForNotes && (
        <div className="fixed inset-0 z-40 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl p-5 shadow-2xl w-full max-w-sm border border-slate-100 animate-scale-up">
            <h4 className="font-bold text-slate-800 text-base mb-1">Add Note for:</h4>
            <p className="text-sm font-semibold text-slate-600 truncate mb-4">{activeItemForNotes.name}</p>
            
            <textarea
              className="w-full border border-slate-200 rounded-xl p-3 text-sm focus:outline-none focus:ring-2 focus:ring-tenant-primary min-h-[100px] shadow-inner"
              placeholder="e.g. Sauce on side, no pickles, extra cheese..."
              value={tempNotesText}
              onChange={(e) => setTempNotesText(e.target.value)}
            />

            <div className="flex gap-2.5 mt-4">
              <button
                onClick={() => setActiveItemForNotes(null)}
                className="flex-1 py-2 text-xs font-bold text-slate-600 bg-slate-100 hover:bg-slate-200 rounded-lg transition-all"
              >
                Cancel
              </button>
              <button
                onClick={saveItemNotes}
                className="flex-1 py-2 text-xs font-bold text-white bg-tenant-primary hover:opacity-90 rounded-lg transition-all"
              >
                Save Note
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
