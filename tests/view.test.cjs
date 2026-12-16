// Exercise the same view classes as the plugin, without a user's vault.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const fs = require('node:fs');

class Element {
  children = [];
  dataset = {};
  value = "";
  attrs = {};
  classList = { toggle: (key, flag = !this[key]) => { this[key] = flag; return flag; } };
  createEl(tag, opts = {}) {
    const el = new Element();
    Object.assign(el, {tag, cls:opts.cls, text:opts.text, attrs:opts.attr || {}});
    this.children.push(el);
    return el;
  }
  createSpan(o) {return this.createEl('span',o);}
  createDiv(o) {return this.createEl('div',o);}
  empty() {this.children=[];}
  setAttribute(k,v) {this.attrs[k]=v;}
  setText(t) {this.text=t;}
  addClass() {}
  scrollIntoView() {}
  focus() {}
  select() {this.selected=true;}
  find(cls) {
    if (this.cls?.split(' ').includes(cls)) return this;
    for (const c of this.children) {
      const result = c.find(cls);
      if (result) return result;
    }
  }
}

function setup() {
  const app = {vault:{getAbstractFileByPath:()=>null}};
  const modals = [];
  const obsidian = {
    ItemView:class {app=app;contentEl=new Element();},
    Modal:class {
      modalEl=new Element();contentEl=new Element();titleEl=new Element();
      constructor(app) {this.app=app;}
      open() {modals.push(this);this.onOpen();}
      close() {this.onClose();modals.pop();}
    },
    TFile:class {}, Notice:class {}, setIcon:()=>{}
  };
  const src = ['model','insights','ui','gallery'].map(file=>fs.readFileSync('src/'+file+'.js','utf8')).join('\n');
  const {ClosetView:View,ExportModal} = vm.runInNewContext(src+'\n({ClosetView,ExportModal})', {require:()=>obsidian});
  const items = [
    {file:{stat:{ctime:2}},name:'毛衣',category:'Top',color:'黑色',season:'秋季',image:'missing.png'},
    {file:{stat:{ctime:1}},name:'裙子',category:'下装',color:'米色',season:'夏季'}
  ];
  const plugin={app,items:()=>items};
  return {view:new View({},plugin),items,plugin,modals,ExportModal};
}

test('AI copy uses selected categories only, with a manual fallback and no disk writes',async()=>{
  const {plugin,ExportModal,items}=setup();
  items[0].notes='不公开';
  let copied;
  const modal=new ExportModal(plugin);
  const root=modal.contentEl;
  const clipboard={writeText:async text=>{copied=text;}};
  root.ownerDocument={defaultView:{navigator:{clipboard}}};
  modal.open();
  root.find('wm-ai-all').onclick();
  const copy=root.find('wm-ai-copy');
  assert.equal(copy.disabled,true);
  root.find('wm-ai-options').children.find(b=>b.attrs.title==='上装').onclick();
  assert.equal(copy.disabled,false);
  await copy.onclick();
  assert.equal(JSON.parse(copied)[0].category,'上装');
  assert.match(copied,/毛衣/);
  assert.doesNotMatch(copied,/裙子|不公开|missing.png/);
  clipboard.writeText=async()=>{throw Error('denied');};
  await copy.onclick();
  const fallback=root.find('wm-ai-text');
  assert.equal(fallback.value,copied);
  assert.ok(fallback.selected && !fallback.hidden);
  root.find('wm-ai-all').onclick();
  assert.ok(fallback.hidden && !fallback.value);
});

test('view filters, clears, switches layout and handles deleted categories', async()=>{
  const {view,items}=setup();
  await view.onOpen();
  assert.equal(view.grid.children.length,2);
  assert.ok(view.grid.find('wm-placeholder'));
  view.tabs.children[1].onclick();
  assert.equal(view.grid.children.length,1);
  view.input.value='裙子';
  view.input.oninput();
  assert.ok(view.grid.find('wm-empty'));
  view.resetButton.onclick();
  assert.equal(view.grid.children.length,2);
  view.layout.onclick();
  assert.equal(view.grid['wm-list'],true);
  view.tabs.children[1].onclick();
  items.shift();
  view.refresh();
  assert.equal(view.criteria.category,'');
  assert.equal(view.grid.children.length,1);
  await view.onClose();
  view.refresh();
  assert.equal(view.contentEl.children.length,0);
});

test('card opens details and native note action targets original file', async()=>{
  const {view,plugin,items,modals}=setup();
  let opened;
  plugin.app.workspace={getLeaf:()=>({openFile:file=>{opened=file;}})};
  await view.onOpen();
  view.grid.children[0].onclick();
  assert.equal(modals[0].titleEl.text,'毛衣');
  await modals[0].contentEl.find('wm-full').onclick();
  assert.equal(opened,items[0].file);
  assert.equal(modals.length,0);
});

