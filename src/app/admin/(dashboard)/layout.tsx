import React from 'react';
import { createClient } from '@/utils/supabase/server';
import { redirect } from 'next/navigation';
import Link from 'next/link';
import { ClipboardList, LayoutGrid, QrCode, MessageSquare, LogOut, ShieldAlert } from 'lucide-react';
import AdminLayoutClient from './AdminLayoutClient';

interface Membership {
  tenant_id: string;
  role: string;
  tenants: {
    name: string;
    logo_url: string | null;
    primary_color: string;
  } | null;
}

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const supabase = await createClient();
  
  // 1. Authenticate user
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) {
    redirect('/admin/login');
  }

  // 2. Fetch memberships with tenant information
  // Note: We use a cast or manual typings if needed, but supabase client handles it.
  const { data: rawMemberships, error } = await supabase
    .from('tenant_memberships')
    .select('tenant_id, role, tenants(name, logo_url, primary_color)')
    .eq('user_id', user.id);

  if (error || !rawMemberships || rawMemberships.length === 0) {
    // No memberships found
    await supabase.auth.signOut();
    redirect('/admin/login');
  }

  // Cast memberships to ensure accurate typing
  const memberships = rawMemberships as unknown as Membership[];

  const adminMemberships = memberships.filter(m => m.role === 'admin');
  
  if (adminMemberships.length === 0) {
    // Has memberships but not admin. Check if they are kitchen role.
    const isKitchen = memberships.some(m => m.role === 'kitchen');
    if (isKitchen) {
      redirect('/kitchen');
    }
    await supabase.auth.signOut();
    redirect('/admin/login');
  }

  // For simplicity, select the first admin membership tenant
  const activeMembership = adminMemberships[0];
  const tenant = activeMembership.tenants;

  if (!tenant) {
    return (
      <div className="min-h-screen bg-slate-50 flex flex-col justify-center items-center p-6 text-center font-sans">
        <div className="bg-white p-8 rounded-3xl border border-slate-100 shadow-xl max-w-md w-full">
          <div className="mx-auto flex items-center justify-center h-12 w-12 rounded-full bg-red-100 text-red-600 mb-4">
            <ShieldAlert className="h-6 w-6" />
          </div>
          <h2 className="text-xl font-bold text-slate-800">Tenant Configuration Error</h2>
          <p className="text-sm text-slate-500 mt-2">
            The database records for your restaurant membership are incomplete.
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col md:flex-row font-sans antialiased">
      {/* Sidebar Navigation */}
      <aside className="w-full md:w-64 bg-white border-r border-slate-100 flex flex-col justify-between shrink-0 shadow-xs">
        <div>
          {/* Tenant Branding */}
          <div className="px-6 py-5 border-b border-slate-100 flex items-center gap-3">
            {tenant.logo_url && (
              <img 
                src={tenant.logo_url} 
                alt={activeMembership.tenants?.name} 
                className="w-10 h-10 rounded-xl object-cover border border-slate-100" 
              />
            )}
            <div>
              <h2 className="font-extrabold text-slate-800 text-sm tracking-tight leading-tight">
                {activeMembership.tenants?.name}
              </h2>
              <span className="text-[10px] font-bold text-indigo-600 uppercase tracking-wider">
                Admin Panel
              </span>
            </div>
          </div>

          {/* Navigation Links */}
          <nav className="p-4 space-y-1">
            <Link 
              href="/admin/orders" 
              className="flex items-center gap-3 px-3 py-2.5 text-slate-600 hover:text-slate-900 hover:bg-slate-50 rounded-xl text-sm font-semibold transition-all"
            >
              <ClipboardList className="w-4 h-4 text-slate-400" />
              <span>Orders</span>
            </Link>

            <Link 
              href="/admin/menu" 
              className="flex items-center gap-3 px-3 py-2.5 text-slate-600 hover:text-slate-900 hover:bg-slate-50 rounded-xl text-sm font-semibold transition-all"
            >
              <LayoutGrid className="w-4 h-4 text-slate-400" />
              <span>Menu Manager</span>
            </Link>

            <Link 
              href="/admin/tables" 
              className="flex items-center gap-3 px-3 py-2.5 text-slate-600 hover:text-slate-900 hover:bg-slate-50 rounded-xl text-sm font-semibold transition-all"
            >
              <QrCode className="w-4 h-4 text-slate-400" />
              <span>Tables & QR Codes</span>
            </Link>

            <Link 
              href="/admin/requests" 
              className="flex items-center gap-3 px-3 py-2.5 text-slate-600 hover:text-slate-900 hover:bg-slate-50 rounded-xl text-sm font-semibold transition-all"
            >
              <MessageSquare className="w-4 h-4 text-slate-400" />
              <span>Service Requests</span>
            </Link>
          </nav>
        </div>

        {/* User profile & Sign Out Client Wrapper */}
        <AdminLayoutClient 
          email={user.email || ''} 
          tenantColor={tenant.primary_color} 
        />
      </aside>

      {/* Main Content Area */}
      <main className="flex-1 overflow-y-auto px-6 py-8">
        <div className="max-w-5xl mx-auto">
          {children}
        </div>
      </main>
    </div>
  );
}
