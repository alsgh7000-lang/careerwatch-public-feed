const decoder = { amp: '&', quot: '"', apos: "'", nbsp: ' ', lt: '<', gt: '>' };

function text(markup) {
  return (markup ?? '').replace(/<[^>]+>/g, ' ').replace(/&(#x[\da-f]+|#\d+|\w+);/gi, (entity, code) => {
    if (!code.startsWith('#')) return decoder[code.toLowerCase()] ?? entity;
    const number = code[1]?.toLowerCase() === 'x' ? parseInt(code.slice(2), 16) : Number(code.slice(1));
    return number > 0 && number <= 0x10ffff ? String.fromCodePoint(number) : entity;
  }).replace(/\s+/g, ' ').trim();
}

function normalizedLevel(label) {
  if (/^경력(?:직)?$/.test(label)) return '경력';
  if (/^신입(?:직)?$/.test(label)) return '신입';
  return '미표기';
}

function listing(source, id, role, url, extra) {
  if (!role) throw new Error('채용공고 제목을 확인하지 못했어요.');
  return {
    id: `${source.key}-${id}`, company: source.company, source: source.name,
    industry: source.industry, role, url: url.href, precise: true, level: '미표기', ...extra,
  };
}

async function page(url, request = fetch) {
  const response = await request(url, { signal: AbortSignal.timeout(12000) });
  if (!response.ok) throw new Error(`채용 사이트 HTTP ${response.status}`);
  return response;
}

function rows(html) {
  return [...html.matchAll(/<tr\b[^>]*>([\s\S]*?)<\/tr>/gi)]
    .map(([, row]) => [...row.matchAll(/<td\b[^>]*>([\s\S]*?)<\/td>/gi)].map(([, cell]) => cell));
}

const ktAffiliates = {
  KT: ['KT', '통신 · ICT'],
  'kt netcore': ['KT넷코어', '통신망 · ICT'],
  'kt service남부': ['KT서비스남부', '통신 · 네트워크'],
  'kt service북부': ['KT서비스북부', '통신 · 네트워크'],
  'kt cloud': ['KT클라우드', '클라우드 · 데이터센터'],
  'kt STUDIO GENIE': ['KT스튜디오지니', '영상 · 콘텐츠'],
  'kt alpha': ['KT알파', '유통 · 커머스'],
  'kt telecop': ['KT텔레캅', '보안 · 경비'],
  'kt estate': ['KT에스테이트', '부동산 · 건설'],
  'kt nasmedia': ['나스미디어', '광고 · 미디어'],
  'kt p&m': ['KT P&M', '통신전력 · 설비'],
};

async function readKt(source, request) {
  const jobs = [];
  const seen = new Set();
  const api = new URL('/api/recruit', source.url);
  for (let number = 1; number <= 10; number += 1) {
    api.search = new URLSearchParams({
      currentPage: String(number), pageSize: '50', isInProgress: 'true', isContainsContents: 'false',
    });
    const result = await (await page(new URL(api), request)).json();
    if (result?.isSuccess !== true || !Array.isArray(result.data) || result.data.length > 50) {
      throw new Error('KT 채용 목록의 응답 형식이 변경됐어요.');
    }
    for (const item of result.data) {
      const id = String(item.recruitNoticeSn ?? '');
      if (!/^\d+$/.test(id) || seen.has(id) || typeof item.isInTime !== 'boolean') {
        throw new Error('KT 채용 목록 페이지가 바뀌었거나 공고 번호를 확인하지 못했어요.');
      }
      seen.add(id);
      if (!item.isInTime || !item.isPost || !item.isInProgress || item.isTimeOver) continue;
      const role = text(item.title || item.recruitNoticeName);
      if (/인재\s*풀|talent\s*pool/i.test(role)) continue;
      const name = text(item.company);
      const [company, industry] = Object.hasOwn(ktAffiliates, name) ? ktAffiliates[name] : [name || source.company, source.industry];
      const officialPosting = /^https:\/\/kt\.recruiter\.co\.kr\/career\/jobs\/\d+\/?$/.test(item.recruitNoticeUrl ?? '');
      const url = officialPosting ? new URL(item.recruitNoticeUrl) : new URL(`/careers/${id}`, source.url);
      const end = item.receiveEndDatetime;
      if (typeof end !== 'string' || !/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/.test(end)) {
        throw new Error('KT 공고의 마감일을 확인하지 못했어요.');
      }
      const keywords = (item.recruitSectorList ?? []).map((sector) => text(sector.recruitSectorName)).filter(Boolean).join(' · ');
      jobs.push(listing(source, id, role, url, {
        company, industry, keywords, deadline: `${end.slice(0, 16)} 마감`, level: normalizedLevel(item.recruitClassName),
      }));
    }
    if (result.data.length < 50) return jobs;
  }
  throw new Error('KT 공식 채용 목록의 끝을 확인할 수 없어요.');
}

