'use client';

import React, { useState, useEffect } from 'react';
import { createClient } from '@/utils/supabase/client';
import { Bell, Receipt, Check, BellRing, ClipboardCheck, Clock } from 'lucide-react';

interface Table {
  name: string;
}

interface ServiceRequest {
  id: string;
  tenant_id: string;
  table_id: string;
  type: 'call_waiter' | 'request_bill';
  status: 'pending' | 'acknowledged' | 'completed';
  created_at: string;
  tables: Table | null;
}

interface AdminRequestsManagerProps {
  tenantId: string;
  initialRequests: ServiceRequest[];
  tenantColor: string;
}

export default function AdminRequestsManager({ tenantId, initialRequests, tenantColor }: AdminRequestsManagerProps) {
  const [requests, setRequests] = useState<ServiceRequest[]>(initialRequests);

  const fetchRequests = async () => {
    const supabase = createClient();
    const { data, error } = await supabase
      .from('service_requests')
      .select('*, tables(name)')
      .eq('tenant_id', tenantId)
      .in('status', ['pending', 'acknowledged'])
      .order('created_at', { ascending: false });

    if (!error && data) {
      setRequests(data as unknown as ServiceRequest[]);
    }
  };

  useEffect(() => {
    const supabase = createClient();

    // Subscribe to realtime changes in service requests
    const channel = supabase
      .channel('admin-requests-board')
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'service_requests',
          filter: `tenant_id=eq.${tenantId}`
        },
        () => {
          console.log('Service requests changed. Re-fetching...');
          fetchRequests();
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [tenantId]);

  const handleUpdateStatus = async (requestId: string, newStatus: 'acknowledged' | 'completed') => {
    const supabase = createClient();
    const { error } = await supabase
      .from('service_requests')
      .update({ status: newStatus })
      .eq('id', requestId);

    if (!error) {
      fetchRequests();
    }
  };

  const formatTimeAgo = (dateStr: string) => {
    const date = new Date(dateStr);
    const seconds = Math.floor((new Date().getTime() - date.getTime()) / 1000);
    if (seconds < 60) return 'just now';
    const minutes = Math.floor(seconds / 60);
    if (minutes < 60) return `${minutes}m ago`;
    const hours = Math.floor(minutes / 60);
    return `${hours}h ago`;
  };

  return (
    <div 
      style={{ '--tenant-primary': tenantColor } as React.CSSProperties} 
      className="space-y-6"
    >
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-extrabold text-slate-800 tracking-tight">Service Requests</h1>
          <p className="text-sm text-slate-500 mt-1">Real-time alerts for customer requests from dining tables.</p>
        </div>
        <div className="flex items-center gap-1.5 text-xs font-bold text-slate-400 bg-slate-100 border border-slate-200/50 px-3 py-1.5 rounded-xl">
          <span className="h-2 w-2 rounded-full bg-emerald-500 animate-ping" />
          <span>Live Listening</span>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {/* Pending Requests Column */}
        <div className="bg-white border border-slate-100 rounded-3xl p-5 shadow-xs space-y-4">
          <div className="flex items-center gap-2 pb-3.5 border-b border-slate-100">
            <div className="p-1.5 rounded-lg bg-amber-50 text-amber-600 border border-amber-100/50">
              <BellRing className="w-4 h-4" />
            </div>
            <h2 className="font-extrabold text-slate-800 text-sm">Incoming Requests</h2>
            <span className="bg-amber-100 text-amber-800 px-2 py-0.5 rounded-full text-xs font-bold ml-auto">
              {requests.filter(r => r.status === 'pending').length}
            </span>
          </div>

          <div className="space-y-3 max-h-[500px] overflow-y-auto no-scrollbar">
            {requests.filter(r => r.status === 'pending').length === 0 ? (
              <div className="text-center py-12 text-slate-400 text-xs font-bold">
                No new requests.
              </div>
            ) : (
              requests
                .filter(r => r.status === 'pending')
                .map(req => (
                  <div 
                    key={req.id} 
                    className="p-4 rounded-2xl border border-slate-200/60 bg-slate-50/50 hover:bg-slate-50 transition-all flex items-center justify-between gap-3"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <div className={`p-2 rounded-xl shrink-0 ${
                        req.type === 'call_waiter' ? 'bg-indigo-100 text-indigo-700' : 'bg-emerald-100 text-emerald-700'
                      }`}>
                        {req.type === 'call_waiter' ? <Bell className="w-4 h-4" /> : <Receipt className="w-4 h-4" />}
                      </div>
                      <div className="min-w-0">
                        <span className="font-extrabold text-slate-800 text-sm block">
                          {req.tables?.name || 'Table ?'}
                        </span>
                        <span className="text-[10px] text-slate-400 font-bold block mt-0.5 uppercase tracking-wide">
                          {req.type === 'call_waiter' ? 'Waiter Called' : 'Bill Requested'}
                        </span>
                      </div>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      <span className="text-[10px] font-semibold text-slate-400 flex items-center gap-1">
                        <Clock className="w-3 h-3" />
                        {formatTimeAgo(req.created_at)}
                      </span>
                      <button
                        onClick={() => handleUpdateStatus(req.id, 'acknowledged')}
                        className="bg-tenant-primary text-white text-[11px] font-bold py-1.5 px-3 rounded-lg hover:opacity-90 active:scale-95 transition-all cursor-pointer"
                      >
                        Acknowledge
                      </button>
                    </div>
                  </div>
                ))
            )}
          </div>
        </div>

        {/* Acknowledged / In Progress Requests Column */}
        <div className="bg-white border border-slate-100 rounded-3xl p-5 shadow-xs space-y-4">
          <div className="flex items-center gap-2 pb-3.5 border-b border-slate-100">
            <div className="p-1.5 rounded-lg bg-indigo-50 text-indigo-600 border border-indigo-100/50">
              <ClipboardCheck className="w-4 h-4" />
            </div>
            <h2 className="font-extrabold text-slate-800 text-sm">Acknowledged (In Progress)</h2>
            <span className="bg-indigo-100 text-indigo-800 px-2 py-0.5 rounded-full text-xs font-bold ml-auto">
              {requests.filter(r => r.status === 'acknowledged').length}
            </span>
          </div>

          <div className="space-y-3 max-h-[500px] overflow-y-auto no-scrollbar">
            {requests.filter(r => r.status === 'acknowledged').length === 0 ? (
              <div className="text-center py-12 text-slate-400 text-xs font-bold">
                No active requests in progress.
              </div>
            ) : (
              requests
                .filter(r => r.status === 'acknowledged')
                .map(req => (
                  <div 
                    key={req.id} 
                    className="p-4 rounded-2xl border border-slate-200/60 bg-white hover:border-slate-300 transition-all flex items-center justify-between gap-3"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <div className={`p-2 rounded-xl shrink-0 opacity-70 ${
                        req.type === 'call_waiter' ? 'bg-indigo-100 text-indigo-700' : 'bg-emerald-100 text-emerald-700'
                      }`}>
                        {req.type === 'call_waiter' ? <Bell className="w-4 h-4" /> : <Receipt className="w-4 h-4" />}
                      </div>
                      <div className="min-w-0">
                        <span className="font-extrabold text-slate-800 text-sm block">
                          {req.tables?.name || 'Table ?'}
                        </span>
                        <span className="text-[10px] text-slate-400 font-bold block mt-0.5 uppercase tracking-wide">
                          {req.type === 'call_waiter' ? 'Waiter Called' : 'Bill Requested'}
                        </span>
                      </div>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      <span className="text-[10px] font-semibold text-slate-400 flex items-center gap-1">
                        <Clock className="w-3 h-3" />
                        {formatTimeAgo(req.created_at)}
                      </span>
                      <button
                        onClick={() => handleUpdateStatus(req.id, 'completed')}
                        className="bg-emerald-600 text-white text-[11px] font-bold py-1.5 px-3 rounded-lg hover:opacity-90 active:scale-95 transition-all flex items-center gap-0.5 cursor-pointer"
                      >
                        <Check className="w-3.5 h-3.5" />
                        <span>Complete</span>
                      </button>
                    </div>
                  </div>
                ))
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
