// Checks that every service answers /health.
// Dev:  npm run smoke
// Prod: npm run smoke -- --base-url http://localhost:7860   (single origin behind Caddy)
import { parseArgs } from 'node:util';

const { values } = parseArgs({
  options: {
    'base-url': { type: 'string' },
    'timeout-ms': { type: 'string', default: '5000' },
  },
});

const timeoutMs = Number(values['timeout-ms']);
const baseUrl = values['base-url']?.replace(/\/$/, '');

const devTargets = {
  knowledge: 'http://localhost:8001/health',
  inbox: 'http://localhost:8002/health',
  scoping: 'http://localhost:8003/health',
};

const targets = baseUrl
  ? {
      web: `${baseUrl}/`,
      knowledge: `${baseUrl}/api/knowledge/health`,
      inbox: `${baseUrl}/api/inbox/health`,
      scoping: `${baseUrl}/api/scoping/health`,
    }
  : devTargets;

async function check(name, url) {
  try {
    const response = await fetch(url, { signal: AbortSignal.timeout(timeoutMs) });
    return { name, url, ok: response.ok, detail: `HTTP ${response.status}` };
  } catch (error) {
    return { name, url, ok: false, detail: error.cause?.code ?? error.name };
  }
}

const results = await Promise.all(Object.entries(targets).map(([name, url]) => check(name, url)));
for (const { name, url, ok, detail } of results) {
  console.log(`${ok ? 'ok  ' : 'FAIL'}  ${name.padEnd(10)} ${detail.padEnd(14)} ${url}`);
}
process.exit(results.every((result) => result.ok) ? 0 : 1);
