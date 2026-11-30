/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * 네이버 블로그 실시간 연동용 서버리스 함수.
 *
 * 브라우저에서 네이버 RSS 를 직접 부르면 CORS 로 막히기 때문에,
 * 이 함수(서버)가 대신 RSS 를 가져와 JSON 으로 돌려줍니다.
 * 사이트는 /api/naver-blog 로 호출합니다(netlify.toml 의 redirect 참고).
 *
 * 블로그 아이디는 환경변수 NAVER_BLOG_ID 로 바꿀 수 있고,
 * 설정이 없으면 기본값 'umeehee' 를 사용합니다.
 */

type BlogPost = {
  title: string;
  link: string;
  pubDate: string;
  description: string;
};

const BLOG_ID = process.env.NAVER_BLOG_ID || 'umeehee';

// RSS 안의 <tag>내용</tag> 에서 내용만 뽑아내는 헬퍼
function pick(block: string, tag: string): string {
  const m = block.match(new RegExp(`<${tag}[^>]*>([\\s\\S]*?)</${tag}>`, 'i'));
  if (!m) return '';
  return m[1]
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1') // CDATA 벗기기
    .replace(/<[^>]+>/g, '')                       // 남은 HTML 태그 제거
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .trim();
}

export const handler = async () => {
  const headers = {
    'Content-Type': 'application/json; charset=utf-8',
    // 10분 캐시(과도한 호출 방지). 새 글은 최대 10분 안에 반영됩니다.
    'Cache-Control': 'public, max-age=600, s-maxage=600',
  };

  try {
    const rssUrl = `https://rss.blog.naver.com/${BLOG_ID}.xml`;
    const res = await fetch(rssUrl, {
      headers: { 'User-Agent': 'Mozilla/5.0 (compatible; NauriSite/1.0)' },
    });

    if (!res.ok) {
      return { statusCode: 200, headers, body: JSON.stringify({ ok: false, posts: [], error: `RSS ${res.status}` }) };
    }

    const xml = await res.text();
    const items = xml.split(/<item>/i).slice(1); // 첫 조각은 헤더라 버림
    const posts: BlogPost[] = items.slice(0, 6).map((raw) => {
      const block = raw.split(/<\/item>/i)[0];
      return {
        title: pick(block, 'title') || '나우리 교육 현장 소식',
        link: pick(block, 'link'),
        pubDate: pick(block, 'pubDate'),
        description: pick(block, 'description').slice(0, 120),
      };
    }).filter((p) => p.link);

    return { statusCode: 200, headers, body: JSON.stringify({ ok: true, posts }) };
  } catch (err: any) {
    return {
      statusCode: 200,
      headers,
      body: JSON.stringify({ ok: false, posts: [], error: err?.message || 'fetch failed' }),
    };
  }
};
