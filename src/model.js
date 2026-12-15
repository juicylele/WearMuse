// Pure data helpers; also used by the offline tests.
const CATEGORY_LABELS = {Top:'上装', Bottom:'下装', Dress:'连衣裙', Outerwear:'外套', Shoes:'鞋子', Accessory:'配饰', Other:'其他'};
function stringValue(v) { return Array.isArray(v) ? v.join(', ') : v == null ? '' : String(v); }
function safeName(s) { return s.trim().replace(/[\\/:*?"<>|#^\[\]\x00-\x1f]/g, '-').replace(/^\.+|\.+$/g, '').slice(0, 100).trim() || 'Item'; }
const ITEM_DETAILS = [
  {key:'price', label:'价格', type:'number', hint:'例如 199.90'},
  {key:'purchaseDate', label:'购买日期', type:'date'},
  {key:'material', label:'材质', type:'text', hint:'例如 纯棉、羊毛'},
  {key:'fit', label:'版型', type:'text', hint:'例如 合身、宽松'}
];
const CHOICES = [
  {key:'color', label:'颜色', values:[
    '白色','米白色','燕麦色','米色','棕色','深棕色','浅灰色','灰色','黑色','藏青色',
    '粉色','红色','酒红色','橙色','黄色','鼠尾草绿','绿色','浅蓝色','蓝色','紫色'
  ]},
  {key:'season', label:'季节', values:['春季','夏季','秋季','冬季']},
  {key:'style', label:'风格', values:['简约','休闲','通勤','复古','运动','甜美']}
];

function detailText(value) {
  return stringValue(value).trim();
}

function parseDetail(key, value) {
  const text = detailText(value);
  if (!text) return undefined;
  if (key === 'price') {
    if (!/^(?:\d+(?:\.\d{0,2})?|\.\d{1,2})$/.test(text) || !Number.isFinite(Number(text))) {
      throw new Error('价格请填写非负数字，最多保留两位小数。');
    }
    return Number(text);
  }
  if (key === 'purchaseDate') {
    const date = new Date(text + 'T00:00:00Z');
    if (!/^\d{4}-\d{2}-\d{2}$/.test(text) || !Number.isFinite(date.getTime()) ||
        date.toISOString().slice(0,10) !== text) throw new Error('请填写有效的购买日期。');
  }
  return text;
}

// Never rewrite unrelated properties or an unchanged field edited in another view.
function patchDetails(fm, original, changes) {
  if (fm.type !== 'clothing') throw new Error('这篇笔记已不是衣柜单品。');
  const patch = [];
  for (const {key,label} of [...ITEM_DETAILS, ...CHOICES]) {
    if (!Object.prototype.hasOwnProperty.call(changes,key)) continue;
    if (detailText(fm[key]) !== detailText(original[key])) {
      throw new Error(label + '已被修改，请重新打开单品。');
    }
    patch.push([key,parseDetail(key, changes[key])]);
  }
  for (const [key,value] of patch) {
    if (value === undefined) delete fm[key];
    else fm[key] = value;
  }
}

function readDetails(item) {
  const values = {};
  for (const {key} of ITEM_DETAILS) {
    const value = item[key];
    if (detailText(value)) values[key] = key === 'price' && typeof value === 'number'
      ? value : detailText(value);
  }
  return values;
}

function toNote(item) {
  const fields = ['name','category','color','season','style','image','notes'];
  const props = Object.fromEntries(fields.map(k => [k,stringValue(item[k])]));
  for (const {key} of ITEM_DETAILS) {
    const value = parseDetail(key, item[key]);
    if (value !== undefined) props[key] = value;
  }
  return ['---', 'type: clothing', ...Object.entries(props).map(([k,v]) => `${k}: ${JSON.stringify(v)}`), '---', '', ''].join('\n');
}
function matches(item, query, category) {
  return (!category || item.category === category) && [item.name,item.category,categoryLabel(item.category),item.color,item.season,item.style,item.notes,...ITEM_DETAILS.map(({key})=>item[key])].map(stringValue).join(' ').toLowerCase().includes(query.toLowerCase().trim());
}
function makeContext(items) {
  return JSON.stringify({schema: 'wearmuse/v1', instruction: 'Recommend outfits using only listed items; image paths are vault-relative references, not image bytes.', items: items.map(item => {
    const {path,name,category,color,season,style,image,notes} = item;
    return {path,name,category,color,season,style,image,notes,...readDetails(item)};
  })}, null, 2);
}

function categoryLabel(value) {
  return Object.prototype.hasOwnProperty.call(CATEGORY_LABELS, value) ? CATEGORY_LABELS[value] : value;
}

function tags(value) {
  return stringValue(value).split(/[,，、/]+/).map(s => s.trim()).filter(Boolean);
}

function optionsFor(items, key) {
  return [...new Set(items.flatMap(item => tags(item[key])))].sort((a,b) => a.localeCompare(b, 'zh'));
}

function selectItems(items, state) {
  const selected = items.filter(item =>
    matches(item, state.query, '') &&
    (!state.category || categoryLabel(item.category) === state.category) &&
    (!state.color || tags(item.color).includes(state.color)) &&
    (!state.season || tags(item.season).includes(state.season))
  );
  return selected.sort((a,b) => {
    if (state.sort === 'recent') return b.file.stat.ctime - a.file.stat.ctime;
    return a.name.localeCompare(b.name, 'zh', {numeric:true});
  });
}

// Never guess a color from a partial match in a custom name.
const SWATCHES = new Map([
  ['黑色','black'],['黑','black'],['白色','white'],['白','white'],['米白色','ivory'],
  ['米白','ivory'],['燕麦色','oat'],['蓝色','blue'],['灰色','gray'],['棕色','brown'],
  ['深棕色','dark-brown'],['酒红色','wine'],['鼠尾草绿','sage'],['藏青色','navy'],
  ['靛蓝色','indigo'],['米色','beige'],['绿色','green'],['浅灰色','light-gray'],
  ['粉色','pink'],['红色','red'],['橙色','orange'],['黄色','yellow'],['紫色','purple'],
  ['浅蓝色','light-blue']
]);
function swatchTone(value) {
  return SWATCHES.get(stringValue(value).trim());
}
