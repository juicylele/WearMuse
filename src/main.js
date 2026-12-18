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
async function storePhoto(plugin, name, photo) {
  const vault = plugin.app.vault;
  const ext = {'image/jpeg':'jpg','image/png':'png','image/webp':'webp','image/gif':'gif'}[photo.type];
  if (!ext || photo.size > 20*1024*1024) throw new Error('请选择不超过 20 MB 的 JPEG、PNG、WebP 或 GIF 图片。');
  await ensureFolder(vault,plugin.settings.imageFolder);
  return vault.createBinary(freePath(vault,plugin.settings.imageFolder,safeName(name),ext),await photo.arrayBuffer());
}

function validFolder(value) {
  const v = String(value ?? '').trim().replace(/^\/+|\/+$/g,'');
  if (!v || v.split('/').some(s => !s || s === '.' || s === '..' || s.startsWith('.')) || /[\\:*?"<>|\x00-\x1f]/.test(v)) return '';
  return normalizePath(v);
}

class ClosetSettings extends PluginSettingTab {
  constructor(plugin) {super(plugin.app,plugin);this.plugin=plugin;}
  display() {
    this.containerEl.empty();
    for (const [key,label] of [['folder','衣柜目录'],['imageFolder','图片目录']]) {
      let raw = this.plugin.settings[key];
      new Setting(this.containerEl).setName(label)
        .setDesc('填写相对于当前仓库的路径。修改路径不会移动已有文件。')
        .addText(t => t.setValue(raw).onChange(value => { raw = value; }))
        .addButton(b => b.setButtonText('保存').onClick(async () => {
          const v = validFolder(raw);
          if (!v) return new Notice('请填写有效的仓库相对路径');
          this.plugin.settings[key] = v;
          await this.plugin.saveData(this.plugin.settings);
          this.plugin.refresh();
          this.plugin.scheduleIndex();
          new Notice(label + '已保存');
        }));
    }
    for (const [key,label,example] of [['categories','自定义分类','包袋、首饰'],['fields','自定义属性','品牌、尺码、购买渠道']]) {
      let raw = (this.plugin.settings[key] || []).join('、');
      new Setting(this.containerEl).setName(label)
        .setDesc('用顿号分隔，保存后可在单品中填写。移除设置会保留原笔记内容。')
        .addText(t=>t.setPlaceholder(example).setValue(raw).onChange(value=>{raw=value;}))
        .addButton(b=>b.setButtonText('保存').onClick(async()=>{
          const values = [...new Set(tags(raw))];
          const bad = values.find(v=>key === 'fields' ? !attributeKey(v) : v === '全部' || v === '__unset__');
          if (bad) return new Notice('名称不可用，请换一个名称 ' + bad);
          this.plugin.settings[key] = values;
          await this.plugin.saveData(this.plugin.settings);
          this.plugin.refresh();
          this.plugin.scheduleIndex();
          new Notice(label+'已保存');
        }));
    }
    new Setting(this.containerEl)
      .setName('自动更新 AI 索引')
      .setDesc('在衣柜目录维护 wearmuse-index.json 分类目录和 WearMuse-Index 下的分类清单，仅更新有变化的文件。')
      .addToggle(t => t.setValue(this.plugin.settings.autoIndex !== false).onChange(async value => {
        this.plugin.settings.autoIndex = value;
        await this.plugin.saveData(this.plugin.settings);
        if (value) this.plugin.scheduleIndex();
        else clearTimeout(this.plugin.indexTimer);
      }));
  }
}
module.exports = class WearMuse extends Plugin {
  async loadSettings() {
    const raw = Object.assign({}, DEFAULTS, await this.loadData());
    this.settings = {
      ...raw,
      folder: validFolder(raw.folder) || DEFAULTS.folder,
      imageFolder: validFolder(raw.imageFolder) || DEFAULTS.imageFolder,
      categories: Array.isArray(raw.categories) ? raw.categories : [],
      fields: Array.isArray(raw.fields) ? raw.fields : [],
      autoIndex: raw.autoIndex !== false
    };
  }
  async onExternalSettingsChange() {
    await this.loadSettings();
    if (this.settings.autoIndex === false) clearTimeout(this.indexTimer);
    this.refresh();
    this.scheduleIndex();
  }
  async onload() {
    await this.loadSettings();
    this.indexQueue = Promise.resolve();
    this.registerView(VIEW,leaf => new ClosetView(leaf,this));
    this.addRibbonIcon('shirt','打开衣柜',() => this.openView());
    this.addCommand({id:'open-closet',name:'打开衣柜',callback:()=>this.openView()});
    this.addCommand({id:'add-clothing',name:'添加单品',callback:()=>new AddModal(this).open()});
    this.addCommand({id:'export-context',name:'导出 AI 清单',callback:()=>this.exportContext().catch(e=>new Notice(String(e)))});
    this.addCommand({id:'import-closet',name:'批量导入衣柜',callback:()=>new ImportModal(this).open()});
    this.addCommand({id:'export-gallery',name:'导出清单和图册',callback:()=>new ExportModal(this).open()});
    this.addCommand({id:'stats',name:'查看衣柜统计',callback:()=>new StatsModal(this).open()});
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
      if (this.settings.autoIndex !== false) this.syncIndex().catch(error=>{
        if (this.indexError !== error.message) new Notice('无法更新 AI 索引。'+error.message);
        this.indexError = error.message;
      });
    }, 400);
  }
  async openView() {
    let leaf = this.app.workspace.getLeavesOfType(VIEW)[0];
    if (!leaf) {leaf=this.app.workspace.getLeaf('tab'); await leaf.setViewState({type:VIEW,active:true});}
    await this.app.workspace.revealLeaf(leaf);
  }
  refresh() {
    for (const leaf of this.app.workspace.getLeavesOfType(VIEW)) if (leaf.view instanceof ClosetView) leaf.view.refresh();
    for (const view of this.statsViews || []) view.render();
  }
  items() {
    return this.app.vault.getMarkdownFiles().filter(f => isWithin(f.path,this.settings.folder)).flatMap(file => {
      const fm = this.app.metadataCache.getFileCache(file)?.frontmatter;
      if (fm?.type !== 'clothing') return [];
      return [{file,path:file.path,name:stringValue(fm.name)||file.basename,category:stringValue(fm.category),color:stringValue(fm.color),season:stringValue(fm.season),style:stringValue(fm.style),image:stringValue(fm.image),notes:stringValue(fm.notes),attributes:readAttributes(fm,this.settings.fields),...readDetails(fm),...readWear(fm)}];
    });
  }
  async createItem(item,photo) {
    const vault=this.app.vault; const data={...item,name:item.name.trim(),image:''};
    await ensureFolder(vault,this.settings.folder);
    let createdPhoto;
    try {
      if (photo) {
        createdPhoto = await storePhoto(this, data.name, photo);
        data.image = createdPhoto.path;
      }
      await vault.create(freePath(vault,this.settings.folder,safeName(data.name),'md'),toNote(data));
    } catch(e) {if(createdPhoto) {try {await this.app.fileManager.trashFile(createdPhoto);} catch {new Notice('图片目录中有一张未关联的图片。');}} throw e;}
  }
  syncIndex(notify = false) {
    // Queue requests so a slow write cannot overwrite a later edit.
    const run = () => this.writeIndex(notify);
    this.indexQueue = (this.indexQueue || Promise.resolve()).then(run,run);
    return this.indexQueue;
  }
  async writeIndex(notify) {
    const {vault} = this.app;
    const folder = this.settings.folder;
    if (!notify && (this.settings.autoIndex === false || !vault.getAbstractFileByPath(folder))) return;
    const {catalog,parts} = categoryIndex(this.items(),folder);
    const root = normalizePath(folder+'/wearmuse-index.json');
    const dir = normalizePath(folder+'/WearMuse-Index');
    await ensureFolder(vault,parts.size ? dir : folder);
    const read = async path => {
      const file = vault.getAbstractFileByPath(path);
      if (!file) return {};
      if (!(file instanceof TFile)) throw new Error('文件夹占用了索引路径 '+path);
      const text = await vault.cachedRead(file);
      try { return {file,text,data:JSON.parse(text)}; }
      catch { throw new Error('保留无法识别的文件 '+path); }
    };
    const old = await read(root);
    if (old.file && !(old.data?.schema==='wearmuse/v1' && Array.isArray(old.data.items)) &&
        !(old.data?.schema===catalog.schema && Array.isArray(old.data.categories))) {
      throw new Error('保留同名文件 '+root);
    }
    const write = async (path,prev,data) => {
      const text = JSON.stringify(data);
      if (!prev.file) await vault.create(path,text);
      else if (text !== prev.text) await vault.modify(prev.file,text);
    };
    const cache = this.categoryCache ||= new Map();
    for (const [relative,part] of parts) {
      const path = normalizePath(folder+'/'+relative);
      const file = vault.getAbstractFileByPath(path);
      const cached = cache.get(path);
      const content = JSON.stringify(part);
      if (!notify && file && cached?.file===file && cached.mtime===file.stat.mtime &&
          cached.size===file.stat.size && cached.content===content) continue;
      const prev = await read(path);
      if (prev.file && (prev.data?.schema!==part.schema || prev.data.category!==part.category)) {
        throw new Error('保留同名文件 '+path);
      }
      await write(path,prev,part);
      const saved = vault.getAbstractFileByPath(path);
      if (saved) cache.set(path,{file:saved,mtime:saved.stat.mtime,size:saved.stat.size,content});
    }
    // Publish the directory only after all referenced files exist.
    await write(root,old,catalog);
    if (old.data?.schema===catalog.schema) {
      for (const entry of old.data.categories) {
        if (typeof entry?.category!=='string' || parts.has(entry.file) ||
            entry.file!=='WearMuse-Index/'+indexFileName(entry.category)) continue;
        const path=normalizePath(folder+'/'+entry.file);
        cache.delete(path);
        const prev=await read(path);
        if (prev.data?.schema==='wearmuse/category-v2' && prev.data.category===entry.category) {
          await this.app.fileManager.trashFile(prev.file);
        }
      }
    }
    this.indexError = null;
    if (notify) new Notice('AI 索引已更新，'+parts.size+' 个分类，共 '+catalog.total+' 件。');
    return root;
  }
  async exportContext(choose = false, selection) {
    if (choose) return new ExportModal(this,selection).open();
    const vault=this.app.vault; await ensureFolder(vault,this.settings.folder);
    const data = makeContext(selection ?? this.items());
    const path = freePath(vault,this.settings.folder,'wearmuse-export','json');
    await vault.create(path,data); new Notice('已导出至 '+path);
  }
};
