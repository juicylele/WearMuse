const {test} = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const fs = require('node:fs');

function setup() {
  const files=new Map();
  class TFile {constructor(path) {this.path=path; this.basename=path.split('/').pop().split('.')[0];this.stat={mtime:1,ctime:1,size:1};}}
  class TFolder {
    constructor(path='') {this.path=path;}
    get children() {
      return [...files.values()].filter(f=>f?.path && f.path.includes('/') &&
        f.path.slice(0,f.path.lastIndexOf('/'))===this.path);
    }
  }
  function ensureParents(path) {
    const parts=path.split('/');
    parts.pop();
    let cur='';
    for (const part of parts) {
      cur=cur ? cur+'/'+part : part;
      if (!files.has(cur)) files.set(cur,new TFolder(cur));
    }
  }
  files.set('Closet',new TFolder('Closet'));
  class Setting {
    constructor(parent) {this.parent=parent; parent?.items?.push(this);}
    setName(name) {this.name=name; return this;}
    setDesc(desc) {this.desc=desc; return this;}
    addText(cb) {const t={setValue:v=>{this.value=v;return t;},setPlaceholder:()=>t,onChange:fn=>{this.onChange=fn;return t;}}; cb(t); return this;}
    addButton(cb) {const b={setButtonText:s=>{this.buttonText=s;return b;},onClick:fn=>{this.onClick=fn;return b;}}; cb(b); return this;}
    addToggle(cb) {const t={setValue:v=>{this.value=v;return t;},onChange:fn=>{this.onChange=fn;return t;}}; cb(t); return this;}
  }
  const obsidian={TFile,TFolder,normalizePath:s=>s,Modal:class{},ItemView:class{},Plugin:class{},
    PluginSettingTab:class{constructor(app,plugin){this.app=app;this.plugin=plugin;this.containerEl={items:[],empty(){this.items=[];}}; }},
    Setting,Notice:class{}};
  const source=['model','insights','ui','import','gallery','main'].map(n=>fs.readFileSync('src/'+n+'.js','utf8')).join('\n');
  const api=vm.runInNewContext(source+'\n({Plugin:module.exports,ClosetSettings,validFolder,compactClipboard,wardrobeStats,categoryIndex,importRecord,replaceCover,previewImport,importRows,readAttributes,patchDetails,toNote,makeContext,matches,galleryPlan,exportGallery,storePhoto})',
    {require:()=>obsidian,module:{},Blob,URL,setTimeout,clearTimeout});
  function insert(path,content,fm){
    if(files.has(path)) throw new Error('would overwrite '+path);
    ensureParents(path);
    const file=Object.assign(new TFile(path),{content,fm});
    files.set(path,file);return file;
  }
  const plugin=new api.Plugin();
  plugin.settings={folder:'Closet',imageFolder:'Closet/Images',fields:['品牌','尺码']};
  const forbidEnum=()=>{throw new Error('full vault enumeration is forbidden');};
  plugin.app={
    vault:{getMarkdownFiles:forbidEnum,getFiles:forbidEnum,getAllLoadedFiles:forbidEnum,
      getAbstractFileByPath:p=>files.get(p),cachedRead:async f=>f.content,create:async(p,s)=>insert(p,s),
      readBinary:async f=>f.content,createBinary:async(p,b)=>insert(p,b),
      createFolder:async p=>{ensureParents(p); files.set(p,new TFolder(p));},
      trash:async()=>{throw new Error('use fileManager.trashFile instead of vault.trash');},modify:async(f,s)=>{f.content=s;}},
    fileManager:{trashFile:async f=>files.delete(f.path)},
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

test('weighted cost uses known prices and their matching wears; zero and missing are distinct',()=>{
  const {wardrobeStats}=setup();
  const items=[
    {name:'外套',price:'199.99',wearCount:2,wearDates:['2026-01-01']},
    {name:'背心',price:40,wearCount:3},
    {name:'无价',wearCount:10},
    {name:'未知',price:'无'},
    {name:'新衣',price:12.01},
    {name:'赠品',price:0,wearDates:['2026-03-31']}
  ];
  const s=wardrobeStats(items,90,'2026-04-01');
  assert.equal(s.count,6);
  assert.equal(s.total,252);
  assert.equal(s.priced,4);
  assert.equal(s.pricedWears,6);
  assert.equal(s.average,40);
  assert.equal(s.worn[0].item.name,'无价');
  assert.equal(s.unworn.length,2);
  assert.equal(s.undated,2);
  assert.equal(s.idle.length,1);
  assert.equal(s.idle[0].days,90);
  assert.equal(wardrobeStats(items,91,'2026-04-01').idle.length,0);
  assert.equal(wardrobeStats([]).total,null);
  assert.equal(wardrobeStats([{price:0}]).total,0);
  assert.equal(wardrobeStats([{price:0}]).average,null);
});

test('thin catalog consolidates English and Chinese aliases; brief rows omit image and personal fields',()=>{
  const {categoryIndex,compactClipboard}=setup();
  const items=[
    {category:'上装',name:'毛衣',path:'Closet/秋/毛衣.md',notes:'私密备注',image:'私人.jpg',
      attributes:{品牌:'未公开'},wearDates:['2025-01-02'],price:52.9},
    {category:'Top',name:'衬衫',path:'Closet/衬衫.md',color:'白'},
    {category:'../配件?*',name:'配件',path:'Closet/配件.md'},
    {name:'其他',path:'Closet/其他.md'}
  ];
  const {catalog,parts}=categoryIndex(items,'Closet');
  assert.equal(catalog.categories.length,3);
  assert.equal(catalog.total,4);
  assert.equal(catalog.items,undefined);
  for(const c of catalog.categories) assert.match(c.file,/^WearMuse-Index\/[a-z0-9-]+\.json$/);
  assert.equal(parts.get('WearMuse-Index/top.json').rows.length,2);
  assert.match(JSON.stringify([...parts]),/秋\/毛衣.md/);
  const clean=compactClipboard(items);
  assert.doesNotMatch(clean,/\.md|私密备注|未公开|私人\.jpg|2025-01-02/);
  assert.doesNotMatch(JSON.stringify([...parts]),/私密备注|未公开|私人\.jpg|2025-01-02/);
  assert.equal(JSON.stringify([...categoryIndex([...items].reverse(),'Closet').parts]),JSON.stringify([...parts]));
});

test('migrate v1, skip unchanged category writes, handle recategorization, keep snapshots',async()=>{
  const {plugin,files,insert}=setup();
  const root=insert('Closet/wearmuse-index.json','{"schema":"wearmuse/v1","items":[]}');
  const saved=insert('Closet/wearmuse-export.json','once');
  const first=insert('Closet/1.md','',{type:'clothing',name:'上装',category:'Top'});
  const second=insert('Closet/2.md','',{type:'clothing',name:'短裙',category:'Bottom'});
  const log=[];
  plugin.app.vault.modify=async(f,s)=>{log.push(f.path);f.content=s;f.stat.mtime++;};
  await plugin.syncIndex();
  const cat=()=>JSON.parse(root.content);
  assert.equal(cat().schema,'wearmuse/catalog-v2');
  assert.equal(cat().total,2);
  log.length=0;
  await plugin.syncIndex();
  assert.deepEqual(log,[]);
  first.fm.wearCount=2;
  await plugin.syncIndex();
  assert.deepEqual(log,['Closet/WearMuse-Index/top.json']);
  first.fm.category='Bottom';
  await plugin.syncIndex();
  assert.equal(files.has('Closet/WearMuse-Index/top.json'),false);
  assert.equal(cat().categories[0].count,2);
  files.delete(first.path);
  files.delete(second.path);
  await plugin.syncIndex();
  assert.equal(cat().total,0);
  assert.equal(files.has('Closet/WearMuse-Index/bottom.json'),false);
  assert.equal(saved.content,'once');
});

test('unrelated colliding files are protected; a failed refresh can be retried',async()=>{
  const {plugin,files,insert}=setup();
  const note=insert('Closet/1.md','',{type:'clothing',name:'衬衫',category:'Top'});
  const occupied=insert('Closet/WearMuse-Index/top.json','{"manual":true}');
  await assert.rejects(plugin.syncIndex(),/同名/);
  assert.equal(occupied.content,'{"manual":true}');
  assert.equal(files.has('Closet/wearmuse-index.json'),false);
  files.delete(occupied.path);
  await Promise.all([plugin.syncIndex(),plugin.syncIndex()]);
  assert.ok(files.has('Closet/wearmuse-index.json'));
  note.fm.category='外套';
  plugin.settings.autoIndex=false;
  await plugin.syncIndex();
  assert.ok(files.has('Closet/WearMuse-Index/top.json'));
  await plugin.syncIndex(true);
  assert.ok(files.has('Closet/WearMuse-Index/outerwear.json'));
});

test('gallery and plain export only include a selected subset',async()=>{
  const {plugin,insert,exportGallery,files}=setup();
  insert('Closet/a.md','',{type:'clothing',name:'A',category:'Top'});
  insert('Closet/b.md','',{type:'clothing',name:'B',category:'Dress',notes:'secret'});
  const chosen=plugin.items().slice(0,1);
  await plugin.exportContext(false,chosen);
  assert.doesNotMatch(files.get('Closet/wearmuse-export.json').content,/secret/);
  const doc={createElement(){return {getContext:()=>({fillRect(){},fillText(){}}),toBlob:cb=>cb(new Blob(['jpeg']))};}};
  const result=await exportGallery(plugin,doc,()=>{},chosen);
  const output=JSON.parse(files.get(result.dir+'/wearmuse.json').content);
  assert.deepEqual(output.items.map(i=>i.name),['A']);
});

test('Obsidian store metadata, trashFile rollback, explicit folder save and external settings sync',async()=>{
  const manifest=JSON.parse(fs.readFileSync('manifest.json','utf8'));
  const pkg=JSON.parse(fs.readFileSync('package.json','utf8'));
  const versions=JSON.parse(fs.readFileSync('versions.json','utf8'));
  assert.match(manifest.id,/^[a-z0-9-]+$/);
  assert.doesNotMatch(manifest.id,/obsidian|plugin$/i);
  assert.equal(manifest.version,pkg.version);
  assert.equal(versions[manifest.version],manifest.minAppVersion);
  assert.ok(manifest.description.length>0 && manifest.description.length<=250);
  assert.ok(manifest.description.endsWith('.'));
  assert.doesNotMatch(manifest.description,/obsidian/i);
  assert.match(manifest.description,/^[\x20-\x7e]+$/);
  const combined=['model','insights','ui','import','gallery','main'].map(n=>fs.readFileSync('src/'+n+'.js','utf8')).join('\n');
  assert.doesNotMatch(combined,/\b(?:getMarkdownFiles|getFiles|getAllLoadedFiles|getAllFolders|getRoot)\b/);
  const workflow=fs.readFileSync('.github/workflows/release.yml','utf8');
  assert.match(workflow,/actions\/attest-build-provenance@v2/);
  assert.match(workflow,/attestations:\s*write/);
  assert.match(workflow,/id-token:\s*write/);
  const css=fs.readFileSync('styles.css','utf8');
  assert.doesNotMatch(css,/!important|:has\(|column-gap|display:\s*contents|scrollbar-width/);

  const m=setup();
  m.insert('PrivateDiary/secret.md','secret',{type:'clothing',name:'不应被读取'});
  m.insert('Closet/nested/shirt.md','',{type:'clothing',name:'白衬衫',category:'Top'});
  assert.deepEqual([...m.plugin.items().map(i=>i.name)],['白衬衫']);
  let trashed=[];
  m.plugin.app.fileManager.trashFile=async f=>{trashed.push(f.path); m.files.delete(f.path);};
  const origCreate=m.plugin.app.vault.create;
  m.plugin.app.vault.create=async()=>{throw new Error('disk full');};
  await assert.rejects(m.plugin.createItem({name:'风衣',category:'Outerwear'},
    {type:'image/jpeg',size:12,arrayBuffer:async()=>'bytes'}),/disk full/);
  assert.deepEqual(trashed,['Closet/Images/风衣.jpg']);
  assert.equal(m.files.has('Closet/Images/风衣.jpg'),false);
  m.plugin.app.vault.create=origCreate;

  let saves=0, refreshes=0, schedules=0;
  let disk={folder:'Wardrobe',imageFolder:'../bad',autoIndex:false,categories:['帽子']};
  m.plugin.saveData=async()=>{saves++;};
  m.plugin.loadData=async()=>disk;
  m.plugin.refresh=()=>{refreshes++;};
  m.plugin.scheduleIndex=()=>{schedules++;};

  const tab=new m.ClosetSettings(m.plugin);
  tab.display();
  const folderSetting=tab.containerEl.items[0];
  folderSetting.onChange('Wa');
  assert.equal(saves,0);
  assert.equal(m.plugin.settings.folder,'Closet');
  folderSetting.onChange('.obsidian/plugins');
  await folderSetting.onClick();
  assert.equal(saves,0);
  assert.equal(m.plugin.settings.folder,'Closet');
  folderSetting.onChange('  My Closet/ ');
  await folderSetting.onClick();
  assert.equal(saves,1);
  assert.equal(m.plugin.settings.folder,'My Closet');

  await m.plugin.onExternalSettingsChange();
  assert.equal(m.plugin.settings.folder,'Wardrobe');
  assert.equal(m.plugin.settings.imageFolder,'Closet/Images');
  assert.equal(m.plugin.settings.autoIndex,false);
  assert.deepEqual(m.plugin.settings.categories,['帽子']);
  assert.ok(refreshes>=2 && schedules>=2);
});
