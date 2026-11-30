/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { createClient, SupabaseClient } from '@supabase/supabase-js';

/**
 * Supabase 연결 설정.
 *
 * VITE_SUPABASE_URL / VITE_SUPABASE_ANON_KEY 두 값이 모두 설정되어 있을 때만
 * 서버(DB·로그인) 모드로 동작합니다. 둘 중 하나라도 비어 있으면 hasSupabase=false 가
 * 되어, 앱은 기존처럼 브라우저 localStorage 로 동작합니다(마이그레이션 중 안전장치).
 *
 * anon key 는 "공개용" 키입니다. 브라우저에 노출되어도 안전하도록 설계되어 있고,
 * 실제 접근 제어는 Supabase 의 RLS(Row Level Security) 정책이 담당합니다.
 */
const url = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const anonKey = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined;

export const hasSupabase = Boolean(url && anonKey);

export const supabase: SupabaseClient | null = hasSupabase
  ? createClient(url as string, anonKey as string, {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
      },
    })
  : null;
