'use client';

import React, { useState, useEffect } from 'react';
import { createClient } from '@/utils/supabase/client';
import { formatPrice } from '@/app/order/[qrToken]/OrderDashboard';
import { ArrowRight, Trash2, Clock, Play, ChefHat, Bell, UserCheck, X, Check, XCircle, History, Kanban } from 'lucide-react';

interface OrderItem {
  id: string;
  name_snapshot: string;
  price_snapshot: number;
  quantity: number;
  notes: string | null;
}

interface Table {
  name: string;
}

interface Order {
  id: string;
  order_number?: number | null;
  tenant_id: string;
  table_id: string;
  status: string;
  notes: string | null;
  cancellation_reason: string | null;
  payment_status: string;
  created_at: string;
  tables: Table | null;
  order_items: OrderItem[] | null;
}

interface AdminOrdersBoardProps {
  tenantId: string;
  initialOrders: Order[];
  tenantColor: string;
  currency: string;
}

const COLUMNS = [
  { key: 'pending', label: 'Pending', color: 'bg-amber-50 border-amber-100 text-amber-800 hover:bg-amber-100/50', icon: Clock },
  { key: 'accepted', label: 'Accepted', color: 'bg-indigo-50 border-indigo-100 text-indigo-800 hover:bg-indigo-100/50', icon: Play },
  { key: 'preparing', label: 'Preparing', color: 'bg-orange-50 border-orange-100 text-orange-800 hover:bg-orange-100/50', icon: ChefHat },
  { key: 'ready', label: 'Ready', color: 'bg-emerald-50 border-emerald-100 text-emerald-800 hover:bg-emerald-100/50', icon: Bell },
  { key: 'served', label: 'Served', color: 'bg-slate-50 border-slate-200 text-slate-700 hover:bg-slate-100/50', icon: UserCheck }
];

const NEXT_STATUS: Record<string, string> = {
  pending: 'accepted',
  accepted: 'preparing',
  preparing: 'ready',
  ready: 'served',
  served: 'completed'
};

const NEXT_ACTION_LABEL: Record<string, string> = {
  pending: 'Accept',
  accepted: 'Prepare',
  preparing: 'Ready',
  ready: 'Serve',
  served: 'Complete'
};

