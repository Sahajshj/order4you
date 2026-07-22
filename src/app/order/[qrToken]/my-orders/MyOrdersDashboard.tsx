'use client';

import React, { useState, useEffect } from 'react';
import Link from 'next/link';
import { createClient } from '@/utils/supabase/client';
import { formatPrice } from '@/app/order/[qrToken]/OrderDashboard';
import { ArrowLeft, Bell, Receipt, AlertCircle, ShoppingBag, ChevronRight } from 'lucide-react';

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

interface Order {
  id: string;
  tenant_id: string;
  table_id: string;
  status: string;
  notes: string | null;
  created_at: string;
}

interface OrderItem {
  id: string;
  order_id: string;
  menu_item_id: string;
  name_snapshot: string;
  price_snapshot: number;
  quantity: number;
  notes: string | null;
  menu_items: {
    image_url: string | null;
  } | null;
}

interface MyOrdersDashboardProps {
  tenant: Tenant;
  table: Table;
}

export default function MyOrdersDashboard({ tenant, table }: MyOrdersDashboardProps) {
  const [orders, setOrders] = useState<Order[]>([]);
  const [orderItemsMap, setOrderItemsMap] = useState<Record<string, OrderItem[]>>({});
  const [loading, setLoading] = useState(true);
  const [requestStatus, setRequestStatus] = useState<{ type: 'waiter' | 'bill'; status: 'sending' | 'success' | 'error' | null }>({ type: 'waiter', status: null });

  useEffect(() => {
    // 1. Load active order IDs from localStorage
    const storedIds = JSON.parse(localStorage.getItem('order4you_active_orders') || '[]');

    if (storedIds.length === 0) {
      setLoading(false);
      return;
    }

    const fetchOrdersData = async () => {
      const supabase = createClient(table.qr_token);
      try {
        // 2. Fetch orders, strictly scoping them to the active table.id to prevent cross-table access
        const { data: fetchedOrders, error: ordersErr } = await supabase
          .from('orders')
          .select('*')
          .in('id', storedIds)
          .eq('table_id', table.id)
          .order('created_at', { ascending: false });

        if (ordersErr) throw ordersErr;

        if (!fetchedOrders || fetchedOrders.length === 0) {
          setOrders([]);
          setLoading(false);
          return;
        }

        const validOrderIds = fetchedOrders.map(o => o.id);

        // 3. Fetch order items and join their menu item image_url
        const { data: fetchedItems, error: itemsErr } = await supabase
          .from('order_items')
          .select('*, menu_items(image_url)')
          .in('order_id', validOrderIds);

        if (itemsErr) throw itemsErr;

        // Group items by order ID
        const itemsMap: Record<string, OrderItem[]> = {};
        fetchedItems?.forEach(item => {
          if (!itemsMap[item.order_id]) {
            itemsMap[item.order_id] = [];
          }
          itemsMap[item.order_id].push(item as unknown as OrderItem);
        });

        setOrders(fetchedOrders as Order[]);
        setOrderItemsMap(itemsMap);
      } catch (err) {
        console.error('Error fetching customer orders:', err);
      } finally {
        setLoading(false);
      }
    };

    fetchOrdersData();

    // 4. Initialize realtime subscription for status updates (runs if Realtime allows anonymous subscribes)
    const supabase = createClient(table.qr_token);
    const channel = supabase
      .channel(`table-orders-realtime-${table.id}`)
      .on(
        'postgres_changes',
        {
          event: 'UPDATE',
          schema: 'public',
          table: 'orders',
          filter: `table_id=eq.${table.id}`
        },
        (payload) => {
          const updatedOrder = payload.new as Order;
          setOrders(prev => {
            if (prev.some(o => o.id === updatedOrder.id)) {
              return prev.map(o => o.id === updatedOrder.id ? { ...o, status: updatedOrder.status } : o);
            }
            return prev;
          });
        }
      )
      .subscribe();

    // 5. Polling Fallback (runs every 5 seconds to ensure status updates immediately under RLS WebSocket restrictions)
    const pollInterval = setInterval(async () => {
      try {
        const { data: fetchedOrders } = await supabase
          .from('orders')
          .select('id, status')
          .in('id', storedIds)
          .eq('table_id', table.id);

        if (fetchedOrders && fetchedOrders.length > 0) {
          setOrders(prev => {
            return prev.map(o => {
              const match = fetchedOrders.find(f => f.id === o.id);
              return match ? { ...o, status: match.status } : o;
            });
          });
        }
      } catch (err) {
        console.log('Error polling order statuses:', err);
      }
    }, 5000);

    return () => {
      supabase.removeChannel(channel);
      clearInterval(pollInterval);
    };
  }, [table.id, table.qr_token]);

  const handleServiceRequest = async (type: 'call_waiter' | 'request_bill') => {
    const requestType = type === 'call_waiter' ? 'waiter' : 'bill';
    setRequestStatus({ type: requestType, status: 'sending' });

    const supabase = createClient(table.qr_token);

    try {
      const { error } = await supabase
        .from('service_requests')
        .insert({
          tenant_id: tenant.id,
          table_id: table.id,
          type,
          status: 'pending'
        });

      if (error) throw error;
      
      setRequestStatus({ type: requestType, status: 'success' });
      setTimeout(() => {
        setRequestStatus(prev => prev.status === 'success' ? { ...prev, status: null } : prev);
      }, 4000);
    } catch (err) {
      console.error(err);
      setRequestStatus({ type: requestType, status: 'error' });
    }
  };

  const getStatusBadge = (status: string) => {
    switch (status) {
      case 'pending':
        return <span className="bg-slate-100 text-slate-700 font-bold px-2 py-0.5 rounded-full text-[9px] uppercase tracking-wider">Sent</span>;
      case 'accepted':
        return <span className="bg-indigo-50 text-indigo-700 font-bold px-2 py-0.5 rounded-full text-[9px] uppercase tracking-wider">Accepted</span>;
      case 'preparing':
        return <span className="bg-amber-50 text-amber-700 font-bold px-2 py-0.5 rounded-full text-[9px] uppercase tracking-wider animate-pulse">Cooking</span>;
      case 'ready':
        return <span className="bg-blue-50 text-blue-700 font-bold px-2 py-0.5 rounded-full text-[9px] uppercase tracking-wider">Ready</span>;
      case 'served':
        return <span className="bg-teal-50 text-teal-700 font-bold px-2 py-0.5 rounded-full text-[9px] uppercase tracking-wider">Served</span>;
      case 'completed':
        return <span className="bg-green-50 text-green-700 font-bold px-2 py-0.5 rounded-full text-[9px] uppercase tracking-wider">Completed</span>;
      case 'cancelled':
        return <span className="bg-red-50 text-red-700 font-bold px-2 py-0.5 rounded-full text-[9px] uppercase tracking-wider">Cancelled</span>;
      case 'rejected':
        return <span className="bg-red-50 text-red-700 font-bold px-2 py-0.5 rounded-full text-[9px] uppercase tracking-wider">Rejected</span>;
      default:
        return <span className="bg-slate-100 text-slate-700 font-bold px-2 py-0.5 rounded-full text-[9px] uppercase tracking-wider">{status}</span>;
    }
  };

  const getOrderBill = (orderId: string) => {
    const items = orderItemsMap[orderId] || [];
    const subtotal = items.reduce((sum, item) => sum + (item.price_snapshot * item.quantity), 0);
    const tax = Math.round(subtotal * (tenant.tax_percent / 100));
    const total = subtotal + tax;
    return { subtotal, tax, total };
  };

  const getAggregatedItems = () => {
    const aggregated: Record<string, { name: string; price: number; quantity: number }> = {};
    orders.forEach(order => {
      if (order.status !== 'cancelled' && order.status !== 'rejected') {
        const items = orderItemsMap[order.id] || [];
        items.forEach(item => {
          const key = `${item.name_snapshot}_${item.price_snapshot}`;
          if (!aggregated[key]) {
            aggregated[key] = {
              name: item.name_snapshot,
              price: item.price_snapshot,
              quantity: 0
            };
          }
          aggregated[key].quantity += item.quantity;
        });
      }
    });
    return Object.values(aggregated);
  };

  const getGrandTotal = () => {
    let grandSubtotal = 0;
    orders.forEach(order => {
      if (order.status !== 'cancelled' && order.status !== 'rejected') {
        const { subtotal } = getOrderBill(order.id);
        grandSubtotal += subtotal;
      }
    });
    const grandTax = Math.round(grandSubtotal * (tenant.tax_percent / 100));
    const grandTotal = grandSubtotal + grandTax;
    return { grandSubtotal, grandTax, grandTotal };
  };

  const getOrderSummaryName = (orderId: string) => {
    const items = orderItemsMap[orderId] || [];
    if (items.length === 0) return 'Empty Order';
    const firstItemName = items[0].name_snapshot;
    if (items.length === 1) {
      return items[0].quantity > 1 ? `${items[0].quantity}x ${firstItemName}` : firstItemName;
    }
    const remainingCount = items.slice(1).reduce((sum, item) => sum + item.quantity, 0);
    return `${firstItemName} + ${remainingCount} item${remainingCount > 1 ? 's' : ''}`;
  };

  const getOrderPhoto = (orderId: string) => {
    const items = orderItemsMap[orderId] || [];
    if (items.length === 0) return null;
    return items[0].menu_items?.image_url || null;
  };

  const { grandSubtotal, grandTax, grandTotal } = getGrandTotal();
  const aggregatedItems = getAggregatedItems();

  if (loading) {
    return (
      <div className="min-h-screen bg-slate-50 flex flex-col justify-center items-center font-sans">
        <div className="animate-spin rounded-full h-10 w-10 border-t-2 border-b-2 border-slate-600"></div>
        <p className="text-sm text-slate-500 mt-4">Loading your bill summaries...</p>
      </div>
    );
  }

  return (
    <div 
      style={{ '--tenant-primary': tenant.primary_color } as React.CSSProperties} 
      className="min-h-screen bg-slate-50 flex flex-col font-sans antialiased pb-12"
    >
      {/* Header Banner */}
      <header className="bg-white border-b border-slate-100 px-4 py-4 flex items-center gap-4 shadow-xs sticky top-0 z-10">
        <Link 
          href={`/order/${table.qr_token}`}
          className="p-1.5 hover:bg-slate-100 rounded-xl transition-all text-slate-600"
        >
          <ArrowLeft className="w-5 h-5" />
        </Link>
        <div className="flex items-center gap-3">
          {tenant.logo_url && (
            <img 
              src={tenant.logo_url} 
              alt={tenant.name} 
              className="w-8 h-8 rounded-xl object-cover border border-slate-100" 
            />
          )}
          <div>
            <h1 className="font-bold text-slate-800 text-sm sm:text-base leading-tight">My Orders</h1>
            <span className="text-[10px] font-semibold text-slate-400">
              {tenant.name} &bull; {table.name}
            </span>
          </div>
        </div>
      </header>

      <main className="flex-1 max-w-md w-full mx-auto px-4 py-6 space-y-6">
        {orders.length === 0 ? (
          <div className="bg-white rounded-3xl border border-slate-100 p-8 shadow-sm text-center space-y-4">
            <div className="h-12 w-12 rounded-full bg-slate-100 text-slate-400 flex items-center justify-center mx-auto">
              <ShoppingBag className="w-6 h-6" />
            </div>
            <div>
              <h2 className="text-lg font-bold text-slate-800">No Orders Placed Yet</h2>
              <p className="text-sm text-slate-400 mt-1 max-w-xs mx-auto">
                Once you select items and send them to the kitchen, you can review and track your total bill here.
              </p>
            </div>
            <Link 
              href={`/order/${table.qr_token}`}
              className="inline-flex items-center justify-center px-6 py-2.5 bg-tenant-primary text-white font-extrabold rounded-xl shadow-xs text-xs tracking-wide hover:brightness-105 active:scale-98 transition-all"
            >
              Browse Menu
            </Link>
          </div>
        ) : (
          <>
            {/* Grand Total Summary Card */}
            <div className="bg-white rounded-3xl border border-slate-100 shadow-sm p-6 space-y-4 relative overflow-hidden">
              <div className="absolute top-0 right-0 h-24 w-24 bg-tenant-primary/5 rounded-full -mr-8 -mt-8 -z-10" />
              <div>
                <span className="text-[10px] font-bold text-tenant-primary uppercase tracking-wider">Table Session Bill</span>
                <h2 className="text-2xl font-black text-slate-800 mt-0.5">Grand Total</h2>
              </div>
              
              {/* Aggregated complete item list with quantities and prices */}
              <div className="space-y-2 py-3.5 border-t border-b border-slate-100">
                <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block mb-1.5">Consolidated Bill</span>
                {aggregatedItems.map((item, idx) => (
                  <div key={idx} className="text-xs flex justify-between items-center py-0.5">
                    <div className="pr-4 min-w-0 flex items-center gap-1.5">
                      <span className="font-extrabold text-slate-700 bg-slate-100 px-1.5 py-0.5 rounded text-[10px]">{item.quantity}x</span>{' '}
                      <span className="font-semibold text-slate-600 truncate">{item.name}</span>
                    </div>
                    <span className="font-bold text-slate-800 flex-shrink-0">
                      {formatPrice(item.price * item.quantity, tenant.currency)}
                    </span>
                  </div>
                ))}
              </div>
              
              <div className="text-xs font-semibold text-slate-500 space-y-1.5">
                <div className="flex justify-between">
                  <span>Subtotal</span>
                  <span className="text-slate-700">{formatPrice(grandSubtotal, tenant.currency)}</span>
                </div>
                {tenant.tax_percent > 0 && (
                  <div className="flex justify-between">
                    <span>Tax ({tenant.tax_percent}%)</span>
                    <span className="text-slate-700">{formatPrice(grandTax, tenant.currency)}</span>
                  </div>
                )}
                <div className="flex justify-between text-base font-black text-slate-800 pt-2.5 border-t border-slate-100">
                  <span>Grand Total</span>
                  <span className="text-tenant-primary">{formatPrice(grandTotal, tenant.currency)}</span>
                </div>
              </div>
            </div>

            {/* Individual Orders List */}
            <div className="space-y-3">
              <h3 className="text-[10px] font-bold text-slate-400 uppercase tracking-widest pl-1">Order History</h3>

              {orders.map((order) => {
                const { total } = getOrderBill(order.id);
                const orderName = getOrderSummaryName(order.id);
                const orderPhoto = getOrderPhoto(order.id);

                return (
                  <Link 
                    key={order.id} 
                    href={`/order/status/${order.id}`}
                    className="bg-white rounded-2xl border border-slate-100 shadow-xs flex items-center p-3.5 gap-3 hover:bg-slate-50/50 hover:border-slate-200 transition-all duration-150 group active:scale-99 select-none"
                  >
                    {/* Thumbnail Image */}
                    <div className="w-14 h-14 rounded-xl bg-slate-50 border border-slate-100 overflow-hidden flex-shrink-0 flex items-center justify-center shadow-2xs">
                      {orderPhoto ? (
                        <img src={orderPhoto} alt={orderName} className="w-full h-full object-cover" />
                      ) : (
                        <ShoppingBag className="w-5 h-5 text-slate-300" />
                      )}
                    </div>

                    {/* Order Details (Thumbnail Name + Time + Total) */}
                    <div className="flex-1 min-w-0 space-y-0.5">
                      <h4 className="font-extrabold text-slate-800 text-sm truncate leading-tight group-hover:text-tenant-primary transition-colors">
                        {orderName}
                      </h4>
                      <div className="text-[10px] text-slate-400 font-semibold flex items-center gap-1.5">
                        <span>{new Date(order.created_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</span>
                        <span>&bull;</span>
                        <span className="text-slate-500 font-bold">{formatPrice(total, tenant.currency)}</span>
                      </div>
                    </div>

                    {/* Status Badge + Arrow */}
                    <div className="flex items-center gap-2 flex-shrink-0">
                      {getStatusBadge(order.status)}
                      <ChevronRight className="w-4 h-4 text-slate-300 group-hover:text-slate-400 transition-colors" />
                    </div>
                  </Link>
                );
              })}
            </div>

            {/* Assistance Section */}
            <div className="bg-white rounded-3xl border border-slate-100 shadow-sm p-5 space-y-3">
              <h3 className="text-xs font-bold text-slate-600 uppercase tracking-wider mb-2 text-center">Table Assistance</h3>
              
              <div className="grid grid-cols-2 gap-3">
                <button
                  onClick={() => handleServiceRequest('call_waiter')}
                  disabled={requestStatus.status === 'sending'}
                  className="flex flex-col items-center justify-center p-4 border border-slate-200 hover:border-tenant-primary/30 hover:bg-slate-50/50 rounded-2xl transition-all group active:scale-98"
                >
                  <div className="h-10 w-10 rounded-full bg-indigo-50 text-indigo-600 flex items-center justify-center group-hover:scale-105 transition-transform">
                    <Bell className="w-5 h-5" />
                  </div>
                  <span className="text-xs font-bold text-slate-700 mt-2">Call Waiter</span>
                </button>

                <button
                  onClick={() => handleServiceRequest('request_bill')}
                  disabled={requestStatus.status === 'sending'}
                  className="flex flex-col items-center justify-center p-4 border border-slate-200 hover:border-tenant-primary/30 hover:bg-slate-50/50 rounded-2xl transition-all group active:scale-98"
                >
                  <div className="h-10 w-10 rounded-full bg-emerald-50 text-emerald-600 flex items-center justify-center group-hover:scale-105 transition-transform">
                    <Receipt className="w-5 h-5" />
                  </div>
                  <span className="text-xs font-bold text-slate-700 mt-2">Request Bill</span>
                </button>
              </div>

              {requestStatus.status === 'sending' && (
                <div className="p-2.5 bg-slate-50 border border-slate-100 text-slate-600 rounded-xl text-xs text-center flex items-center justify-center gap-2">
                  <svg className="animate-spin h-4 w-4 text-tenant-primary" fill="none" viewBox="0 0 24 24">
                    <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
                    <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z" />
                  </svg>
                  Sending request...
                </div>
              )}

              {requestStatus.status === 'success' && (
                <div className="p-2.5 bg-green-50 border border-green-100 text-green-700 rounded-xl text-xs text-center font-semibold">
                  {requestStatus.type === 'waiter' 
                    ? 'Waiter has been called! A staff member will be with you shortly.'
                    : 'Bill requested! Staff has been notified.'
                  }
                </div>
              )}

              {requestStatus.status === 'error' && (
                <div className="p-2.5 bg-red-50 border border-red-100 text-red-700 rounded-xl text-xs text-center flex items-center justify-center gap-1.5 font-medium">
                  <AlertCircle className="w-4 h-4 flex-shrink-0" />
                  <span>Failed to send request. Please ask waiter directly.</span>
                </div>
              )}
            </div>

            {/* Back to Menu footer button */}
            <div className="pt-2 text-center">
              <Link 
                href={`/order/${table.qr_token}`}
                className="text-xs font-bold text-slate-500 hover:text-slate-700 inline-flex items-center gap-1 px-4 py-2 rounded-xl hover:bg-slate-100 transition-all"
              >
                <span>Back to Restaurant Menu</span>
              </Link>
            </div>
          </>
        )}
      </main>
    </div>
  );
}
