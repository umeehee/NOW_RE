/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * 수동 실행용. 지금 바로 블로그→실적 동기화를 돌리고 싶을 때 호출합니다.
 * 호출: /api/sync-blog  (SYNC_TOKEN 환경변수가 설정돼 있으면 ?token=... 필요)
 */
import { runSync } from '../shared/sync-core';

export const handler = async (event: any) => {
  const headers = { 'Content-Type': 'application/json; charset=utf-8' };

  const required = process.env.SYNC_TOKEN;
  if (required) {
    const given = event?.queryStringParameters?.token || '';
    if (given !== required) {
      return { statusCode: 401, headers, body: JSON.stringify({ ok: false, error: '인증 토큰이 올바르지 않습니다.' }) };
    }
  }

  const result = await runSync();
  return { statusCode: result.ok ? 200 : 500, headers, body: JSON.stringify(result) };
};