const pwcKeywords = { Assurance: '회계감사 · 기업자문', Tax: '세무 · 조세', Deals: '재무자문 · 실사' };

async function readPwc(source, request, now) {
  const html = await (await page(source.url, request)).text();
  const today = new Date(now + 9 * 60 * 60 * 1000).toISOString().slice(0, 10);
  const result = new Map();
  let recognized = 0;
  for (const [title, department, career, deadline] of rows(html)) {
    const href = /href="(\/kr\/ko\/career\/experienced\/(r\d+(?:-\d+)?)\.html)"/i.exec(title ?? '');
    if (!href || !deadline) continue;
    recognized += 1;
    const closing = text(deadline);
    const date = /^(\d{4})년\s*(\d{1,2})월\s*(\d{1,2})일/.exec(closing);
    const openEnded = /^채용\s*시\s*마감$/.test(closing);
    if (!date && !openEnded) continue;
    const end = date && `${date[1]}-${date[2].padStart(2, '0')}-${date[3].padStart(2, '0')}`;
    if (end && end < today) continue;
    const category = text(department);
    result.set(href[2], listing(source, href[2], text(title), new URL(href[1], source.url), {
      level: normalizedLevel(text(career)), deadline: end ? `${end} 마감` : '채용 시 마감',
      keywords: [category, pwcKeywords[category]].filter(Boolean).join(' · '),
    }));
  }
  if (!recognized) throw new Error('삼일PwC 수시채용 목록을 확인하지 못했어요.');
  return [...result.values()];
}

function classSpan(markup, className) {
  return text(new RegExp(`<span[^>]*class="${className}"[^>]*>([\\s\\S]*?)<\\/span>`, 'i').exec(markup)?.[1]);
}

async function readDl(source, request) {
  const jobs = new Map();
  const seenPages = new Set();
  let address = new URL(source.url);
  while (address) {
    if (seenPages.has(address.href) || seenPages.size >= 10) throw new Error('DL이앤씨 채용 목록의 끝을 확인하지 못했어요.');
    seenPages.add(address.href);
    const html = await (await page(address, request)).text();
    const cards = [...html.matchAll(/<a\s+href="([^"]*FieldEmpViewPJ\.do\?[^"]*)"[^>]*>([\s\S]*?)<\/a>/gi)];
    if (!cards.length && !/등록된\s*(?:게시물|채용공고|공고)가?\s*없습니다/.test(text(html))) {
      throw new Error('DL이앤씨 PJT 채용 목록을 확인하지 못했어요.');
    }
    for (const [, href, markup] of cards) {
      if (classSpan(markup, 'status') !== '접수중') continue;
      const url = new URL(text(href), address);
      const id = url.searchParams.get('no_empt_anct');
      const end = classSpan(markup, 'date').split('~').at(-1)?.trim();
      if (!id || !/^\d+$/.test(id) || !/^\d{4}\.\d{2}\.\d{2}$/.test(end ?? '')) {
        throw new Error('DL이앤씨 공고의 마감일 또는 고유 번호를 확인하지 못했어요.');
      }
      const categories = [...markup.matchAll(/<span class="panent">([\s\S]*?)<\/span>/gi)];
      jobs.set(id, listing(source, id, classSpan(markup, 'ttl'), url, {
        level: normalizedLevel(text(categories[1]?.[1])), deadline: end === '9999.12.31' ? '채용 시 마감' : `${end} 마감`,
      }));
    }
    const more = /id="btnMore"\s+href="([^"]+)"/i.exec(html);
    const next = more && new URL(text(more[1]), address);
    if (next && (next.origin !== address.origin || next.pathname !== address.pathname)) {
      throw new Error('DL이앤씨 채용 목록의 다음 주소를 확인하지 못했어요.');
    }
    address = next;
  }
  return [...jobs.values()];
}

