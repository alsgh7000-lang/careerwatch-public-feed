import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';

const defaultPath = new URL('./company-roster.csv', import.meta.url);
const legalName = /주식회사|유한회사|\(주\)|\(유\)|㈜/g;
const sourceNames = { ftc: '공정거래위원회', mme: '중견기업 정보마당' };

function nameKey(name) {
  return name.normalize('NFKC').replace(legalName, '').toLowerCase().replace(/\s+/g, '');
}

function groupKey(group) {
  const key = nameKey(group);
  return { 에스케이: 'sk', 엘지: 'lg', 현대자동차그룹: '현대자동차', 중견기업후보: '중견기업' }[key] ?? key;
}

function csvRows(csv) {
  const rows = [];
  let row = [];
  let value = '';
  let quoted = false;
  const input = csv.replace(/^\uFEFF/, '');
  for (let index = 0; index < input.length; index += 1) {
    const character = input[index];
    if (quoted) {
      if (character === '"' && input[index + 1] === '"') {
        value += '"';
        index += 1;
      } else if (character === '"') quoted = false;
      else value += character;
    } else if (character === '"' && !value) quoted = true;
    else if (character === ',') {
      row.push(value.trim());
      value = '';
    } else if (character === '\n' || character === '\r') {
      if (character === '\r' && input[index + 1] === '\n') index += 1;
      row.push(value.trim());
      if (row.some(Boolean)) rows.push(row);
      row = [];
      value = '';
    } else value += character;
  }
  if (quoted) throw new Error('기업 명단 CSV에서 닫히지 않은 따옴표를 찾았습니다.');
  row.push(value.trim());
  if (row.some(Boolean)) rows.push(row);
  return rows;
}

export function parseRoster(csv, defaultSource) {
  const companyHeaders = ['기업명', '회사명', '소속회사명', '계열회사명', '법인명'];
  const rows = csvRows(csv);
  const normalized = (key) => key.normalize('NFKC').replace(/\s+/g, '');
  const headerRow = rows.findIndex((row) => row.some((value) => companyHeaders.includes(normalized(value))));
  if (headerRow === -1) throw new Error('기업명 또는 소속회사명 열이 있는 UTF-8 CSV가 필요합니다.');
  const headers = rows[headerRow].map(normalized);
  const position = (labels) => headers.findIndex((value) => labels.includes(value));
  const companyIndex = position(companyHeaders);
  const groupIndex = position(['기업집단명', '기업집단', '그룹', '집단명']);
  const sourceIndex = position(['출처', '명단출처']);
  const expiryIndex = position(['유효기간', '확인서유효기간']);
  const records = [];
  for (const row of rows.slice(headerRow + 1)) {
    const company = row[companyIndex];
    if (!company || companyHeaders.includes(normalized(company)) || /^(?:합계|총계|소계|전체|비고)$/.test(company)) continue;
    const sourceText = row[sourceIndex] || defaultSource || (groupIndex >= 0 ? 'ftc' : 'mme');
    const source = /공정거래위원회|기업집단포털|^ftc$/i.test(sourceText) ? 'ftc' : /중견기업\s*정보마당|^mme$/i.test(sourceText) ? 'mme' : null;
    if (!source) throw new Error(`지원하지 않는 기업 명단 출처입니다: ${sourceText}`);
    const group = row[groupIndex] || (source === 'mme' ? '중견기업' : '기업집단 미기재');
    records.push({ company, group, source, validity: row[expiryIndex] || undefined });
  }
  return records;
}

export async function loadRoster(files = []) {
  const bundled = await readFile(defaultPath, 'utf8');
  const imported = await Promise.all(files.map(async (path) => parseRoster(await readFile(path, 'utf8'))));
  return [...parseRoster(bundled), ...imported.flat()];
}

export function buildCoverage(configured, imported, state = {}, errors = {}) {
  const companies = new Map();
  const identity = (group, company) => `${groupKey(group)}:${nameKey(company)}`;
  for (const source of configured) {
    const { key, group, company, url, adapter } = source;
    const last = state[key];
    const status = errors[key] ? 'failed' : last?.checkedAt ? 'collected' : adapter ? 'scheduled' : 'source';
    companies.set(identity(group, company), { key, group, company, url, scheduled: Boolean(adapter), status, checkedAt: last?.checkedAt, jobs: last?.jobs?.length, error: errors[key] });
  }
  for (const row of imported) {
    const id = identity(row.group, row.company);
    const previous = companies.get(id);
    const source = sourceNames[row.source];
    if (previous) {
      const rosterSources = [...new Set([...(previous.rosterSources ?? []), source])];
      const validity = [previous.validity, row.validity].filter(Boolean).sort().at(-1);
      companies.set(id, { ...previous, rosterSources, validity });
    } else {
      const key = createHash('sha256').update(id).digest('hex').slice(0, 20);
      companies.set(id, { key: `roster-${key}`, company: row.company, group: row.group, rosterSources: [source], validity: row.validity, scheduled: false, status: 'roster' });
    }
  }
  return [...companies.values()].sort((left, right) => left.group.localeCompare(right.group, 'ko') || left.company.localeCompare(right.company, 'ko'));
}

