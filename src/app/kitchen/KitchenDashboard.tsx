'use client';

import React, { useState, useEffect } from 'react';
import { createClient } from '@/utils/supabase/client';
import { useRouter } from 'next/navigation';
import { Clock, Play, ChefHat, Check, LogOut, CheckCircle2, XCircle } from 'lucide-react';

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
  created_at: string;
  tables: Table | null;
  order_items: OrderItem[] | null;
}

interface KitchenDashboardProps {
  tenantId: string;
  tenantName: string;
  tenantColor: string;
  initialOrders: Order[];
  email: string;
}

const NEXT_STATUS: Record<string, string> = {
  pending: 'accepted',
  accepted: 'preparing',
  preparing: 'ready'
};

const STATUS_LABELS: Record<string, string> = {
  pending: 'New Order',
  accepted: 'Accepted',
  preparing: 'Preparing'
};

const ACTION_BUTTON_COLOR: Record<string, string> = {
  pending: 'bg-indigo-600 hover:bg-indigo-700 text-white',
  accepted: 'bg-amber-500 hover:bg-amber-600 text-white',
  preparing: 'bg-emerald-600 hover:bg-emerald-700 text-white'
};

const ACTION_BUTTON_LABEL: Record<string, string> = {
  pending: 'Accept Order',
  accepted: 'Start Cooking',
  preparing: 'Finish Cooking'
};

const ACTION_BUTTON_ICON: Record<string, any> = {
  pending: Play,
  accepted: ChefHat,
  preparing: Check
};

