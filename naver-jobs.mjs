const pageSize = 10;
const endpoint = 'https://recruit.navercorp.com/rcrt/loadJobList.do';

const affiliations = {
  KR: { company: '네이버', industry: '인터넷 · 플랫폼' },
  NB: { company: '네이버클라우드', industry: '클라우드 · IT' },
  WTKR: { company: '네이버웹툰', industry: '웹툰 · 콘텐츠' },
  SN: { company: '스노우', industry: '이미지 · 콘텐츠' },
};

export async function readNaverJobs(source, { request = fetch, now = Date.now() } = {}) {
  const postings = new Map();
  let total;
  for (let offset = 0; total === undefined || offset < total; offset += pageSize) {
    const address = new URL(endpoint);
    address.searchParams.set('firstIndex', String(offset));
    const response = await request(address, {
      signal: AbortSignal.timeout(12000),
      headers: { Accept: 'application/json' },
    });
    if (!response.ok) throw new Error(`네이버 채용 사이트 HTTP ${response.status}`);
    const page = await response.json();
    if (page?.result !== 'Y' || !Number.isSafeInteger(page.totalSize) ||
        page.totalSize < 0 || page.totalSize > 500 || !Array.isArray(page.list)) {
      throw new Error('네이버 채용 목록 응답 형식이 변경됐어요.');
    }
    total ??= page.totalSize;
    if (total !== page.totalSize || page.list.length !== Math.min(pageSize, total - offset)) {
      throw new Error('조회 중 네이버 채용 목록이 바뀌었어요.');
    }
    for (const item of page.list) {
      const id = String(item?.annoId ?? '');
      const role = typeof item?.annoSubject === 'string' ? item.annoSubject.trim() : '';
      const closes = typeof item?.endYmdTime === 'string'
        ? /^(\d{4})\.(\d{2})\.(\d{2}) (\d{2}):(\d{2}):\d{2}$/.exec(item.endYmdTime)
        : null;
      if (!/^\d+$/.test(id) || !role || !closes || postings.has(id)) {
        throw new Error('네이버 공고의 제목, 마감일 또는 고유 번호를 확인하지 못했어요.');
      }
      const [, year, month, day, hour, minute] = closes;
      const closesAt = Date.parse(`${year}-${month}-${day}T${hour}:${minute}:${item.endYmdTime.slice(-2)}+09:00`);
      if (!Number.isFinite(closesAt)) throw new Error('네이버 공고 마감 시간이 올바르지 않아요.');
      const affiliation = Object.hasOwn(affiliations, item.sysCompanyCd) ? affiliations[item.sysCompanyCd] : {
        company: (typeof item.sysCompanyCdNm === 'string' && item.sysCompanyCdNm.trim()) || source.company,
        industry: source.industry,
      };
      const keywords = [item.classCdNm, item.subJobCdNm, item.annoKeyword]
        .filter((value) => typeof value === 'string' && value.trim()).join(' · ');
      const url = new URL('/rcrt/view.do', endpoint);
      url.searchParams.set('annoId', id);
      url.searchParams.set('lang', 'ko');
      postings.set(id, { closesAt, job: {
        id: `${source.key}-${id}`, ...affiliation, role, keywords,
        level: ['신입', '경력'].includes(item.entTypeCdNm) ? item.entTypeCdNm : '미표기',
        source: source.name, deadline: `${year}.${month}.${day} ${hour}:${minute} 마감`,
        precise: true, url: url.href,
      } });
    }
  }
  return [...postings.values()].filter(({ closesAt }) => closesAt > now).map(({ job }) => job);
}
