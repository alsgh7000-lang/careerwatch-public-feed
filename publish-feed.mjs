import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { startWatch } from './career-watch.mjs';

export async function publishFeed({ stateDirectory = '.state', output = 'site', load } = {}) {
  await mkdir(stateDirectory, { recursive: true });
  await mkdir(output, { recursive: true });
  const { server, scan } = await startWatch({
    port: 0,
    statePath: join(stateDirectory, 'watch-state.json'),
    publishDirectory: false,
    autoStart: false,
    pollInterval: null,
    load,
  });
  try {
    await scan();
    const address = `http://127.0.0.1:${server.address().port}/watch`;
    const response = await fetch(address);
    if (!response.ok) throw new Error(`Local feed returned HTTP ${response.status}`);
    const feed = await response.json();
    if (!feed.sources.some(({ checkedAt, error }) => checkedAt && !error)) {
      throw new Error('No official source responded successfully. Keep the existing published feed.');
    }
    const publicFeed = {
      ...feed,
      sources: feed.sources.map((source) => ({
        ...source,
        ...(source.error ? { error: '공식 채용 사이트 확인 실패' } : {}),
      })),
    };
    await writeFile(join(output, 'watch.json'), JSON.stringify(publicFeed), 'utf8');
    await writeFile(join(output, 'index.html'), '<!doctype html><html lang="ko"><meta charset="utf-8"><title>CareerWatch</title><h1>CareerWatch</h1><p><a href="watch.json">공개 채용공고 목록</a></p></html>\n', 'utf8');
    return publicFeed;
  } finally {
    await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  }
}

if (process.argv[1]) {
  const { pathToFileURL } = await import('node:url');
  if (pathToFileURL(process.argv[1]).href === import.meta.url) await publishFeed();
}
