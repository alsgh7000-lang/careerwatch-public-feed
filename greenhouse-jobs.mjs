const sources = {
  coupang: { board: 'coupang', detailOrigin: 'https://www.coupang.jobs' },
  krafton: { board: 'krafton' },
  pubg: { board: 'pubgcorporation' },
  moloco: { board: 'moloco' },
  delight: { board: 'get-delight' },
  daangn: { board: 'daangn', origin: 'https://careers.daangn.com', listPath: '/jobs/' },
  furiosaai: { board: 'furiosaai', origin: 'https://furiosa.ai', listPath: '/careers' },
};

export function supportsGreenhouse(adapter) {
  return Object.hasOwn(sources, adapter);
}

async function read(url, request) {
  const response = await request(url, { signal: AbortSignal.timeout(15000) });
  if (!response.ok) throw new Error(`채용 목록 HTTP ${response.status}`);
  return response;
}

export async function readGreenhouseJobs(source, { request = fetch } = {}) {
  if (!supportsGreenhouse(source.adapter)) throw new Error('지원하지 않는 채용 출처입니다.');
  const { board, origin, listPath, detailOrigin } = sources[source.adapter];
  const response = await read(`https://boards-api.greenhouse.io/v1/boards/${board}/jobs`, request);
  const data = await response.json();
  if (!Array.isArray(data?.jobs) || data.meta?.total !== data.jobs.length) {
    throw new Error('공식 채용 목록을 끝까지 읽지 못했어요.');
  }

  const postings = new Map();
  for (const item of data.jobs) {
    if (!Number.isSafeInteger(item?.id) || postings.has(item.id) ||
        typeof item.title !== 'string' || !item.title.trim() || typeof item.location?.name !== 'string') {
      throw new Error('공고의 제목, 위치 또는 고유 번호를 확인하지 못했어요.');
    }
    postings.set(item.id, item);
  }
  const list = [...postings.values()].filter((item) => item.internal_job_id != null &&
    !/인재\s*풀|인재\s*등록|채용\s*관심\s*등록|expression\s+of\s+interest|fellowship\s+program|talent\s*pool|커피\s*챗|coffee\s*chat/i.test(item.title) &&
    /seoul|south korea|republic of korea|대한민국|서울|성남|판교|경기|korea/i.test(item.location.name));
  const details = list.length && origin ? await readCustomLinks(source, origin, listPath, request) : new Map();
  return list.map(({ id, title, location, absolute_url }) => ({
    id: `${source.key}-${id}`, company: source.company, industry: source.industry, source: source.name,
    role: title.trim(), keywords: location.name, openInSource: true,
    level: /신입/.test(title) && !/경력/.test(title) ? '신입' : /경력/.test(title) && !/신입|무관/.test(title) ? '경력' : '미표기',
    url: details.get(id) ?? officialDetailUrl(absolute_url, detailOrigin, id) ?? `https://job-boards.greenhouse.io/${board}/jobs/${id}`, precise: true,
  }));
}

function officialDetailUrl(value, origin, id) {
  if (!origin || typeof value !== 'string') return;
  try {
    const url = new URL(value);
    if (url.origin === origin && url.searchParams.get('gh_jid') === String(id)) return url.href;
  } catch { /* Use the Greenhouse posting URL if the custom address is invalid. */ }
}

async function readCustomLinks(source, origin, listPath, request) {
  const details = new Map();
  const html = await (await read(new URL(listPath, origin), request)).text();
  for (const [, href] of html.matchAll(/href="([^"]+)"/gi)) {
    const url = new URL(href.replaceAll('&amp;', '&'), origin);
    if (url.origin !== origin) continue;
    const id = source.adapter === 'daangn' ? /^\/jobs\/role\/(\d+)\/?$/.exec(url.pathname)?.[1]
      : url.pathname.startsWith('/career/') ? url.searchParams.get('gh_jid') : null;
    if (id && /^\d+$/.test(id)) details.set(Number(id), url.href);
  }

  return details;
}
