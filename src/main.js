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
class ClosetSettings extends PluginSettingTab {
  constructor(plugin) {super(plugin.app,plugin);this.plugin=plugin;}
  display() {
    this.containerEl.empty();
    for (const [key,label] of [['folder','衣柜目录'],['imageFolder','图片目录']]) {
      new Setting(this.containerEl).setName(label).setDesc('填写相对于当前仓库的路径。修改路径不会移动已有文件。').addText(t => t.setValue(this.plugin.settings[key]).onChange(async value => {
        const v = value.trim().replace(/^\/+|\/+$/g,'');
        if (!v || v.split('/').some(s => !s || s === '.' || s === '..' || s.startsWith('.')) || /[\\:*?"<>|\x00-\x1f]/.test(v)) return;
        this.plugin.settings[key] = normalizePath(v); await this.plugin.saveData(this.plugin.settings); this.plugin.refresh(); this.plugin.scheduleIndex();
      }));
    }
    new Setting(this.containerEl)
      .setName('自动更新 AI 索引')
      .setDesc('衣柜笔记变化时，自动覆盖更新衣柜目录下的 wearmuse-index.json，方便 AI 随时读取最新状态。')
      .addToggle(t => t.setValue(this.plugin.settings.autoIndex !== false).onChange(async value => {
        this.plugin.settings.autoIndex = value;
        await this.plugin.saveData(this.plugin.settings);
        if (value) this.plugin.syncIndex().catch(() => {});
      }));
  }
}
module.exports = class WearMuse extends Plugin {
  async onload() {
    this.settings = Object.assign({},DEFAULTS,await this.loadData());
    this.lastIndex = null;
    this.registerView(VIEW,leaf => new ClosetView(leaf,this));
    this.addRibbonIcon('shirt','打开衣柜',() => this.openView());
    this.addCommand({id:'open-closet',name:'打开衣柜',callback:()=>this.openView()});
    this.addCommand({id:'add-clothing',name:'添加单品',callback:()=>new AddModal(this).open()});
    this.addCommand({id:'export-context',name:'导出 AI 清单',callback:()=>this.exportContext().catch(e=>new Notice(String(e)))});
    this.addCommand({id:'sync-index',name:'更新 AI 索引',callback:()=>this.syncIndex(true).catch(e=>new Notice(String(e)))});
    this.addSettingTab(new ClosetSettings(this));
    let timer;
    const update = () => {
      clearTimeout(timer);
      timer = setTimeout(() => {
        this.refresh();
        this.scheduleIndex();
      }, 150);
    };
    this.register(() => { clearTimeout(timer); clearTimeout(this.indexTimer); });
    this.registerEvent(this.app.metadataCache.on('changed', update));
    this.registerEvent(this.app.metadataCache.on('resolved', update));
    for (const event of ['delete','rename']) this.registerEvent(this.app.vault.on(event, update));
    this.app.workspace.onLayoutReady(() => this.scheduleIndex());
  }
  scheduleIndex() {
    if (this.settings.autoIndex === false) return;
    clearTimeout(this.indexTimer);
    this.indexTimer = setTimeout(() => {
      this.syncIndex().catch(() => {});
    }, 400);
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
      return [{file,path:file.path,name:stringValue(fm.name)||file.basename,category:stringValue(fm.category),color:stringValue(fm.color),season:stringValue(fm.season),style:stringValue(fm.style),image:stringValue(fm.image),notes:stringValue(fm.notes),...readDetails(fm),...readWear(fm)}];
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
  async syncIndex(notify = false) {
    const vault = this.app.vault;
    const folder = vault.getAbstractFileByPath(this.settings.folder);
    if (!folder && !notify) return;
    await ensureFolder(vault, this.settings.folder);
    const data = makeContext(this.items());
    const path = normalizePath(`${this.settings.folder}/wearmuse-index.json`);
    const existing = vault.getAbstractFileByPath(path);
    if (existing instanceof TFile) {
      if (this.lastIndex === data) {
        if (notify) new Notice('AI 索引已是最新：' + path);
        return path;
      }
      const current = await vault.cachedRead(existing);
      if (current === data) {
        this.lastIndex = data;
        if (notify) new Notice('AI 索引已是最新：' + path);
        return path;
      }
      await vault.modify(existing, data);
    } else if (!existing) {
      await vault.create(path, data);
    } else {
      throw new Error('索引路径被文件夹占用：' + path);
    }
    this.lastIndex = data;
    if (notify) new Notice('AI 索引已更新至 ' + path);
    return path;
  }
  async exportContext() {
    const vault=this.app.vault; await ensureFolder(vault,this.settings.folder);
    const data = makeContext(this.items());
    const path = freePath(vault,this.settings.folder,'wearmuse-export','json');
    await vault.create(path,data); new Notice('已导出至 '+path);
  }
};