async function readSmc(source, request) {
  const jobs = new Map();
  const first = new URL(source.url);
  let last = 1;
  for (let number = 1; number <= last; number += 1) {
    const address = new URL(first);
    if (number > 1) address.searchParams.set('cPage', String(number).padStart(2, '0'));
    const html = await (await page(address, request)).text();
    if (number === 1) {
      const pagination = /<a class="control last" href="[^"]*[?&]cPage=(\d+)"/i.exec(html);
      last = pagination ? Number(pagination[1]) : 1;
      if (last < 1 || last > 15) throw new Error('삼성서울병원 공고 페이지 수를 확인하지 못했어요.');
    }
    let recognized = 0;
    for (const [, career, category, title, dates, , state] of rows(html)) {
      const href = /href="([^"]*recruitNoticeView\.do\?[^"]*)"/i.exec(title ?? '');
      if (!href) continue;
      recognized += 1;
      if (!/진행\s*중/.test(text(state))) continue;
      const url = new URL(text(href[1]), first);
      const id = url.searchParams.get('RECRUIT_CD');
      url.searchParams.delete('cPage');
      const end = text(dates).split('~').at(-1)?.trim();
      if (!id || !/^[a-zA-Z0-9]+$/.test(id) || !/^\d{4}\.\d{2}\.\d{2}$/.test(end ?? '')) {
        throw new Error('삼성서울병원 공고의 마감일 또는 고유 번호를 확인하지 못했어요.');
      }
      jobs.set(id, listing(source, id, text(title), url, {
        level: normalizedLevel(text(career)), keywords: text(category), deadline: `${end} 마감`,
      }));
    }
    if (!recognized && !/등록된\s*(?:게시물|채용공고|공고)가?\s*없습니다/.test(text(html))) {
      throw new Error('삼성서울병원 채용 목록을 확인하지 못했어요.');
    }
  }
  return [...jobs.values()];
}

const tableProfiles = {
  'mona-board': { listingBody: /<table\b[^>]*summary="[^"]*채용공고 목록[^"]*"[^>]*>[\s\S]*?<tbody\b[^>]*>([\s\S]*?)<\/tbody>/i, path: '/kor/recruit/announce/read.do' },
  'glm-board': { listingBody: /<table\b[^>]*class="board-table"[^>]*>[\s\S]*?<tbody\b[^>]*>([\s\S]*?)<\/tbody>/i },
};

function sameSiteLink(markup, address) {
  const href = /<a\b[^>]*href=["']([^"']+)["']/i.exec(markup ?? '')?.[1];
  if (!href) return null;
  const url = new URL(href.replaceAll('&amp;', '&'), address);
  return url.origin === address.origin ? url : null;
}

function openKoreanPeriod(value, now, format) {
  const match = format.exec(value);
  if (!match) throw new Error('채용공고의 접수기간을 확인하지 못했어요.');
  const { startDate, startTime, endDate, endTime } = match.groups;
  const normalize = (date) => date.split(/\s*[-.]\s*/).map((part) => part.padStart(2, '0')).join('-');
  const start = normalize(startDate);
  const end = normalize(endDate);
  const from = Date.parse(`${start}T${startTime ?? '00:00'}:00+09:00`);
  const until = Date.parse(`${end}T${endTime ?? '23:59'}:00+09:00`) + (endTime ? 0 : 60000);
  if (!Number.isFinite(from) || !Number.isFinite(until) || from >= until) {
    throw new Error('채용공고의 접수기간이 올바르지 않아요.');
  }
  return now >= from && now < until ? `${end}${endTime ? ` ${endTime}` : ''} 마감` : null;
}

const tablePeriod = /^(?<startDate>\d{4}-\d{2}-\d{2})(?:\s+(?<startTime>\d{2}:\d{2}))?\s*[~～]\s*(?<endDate>\d{4}-\d{2}-\d{2})(?:\s+(?<endTime>\d{2}:\d{2}))?$/;
const detailPeriod = /^(?<startDate>\d{4}\.\s*\d{1,2}\.\s*\d{1,2})\.?\s*(?:\([월화수목금토일]\))?\s*(?<startTime>\d{2}:\d{2})?\s*[~～]\s*(?<endDate>\d{4}\.\s*\d{1,2}\.\s*\d{1,2})\.?\s*(?:\([월화수목금토일]\))?\s*(?<endTime>\d{2}:\d{2})?$/;

function listedCareer(title) {
  return /경력/.test(title) && !/신입/.test(title) ? '경력' : /신입/.test(title) && !/경력/.test(title) ? '신입' : '미표기';
}

