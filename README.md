# Locale Page Contract

A regression check for lists that sort by language and paginate with a cursor. A query can look sorted on page one and still silently drop or repeat rows if the cursor comparison uses another collation.

Seed a small dataset independently, then record the IDs from each actual page using the same filter, sort direction and snapshot. Do **not** derive the expected rows from the page responses: that would hide missing rows. See `example.json`, which uses Norwegian with Æ, Ø and Å after Z.

```sh
node locale-page-contract.mjs example.json
node --test
```

Node.js 20+ with ICU data for the selected language; no dependencies or network. Exit 0 means the captured list matches the fixture, 1 reports the first mismatch and any missing, duplicate or unexpected IDs, and 2 means the input is invalid. An empty final page is optional. This tool never fetches pages.

The reference uses Node's `Intl.Collator`, ascending labels, then ascending printable ASCII IDs for ties. Set `sensitivity` when your product specifies it. Use curated fixtures and a stable ICU version if your contract depends on fine collation details. Database-specific collations, indexes, descending sorts and changing datasets are not verified. The tests model a cursor mismatch without running any database or upstream application.

## Offset pagination without locale sorting

Use independently seeded IDs in the expected order instead of `locale` and `rows`.
Optionally record the request offsets alongside the returned pages:

```json
{"expectedIds":["A","B","C"],"pages":[["A","B"],["C"],[]],"requestOffsets":[0,2,3]}
```

The same CLI accepts this fixture. Offset checking assumes that each next request
advances by the **number of rows actually returned**. Do not supply offsets for cursor
APIs or APIs that explicitly require another stride (for example, fixed-size blocks).
For a capture starting at a nonzero offset, seed only the corresponding expected rows.
Record IDs and offsets from local test traffic; no credentials or record contents needed.

## Cursor coverage

For keyset pagination, record the exact request cursor that produced each
page, in addition to the IDs. Use null for the first request without a cursor.
For a structured cursor, serialize its fields consistently. Set ended to true
only when the application actually reported completion, not when the test
stopped at its request limit.

```json
{"expectedIds":["C","B","A"],"pages":[["C","B"],["A"]],"requestCursors":[null,"cursor-after-B"],"ended":true}
```

The checker reports the first pair of request pages sharing a cursor without
printing cursor values. It still checks order, missing IDs and duplicates.
Use a stable synthetic dataset and don't commit live IDs, credentials or
cursor tokens. This does not sign, decode, or generate cursors.

For [Ambit #733](https://github.com/AsuraAce/ambit/issues/733), running the
extracted cursor selection and parameterized SQL predicate at d4d8031 against a
five-row SQLite fixture reproduced missing rows in ascending order and looping
pages in descending order, both with and without pinned-first sorting. Using the
full stored sort key with the row ID as tie-breaker passed the same fixture.
The fixture uses paths as IDs and does not run the desktop app.

## SSR hydration: keep directional retry state

`node hydration-contract.mjs hydration-example.json` compares independently captured
server and post-hydration client snapshots. Along with page IDs and status, it
checks the settled initial, next and previous error slots independently. Capture
each slot as `null` or a stable synthetic error code. Never include error
objects, exception messages, response bodies or live page contents.

The example is a synthetic regression fixture for the shape described in
[effector-refetch #219](https://github.com/Olovyannikov/effector-refetch/issues/219):
both pages and the aggregate status match, but the next-page retry state is gone.
It intentionally exits 1 with `errors.next`. This tool checks captures; it does not
run Effector or validate a serialization codec. Exit 0 means equal, 1 means a
contract mismatch, and 2 means malformed input.