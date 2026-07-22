import { createClient } from '@/utils/supabase/server';
import AdminTablesManager from './AdminTablesManager';

export default async function AdminTablesPage() {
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

  // 3. Fetch tables sorted by name
  const { data: tables } = await supabase
    .from('tables')
    .select('*')
    .eq('tenant_id', tenantId)
    .order('name', { ascending: true });

  // 4. Fetch tenant info
  const { data: tenant } = await supabase
    .from('tenants')
    .select('primary_color, currency')
    .eq('id', tenantId)
    .single();

  return (
    <AdminTablesManager
      tenantId={tenantId}
      initialTables={tables || []}
      tenantColor={tenant?.primary_color || '#4f46e5'}
      currency={tenant?.currency || 'USD'}
    />
  );
}
