import { createClient } from '@/utils/supabase/server';
import AdminOrdersBoard from './AdminOrdersBoard';

export default async function AdminOrdersPage() {
  const supabase = await createClient();
  
  // 1. Resolve user
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return null;

  // 2. Get active tenant membership for admin
  const { data: memberships } = await supabase
    .from('tenant_memberships')
    .select('tenant_id')
    .eq('user_id', user.id)
    .eq('role', 'admin')
    .limit(1);

  if (!memberships || memberships.length === 0) {
    return (
      <div className="p-8 text-center text-red-500 font-semibold bg-white border border-slate-200 rounded-3xl shadow-sm">
        No active administrator membership found.
      </div>
    );
  }
  
  const tenantId = memberships[0].tenant_id;

  // 3. Fetch initial active and historic orders of the tenant
  const { data: initialOrders } = await supabase
    .from('orders')
    .select('*, tables(name), order_items(*)')
    .eq('tenant_id', tenantId)
    .order('created_at', { ascending: false });

  // 4. Fetch tenant branding details
  const { data: tenant } = await supabase
    .from('tenants')
    .select('primary_color, currency')
    .eq('id', tenantId)
    .single();

  return (
    <AdminOrdersBoard
      tenantId={tenantId}
      initialOrders={initialOrders as any || []}
      tenantColor={tenant?.primary_color || '#4f46e5'}
      currency={tenant?.currency || 'USD'}
    />
  );
}
