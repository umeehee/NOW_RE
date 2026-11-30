/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * 네이버 블로그 "글 1건" 자동 추출 함수.
 *
 * 관리자 대시보드에서 블로그 글 링크를 붙여넣으면, 이 함수(서버)가
 * 해당 글의 모바일 페이지를 읽어 실제 제목 / 대표 이미지 / 요약을
 * 뽑아 JSON 으로 돌려줍니다. (브라우저에서 직접 부르면 CORS 로 막힘)
 *
 * 호출: /api/naver-post?url=<블로그글주소>
 */

type PostInfo = {
  ok: boolean;
  title?: string;
  image?: string;
  description?: string;
  url?: string;
  error?: string;
};

// og:태그 등에서 content 값 추출
function metaContent(html: string, prop: string): string {
  const patterns = [
    new RegExp(`<meta[^>]+property=["']${prop}["'][^>]+content=["']([^"']*)["']`, 'i'),
    new RegExp(`<meta[^>]+content=["']([^"']*)["'][^>]+property=["']${prop}["']`, 'i'),
    new RegExp(`<meta[^>]+name=["']${prop}["'][^>]+content=["']([^"']*)["']`, 'i'),
  ];
  for (const re of patterns) {
    const m = html.match(re);
    if (m && m[1]) return decode(m[1]).trim();
  }
  return '';
}

function decode(s: string): string {
  return s
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&amp;/g, '&');
}

// 블로그 글 주소에서 blogId / logNo 추출 → 모바일 주소로 정규화
function toMobileUrl(raw: string): string | null {
  try {
    const u = new URL(raw.trim());
    // 형태 1: blog.naver.com/{blogId}/{logNo}
    const parts = u.pathname.split('/').filter(Boolean);
    let blogId = '';
    let logNo = '';
    if (parts.length >= 2 && /^\d+$/.test(parts[1])) {
      blogId = parts[0];
      logNo = parts[1];
    }
    // 형태 2: blog.naver.com/PostView...?blogId=...&logNo=...
    if (!blogId) blogId = u.searchParams.get('blogId') || '';
    if (!logNo) logNo = u.searchParams.get('logNo') || (parts.length === 1 && /^\d+$/.test(parts[0]) ? parts[0] : '');

    if (blogId && logNo) return `https://m.blog.naver.com/${blogId}/${logNo}`;
    // logNo 를 못 찾으면 원본을 모바일 도메인으로만 바꿔서 시도
    if (/(^|\.)blog\.naver\.com$/.test(u.hostname)) {
      return raw.replace('://blog.naver.com', '://m.blog.naver.com');
    }
    return raw;
  } catch {
    return null;
  }
}

export const handler = async (event: any) => {
  const headers = { 'Content-Type': 'application/json; charset=utf-8' };
  const raw = event?.queryStringParameters?.url || '';

  const respond = (body: PostInfo, code = 200) => ({ statusCode: code, headers, body: JSON.stringify(body) });

  if (!raw) return respond({ ok: false, error: 'url 파라미터가 필요합니다.' });

  const mobileUrl = toMobileUrl(raw);
  if (!mobileUrl) return respond({ ok: false, error: '올바른 블로그 주소가 아닙니다.' });

  try {
    const res = await fetch(mobileUrl, {
      headers: { 'User-Agent': 'Mozilla/5.0 (iPhone; CPU iPhone OS 16_0 like Mac OS X) AppleWebKit/605.1.15' },
    });
    if (!res.ok) return respond({ ok: false, error: `페이지를 불러오지 못했습니다 (${res.status})`, url: raw });

    const html = await res.text();

    let title = metaContent(html, 'og:title');
    const image = metaContent(html, 'og:image');
    const description = metaContent(html, 'og:description');

    // 제목 끝의 " : 네이버 블로그" 같은 꼬리말 정리
    title = title.replace(/\s*:\s*네이버\s*블로그\s*$/i, '').trim();

    if (!title && !image && !description) {
      return respond({ ok: false, error: '글 정보를 찾지 못했습니다. 글이 전체공개인지 확인해 주세요.', url: raw });
    }

    return respond({ ok: true, title, image, description, url: raw });
  } catch (err: any) {
    return respond({ ok: false, error: err?.message || '가져오기 실패', url: raw });
  }
};
