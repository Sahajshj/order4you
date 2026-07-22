import { createBrowserClient } from '@supabase/ssr';

export function createClient(qrToken?: string) {
  const headers: Record<string, string> = {};
  
  let token = qrToken;
  if (!token && typeof window !== 'undefined') {
    // Try to get token from localStorage or document.cookie
    token = localStorage.getItem('order4you_qr_token') || undefined;
    if (!token) {
      const match = document.cookie.match(/order4you_qr_token=([^;]+)/);
      if (match) token = match[1];
    }
  }

  if (token) {
    headers['x-qr-token'] = token;
  }

  return createBrowserClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      global: {
        headers
      }
    }
  );
}
