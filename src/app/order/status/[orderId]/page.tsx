import { createClient } from '@/utils/supabase/server';
import StatusDashboard from './StatusDashboard';
import { AlertCircle } from 'lucide-react';

interface OrderStatusPageProps {
  params: Promise<{ orderId: string }>;
  searchParams: Promise<{ qrToken?: string }>;
}

export default async function OrderStatusPage({ params, searchParams }: OrderStatusPageProps) {
  const { orderId } = await params;
  const { qrToken } = await searchParams;

  // Initialize the server-side client
  // Pass the optional qrToken query parameter if present to bypass reliance on cookies
  const supabase = await createClient(qrToken);

  // 1. Fetch the order details
  // Under RLS, this will only return data if the table's qr_token matches the header token
  const { data: order, error: orderErr } = await supabase
    .from('orders')
    .select('*')
    .eq('id', orderId)
    .maybeSingle();

  if (orderErr || !order) {
    return (
      <div className="min-h-screen bg-slate-50 flex flex-col justify-center items-center px-6 text-center font-sans">
        <div className="bg-white p-8 rounded-3xl border border-slate-100 shadow-xl max-w-md w-full">
          <div className="mx-auto flex items-center justify-center h-12 w-12 rounded-full bg-red-100 text-red-600 mb-4">
            <AlertCircle className="h-6 w-6" />
          </div>
          <h2 className="text-xl font-bold text-slate-800">Order Not Found</h2>
          <p className="text-sm text-slate-500 mt-2">
            We couldn&apos;t load this order. This might happen if you are trying to view an order from another table, or if the session has expired.
          </p>
        </div>
      </div>
    );
  }

  // 2. Fetch the order items
  const { data: items } = await supabase
    .from('order_items')
    .select('*')
    .eq('order_id', orderId);

  // 3. Fetch the table details
  const { data: table } = await supabase
    .from('tables')
    .select('*')
    .eq('id', order.table_id)
    .single();

  // 4. Fetch tenant details
  const { data: tenant } = await supabase
    .from('tenants')
    .select('*')
    .eq('id', order.tenant_id)
    .single();

  if (!table || !tenant) {
    return (
      <div className="min-h-screen bg-slate-50 flex flex-col justify-center items-center px-6 text-center font-sans">
        <div className="bg-white p-8 rounded-3xl border border-slate-100 shadow-xl max-w-md w-full">
          <div className="mx-auto flex items-center justify-center h-12 w-12 rounded-full bg-red-100 text-red-600 mb-4">
            <AlertCircle className="h-6 w-6" />
          </div>
          <h2 className="text-xl font-bold text-slate-800">Error Loading Details</h2>
          <p className="text-sm text-slate-500 mt-2">
            Failed to load restaurant or table details associated with this order.
          </p>
        </div>
      </div>
    );
  }

  return (
    <StatusDashboard
      initialOrder={order}
      items={items || []}
      tenant={tenant}
      table={table}
    />
  );
}
