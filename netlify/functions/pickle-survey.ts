/**
 * 피클 연수 사전 설문(/pickle) 응답 저장·집계 함수.
 *
 * POST /api/pickle  { a: [[Q1 답], [Q2 답...], ...] }  → 응답 1건 저장
 * GET  /api/pickle                                     → 전체 응답 목록 { n, rows }
 * (body.test=true 로 보낸 점검용 응답은 'test-' 로 저장되고 결과에서 빠집니다)
 *
 * 별도 DB 설정 없이 Netlify Blobs(store: "pickle-survey")에 1건씩 저장합니다.
 * 이름·학교 등 개인정보는 받지 않습니다(선택한 답과 시간만 저장).
 */
import { getStore } from '@netlify/blobs';

const QN = 5;
// 이 시각(ms) 이전 응답은 결과에서 빼요. 설문을 0명으로 리셋할 때 현재 시각으로 바꾸면 됩니다.
const RESET_AT = 1796644601729; // 2026-12-07 20:56 KST 리셋
const MAX_LEN = 40;

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' },
  });

export default async (req: Request) => {
  const store = getStore({ name: 'pickle-survey', consistency: 'strong' });

  if (req.method === 'POST') {
    let body: any;
    try { body = await req.json(); } catch { return json({ error: 'bad json' }, 400); }
    const a = body?.a;
    if (!Array.isArray(a) || a.length !== QN) return json({ error: 'bad answers' }, 400);
    const clean = a.map((q: unknown) =>
      (Array.isArray(q) ? q : []).slice(0, 10).map((v) => String(v).slice(0, MAX_LEN)),
    );
    if (clean.some((q: string[]) => q.length === 0)) return json({ error: 'missing answer' }, 400);
    const key = `${body?.test ? 'test-' : ''}${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    await store.setJSON(key, { t: Date.now(), a: clean });
    return json({ ok: true });
  }

  if (req.method === 'GET') {
    const showTest = new URL(req.url).searchParams.has('test');
    const { blobs: all } = await store.list();
    const blobs = all.filter((b) => showTest || !b.key.startsWith('test-'));
    const rows = (
      await Promise.all(blobs.map((b) => store.get(b.key, { type: 'json' }).catch(() => null)))
    ).filter((r: any) => r && r.t >= RESET_AT);
    return json({ n: rows.length, rows });
  }

  return json({ error: 'method not allowed' }, 405);
};
