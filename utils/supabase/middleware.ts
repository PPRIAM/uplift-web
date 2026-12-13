import { createServerClient } from '@supabase/ssr';
import { type NextRequest, NextResponse } from 'next/server';
import { evaluateRouteAccess, isValidRole, resolveEffectiveRole, type UserRole } from '@/lib/auth/role-policy';

// URL et clé anon de Supabase provenant des variables d'environnement
const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
const supabaseKey =
  process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_DEFAULT_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

/**
 * Construit une réponse de redirection en préservant les cookies rafraîchis par Supabase.
 */
function redirectWithCookies(targetUrl: URL, supabaseResponse: NextResponse): NextResponse {
  const redirectResponse = NextResponse.redirect(targetUrl);
  supabaseResponse.cookies.getAll().forEach((cookie) => {
    redirectResponse.cookies.set(cookie);
  });
  return redirectResponse;
}

/**
 * Initialise le client Supabase Server dans le contexte du Middleware Next.js.
 * Rafraîchit le cookie de session JWT et applique les barrières RBAC sur
 * /live, /replay, /saved, /studio/* et /admin/*.
 */
export const createClient = async (request: NextRequest) => {
  let supabaseResponse = NextResponse.next({
    request: {
      headers: request.headers,
    },
  });

  try {
    const supabase = createServerClient(supabaseUrl!, supabaseKey!, {
      cookies: {
        getAll() {
          return request.cookies.getAll();
        },
        setAll(cookiesToSet) {
          cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value));
          supabaseResponse = NextResponse.next({
            request,
          });
          cookiesToSet.forEach(({ name, value, options }) =>
            supabaseResponse.cookies.set(name, value, options)
          );
        },
      },
    });

    // Valide et rafraîchit le JWT côté serveur Supabase
    const {
      data: { user },
    } = await supabase.auth.getUser();

    const pathname = request.nextUrl.pathname;
    let effectiveRole: UserRole | null = null;

    if (user) {
      const appRole = user.app_metadata?.role;
      let profileRole: unknown = undefined;

      // Pour /studio et /admin, vérifie la table profiles si app_metadata.role est absent
      if (
        (pathname === '/studio' ||
          pathname.startsWith('/studio/') ||
          pathname === '/admin' ||
          pathname.startsWith('/admin/')) &&
        !isValidRole(appRole)
      ) {
        const { data: profile } = await supabase
          .from('profiles')
          .select('role')
          .eq('id', user.id)
          .maybeSingle();
        profileRole = profile?.role;
      }

      effectiveRole = resolveEffectiveRole({
        email: user.email,
        appMetadataRole: appRole,
        profileRole,
      });
    }

    const decision = evaluateRouteAccess(pathname, effectiveRole);

    if (!decision.allowed) {
      if (decision.redirectTo === '/auth/login') {
        const loginUrl = new URL('/auth/login', request.url);
        loginUrl.searchParams.set('redirect', `${pathname}${request.nextUrl.search}`);
        return redirectWithCookies(loginUrl, supabaseResponse);
      }

      const unauthorizedUrl = new URL('/unauthorized', request.url);
      if (decision.reason) {
        unauthorizedUrl.searchParams.set('reason', decision.reason);
      }
      return redirectWithCookies(unauthorizedUrl, supabaseResponse);
    }
  } catch (err) {
    // En cas d'échec réseau Supabase sur une route protégée sensible, bloque l'accès par défaut
    const pathname = request.nextUrl.pathname;
    if (
      pathname === '/admin' ||
      pathname.startsWith('/admin/') ||
      pathname === '/studio' ||
      pathname.startsWith('/studio/')
    ) {
      const loginUrl = new URL('/auth/login', request.url);
      loginUrl.searchParams.set('redirect', `${pathname}${request.nextUrl.search}`);
      return redirectWithCookies(loginUrl, supabaseResponse);
    }
    console.error('Supabase Middleware Error:', err);
  }

  return supabaseResponse;
};
