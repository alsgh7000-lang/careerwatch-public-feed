const origin = 'https://recruit.gccorp.com';
const listUrl = `${origin}/kor/recruit/list`;
const detailUrl = 'https://careers.gcbiopharma.com/job-invite/';

function sessionMeta(html, name) {
  for (const [tag] of html.matchAll(/<meta\b[^>]*>/gi)) {
    const attrs = Object.fromEntries([...tag.matchAll(/([\w-]+)\s*=\s*["']([^"']*)["']/g)]
      .map(([, key, value]) => [key.toLowerCase(), value]));
    if (attrs.name === name) return attrs.content;
  }
}

export async function readGcJobs(source, { request = fetch } = {}) {
  const landing = await request(listUrl, { signal: AbortSignal.timeout(12000) });
  if (!landing.ok) throw new Error(`GC 채용 사이트 HTTP ${landing.status}`);
  const html = await landing.text();
  const header = sessionMeta(html, '_csrf_header');
  const token = sessionMeta(html, '_csrf');
  const cookies = landing.headers.getSetCookie().map((cookie) => cookie.split(';', 1)[0]).join('; ');
  if (!header || !/^x-[\w-]+$/i.test(header) || !token || !cookies) {
    throw new Error('GC 채용 목록의 공개 조회 세션을 시작하지 못했어요.');
  }

  const jobs = new Map();
  for (const status of ['ING', 'REG']) {
    const response = await request(`${origin}/interface/announcementList`, {
      method: 'POST',
      redirect: 'error',
      signal: AbortSignal.timeout(12000),
      body: new URLSearchParams({ status }),
      headers: {
        Accept: 'application/json',
        Cookie: cookies,
        Referer: listUrl,
        'X-Requested-With': 'XMLHttpRequest',
        [header]: token,
      },
    });
    if (!response.ok) throw new Error(`GC 채용 목록 HTTP ${response.status}`);
    const data = await response.json();
    if (![1, '1'].includes(data?.result) || !Array.isArray(data.resultList)) {
      throw new Error('GC 채용 목록 응답 형식이 변경됐어요.');
    }
    for (const posting of data.resultList) {
      if (posting.CLOSE_YN === 'Y') continue;
      const freshId = String(posting.jobReqId ?? '');
      const companyCode = String(posting.C_CD ?? '');
      const sequence = String(posting.RE_NO ?? '');
      const company = posting.COM_NM?.trim();
      const role = posting.ANN_TITLE?.trim();
      const end = posting.RE_END_YMDHMS;
      if (!company || !role || !/^\d{4}\.\d{2}\.\d{2}$/.test(end) ||
          !(/^\d+$/.test(freshId) || (/^\d{4}$/.test(companyCode) && /^\d{1,6}$/.test(sequence)))) {
        throw new Error('GC 공고에서 회사명, 제목, 마감일 또는 고유 번호를 확인하지 못했어요.');
      }
      const legacyId = `${companyCode}${sequence.padStart(6, '0')}0010`;
      const id = freshId ? `${source.key}-${freshId}` : `${source.key}-legacy-${legacyId}`;
      const url = freshId ? `${detailUrl}${freshId}/` : `https://careers.gccorp.com/re_view.jsp?RE_SEQ=${legacyId}`;
      jobs.set(id, {
        id, company, role, url, precise: true, source: source.name, industry: source.industry,
        level: ['신입', '경력'].includes(posting.NEW_CAR_NM) ? posting.NEW_CAR_NM : '미표기',
        keywords: posting.RE_FIELD_NM?.trim(),
        deadline: end === '9999.12.31' ? '채용 시 마감' : `${end} 마감`,
      });
    }
  }
  return [...jobs.values()];
}
