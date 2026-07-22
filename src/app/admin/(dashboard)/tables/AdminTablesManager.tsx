'use client';

import React, { useState, useEffect, useRef } from 'react';
import { createClient } from '@/utils/supabase/client';
import QRCode from 'qrcode';
import { Plus, RefreshCw, Trash2, Download, QrCode, Users, CheckCircle2, AlertCircle } from 'lucide-react';
import { formatPrice } from '@/app/order/[qrToken]/OrderDashboard';

interface Table {
  id: string;
  name: string;
  qr_token: string;
  tenant_id: string;
}

interface AdminTablesManagerProps {
  tenantId: string;
  initialTables: Table[];
  tenantColor: string;
  currency: string;
}

function TableQrCodeCanvas({ url }: { url: string }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    if (canvasRef.current) {
      QRCode.toCanvas(canvasRef.current, url, {
        width: 140,
        margin: 2,
        color: {
          dark: '#0f172a', // slate-900
          light: '#ffffff'
        }
      }, (err) => {
        if (err) console.error('Error generating QR Canvas:', err);
      });
    }
  }, [url]);

  const handleDownload = () => {
    if (!canvasRef.current) return;
    const link = document.createElement('a');
    link.download = 'table-qrcode.png';
    link.href = canvasRef.current.toDataURL();
    link.click();
  };

  return (
    <div className="flex flex-col items-center gap-2">
      <canvas ref={canvasRef} className="rounded-lg border border-slate-100 shadow-inner" />
      <button
        onClick={handleDownload}
        className="text-[10px] font-bold text-slate-500 hover:text-slate-800 flex items-center gap-1 mt-0.5 cursor-pointer"
      >
        <Download className="w-3 h-3" />
        <span>Download PNG</span>
      </button>
    </div>
  );
}

