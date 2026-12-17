/**
 * /api/admin/news — 서버가 모은 회사 관련 기사 (구글 뉴스 검색)
 *
 *   GET  ?page=&size=&q=                 목록 (지우지 않은 것, 최신 보도순, q 는 제목·언론사 검색)
 *   POST { action: 'dismiss', id }       삭제 — 서버는 표시만 남겨 다시 수집하지 않는다
 *   POST { action: 'attach', id, eventId }  행사 언론기사 목록 끝에 붙인다
 *   POST { action: 'collect' }           지금 바로 수집
 *
 * 쓰기를 모두 POST 로 받는 것은 화면의 post() 도우미(401 이면 갱신 후 재시도)를 그대로 쓰기 위해서다.
 */
import { requireAdmin, readJsonBody, json } from '../../lib/admin.js';
import { accessToken } from '../../lib/keycloak.js';
import { call, fail, json as apiJson, notConnected, usingBackend } from '../../lib/backend.js';

export const config = { runtime: 'edge' };

export default async function handler(req) {
  const auth = await requireAdmin(req);
  if (!auth.ok) return auth.res;
  if (!usingBackend()) return notConnected();

  // 토큰 갱신은 /api/archive 에서만 한다. 여기서는 있는 토큰을 그대로 쓴다.
  const { token } = await accessToken(req);

  if (req.method === 'GET') {
    const q = new URL(req.url).searchParams;
    try {
      return apiJson(await call('/news', { token, search: { page: q.get('page'), size: q.get('size'), q: q.get('q') } }));
    } catch (e) { return fail(e); }
  }
  if (req.method !== 'POST') return json({ error: 'GET 또는 POST 로 요청해 주세요.' }, 405);

  const { body, error } = await readJsonBody(req, 10_000);
  if (error) return error;

  const id = Number(body?.id);
  const needsId = body?.action === 'dismiss' || body?.action === 'attach';
  if (needsId && !(Number.isInteger(id) && id > 0)) return json({ error: '기사 번호가 올바르지 않습니다.' }, 400);

  try {
    switch (body?.action) {
      case 'dismiss':
        await call(`/news/${id}`, { token, method: 'DELETE' });
        return apiJson({ ok: true });
      case 'attach': {
        const eventId = String(body?.eventId ?? '');
        if (!/^e\d{2,4}$/.test(eventId)) return json({ error: '붙일 행사를 골라 주세요.' }, 400);
        return apiJson(await call(`/news/${id}/attach`, { token, method: 'POST', json: { eventId } }));
      }
      case 'collect':
        return apiJson(await call('/news/collect', { token, method: 'POST' }));
      default:
        return json({ error: '알 수 없는 요청입니다.' }, 400);
    }
  } catch (e) { return fail(e); }
}
