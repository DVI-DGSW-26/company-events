/**
 * /api/auth/logout — 이 사이트의 세션을 지우고 통합 로그인도 끝낸다
 *
 * 다른 사내 서비스에서도 로그아웃된다. 공용 PC 에서 다음 사람이 앞사람 계정으로
 * 들어가지 않게 사내 서비스가 모두 이렇게 한다.
 */
import { SESSION_COOKIE, buildCookie } from '../../lib/session.js';
import { AUTH_COOKIE } from '../../lib/oidc.js';
import { RT_COOKIE, clearTokenCookies, endSsoSession, readTokenCookie } from '../../lib/keycloak.js';

export const config = { runtime: 'edge' };

export default async function handler(req) {
  const url = new URL(req.url);
  // 다른 사이트의 링크로는 로그아웃시키지 못하게 한다
  if (req.headers.get('sec-fetch-site') === 'cross-site') return Response.redirect(new URL('/', url.origin), 302);

  const ended = await endSsoSession(readTokenCookie(req, RT_COOKIE));
  const headers = new Headers({
    Location: new URL(`/login.html?bye=${ended ? 1 : 'local'}`, url.origin).toString(),
    'cache-control': 'no-store',
  });
  headers.append('Set-Cookie', buildCookie(SESSION_COOKIE, '', 0));
  headers.append('Set-Cookie', buildCookie(AUTH_COOKIE, '', 0));
  for (const c of clearTokenCookies()) headers.append('Set-Cookie', c);
  return new Response(null, { status: 302, headers });
}