const statuses = { collected: '수집 확인', failed: '최근 조회 실패', scheduled: '자동 조회 대기', source: '공식 채용 출처 등록', roster: '기업 명단 등록' };
const escape = (value) => String(value ?? '').replace(/[&<>"']/g, (key) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[key]);

export function coveragePage(entries, params) {
  const query = (params.get('q') ?? '').trim().slice(0, 100);
  const status = params.get('status') ?? '';
  const filtered = entries.filter((entry) => (!status || entry.status === status) && `${entry.group} ${entry.company}`.toLowerCase().includes(query.toLowerCase()));
  const pageSize = 30;
  const lastPage = Math.max(1, Math.ceil(filtered.length / pageSize));
  const requested = Number.parseInt(params.get('page') ?? '1', 10);
  const page = Math.max(1, Math.min(lastPage, Number.isNaN(requested) ? 1 : requested));
  const path = (number) => escape(`/companies?${new URLSearchParams({ q: query, status, page: String(number) })}`);
  const rows = filtered.slice((page - 1) * pageSize, page * pageSize).map((entry) => `<tr>
    <th scope="row">${escape(entry.company)}<small>${escape(entry.group)}</small></th>
    <td>${escape(statuses[entry.status])}${Number.isInteger(entry.jobs) ? `<small>최근 성공 조회 ${entry.jobs}건</small>` : ''}${entry.error ? `<small>${escape(entry.error)}</small>` : ''}</td>
    <td>${entry.url ? `<a href="${escape(entry.url)}" target="_blank" rel="noopener noreferrer">공식 사이트</a>` : '—'}${entry.rosterSources?.length ? `<small>${escape(entry.rosterSources.join(' · '))}</small>` : ''}${entry.validity ? `<small>공개 유효기간 ${escape(entry.validity)}</small>` : ''}</td>
  </tr>`).join('');
  const options = Object.entries(statuses).map(([key, label]) => `<option value="${key}"${key === status ? ' selected' : ''}>${label}</option>`).join('');
  return `<!doctype html><html lang="ko"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>기업별 채용 출처</title><style>
    :root{font:16px system-ui,sans-serif;color:#182a3a;background:#f3f6f8}body{max-width:920px;margin:32px auto;padding:0 20px}h1{font-size:30px;margin:.5em 0}p,small{color:#465e70}form,nav{display:flex;flex-wrap:wrap;gap:10px;align-items:center;margin:20px 0}input,select,button{font:inherit;min-height:42px;padding:6px 10px;border:1px solid #a7b9c6;border-radius:8px;background:white;color:#173043}button{background:#185d58;color:white;cursor:pointer}input{flex:1;min-width:145px}table{border-collapse:collapse;width:100%;background:white}th,td{text-align:left;padding:11px;border-bottom:1px solid #d9e2ea;overflow-wrap:anywhere}thead{background:#e1e9ef}small{display:block;margin-top:4px}a{color:#0c5759}nav{justify-content:space-between}@media(max-width:550px){body{padding:0 10px;margin:20px auto}th,td{padding:7px;font-size:14px}}
  </style></head><body><main><h1>기업별 채용 출처</h1>
  <p>등록 항목 ${entries.length}개 · 자동 조회 ${entries.filter((entry) => entry.scheduled).length}개 · 수집 확인 ${entries.filter((entry) => entry.status === 'collected').length}개</p>
  <form method="get"><label for="q">기업·그룹</label><input id="q" name="q" value="${escape(query)}" placeholder="예: 현대자동차, 한국훼스토"><label for="status">상태</label><select id="status" name="status"><option value="">전체</option>${options}</select><button type="submit">검색</button></form>
  <p>${filtered.length}개 검색 결과</p><table><thead><tr><th scope="col">기업</th><th scope="col">수집 상태</th><th scope="col">출처</th></tr></thead><tbody>${rows || '<tr><td colspan="3">조건에 해당하는 기업이 없어요.</td></tr>'}</tbody></table>
  <nav>${page > 1 ? `<a href="${path(page - 1)}">이전</a>` : '<span></span>'}<span>${page} / ${lastPage}</span>${page < lastPage ? `<a href="${path(page + 1)}">다음</a>` : '<span></span>'}</nav></main></body></html>`;
}
