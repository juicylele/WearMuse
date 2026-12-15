const {Plugin, ItemView, Modal, Setting, PluginSettingTab, Notice, TFile, TFolder, normalizePath, setIcon} = require('obsidian');
const VIEW = 'wearmuse-view';
const DEFAULTS = {folder:'Closet', imageFolder:'Closet/Images'};
const isWithin = (path, folder) => !folder || path.startsWith(folder + '/');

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
    this.searchButton = action(head, '搜索单品', 'search', () => this.toggleSearch(), 'wm-find');
    this.searchButton.setAttribute('aria-expanded', 'false');
    action(head, '导出全部单品的 AI 清单', 'download', () =>
      this.plugin.exportContext().catch(e => new Notice(String(e))), 'wm-export', '导出清单');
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
    const sidebar = content.createDiv({cls:'wm-sidebar'});
    const nav = sidebar.createDiv({cls:'wm-nav'});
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
    dropdown(bar, '排列顺序', [['recent','最近添加'],['name','按名称']], this.criteria.sort,
      sort => { this.criteria.sort = sort; this.draw(); });
    this.layout = action(bar, '切换列表', null, () => {
      this.list = !this.list;
      this.grid.classList.toggle('wm-list', this.list);
      this.syncLayout();
    }, 'wm-layout');
    this.filters = sidebar.createDiv({cls:'wm-filters'});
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
    const labels = [...new Set([...Object.values(CATEGORY_LABELS), ...categories.keys()])].filter(c => categories.has(c));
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
      const tone = swatchTone(item.color);
      if (tone) color.createSpan({cls:'wm-swatch wm-tone-'+tone,attr:{'aria-hidden':'true'}});
      color.createSpan({text:item.color || categoryLabel(item.category)});
      const extra = [item.season, item.style].filter(Boolean);
      if (extra.length) caption.createSpan({cls:'wm-extra',text:extra.join('　')});
      card.onclick = () => new DetailModal(this.app, item).open();
    }
  }
  async onClose() {
    this.grid = undefined;
    this.items = [];
    this.contentEl.empty();
  }
}

class DetailModal extends Modal {
  constructor(app, item) { super(app); this.item = item; }
  onOpen() {
    const i = this.item;
    this.modalEl.addClass('wearmuse-modal');
    this.titleEl.setText(i.name);
    const body = this.contentEl;
    displayPhoto(body, this.app, i);
    for (const [key,value] of [['分类',categoryLabel(i.category)],['颜色',i.color],['季节',i.season],['风格',i.style],['备注',i.notes]]) {
      if (!value) continue;
      const row = body.createDiv({cls:'wm-detail-row'});
      row.createSpan({text:key});
      row.createSpan({text:value});
    }
    action(body, '打开 Markdown 笔记', 'file-text', async () => {
      try {
        await this.app.workspace.getLeaf('tab').openFile(i.file);
        this.close();
      } catch (e) { new Notice(String(e)); }
    }, 'wm-primary wm-full', '打开笔记编辑');
  }
  onClose() { this.contentEl.empty(); }
}

class AddModal extends Modal {
  constructor(plugin) { super(plugin.app); this.plugin = plugin; }
  onOpen() {
    this.modalEl.addClass('wearmuse-modal');
    this.titleEl.setText('添加单品');
    const form = this.contentEl.createEl('form',{cls:'wm-form'});
    const upload = form.createEl('label',{cls:'wm-upload'});
    const preview = upload.createDiv({cls:'wm-placeholder'});
    setIcon(preview.createSpan(), 'image-plus');
    const caption = preview.createSpan({text:'选择照片'});
    const photo = upload.createEl('input',{attr:{type:'file',accept:'image/jpeg,image/png,image/webp,image/gif','aria-label':'单品图片'}});
    photo.onchange = () => {
      this.clearPreview();
      const file = photo.files?.[0];
      caption.setText('选择照片');
      if (!file) return;
      if (file.size > 20 * 1024 * 1024 || !['image/jpeg','image/png','image/webp','image/gif'].includes(file.type)) {
        photo.value = '';
        new Notice('请选择不超过 20 MB 的 JPEG、PNG、WebP 或 GIF 图片。');
        return;
      }
      this.url = URL.createObjectURL(file);
      this.thumbnail = upload.createEl('img',{attr:{src:this.url,alt:'照片预览'}});
      caption.setText('更换照片');
    };
    const fields = {};
    for (const [key, name, hint] of [
      ['name','名称','例如，挂脖针织背心'],['category','分类'],['color','颜色','米白'],
      ['season','季节','春季、秋季'],['style','风格','休闲'],['notes','备注','面料、版型或搭配建议']
    ]) {
      const label = form.createEl('label',{cls:'wm-field wm-field-'+key, text:name});
      if (key === 'category') {
        fields[key] = dropdown(label, name, Object.entries(CATEGORY_LABELS), 'Top', () => {});
      } else {
        fields[key] = label.createEl(key === 'notes' ? 'textarea' : 'input', {attr:{placeholder:hint}});
      }
    }
    fields.name.required = true;
    const save = form.createEl('button',{text:'保存单品',cls:'wm-action wm-primary wm-full',attr:{type:'submit'}});
    form.onsubmit = async event => {
      event.preventDefault();
      if (save.disabled) return;
      if (!fields.name.value.trim()) { new Notice('请输入单品名称。'); fields.name.focus(); return; }
      const data = Object.fromEntries(Object.entries(fields).map(([k,el]) => [k,el.value.trim()]));
      save.disabled = true;
      try {
        await this.plugin.createItem(data, photo.files?.[0]);
        this.close();
        new Notice('单品已保存。');
      } catch(e) { new Notice('保存失败：'+String(e)); save.disabled = false; }
    };
  }
  clearPreview() {
    if (this.url) URL.revokeObjectURL(this.url);
    this.url = null;
    this.thumbnail?.remove();
  }
  onClose() { this.clearPreview(); this.contentEl.empty(); }
}
