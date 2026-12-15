const test=require('node:test'); const assert=require('node:assert/strict'); const vm=require('node:vm');const fs=require('node:fs');
const m=vm.runInNewContext(fs.readFileSync('src/model.js','utf8')+'\n({safeName,toNote,matches,makeContext,selectItems,optionsFor,patchDetails,readDetails,readWear,readWearCount,costPerWear,toggleWearDate,buildWearCalendar})');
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

test('blank details stay absent in notes and exports, including old records', () => {
  const item={name:'围巾', price:'',purchaseDate:null,material:'   ',fit:undefined};
  assert.doesNotMatch(m.toNote(item), /^(?:price|purchaseDate|material|fit):/m);
  const exported = JSON.parse(m.makeContext([item])).items[0];
  assert.deepEqual(exported,{name:'围巾'});
  assert.deepEqual(Object.keys(m.readDetails({type:'clothing'})),[]);
});

test('price zero, date, material and fit are available to search and export', () => {
  const item={price:0,purchaseDate:'2024-02-29', material:'棉: 80%\n麻: 20%',fit:'直筒'};
  const note=m.toNote(item);
  assert.ok(note.includes('price: 0\n'));
  assert.ok(note.includes('purchaseDate: "2024-02-29"'));
  assert.ok(note.includes('material: "棉: 80%\\n麻: 20%"'));
  assert.ok(note.includes('fit: "直筒"'));
  for (const term of ['棉','直筒','2024-02-29']) assert.equal(m.matches(item,term,''),true);
  assert.deepEqual(JSON.parse(m.makeContext([item])).items[0],item);
  assert.ok(m.toNote({price:'158.50'}).includes('price: 158.5\n'));
});

test('invalid inputs and concurrent edits do not partially apply', () => {
  for (const price of ['-1','1.001','3e5','NaN']) assert.throws(()=>m.toNote({price}),/价格/);
  for (const purchaseDate of ['2025-02-29','2024-13-01','not-a-date']) {
    assert.throws(()=>m.toNote({purchaseDate}),/日期/);
  }
  const fm={type:'clothing',material:'羊毛'};
  assert.throws(()=>m.patchDetails(fm,{material:'羊绒'},{fit:'宽松',material:'棉'}),/已被修改/);
  assert.deepEqual(fm,{type:'clothing',material:'羊毛'});
});

test('wear dates, count, cost per wear, calendar and sorting work without lastWorn', () => {
  const fm = {type:'clothing', price:300};
  const added = m.toggleWearDate(fm, '2026-12-03');
  assert.equal(added.worn, true);
  assert.deepEqual([...fm.wearDates], ['2026-12-03']);
  assert.equal(fm.wearCount, 1);
  assert.equal('lastWorn' in fm, false);

  m.toggleWearDate(fm, '2026-12-01');
  m.toggleWearDate(fm, '2026-11-20');
  assert.deepEqual([...fm.wearDates], ['2026-11-20', '2026-12-01', '2026-12-03']);
  assert.equal(fm.wearCount, 3);
  assert.equal(m.costPerWear(fm), 100);

  const cal = m.buildWearCalendar(fm.wearDates, 2026, 12);
  assert.equal(cal.total, 3);
  assert.equal(cal.yearTotal, 3);
  assert.equal(cal.monthTotal, 2);
  assert.equal(cal.months[10].count, 1);
  assert.equal(cal.months[11].count, 2);
  assert.equal(cal.months[11].level, 2);
  const dec3 = cal.days.find(d => d && d.date === '2026-12-03');
  assert.equal(dec3.worn, true);

  const exported = JSON.parse(m.makeContext([{name:'大衣', ...fm}])).items[0];
  assert.equal(exported.wearCount, 3);
  assert.deepEqual(exported.wearDates, ['2026-11-20', '2026-12-01', '2026-12-03']);
  assert.equal(exported.costPerWear, 100);
  assert.equal('lastWorn' in exported, false);

  const removed = m.toggleWearDate(fm, '2026-12-01');
  assert.equal(removed.worn, false);
  assert.equal(fm.wearCount, 2);

  const list = [
    {name:'A', wearCount:1, file:{stat:{ctime:1}}},
    {name:'B', wearCount:5, file:{stat:{ctime:2}}},
    {name:'C', wearCount:0, file:{stat:{ctime:3}}}
  ];
  assert.deepEqual([...m.selectItems(list, {query:'', sort:'worn'}).map(i => i.name)], ['B','A','C']);
  assert.deepEqual([...m.selectItems(list, {query:'', sort:'unworn'}).map(i => i.name)], ['C','A','B']);
});
