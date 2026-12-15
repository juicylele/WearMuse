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

function isValidDate(text) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(text)) return false;
  const date = new Date(text + 'T00:00:00Z');
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === text;
}

function formatLocalDate(date = new Date()) {
  const pad = n => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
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
    if (!isValidDate(text)) throw new Error('请填写有效的购买日期。');
  }
  return text;
}

function readWearDates(value) {
  const raw = Array.isArray(value) ? value : typeof value === 'string' ? value.split(/[,，、\s]+/) : [];
  return raw.map(v => String(v ?? '').trim()).filter(isValidDate).sort();
}

function readWearCount(item) {
  const dates = readWearDates(item?.wearDates);
  const raw = item?.wearCount;
  const parsed = (typeof raw === 'number' || (typeof raw === 'string' && /^\d+$/.test(raw.trim()))) &&
    Number.isInteger(Number(raw)) && Number(raw) >= 0 ? Number(raw) : 0;
  return Math.max(parsed, dates.length);
}

function readWear(item) {
  const wearDates = readWearDates(item?.wearDates);
  const wearCount = readWearCount(item);
  const values = {};
  if (wearCount > 0) values.wearCount = wearCount;
  if (wearDates.length) values.wearDates = wearDates;
  return values;
}

function costPerWear(item) {
  const count = readWearCount(item);
  const text = detailText(item?.price);
  const price = typeof item?.price === 'number' ? item.price
    : (/^(?:\d+(?:\.\d{0,2})?|\.\d{1,2})$/.test(text) ? Number(text) : NaN);
  if (!count || !Number.isFinite(price) || price < 0) return undefined;
  return Math.round((price / count) * 100) / 100;
}

function toggleWearDate(fm, dateStr) {
  if (fm.type !== 'clothing') throw new Error('这篇笔记已不是衣柜单品。');
  const text = detailText(dateStr);
  if (!isValidDate(text)) throw new Error('请填写有效的穿着日期。');
  const dates = readWearDates(fm.wearDates);
  const extra = Math.max(0, readWearCount(fm) - dates.length);
  const worn = dates.includes(text);
  const nextDates = worn ? dates.filter(d => d !== text) : [...dates, text].sort();
  const nextCount = nextDates.length + extra;
  if (nextDates.length) fm.wearDates = nextDates;
  else delete fm.wearDates;
  if (nextCount > 0) fm.wearCount = nextCount;
  else delete fm.wearCount;
  return {worn: !worn, wearDates: nextDates, wearCount: nextCount};
}

function wearLevel(count) {
  return count <= 0 ? 0 : count === 1 ? 1 : count <= 3 ? 2 : 3;
}

function buildWearCalendar(wearDates, year, month) {
  const dates = readWearDates(wearDates);
  const dayCounts = new Map();
  const monthTotals = Array(12).fill(0);
  let yearTotal = 0;
  for (const d of dates) {
    dayCounts.set(d, (dayCounts.get(d) || 0) + 1);
    if (Number(d.slice(0, 4)) === year) {
      monthTotals[Number(d.slice(5, 7)) - 1]++;
      yearTotal++;
    }
  }
  const months = monthTotals.map((count, idx) => ({month: idx + 1, count, level: wearLevel(count)}));
  const startOffset = (new Date(year, month - 1, 1).getDay() + 6) % 7;
  const daysInMonth = new Date(year, month, 0).getDate();
  const pad = n => String(n).padStart(2, '0');
  const days = Array(startOffset).fill(null);
  for (let day = 1; day <= daysInMonth; day++) {
    const date = `${year}-${pad(month)}-${pad(day)}`;
    const count = dayCounts.get(date) || 0;
    days.push({day, date, count, worn: count > 0, level: wearLevel(count)});
  }
  return {year, month, total: dates.length, yearTotal, monthTotal: monthTotals[month - 1], months, days};
}

const BASE_FIELDS = ['name','category','color','season','style','image','notes'];
const RESERVED = new Set([
  ...BASE_FIELDS, ...ITEM_DETAILS.map(f=>f.key), 'wearCount','wearDates','lastWorn','costPerWear',
  'type','path','file','position','tags','aliases','cssclasses','attributes','wearmuseSource',
  'constructor','prototype','__proto__','null','true','false','yes','no','on','off'
].map(k=>k.toLowerCase()));
function attributeKey(name) {
  return typeof name === 'string' && /^[\p{L}_][\p{L}\p{N}_ -]{0,49}$/u.test(name) &&
    name === name.trim() && !RESERVED.has(name.toLowerCase());
}
function readAttributes(fm, fields = []) {
  return Object.fromEntries(fields.filter(key=>attributeKey(key) && Object.hasOwn(fm,key) &&
    ['string','number','boolean'].includes(typeof fm[key]) && detailText(fm[key])).map(key=>[key,fm[key]]));
}

