// Deletes what a demo writes, so the next start is clean. The crawl, index and model files under
// data/ are never touched, nor is the spend ledger: the daily cap must survive a reset.
import { existsSync, rmSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

// Data settings are relative to the service directory, because that is where each service runs.
function setting(service, name, fallback) {
  return path.resolve(root, 'services', service, process.env[name] || fallback);
}

const database = (file) => [file, `${file}-wal`, `${file}-shm`];
const inbox = setting('inbox', 'INBOX_DATA_DIR', '../../data/inbox');
const scoping = setting('scoping', 'SCOPING_DATA_DIR', '../../data/scoping');
const escalations = setting(
  'knowledge',
  'KNOWLEDGE_ESCALATIONS_DB_PATH',
  '../../data/knowledge/escalations.sqlite',
);

const targets = [
  // Drafts, reviews, autonomy, audit and the inbox outbox share one database.
  ...database(path.join(inbox, 'inbox.sqlite')),
  ...database(path.join(scoping, 'scoping.sqlite')),
  path.join(scoping, 'outbox'),
  ...database(escalations),
];

let removed = 0;
for (const target of targets.filter((file) => existsSync(file))) {
  try {
    rmSync(target, { recursive: true });
  } catch (error) {
    if (error.code !== 'EBUSY' && error.code !== 'EPERM') throw error;
    console.error(`in use: ${path.relative(root, target)}. Stop npm run dev and run this again.`);
    process.exit(1);
  }
  console.log(`removed ${path.relative(root, target)}`);
  removed += 1;
}
console.log(removed ? 'demo state cleared' : 'nothing to clear');
