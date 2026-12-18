// Read a source folder within this vault. Only new files in the wardrobe are written.
const LEGACY_CATEGORIES = new Map([
  ['coat','Outerwear'],['jacket','Outerwear'],['outerwear','Outerwear'],['top','Top'],['上衣','Top'],
  ['bottom','Bottom'],['pants','Bottom'],['trousers','Bottom'],['skirt','Bottom'],
  ['dress','Dress'],['shoes','Shoes'],['accessory','Accessory'],['accessories','Accessory']
]);

function importRecord(file, fm, body, fields = []) {
  const inline = Object.create(null);
  const text = body.replace(/^---\r?\n[\s\S]*?\r?\n---[ \t]*(?:\r?\n|$)/,'')
    .replace(/^\s*\x60{3}[\s\S]*?\x60{3}/gm,'');
  for (const line of text.split(/\r?\n/)) {
    const pair = line.match(/^\s*(?:[-*]\s+)?([^:\n]{1,50}?)\s*::\s*(.*?)\s*$/);
    if (pair && pair[2]) inline[pair[1].trim()] = pair[2];
  }
  const attrs = {...inline,...fm};
  const pick = (...keys) => {
    const key = keys.find(k=>Object.hasOwn(attrs,k) && detailText(attrs[k]));
    return key ? detailText(attrs[key]) : '';
  };
  const image = pick('image','图片','照片','Image','封面');
  let category = pick('category','分类','类别','Type','类型') || detailText(inline.type);
  const rawPrice = pick('price','Price','价格','购入价');
  if (fm.type !== 'clothing' && !((category || image) &&
    (rawPrice || pick('color','颜色','次数','season','季节','wearCount','材质') || (image && category)))) return null;
  category = LEGACY_CATEGORIES.get(category.toLowerCase()) || category || 'Other';
  const rawDates = attrs.wearDates ?? attrs['穿着日期'];
  const count = pick('wearCount','次数','穿着次数');
  if (count && !/^\d+$/.test(count)) throw new Error('穿着次数格式有误');
  const item = {
    name:pick('name','名称','单品名称') || file.basename, category, color:pick('color','颜色'),
    season:pick('season','季节'), style:pick('style','风格'), notes:pick('notes','备注','Function','功能'),
    material:pick('material','材质','面料'), fit:pick('fit','版型'),
    price:parseDetail('price',rawPrice.replace(/^[¥￥]\s*/,'')),
    purchaseDate:parseDetail('purchaseDate',pick('purchaseDate','购买日期','购入日期')),
    ...readWear({wearCount:count,wearDates:rawDates}), image:'',
    attributes:readAttributes(attrs,fields), wearmuseSource:file.path
  };
  const embed = /!\[\[([^\]|]+)(?:\|[^\]]*)?\]\]|!\[[^\]]*\]\(([^)]+)\)/;
  const match = (image || text).match(embed);
  const link = (match?.[1] || match?.[2] || image).replace(/^\[\[|\]\]$/g,'').split('|')[0].trim();
  return {item,link};
}

function sourceFiles(plugin, folder) {
  return markdownInFolder(plugin.app.vault, folder).filter(file =>
    !(isWithin(file.path,plugin.settings.folder) &&
    plugin.app.metadataCache.getFileCache(file)?.frontmatter?.type === 'clothing'));
}

function importSources(plugin) {
  const {vault,metadataCache} = plugin.app;
  return new Set(markdownInFolder(vault, plugin.settings.folder)
    .map(file=>metadataCache.getFileCache(file)?.frontmatter?.wearmuseSource).filter(Boolean));
}

async function previewImport(plugin, folder, active) {
  const {vault,metadataCache} = plugin.app;
  const known = importSources(plugin);
  const names = new Set(plugin.items().map(i=>i.name));
  const rows = [];
  let skipped = 0;
  for (const file of sourceFiles(plugin,folder)) {
    if (!active()) break;
    if (known.has(file.path)) { skipped++; continue; }
    try {
      const fm = metadataCache.getFileCache(file)?.frontmatter || {};
      const body = await vault.cachedRead(file);
      const record = importRecord(file,fm,body,plugin.settings.fields);
      if (!record) { skipped++; continue; }
      const {item,link} = record;
      const warnings = [];
      if (link) {
        let path = link;
        try { path = decodeURIComponent(link); } catch {}
        const image = metadataCache.getFirstLinkpathDest(path,file.path) || vault.getAbstractFileByPath(path);
        if (image instanceof TFile && /\.(jpe?g|png|gif|webp)$/i.test(image.path)) item.image = image.path;
        else warnings.push('未找到图片');
      }
      if (names.has(item.name)) warnings.push('同名');
      names.add(item.name);
      rows.push({file,item,mtime:file.stat.mtime,warning:warnings.join('、')});
    } catch (e) { rows.push({file,error:e.message}); }
  }
  return {rows,skipped};
}

