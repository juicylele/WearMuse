const test=require('node:test'); const assert=require('node:assert/strict'); const vm=require('node:vm');const fs=require('node:fs');
const m=vm.runInNewContext(fs.readFileSync('src/model.js','utf8')+'\n({safeName,toNote,matches,makeContext,selectItems,optionsFor})');
test('safe filenames',()=>{assert.equal(m.safeName('../a:b'),'-a-b');assert.equal(m.safeName('   '),'Item');});
test('note values are quoted and line breaks escaped',()=>{const s=m.toNote({name:'a: b\n---',notes:'"hello"'});assert.ok(s.includes('name: "a: b\\n---"'));assert.ok(s.includes('notes: "\\"hello\\""'));});
test('filter by text and category',()=>{const i={name:'Black top',category:'Top',color:'Black'};assert.equal(m.matches(i,'BLACK','Top'),true);assert.equal(m.matches(i,'black','Shoes'),false);});
test('export excludes runtime file and declares photo paths',()=>{const p=JSON.parse(m.makeContext([{name:'Top',image:'Closet/Images/a.jpg',file:{secret:1}}]));assert.equal(p.items[0].image,'Closet/Images/a.jpg');assert.equal(p.items[0].file,undefined);assert.equal(p.schema,'wearmuse/v1');});
test('Chinese labels find existing English category values', () => {
  assert.equal(m.matches({category: 'Top'}, '上装', ''), true);
  assert.equal(m.matches({category: 'Bottom'}, '上装', ''), false);
});

const closet = [
  {name:'背心',category:'Top',color:'黑色、灰色',season:'夏季',file:{stat:{ctime:1}}},
  {name:'开衫',category:'外套',color:'灰色',season:['春季','秋季'],file:{stat:{ctime:3}}},
  {name:'长袖',category:'上装',color:'灰色',season:'春季',file:{stat:{ctime:2}}}
];
const initial = {query:'', sort:'recent'};
test('combined filters honor legacy and Chinese labels and multi-value colors', () => {
  const filtered = m.selectItems(closet, {...initial,category:'上装',color:'灰色'});
  assert.deepEqual(filtered.map(i => i.name), ['长袖','背心']);
  assert.equal(m.selectItems(closet, {...initial,query:'背心',season:'春季'}).length,0);
});
test('season facets de-duplicate array and scalar values', () => {
  assert.deepEqual([...m.optionsFor(closet,'season')].sort(), ['春季','夏季','秋季'].sort());
  assert.equal(m.selectItems(closet, {...initial,season:'秋季'})[0].name, '开衫');
});
test('sorting leaves source and exported ordering intact', () => {
  const before = m.makeContext(closet);
  assert.deepEqual(m.selectItems(closet, initial).map(i => i.name), ['开衫','长袖','背心']);
  assert.equal(m.makeContext(closet), before);
});
