'use client';

import React, { useState, useEffect } from 'react';
import Link from 'next/link';
import { createClient } from '@/utils/supabase/client';
import { formatPrice } from '@/app/order/[qrToken]/OrderDashboard';
import { Clock, Bell, Receipt, CheckCircle, ChefHat, Play, UserCheck, CheckCircle2, XCircle, AlertCircle, Plus, ClipboardList } from 'lucide-react';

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
  qr_token: string;
}

interface Order {
  id: string;
  tenant_id: string;
  table_id: string;
  status: string;
  notes: string | null;
  cancellation_reason?: string | null;
  created_at: string;
}

interface OrderItem {
  id: string;
  name_snapshot: string;
  price_snapshot: number;
  quantity: number;
  notes: string | null;
}

interface StatusDashboardProps {
  initialOrder: Order;
  items: OrderItem[];
  tenant: Tenant;
  table: Table;
}

const STATUS_STEPS = [
  { key: 'pending', label: 'Order Sent', description: 'Sent to kitchen', icon: Clock },
  { key: 'accepted', label: 'Accepted', description: 'Confirmed by kitchen', icon: Play },
  { key: 'preparing', label: 'Preparing', description: 'Chef is cooking', icon: ChefHat },
  { key: 'ready', label: 'Ready', description: 'Ready to serve', icon: Bell },
  { key: 'served', label: 'Served', description: 'Brought to table', icon: UserCheck },
  { key: 'completed', label: 'Completed', description: 'Thank you!', icon: CheckCircle2 }
];