async function importRows(plugin, rows, active) {
  const {vault} = plugin.app;
  const known = importSources(plugin);
  let added = 0;
  const errors = [];
  await ensureFolder(vault,plugin.settings.folder);
  for (const row of rows) {
    if (!active()) break;
    const {file,item,mtime} = row;
    try {
      if (known.has(item.wearmuseSource)) throw new Error('已导入');
      if (file.path !== item.wearmuseSource || file.stat.mtime !== mtime || vault.getAbstractFileByPath(file.path) !== file)
        throw new Error('原笔记已变化，请重新预览');
      await vault.create(freePath(vault,plugin.settings.folder,safeName(item.name),'md'),toNote(item));
      known.add(item.wearmuseSource);
      added++;
    } catch (e) { errors.push(file.path+' · '+e.message); }
  }
  return {added,errors};
}

class ImportModal extends Modal {
  constructor(plugin) { super(plugin.app); this.plugin = plugin; }
  onOpen() {
    this.modalEl.addClass('wearmuse-modal');
    this.titleEl.setText('批量导入衣柜');
    const root = this.contentEl;
    root.createEl('p',{cls:'wm-help',text:'填写当前库中的旧衣柜文件夹路径（含子目录）。导入会新建笔记并引用原图，保留源文件。'});
    const field = root.createEl('label',{cls:'wm-field',text:'来源文件夹'});
    const input = field.createEl('input',{attr:{type:'text',placeholder:'例如 OldCloset 或 归档/衣柜','aria-label':'来源文件夹'}});
    const panel = root.createDiv({cls:'wm-import-results'});
    this.preview = 0;
    input.oninput = () => { this.preview++; panel.empty(); };
    const scan = action(root,'预览单品','',async()=>{
      const folder = validFolder(input.value);
      if (!folder) return new Notice('请先填写有效的来源文件夹路径。');
      if (!(this.app.vault.getAbstractFileByPath(folder) instanceof TFolder)) {
        return new Notice('未找到文件夹：' + folder);
      }
      const id = ++this.preview;
      const active = () => id === this.preview;
      panel.empty();
      scan.disabled = input.disabled = true;
      const status = panel.createEl('p',{cls:'wm-help',text:'正在读取衣柜笔记…'});
      try {
        const {rows,skipped} = await previewImport(this.plugin,folder,active);
        if (!active()) return;
        status.setText('找到 '+rows.filter(r=>r.item).length+' 件，跳过 '+skipped+' 篇已导入或未识别的笔记。');
        const choices = [];
        const list = panel.createDiv({cls:'wm-import-list'});
        for (const row of rows) {
          const label = list.createEl('label');
          const box = label.createEl('input',{attr:{type:'checkbox'}});
          box.disabled = !row.item;
          box.checked = Boolean(row.item && !row.warning);
          label.createSpan({text:row.item ? row.item.name+' · '+categoryLabel(row.item.category) : row.file.basename});
          label.createEl('small',{text:[row.file.path,row.warning,row.error].filter(Boolean).join(' · ')});
          if (row.item) choices.push({box,row});
        }
        if (!choices.length) return;
        const update = () => {
          const count = choices.filter(c=>c.box.checked).length;
          start.disabled = !count;
          start.setText('导入选中的 '+count+' 件');
        };
        const all = action(panel,'全选或取消全选','',()=>{
          const check = !choices.every(c=>c.box.checked);
          for (const c of choices) c.box.checked = check;
          update();
        },'wm-all','全选 / 取消全选');
        const start = action(panel,'导入选中的单品','',async()=>{
          if (this.plugin.importing) return new Notice('另一个导入正在进行中。');
          this.plugin.importing = true;
          input.disabled = scan.disabled = start.disabled = all.disabled = true;
          for (const c of choices) c.box.disabled = true;
          status.setText('正在导入，关闭窗口将停止后续导入。');
          try {
            const result = await importRows(this.plugin,choices.filter(c=>c.box.checked).map(c=>c.row),active);
            new Notice('已导入 '+result.added+' 件，失败 '+result.errors.length+' 件。');
            if (active()) {
              panel.empty();
              panel.createEl('p',{text:'已导入 '+result.added+' 件。'});
              for (const msg of result.errors) panel.createEl('p',{cls:'wm-help',text:msg});
            }
          } catch(e) { status.setText(e.message); }
          finally {
            this.plugin.importing = false;
            input.disabled = scan.disabled = false;
            this.plugin.scheduleIndex();
          }
        },'wm-primary wm-full');
        for (const c of choices) c.box.onchange = update;
        update();
      } catch(e) {status.setText(e.message);}
      finally {scan.disabled = input.disabled = false;}
    },'wm-full wm-preview','预览单品');
    input.onkeydown = e => {
      if (!e.isComposing && e.key === 'Enter') { e.preventDefault(); scan.onclick(); }
    };
  }
  onClose() {this.preview++; this.contentEl.empty();}
}
