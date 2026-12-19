const profiles = {
  dongwon: { host: 'https://careers.dongwon.com', companyId: 'fb08f820-7bed-11f0-9bbd-83d325351fa0', pageSize: 10 },
  ab180: { host: 'https://recruit.ab180.co', companyId: 'dab31690-f51a-11f0-82d7-69b90bd91b4e', pageSize: 20 },
  founders: { host: 'https://thefounders.careers', companyId: '6ca5a3b0-32b8-11ee-b38b-1bf6ee1cc4b6', pageSize: 20 },
};
const industries = {
  넥스트로: '물류', 동원로엑스: '물류 · 운송', 동원산업: '수산 · 식품',
  동원에프앤비: '식품', 동원홈푸드: '식품 · 급식', 동원시스템즈: '포장재 · 소재',
  동원건설산업: '건설',
};
const deadlineFormat = new Intl.DateTimeFormat('sv-SE', {
  timeZone: 'Asia/Seoul', year: 'numeric', month: '2-digit', day: '2-digit',
  hour: '2-digit', minute: '2-digit',
});

function deadline(posting) {
  if (posting.deadlineType === 'open_ended') return '상시 모집';
  if (posting.deadlineType === 'until_filled') return '채용 시 마감';
  const end = Date.parse(posting.reception.endAt);
  if (!Number.isFinite(end)) throw new Error('공고의 마감일을 확인하지 못했어요.');
  return `${deadlineFormat.format(end)} 마감`;
}

export async function readNinehireJobs(source, { request = fetch } = {}) {
  if (!Object.hasOwn(profiles, source.adapter)) throw new Error('지원하지 않는 채용 출처입니다.');
  const { host, companyId, pageSize } = profiles[source.adapter];
  const seen = new Set();
  const jobs = [];
  let count;
  for (let page = 1; count === undefined || (page - 1) * pageSize < count; page += 1) {
    const address = new URL('/_backend/identity-access/homepage/recruitments', host);
    address.search = new URLSearchParams({ companyId, page: String(page), countPerPage: String(pageSize), order: 'created_at_desc' });
    const response = await request(address, { signal: AbortSignal.timeout(12000), headers: { Accept: 'application/json' } });
    if (!response.ok) throw new Error(`채용 목록 HTTP ${response.status}`);
    const data = await response.json();
    if (!Number.isSafeInteger(data?.count) || data.count < 0 || data.count > 500 || !Array.isArray(data.results)) {
      throw new Error('채용 목록 응답 형식이 변경됐어요.');
    }
    count ??= data.count;
    if (data.count !== count || data.results.length !== Math.min(pageSize, count - (page - 1) * pageSize)) {
      throw new Error('조회 중 채용 목록이 바뀌었어요.');
    }
    for (const posting of data.results) {
      const key = posting.addressKey;
      const role = (posting.externalTitle || posting.title)?.trim();
      if (!/^[a-zA-Z0-9]+$/.test(key ?? '') || !role || seen.has(key) ||
          typeof posting.reception?.canSubmit !== 'boolean') {
        throw new Error('공고의 제목, 접수 상태 또는 고유 번호를 확인하지 못했어요.');
      }
      seen.add(key);
      if (!posting.reception.canSubmit || posting.status !== 'in_progress' || posting.jobPostingIsActive === false) continue;
      if (/인재\s*풀|인재\s*등록|talent\s*pool|커피\s*챗|coffee\s*chat/i.test(role)) continue;
      const company = source.adapter === 'dongwon' ? /^\[([^\]]+)\]/.exec(role)?.[1]?.trim() || source.company : source.company;
      const type = posting.career?.type;
      const level = type === 'experienced' && posting.career.range?.over !== 0 ? '경력'
        : type === 'newcomer' ? '신입' : '미표기';
      const keywords = [posting.jobGroup?.title, posting.jobTask?.title]
        .filter((value) => typeof value === 'string' && value.trim()).join(' · ');
      jobs.push({
        id: `${source.key}-${key}`, role, company, level, keywords,
        industry: Object.hasOwn(industries, company) ? industries[company] : source.industry,
        source: source.name, deadline: deadline(posting), precise: true,
        url: `${host}/job_posting/${key}`,
      });
    }
  }
  return jobs;
}

export const readDongwonJobs = readNinehireJobs;