async function readCompanyTable(source, request, now) {
  const isGlm = source.adapter === 'glm-board';
  const profile = tableProfiles[source.adapter];
  const first = new URL(source.url);
  const jobs = new Map();
  const seen = new Set();
  let pageCount = 1;
  let total;
  let pageSize;
  for (let number = 1; number <= pageCount; number += 1) {
    const address = new URL(first);
    if (isGlm && number > 1) address.searchParams.set('page', String(number));
    const response = !isGlm && number > 1
      ? await request(address, {
        method: 'POST', signal: AbortSignal.timeout(12000),
        body: new URLSearchParams({ tg: 'listData', flag: '', pageSize: String(pageSize), pageIndex: String(number), searchCnd: '0', searchWrd: '' }),
      })
      : await page(address, request);
    if (!response.ok) throw new Error(`채용 목록 HTTP ${response.status}`);
    const html = await response.text();
    const body = profile.listingBody.exec(html)?.[1];
    if (!body) throw new Error('회사 홈페이지의 채용공고 표를 찾지 못했어요.');
    const entries = rows(body).filter((cells) => cells.length === 4);
    if (isGlm) {
      const nav = /<ul class="pagination pagination-sm">([\s\S]*?)<\/ul>/i.exec(html)?.[1] ?? '';
      pageCount = Math.max(pageCount, ...[...nav.matchAll(/href="\?page=(\d+)"/gi)].map((match) => Number(match[1])));
    } else {
      const count = /id="totalRows"\s+totalRows=["']?(\d+)/i.exec(html)?.[1];
      if (count === undefined) throw new Error('홈페이지 채용공고 수를 확인하지 못했어요.');
      if (number === 1) {
        total = Number(count);
        pageSize = Number(/var pageSize\s*=\s*(\d+)/i.exec(html)?.[1]);
        if (!Number.isSafeInteger(pageSize) || pageSize < 1) throw new Error('홈페이지 채용공고의 페이지 크기를 확인하지 못했어요.');
        pageCount = Math.max(1, Math.ceil(total / pageSize));
      }
      if (Number(count) !== total || entries.length !== Math.min(pageSize, total - (number - 1) * pageSize)) {
        throw new Error('모나용평 채용공고 목록을 끝까지 확인하지 못했어요.');
      }
    }
    if (pageCount > 12 || (number > 1 && !entries.length)) throw new Error('채용공고 목록을 끝까지 확인하지 못했어요.');
    for (const [, title, period, status] of entries) {
      const url = sameSiteLink(title, address);
      const id = isGlm ? /^\/board\/recruit\/(\d+)\/$/.exec(url?.pathname ?? '')?.[1]
        : url?.pathname === profile.path ? url.searchParams.get('noticeNo') : undefined;
      if (!url || !/^\d+$/.test(id ?? '') || seen.has(id)) throw new Error('채용공고의 원문 주소를 확인하지 못했어요.');
      seen.add(id);
      const state = text(status).replace(/\s/g, '');
      if (!/^(?:진행중|접수중|마감|종료|접수마감|접수예정|예정)$/.test(state)) throw new Error('채용공고의 접수 상태를 확인하지 못했어요.');
      if (!/^(?:진행중|접수중)$/.test(state)) continue;
      const dates = text(period);
      const deadline = dates === '-' ? undefined : openKoreanPeriod(dates, now, tablePeriod);
      if (deadline === null) continue;
      const role = text(title);
      jobs.set(id, listing(source, id, role, url, { deadline, openInSource: true, level: listedCareer(role) }));
    }
  }
  return [...jobs.values()];
}

async function readRailBoard(source, request, now) {
  const first = new URL(source.url);
  const html = await (await page(first, request)).text();
  const count = /id="allNum"[^>]*>\s*(\d+)/i.exec(html)?.[1];
  const body = /<tbody class="allBodyList">([\s\S]*?)<\/tbody>/i.exec(html)?.[1];
  if (count === undefined || body === undefined) throw new Error('홈페이지 채용공고 목록을 찾지 못했어요.');
  const activeStatus = /^(?:D\s*[-–]\s*(?:\d+|day)|접수\s*중)$/i;
  const active = rows(body).filter(([, date]) => activeStatus.test(classSpan(date ?? '', 'cate mr_10 red')));
  if (active.length !== Number(count) || active.length > 40) throw new Error('홈페이지의 접수 중 공고 수가 일치하지 않아요.');
  const jobs = new Map();
  for (const [title] of active) {
    const url = sameSiteLink(title, first);
    const id = url?.pathname === '/employment/stffPbanInfo.do' && url.searchParams.get('stffPbanNo');
    if (!url || !/^\d{4}-\d+$/.test(id || '') || jobs.has(id)) throw new Error('채용공고의 원문 번호를 확인하지 못했어요.');
    const detail = await (await page(url, request)).text();
    const header = /<div class="view_top">([\s\S]*?)<div class="view_cont\b/i.exec(detail)?.[1] ?? '';
    const dateMarkup = /<div class="date">([\s\S]*?)<\/div>/i.exec(header)?.[1];
    const state = classSpan(dateMarkup ?? '', 'cate mr_10 red');
    if (dateMarkup && /<span\b[^>]*>\s*(?:마감|종료)\s*<\/span>/i.test(dateMarkup)) continue;
    if (!activeStatus.test(state)) throw new Error('채용공고 원문의 접수 상태를 확인하지 못했어요.');
    const deadline = openKoreanPeriod(text(dateMarkup.replace(/<span\b[^>]*>[\s\S]*?<\/span>/gi, '')), now, detailPeriod);
    if (!deadline) continue;
    const role = text(/<h3\b[^>]*>([\s\S]*?)<\/h3>/i.exec(header)?.[1]);
    jobs.set(id, listing(source, id, role, url, { deadline, level: listedCareer(role) }));
  }
  return [...jobs.values()];
}

async function readHospitalNotices(source, request, now) {
  const first = new URL(source.url);
  const html = await (await page(first, request)).text();
  const body = /<th[^>]*>[\s\S]*?제목[\s\S]*?<tbody>([\s\S]*?)<\/tbody>/i.exec(html)?.[1]
    ?? /<tbody>\s*<tr class="active">([\s\S]*?)<\/tbody>/i.exec(html)?.[0];
  if (!body || !/\/news2\/\d+\?category=3274/.test(body)) throw new Error('병원 홈페이지의 공지사항 목록을 확인하지 못했어요.');
  const recent = now - 60 * 24 * 60 * 60 * 1000;
  const jobs = new Map();
  const candidates = new Map();
  for (const [, category, title, , published] of rows(body)) {
    if (text(category) !== '채용공고') continue;
    const posted = text(published).replaceAll('.', '-');
    if (!/^\d{4}-\d{2}-\d{2}$/.test(posted) || Date.parse(posted + 'T00:00:00+09:00') < recent) continue;
    const link = sameSiteLink(title, first);
    const id = /^\/news2\/(\d+)$/.exec(link?.pathname ?? '')?.[1];
    const role = text(/<a\b[^>]*>([\s\S]*?)<\/a>/i.exec(title)?.[1]);
    if (!link || !id || !role) throw new Error('병원 공지사항의 공고 원문을 확인하지 못했어요.');
    if (/^\s*\[\s*(?:마감|종료)\s*\]|(?:마감|종료)\s*(?:되었습니다|됐습니다|완료)/.test(role)) continue;
    candidates.set(id, { url: new URL(link.pathname + '?category=3274', first), role });
  }
  if (candidates.size > 12) throw new Error('병원 공지사항의 공고 목록이 예상보다 많아요.');
  const explicitEnd = /(?:접수|지원|서류\s*제출)\s*(?:기간|일정)\s*[:：]?\s*(\d{4}[-.]\s*\d{1,2}[-.]\s*\d{1,2}\.?\s*(?:\([월화수목금토일]\))?\s*(?:\d{2}:\d{2})?)\s*[~～]\s*(\d{4}[-.]\s*\d{1,2}[-.]\s*\d{1,2}\.?\s*(?:\([월화수목금토일]\))?\s*(?:\d{2}:\d{2})?)/;
  for (const [id, { url, role }] of candidates) {
    const detail = await (await page(url, request)).text();
    const match = /<!--BeforeDocument\([\s\S]*?-->([\s\S]*?)<!--AfterDocument\(/i.exec(detail)?.[1];
    if (!match) throw new Error('병원 공지사항의 본문을 확인하지 못했어요.');
    const content = text(match);
    if (/접수\s*(?:마감|종료)\s*(?:되었습니다|됐습니다|완료)/.test(content)) continue;
    const dates = explicitEnd.exec(content);
    if (!dates) continue;
    const period = `${dates[1].trim().replaceAll('-', '.')} ~ ${dates[2].trim().replaceAll('-', '.')}`;
    const deadline = openKoreanPeriod(period, now, detailPeriod);
    if (deadline) jobs.set(id, listing(source, id, role, url, { deadline, level: listedCareer(role) }));
  }
  return [...jobs.values()];
}

export const industryReaders = { kt: readKt, pwc: readPwc, dl: readDl, smc: readSmc,
  'mona-board': readCompanyTable, 'glm-board': readCompanyTable, 'rail-board': readRailBoard, 'hospital-notices': readHospitalNotices,
};

export function readIndustryJobs(source, { request = fetch, now = Date.now() } = {}) {
  if (!Object.hasOwn(industryReaders, source.adapter)) throw new Error('지원하지 않는 채용 출처입니다.');
  return industryReaders[source.adapter](source, request, now);
}
