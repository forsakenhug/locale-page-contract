import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { test } from 'node:test';
import { checkPages, compareFixtureRows } from './locale-page-contract.mjs';

const rows=[
  ['aard','Åkeren'],['birch','Bjørk'],['wolf','Ulv'],['oak','Eika'],
  ['island','Øya'],['duck','Ærfugl'],['fox','Reven'],['zoo','Zoo'],
].map(([id,label])=>({id,label}));
const pages=[['birch','oak'],['fox','wolf'],['zoo','duck'],['island','aard']];
const check=(p=pages, overrides={})=>checkPages({locale:'nb-NO',rows,pages:p,...overrides});
test('Norwegian fixture keeps Æ Ø Å after Z',()=>assert.equal(check().ok,true));
test('wrong language can have full membership but the wrong order',()=>{
  const english=[rows.slice().sort(compareFixtureRows('en-US')).map(r=>r.id)];
  const r=check(english);
  assert.equal(r.ok,false); assert.deepEqual(r.missing,[]); assert.equal(r.firstMismatch.row,1);
});
test('a mismatched cursor can drop the final Norwegian letters',()=>{
  const norwegian=rows.slice().sort(compareFixtureRows('nb-NO'));
  const wrong=compareFixtureRows('en-US');
  const before=norwegian.slice(0,5);
  const after=norwegian.filter(r=>wrong(r,before.at(-1))>0);
  const r=check([before.map(x=>x.id),after.map(x=>x.id)]);
  assert.deepEqual(r.missing,['duck','island','aard']); assert.equal(r.ok,false);
});
test('duplicate at page boundary is distinct from a missing row',()=>{
  const r=check([pages[0],['oak','wolf'],pages[2],pages[3]]);
  assert.deepEqual(r.duplicate,['oak']);assert.deepEqual(r.missing,['fox']);
  assert.deepEqual(r.firstMismatch,{page:2,row:1,expected:'fox',got:'oak'});
});
test('captures unexpected rows from a wrong filter',()=>{
  const r=check([...pages,['stranger']]);assert.deepEqual(r.unexpected,['stranger']);assert.equal(r.firstMismatch.expected,null);
});
test('ties split across pages need the same ascending ID tie-breaker',()=>{
  const tied=[{id:'B',label:'École'},{id:'A',label:'ecole'}];
  assert.equal(check([['A'],['B']],{locale:'fr',sensitivity:'base',rows:tied}).ok,true);
  assert.equal(check([['B'],['A']],{locale:'fr',sensitivity:'base',rows:tied}).ok,false);
});
test('accepts an explicitly empty final page, not an empty capture',()=>{
  assert.equal(check([...pages,[]]).ok,true);assert.equal(check([[]]).missing.length,8);
  assert.throws(()=>check([]),/nonempty/);
  assert.throws(()=>check([[],...pages]),/Empty page/);
});
test('rejects duplicated fixture IDs and unsupported locales',()=>{
  assert.throws(()=>check(pages,{rows:[...rows,rows[0]]}),/Duplicate fixture id/);
  assert.throws(()=>check(pages,{locale:'zz-ZZ'}),/supported reference locale/);
});
test('documented CLI example passes',()=>{
  const script=fileURLToPath(new URL('./locale-page-contract.mjs',import.meta.url));
  const file=fileURLToPath(new URL('./example.json',import.meta.url));
  const r=spawnSync(process.execPath,[script,file],{encoding:'utf8'});
  assert.equal(r.status,0,r.stderr);assert.equal(JSON.parse(r.stdout).ok,true);
});