test('new item and export actions use the plugin without changing the data schema', async()=>{
  const {view,plugin,modals}=setup();
  let saved, exported;
  plugin.createItem=async i=>{saved=i;};
  plugin.exportContext=async()=>{exported=true;};
  await view.onOpen();
  view.contentEl.find('wm-add').onclick();
  const form=modals[0].contentEl.find('wm-form');
  for(const field of form.children.filter(c=>c.cls?.startsWith('wm-field'))) {
    const input=field.children[0];
    if (!input.value) input.value='';
  }
  form.find('wm-field-name').children[0].value='  背心  ';
  await form.onsubmit({preventDefault(){}});
  assert.equal(saved.name,'背心');
  assert.equal(saved.category,'Top');
  view.contentEl.find('wm-export').onclick();
  assert.equal(exported,true);
});

test('search closes without dropping a category or selected season', async()=>{
  const {view}=setup();
  await view.onOpen();
  assert.equal(view.search.hidden,true);
  view.tabs.children[1].onclick();
  view.filterButton.onclick();
  assert.equal(view.filterButton.attrs['aria-expanded'],'true');
  const season = view.filters.children[1].children[1];
  season.value='秋季';
  season.onchange();
  view.searchButton.onclick();
  view.input.value='裙子';
  view.input.oninput();
  assert.equal(view.search.hidden,false);
  assert.ok(view.grid.find('wm-empty'));
  view.input.onkeydown({key:'Escape',preventDefault(){}});
  assert.equal(view.search.hidden,true);
  assert.equal(view.criteria.category,'上装');
  assert.equal(view.criteria.season,'秋季');
  assert.equal(view.grid.children.length,1);
  assert.equal(view.grid.find('wm-swatch').cls,'wm-swatch wm-tone-black');
});

test('category counts refresh and unrecognized colors stay as written', async()=>{
  const {view,items}=setup();
  items[0].color='灰蓝拼色';
  await view.onOpen();
  assert.equal(view.tabs.children[0].find('wm-quantity').text,'2');
  const caption=view.grid.children[0].find('wm-caption');
  assert.equal(caption.find('wm-swatch'),undefined);
  assert.equal(caption.children[1].children[0].text,'灰蓝拼色');
  items.pop();
  view.refresh();
  assert.equal(view.tabs.children[0].find('wm-quantity').text,'1');
});

test('capture leaves all four fields optional, including a partial purchase record',async()=>{
  const {view,plugin,modals}=setup();
  const saved=[];
  plugin.createItem=async item=>saved.push(item);
  await view.onOpen();
  for (const fill of [false,true]) {
    view.contentEl.find('wm-add').onclick();
    const form=modals[0].contentEl.find('wm-form');
    const optional=form.find('wm-optional');
    assert.equal(optional.tag,'details');
    assert.ok(!optional.open);
    form.find('wm-field-name').children[0].value='开衫';
    for(const key of ['price','purchaseDate','material','fit']) {
      const field=optional.find('wm-field-'+key).children[0];
      assert.ok(!field.required);
      assert.equal(field.value,'');
    }
    if(fill) {
      optional.find('wm-field-price').children[0].value='0';
      optional.find('wm-field-material').children[0].value='羊毛';
    }
    await form.onsubmit({preventDefault(){}});
  }
  for(const key of ['price','purchaseDate','material','fit']) assert.ok(!(key in saved[0]));
  assert.equal(saved[1].price,0);
  assert.equal(saved[1].material,'羊毛');
  assert.ok(!('purchaseDate' in saved[1]));
});

test('edit a legacy item, then clear only the requested property',async()=>{
  const {view,plugin,modals,items}=setup();
  const fm={type:'clothing',name:'毛衣',image:'a.png',tags:['自定义'],notes:'保留'};
  let writes=0;
  plugin.app.fileManager={processFrontMatter:async(file,cb)=>{
    assert.equal(file,items[0].file);
    cb(fm);
    writes++;
  }};
  await view.onOpen();
  view.grid.children[0].onclick();
  const detail=modals[0].contentEl;
  async function edit(values){
    detail.find('wm-edit-details').onclick();
    const form=modals[1].contentEl.children[0];
    for(const [key,value] of Object.entries(values)){
      form.find('wm-field-'+key).children[0].value=value;
    }
    await form.onsubmit({preventDefault(){}});
    assert.equal(modals.length,1);
  }
  await edit({price:'99.90',purchaseDate:'2026-11-01',material:'羊毛',fit:'宽松'});
  assert.equal(fm.price,99.9);
  assert.equal(detail.find('wm-edit-details').children[1].text,'编辑信息');
  assert.ok(detail.children.some(row=>row.children[1]?.text==='宽松'));
  await edit({});
  assert.equal(writes,1);
  fm.notes='并发修改';
  await edit({price:''});
  assert.equal(writes,2);
  assert.deepEqual(fm,{type:'clothing',name:'毛衣',image:'a.png',tags:['自定义'],notes:'并发修改',
    purchaseDate:'2026-11-01',material:'羊毛',fit:'宽松'});
});

