/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * 스케줄 실행용. 몇 시간마다 자동으로 블로그→실적 동기화를 수행합니다.
 * 스케줄 주기는 netlify.toml 에서 지정합니다.
 */
import { runSync } from '../shared/sync-core';

export const handler = async () => {
  const result = await runSync();
  console.log('[sync-blog-scheduled]', JSON.stringify(result));
  return { statusCode: 200, body: JSON.stringify(result) };
};
