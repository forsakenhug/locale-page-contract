import {test} from 'node:test';
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {checkHydration} from './hydration-contract.mjs';

const server = {pages:['minus1','zero'],status:'done',errors:{initial:null,next:'NEXT_FAILED',previous:null}};
test('preserved next error survives a JSON round trip', () => {
  assert.deepEqual(checkHydration(server,JSON.parse(JSON.stringify(server))),[]);
});
test('pages and status can survive without the directional error', () => {
  const client = {...server,errors:{...server.errors,next:null}};
  assert.deepEqual(checkHydration(server,client),['errors.next']);
});
test('opposite directions cannot impersonate each other', () => {
  const client = {...server,errors:{initial:null,next:null,previous:'NEXT_FAILED'}};
  assert.deepEqual(checkHydration(server,client),['errors.next','errors.previous']);
});
test('order, status and initial error are checked separately', () => {
  const client = {pages:['zero','minus1'],status:'fail',errors:{...server.errors,initial:'RESET_FAILED'}};
  assert.deepEqual(checkHydration(server,client),['pages','status','errors.initial']);
});
test('missing fields are invalid, not an inferred null', () => {
  assert.throws(() => checkHydration(server,{...server,errors:{initial:null,next:null}}),TypeError);
});
test('raw error objects and free-text messages are invalid', () => {
  for (const next of [new Error('not a capture'), 'an error message']) {
    assert.throws(() => checkHydration(server,{...server,errors:{...server.errors,next}}),TypeError);
  }
});
test('CLI flags just the direction lost in the example without echoing codes', () => {
  const command = fileURLToPath(new URL('./hydration-contract.mjs', import.meta.url));
  const fixture = fileURLToPath(new URL('./hydration-example.json', import.meta.url));
  const result = spawnSync(process.execPath,[command,fixture],{encoding:'utf8'});
  assert.equal(result.status,1);
  assert.equal(result.stdout.trim(),'Changed on hydration: errors.next');
});