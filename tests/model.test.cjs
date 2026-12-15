const test=require('node:test'); const assert=require('node:assert/strict'); const vm=require('node:vm');const fs=require('node:fs');
const m=vm.runInNewContext(fs.readFileSync('src/model.js','utf8')+'\n({safeName,toNote,matches,makeContext})');
test('safe filenames',()=>{assert.equal(m.safeName('../a:b'),'-a-b');assert.equal(m.safeName('   '),'Item');});
test('note values are quoted and line breaks escaped',()=>{const s=m.toNote({name:'a: b\n---',notes:'"hello"'});assert.ok(s.includes('name: "a: b\\n---"'));assert.ok(s.includes('notes: "\\"hello\\""'));});
test('filter by text and category',()=>{const i={name:'Black top',category:'Top',color:'Black'};assert.equal(m.matches(i,'BLACK','Top'),true);assert.equal(m.matches(i,'black','Shoes'),false);});
test('export excludes runtime file and declares photo paths',()=>{const p=JSON.parse(m.makeContext([{name:'Top',image:'Closet/Images/a.jpg',file:{secret:1}}]));assert.equal(p.items[0].image,'Closet/Images/a.jpg');assert.equal(p.items[0].file,undefined);assert.equal(p.schema,'wearmuse/v1');});
test('Chinese labels find existing English category values', () => {
  assert.equal(m.matches({category: 'Top'}, '上装', ''), true);
  assert.equal(m.matches({category: 'Bottom'}, '上装', ''), false);
});