export default function AdminOrdersBoard({ tenantId, initialOrders, tenantColor, currency }: AdminOrdersBoardProps) {
  const [orders, setOrders] = useState<Order[]>(initialOrders);
  const [activeTab, setActiveTab] = useState<'live' | 'log'>('live');
  const [cancellingOrderId, setCancellingOrderId] = useState<string | null>(null);
  const [cancellationReason, setCancellationReason] = useState<string>('Guest changed mind');
  const [customCancellationReason, setCustomCancellationReason] = useState<string>('');
  const [cancellationError, setCancellationError] = useState<string | null>(null);

  const fetchOrders = async () => {
    const supabase = createClient();
    const { data, error } = await supabase
      .from('orders')
      .select('*, tables(name), order_items(*)')
      .eq('tenant_id', tenantId)
      .order('created_at', { ascending: false });

    if (!error && data) {
      setOrders(data as unknown as Order[]);
    }
  };

  useEffect(() => {
    const supabase = createClient();

    // Subscribe to realtime updates for this tenant's orders
    const channel = supabase
      .channel('admin-orders-board')
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'orders',
          filter: `tenant_id=eq.${tenantId}`
        },
        () => {
          console.log('Realtime change detected. Refreshing order board...');
          fetchOrders();
        }
      )
      .subscribe();

    // Polling fallback to guarantee instant updates in admin panel
    const pollInterval = setInterval(() => {
      fetchOrders();
    }, 3000);

    return () => {
      supabase.removeChannel(channel);
      clearInterval(pollInterval);
    };
  }, [tenantId]);

  const handleUpdateStatus = async (orderId: string, currentStatus: string) => {
    const next = NEXT_STATUS[currentStatus];
    if (!next) return;

    const supabase = createClient();
    const { error } = await supabase
      .from('orders')
      .update({ status: next })
      .eq('id', orderId);

    if (!error) {
      fetchOrders();
    }
  };

  const handleUpdatePaymentStatus = async (orderId: string, paymentStatus: 'paid' | 'unpaid') => {
    const supabase = createClient();
    const { error } = await supabase
      .from('orders')
      .update({ payment_status: paymentStatus })
      .eq('id', orderId);

    if (!error) {
      fetchOrders();
    }
  };

  const handleCompletePaidOrder = async (orderId: string, currentStatus: string) => {
    const supabase = createClient();
    
    // If not yet marked served in DB (e.g. if paid at ready stage), mark served first
    if (currentStatus === 'ready' || currentStatus === 'accepted' || currentStatus === 'preparing') {
      await supabase
        .from('orders')
        .update({ status: 'served' })
        .eq('id', orderId);
    }

    const { error } = await supabase
      .from('orders')
      .update({ status: 'completed' })
      .eq('id', orderId);

    if (!error) {
      fetchOrders();
    }
  };

  const confirmCancellation = async () => {
    if (!cancellingOrderId) return;

    let finalReason = cancellationReason;
    if (cancellationReason === 'custom') {
      if (!customCancellationReason.trim()) {
        setCancellationError('Custom cancellation reason is required');
        return;
      }
      finalReason = customCancellationReason.trim();
    }

    const supabase = createClient();
    const { error } = await supabase
      .from('orders')
      .update({ 
        status: 'cancelled',
        cancellation_reason: finalReason
      })
      .eq('id', cancellingOrderId);

    if (!error) {
      setCancellingOrderId(null);
      setCancellationReason('Guest changed mind');
      setCustomCancellationReason('');
      setCancellationError(null);
      fetchOrders();
    } else {
      setCancellationError(error.message);
    }
  };

  const getOrdersByColumn = (status: string) => {
    return orders
      .filter(order => order.status === status)
      .sort((a, b) => new Date(a.created_at).getTime() - new Date(b.created_at).getTime());
  };

  const getHistoricalOrders = () => {
    return orders.filter(order => ['completed', 'cancelled', 'rejected'].includes(order.status));
  };

  return (
    <div 
      style={{ '--tenant-primary': tenantColor } as React.CSSProperties} 
      className="space-y-6"
    >
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b border-slate-200 pb-4">
        <div>
          <h1 className="text-2xl font-black text-slate-800 tracking-tight">Orders Manager</h1>
          <p className="text-sm text-slate-500 mt-1">Monitor active order ticket progressions or view historic dining transactions.</p>
        </div>
        
        {/* Tab switcher */}
        <div className="flex bg-slate-100 p-1 rounded-xl self-start md:self-auto border border-slate-200/50">
          <button
            onClick={() => setActiveTab('live')}
            className={`flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs font-bold transition-all cursor-pointer ${
              activeTab === 'live'
                ? 'bg-white text-slate-800 shadow-xs'
                : 'text-slate-500 hover:text-slate-700'
            }`}
          >
            <Kanban className="w-3.5 h-3.5" />
            <span>Live Board</span>
          </button>
          <button
            onClick={() => setActiveTab('log')}
            className={`flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs font-bold transition-all cursor-pointer ${
              activeTab === 'log'
                ? 'bg-white text-slate-800 shadow-xs'
                : 'text-slate-500 hover:text-slate-700'
            }`}
          >
            <History className="w-3.5 h-3.5" />
            <span>Order Log</span>
          </button>
        </div>
      </div>

      {/* Kanban Grid */}
      {activeTab === 'live' && (
        <div className="grid grid-cols-1 lg:grid-cols-5 gap-4 animate-fadeIn">
          {COLUMNS.map(col => {
            const colOrders = getOrdersByColumn(col.key);
            const ColIcon = col.icon;

            return (
              <div 
                key={col.key} 
                className="bg-slate-100/60 border border-slate-200/40 rounded-2xl p-3.5 flex flex-col min-h-[300px] lg:min-h-[500px]"
              >
                {/* Column Header */}
                <div className="flex items-center justify-between pb-3 border-b border-slate-200/60 mb-3 shrink-0">
                  <div className="flex items-center gap-2">
                    <div className={`p-1 rounded-md bg-white border border-slate-200/80 ${col.key === 'pending' ? 'text-amber-500' : 'text-slate-500'}`}>
                      <ColIcon className="w-3.5 h-3.5" />
                    </div>
                    <span className="font-bold text-slate-700 text-sm">{col.label}</span>
                  </div>
                  <span className="bg-slate-200 text-slate-600 px-2 py-0.5 rounded-full text-xs font-bold">
                    {colOrders.length}
                  </span>
                </div>

                {/* Column Tickets */}
                <div className="flex-1 overflow-y-auto space-y-3 max-h-[600px] no-scrollbar">
                  {colOrders.length === 0 ? (
                    <div className="text-center py-8 text-xs font-semibold text-slate-400">
                      Empty
                    </div>
                  ) : (
                    colOrders.map(order => {
                      const orderTotal = (order.order_items || []).reduce(
                        (sum, item) => sum + (item.price_snapshot * item.quantity),
                        0
                      );
                      
                      return (
                        <div 
                          key={order.id} 
                          className="bg-white rounded-xl border border-slate-200 p-3 shadow-sm space-y-2 hover:border-slate-300 transition-all flex flex-col"
                        >
                          {/* Card Header: Table Name + #OrderNumber on one line left, Payment Badge right */}
                          <div className="flex items-center justify-between gap-1 border-b border-slate-100 pb-2">
                            <div className="flex items-baseline min-w-0">
                              <h3 className="text-sm font-bold text-slate-900 truncate">
                                {(() => {
                                  const tblName = Array.isArray(order.tables) ? order.tables[0]?.name : order.tables?.name;
                                  const name = tblName || '?';
                                  return name.toLowerCase().includes('table') ? name : `Table ${name}`;
                                })()}
                              </h3>
                              <span className="text-xs font-medium text-slate-400 ml-1.5 shrink-0">
                                #{order.order_number || order.id.slice(0, 6)}
                              </span>
                            </div>

                            <div className="flex items-center gap-1.5 shrink-0">
                              <span className={`text-[10px] font-bold px-1.5 py-0.5 rounded border-0 shrink-0 uppercase tracking-wider ${
                                order.payment_status === 'paid'
                                  ? 'bg-emerald-100 text-emerald-800'
                                  : 'bg-red-100 text-red-800'
                              }`}>
                                {order.payment_status === 'paid' ? 'Paid' : 'Unpaid'}
                              </span>
                              <button
                                onClick={() => {
                                  setCancellingOrderId(order.id);
                                  setCancellationReason('Guest changed mind');
                                  setCustomCancellationReason('');
                                  setCancellationError(null);
                                }}
                                className="text-slate-300 hover:text-red-500 p-0.5 rounded transition-all cursor-pointer"
                                title="Cancel Order"
                              >
                                <X className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </div>

                          {/* Items List (Scrollable for >4 items) */}
                          <div className="max-h-32 overflow-y-auto no-scrollbar space-y-1 text-sm text-slate-800 font-medium">
                            {order.order_items?.map(item => (
                              <div key={item.id} className="flex justify-between items-start leading-snug">
                                <span className="truncate pr-1">
                                  <span className="font-bold text-slate-900">{item.quantity}x</span> {item.name_snapshot}
                                </span>
                              </div>
                            ))}
                          </div>

                          {/* Order Notes (if present) */}
                          {order.notes && (
                            <div className="text-[10px] text-amber-800 bg-amber-50 p-1.5 border border-amber-100/60 rounded-md leading-relaxed italic">
                              Note: &ldquo;{order.notes}&rdquo;
                            </div>
                          )}

                          {/* Card Footer: Price left, unified button right */}
                          <div className="flex flex-col gap-2 border-t border-slate-100 pt-2 mt-auto">
                            <div className="flex items-center justify-between">
                              <span className="text-base font-black text-slate-900 shrink-0">
                                {formatPrice(orderTotal, currency)}
                              </span>
                              
                              <div className="flex items-center justify-end w-1/2">
                                {order.payment_status === 'unpaid' ? (
                                  <button
                                    onClick={() => handleUpdatePaymentStatus(order.id, 'paid')}
                                    className="w-full h-8 rounded bg-green-600 hover:bg-green-700 text-white font-bold text-[11px] flex items-center justify-center transition-all cursor-pointer shadow-xs whitespace-nowrap"
                                  >
                                    Mark Paid
                                  </button>
                                ) : (
                                  <button
                                    onClick={() => handleCompletePaidOrder(order.id, order.status)}
                                    className="w-full h-8 rounded bg-green-600 hover:bg-green-700 text-white font-bold text-[11px] flex items-center justify-center transition-all cursor-pointer shadow-xs whitespace-nowrap"
                                  >
                                    Complete
                                  </button>
                                )}
                              </div>
                            </div>
                          </div>
                        </div>
                      );
                    })
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Order Log View */}
      {activeTab === 'log' && (
        <div className="bg-white rounded-3xl border border-slate-100 shadow-sm overflow-hidden animate-fadeIn">
          <div className="p-6 border-b border-slate-100 flex items-center justify-between">
            <span className="text-xs font-bold text-slate-400 uppercase tracking-widest">Order History Log</span>
            <span className="bg-indigo-50 text-indigo-750 text-xs font-bold px-3 py-1 rounded-full border border-indigo-100">
              Total Inactive: {getHistoricalOrders().length}
            </span>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs font-semibold text-slate-600 border-collapse">
              <thead>
                <tr className="bg-slate-50 text-slate-400 text-[10px] uppercase tracking-wider border-b border-slate-100">
                  <th className="py-4 px-6">Order ID</th>
                  <th className="py-4 px-6">Table</th>
                  <th className="py-4 px-6">Items</th>
                  <th className="py-4 px-6">Total Amount</th>
                  <th className="py-4 px-6">Payment</th>
                  <th className="py-4 px-6">Status</th>
                  <th className="py-4 px-6">Log Reason</th>
                  <th className="py-4 px-6">Created At</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 font-medium">
                {getHistoricalOrders().length === 0 ? (
                  <tr>
                    <td colSpan={8} className="py-12 px-6 text-center text-slate-400 italic">
                      No historical orders found for this restaurant yet.
                    </td>
                  </tr>
                ) : (
                  getHistoricalOrders().map((order) => {
                    const orderTotal = (order.order_items || []).reduce(
                      (sum, item) => sum + (item.price_snapshot * item.quantity),
                      0
                    );
                    return (
                      <tr key={order.id} className="hover:bg-slate-50/50 transition-colors">
                        <td className="py-4 px-6 font-mono text-[10px] text-slate-400">
                          #{order.id.slice(0, 8)}
                        </td>
                        <td className="py-4 px-6 font-bold text-slate-800">
                          {order.tables?.name || 'Table ?'}
                        </td>
                        <td className="py-4 px-6 max-w-xs truncate">
                          {order.order_items?.map((item) => `${item.quantity}x ${item.name_snapshot}`).join(', ')}
                        </td>
                        <td className="py-4 px-6 font-bold text-slate-800">
                          {formatPrice(orderTotal, currency)}
                        </td>
                        <td className="py-4 px-6">
                          <span className={`px-2.5 py-0.5 rounded text-[10px] font-bold ${
                            order.payment_status === 'paid'
                              ? 'bg-emerald-50 text-emerald-700 border border-emerald-100'
                              : 'bg-red-50 text-red-705 border border-red-100'
                          }`}>
                            {order.payment_status === 'paid' ? 'Paid' : 'Unpaid'}
                          </span>
                        </td>
                        <td className="py-4 px-6">
                          <span className={`px-2.5 py-0.5 rounded text-[10px] font-bold uppercase ${
                            order.status === 'completed'
                              ? 'bg-green-50 text-green-700 border border-green-100'
                              : order.status === 'cancelled'
                              ? 'bg-red-50 text-red-700 border border-red-100'
                              : 'bg-slate-100 text-slate-700 border border-slate-200'
                          }`}>
                            {order.status}
                          </span>
                        </td>
                        <td className="py-4 px-6 text-slate-400 italic max-w-xs truncate">
                          {order.cancellation_reason || '-'}
                        </td>
                        <td className="py-4 px-6 text-slate-400">
                          {new Date(order.created_at).toLocaleString()}
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Cancellation Reason Modal */}
      {cancellingOrderId && (
        <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4 z-50 animate-fadeIn">
          <div className="bg-white rounded-3xl border border-slate-200/80 shadow-2xl max-w-md w-full overflow-hidden p-6 space-y-5">
            <div>
              <h3 className="text-lg font-black text-slate-800 flex items-center gap-2">
                <XCircle className="w-5 h-5 text-red-500" />
                <span>Cancel Order</span>
              </h3>
              <p className="text-xs text-slate-400 mt-1">
                Please specify a reason for cancelling this order. This is a terminal action.
              </p>
            </div>

            {/* Quick Reasons */}
            <div className="space-y-2">
              <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block">Reasons</span>
              <div className="grid grid-cols-2 gap-2">
                {[
                  { label: 'Guest changed mind', value: 'Guest changed mind' },
                  { label: 'Wrong items selected', value: 'Wrong items selected' },
                  { label: 'Table left early', value: 'Table left early' }
                ].map((reason) => (
                  <button
                    key={reason.value}
                    type="button"
                    onClick={() => {
                      setCancellationReason(reason.value);
                      setCancellationError(null);
                    }}
                    className={`px-3 py-2.5 rounded-xl border text-xs font-bold text-left transition-all ${
                      cancellationReason === reason.value
                        ? 'border-red-500 bg-red-50/50 text-red-700'
                        : 'border-slate-200 hover:border-slate-300 text-slate-600'
                    }`}
                  >
                    {reason.label}
                  </button>
                ))}
                <button
                  type="button"
                  onClick={() => {
                    setCancellationReason('custom');
                    setCancellationError(null);
                  }}
                  className={`px-3 py-2.5 rounded-xl border text-xs font-bold text-left transition-all ${
                    cancellationReason === 'custom'
                      ? 'border-red-500 bg-red-50/50 text-red-700'
                      : 'border-slate-200 hover:border-slate-300 text-slate-600'
                  }`}
                >
                  Custom...
                </button>
              </div>
            </div>

            {/* Custom Input */}
            {cancellationReason === 'custom' && (
              <div className="space-y-1.5">
                <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block">Custom Cancellation Reason</span>
                <textarea
                  value={customCancellationReason}
                  onChange={(e) => {
                    setCustomCancellationReason(e.target.value);
                    setCancellationError(null);
                  }}
                  placeholder="e.g. Duplicate ticket, item unavailable..."
                  className="w-full border border-slate-200 rounded-xl p-3 text-xs focus:ring-1 focus:ring-red-500 focus:border-red-500 outline-none min-h-[80px]"
                />
              </div>
            )}

            {cancellationError && (
              <p className="text-xs font-semibold text-red-500 bg-red-50/80 px-3 py-2 rounded-xl border border-red-100">
                {cancellationError}
              </p>
            )}

            {/* Modal Actions */}
            <div className="flex gap-3 pt-2">
              <button
                type="button"
                onClick={() => {
                  setCancellingOrderId(null);
                  setCancellationReason('Guest changed mind');
                  setCustomCancellationReason('');
                  setCancellationError(null);
                }}
                className="flex-1 py-2.5 border border-slate-200 hover:bg-slate-50 text-slate-600 rounded-xl font-bold text-xs transition-all"
              >
                Go Back
              </button>
              <button
                type="button"
                onClick={confirmCancellation}
                className="flex-1 py-2.5 bg-red-600 hover:bg-red-700 text-white rounded-xl font-bold text-xs shadow-sm transition-all"
              >
                Cancel Order
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
