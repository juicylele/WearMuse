// All date comparisons use local calendar days without DST offsets.
function dayDistance(earlier, today) {
  return (Date.parse(today+'T00:00:00Z')-Date.parse(earlier+'T00:00:00Z'))/86400000;
}

function wardrobeStats(items, idleDays=90, today=formatLocalDate()) {
  let totalCents=0, priced=0, wornCents=0, pricedWears=0, undated=0;
  const worn=[], unworn=[], idle=[];
  for (const item of items) {
    const count=readWearCount(item);
    const last=readWearDates(item.wearDates).filter(d=>d<=today).at(-1);
    const days=last ? dayDistance(last,today) : undefined;
    const row={item,count,last,days,cost:costPerWear(item)};
    if (count) {
      worn.push(row);
      if (!last) undated++;
      else if (days>=idleDays) idle.push(row);
    } else unworn.push(row);
    let price;
    try { price=parseDetail('price',item.price); } catch { continue; }
    if (price===undefined) continue;
    const cents=Math.round(price*100);
    totalCents+=cents;
    priced++;
    if (count>0) {
      wornCents+=cents;
      pricedWears+=count;
    }
  }
  const byName=(a,b)=>a.item.name.localeCompare(b.item.name,'zh',{numeric:true});
  worn.sort((a,b)=>b.count-a.count || byName(a,b));
  idle.sort((a,b)=>b.days-a.days || byName(a,b));
  unworn.sort(byName);
  return {count:items.length,priced,total:priced ? totalCents/100 : null,
    average:pricedWears ? Math.round(wornCents/pricedWears)/100 : null,
    pricedWears,undated,worn,unworn,idle};
}

function groupItems(items) {
  const groups = new Map();
  for (const item of items) {
    const label = categoryLabel(item.category) || '未分类';
    if (!groups.has(label)) groups.set(label,[]);
    groups.get(label).push(item);
  }
  return new Map([...groups].sort(([a],[b])=>a.localeCompare(b,'zh')));
}

// A single header replaces repeated property names. Never include private notes,
// the raw wear calendar or custom fields in the first pass.
function compactRows(items, folder) {
  const columns = [
    ['名称',i=>i.name], ['颜色',i=>i.color], ['季节',i=>i.season], ['风格',i=>i.style],
    ['材质',i=>i.material], ['版型',i=>i.fit], ['穿着次数',readWearCount], ['单次成本',costPerWear]
  ];
  if (folder) columns.push(['笔记',i=>i.path.startsWith(folder+'/') ? i.path.slice(folder.length+1) : i.path]);
  const rows=items.map(item=>columns.map(([,get])=>get(item)??''));
  const used=columns.map((_,i)=>i).filter(i=>rows.some(row=>row[i]!==''));
  return {columns:used.map(i=>columns[i][0]),rows:rows.map(row=>used.map(i=>row[i]))};
}

function compactClipboard(items) {
  return JSON.stringify([...groupItems(items)].map(([category,group])=>({category,...compactRows(group)})));
}

function indexFileName(category) {
  const builtin=Object.entries(CATEGORY_LABELS).find(([,label])=>label===category);
  if (builtin) return builtin[0].toLowerCase()+'.json';
  // A custom name can contain slashes, platform-reserved characters or '..'.
  let hash=2166136261;
  for (const ch of category) hash=Math.imul(hash ^ ch.codePointAt(0),16777619);
  return 'custom-'+(hash>>>0).toString(16)+'.json';
}

function categoryIndex(items,folder) {
  const categories=[], parts=new Map();
  for (const [category,group] of groupItems(items)) {
    const file='WearMuse-Index/'+indexFileName(category);
    if (parts.has(file)) throw new Error('两个分类的索引文件名冲突，请修改分类名称。');
    group.sort((a,b)=>a.path<b.path?-1:a.path>b.path?1:0);
    parts.set(file,{schema:'wearmuse/category-v2',category,...compactRows(group,folder)});
    categories.push({category,count:group.length,file});
  }
  const catalog={schema:'wearmuse/catalog-v2',total:items.length,
    guide:'只读所需分类，再按需打开候选笔记和照片。分类文件和笔记路径相对此目录，照片路径相对库根目录。',categories};
  return {catalog,parts};
}