// Never rewrite unrelated properties or an unchanged field edited in another view.
function patchDetails(fm, original, changes, attributes = {}) {
  if (fm.type !== 'clothing') throw new Error('这篇笔记已不是衣柜单品。');
  const patch = [];
  const identity = [{key:'name',label:'名称'},{key:'category',label:'分类'},{key:'image',label:'照片'},{key:'notes',label:'备注'}];
  for (const {key,label} of [...ITEM_DETAILS, ...CHOICES, ...identity]) {
    if (!Object.prototype.hasOwnProperty.call(changes,key)) continue;
    const current = key === 'name' ? fm.name || original.file?.basename : fm[key];
    if (detailText(current) !== detailText(original[key])) {
      throw new Error(label + '已被修改，请重新打开单品。');
    }
    if (key === 'name' && !detailText(changes.name)) throw new Error('请输入单品名称。');
    patch.push([key,parseDetail(key, changes[key])]);
  }
  for (const [key,value] of Object.entries(attributes)) {
    if (!attributeKey(key)) throw new Error('不可用的属性名称 ' + key);
    if ((fm[key] != null && typeof fm[key] === 'object') ||
        detailText(fm[key]) !== detailText(original.attributes?.[key])) {
      throw new Error(key + ' 已变化或为复杂属性，请打开笔记编辑。');
    }
    patch.push([key,detailText(value) || undefined]);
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

function coverLine(image) {
  return image && !/[\r\n\[\]|#^]/.test(image) ? '![[' + image + ']]' : '';
}

function replaceCover(text, previous, next) {
  const old = coverLine(previous);
  const replacement = coverLine(next);
  if (!old || (next && !replacement)) return text;
  // Change only the standard stand-alone cover immediately after frontmatter.
  return text.replace(/^(---\r?\n[\s\S]*?\r?\n---[ \t]*\r?\n(?:[ \t]*\r?\n)*)([^\r\n]*)/,
    (whole, head, first) => first === old ? head + replacement : whole);
}

function toNote(item) {
  const props = Object.fromEntries(BASE_FIELDS.map(k => [k,stringValue(item[k])]));
  for (const [key,value] of Object.entries(item.attributes || {})) {
    if (attributeKey(key) && detailText(value)) props[key] = value;
  }
  if (item.wearmuseSource) props.wearmuseSource = item.wearmuseSource;
  for (const {key} of ITEM_DETAILS) {
    const value = parseDetail(key, item[key]);
    if (value !== undefined) props[key] = value;
  }
  const wear = readWear(item);
  if (wear.wearCount !== undefined) props.wearCount = wear.wearCount;
  if (wear.wearDates !== undefined) props.wearDates = wear.wearDates;
  return ['---', 'type: clothing', ...Object.entries(props).map(([k,v]) =>
    `${Object.hasOwn(item.attributes || {},k) ? JSON.stringify(k) : k}: ${JSON.stringify(v)}`), '---', '',
    ...(coverLine(item.image) ? [coverLine(item.image)] : []), ''].join('\n');
}
function matches(item, query, category) {
  return (!category || item.category === category) && [item.name,item.category,categoryLabel(item.category),item.color,item.season,item.style,item.notes,...Object.values(item.attributes||{}),...ITEM_DETAILS.map(({key})=>item[key])].map(stringValue).join(' ').toLowerCase().includes(query.toLowerCase().trim());
}
function makeContext(items) {
  return JSON.stringify({schema: 'wearmuse/v1', instruction: 'Recommend outfits using only listed items; image paths are vault-relative references, not image bytes. To record wears, append YYYY-MM-DD to wearDates and update wearCount in the item Markdown note.', items: items.map(item => {
    const {path,name,category,color,season,style,image,notes} = item;
    const wear = readWear(item);
    const cpw = costPerWear(item);
    const extra = cpw === undefined ? wear : {...wear, costPerWear: cpw};
    if (Object.keys(item.attributes || {}).length) extra.attributes = item.attributes;
    return {path,name,category,color,season,style,image,notes,...readDetails(item),...extra};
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
    if (state.sort === 'worn') return readWearCount(b) - readWearCount(a) || b.file.stat.ctime - a.file.stat.ctime;
    if (state.sort === 'unworn') return readWearCount(a) - readWearCount(b) || b.file.stat.ctime - a.file.stat.ctime;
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
