/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * 블로그 → 교육 실적 자동 동기화 핵심 로직.
 *
 * 네이버 블로그 RSS 를 읽어, "강연활동" 카테고리이거나 강의 관련 글이고
 * 독서·일상 등이 아닌 글을 골라, 아직 등록되지 않은 것만 교육 실적(cases)
 * 테이블에 추가합니다. (서버 전용 secret 키로 삽입 — RLS 우회)
 *
 * 스케줄 함수와 수동 실행 함수가 공통으로 사용합니다.
 */

const BLOG_ID = process.env.NAVER_BLOG_ID || 'umeehee';
const SUPABASE_URL = process.env.VITE_SUPABASE_URL || process.env.SUPABASE_URL || '';
const SERVICE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY || '';

export type SyncResult = {
  ok: boolean;
  added: number;
  skipped: number;
  addedTitles: string[];
  error?: string;
};

// ---- 필터 규칙 ---------------------------------------------------------
const INCLUDE_CATEGORY = /강연|강의|출강/;                               // 카테고리명
const INCLUDE_TITLE = /강사섭외|특강|캠프|워크숍|워크샵|교육|연수|강연|출강|캠퍼스/; // 제목
const EXCLUDE = /독서|서평|일상|리뷰|맛집|여행|경제|주식|책/;             // 제외 키워드

function shouldInclude(title: string, categories: string[]): boolean {
  const hay = `${title} ${categories.join(' ')}`;
  if (EXCLUDE.test(hay)) return false;
  if (categories.some((c) => INCLUDE_CATEGORY.test(c))) return true;
  return INCLUDE_TITLE.test(title);
}