export default function AdminTablesManager({ tenantId, initialTables, tenantColor, currency }: AdminTablesManagerProps) {
  const [tables, setTables] = useState<Table[]>(initialTables);
  const [activeSessions, setActiveSessions] = useState<any[]>([]);
  const [newTableName, setNewTableName] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [origin, setOrigin] = useState('');

  // Read origin on client mount and set up real-time sync
  useEffect(() => {
    if (typeof window !== 'undefined') {
      setOrigin(window.location.origin);
    }
  }, []);

  const refetchTablesAndSessions = async () => {
    const supabase = createClient();
    
    // Fetch tables
    const { data: tablesData } = await supabase
      .from('tables')
      .select('*')
      .eq('tenant_id', tenantId)
      .order('name', { ascending: true });

    if (tablesData) setTables(tablesData);

    // Fetch active dining sessions with their orders and items
    const { data: sessionsData } = await supabase
      .from('dining_sessions')
      .select('*, orders(*, order_items(*))')
      .eq('tenant_id', tenantId)
      .eq('status', 'active');

    if (sessionsData) {
      setActiveSessions(sessionsData);
    } else {
      setActiveSessions([]);
    }
  };

  useEffect(() => {
    refetchTablesAndSessions();

    const supabase = createClient();

    // Subscribe to all changes related to tables, dining_sessions, and orders
    const channel = supabase
      .channel('admin-tables-sessions')
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'tables', filter: `tenant_id=eq.${tenantId}` },
        () => refetchTablesAndSessions()
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'dining_sessions', filter: `tenant_id=eq.${tenantId}` },
        () => refetchTablesAndSessions()
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'orders', filter: `tenant_id=eq.${tenantId}` },
        () => refetchTablesAndSessions()
      )
      .subscribe();

    // Polling fallback to guarantee instant reflection of new session orders
    const pollInterval = setInterval(() => {
      refetchTablesAndSessions();
    }, 3000);

    return () => {
      supabase.removeChannel(channel);
      clearInterval(pollInterval);
    };
  }, [tenantId]);

  const handleAddTable = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTableName.trim()) return;

    setIsLoading(true);
    setErrorMsg(null);
    const supabase = createClient();

    try {
      const { error } = await supabase
        .from('tables')
        .insert({
          tenant_id: tenantId,
          name: newTableName,
        });

      if (error) throw error;
      setNewTableName('');
      await refetchTablesAndSessions();
    } catch (err: any) {
      setErrorMsg(err.message || 'Failed to add table');
    } finally {
      setIsLoading(false);
    }
  };

  const handleRegenerateToken = async (tableId: string) => {
    if (!confirm('Are you sure you want to regenerate this QR token? The old QR code link will immediately stop working!')) return;

    setIsLoading(true);
    setErrorMsg(null);
    const supabase = createClient();

    try {
      const { error } = await supabase
        .from('tables')
        .update({ qr_token: crypto.randomUUID() })
        .eq('id', tableId);

      if (error) throw error;
      await refetchTablesAndSessions();
    } catch (err: any) {
      setErrorMsg(err.message || 'Failed to regenerate token');
    } finally {
      setIsLoading(false);
    }
  };

  const handleDeleteTable = async (tableId: string) => {
    if (!confirm('Are you sure you want to delete this table? Customers won\'t be able to scan or place orders.')) return;

    setIsLoading(true);
    setErrorMsg(null);
    const supabase = createClient();

    try {
      const { error } = await supabase
        .from('tables')
        .delete()
        .eq('id', tableId);

      if (error) throw error;
      await refetchTablesAndSessions();
    } catch (err: any) {
      setErrorMsg(err.message || 'Failed to delete table');
    } finally {
      setIsLoading(false);
    }
  };

  const handleCloseSession = async (sessionId: string) => {
    if (!confirm('Are you sure you want to close this table? This resets the running bill for the next customer.')) return;
    setIsLoading(true);
    setErrorMsg(null);
    const supabase = createClient();

    try {
      const { error } = await supabase
        .from('dining_sessions')
        .update({ 
          status: 'closed',
          closed_at: new Date().toISOString()
        })
        .eq('id', sessionId);

      if (error) throw error;
      await refetchTablesAndSessions();
    } catch (err: any) {
      setErrorMsg(err.message || 'Failed to close table session');
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div 
      style={{ '--tenant-primary': tenantColor } as React.CSSProperties} 
      className="space-y-6"
    >
      <div>
        <h1 className="text-2xl font-extrabold text-slate-800 tracking-tight">Tables & QR Codes</h1>
        <p className="text-sm text-slate-500 mt-1">Create tables and manage unique QR links for customers to order directly.</p>
      </div>

      {errorMsg && (
        <div className="p-3.5 bg-red-50 border border-red-100 text-red-700 rounded-xl text-sm">
          {errorMsg}
        </div>
      )}

      {/* New Table Form */}
      <form onSubmit={handleAddTable} className="bg-white p-5 rounded-2xl border border-slate-200/50 shadow-xs flex gap-3 max-w-md">
        <input
          type="text"
          placeholder="e.g. Table 3, Patio 1"
          value={newTableName}
          onChange={(e) => setNewTableName(e.target.value)}
          className="flex-1 px-3.5 py-2 border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-tenant-primary text-sm bg-slate-50 shadow-inner"
          required
        />
        <button
          type="submit"
          disabled={isLoading}
          className="bg-tenant-primary text-white text-xs font-bold px-4 py-2.5 rounded-xl hover:opacity-90 active:scale-98 transition-all shrink-0 cursor-pointer"
        >
          Add Table
        </button>
      </form>

      {/* Tables List */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        {tables.length === 0 ? (
          <div className="md:col-span-2 bg-white p-8 border border-slate-100 rounded-3xl shadow-sm text-center text-slate-500 text-sm">
            No tables set up yet.
          </div>
        ) : (
          tables.map(table => {
            const tableOrderUrl = origin ? `${origin}/order/${table.qr_token}` : '';
            const session = activeSessions.find(s => s.table_id === table.id);
            const isOccupied = !!session;
            const sessionOrders = session ? (session.orders || []) : [];
            const validOrders = sessionOrders.filter((o: any) => o.status !== 'cancelled' && o.status !== 'rejected');
            const runningTotal = validOrders.reduce((sum: number, order: any) => {
              const orderTotal = (order.order_items || []).reduce(
                (oSum: number, item: any) => oSum + (item.price_snapshot * item.quantity),
                0
              );
              return sum + orderTotal;
            }, 0);
            const canCloseSession = isOccupied && (
              validOrders.length === 0 || 
              validOrders.every((o: any) => o.status === 'completed' && o.payment_status === 'paid')
            );

            return (
              <div 
                key={table.id} 
                className="bg-white rounded-3xl border border-slate-100 p-5 shadow-xs hover:shadow-sm transition-all flex flex-col sm:flex-row gap-5 items-center sm:items-start"
              >
                {/* QR Display */}
                {tableOrderUrl ? (
                  <TableQrCodeCanvas url={tableOrderUrl} />
                ) : (
                  <div className="w-[140px] h-[140px] bg-slate-100 rounded-lg flex items-center justify-center text-slate-400">
                    <QrCode className="w-8 h-8 animate-pulse" />
                  </div>
                )}

                {/* Table details and actions */}
                <div className="flex-1 flex flex-col justify-between h-full w-full">
                  <div className="space-y-1.5 text-center sm:text-left">
                    <div className="flex items-center justify-center sm:justify-start gap-2 flex-wrap">
                      <h3 className="font-extrabold text-slate-800 text-base leading-tight">
                        {table.name}
                      </h3>
                      {isOccupied ? (
                        <span className="flex items-center gap-1 bg-amber-50 text-amber-700 px-2 py-0.5 border border-amber-200/50 rounded-md text-[9px] font-black uppercase tracking-wider">
                          <Users className="w-2.5 h-2.5" />
                          <span>Occupied</span>
                        </span>
                      ) : (
                        <span className="bg-slate-100 text-slate-500 px-2 py-0.5 border border-slate-200/50 rounded-md text-[9px] font-black uppercase tracking-wider">
                          Free
                        </span>
                      )}
                    </div>
                    
                    <div className="text-[10px] text-slate-400 font-bold font-mono truncate max-w-[200px] sm:max-w-none">
                      Token: {table.qr_token}
                    </div>
                    {tableOrderUrl && (
                      <a 
                        href={tableOrderUrl} 
                        target="_blank" 
                        rel="noreferrer"
                        className="text-xs text-indigo-600 hover:text-indigo-800 font-semibold block underline break-all leading-normal"
                      >
                        /order/{table.qr_token.slice(0, 8)}...
                      </a>
                    )}

                    {isOccupied && (
                      <div className="bg-slate-50 border border-slate-100 p-2.5 rounded-xl space-y-1 text-xs text-slate-655 mt-2">
                        <div className="flex justify-between font-extrabold">
                          <span className="text-slate-500">Session Bill</span>
                          <span className="text-slate-800">{formatPrice(runningTotal, currency)}</span>
                        </div>
                        <div className="flex justify-between text-[10px] text-slate-400 font-bold">
                          <span>Orders: {validOrders.length} ticket(s)</span>
                          {!canCloseSession && (
                            <span className="text-red-500 flex items-center gap-0.5">
                              <AlertCircle className="w-2.5 h-2.5" />
                              Unsettled
                            </span>
                          )}
                        </div>
                      </div>
                    )}
                  </div>

                  {/* Actions buttons */}
                  <div className="flex flex-wrap items-center justify-center sm:justify-start gap-2 mt-5 pt-3 border-t border-slate-100 w-full">
                    {isOccupied && (
                      <button
                        onClick={() => handleCloseSession(session.id)}
                        disabled={!canCloseSession || isLoading}
                        className={`text-xs font-bold px-3 py-1.5 rounded-lg flex items-center gap-1.5 transition-all shadow-2xs ${
                          canCloseSession
                            ? 'bg-emerald-600 text-white hover:bg-emerald-700 active:scale-95 cursor-pointer'
                            : 'bg-slate-100 text-slate-400 border border-slate-200 cursor-not-allowed'
                        }`}
                        title={
                          !canCloseSession
                            ? 'All orders in this session must be completed and paid before closing the table.'
                            : 'Closes guest session and resets table'
                        }
                      >
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        <span>Close Table</span>
                      </button>
                    )}
                    <button
                      onClick={() => handleRegenerateToken(table.id)}
                      disabled={isLoading}
                      className="text-xs text-slate-600 hover:text-slate-900 font-bold px-3 py-1.5 bg-slate-100 hover:bg-slate-200 rounded-lg transition-all flex items-center gap-1.5 cursor-pointer"
                      title="Invalidates current QR and creates a new one"
                    >
                      <RefreshCw className="w-3.5 h-3.5" />
                      <span>Regenerate QR</span>
                    </button>
                    <button
                      onClick={() => handleDeleteTable(table.id)}
                      disabled={isLoading}
                      className="text-xs text-red-500 hover:text-red-700 font-bold px-3 py-1.5 hover:bg-red-50 rounded-lg transition-all flex items-center gap-1.5 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>Delete</span>
                    </button>
                  </div>
                </div>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}
