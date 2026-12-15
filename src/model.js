// Pure data helpers; also used by the offline tests.
const CATEGORY_LABELS = {Top:'上装', Bottom:'下装', Dress:'连衣裙', Outerwear:'外套', Shoes:'鞋子', Accessory:'配饰', Other:'其他'};
const CATEGORIES = Object.keys(CATEGORY_LABELS);
function stringValue(v) { return Array.isArray(v) ? v.join(', ') : v == null ? '' : String(v); }
function safeName(s) { return s.trim().replace(/[\\/:*?"<>|#^\[\]\x00-\x1f]/g, '-').replace(/^\.+|\.+$/g, '').slice(0, 100).trim() || 'Item'; }
function toNote(item) {
  const fields = ['name','category','color','season','style','image','notes'];
  return ['---', 'type: clothing', ...fields.map(k => `${k}: ${JSON.stringify(stringValue(item[k]))}`), '---', '', ''].join('\n');
}
function matches(item, query, category) {
  return (!category || item.category === category) && [item.name,item.category,CATEGORY_LABELS[item.category],item.color,item.season,item.style,item.notes].map(stringValue).join(' ').toLowerCase().includes(query.toLowerCase().trim());
}
function makeContext(items) {
  return JSON.stringify({schema: 'wearmuse/v1', instruction: 'Recommend outfits using only listed items; image paths are vault-relative references, not image bytes.', items: items.map(({path,name,category,color,season,style,image,notes}) => ({path,name,category,color,season,style,image,notes}))}, null, 2);
}
