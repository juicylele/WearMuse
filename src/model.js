// Pure data helpers; also used by the offline tests.
const CATEGORY_LABELS = {Top:'上装', Bottom:'下装', Dress:'连衣裙', Outerwear:'外套', Shoes:'鞋子', Accessory:'配饰', Other:'其他'};
function stringValue(v) { return Array.isArray(v) ? v.join(', ') : v == null ? '' : String(v); }
function safeName(s) { return s.trim().replace(/[\\/:*?"<>|#^\[\]\x00-\x1f]/g, '-').replace(/^\.+|\.+$/g, '').slice(0, 100).trim() || 'Item'; }
function toNote(item) {
  const fields = ['name','category','color','season','style','image','notes'];
  return ['---', 'type: clothing', ...fields.map(k => `${k}: ${JSON.stringify(stringValue(item[k]))}`), '---', '', ''].join('\n');
}
function matches(item, query, category) {
  return (!category || item.category === category) && [item.name,item.category,categoryLabel(item.category),item.color,item.season,item.style,item.notes].map(stringValue).join(' ').toLowerCase().includes(query.toLowerCase().trim());
}
function makeContext(items) {
  return JSON.stringify({schema: 'wearmuse/v1', instruction: 'Recommend outfits using only listed items; image paths are vault-relative references, not image bytes.', items: items.map(({path,name,category,color,season,style,image,notes}) => ({path,name,category,color,season,style,image,notes}))}, null, 2);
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

// Keep the user's exact color wording. Only known single colors get a swatch.
const SWATCHES = new Map([
  ['黑色','black'],['黑','black'],['白色','white'],['白','white'],['米白色','ivory'],
  ['米白','ivory'],['燕麦色','oat'],['蓝色','blue'],['灰色','gray'],['棕色','brown'],
  ['深棕色','dark-brown'],['酒红色','wine'],['鼠尾草绿','sage'],['藏青色','navy'],
  ['靛蓝色','indigo'],['米色','beige'],['绿色','green'],['浅灰色','light-gray']
]);
function swatchTone(value) {
  return SWATCHES.get(stringValue(value).trim());
}
