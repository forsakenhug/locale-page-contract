import { readFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';

export function compareFixtureRows(locale, sensitivity = 'variant') {
  if (typeof locale !== 'string' || !Intl.Collator.supportedLocalesOf(locale).length)
    throw new TypeError('A supported reference locale is required');
  const collator = new Intl.Collator(locale, { usage:'sort', sensitivity });
  return (a,b) => collator.compare(a.label,b.label) || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
}

/** Compare a stable, independently seeded fixture to the IDs actually returned across pages. */
export function checkPages({ locale, sensitivity, rows, pages }) {
  if (!Array.isArray(rows) || !rows.length || !Array.isArray(pages) || !pages.length)
    throw new TypeError('Expected nonempty rows and pages arrays');
  const known = new Set();
  for (const row of rows) {
    if (!row || typeof row.label !== 'string' || typeof row.id !== 'string' || !/^[\x21-\x7e]+$/.test(row.id))
      throw new TypeError('Expected ASCII string id and a string label for each row');
    if (known.has(row.id)) throw new TypeError('Duplicate fixture id: ' + row.id);
    known.add(row.id);
  }
  const expected = [...rows].sort(compareFixtureRows(locale,sensitivity)).map(row => row.id);
  const seen = new Set(), duplicate = new Set(), unexpected = new Set();
  let offset = 0, firstMismatch = null;
  for (const [pageIndex,page] of pages.entries()) {
    if (!Array.isArray(page) || page.some(id => typeof id !== 'string'))
      throw new TypeError('Expected each page to be an array of string IDs');
    if (page.length === 0 && pageIndex < pages.length - 1)
      throw new TypeError('Empty page before the final page');
    for (const [index,got] of page.entries()) {
      if (seen.has(got)) duplicate.add(got);
      if (!known.has(got)) unexpected.add(got);
      seen.add(got);
      if (got !== expected[offset] && !firstMismatch)
        firstMismatch = { page:pageIndex+1, row:index+1, expected:expected[offset] ?? null, got };
      offset++;
    }
  }
  const missing = expected.filter(id => !seen.has(id));
  return {
    ok: firstMismatch === null && missing.length === 0,
    firstMismatch, duplicate:[...duplicate], unexpected:[...unexpected], missing,
  };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    if (process.argv.length !== 3) throw new Error('Usage: node locale-page-contract.mjs fixture.json');
    const r = checkPages(JSON.parse(await readFile(process.argv[2],'utf8')));
    console.log(JSON.stringify(r,null,2));
    if (!r.ok) process.exitCode=1;
  } catch(e) { console.error(e.message); process.exitCode=2; }
}
