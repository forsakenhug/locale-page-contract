import {readFileSync} from 'node:fs';
import {realpathSync} from 'node:fs';
import {fileURLToPath} from 'node:url';

const directions = ['initial', 'next', 'previous'];
const token = (value) => typeof value === 'string' && /^[a-zA-Z0-9_.:-]{1,80}$/.test(value);
const record = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);

// Give error codes synthetic stable labels; never capture Error objects or messages.
export function checkHydration(before, after) {
  for (const snapshot of [before, after]) {
    if (!record(snapshot) || !Array.isArray(snapshot.pages) ||
        !snapshot.pages.every(token) || !token(snapshot.status) ||
        !record(snapshot.errors) || !directions.every(key =>
          Object.hasOwn(snapshot.errors, key) &&
          (snapshot.errors[key] === null || token(snapshot.errors[key])))) {
      throw new TypeError('Expected page IDs, status and explicit initial/next/previous error codes or null');
    }
  }
  const differences = [];
  if (JSON.stringify(before.pages) !== JSON.stringify(after.pages)) differences.push('pages');
  if (before.status !== after.status) differences.push('status');
  for (const direction of directions) {
    if (before.errors[direction] !== after.errors[direction]) differences.push('errors.' + direction);
  }
  return differences;
}

if (process.argv[1] && realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    const path = process.argv[2];
    if (!path || process.argv.length !== 3) throw new Error();
    const {before, after} = JSON.parse(readFileSync(path, 'utf8'));
    const failures = checkHydration(before, after);
    console.log(failures.length ? 'Changed on hydration: ' + failures.join(', ') : 'Hydration contract passed');
    process.exitCode = failures.length ? 1 : 0;
  } catch {
    console.error('Usage: node hydration-contract.mjs <fixture.json> (valid before/after snapshots required)');
    process.exitCode = 2;
  }
}