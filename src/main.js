const {Plugin, ItemView, Modal, Setting, PluginSettingTab, Notice, TFile, TFolder, normalizePath} = require('obsidian');
const VIEW = 'wearmuse-view';
const DEFAULTS = {folder:'Closet', imageFolder:'Closet/Images'};
const isWithin = (path, folder) => !folder || path.startsWith(folder + '/');
async function ensureFolder(vault, path) {
  let p = '';
  for (const part of path.split('/').filter(Boolean)) {
    p = p ? p + '/' + part : part;
    const existing = vault.getAbstractFileByPath(p);
    if (!existing) await vault.createFolder(p);
    else if (!(existing instanceof TFolder)) throw new Error('路径不是文件夹：' + p);
  }
}
function freePath(vault, folder, stem, ext) {
  let n = 0, path;
  do { path = normalizePath(`${folder}/${stem}${n ? '-' + n : ''}.${ext}`); n++; } while (vault.getAbstractFileByPath(path));
  return path;
}
class ClosetView extends ItemView {
  constructor(leaf, plugin) { super(leaf); this.plugin = plugin; this.query = ''; this.category = ''; }
  getViewType() { return VIEW; }
  getDisplayText() { return 'WearMuse'; }
  getIcon() { return 'shirt'; }
  async onOpen() {
    const root = this.contentEl; root.empty(); root.addClass('wearmuse-root');
    root.createEl('h2', {text:'WearMuse'});
    const toolbar = root.createDiv({cls:'wearmuse-toolbar'});
    const add = toolbar.createEl('button', {text:'添加单品'}); add.onclick = () => new AddModal(this.plugin).open();
    const exp = toolbar.createEl('button', {text:'导出 AI 清单'}); exp.onclick = () => this.plugin.exportContext().catch(e => new Notice(String(e)));
    const input = toolbar.createEl('input', {attr:{type:'search',placeholder:'搜索单品', 'aria-label':'搜索单品'}}); input.value = this.query;
    input.oninput = () => { this.query = input.value; this.refresh(); };
    const select = toolbar.createEl('select', {attr:{'aria-label':'分类'}});
    select.createEl('option',{text:'全部分类',attr:{value:''}});
    for (const category of CATEGORIES) select.createEl('option',{text:CATEGORY_LABELS[category] || category,attr:{value:category}});
    select.value = this.category; select.onchange = () => {this.category = select.value; this.refresh();};
    this.grid = root.createDiv({cls:'wearmuse-grid'}); this.refresh();
  }
  refresh() {
    if (!this.grid) return;
    this.grid.empty();
    const items = this.plugin.items().filter(i => matches(i,this.query,this.category));
    if (!items.length) this.grid.createEl('p',{text:'没有匹配的单品，请添加单品或调整筛选条件。'});
    for (const item of items) {
      const card = this.grid.createEl('button',{cls:'wearmuse-card',attr:{'aria-label':'打开 '+item.name}});
      const photo = item.image && this.app.vault.getAbstractFileByPath(item.image);
      if (photo instanceof TFile) card.createEl('img',{attr:{src:this.app.vault.getResourcePath(photo),alt:item.name,loading:'lazy'}});
      else card.createDiv({cls:'wearmuse-placeholder',text:'暂无图片'});
      card.createEl('strong',{text:item.name});
      card.createEl('small',{text:[CATEGORY_LABELS[item.category] || item.category,item.color,item.season].filter(Boolean).join(' · ')});
      card.onclick = () => this.app.workspace.getLeaf('tab').openFile(item.file).catch(e => new Notice(String(e)));
    }
  }
  async onClose() { this.grid = undefined; }
}
class AddModal extends Modal {
  constructor(plugin) { super(plugin.app); this.plugin = plugin; }
  onOpen() {
    this.titleEl.setText('添加单品');
    const item = {name:'',category:'Top',color:'',season:'',style:'',notes:'',image:''};
    for (const [key,label] of [['name','名称'],['color','颜色'],['season','季节'],['style','风格'],['notes','备注']]) {
      new Setting(this.contentEl).setName(label).addText(t => t.onChange(v => item[key] = v));
    }
    new Setting(this.contentEl).setName('分类').addDropdown(d => {for (const c of CATEGORIES) d.addOption(c,CATEGORY_LABELS[c]); d.setValue(item.category).onChange(v => item.category=v);});
    const photo = this.contentEl.createEl('input',{attr:{type:'file',accept:'image/jpeg,image/png,image/webp,image/gif','aria-label':'单品图片'}});
    new Setting(this.contentEl).addButton(b => b.setButtonText('保存').setCta().onClick(async () => {
      if (!item.name.trim()) {new Notice('请输入单品名称。'); return;}
      b.setDisabled(true);
      try {await this.plugin.createItem(item,photo.files?.[0]); this.close(); new Notice('单品已保存。');}
      catch(e) {new Notice('保存失败：'+String(e)); b.setDisabled(false);}
    }));
  }
  onClose() { this.contentEl.empty(); }
}
class ClosetSettings extends PluginSettingTab {
  constructor(plugin) {super(plugin.app,plugin);this.plugin=plugin;}
  display() {
    this.containerEl.empty();
    for (const [key,label] of [['folder','衣柜目录'],['imageFolder','图片目录']]) {
      new Setting(this.containerEl).setName(label).setDesc('填写相对于当前仓库的路径。修改路径不会移动已有文件。').addText(t => t.setValue(this.plugin.settings[key]).onChange(async value => {
        const v = value.trim().replace(/^\/+|\/+$/g,'');
        if (!v || v.split('/').some(s => !s || s === '.' || s === '..' || s.startsWith('.')) || /[\\:*?"<>|\x00-\x1f]/.test(v)) return;
        this.plugin.settings[key] = normalizePath(v); await this.plugin.saveData(this.plugin.settings); this.plugin.refresh();
      }));
    }
  }
}
module.exports = class WearMuse extends Plugin {
  async onload() {
    this.settings = Object.assign({},DEFAULTS,await this.loadData());
    this.registerView(VIEW,leaf => new ClosetView(leaf,this));
    this.addRibbonIcon('shirt','打开衣柜',() => this.openView());
    this.addCommand({id:'open-closet',name:'打开衣柜',callback:()=>this.openView()});
    this.addCommand({id:'add-clothing',name:'添加单品',callback:()=>new AddModal(this).open()});
    this.addCommand({id:'export-context',name:'导出 AI 清单',callback:()=>this.exportContext().catch(e=>new Notice(String(e)))});
    this.addSettingTab(new ClosetSettings(this));
    this.registerEvent(this.app.metadataCache.on('changed',()=>this.refresh()));
    for (const event of ['delete','rename']) this.registerEvent(this.app.vault.on(event,()=>this.refresh()));
  }
  async openView() {
    let leaf = this.app.workspace.getLeavesOfType(VIEW)[0];
    if (!leaf) {leaf=this.app.workspace.getLeaf('tab'); await leaf.setViewState({type:VIEW,active:true});}
    await this.app.workspace.revealLeaf(leaf);
  }
  refresh() {for (const leaf of this.app.workspace.getLeavesOfType(VIEW)) if (leaf.view instanceof ClosetView) leaf.view.refresh();}
  items() {
    return this.app.vault.getMarkdownFiles().filter(f => isWithin(f.path,this.settings.folder)).flatMap(file => {
      const fm = this.app.metadataCache.getFileCache(file)?.frontmatter;
      if (fm?.type !== 'clothing') return [];
      return [{file,path:file.path,name:stringValue(fm.name)||file.basename,category:stringValue(fm.category),color:stringValue(fm.color),season:stringValue(fm.season),style:stringValue(fm.style),image:stringValue(fm.image),notes:stringValue(fm.notes)}];
    });
  }
  async createItem(item,photo) {
    const vault=this.app.vault; const data={...item,name:item.name.trim(),image:''};
    await ensureFolder(vault,this.settings.folder);
    let createdPhoto;
    try {
      if(photo) {
        const ext = {'image/jpeg':'jpg','image/png':'png','image/webp':'webp','image/gif':'gif'}[photo.type];
        if (!ext || photo.size>20*1024*1024) throw new Error('请选择不超过 20 MB 的 JPEG、PNG、WebP 或 GIF 图片。');
        await ensureFolder(vault,this.settings.imageFolder);
        data.image=freePath(vault,this.settings.imageFolder,safeName(data.name),ext);
        createdPhoto=await vault.createBinary(data.image,await photo.arrayBuffer());
      }
      await vault.create(freePath(vault,this.settings.folder,safeName(data.name),'md'),toNote(data));
    } catch(e) {if(createdPhoto) {try {await vault.delete(createdPhoto);} catch {new Notice('图片目录中有一张未关联的图片。');}} throw e;}
  }
  async exportContext() {
    const vault=this.app.vault; await ensureFolder(vault,this.settings.folder);
    const data = makeContext(this.items());
    const path = freePath(vault,this.settings.folder,'wearmuse-export','json');
    await vault.create(path,data); new Notice('已导出至 '+path);
  }
};
