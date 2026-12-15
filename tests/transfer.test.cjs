const {test} = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const fs = require('node:fs');

function setup() {
  class TFile {constructor(path) {this.path=path; this.basename=path.split('/').pop().split('.')[0];this.stat={mtime:1,ctime:1,size:1};}}
  class TFolder {}
  const obsidian={TFile,TFolder,normalizePath:s=>s,Modal:class{},ItemView:class{},Plugin:class{},PluginSettingTab:class{},Notice:class{}};
  const source=['model','ui','import','gallery','main'].map(n=>fs.readFileSync('src/'+n+'.js','utf8')).join('\n');
  const api=vm.runInNewContext(source+'\n({Plugin:module.exports,importRecord,replaceCover,previewImport,importRows,readAttributes,patchDetails,toNote,makeContext,matches,galleryPlan,exportGallery,storePhoto})',
    {require:()=>obsidian,module:{},Blob,URL});
  const files=new Map([['Closet',new TFolder()]]);
  function insert(path,content,fm){
    if(files.has(path)) throw new Error('would overwrite '+path);
    const file=Object.assign(new TFile(path),{content,fm});
    files.set(path,file);return file;
  }
  const plugin=new api.Plugin();
  plugin.settings={folder:'Closet',imageFolder:'Closet/Images',fields:['品牌','尺码']};
  plugin.app={
    vault:{getMarkdownFiles:()=>[...files.values()].filter(f=>f?.path?.endsWith('.md')),
      getAbstractFileByPath:p=>files.get(p),cachedRead:async f=>f.content,create:async(p,s)=>insert(p,s),
      readBinary:async f=>f.content,createBinary:async(p,b)=>insert(p,b),createFolder:async p=>files.set(p,new TFolder()),
      modify:async(f,s)=>{f.content=s;}},
    metadataCache:{getFileCache:f=>({frontmatter:f.fm}),getFirstLinkpathDest:name=>files.get(name)}
  };
  return {...api,plugin,files,insert};
}

test('update identity and attributes without changing wear history or unrelated values',()=>{
  const m=setup();
  const fm={type:'clothing',name:'大衣',category:'Outerwear',image:'original.jpg',wearCount:3,wearDates:['2026-02-14'],tags:['a'],品牌:'A',尺码:'M'};
  const original={...fm,attributes:m.readAttributes(fm,m.plugin.settings.fields)};
  m.patchDetails(fm,original,{name:'新名字',category:'自制',image:'new.png',notes:'a'},{品牌:'B',尺码:''});
  assert.deepEqual(fm,{type:'clothing',name:'新名字',category:'自制',image:'new.png',notes:'a',wearCount:3,wearDates:['2026-02-14'],tags:['a'],品牌:'B'});
  assert.throws(()=>m.patchDetails(fm,original,{price:15,name:'别名'}),/已被修改/);
  assert.equal(fm.price,undefined);
  assert.throws(()=>m.patchDetails(fm,fm,{price:3},{wearCount:0}),/不可用/);
  assert.equal(fm.wearCount,3);
  assert.equal(fm.price,undefined);
});

test('only opted-in scalar properties are searchable and exported, never protected keys',()=>{
  const m=setup();
  const fm={品牌:'棉花',尺码:0,private:'secret',notes:'保留',type:'clothing',structure:{x:1},constructor:'x'};
  const attributes=m.readAttributes(fm,['品牌','尺码','notes','type','structure','constructor']);
  const i={name:'上衣',attributes,price:90,wearCount:3};
  const json=JSON.parse(m.makeContext([i])).items[0];
  assert.deepEqual(json.attributes,{品牌:'棉花',尺码:0});
  assert.equal(json.costPerWear,30);
  assert.ok(m.matches(i,'棉花',''));
  assert.match(m.toNote(i),/"品牌": "棉花"/);
  assert.doesNotMatch(m.toNote(i),/secret|constructor|lastWorn/);
});

test('photo changes use new paths and preserve old ones',async()=>{
  const m=setup();
  const existing=m.insert('Closet/Images/围巾.png','original');
  const created=await m.storePhoto(m.plugin,'围巾',{type:'image/png',size:15,arrayBuffer:async()=>'new'});
  assert.equal(created.path,'Closet/Images/围巾-1.png');
  assert.equal(existing.content,'original');
  await assert.rejects(m.storePhoto(m.plugin,'错',{type:'image/svg+xml',size:5}),/JPEG/);
});

