/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { supabase, hasSupabase } from './supabase';
import { CaseStudy, Inquiry } from '../types';

/* ------------------------------------------------------------------ *
 *  타입: 랜딩페이지 상단 통계 지표
 * ------------------------------------------------------------------ */
export interface SiteStats {
  curriculumCount: string;
  careerYears: string;
  partnershipCount: string;
  lectureCount: string;
  studentCount: string;
}

export const DEFAULT_STATS: SiteStats = {
  curriculumCount: '14',
  careerYears: '15+',
  partnershipCount: '100+',
  lectureCount: '500+',
  studentCount: '20,000+',
};

/* ------------------------------------------------------------------ *
 *  DB(row) <-> 앱(타입) 변환기
 *  DB 컬럼은 snake_case, 앱 타입은 camelCase 를 쓰므로 양방향 매핑이 필요.
 * ------------------------------------------------------------------ */
function rowToCase(r: any): CaseStudy {
  return {
    id: r.id,
    title: r.title,
    institution: r.institution,
    category: r.category,
    image: r.image,
    satisfaction: Number(r.satisfaction) || 4.8,
    target: r.target,
    duration: r.duration,
    highlights: Array.isArray(r.highlights) ? r.highlights : [],
    feedback: r.feedback,
    feedbackAuthor: r.feedback_author,
    schedule: Array.isArray(r.schedule) ? r.schedule : [],
    blogUrl: r.blog_url || undefined,
  };
}

function caseToRow(c: CaseStudy): any {
  return {
    id: c.id,
    title: c.title,
    institution: c.institution,
    category: c.category,
    image: c.image,
    satisfaction: c.satisfaction,
    target: c.target,
    duration: c.duration,
    highlights: c.highlights,
    feedback: c.feedback,
    feedback_author: c.feedbackAuthor,
    schedule: c.schedule,
    blog_url: c.blogUrl ?? null,
  };
}

function rowToInquiry(r: any): Inquiry {
  return {
    id: r.id,
    institutionName: r.institution_name,
    applicantName: r.applicant_name,
    phone: r.phone,
    email: r.email,
    target: r.target,
    estimatedCount: Number(r.estimated_count) || 0,
    message: r.message || '',
    createdAt: r.created_at,
    status: r.status,
    assignedConsultant: r.assigned_consultant || undefined,
    notes: r.notes || undefined,
  };
}

function inquiryToRow(i: Inquiry): any {
  return {
    id: i.id,
    institution_name: i.institutionName,
    applicant_name: i.applicantName,
    phone: i.phone,
    email: i.email,
    target: i.target,
    estimated_count: i.estimatedCount,
    message: i.message,
    created_at: i.createdAt,
    status: i.status,
    assigned_consultant: i.assignedConsultant ?? null,
    notes: i.notes ?? null,
  };
}

/* ------------------------------------------------------------------ *
 *  교육 실적(cases)
 * ------------------------------------------------------------------ */
export async function fetchCases(): Promise<CaseStudy[] | null> {
  if (!supabase) return null;
  const { data, error } = await supabase
    .from('cases')
    .select('*')
    .order('created_at', { ascending: false });
  if (error) {
    console.error('[db] fetchCases 실패:', error.message);
    return null;
  }
  return (data || []).map(rowToCase);
}

export async function insertCase(c: CaseStudy): Promise<boolean> {
  if (!supabase) return false;
  const { error } = await supabase.from('cases').insert(caseToRow(c));
  if (error) {
    console.error('[db] insertCase 실패:', error.message);
    alert('실적 저장 중 오류가 발생했습니다. 로그인 상태와 인터넷 연결을 확인해 주세요.\n' + error.message);
    return false;
  }
  return true;
}

export async function updateCase(c: CaseStudy): Promise<boolean> {
  if (!supabase) return false;
  const { error } = await supabase.from('cases').update(caseToRow(c)).eq('id', c.id);
  if (error) {
    console.error('[db] updateCase 실패:', error.message);
    alert('실적 수정 중 오류가 발생했습니다.\n' + error.message);
    return false;
  }
  return true;
}

export async function deleteCase(id: string): Promise<boolean> {
  if (!supabase) return false;
  const { error } = await supabase.from('cases').delete().eq('id', id);
  if (error) {
    console.error('[db] deleteCase 실패:', error.message);
    alert('실적 삭제 중 오류가 발생했습니다.\n' + error.message);
    return false;
  }
  return true;
}