function option(field, name) {
  return field.children.flatMap(el=>el.children).find(el=>el.attrs.title===name);
}

test('new item exposes actual color swatches, toggles and saves multiple selections', async()=>{
  const {view,plugin,modals}=setup();
  let saved;
  plugin.createItem=async item=>{saved=item;};
  await view.onOpen();
  view.contentEl.find('wm-add').onclick();
  const form=modals[0].contentEl.find('wm-form');
  form.find('wm-field-name').children[0].value='条纹背心';
  const color=form.find('wm-field-color');
  assert.ok(color.find('wm-custom-input').hidden);
  const palette=color.find('wm-choices').children;
  assert.equal(palette.length,20);
  const css=fs.readFileSync('styles.css','utf8');
  for(const swatch of palette){
    assert.equal(swatch.attrs.type,'button');
    assert.equal(swatch.attrs['aria-pressed'],'false');
    const tone=swatch.find('wm-swatch').cls.split(' ')[1];
    assert.ok(css.includes('.'+tone+' {background:'),tone);
  }
  for(const name of ['黑色','米白色','鼠尾草绿','鼠尾草绿']) option(color,name).onclick();
  assert.equal(option(color,'鼠尾草绿').attrs['aria-pressed'],'false');
  assert.equal(option(color,'黑色').attrs['aria-pressed'],'true');
  assert.equal(color.find('wm-choice-status').text,'黑色、米白色');
  const season=form.find('wm-field-season');
  option(season,'春季').onclick();
  option(season,'秋季').onclick();
  option(form.find('wm-field-style'),'通勤').onclick();
  await form.onsubmit({preventDefault(){}});
  assert.equal(saved.color,'黑色、米白色');
  assert.equal(saved.season,'春季、秋季');
  assert.equal(saved.style,'通勤');
});

test('custom input handles IME, duplicates, pending text on save and cancellation',async()=>{
  const {view,plugin,modals}=setup();
  let saved;
  plugin.createItem=async item=>{saved=item;};
  await view.onOpen();
  view.contentEl.find('wm-add').onclick();
  const form=modals[0].contentEl.find('wm-form');
  form.find('wm-field-name').children[0].value='围巾';
  const color=form.find('wm-field-color');
  const input=color.find('wm-custom-input').children[0];
  color.find('wm-custom-toggle').onclick();
  input.value='烟粉、烟粉、白色';
  input.onkeydown({key:'Enter',isComposing:true});
  assert.ok(!color.find('wm-custom-input').hidden);
  input.onkeydown({key:'Enter',preventDefault(){},stopPropagation(){}});
  assert.equal(color.find('wm-choice-status').text,'烟粉、白色');
  assert.equal(color.find('wm-extra-choices').children.length,1);
  option(color,'白色').onclick();
  color.find('wm-custom-toggle').onclick();
  input.value='待取消';
  input.onkeydown({key:'Escape',preventDefault(){},stopPropagation(){}});
  color.find('wm-custom-toggle').onclick();
  input.value=' 月白 ';
  assert.ok(!saved);
  await form.onsubmit({preventDefault(){}});
  assert.equal(saved.color,'烟粉、月白');
  assert.equal(saved.season,'');
  assert.equal(saved.style,'');
});

test('editing shows existing choices and only patches changed properties',async()=>{
  const {view,plugin,modals,items}=setup();
  const fm={type:'clothing',color:['黑色','月白'],season:['春季','秋季'],price:0,brand:'自定义'};
  Object.assign(items[0],{color:'黑色, 月白',season:'春季, 秋季',price:0});
  plugin.app.fileManager={processFrontMatter:async(file,cb)=>cb(fm)};
  await view.onOpen();
  view.grid.children[0].onclick();
  const detail=modals[0].contentEl;
  for(const name of ['月白','黑色']){
    detail.find('wm-edit-details').onclick();
    const form=modals[1].contentEl.find('wm-edit-form');
    const color=form.find('wm-field-color');
    assert.equal(option(color,name).attrs['aria-pressed'],'true');
    option(color,name).onclick();
    await form.onsubmit({preventDefault(){}});
    assert.equal(modals.length,1);
    if(name==='月白') assert.equal(fm.color,'黑色');
  }
  assert.deepEqual(fm,{type:'clothing',season:['春季','秋季'],price:0,brand:'自定义'});
});

