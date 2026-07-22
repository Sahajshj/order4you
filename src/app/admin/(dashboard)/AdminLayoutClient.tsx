'use client';

import React from 'react';
import { useRouter } from 'next/navigation';
import { createClient } from '@/utils/supabase/client';
import { LogOut } from 'lucide-react';

interface AdminLayoutClientProps {
  email: string;
  tenantColor: string;
}

export default function AdminLayoutClient({ email, tenantColor }: AdminLayoutClientProps) {
  const router = useRouter();

  const handleSignOut = async () => {
    const supabase = createClient();
    await supabase.auth.signOut();
    router.refresh();
    router.push('/admin/login');
  };

  return (
    <div className="p-4 border-t border-slate-100 flex flex-col gap-2.5">
      <div className="flex flex-col min-w-0 px-2">
        <span className="text-[10px] text-slate-400 font-bold uppercase tracking-wider">Logged in as</span>
        <span className="text-xs font-bold text-slate-700 truncate">{email}</span>
      </div>
      
      <button
        onClick={handleSignOut}
        style={{ '--hover-color': tenantColor } as React.CSSProperties}
        className="w-full flex items-center gap-2.5 px-3 py-2 text-slate-500 hover:text-white rounded-xl text-xs font-bold hover:bg-[var(--hover-color)] transition-all-custom cursor-pointer"
      >
        <LogOut className="w-4 h-4 shrink-0" />
        <span>Sign Out</span>
      </button>
    </div>
  );
}
