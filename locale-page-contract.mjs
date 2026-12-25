import { readFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';

export function compareFixtureRows(locale, sensitivity = 'variant') {
  if (typeof locale !== 'string' || !Intl.Collator.supportedLocalesOf(locale).length)
    throw new TypeError('A supported reference locale is required');
  const collator = new Intl.Collator(locale, { usage:'sort', sensitivity });
  return (a,b) => collator.compare(a.label,b.label) || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
}

/** Compare an independently seeded fixture to the IDs actually returned across pages. */
export function checkPages({ locale, sensitivity, rows, expectedIds, pages, requestOffsets, requestCursors, ended }) {
  const explicit = expectedIds !== undefined;
  if (explicit && (rows !== undefined || locale !== undefined || sensitivity !== undefined))
    throw new TypeError('Use expectedIds or the locale fixture, not both');
  if (!Array.isArray(pages) || !pages.length ||
      (explicit ? !Array.isArray(expectedIds) || !expectedIds.length : !Array.isArray(rows) || !rows.length))
    throw new TypeError('Expected nonempty fixture and pages arrays');
  if (requestOffsets !== undefined &&
      (!Array.isArray(requestOffsets) || requestOffsets.length !== pages.length ||
        [...requestOffsets].some(n => !Number.isSafeInteger(n) || n < 0)))
    throw new TypeError('Expected one non-negative safe request offset per page');
  let firstCursorRepeat = null;
  if (requestCursors !== undefined) {
    if (requestOffsets !== undefined || !Array.isArray(requestCursors) ||
        requestCursors.length !== pages.length || typeof ended !== 'boolean')
      throw new TypeError('Capture one request cursor per page and whether traversal ended; do not mix with offsets');
    const cursorPages = new Map();
    for (const [index, cursor] of requestCursors.entries()) {
      if (index === 0 && cursor === null) continue;
      if (typeof cursor !== 'string' || cursor.length === 0)
        throw new TypeError('Expected a nonempty cursor string (only the initial request may be null)');
      if (cursorPages.has(cursor)) {
        firstCursorRepeat ??= { firstPage: cursorPages.get(cursor), repeatedPage: index + 1 };
      } else {
        cursorPages.set(cursor, index + 1);
      }
    }
  } else if (ended !== undefined) {
    throw new TypeError('Supply requestCursors when asserting traversal end');
  }
  const known = new Set();
  for (const row of explicit ? expectedIds.map(id => ({id, label:''})) : rows) {
    if (!row || typeof row.label !== 'string' || typeof row.id !== 'string' || !/^[\x21-\x7e]+$/.test(row.id))
      throw new TypeError('Expected printable ASCII string fixture IDs and a label per locale row');
    if (known.has(row.id)) throw new TypeError('Duplicate fixture id: ' + row.id);
    known.add(row.id);
  }
  const expected = explicit ? expectedIds :
    [...rows].sort(compareFixtureRows(locale,sensitivity)).map(row => row.id);
  let firstOffsetMismatch = null;
  const seen = new Set(), duplicate = new Set(), unexpected = new Set();
  let offset = 0, firstMismatch = null;
  for (const [pageIndex,page] of pages.entries()) {
    if (!Array.isArray(page) || page.some(id => typeof id !== 'string'))
      throw new TypeError('Expected each page to be an array of string IDs');
    if (page.length === 0 && pageIndex < pages.length - 1)
      throw new TypeError('Empty page before the final page');
    if (requestOffsets && pageIndex > 0 && !firstOffsetMismatch) {
      const next = requestOffsets[pageIndex - 1] + pages[pageIndex - 1].length;
      if (!Number.isSafeInteger(next)) throw new TypeError('Expected offset exceeds safe integer range');
      if (requestOffsets[pageIndex] !== next)
        firstOffsetMismatch = {page:pageIndex+1, expected:next, got:requestOffsets[pageIndex]};
    }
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
    ok: firstMismatch === null && firstOffsetMismatch === null &&
      firstCursorRepeat === null && ended !== false && missing.length === 0,
    ...(requestOffsets ? {firstOffsetMismatch} : {}),
    ...(requestCursors ? {firstCursorRepeat, ended} : {}),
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
