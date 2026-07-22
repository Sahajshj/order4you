import React from 'react';
import Link from 'next/link';
import { QrCode, Shield, UtensilsCrossed } from 'lucide-react';

export default function Home() {
  const seededTables = [
    {
      tenant: 'Burger Joint',
      color: 'bg-rose-50 border-rose-100 text-rose-800',
      textColor: 'text-rose-600',
      badgeColor: 'bg-rose-600',
      tables: [
        { name: 'Table 1', token: '6a7e6832-d631-45f4-881a-834216839971' },
        { name: 'Table 2', token: '1a82ba71-1f81-417d-b147-62edd0c16b0b' }
      ]
    },
    {
      tenant: 'Bella Italia',
      color: 'bg-green-50 border-green-100 text-green-800',
      textColor: 'text-green-600',
      badgeColor: 'bg-green-600',
      tables: [
        { name: 'Table 10', token: 'a6946e2c-3c55-4cfa-86c1-c59a969268f1' },
        { name: 'Table 11', token: '757ebc98-95c3-464f-af77-0647dd9c62c3' }
      ]
    }
  ];

  return (
    <div className="flex-grow flex flex-col justify-center items-center px-4 py-16 bg-slate-50 font-sans">
      <div className="max-w-xl w-full text-center space-y-8 bg-white p-8 rounded-3xl border border-slate-100 shadow-xl">
        {/* Title */}
        <div className="space-y-2">
          <div className="mx-auto flex items-center justify-center h-14 w-14 rounded-2xl bg-indigo-50 text-indigo-600 shadow-xs mb-2">
            <UtensilsCrossed className="h-6 w-6" />
          </div>
          <h1 className="text-3xl font-black text-slate-900 tracking-tight">
            Order<span className="text-indigo-600">4you</span>
          </h1>
          <p className="text-sm text-slate-500">
            Multi-Tenant QR Ordering System (v1)
          </p>
        </div>

        {/* Info */}
        <p className="text-xs text-slate-600 leading-relaxed max-w-sm mx-auto">
          Scan a table QR code or use the quick test links below to simulate customer orders. Staff can access administration boards via the Portal.
        </p>

        {/* Quick Links Group */}
        <div className="space-y-6 pt-4 border-t border-slate-100">
          <div className="space-y-4">
            <h2 className="text-xs font-bold text-slate-400 uppercase tracking-widest flex items-center justify-center gap-1.5">
              <QrCode className="w-3.5 h-3.5" />
              <span>Customer Demo Tables</span>
            </h2>
            
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              {seededTables.map(t => (
                <div key={t.tenant} className={`p-4 border rounded-2xl ${t.color} text-left flex flex-col justify-between h-[120px]`}>
                  <span className="font-extrabold text-sm block">{t.tenant}</span>
                  <div className="flex gap-2 mt-3">
                    {t.tables.map(tbl => (
                      <Link
                        key={tbl.token}
                        href={`/order/${tbl.token}`}
                        className={`flex-1 text-center text-xs font-bold py-1.5 rounded-lg bg-white ${t.textColor} border border-slate-200/40 hover:bg-slate-50 transition shadow-xs`}
                      >
                        {tbl.name}
                      </Link>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="space-y-3 pt-4 border-t border-slate-100">
            <h2 className="text-xs font-bold text-slate-400 uppercase tracking-widest flex items-center justify-center gap-1.5">
              <Shield className="w-3.5 h-3.5" />
              <span>Staff Portals</span>
            </h2>
            
            <Link
              href="/admin/login"
              className="w-full flex justify-center py-2.5 px-4 border border-transparent rounded-xl shadow-md text-xs font-bold text-white bg-indigo-600 hover:bg-indigo-700 active:scale-98 transition-all"
            >
              Sign In to Staff Portal (Admin/Kitchen)
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
}
