// Tiny JSON file store on the Sliplane volume (/data). Holds link-check
// results and anonymous counters. Safe to delete: it rebuilds itself.
import { readFileSync, writeFileSync, mkdirSync, renameSync } from 'node:fs';
import { dirname, join } from 'node:path';

const DATA_DIR = process.env.DATA_DIR || '/data';
const FILE = join(DATA_DIR, 'state.json');

let state = { status: {}, lastRun: null, clicks: {}, results: {} };
try {
  state = { ...state, ...JSON.parse(readFileSync(FILE, 'utf8')) };
} catch {
  // First start or unreadable file: start fresh.
}

export function getState() {
  return state;
}

let timer = null;
export function save() {
  clearTimeout(timer);
  timer = setTimeout(() => {
    try {
      mkdirSync(dirname(FILE), { recursive: true });
      writeFileSync(FILE + '.tmp', JSON.stringify(state, null, 1));
      renameSync(FILE + '.tmp', FILE);
    } catch (err) {
      console.error('state save failed:', err.message);
    }
  }, 500);
}

export function bump(bucket, key) {
  state[bucket][key] = (state[bucket][key] || 0) + 1;
  save();
}
