import { createHash } from 'node:crypto';
import { readNaverJobs } from './naver-jobs.mjs';
import { readGcJobs } from './gc-jobs.mjs';
import { readNinehireJobs } from './dongwon-jobs.mjs';
import { readGreenhouseJobs, supportsGreenhouse } from './greenhouse-jobs.mjs';
import { industryReaders, readIndustryJobs } from './industry-jobs.mjs';
import { createServer } from 'node:http';
import { readFile, rename, writeFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import { spawn } from 'node:child_process';
import { parseArgs } from 'node:util';
import { companyDirectories, companySources, skAffiliates } from './company-sources.mjs';
import { buildCoverage, coveragePage, loadRoster } from './company-roster.mjs';

const interval = 15 * 60 * 1000;
const sources = companySources.filter(({ adapter }) => adapter);

function plain(value) {
  const entities = { amp: '&', quot: '"', apos: "'", nbsp: ' ', lt: '<', gt: '>' };
  return value.replace(/<[^>]+>/g, ' ').replace(/&(#x[\da-f]+|#\d+|\w+);/gi, (original, token) => {
    if (!token.startsWith('#')) return entities[token.toLowerCase()] ?? original;
    const number = token[1]?.toLowerCase() === 'x' ? parseInt(token.slice(2), 16) : Number(token.slice(1));
    return number >= 0 && number <= 0x10ffff ? String.fromCodePoint(number) : original;
  }).replace(/\s+/g, ' ').trim();
}

function job(source, id, role, url, deadline, precise = true) {
  const level = /신입\s*[·/|]\s*경력|경력\s*[·/|]\s*신입/.test(role) ? '미표기'
    : /경력/.test(role) ? '경력' : /신입/.test(role) ? '신입' : '미표기';
  return { id: `${source.key}-${id}`, company: source.company, industry: source.industry, role, level, source: source.name, url, deadline, precise };
}

function samsungTitle(title) {
  const candidates = [...title.matchAll(/삼성\s*SDI/gi)];
  return title.slice(candidates.at(-1)?.index ?? 0).trim();
}

function companyMatches(source, company) {
  return source.key === 'lg' ? /LG\s*에너지솔루션/i.test(company)
    : source.key === 'qcells' ? /큐셀|qcells/i.test(company)
    : /삼성\s*SDI/i.test(company);
}

function postingId(source, link, company = '') {
  if (source.key === 'qcells' && link.hostname === 'qcells.recruiter.co.kr') {
    return /^\/career\/jobs\/(\d+)\/?$/.exec(link.pathname)?.[1];
  }
  if (source.key === 'qcells' && link.hostname === 'www.hanwhain.com' && companyMatches(source, company) &&
      /^\/(?:portal\/)?apply\/recruit\/detail\/?$/.test(link.pathname)) return `hanwha-${link.searchParams.get('rtSeq') ?? ''}`;
  if (source.key === 'lg' && link.hostname === 'careers.lg.com' && link.pathname === '/apply/detail' && companyMatches(source, company)) return link.searchParams.get('id');
  if (source.key === 'samsung' && link.hostname === 'www.samsungcareers.com' && link.pathname.replace(/\/$/, '') === '/hr' && companyMatches(source, company)) return link.searchParams.get('no');
  if (source.adapter === 'mobis' && link.hostname === 'careers.mobis.com' && link.pathname.replace(/\/$/, '') === '/jobs-view') return link.searchParams.get('seq');
  if (source.adapter === 'sk' && link.hostname === 'www.skcareers.com') return /^\/Recruit\/Detail\/(R\d+)\/?$/i.exec(link.pathname)?.[1]?.toUpperCase();
}

function textListing(source, listings, role, level, date, deadline, page) {
  if (!role || [...listings.values()].some((entry) => entry.role.includes(role))) return;
  const id = createHash('sha256').update(`${role.normalize('NFKC').replace(/\s+/g, '')}:${date.replace(/\s+/g, '')}`).digest('hex').slice(0, 24);
  listings.set(id, { ...job(source, id, role, page, deadline, false), level });
}

const cjIndustries = {
  CJ올리브영: '뷰티 · 유통',
  CJ제일제당: '식품 · 바이오',
  CJ푸드빌: '외식 · 베이커리',
  CJ프레시웨이: '식자재 유통 · 급식',
  CJ대한통운: '물류 · 건설',
  'CJ ENM': '콘텐츠 · 엔터테인먼트 · 커머스',
  'CJ CGV': '영화 · 극장 운영',
  'CJ 4DPLEX': '영화 · 콘텐츠',
};

function cjListing(source, link, markup) {
  if (!['recruit.cj.net', 'ams.cj.net'].includes(link.hostname) ||
      !/^\/recruit\/ko\/recruit\/recruit\/(?:detail|bestDetail)\.fo$/.test(link.pathname)) return;
  const id = link.searchParams.get('zz_jo_num');
  if (!id || !/^(?:J)?\d+$/.test(id)) return;
  const company = plain(/<span\b[^>]*\bclass="company"[^>]*>([\s\S]*?)<\/span>/i.exec(markup)?.[1] ?? '');
  const role = plain(/<p\b[^>]*\bclass="tit"[^>]*>([\s\S]*?)<\/p>/i.exec(markup)?.[1]
    ?.replace(/<span\b[^>]*\bico_new\b[^>]*>[\s\S]*?<\/span>/gi, '') ?? '');
  const category = plain(/<span\b[^>]*\bclass="type"[^>]*>([\s\S]*?)<\/span>/i.exec(markup)?.[1] ?? '');
  const closes = plain(/<p\b[^>]*\bclass="period"[^>]*>([\s\S]*?)<\/p>/i.exec(markup)?.[1] ?? '').split('~')[1]?.trim();
  if (!company || !role || !closes) return;
  const industry = Object.hasOwn(cjIndustries, company) ? cjIndustries[company] : source.industry;
  return { ...job({ ...source, company, industry }, id, role, link.href, closes === '채용시까지' ? '채용 시 마감' : `${closes} 마감`),
    level: /^(신입|경력)$/.test(category) ? category : '미표기' };
}

function tossListing(source, link, markup) {
  if (link.hostname !== 'toss.im' || link.pathname !== '/career/job-detail' || !markup.includes('data-job-row-box')) return;
  const id = link.searchParams.get('job_id');
  const subPosition = link.searchParams.get('sub_position_id') || id;
  if (!id || !subPosition || !/^\d+$/.test(id) || !/^\d+$/.test(subPosition)) return;
  const heading = /<p\b[^>]*>([\s\S]*?)<\/p>/i.exec(markup);
  if (!heading) return;
  const role = plain(heading[1]);
  const keywords = plain(markup.slice(heading.index + heading[0].length));
  if (!role || /인재풀|인재 Pool/i.test(`${role} ${keywords}`)) return;
  return { ...job(source, subPosition === id ? id : `${id}-${subPosition}`, role, link.href), keywords };
}

function kyoboListings(source, html) {
  const listings = new Map();
  for (const [, row] of html.matchAll(/<tr\b[^>]*>([\s\S]*?)<\/tr>/gi)) {
    const cells = [...row.matchAll(/<td\b[^>]*>([\s\S]*?)<\/td>/gi)].map((cell) => cell[1]);
    if (cells.length !== 4 || plain(cells[3]) !== '서류접수') continue;
    const posting = /<a\b[^>]*\bhref="javascript:goPage\('KBB',\s*'(\d+)'\)"[^>]*>([\s\S]*?)<\/a>/i.exec(cells[1]);
    const deadline = /^\d{4}\.\d{2}\.\d{2}\s*~\s*(\d{4}\.\d{2}\.\d{2})$/.exec(plain(cells[2]));
    if (!posting || !deadline) continue;
    const [, id, title] = posting;
    const link = new URL('/recr/recruit_info_2.jsp', source.url);
    link.searchParams.set('enter_cd', 'KBB');
    link.searchParams.set('seq', id);
    listings.set(id, job(source, id, plain(title), link.href, `${deadline[1]} 마감`));
  }
  return [...listings.values()];
}

export function extractListings(source, html, page = source.url) {
  const clean = html.replace(/<(script|style)\b[^>]*>[\s\S]*?<\/\1\s*>/gi, '').replace(/<!--[\s\S]*?-->/g, '');
  if (source.adapter === 'kyobobook') return kyoboListings(source, clean);
  const listings = new Map();
  for (const match of clean.matchAll(/<a\s[^>]*href\s*=\s*(["'])(.*?)\1[^>]*>([\s\S]*?)<\/a\s*>/gi)) {
    let link;
    try { link = new URL(plain(match[2]), page); } catch { continue; }
    if (link.protocol !== 'https:') continue;
    if (source.adapter === 'cj' || source.adapter === 'toss') {
      const entry = source.adapter === 'cj' ? cjListing(source, link, match[3]) : tossListing(source, link, match[3]);
      if (entry) listings.set(entry.id, entry);
      continue;
    }
    const title = source.key === 'samsung' ? samsungTitle(plain(match[3])) : plain(match[3]);
    if (title.length < 8 || /^(지원하기|자세히 보기|바로가기|채용공고 보기|more details|view details|apply now)$/i.test(title)) continue;
    const surroundingCard = clean.slice(Math.max(0, match.index - 1000), match.index + match[0].length);
    const sameCard = /<(li|article)\b[^>]*>((?:(?!<\/?(?:li|article)\b)[\s\S])*)$/i.exec(surroundingCard)?.[2] ?? '';
    const id = postingId(source, link, `${title} ${plain(sameCard)}`);
    if (!id || !/^(?:hanwha-|R)?\d+$/.test(id)) continue;
    const origin = id.startsWith('hanwha-') ? { ...source, name: '한화인' } : source;
    if (source.adapter === 'mobis') {
      const deadline = /\d{4}-\d{2}-\d{2}\s*-\s*(\d{4}-\d{2}-\d{2}(?:\s+\d{2}:\d{2})?)$/.exec(title);
      const role = title.slice(0, deadline?.index ?? title.length).replace(/^D\s*[-–]\s*(?:\d+|day)\s*/i, '').trim();
      listings.set(id, job(origin, id, role, link.href, deadline && `${deadline[1]} 마감`));
      continue;
    }
    if (source.adapter === 'sk') {
      const affiliates = skAffiliates.filter(({ names }) => names.test(`${title} ${plain(sameCard)}`));
      const company = affiliates.length === 1 ? affiliates[0] : { company: 'SK그룹 · 공고에서 회사 확인', industry: source.industry };
      const entry = job({ ...origin, company: company.company, industry: company.industry }, id, title, link.href);
      listings.set(id, entry);
      continue;
    }
    listings.set(id, job(origin, id, title, link.href));
  }

  if (source.key === 'samsung') {
    const matchingRoles = new Set([...listings.values()].map(({ role }) => role));
    for (const match of plain(clean).matchAll(/(삼성\s*SDI[^<>]{1,140}?채용(?:\s*\([^)]{1,90}\))?)\s+(경력|신입|인턴)\s+(\d{4}\.\s*\d{1,2}\.\s*\d{1,2})\s*~\s*(\d{4}\.\s*\d{1,2}\.\s*\d{1,2})/gi)) {
      const [, capturedRole, category, posted, closes] = match;
      const role = samsungTitle(capturedRole);
      if ([...matchingRoles].some((linked) => linked.includes(role))) continue;
      textListing(source, listings, role, category === '인턴' ? '미표기' : category, posted, `${closes} 마감`, page);
    }
  }
  if (source.key === 'lg') {
    for (const [, role, category] of plain(clean).matchAll(/LG\s*에너지솔루션\s+D\s*[-–]\s*(?:\d+|DAY)\s+(.{8,160}?)\s+(신입\/경력|신입|경력|인턴)(?=\s+(?:경영지원|영업|연구|생산|품질|고객서비스|기획|구매|안전|IT|R&D|디자인|마케팅|제조|사무|개발))/gi)) {
      textListing(source, listings, role, /^(신입|경력)$/.test(category) ? category : '미표기', '', undefined, page);
    }
  }
  if (source.key === 'qcells' && new URL(page).hostname === 'www.hanwha.co.kr') {
    const groupSource = { ...source, name: '한화그룹 채용공고' };
    for (const [, category, role, posted, closes] of plain(clean).matchAll(/한화솔루션\s*\/\s*큐셀\s*(신입|경력|인턴)\s*(?:정규직|계약직|인턴)\s*(.{8,180}?)\s*시작일\s*(\d{4}\.\d{2}\.\d{2})\s*~\s*종료일\s*(\d{4}\.\d{2}\.\d{2})/g)) {
      textListing(groupSource, listings, role, category === '인턴' ? '미표기' : category, posted, `${closes} 마감`, page);
    }
  }
  if (source.adapter === 'hyundai') {
    for (const [, markup] of clean.matchAll(/<li\b[^>]*>((?:(?!<li\b)[\s\S])*?)<\/li\s*>/gi)) {
      const posting = /^(.{4,180}?)\s+(D\s*[-–]\s*\d+|D\s*[-–]\s*DAY|채용\s*시까지)\s*(#[\s\S]{4,500})$/i.exec(plain(markup));
      if (!posting) continue;
      const [, role, deadline, tags] = posting;
      if ((tags.match(/#/g) ?? []).length < 4) continue;
      const category = /#\s*(경력|신입)(?=\s|#|$)/.exec(tags)?.[1] ?? '미표기';
      textListing(source, listings, role, category, '', deadline.replace(/\s+/g, ''), page);
    }
  }
  return [...listings.values()];
}

export function mergeSource(previous, jobs, checkedAt) {
  const seen = new Set(previous?.seen ?? []);
  const newJobs = previous ? jobs.filter((listing) => !seen.has(listing.id) && !previous.jobs.some((old) => {
    if (old.id.startsWith('samsung-') && listing.id.startsWith('samsung-')) {
      return samsungTitle(old.role) === samsungTitle(listing.role) && old.deadline === listing.deadline;
    }
    return (!old.precise || !listing.precise) && old.role === listing.role &&
      (!old.deadline || !listing.deadline || old.deadline === listing.deadline);
  })) : [];
  for (const { id } of jobs) seen.add(id);
  return { seen: [...seen], jobs, checkedAt, newJobs };
}

function postingUrl(job) {
  if (job.precise !== true || !job.url) return;
  try {
    const url = new URL(job.url);
    if (url.protocol !== 'https:') return;
    url.hash = '';
    for (const key of [...url.searchParams.keys()]) {
      if (/^utm_/i.test(key) || /^(gclid|fbclid)$/i.test(key)) url.searchParams.delete(key);
    }
    url.searchParams.sort();
    url.pathname = url.pathname.replace(/\/$/, '');
    return url.href;
  } catch {
    return undefined;
  }
}

function uniquePostings(bySource, errors) {
  const jobs = [];
  const indexes = new Map();
  for (const [source, entry] of Object.entries(bySource)) {
    for (const job of entry.jobs) {
      const url = postingUrl(job);
      const existing = url && indexes.get(url);
      if (!existing) {
        if (url) indexes.set(url, { source, index: jobs.length });
        jobs.push(job);
      } else if (errors[existing.source] && !errors[source]) {
        jobs[existing.index] = job;
        indexes.set(url, { source, index: existing.index });
      }
    }
  }
  return { jobs, indexes };
}

async function fetchPage(url, request) {
  const response = await request(url, {
    signal: AbortSignal.timeout(12000),
    headers: { Accept: 'text/html', 'Accept-Language': 'ko-KR,ko;q=0.9' },
  });
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  return response.text();
}

const hanwhaCareers = 'https://www.hanwha.co.kr/careers.do';

function sourceRequest(source, transport) {
  const allowed = new Set([new URL(source.url).origin]);
  if (supportsGreenhouse(source.adapter)) allowed.add('https://boards-api.greenhouse.io');
  if (source.key === 'qcells') allowed.add(new URL(hanwhaCareers).origin);

  return async (url, options = {}) => {
    let target = new URL(url);
    for (let redirects = 0; redirects <= 4; redirects += 1) {
      if (!allowed.has(target.origin) || target.username || target.password) {
        throw new Error('등록된 채용 사이트 외부로 이동하는 요청을 중지했어요.');
      }
      const response = await transport(target, { ...options, redirect: 'manual' });
      const location = response.headers.get('location');
      if (![301, 302, 303, 307, 308].includes(response.status) || !location) return response;
      await response.body?.cancel();
      if (options.method && options.method !== 'GET') throw new Error('채용 목록 요청이 다른 주소로 이동했어요.');
      target = new URL(location, target);
    }
    throw new Error('채용 사이트 주소가 여러 번 변경됐어요.');
  };
}

export async function readSource(source, { request: transport = fetch } = {}) {
  const request = sourceRequest(source, transport);
  if (source.adapter === 'naver') return readNaverJobs(source, { request });
  if (source.adapter === 'gc') return readGcJobs(source, { request });
  if (['dongwon', 'ab180', 'founders'].includes(source.adapter)) return readNinehireJobs(source, { request });
  if (supportsGreenhouse(source.adapter)) return readGreenhouseJobs(source, { request });
  if (Object.hasOwn(industryReaders, source.adapter)) return readIndustryJobs(source, { request });

  const pages = source.key === 'qcells'
    ? [source.url, hanwhaCareers, new URL('/career/home', source.url).href]
    : [source.url];
  let receivedPage = false;
  let transportError;
  for (const address of pages) {
    try {
      const html = await fetchPage(address, request);
      receivedPage = true;
      const jobs = extractListings(source, html, address);
      if (jobs.length) return jobs;
    } catch (error) {
      transportError = error;
    }
  }
  if (!receivedPage && transportError) throw transportError;
  throw new Error('공개 페이지에서 공고 목록을 확인하지 못했어요.');
}

export async function startWatch({
  port = 8097, host = '127.0.0.1', allowedOrigin = 'http://localhost:8096',
  publishDirectory = true, statePath = '.career-watch.json', load = readSource,
  pollInterval = interval, autoStart = true, rosterFiles = [], mobilePushConfig, mobilePushRequest, mobilePushClock,
} = {}) {
  const roster = await loadRoster(rosterFiles);
  const totalCompanies = buildCoverage(companySources, roster).length;
  const dispatchMobile = mobilePushConfig ? await (await import('./mobile-push.mjs')).createMobilePush({
    configPath: mobilePushConfig, statePath: `${statePath}.push`, request: mobilePushRequest, clock: mobilePushClock,
  }) : null;
  let state;
  try { state = JSON.parse(await readFile(statePath, 'utf8')); }
  catch (error) {
    if (error.code !== 'ENOENT') throw error;
    state = { bySource: {}, events: [] };
  }
  let running = false;
  let outcomes = state.lastCheck?.errors ?? {};

  async function scan() {
    if (running) return;
    running = true;
    try {
      const next = structuredClone(state);
      const checks = [];
      for (let start = 0; start < sources.length; start += 3) {
        checks.push(...await Promise.allSettled(sources.slice(start, start + 3).map((source) => load(source))));
      }
      const checkedAt = new Date().toISOString();
      const knownUrls = new Set([
        ...Object.values(state.bySource).flatMap(({ jobs }) => jobs.map(postingUrl)),
        ...state.events.map(({ job }) => postingUrl(job)),
      ].filter(Boolean));
      outcomes = {};
      checks.forEach((check, index) => {
        const { key } = sources[index];
        if (check.status === 'rejected') {
          outcomes[key] = check.reason?.message || '접속 오류';
          console.log(`${sources[index].company}: ${outcomes[key]}`);
          return;
        }
        const { newJobs, ...entry } = mergeSource(next.bySource[key], check.value, checkedAt);
        next.bySource[key] = entry;
        const distinctNewJobs = newJobs.filter((job) => {
          const url = postingUrl(job);
          if (!url) return true;
          if (knownUrls.has(url)) return false;
          knownUrls.add(url);
          return true;
        });
        next.events.unshift(...distinctNewJobs.map((job) => ({ job, detectedAt: checkedAt })));
        console.log(`${sources[index].company}: 공고 ${entry.jobs.length}건 확인, 새 공고 ${distinctNewJobs.length}건`);
      });
      next.events = next.events.slice(0, 100);
      next.lastCheck = { checkedAt, errors: outcomes };
      await writeFile(`${statePath}.tmp`, JSON.stringify(next), 'utf8');
      await rename(`${statePath}.tmp`, statePath);
      state = next;
      if (dispatchMobile) {
        await dispatchMobile(state.events).catch(() => console.error('휴대폰 푸시 상태를 저장하지 못했습니다.'));
      }
    } finally {
      running = false;
    }
  }

  const server = createServer((request, response) => {
    const url = new URL(`http://localhost${request.url?.startsWith('/') ? request.url : '/invalid'}`);
    if (request.method === 'GET' && url.pathname === '/healthz') {
      response.writeHead(200, { 'Cache-Control': 'no-store', 'Content-Type': 'application/json' });
      response.end(JSON.stringify({ ok: true, checkedAt: state.lastCheck?.checkedAt }));
      return;
    }
    if (publishDirectory && request.method === 'GET' && (url.pathname === '/' || url.pathname === '/companies')) {
      response.setHeader('Cache-Control', 'no-store');
      response.setHeader('Content-Type', 'text/html; charset=utf-8');
      response.end(coveragePage(buildCoverage(companySources, roster, state.bySource, outcomes), url.searchParams));
      return;
    }
    if (request.method !== 'GET' || url.pathname !== '/watch') {
      response.writeHead(404).end();
      return;
    }
    const origin = request.headers.origin;
    if (origin && allowedOrigin &&
        (origin === allowedOrigin || (allowedOrigin === 'http://localhost:8096' && origin === 'http://127.0.0.1:8096'))) {
      response.setHeader('Access-Control-Allow-Origin', request.headers.origin);
      response.setHeader('Vary', 'Origin');
    }
    response.setHeader('Cache-Control', 'no-store');
    response.setHeader('Content-Type', 'application/json; charset=utf-8');
    const { jobs, indexes } = uniquePostings(state.bySource, outcomes);
    const sentEvents = new Set();
    const events = state.events.flatMap((event) => {
      const match = indexes.get(postingUrl(event.job));
      const job = match ? jobs[match.index] : event.job;
      const key = postingUrl(job) ?? job.id;
      if (sentEvents.has(key)) return [];
      sentEvents.add(key);
      return [{ ...event, job }];
    });
    response.end(JSON.stringify({
      running,
      checkedAt: state.lastCheck?.checkedAt,
      mobilePushConfigured: Boolean(dispatchMobile),
      totalCompanies,
      companyDirectory: publishDirectory ? `http://127.0.0.1:${server.address().port}/companies` : undefined,
      sources: sources.map(({ key, company }) => ({ key, company, error: outcomes[key], checkedAt: state.bySource[key]?.checkedAt })),
      coverage: companySources.map(({ key, group, company, url, adapter }) => ({ key, group, company, url, scheduled: Boolean(adapter) })),
      directories: companyDirectories,
      jobs,
      events,
    }));
  });
  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(port, host, resolve);
  });
  const run = () => void scan().catch((error) => console.error('공고 확인 실패:', error.message));
  if (pollInterval !== null) {
    const timer = setInterval(run, pollInterval);
    server.once('close', () => clearInterval(timer));
  }
  if (autoStart) run();
  return { server, scan };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { values } = parseArgs({ options: { preview: { type: 'boolean' }, roster: { type: 'string', multiple: true }, 'push-config': { type: 'string' } } });
  const { server } = await startWatch({ rosterFiles: values.roster ?? [], mobilePushConfig: values['push-config'] });
  console.log(`채용 정보 확인 서버 실행 중: http://127.0.0.1:${server.address().port}/watch`);
  console.log(`기업 수집 현황: http://127.0.0.1:${server.address().port}/companies`);
  if (values.preview) {
    const preview = spawn(process.execPath, ['node_modules/expo/bin/cli', 'serve', 'preview-web-v12', '--port', '8096'], {
      env: { ...process.env, EXPO_NO_TELEMETRY: '1', EXPO_OFFLINE: '1' },
      stdio: 'inherit', windowsHide: true,
    });
    preview.once('exit', (code) => {
      server.close();
      process.exitCode = code ?? 0;
    });
    process.once('SIGINT', () => {
      preview.kill();
      server.close();
    });
  }
}