test('Dataview and YAML import preserve dates, 0, metadata and photo links',()=>{
  const m=setup(), file={path:'Old/item.md',basename:'item'};
  const a=m.importRecord(file,{},'图片:: ![[旧图/red.png|120]]\n次数:: 9\nType:: coat\nPrice:: 20\nFunction:: 保暖\n品牌:: 试样',['品牌']);
  assert.equal(a.item.wearCount,9);
  assert.equal(a.item.price,20);
  assert.equal(a.item.attributes.品牌,'试样');
  assert.equal(a.item.category,'Outerwear');
  assert.equal(a.item.notes,'保暖');
  assert.equal(a.link,'旧图/red.png');
  const b=m.importRecord(file,{type:'clothing',名称:'围巾',价格:0,wearDates:['2026-12-01'],购买日期:'2025-01-02'},'![](pics/winter.png)');
  assert.equal(b.item.price,0);
  assert.equal(b.item.wearCount,1);
  assert.equal(b.item.purchaseDate,'2025-01-02');
  assert.equal(b.link,'pics/winter.png');
  assert.equal(m.importRecord(file,{},'普通笔记\n![[photo.jpg]]'),null);
  assert.throws(()=>m.importRecord(file,{type:'clothing',price:-50},''),/非负/);
});

test('folder preview makes no changes, marks duplicates, skips known notes and blocks changed sources',async()=>{
  const m=setup(),active=()=>true;
  m.insert('Closet/原有.md','original',{type:'clothing',name:'原有',wearmuseSource:'Old/known.md'});
  m.insert('Old/known.md','Type:: Top\nPrice:: 1');
  m.insert('Old/log.md','购物记录');
  m.insert('Old/a.jpg','picture');
  const source=m.insert('Old/sub/a.md','Type:: skirt\nPrice:: 0\n图片:: ![[Old/a.jpg]]\n次数:: 4');
  m.insert('Old/原有.md','分类:: 裤装\n价格:: 239');
  m.insert('Old/b.md','Type:: top\n图片:: ![[missing.jpg]]');
  const before=m.files.size;
  const {rows,skipped}=await m.previewImport(m.plugin,'Old',active);
  assert.equal(m.files.size,before);
  assert.equal(skipped,2);
  assert.equal(rows.length,3);
  assert.equal(rows[0].item.image,'Old/a.jpg');
  assert.match(rows[1].warning,/同名/);
  assert.match(rows[2].warning,/未找到/);
  rows[2].file.stat.mtime++;
  const result=await m.importRows(m.plugin,rows,active);
  assert.equal(result.added,2);
  assert.equal(result.errors.length,1);
  assert.match(m.files.get('Closet/a.md').content,/wearCount: 4/);
  assert.match(m.files.get('Closet/a.md').content,/wearmuseSource: "Old\/sub\/a.md"/);
  assert.ok(m.files.has('Closet/原有-1.md'));
  assert.equal(m.files.get('Closet/原有.md').content,'original');
  assert.match(source.content,/Type:: skirt/);
});

test('image sheets use matching unique IDs, incomplete photos are marked and the index stays light',async()=>{
  const m=setup();
  for(let i=1;i<=13;i++) m.insert('Closet/'+i+'.md','',{type:'clothing',name:'衣物'+i,price:80,wearCount:4,image:i===2?'':'img.jpg'});
  m.insert('img.jpg',new Uint8Array([1,2,3]));
  let draws=0;
  const doc={createElement(tag){
    if(tag==='img')return {naturalWidth:100,naturalHeight:200,decode:async()=>{}};
    return {getContext:()=>({fillRect(){},drawImage(){draws++;},fillText(){}}),toBlob:cb=>cb(new Blob(['jpeg']))};
  }};
  const out=await m.exportGallery(m.plugin,doc,()=>{});
  const data=JSON.parse(m.files.get(out.dir+'/wearmuse.json').content);
  assert.equal(out.pages,2);
  assert.equal(draws,12);
  assert.equal(out.missing,1);
  assert.equal(data.items[1].photoAvailable,false);
  assert.equal(data.items[12].photoId,'013');
  assert.equal(data.items[12].photoSheet,'look-02.jpg');
  assert.equal(data.items[12].costPerWear,20);
  for(const item of data.items)assert.ok(m.files.has(out.dir+'/'+item.photoSheet));
  assert.notEqual((await m.exportGallery(m.plugin,doc,()=>{})).dir,out.dir);
  await m.plugin.syncIndex();
  assert.doesNotMatch(m.files.get('Closet/wearmuse-index.json').content,/photoSheet|photoId/);
});

test('replace only a generated cover and leave the rest of Markdown intact',()=>{
  const {toNote,replaceCover}=setup();
  const source=toNote({name:'围巾',image:'img/old.jpg'})+'## 搭配\n![[img/old.jpg]]\n正文';
  const result=replaceCover(source,'img/old.jpg','img/new.jpg');
  assert.ok(result.endsWith('![[img/new.jpg]]\n## 搭配\n![[img/old.jpg]]\n正文'));
  assert.equal(replaceCover(result,'img/old.jpg','img/new.jpg'),result);
  const cleared=replaceCover(result,'img/new.jpg',undefined);
  assert.doesNotMatch(cleared,/!\[\[img\/new.jpg/);
  assert.ok(cleared.endsWith('## 搭配\n![[img/old.jpg]]\n正文'));
  assert.equal(replaceCover('## 图片\n![[img/old.jpg]]','img/old.jpg','img/new.jpg'),'## 图片\n![[img/old.jpg]]');
});