/* ------------------------------------------------------------------ *
 *  견적 문의(inquiries)
 *  - insert 는 누구나(RLS: anon insert 허용)
 *  - select/delete 는 로그인한 관리자만(RLS)
 * ------------------------------------------------------------------ */
export async function insertInquiry(i: Inquiry): Promise<boolean> {
  if (!supabase) return false;
  const { error } = await supabase.from('inquiries').insert(inquiryToRow(i));
  if (error) {
    console.error('[db] insertInquiry 실패:', error.message);
    return false;
  }
  return true;
}

export async function fetchInquiries(): Promise<Inquiry[] | null> {
  if (!supabase) return null;
  const { data, error } = await supabase
    .from('inquiries')
    .select('*')
    .order('created_at', { ascending: false });
  if (error) {
    console.error('[db] fetchInquiries 실패:', error.message);
    return null;
  }
  return (data || []).map(rowToInquiry);
}

export async function deleteInquiry(id: string): Promise<boolean> {
  if (!supabase) return false;
  const { error } = await supabase.from('inquiries').delete().eq('id', id);
  if (error) {
    console.error('[db] deleteInquiry 실패:', error.message);
    alert('문의 삭제 중 오류가 발생했습니다.\n' + error.message);
    return false;
  }
  return true;
}

/* ------------------------------------------------------------------ *
 *  통계 지표(site_stats) — 단일 행(id='main')
 * ------------------------------------------------------------------ */
export async function fetchStats(): Promise<SiteStats | null> {
  if (!supabase) return null;
  const { data, error } = await supabase
    .from('site_stats')
    .select('*')
    .eq('id', 'main')
    .maybeSingle();
  if (error) {
    console.error('[db] fetchStats 실패:', error.message);
    return null;
  }
  if (!data) return DEFAULT_STATS;
  return {
    curriculumCount: data.curriculum_count ?? DEFAULT_STATS.curriculumCount,
    careerYears: data.career_years ?? DEFAULT_STATS.careerYears,
    partnershipCount: data.partnership_count ?? DEFAULT_STATS.partnershipCount,
    lectureCount: data.lecture_count ?? DEFAULT_STATS.lectureCount,
    studentCount: data.student_count ?? DEFAULT_STATS.studentCount,
  };
}

export async function saveStats(s: SiteStats): Promise<boolean> {
  if (!supabase) return false;
  const { error } = await supabase.from('site_stats').upsert({
    id: 'main',
    curriculum_count: s.curriculumCount,
    career_years: s.careerYears,
    partnership_count: s.partnershipCount,
    lecture_count: s.lectureCount,
    student_count: s.studentCount,
    updated_at: new Date().toISOString(),
  });
  if (error) {
    console.error('[db] saveStats 실패:', error.message);
    return false;
  }
  return true;
}

/* ------------------------------------------------------------------ *
 *  실시간 구독 — cases / site_stats 변경을 모든 방문자에게 즉시 반영
 *  반환된 함수를 호출하면 구독 해제.
 * ------------------------------------------------------------------ */
export function subscribeToChanges(onChange: (table: 'cases' | 'site_stats') => void): () => void {
  if (!supabase) return () => {};
  const channel = supabase
    .channel('nauri-public-changes')
    .on('postgres_changes', { event: '*', schema: 'public', table: 'cases' }, () => onChange('cases'))
    .on('postgres_changes', { event: '*', schema: 'public', table: 'site_stats' }, () => onChange('site_stats'))
    .subscribe();
  return () => {
    supabase.removeChannel(channel);
  };
}

/* ------------------------------------------------------------------ *
 *  인증(Auth) — 관리자 로그인
 * ------------------------------------------------------------------ */
export async function signIn(email: string, password: string): Promise<{ ok: boolean; message?: string }> {
  if (!supabase) return { ok: false, message: '서버 연결이 설정되지 않았습니다.' };
  const { error } = await supabase.auth.signInWithPassword({ email, password });
  if (error) return { ok: false, message: error.message };
  return { ok: true };
}

export async function signOut(): Promise<void> {
  if (!supabase) return;
  await supabase.auth.signOut();
}

export async function getSessionEmail(): Promise<string | null> {
  if (!supabase) return null;
  const { data } = await supabase.auth.getSession();
  return data.session?.user?.email ?? null;
}

export function onAuthChange(cb: (signedIn: boolean) => void): () => void {
  if (!supabase) return () => {};
  const { data } = supabase.auth.onAuthStateChange((_event, session) => {
    cb(Boolean(session));
  });
  return () => data.subscription.unsubscribe();
}

export { hasSupabase };