// ---- RSS 파싱 헬퍼 -----------------------------------------------------
function pick(block: string, tag: string): string {
  const m = block.match(new RegExp(`<${tag}[^>]*>([\\s\\S]*?)</${tag}>`, 'i'));
  if (!m) return '';
  return decode(m[1].replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1').replace(/<[^>]+>/g, '')).trim();
}
function pickAll(block: string, tag: string): string[] {
  const out: string[] = [];
  const re = new RegExp(`<${tag}[^>]*>([\\s\\S]*?)</${tag}>`, 'gi');
  let m;
  while ((m = re.exec(block))) {
    out.push(decode(m[1].replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1').replace(/<[^>]+>/g, '')).trim());
  }
  return out;
}
function decode(s: string): string {
  return s
    .replace(/&lt;/g, '<').replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, '&');
}

function logNoFromLink(link: string): string {
  try {
    const u = new URL(link);
    const parts = u.pathname.split('/').filter(Boolean);
    if (parts.length >= 2 && /^\d+$/.test(parts[1])) return parts[1];
    return u.searchParams.get('logNo') || (parts.length === 1 && /^\d+$/.test(parts[0]) ? parts[0] : '');
  } catch {
    return '';
  }
}

// 교육 분야 카테고리 추정
function guessCategory(text: string): { category: string; target: string; duration: string } {
  const t = (text || '').toLowerCase();
  if (/(캠프|신입생|팀빌딩|오리엔테이션|새내기|엠티|MT)/.test(text)) return { category: 'FRESHMEN', target: '신입생', duration: '1박 2일' };
  if (/(워크숍|워크샵|조직활성화|리더십|workshop)/.test(text)) return { category: 'CORPORATE', target: '임직원', duration: '당일 코스' };
  if (/(취업|자소서|면접|진로|채용|직무|career|job|특강)/.test(text)) return { category: 'CAREER & VISION', target: '취업 준비생', duration: '당일 특강' };
  if (/(소통|친절|매너|응대|서비스|CS)/.test(text)) return { category: 'COMMUNICATION', target: '응대 담당자', duration: '당일 코스' };
  if (/(ai|gpt|챗지피티|디지털|프롬프트|생성형)/.test(t)) return { category: 'TECH', target: '재직자·대학생', duration: '1일 실습형' };
  if (/(학습|공부|메타인지|자기주도)/.test(text)) return { category: 'LEARNING', target: '대학생·청소년', duration: '당일 특강' };
  return { category: 'CAREER & VISION', target: '교육생 전원', duration: '당일 특강' };
}

async function fetchOgImage(link: string): Promise<string> {
  try {
    const mobile = link.replace('://blog.naver.com', '://m.blog.naver.com');
    const html = await fetch(mobile, {
      headers: { 'User-Agent': 'Mozilla/5.0 (iPhone; CPU iPhone OS 16_0 like Mac OS X) AppleWebKit/605.1.15' },
    }).then((r) => r.text());
    const m = html.match(/<meta[^>]+property=["']og:image["'][^>]+content=["']([^"']*)["']/i);
    return m ? decode(m[1]) : '';
  } catch {
    return '';
  }
}

// ---- 메인 동기화 -------------------------------------------------------
export async function runSync(): Promise<SyncResult> {
  if (!SUPABASE_URL || !SERVICE_KEY) {
    return { ok: false, added: 0, skipped: 0, addedTitles: [], error: 'SUPABASE_URL 또는 SUPABASE_SERVICE_ROLE_KEY 환경변수가 없습니다.' };
  }

  const authHeaders = {
    apikey: SERVICE_KEY,
    Authorization: `Bearer ${SERVICE_KEY}`,
  };

  // 1) RSS 가져오기
  let items: string[];
  try {
    const xml = await fetch(`https://rss.blog.naver.com/${BLOG_ID}.xml`, {
      headers: { 'User-Agent': 'Mozilla/5.0 (compatible; NauriSite/1.0)' },
    }).then((r) => r.text());
    items = xml.split(/<item>/i).slice(1).map((x) => x.split(/<\/item>/i)[0]);
  } catch (e: any) {
    return { ok: false, added: 0, skipped: 0, addedTitles: [], error: 'RSS 읽기 실패: ' + (e?.message || '') };
  }

  // 2) 이미 등록된 blog_url 목록(중복 방지)
  let existing = new Set<string>();
  try {
    const rows = await fetch(`${SUPABASE_URL}/rest/v1/cases?select=blog_url`, { headers: authHeaders }).then((r) => r.json());
    if (Array.isArray(rows)) existing = new Set(rows.map((r: any) => (r.blog_url || '').split('?')[0]).filter(Boolean));
  } catch { /* 계속 진행 */ }

  // 3) 후보 선별
  const toAdd: any[] = [];
  const addedTitles: string[] = [];
  let skipped = 0;

  for (const block of items) {
    const title = pick(block, 'title');
    const link = pick(block, 'link').split('?')[0];
    const description = pick(block, 'description').slice(0, 160);
    const pubDate = pick(block, 'pubDate');
    const categories = pickAll(block, 'category');
    const logNo = logNoFromLink(link);

    if (!title || !link || !logNo) { skipped++; continue; }
    if (!shouldInclude(title, categories)) { skipped++; continue; }
    if (existing.has(link)) { skipped++; continue; }

    const g = guessCategory(`${title} ${description}`);
    let image = await fetchOgImage(link);
    if (!image) image = 'https://images.unsplash.com/photo-1524178232363-1fb2b075b655?auto=format&fit=crop&q=80&w=800';

    let createdAt = new Date().toISOString();
    const d = new Date(pubDate);
    if (!isNaN(d.getTime())) createdAt = d.toISOString();

    toAdd.push({
      id: `blog-${logNo}`,
      title,
      institution: '네이버 블로그 연동 실적',
      category: g.category,
      image,
      satisfaction: 4.8,
      target: g.target,
      duration: g.duration,
      highlights: ['네이버 블로그 실제 후기 연계', '교육 만족도 높은 실전 피드백', '나우리 맞춤 교보재 제공'],
      feedback: description || '참여 전원이 몰입한 맞춤식 동행 교육이었습니다.',
      feedback_author: '네이버 블로그 현장 기록',
      schedule: [{ day: '현장', title: '맞춤 교육 진행', desc: '대상 특성에 맞춘 참여형 교육 운영' }],
      blog_url: link,
      created_at: createdAt,
    });
    addedTitles.push(title);
    existing.add(link);
  }

  if (toAdd.length === 0) {
    return { ok: true, added: 0, skipped, addedTitles: [] };
  }

  // 4) 삽입(중복 id 는 무시)
  try {
    const res = await fetch(`${SUPABASE_URL}/rest/v1/cases?on_conflict=id`, {
      method: 'POST',
      headers: { ...authHeaders, 'Content-Type': 'application/json', Prefer: 'resolution=ignore-duplicates,return=minimal' },
      body: JSON.stringify(toAdd),
    });
    if (!res.ok) {
      const txt = await res.text();
      return { ok: false, added: 0, skipped, addedTitles: [], error: `삽입 실패 (${res.status}): ${txt.slice(0, 200)}` };
    }
  } catch (e: any) {
    return { ok: false, added: 0, skipped, addedTitles: [], error: '삽입 중 오류: ' + (e?.message || '') };
  }

  return { ok: true, added: toAdd.length, skipped, addedTitles };
}