test('detail modal renders wear frequency calendar and toggles wear dates', async()=>{
  const {view,plugin,modals,items}=setup();
  const fm={type:'clothing',name:'毛衣',price:200};
  items[0].price=200;
  plugin.app.fileManager={processFrontMatter:async(file,cb)=>{
    assert.equal(file,items[0].file);
    cb(fm);
  }};
  await view.onOpen();
  view.grid.children[0].onclick();
  const detail=modals[0].contentEl;
  assert.ok(detail.find('wm-wear'));
  assert.equal(detail.find('wm-cal-months').children.length,12);
  await detail.find('wm-wear-today').onclick();
  assert.equal(fm.wearCount,1);
  assert.equal(fm.wearDates.length,1);
  assert.equal('lastWorn' in fm,false);
  assert.ok(detail.find('wm-wear-meta').text.includes('共 1 次'));
  assert.ok(detail.find('wm-wear-meta').text.includes('¥200/次'));
  const dayBtn=detail.find('wm-cal-days').children.find(c=>c.dataset?.date===fm.wearDates[0]);
  assert.equal(dayBtn.attrs['aria-pressed'],'true');
  await dayBtn.onclick();
  assert.equal(fm.wearCount,undefined);
  assert.equal(fm.wearDates,undefined);
});

test('edit modal changes name, category, attributes and notes while keeping the calendar',async()=>{
  const {view,plugin,modals,items}=setup();
  const fm={type:'clothing',category:'Top',name:'毛衣',wearCount:2,wearDates:['2026-01-08'],品牌:'原品牌'};
  plugin.settings={fields:['品牌','尺码'],categories:['首饰']};
  items[0].attributes={品牌:'原品牌'};
  plugin.app.fileManager={processFrontMatter:async(file,cb)=>cb(fm)};
  await view.onOpen();
  view.grid.children[0].onclick();
  const detail=modals[0].contentEl;
  detail.find('wm-edit-details').onclick();
  const form=modals[1].contentEl.find('wm-edit-form');
  const cat=form.find('wm-field-category');
  const select=cat.children.find(c=>c.tag==='select');
  assert.ok(select.children.find(el=>el.text==='首饰'));
  select.value=''; select.onchange();
  cat.children.find(c=>c.tag==='input').value='毛织';
  form.find('wm-field-name').children[0].value='蓝色开衫';
  form.find('wm-field-notes').children[0].value='轻薄';
  const fields=form.find('wm-attributes').find('wm-detail-fields');
  assert.equal(fields.children[0].children[0].value,'原品牌');
  fields.children[1].children[0].value='M';
  await form.onsubmit({preventDefault(){}});
  assert.deepEqual(fm,{type:'clothing',name:'蓝色开衫',category:'毛织',wearCount:2,wearDates:['2026-01-08'],品牌:'原品牌',尺码:'M',notes:'轻薄'});
  assert.equal(modals[0].titleEl.text,'蓝色开衫');
  assert.equal(detail.find('wm-cal-months').children.length,12);
});

test('stats show ranked items, unrecorded clothes and category-specific totals',async()=>{
  const {view,modals,items}=setup();
  Object.assign(items[0],{price:120,wearCount:3,wearDates:['2020-03-01']});
  await view.onOpen();
  view.contentEl.find('wm-stats-open').onclick();
  const stats=modals[0].contentEl;
  assert.equal(stats.find('wm-metrics').children[2].children[1].text,'¥40');
  assert.equal(stats.find('wm-stat-label').children[0].text,'毛衣');
  stats.find('wm-stat-tabs').children[2].onclick();
  assert.ok(stats.find('wm-stat-period'));
  stats.find('wm-stat-tabs').children[1].onclick();
  assert.equal(stats.find('wm-stat-label').children[0].text,'裙子');
  const cat=stats.find('wm-stat-controls').children[0];
  cat.value='下装';
  cat.onchange();
  assert.equal(stats.find('wm-metrics').children[0].children[1].text,'1');
  assert.equal(stats.find('wm-metrics').children[1].children[1].text,'—');
  stats.find('wm-stat-item').onclick();
  assert.equal(modals[1].titleEl.text,'裙子');
  modals[1].close();
  modals[0].close();
  assert.equal(view.plugin.statsViews.size,0);
});