export default function StatusDashboard({ initialOrder, items, tenant, table }: StatusDashboardProps) {
  const [order, setOrder] = useState<Order>(initialOrder);
  const [requestStatus, setRequestStatus] = useState<{ type: 'waiter' | 'bill'; status: 'sending' | 'success' | 'error' | null }>({ type: 'waiter', status: null });

  useEffect(() => {
    const supabase = createClient(table.qr_token);

    // Subscribe to realtime status changes for this specific order
    const channel = supabase
      .channel(`order-status-${order.id}`)
      .on(
        'postgres_changes',
        {
          event: 'UPDATE',
          schema: 'public',
          table: 'orders',
          filter: `id=eq.${order.id}`
        },
        (payload) => {
          console.log('Order status updated via Realtime:', payload.new);
          setOrder(payload.new as Order);
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [order.id, table.qr_token]);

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
      // Reset success status message after 4 seconds
      setTimeout(() => {
        setRequestStatus(prev => prev.status === 'success' ? { ...prev, status: null } : prev);
      }, 4000);
    } catch (err) {
      console.error(err);
      setRequestStatus({ type: requestType, status: 'error' });
    }
  };

  const getStepIndex = (status: string) => {
    return STATUS_STEPS.findIndex(step => step.key === status);
  };

  const currentStepIndex = getStepIndex(order.status);
  
  const subtotalCents = items.reduce((sum, item) => sum + (item.price_snapshot * item.quantity), 0);
  const taxCents = Math.round(subtotalCents * (tenant.tax_percent / 100));
  const totalCents = subtotalCents + taxCents;

  return (
    <div 
      style={{ '--tenant-primary': tenant.primary_color } as React.CSSProperties} 
      className="min-h-screen bg-slate-50 flex flex-col font-sans antialiased pb-12"
    >
      {/* Header Banner */}
      <header className="bg-white border-b border-slate-100 px-4 py-4 flex items-center justify-between shadow-xs sticky top-0 z-10">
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
      </header>

      <main className="flex-1 max-w-md w-full mx-auto px-4 py-6 space-y-6">
        {/* Status Card Banner */}
        <div className="bg-white rounded-3xl border border-slate-100 shadow-sm p-6 text-center">
          {order.status === 'cancelled' ? (
            <div className="flex flex-col items-center">
              <div className="h-12 w-12 rounded-full bg-red-50 text-red-500 flex items-center justify-center mb-3">
                <XCircle className="w-6 h-6" />
              </div>
              <h2 className="text-xl font-black text-slate-800">Order Cancelled</h2>
              <p className="text-sm text-slate-500 mt-1">This order was cancelled by the restaurant.</p>
              {order.cancellation_reason && (
                <p className="text-xs font-bold text-red-750 bg-red-50 border border-red-100 rounded-xl px-4 py-2 mt-3 italic">
                  Reason: &ldquo;{order.cancellation_reason}&rdquo;
                </p>
              )}
            </div>
          ) : order.status === 'rejected' ? (
            <div className="flex flex-col items-center">
              <div className="h-12 w-12 rounded-full bg-slate-100 text-slate-500 flex items-center justify-center mb-3">
                <XCircle className="w-6 h-6" />
              </div>
              <h2 className="text-xl font-black text-slate-800">Order Rejected</h2>
              <p className="text-sm text-slate-500 mt-1">The kitchen was unable to accept this order.</p>
              {order.cancellation_reason && (
                <p className="text-xs font-bold text-slate-655 bg-slate-50 border border-slate-200 rounded-xl px-4 py-2 mt-3 italic">
                  Reason: &ldquo;{order.cancellation_reason}&rdquo;
                </p>
              )}
            </div>
          ) : order.status === 'completed' ? (
            <div className="flex flex-col items-center">
              <div className="h-12 w-12 rounded-full bg-green-50 text-green-500 flex items-center justify-center mb-3">
                <CheckCircle className="w-6 h-6" />
              </div>
              <h2 className="text-xl font-bold text-slate-800">Order Completed</h2>
              <p className="text-sm text-slate-500 mt-1">Thank you for dining with us!</p>
            </div>
          ) : (
            <div className="flex flex-col items-center">
              <div className="h-12 w-12 rounded-full bg-tenant-primary/10 text-tenant-primary flex items-center justify-center mb-3 animate-pulse">
                {React.createElement(STATUS_STEPS[Math.max(0, currentStepIndex)].icon, { className: 'w-6 h-6' })}
              </div>
              <h2 className="text-xl font-extrabold text-slate-800">
                Status: {STATUS_STEPS[Math.max(0, currentStepIndex)].label}
              </h2>
              <p className="text-sm text-slate-500 mt-1">
                {STATUS_STEPS[Math.max(0, currentStepIndex)].description}
              </p>
            </div>
          )}
        </div>

        {/* Continue Ordering & View All Orders Actions */}
        <div className="px-1 space-y-2">
          <Link 
            href={`/order/${table.qr_token}`}
            className="w-full flex items-center justify-center gap-2 px-5 py-3.5 bg-tenant-primary text-white font-extrabold rounded-2xl shadow-xs hover:opacity-95 active:scale-98 transition-all text-sm tracking-wide"
          >
            <Plus className="w-4 h-4 stroke-[3]" />
            <span>Continue Ordering / Add Items</span>
          </Link>

          <Link 
            href={`/order/${table.qr_token}/my-orders`}
            className="w-full flex items-center justify-center gap-2 px-5 py-2.5 bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold rounded-2xl text-xs transition-all active:scale-98 border border-slate-200/50"
          >
            <ClipboardList className="w-3.5 h-3.5 text-slate-500" />
            <span>View All My Orders & Bill</span>
          </Link>
        </div>

        {/* Live Timeline */}
        {order.status !== 'cancelled' && order.status !== 'rejected' && (
          <div className="bg-white rounded-3xl border border-slate-100 shadow-sm p-6">
            <h3 className="text-sm font-bold text-slate-700 uppercase tracking-wider mb-5">Live Timeline</h3>
            <div className="relative pl-6 space-y-6 before:absolute before:left-2 before:top-2 before:bottom-2 before:w-0.5 before:bg-slate-100">
              {STATUS_STEPS.map((step, idx) => {
                const isCompleted = currentStepIndex >= idx;
                const isCurrent = currentStepIndex === idx;
                const StepIcon = step.icon;

                return (
                  <div key={step.key} className="relative flex gap-4 items-start">
                    {/* Circle timeline dot */}
                    <div 
                      className={`absolute -left-[23px] top-1.5 w-[14px] h-[14px] rounded-full border-2 transition-all-custom ${
                        isCompleted
                          ? 'bg-tenant-primary border-tenant-primary scale-110'
                          : 'bg-white border-slate-200'
                      }`}
                    />
                    
                    <div className={`p-2 rounded-lg transition-all ${
                      isCurrent 
                        ? 'bg-tenant-primary/10 text-tenant-primary' 
                        : isCompleted 
                        ? 'bg-slate-50 text-tenant-primary/70' 
                        : 'bg-slate-50/50 text-slate-300'
                    }`}>
                      <StepIcon className="w-4 h-4" />
                    </div>

                    <div>
                      <h4 className={`text-sm font-bold leading-tight ${
                        isCurrent ? 'text-slate-800' : isCompleted ? 'text-slate-700' : 'text-slate-400'
                      }`}>
                        {step.label}
                      </h4>
                      <p className={`text-xs mt-0.5 ${
                        isCurrent ? 'text-slate-500' : isCompleted ? 'text-slate-400' : 'text-slate-300'
                      }`}>
                        {step.description}
                      </p>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* Order Receipt summary */}
        <div className="bg-white rounded-3xl border border-slate-100 shadow-sm p-6 space-y-4">
          <div className="flex justify-between items-center pb-3 border-b border-slate-100">
            <h3 className="text-sm font-bold text-slate-800">Order Summary</h3>
            <span className="text-xs text-slate-400 font-semibold uppercase">ID: #{order.id.slice(0, 8)}</span>
          </div>

          <div className="space-y-3">
            {items.map(item => (
              <div key={item.id} className="text-xs flex justify-between">
                <div className="min-w-0 pr-4">
                  <span className="font-bold text-slate-700">{item.quantity}x</span>{' '}
                  <span className="font-medium text-slate-600">{item.name_snapshot}</span>
                  {item.notes && (
                    <p className="text-[10px] text-slate-400 italic mt-0.5">Note: {item.notes}</p>
                  )}
                </div>
                <span className="font-bold text-slate-800 flex-shrink-0">
                  {formatPrice(item.price_snapshot * item.quantity, tenant.currency)}
                </span>
              </div>
            ))}
          </div>

          <div className="pt-3 border-t border-slate-100 text-xs font-semibold text-slate-500 space-y-1">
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
            <div className="flex justify-between text-sm font-bold text-slate-800 pt-2 border-t border-slate-100">
              <span>Total</span>
              <span className="text-tenant-primary">{formatPrice(totalCents, tenant.currency)}</span>
            </div>
          </div>

          {order.notes && (
            <div className="bg-slate-50 p-3 rounded-xl border border-slate-100 text-xs text-slate-600">
              <span className="font-bold block mb-0.5">Kitchen note:</span>
              &ldquo;{order.notes}&rdquo;
            </div>
          )}
        </div>

        {/* Call Waiter & Request Bill Buttons */}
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
              Sending request to staff...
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
      </main>
    </div>
  );
}
