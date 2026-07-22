import { createClient } from '@/utils/supabase/server';
import { redirect } from 'next/navigation';
import KitchenDashboard from './KitchenDashboard';

export default async function KitchenPage() {
  const supabase = await createClient();

  // 1. Resolve user
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) {
    redirect('/admin/login');
  }

  // 2. Fetch memberships
  const { data: rawMemberships, error: membershipError } = await supabase
    .from('tenant_memberships')
    .select('tenant_id, role, tenants(name, primary_color)')
    .eq('user_id', user.id);

  interface KitchenMembership {
    tenant_id: string;
    role: string;
    tenants: {
      name: string;
      primary_color: string;
    } | null;
  }

  const memberships = (rawMemberships as any) as KitchenMembership[];

  if (membershipError || !memberships || memberships.length === 0) {
    // No membership, sign out and show login
    await supabase.auth.signOut();
    redirect('/admin/login');
  }

  // Find the first membership that has role = 'kitchen' (or fallback to 'admin' since admin can view it too)
  const kitchenMembership = memberships.find(m => m.role === 'kitchen') || memberships[0];
  const tenant = kitchenMembership.tenants;

  if (!tenant) {
    return (
      <div className="min-h-screen bg-slate-50 flex flex-col justify-center items-center px-6 text-center font-sans">
        <div className="bg-white p-8 rounded-3xl border border-slate-100 shadow-xl max-w-md w-full">
          <h2 className="text-xl font-bold text-slate-800">Tenant Configuration Error</h2>
          <p className="text-sm text-slate-500 mt-2">
            Failed to resolve restaurant branding details. Please contact support.
          </p>
        </div>
      </div>
    );
  }

  // 3. Fetch active kitchen orders (pending, accepted, preparing)
  const { data: initialOrders } = await supabase
    .from('orders')
    .select('*, tables(name), order_items(*)')
    .eq('tenant_id', kitchenMembership.tenant_id)
    .in('status', ['pending', 'accepted', 'preparing'])
    .order('created_at', { ascending: true });

  return (
    <KitchenDashboard
      tenantId={kitchenMembership.tenant_id}
      tenantName={tenant.name}
      tenantColor={tenant.primary_color}
      initialOrders={initialOrders as any || []}
      email={user.email || ''}
    />
  );
}