export default function KitchenDashboard({
  tenantId,
  tenantName,
  tenantColor,
  initialOrders,
  email
}: KitchenDashboardProps) {
  const router = useRouter();
  const [orders, setOrders] = useState<Order[]>(initialOrders);
  const [rejectingOrderId, setRejectingOrderId] = useState<string | null>(null);
  const [rejectionReason, setRejectionReason] = useState<string>('Item unavailable');
  const [customRejectionReason, setCustomRejectionReason] = useState<string>('');
  const [rejectionError, setRejectionError] = useState<string | null>(null);

  const confirmRejection = async () => {
    if (!rejectingOrderId) return;
    
    let finalReason = rejectionReason;
    if (rejectionReason === 'custom') {
      if (!customRejectionReason.trim()) {
        setRejectionError('Custom reason text is required');
        return;
      }
      finalReason = customRejectionReason.trim();
    }

    const supabase = createClient();
    const { error } = await supabase
      .from('orders')
      .update({ 
        status: 'rejected',
        cancellation_reason: finalReason
      })
      .eq('id', rejectingOrderId);

    if (!error) {
      setRejectingOrderId(null);
      setRejectionReason('Item unavailable');
      setCustomRejectionReason('');
      setRejectionError(null);
      fetchKitchenOrders();
    } else {
      setRejectionError(error.message);
    }
  };

  const fetchKitchenOrders = async () => {
    const supabase = createClient();
    const { data, error } = await supabase
      .from('orders')
      .select('*, tables(name), order_items(*)')
      .eq('tenant_id', tenantId)
      .in('status', ['pending', 'accepted', 'preparing'])
      .order('created_at', { ascending: true });

    if (!error && data) {
      setOrders(data as unknown as Order[]);
    }
  };

  useEffect(() => {
    const supabase = createClient();

    // Subscribe to realtime updates for orders
    const channel = supabase
      .channel('kitchen-orders')
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'orders',
          filter: `tenant_id=eq.${tenantId}`
        },
        () => {
          console.log('Kitchen orders updated. Re-fetching...');
          fetchKitchenOrders();
        }
      )
      .subscribe();

    // Polling fallback to guarantee instant reflection even if WebSockets are delayed
    const pollInterval = setInterval(() => {
      fetchKitchenOrders();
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
      fetchKitchenOrders();
    }
  };

  const handleSignOut = async () => {
    const supabase = createClient();
    await supabase.auth.signOut();
    router.refresh();
    router.push('/admin/login');
  };

  const formatTimePassed = (dateStr: string) => {
    const date = new Date(dateStr);
    const seconds = Math.floor((new Date().getTime() - date.getTime()) / 1000);
    const minutes = Math.floor(seconds / 60);
    return `${minutes}m ago`;
  };

  return (
    <div 
      style={{ '--tenant-primary': tenantColor } as React.CSSProperties}
      className="min-h-screen bg-slate-100 flex flex-col font-sans antialiased"
    >
      {/* Kitchen Header */}
      <header className="bg-white border-b border-slate-200/80 px-6 py-4 flex items-center justify-between shadow-xs shrink-0">
        <div className="flex items-center gap-3">
          <div className="h-4.5 w-4.5 rounded-full bg-red-500 animate-pulse shrink-0" />
          <div>
            <h1 className="font-extrabold text-slate-800 text-lg leading-tight tracking-tight">
              {tenantName} Kitchen
            </h1>
            <span className="text-[10px] text-slate-400 font-bold uppercase tracking-wider">
              Real-time Cooking Queue
            </span>
          </div>
        </div>

        <div className="flex items-center gap-6">
          <div className="hidden md:flex flex-col text-right">
            <span className="text-[9px] text-slate-400 font-bold uppercase">Staff user</span>
            <span className="text-xs font-bold text-slate-600">{email}</span>
          </div>

          <button
            onClick={handleSignOut}
            className="flex items-center gap-1.5 px-3 py-2 text-slate-500 hover:text-red-600 rounded-xl text-xs font-bold hover:bg-red-50 transition-all cursor-pointer"
          >
            <LogOut className="w-4 h-4" />
            <span className="hidden sm:inline">Sign Out</span>
          </button>
        </div>
      </header>

      {/* Grid of Kitchen Tickets */}
      <main className="flex-1 p-6 overflow-y-auto">
        {orders.length === 0 ? (
          <div className="h-full flex flex-col justify-center items-center py-24 text-center">
            <div className="h-16 w-16 bg-white border border-slate-200 rounded-full flex items-center justify-center shadow-xs text-slate-300 mb-4">
              <CheckCircle2 className="w-8 h-8" />
            </div>
            <h2 className="text-lg font-bold text-slate-800">All caught up!</h2>
            <p className="text-sm text-slate-500 mt-1">No pending or active orders in the kitchen.</p>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-6">
            {orders.map(order => {
              const ActionIcon = ACTION_BUTTON_ICON[order.status];

              return (
                <div 
                  key={order.id} 
                  className="bg-white rounded-xl border border-slate-200 p-3 shadow-sm space-y-2 hover:border-slate-300 transition-all flex flex-col"
                >
                  {/* Header: Table name + #OrderNumber on one line left, Status badge right */}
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
                        order.status === 'pending'
                          ? 'bg-amber-100 text-amber-800'
                          : order.status === 'accepted'
                          ? 'bg-indigo-100 text-indigo-800'
                          : 'bg-orange-100 text-orange-800'
                      }`}>
                        {STATUS_LABELS[order.status]}
                      </span>
                    </div>
                  </div>

                  {/* Scrollable Items List for >4 items */}
                  <div className="max-h-32 overflow-y-auto no-scrollbar space-y-1 text-sm text-slate-800 font-medium">
                    {order.order_items?.map(item => (
                      <div key={item.id} className="flex justify-between items-start leading-snug">
                        <span className="truncate pr-1">
                          <span className="font-bold text-slate-900">{item.quantity}x</span> {item.name_snapshot}
                        </span>
                        {item.notes && (
                          <span className="text-[10px] text-red-600 font-semibold italic shrink-0">Note</span>
                        )}
                      </div>
                    ))}
                  </div>

                  {/* Order Note if present */}
                  {order.notes && (
                    <div className="text-[10px] text-amber-800 bg-amber-50 p-1.5 border border-amber-100/60 rounded-md leading-relaxed italic">
                      Note: &ldquo;{order.notes}&rdquo;
                    </div>
                  )}

                  {/* Action button row */}
                  <div className="flex flex-col gap-2 border-t border-slate-100 pt-2 mt-auto">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-semibold text-slate-400 flex items-center gap-1 shrink-0">
                        <Clock className="w-3.5 h-3.5" />
                        {formatTimePassed(order.created_at)}
                      </span>
                    </div>

                    <div className="flex items-center gap-2 w-full">
                      {order.status === 'pending' ? (
                        <>
                          <button
                            onClick={() => handleUpdateStatus(order.id, order.status)}
                            className="flex-1 h-8 rounded-lg bg-indigo-50 border border-indigo-200 hover:bg-indigo-100 text-indigo-700 font-bold text-[11px] flex items-center justify-center gap-1 transition-all cursor-pointer shadow-xs whitespace-nowrap"
                          >
                            <Play className="w-3.5 h-3.5" />
                            <span>Accept</span>
                          </button>
                          <button
                            onClick={() => setRejectingOrderId(order.id)}
                            className="flex-1 h-8 rounded-lg bg-red-50 border border-red-200 hover:bg-red-100 text-red-700 font-bold text-[11px] flex items-center justify-center gap-1 transition-all cursor-pointer shadow-xs whitespace-nowrap"
                          >
                            <XCircle className="w-3.5 h-3.5" />
                            <span>Reject</span>
                          </button>
                        </>
                      ) : (
                        <button
                          onClick={() => handleUpdateStatus(order.id, order.status)}
                          className="flex-1 h-8 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white font-bold text-[11px] flex items-center justify-center gap-1.5 transition-all cursor-pointer shadow-xs whitespace-nowrap"
                        >
                          {ActionIcon && <ActionIcon className="w-3.5 h-3.5" />}
                          <span>{ACTION_BUTTON_LABEL[order.status]}</span>
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </main>

      {/* Rejection Reason Modal */}
      {rejectingOrderId && (
        <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4 z-50 animate-fadeIn">
          <div className="bg-white rounded-3xl border border-slate-200/80 shadow-2xl max-w-md w-full overflow-hidden p-6 space-y-5">
            <div>
              <h3 className="text-lg font-black text-slate-800 flex items-center gap-2">
                <XCircle className="w-5 h-5 text-red-500" />
                <span>Reject Order</span>
              </h3>
              <p className="text-xs text-slate-400 mt-1">
                Please specify a reason for rejecting this order. The customer will see this message.
              </p>
            </div>

            {/* Quick Reasons */}
            <div className="space-y-2">
              <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block">Quick Reasons</span>
              <div className="grid grid-cols-2 gap-2">
                {[
                  { label: 'Item Unavailable', value: 'Item unavailable' },
                  { label: 'Kitchen Too Busy', value: 'Kitchen too busy' }
                ].map((reason) => (
                  <button
                    key={reason.value}
                    type="button"
                    onClick={() => {
                      setRejectionReason(reason.value);
                      setRejectionError(null);
                    }}
                    className={`px-3 py-2.5 rounded-xl border text-xs font-bold text-left transition-all ${
                      rejectionReason === reason.value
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
                    setRejectionReason('custom');
                    setRejectionError(null);
                  }}
                  className={`px-3 py-2.5 rounded-xl border text-xs font-bold text-left transition-all col-span-2 ${
                    rejectionReason === 'custom'
                      ? 'border-red-500 bg-red-50/50 text-red-700'
                      : 'border-slate-200 hover:border-slate-300 text-slate-600'
                  }`}
                >
                  Custom Reason...
                </button>
              </div>
            </div>

            {/* Custom Input */}
            {rejectionReason === 'custom' && (
              <div className="space-y-1.5">
                <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block">Custom Reason Text</span>
                <textarea
                  value={customRejectionReason}
                  onChange={(e) => {
                    setCustomRejectionReason(e.target.value);
                    setRejectionError(null);
                  }}
                  placeholder="e.g. Out of buns, wait time is over 45m..."
                  className="w-full border border-slate-200 rounded-xl p-3 text-xs focus:ring-1 focus:ring-red-500 focus:border-red-500 outline-none min-h-[80px]"
                />
              </div>
            )}

            {rejectionError && (
              <p className="text-xs font-semibold text-red-500 bg-red-50/80 px-3 py-2 rounded-xl border border-red-100">
                {rejectionError}
              </p>
            )}

            {/* Modal Actions */}
            <div className="flex gap-3 pt-2">
              <button
                type="button"
                onClick={() => {
                  setRejectingOrderId(null);
                  setRejectionReason('Item unavailable');
                  setCustomRejectionReason('');
                  setRejectionError(null);
                }}
                className="flex-1 py-2.5 border border-slate-200 hover:bg-slate-50 text-slate-600 rounded-xl font-bold text-xs transition-all"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={confirmRejection}
                className="flex-1 py-2.5 bg-red-600 hover:bg-red-700 text-white rounded-xl font-bold text-xs shadow-sm transition-all"
              >
                Reject Order
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
