// Fills a separate sample database so you can try the real server: npm run sample, then
// DATABASE_FILE=data/sample.db npm start
import { mkdirSync, rmSync } from 'node:fs';
import { sqliteStore } from '../src/store-sqlite.js';
import { nodeCrypto } from '../src/node-crypto.js';
import { seed } from '../src/seed.js';

mkdirSync('data', { recursive: true });
for (const s of ['', '-wal', '-shm']) rmSync('data/sample.db' + s, { force: true });
const store = sqliteStore('data/sample.db');
seed(store, { pass: await nodeCrypto.hash('sample-pass-1'), today: new Date().toISOString().slice(0, 10) });
store.close();
console.log('Made data/sample.db. Log in as owner@, maya@, owen@ or jess@example.com with the password sample-pass-1');
