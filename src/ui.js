const {Plugin, ItemView, Modal, Setting, PluginSettingTab, Notice, TFile, TFolder, normalizePath, setIcon} = require('obsidian');
const VIEW = 'wearmuse-view';
const DEFAULTS = {folder:'Closet', imageFolder:'Closet/Images', autoIndex:true};
const isWithin = (path, folder) => !folder || path.startsWith(folder + '/');

function validFolder(value) {
  const v = String(value ?? '').trim().replace(/^\/+|\/+$/g,'');
  if (!v || v.split('/').some(s => !s || s === '.' || s === '..' || s.startsWith('.')) || /[\\:*?"<>|\x00-\x1f]/.test(v)) return '';
  return normalizePath(v);
}

function markdownInFolder(vault, folder) {
  const path = validFolder(folder);
  if (!path) return [];
  const files = [];
  const walk = node => {
    if (node instanceof TFolder) for (const child of node.children || []) walk(child);
    else if (node instanceof TFile && node.path.endsWith('.md')) files.push(node);
  };
  walk(vault.getAbstractFileByPath(path));
  return files;
}

// Use the current pane and its owner document so pop-out windows work too.
function action(parent, label, icon, handler, cls = '', text = '') {
  const el = parent.createEl('button', {
    cls: ('wm-action ' + cls).trim(), attr: {type:'button', 'aria-label':label, title:label}
  });
  if (icon) setIcon(el.createSpan({attr:{'aria-hidden':'true'}}), icon);
  if (text) el.createSpan({text});
  el.onclick = handler;
  return el;
}

function dropdown(parent, label, options, value, change) {
  const el = parent.createEl('select', {attr:{'aria-label':label}});
  for (const [key, name] of options) el.createEl('option', {text:name, attr:{value:key}});
  el.value = value;
  el.onchange = () => change(el.value);
  return el;
}

function displayPhoto(parent, app, item) {
  const box = parent.createDiv({cls:'wm-photo'});
  const fallback = () => {
    box.empty();
    const placeholder = box.createDiv({cls:'wm-placeholder'});
    setIcon(placeholder.createSpan(), 'shirt');
    placeholder.createSpan({text:item.image ? '图片未找到' : '暂无图片'});
  };
  const photo = item.image && app.vault.getAbstractFileByPath(item.image);
  if (!(photo instanceof TFile)) return fallback();
  const img = box.createEl('img', {attr:{alt:item.name, loading:'lazy', decoding:'async'}});
  img.onerror = fallback;
  img.src = app.vault.getResourcePath(photo);
}

class ClosetView extends ItemView {
  constructor(leaf, plugin) {
    super(leaf);
    this.plugin = plugin;
    this.criteria = {query:'', category:'', color:'', season:'', sort:'recent'};
    this.list = false;
  }
  getViewType() { return VIEW; }
  getDisplayText() { return 'WearMuse'; }
  getIcon() { return 'shirt'; }
  async onOpen() {
    const root = this.contentEl;
    root.empty();
    root.addClass('wearmuse-root');
    const page = root.createDiv({cls:'wm-page'});
    const head = page.createDiv({cls:'wm-head'});
    head.createEl('h2', {cls:'wm-title',text:'WearMuse'});
    action(head,'查看衣柜统计','chart-column',()=>new StatsModal(this.plugin).open(),'wm-stats-open','统计');
    this.searchButton = action(head, '搜索单品', 'search', () => this.toggleSearch(), 'wm-find');
    this.searchButton.setAttribute('aria-expanded', 'false');
    action(head, '批量导入衣柜','upload',()=>new ImportModal(this.plugin).open(),'wm-import');
    action(head, '复制给 AI 或导出衣柜', 'download', () =>
      this.plugin.exportContext(true,selectItems(this.items,this.criteria)).catch(e => new Notice(String(e))), 'wm-export', '导出衣柜');
    action(head, '添加单品', 'plus', () => new AddModal(this.plugin).open(), 'wm-add', '添加单品');

    this.search = page.createDiv({cls:'wm-search'});
    this.search.hidden = true;
    setIcon(this.search.createSpan(), 'search');
    this.input = this.search.createEl('input', {attr:{type:'search',placeholder:'搜索名称、颜色、风格…','aria-label':'关键词'}});
    this.input.oninput = () => { this.criteria.query = this.input.value; this.draw(); };
    this.input.onkeydown = e => {
      if (e.key === 'Escape') { e.preventDefault(); this.toggleSearch(); }
    };
    action(this.search, '关闭搜索', 'x', () => this.toggleSearch());
    const content = page.createDiv({cls:'wm-catalog'});
    const nav = content.createDiv({cls:'wm-nav'});
    nav.createEl('h3', {cls:'wm-section', text:'分类'});
    this.tabs = nav.createDiv({cls:'wm-tabs',attr:{role:'group','aria-label':'分类'}});

    const bar = content.createDiv({cls:'wm-bar'});
    this.heading = bar.createEl('h3', {cls:'wm-section'});
    this.count = bar.createSpan({cls:'wm-count',attr:{'aria-live':'polite'}});
    this.resetButton = action(bar, '清除筛选', null, () => this.reset(), 'wm-clear', '清除');
    this.filterButton = action(bar, '筛选', 'sliders-horizontal', () => {
      const expanded = this.filters.classList.toggle('wm-expanded');
      this.filterButton.setAttribute('aria-expanded', String(expanded));
    }, 'wm-filter', '筛选');
    this.filterButton.setAttribute('aria-expanded','false');
    dropdown(bar, '排列顺序', [['recent','最近添加'],['name','按名称'],['worn','常穿优先'],['unworn','少穿优先']], this.criteria.sort,
      sort => { this.criteria.sort = sort; this.draw(); });
    this.layout = action(bar, '切换列表', null, () => {
      this.list = !this.list;
      this.grid.classList.toggle('wm-list', this.list);
      this.syncLayout();
    }, 'wm-layout');
    this.filters = content.createDiv({cls:'wm-filters'});
    this.grid = content.createDiv({cls:'wm-grid'});
    this.syncLayout();
    this.refresh();
  }
  toggleSearch() {
    this.search.hidden = !this.search.hidden;
    this.searchButton.setAttribute('aria-expanded', String(!this.search.hidden));
    if (this.search.hidden) {
      this.input.value = this.criteria.query = '';
      this.draw();
      this.searchButton.focus();
    } else {
      this.input.focus();
    }
  }
  syncLayout() {
    const label = this.list ? '切换网格' : '切换列表';
    this.layout.title = label;
    this.layout.setAttribute('aria-label', label);
    setIcon(this.layout, this.list ? 'layout-grid' : 'list');
  }
  reset() {
    Object.assign(this.criteria, {query:'',category:'',color:'',season:''});
    this.input.value = '';
    this.refresh();
    this.tabs.scrollLeft = 0;
    if (!this.search.hidden) this.input.focus();
    else this.tabs.children[0]?.focus();
  }
  refresh() {
    if (!this.grid) return;
    this.items = this.plugin.items();
    const categories = new Map();
    for (const item of this.items) {
      const label = categoryLabel(item.category);
      if (label) categories.set(label, (categories.get(label) || 0) + 1);
    }
    const labels = [...new Set([...Object.values(CATEGORY_LABELS), ...(this.plugin.settings?.categories||[]), ...categories.keys()])].filter(c => categories.has(c));
    if (!categories.has(this.criteria.category)) this.criteria.category = '';
    const left = this.tabs.scrollLeft;
    this.tabs.empty();
    for (const label of ['', ...labels]) {
      const tab = action(this.tabs, label || '全部', null, () => {
        this.criteria.category = label;
        this.draw();
        tab.scrollIntoView({block:'nearest',inline:'nearest'});
      }, 'wm-tab', label || '全部');
      tab.createSpan({cls:'wm-quantity', text:String(label ? categories.get(label) : this.items.length)});
      tab.dataset.category = label;
    }
    this.tabs.scrollLeft = left;
    this.filters.empty();
    for (const [key, name] of [['color','颜色'],['season','季节']]) {
      const options = optionsFor(this.items, key);
      if (!options.includes(this.criteria[key])) this.criteria[key] = '';
      const field = this.filters.createEl('label',{cls:'wm-facet'});
      field.createSpan({cls:'wm-section',text:name});
      dropdown(field, name, [['','全部'+name],...options.map(v => [v,v])], this.criteria[key],
        value => { this.criteria[key] = value; this.draw(); });
    }
    this.draw();
  }
  draw() {
    const chosen = selectItems(this.items, this.criteria);
    const {query, category, color, season} = this.criteria;
    this.filterButton.classList.toggle('wm-on', Boolean(color || season));
    for (const tab of this.tabs.children) {
      tab.setAttribute('aria-pressed', String(tab.dataset.category === category));
    }
    this.heading.setText(category || '全部单品');
    this.count.setText(chosen.length + ' 件');
    this.resetButton.hidden = !(query || category || color || season);
    this.grid.empty();
    if (!chosen.length) {
      const empty = this.grid.createDiv({cls:'wm-empty'});
      setIcon(empty.createSpan(), 'shirt');
      empty.createEl('strong',{text:this.items.length ? '没有匹配的单品' : '衣柜还是空的'});
      empty.createEl('p',{text:this.items.length ? '换个关键词，或清除筛选条件。' : '添加第一件衣服，照片可以稍后补上。'});
      if (!this.items.length) action(empty, '添加单品', 'plus', () => new AddModal(this.plugin).open(), 'wm-primary', '添加单品');
      return;
    }
    for (const item of chosen) {
      const card = this.grid.createEl('button', {cls:'wm-card',attr:{type:'button','aria-label':'查看 '+item.name}});
      displayPhoto(card, this.app, item);
      const caption = card.createDiv({cls:'wm-caption'});
      caption.createEl('strong', {text:item.name,attr:{title:item.name}});
      const color = caption.createEl('small');
      for (const name of tags(item.color).slice(0,3)) {
        const tone = swatchTone(name);
        if (tone) color.createSpan({cls:'wm-swatch wm-tone-'+tone,attr:{'aria-hidden':'true'}});
      }
      color.createSpan({text:item.color || categoryLabel(item.category)});
      const count = readWearCount(item);
      const cpw = costPerWear(item);
      const extra = [item.season, item.style, count ? `穿 ${count} 次` : '', cpw !== undefined ? `¥${cpw}/次` : ''].filter(Boolean);
      if (extra.length) caption.createSpan({cls:'wm-extra',text:extra.join('　')});
      card.onclick = () => new DetailModal(this.plugin, item).open();
    }
  }
  async onClose() {
    this.grid = undefined;
    this.items = [];
    this.contentEl.empty();
  }
}

// Use buttons for the usual case. Keep values in the same format as existing notes.
function choiceField(parent, {key,label,values}, original) {
  const group = parent.createDiv({cls:'wm-field wm-field-'+key, attr:{role:'group','aria-label':label}});
  const heading = group.createDiv({cls:'wm-choice-heading'});
  heading.createSpan({text:label});
  const status = heading.createSpan({cls:'wm-choice-status',attr:{'aria-live':'polite'}});
  const toggle = action(heading, '自定义'+label, 'plus', () => {
    if (custom.hidden) {
      showCustom(true);
      input.focus();
    } else {
      commit();
    }
  }, 'wm-custom-toggle', '自定义');
  const list = group.createDiv({cls:'wm-choices'});
  const extras = group.createDiv({cls:'wm-choices wm-extra-choices'});
  const custom = group.createDiv({cls:'wm-custom-input'});
  const input = custom.createEl('input',{attr:{type:'text','aria-label':'输入'+label,placeholder:'输入'+label+'名称'}});
  action(custom, '添加'+label, '', commit, 'wm-custom-add', '确定');
  const selected = new Set(tags(original));
  const initial = [...selected].join('、');
  const buttons = new Map();
  function update() {
    for (const [name,button] of buttons) button.setAttribute('aria-pressed',String(selected.has(name)));
    const activeColor = Boolean(key === 'color' && selected.size);
    status.classList.toggle('wm-selected', activeColor);
    status.setText(activeColor ? [...selected].join('、') : '可多选');
  }
  function addOption(name, preset) {
    if (buttons.has(name)) return;
    const tone = key === 'color' && swatchTone(name);
    const button = action(preset ? list : extras, name, '', () => {
      if (selected.has(name)) selected.delete(name);
      else selected.add(name);
      update();
    }, 'wm-option');
    if (tone) button.createSpan({cls:'wm-swatch wm-tone-'+tone,attr:{'aria-hidden':'true'}});
    if (!tone || !preset) button.createSpan({text:name});
    buttons.set(name,button);
  }
  function showCustom(open) {
    custom.hidden = !open;
    toggle.setAttribute('aria-expanded',String(open));
  }
  function commit() {
    for (const name of tags(input.value)) {
      addOption(name,false);
      selected.add(name);
    }
    input.value = '';
    update();
    showCustom(false);
    toggle.focus();
  }
  input.onkeydown = e => {
    if (e.isComposing || (e.key !== 'Enter' && e.key !== 'Escape')) return;
    e.preventDefault();
    e.stopPropagation();
    if (e.key === 'Escape') input.value = '';
    commit();
  };
  for (const name of values) addOption(name,true);
  for (const name of selected) addOption(name,false);
  showCustom(false);
  update();
  return () => {
    // Include typed text even if the user went straight to Save.
    const value = [...new Set([...selected,...tags(input.value)])].join('、');
    if (value === initial) return {};
    return {[key]:value || undefined};
  };
}

function choiceFields(parent, original = {}) {
  const readers = CHOICES.map(field => choiceField(parent,field,original[field.key]));
  return () => Object.assign({}, ...readers.map(read => read()));
}

function detailFields(parent, original = {}) {
  const inputs = [];
  const grid = parent.createDiv({cls:'wm-detail-fields'});
  for (const {key, label, type, hint} of ITEM_DETAILS) {
    const field = grid.createEl('label', {cls:'wm-field wm-field-'+key, text:label});
    const attr = {type};
    if (hint) attr.placeholder = hint;
    if (key === 'price') Object.assign(attr, {min:'0',step:'0.01',inputmode:'decimal'});
    const input = field.createEl('input', {attr});
    input.value = detailText(original[key]);
    // Keep a legacy value intact if the native input cannot represent it.
    inputs.push({key, input, initial:input.value});
  }
  return () => {
    const changes = {};
    for (const {key,input,initial} of inputs) {
      if (input.value === initial) continue;
      changes[key] = parseDetail(key, input.value);
    }
    return changes;
  };
}

class DetailModal extends Modal {
  constructor(plugin, item) {
    super(plugin.app);
    this.plugin = plugin;
    this.item = item;
    const now = new Date();
    this.calYear = now.getFullYear();
    this.calMonth = now.getMonth() + 1;
    this.savingWear = false;
  }
  onOpen() { this.render(); }
  async toggleDate(dateStr) {
    if (this.savingWear) return;
    this.savingWear = true;
    try {
      let result;
      await this.app.fileManager.processFrontMatter(this.item.file, fm => {
        result = toggleWearDate(fm, dateStr);
      });
      if (result) {
        if (result.wearDates.length) this.item.wearDates = result.wearDates;
        else delete this.item.wearDates;
        if (result.wearCount > 0) this.item.wearCount = result.wearCount;
        else delete this.item.wearCount;
      }
      this.render();
      new Notice(result?.worn ? `已记录 ${dateStr} 穿着。` : `已取消 ${dateStr} 穿着记录。`);
    } catch (e) {
      new Notice('更新穿着记录失败：' + (e?.message || String(e)));
    } finally {
      this.savingWear = false;
    }
  }
  renderWearCalendar(parent) {
    const i = this.item;
    const today = formatLocalDate();
    const dates = readWearDates(i.wearDates);
    const totalCount = readWearCount(i);
    const cpw = costPerWear(i);
    const cal = buildWearCalendar(dates, this.calYear, this.calMonth);
    const wornToday = dates.includes(today);

    const section = parent.createDiv({cls:'wm-wear'});
    const head = section.createDiv({cls:'wm-wear-head'});
    const stats = head.createDiv({cls:'wm-wear-stats'});
    stats.createEl('strong', {text:'穿着频率'});
    const meta = [`共 ${totalCount} 次`];
    if (cpw !== undefined) meta.push(`¥${cpw}/次`);
    stats.createSpan({cls:'wm-wear-meta', text:meta.join(' · ')});

    const todayBtn = action(head, wornToday ? '取消今日穿着记录' : '记录今天穿过', wornToday ? 'check' : 'plus', () => {
      const now = new Date();
      this.calYear = now.getFullYear();
      this.calMonth = now.getMonth() + 1;
      return this.toggleDate(today);
    }, 'wm-wear-today' + (wornToday ? ' wm-worn' : ''), wornToday ? '今日已穿' : '今天穿过');
    todayBtn.setAttribute('aria-pressed', String(wornToday));

    const nav = section.createDiv({cls:'wm-cal-nav'});
    action(nav, '上一年', 'chevron-left', () => { this.calYear--; this.render(); }, 'wm-cal-step');
    nav.createSpan({cls:'wm-cal-year', text:`${this.calYear} 年（${cal.yearTotal} 次）`});
    action(nav, '下一年', 'chevron-right', () => { this.calYear++; this.render(); }, 'wm-cal-step');

    const months = section.createDiv({cls:'wm-cal-months', attr:{role:'group', 'aria-label':'月度穿着频率'}});
    for (const m of cal.months) {
      const active = m.month === this.calMonth;
      const btn = action(months, `${this.calYear}年${m.month}月：${m.count}次`, null, () => {
        this.calMonth = m.month;
        this.render();
      }, `wm-cal-month wm-cal-l${m.level}${active ? ' wm-cal-active' : ''}`);
      btn.setAttribute('aria-pressed', String(active));
      btn.createSpan({cls:'wm-cal-m-label', text:`${m.month}月`});
      btn.createSpan({cls:'wm-cal-m-count', text:m.count ? String(m.count) : '·'});
    }

    const sub = section.createDiv({cls:'wm-cal-sub'});
    sub.createSpan({text:`${this.calYear}年${this.calMonth}月 · ${cal.monthTotal} 次`});
    sub.createSpan({cls:'wm-cal-tip', text:'点击日期增删记录'});

    const weekdays = section.createDiv({cls:'wm-cal-weekdays', attr:{'aria-hidden':'true'}});
    for (const w of ['一','二','三','四','五','六','日']) weekdays.createSpan({text:w});

    const days = section.createDiv({cls:'wm-cal-days'});
    for (const cell of cal.days) {
      if (!cell) {
        days.createSpan({cls:'wm-cal-blank'});
        continue;
      }
      const isToday = cell.date === today;
      const cls = `wm-cal-day wm-cal-l${cell.level}${isToday ? ' wm-cal-today' : ''}`;
      const label = `${cell.date} ${cell.worn ? `穿过 ${cell.count} 次，点击取消` : '未穿，点击记录'}`;
      const btn = action(days, label, null, () => this.toggleDate(cell.date), cls, String(cell.day));
      btn.setAttribute('aria-pressed', String(cell.worn));
      btn.dataset.date = cell.date;
    }
  }
  render() {
    const i = this.item;
    this.modalEl.addClass('wearmuse-modal');
    this.titleEl.setText(i.name);
    const body = this.contentEl;
    body.empty();
    displayPhoto(body, this.app, i);
    const details = ITEM_DETAILS.map(({key,label}) => [label, detailText(i[key])]);
    for (const [key,value] of [['分类',categoryLabel(i.category)],['颜色',i.color],['季节',i.season],['风格',i.style],...details,...Object.entries(i.attributes||{}),['备注',i.notes]]) {
      if (!detailText(value)) continue;
      const row = body.createDiv({cls:'wm-detail-row'});
      row.createSpan({text:key});
      row.createSpan({text:value});
    }
    const label = details.every(([,value]) => value) ? '编辑信息' : '补充信息';
    action(body, label, 'pencil', () => new AddModal(this.plugin, i, changes => {
      Object.assign(i, changes);
      this.render();
    }).open(), 'wm-edit-details', label);
    this.renderWearCalendar(body);
    action(body, '打开 Markdown 笔记', 'file-text', async () => {
      try {
        await this.app.workspace.getLeaf('tab').openFile(i.file);
        this.close();
      } catch (e) { new Notice(String(e)); }
    }, 'wm-primary wm-full wm-open-note', '打开笔记编辑');
  }
  onClose() { this.contentEl.empty(); }
}

function customFields(parent, plugin, original) {
  const fields = (plugin.settings?.fields || []).filter(attributeKey);
  if (!fields.length) return () => ({});
  const optional = parent.createEl('details',{cls:'wm-optional wm-attributes'});
  optional.createEl('summary',{text:'自定义属性'}).createSpan({text:'选填'});
  const grid = optional.createDiv({cls:'wm-detail-fields'});
  const inputs = fields.map(key=>{
    const field = grid.createEl('label',{cls:'wm-field',text:key});
    const el = field.createEl('input',{attr:{type:'text'}});
    el.value = detailText(original.attributes?.[key]);
    return {key,el,initial:el.value};
  });
  return () => Object.fromEntries(inputs.filter(x=>x.el.value.trim() !== x.initial)
    .map(x=>[x.key,x.el.value.trim() || undefined]));
}

function categoryField(title, plugin, original) {
  const box = title.createDiv({cls:'wm-field wm-field-category'});
  box.createSpan({text:'分类'});
  const all = new Map(Object.entries(CATEGORY_LABELS));
  if (original === '') all.set('__unset__','未分类');
  for (const key of [...(plugin.settings?.categories || []), ...plugin.items().map(i=>i.category), original]) {
    if (key && !all.has(key) && !Object.values(CATEGORY_LABELS).includes(key)) all.set(key,key);
  }
  if (original && !all.has(original)) all.set(original,original);
  const select = dropdown(box,'分类',[...all,['','＋ 自定义分类']],original === '' ? '__unset__' : original || 'Top',v=>{
    custom.hidden = Boolean(v);
    custom.required = !v;
    if (!v) custom.focus();
  });
  const custom = box.createEl('input',{attr:{type:'text',placeholder:'输入分类','aria-label':'自定义分类'}});
  custom.hidden = true;
  return () => {
    if (select.value === '__unset__') return '';
    if (select.value) return select.value;
    const value = custom.value.trim();
    if (!value || value === '全部' || value === '__unset__') throw new Error('请填写分类名称。');
    return value;
  };
}

class AddModal extends Modal {
  constructor(plugin, item, onSaved) {
    super(plugin.app);
    this.plugin = plugin;
    this.item = item;
    this.onSaved = onSaved;
  }
  onOpen() {
    this.modalEl.addClass('wearmuse-modal');
    this.modalEl.addClass('wm-add-modal');
    const original = this.item || {};
    this.titleEl.setText(this.item ? '编辑单品' : '添加单品');
    const form = this.contentEl.createEl('form',{cls:this.item ? 'wm-form wm-edit-form' : 'wm-form'});
    const media = form.createDiv({cls:'wm-media'});
    const upload = media.createEl('label',{cls:'wm-upload'});
    const preview = upload.createDiv({cls:'wm-placeholder'});
    setIcon(preview.createSpan(), 'image-plus');
    preview.createSpan({text:'选择照片'});
    const photo = upload.createEl('input',{attr:{type:'file',accept:'image/jpeg,image/png,image/webp,image/gif','aria-label':'单品图片'}});
    let picture;
    let clearImage = false;
    const remove = action(media, '移除照片', 'x', () => {
      this.clearPreview();
      picture = undefined;
      clearImage = true;
      preview.hidden = false;
      remove.hidden = true;
    }, 'wm-remove-photo');
    remove.hidden = !original.image;
    const old = original.image && this.app.vault.getAbstractFileByPath(original.image);
    if (old instanceof TFile) {
      preview.hidden = true;
      this.thumbnail = upload.createEl('img',{attr:{src:this.app.vault.getResourcePath(old),alt:'点击更换照片'}});
    }
    const selectPhoto = file => {
      if (!file) return;
      if (file.size > 20 * 1024 * 1024 || !['image/jpeg','image/png','image/webp','image/gif'].includes(file.type)) {
        new Notice('请选择不超过 20 MB 的 JPEG、PNG、WebP 或 GIF 图片。');
        return;
      }
      this.clearPreview();
      picture = file;
      clearImage = false;
      this.url = URL.createObjectURL(file);
      this.thumbnail = upload.createEl('img',{attr:{src:this.url,alt:'照片预览'}});
      preview.hidden = true;
      remove.hidden = false;
    };
    photo.onchange = () => { selectPhoto(photo.files?.[0]); photo.value = ''; };
    upload.ondragover = e => { e.preventDefault(); upload.classList.toggle('wm-drag',true); };
    upload.ondragleave = () => upload.classList.toggle('wm-drag',false);
    upload.ondrop = e => {
      e.preventDefault();
      e.stopPropagation();
      upload.classList.toggle('wm-drag',false);
      selectPhoto(e.dataTransfer?.files[0]);
    };
    const info = form.createDiv({cls:'wm-info'});
    const title = info.createDiv({cls:'wm-identity'});
    const name = title.createEl('label',{cls:'wm-field wm-field-name',text:'名称'})
      .createEl('input',{attr:{type:'text',placeholder:'例如，挂脖针织背心'}});
    name.required = true;
    name.value = original.name || '';
    const getCategory = categoryField(title, this.plugin, this.item ? original.category || '' : undefined);
    const getChoices = choiceFields(info, original);
    const notes = form.createEl('label',{cls:'wm-field wm-field-notes',text:'备注'})
      .createEl('textarea',{attr:{placeholder:'穿着感受或搭配建议'}});
    notes.value = original.notes || '';
    const optional = form.createEl('details', {cls:'wm-optional'});
    const summary = optional.createEl('summary', {text:'价格、购买日期、材质、版型'});
    summary.createSpan({text:'选填'});
    optional.open = Boolean(this.item);
    const getDetails = detailFields(optional,original);
    const getCustom = customFields(form,this.plugin,original);
    const save = form.createEl('button',{text:this.item ? '保存修改' : '保存单品',cls:'wm-action wm-primary wm-full',attr:{type:'submit'}});
    form.onsubmit = async event => {
      event.preventDefault();
      if (save.disabled) return;
      if (!name.value.trim()) { new Notice('请输入单品名称。'); name.focus(); return; }
      save.disabled = true;
      try {
        const data = {name:name.value.trim(),category:getCategory(),notes:notes.value.trim()};

        if (this.item) {
          const changes = {...getChoices(),...getDetails()};
          for (const [key,value] of Object.entries(data)) {
            if (value !== detailText(original[key])) changes[key] = value;
          }
          if (clearImage && original.image) changes.image = undefined;
          const attributes = getCustom();
          if (Object.keys(changes).length || picture || Object.keys(attributes).length) {
            const created = picture && await storePhoto(this.plugin, data.name, picture);
            if (created) changes.image = created.path;
            try {
              await this.app.fileManager.processFrontMatter(original.file, fm => {
                patchDetails(fm,original,changes,attributes);
              });
            } catch (e) {
              if (created) {
                try { await this.app.fileManager.trashFile(created); }
                catch { new Notice('新照片未关联，请检查 ' + created.path); }
              }
              throw e;
            }
            if (original.image && Object.hasOwn(changes,'image')) {
              try {
                await this.app.vault.process(original.file, text=>replaceCover(text,original.image,changes.image));
              } catch {
                new Notice('已更新照片属性，请检查笔记正文里的封面。');
              }
            }
          }
          this.close();
          this.onSaved({...changes, attributes:{...original.attributes,...attributes}});
          new Notice('单品信息已更新。');
        } else {
          await this.plugin.createItem({...data,color:'',season:'',style:'',...getChoices(),...getDetails(),attributes:getCustom()}, picture);
          this.close();
          new Notice('单品已保存。');
        }
      } catch(e) { new Notice('保存失败：'+String(e)); save.disabled = false; }
    };
    if (!this.item) name.focus();
  }
  clearPreview() {
    if (this.url) URL.revokeObjectURL(this.url);
    this.url = null;
    this.thumbnail?.remove();
    this.thumbnail = null;
  }
  onClose() { this.clearPreview(); this.contentEl.empty(); }
}

function money(value) {
  return value == null ? '—' : '¥'+value.toLocaleString('zh-CN',{maximumFractionDigits:2});
}

class StatsModal extends Modal {
  constructor(plugin) {
    super(plugin.app);
    this.plugin=plugin;
    this.category='';
    this.days=90;
    this.order=null;
    this.limit=30;
  }
  onOpen() {
    this.modalEl.addClass('wearmuse-modal');
    this.modalEl.addClass('wm-stats-modal');
    this.titleEl.setText('衣柜统计');
    (this.plugin.statsViews ||= new Set()).add(this);
    this.render();
  }
  render() {
    const body=this.contentEl;
    const items=this.plugin.items();
    const groups=groupItems(items);
    if (!groups.has(this.category)) this.category='';
    const data=wardrobeStats(groups.get(this.category) || items,this.days);
    this.order ||= data.worn.length ? 'worn' : 'unworn';
    body.empty();
    const controls=body.createDiv({cls:'wm-stat-controls'});
    dropdown(controls,'统计分类',[['','全部分类'],...[...groups.keys()].map(c=>[c,c])],this.category,value=>{
      this.category=value;
      this.order=null;
      this.limit=30;
      this.render();
    });
    const metrics=body.createDiv({cls:'wm-metrics'});
    for (const [title,value,extra] of [
      ['单品总数',String(data.count),this.category || groups.size+' 个分类'],
      ['已知总价',money(data.total),data.priced+' 件有价格'],
      ['平均单次成本',money(data.average),data.pricedWears+' 次有效记录']
    ]) {
      const cell=metrics.createDiv();
      cell.createSpan({text:title});
      cell.createEl('strong',{text:value});
      cell.createEl('small',{text:extra});
    }
    const formula=body.createEl('details',{cls:'wm-stat-formula'});
    formula.createEl('summary',{text:'统计说明'});
    formula.createEl('p',{text:'总价仅合计已填价格。平均单次成本为有价格且穿过的单品总价除以它们的总穿着次数。缺少可计算的数据时显示「—」。'});
    const tabs=body.createDiv({cls:'wm-stat-tabs',attr:{role:'group','aria-label':'穿着情况'}});
    for (const [key,title] of [['worn','最常穿'],['unworn','未穿过'],['idle','长期闲置']]) {
      const btn=action(tabs,title,'',()=>{
        this.order=key;
        this.limit=30;
        this.render();
      },'wm-stat-tab',title+' '+data[key].length);
      btn.setAttribute('aria-pressed',String(key===this.order));
    }
    if (this.order==='idle') {
      const period=body.createDiv({cls:'wm-stat-period'});
      dropdown(period,'闲置天数',[30,90,180,365].map(n=>[String(n),n+' 天及以上']),String(this.days),value=>{
        this.days=Number(value);
        this.limit=30;
        this.render();
      });
      period.createSpan({text:'按最近一次穿着日期计算。'+(data.undated ? data.undated+' 件有次数、无日期，未计入。':'')});
    } else if (this.order==='unworn') {
      body.createEl('p',{cls:'wm-help',text:'这里列出穿着记录为零的单品，包含尚未补录的衣物。'});
    }
    const entries=data[this.order];
    if (!entries.length) {
      body.createEl('p',{cls:'wm-stat-empty',text:data.count ? '暂无符合条件的单品' : '添加第一件衣服后即可查看统计。'});
      return;
    }
    const list=body.createDiv({cls:'wm-stat-list'});
    for (const [index,row] of entries.slice(0,this.limit).entries()) {
      const item=row.item;
      const button=action(list,'查看 '+item.name,'',()=>new DetailModal(this.plugin,item).open(),'wm-stat-item');
      button.createSpan({cls:'wm-rank',text:String(index+1).padStart(2,'0')});
      displayPhoto(button,this.app,item);
      const label=button.createSpan({cls:'wm-stat-label'});
      label.createEl('strong',{text:item.name});
      label.createEl('small',{text:[item.color,categoryLabel(item.category)].filter(Boolean).join(' · ')});
      const meta=button.createSpan({cls:'wm-stat-value'});
      meta.createSpan({text:this.order==='idle' ? row.days+' 天' : row.count+' 次'});
      let price;
      try { price=parseDetail('price',item.price); } catch {}
      const hint=this.order==='idle' ? row.last : row.cost==null ? money(price) : money(row.cost)+'/次';
      if (hint!=='—') meta.createEl('small',{text:hint});
    }
    if (entries.length>this.limit) action(body,'显示更多','',()=>{
      this.limit+=30;
      this.render();
    },'wm-full','显示更多');
  }
  onClose() {
    this.plugin.statsViews.delete(this);
    this.contentEl.empty();
  }
}
