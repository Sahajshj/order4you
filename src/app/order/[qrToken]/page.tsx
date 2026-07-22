import { createClient } from '@/utils/supabase/server';
import OrderDashboard from './OrderDashboard';
import { AlertTriangle } from 'lucide-react';

interface OrderPageProps {
  params: Promise<{ qrToken: string }>;
}

export default async function OrderPage({ params }: OrderPageProps) {
  const { qrToken } = await params;

  // Create a server client scoped with the qrToken directly so it has proper rights
  const supabase = await createClient(qrToken);

  // 1. Resolve the table details
  const { data: table, error: tableError } = await supabase
    .from('tables')
    .select('*')
    .eq('qr_token', qrToken)
    .maybeSingle();

  if (tableError || !table) {
    return (
      <div className="min-h-screen bg-slate-50 flex flex-col justify-center items-center px-6 text-center font-sans">
        <div className="bg-white p-8 rounded-3xl border border-slate-100 shadow-xl max-w-md w-full">
          <div className="mx-auto flex items-center justify-center h-12 w-12 rounded-full bg-amber-100 text-amber-600 mb-4 animate-bounce">
            <AlertTriangle className="h-6 w-6" />
          </div>
          <h2 className="text-xl font-bold text-slate-800">Invalid Table QR Code</h2>
          <p className="text-sm text-slate-500 mt-2">
            This QR code is not recognized or has been deactivated. Please ask a staff member for assistance.
          </p>
        </div>
      </div>
    );
  }

  // 2. Fetch tenant branding details
  const { data: tenant, error: tenantError } = await supabase
    .from('tenants')
    .select('*')
    .eq('id', table.tenant_id)
    .single();

  if (tenantError || !tenant) {
    return (
      <div className="min-h-screen bg-slate-50 flex flex-col justify-center items-center px-6 text-center font-sans">
        <div className="bg-white p-8 rounded-3xl border border-slate-100 shadow-xl max-w-md w-full">
          <div className="mx-auto flex items-center justify-center h-12 w-12 rounded-full bg-red-100 text-red-600 mb-4">
            <AlertTriangle className="h-6 w-6" />
          </div>
          <h2 className="text-xl font-bold text-slate-800">Tenant Not Found</h2>
          <p className="text-sm text-slate-500 mt-2">
            The restaurant profile linked to this table could not be loaded. Please contact support.
          </p>
        </div>
      </div>
    );
  }

  // 3. Fetch menu categories
  const { data: categories } = await supabase
    .from('menu_categories')
    .select('*')
    .eq('tenant_id', tenant.id)
    .order('sort_order', { ascending: true });

  // 4. Fetch menu items
  const { data: items } = await supabase
    .from('menu_items')
    .select('*')
    .eq('tenant_id', tenant.id)
    .eq('is_available', true);

  return (
    <OrderDashboard
      tenant={tenant}
      table={table}
      categories={categories || []}
      items={items || []}
    />
  );
}
