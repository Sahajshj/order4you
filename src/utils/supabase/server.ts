import { createServerClient } from '@supabase/ssr';
import { cookies } from 'next/headers';

export async function createClient(qrToken?: string) {
  const cookieStore = await cookies();
  const headers: Record<string, string> = {};

  let token = qrToken;
  if (!token) {
    token = cookieStore.get('order4you_qr_token')?.value;
  }

  if (token) {
    headers['x-qr-token'] = token;
  }

  return createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      global: {
        headers
      },
      cookies: {
        getAll() {
          return cookieStore.getAll();
        },
        setAll(cookiesToSet) {
          try {
            cookiesToSet.forEach(({ name, value, options }) =>
              cookieStore.set(name, value, options)
            );
          } catch {
            // The `setAll` method was called from a Server Component.
            // This can be ignored if middleware handles session refreshes.
          }
        },
      },
    }
  );
}
