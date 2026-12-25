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

const offsetCapture={expectedIds:['A','B','C'],pages:[['A','B','C'],['B','C'],['C'],[]],requestOffsets:[0,1,2,3]};
test('explicit fixture reports overlap and the exact bad Mailchimp advance',()=>{
  const r=checkPages(offsetCapture);
  assert.equal(r.ok,false); assert.deepEqual(r.duplicate,['B','C']);
  assert.deepEqual(r.firstOffsetMismatch,{page:2,expected:3,got:1});
});
test('short page advances by returned length and supports a nonzero starting offset',()=>{
  const r=checkPages({...offsetCapture,pages:[['A','B'],['C'],[]],requestOffsets:[20,22,23]});
  assert.equal(r.ok,true); assert.equal(r.firstOffsetMismatch,null);
});
test('bad offsets are flagged even when all captured rows are correct',()=>{
  const r=checkPages({...offsetCapture,pages:[['A','B','C'],[]],requestOffsets:[0,1]});
  assert.equal(r.firstMismatch,null); assert.equal(r.ok,false);
});
test('explicit fixture works without offsets and rejects mixed modes',()=>{
  assert.equal(checkPages({expectedIds:['B','A'],pages:[['B'],['A']]}).ok,true);
  assert.throws(()=>checkPages({...offsetCapture,locale:'en-US'}),/not both/);
  assert.throws(()=>checkPages({...offsetCapture,expectedIds:['A','A']}),/Duplicate fixture/);
  assert.throws(()=>checkPages({...offsetCapture,requestOffsets:[0,-1,2,3]}),/safe request offset/);
  assert.throws(()=>checkPages({...offsetCapture,requestOffsets:[0,1]}),/safe request offset/);
});

test('keyset: checks a complete descending traversal from observed cursor tokens', () => {
  const r = checkPages({expectedIds:['C','B','A'],pages:[['C','B'],['A']],requestCursors:[null,'fixture-B'],ended:true});
  assert.equal(r.ok,true);
  assert.equal(r.firstCursorRepeat,null);
});

test('keyset: reports the first repeated cursor without printing its value', () => {
  const r = checkPages({expectedIds:['A','B','C'],pages:[['A'],['B'],['C']],
    requestCursors:[null,'private cursor','private cursor'],ended:true});
  assert.equal(r.ok,false);
  assert.deepEqual(r.firstCursorRepeat,{firstPage:2,repeatedPage:3});
  assert.equal(JSON.stringify(r).includes('private cursor'),false);
});

test('keyset: a complete sample is not a terminated traversal', () => {
  const r = checkPages({expectedIds:['A'],pages:[['A']],requestCursors:[null],ended:false});
  assert.equal(r.ok,false);
  assert.equal(r.ended,false);
});

test('keyset: rejects invalid or mixed cursor capture', () => {
  const base = {expectedIds:['A'],pages:[['A']],ended:true,requestCursors:[null]};
  for (const change of [{ended:undefined},{requestOffsets:[0]},{requestCursors:[undefined]},{requestCursors:[]},
    {requestCursors:null},{requestCursors:[null,null],pages:[['A'],[]]}])
    assert.throws(() => checkPages({...base,...change}),TypeError);
});
