# WearMuse

在 Obsidian 中用 Markdown 管理衣柜。每件衣服是一篇本地笔记，图片保存在仓库内，不绑定云盘，也不需要账号或 API Key。

**0.5.0 开发预览** · 中文界面 · 支持桌面端与移动端。

## 功能亮点

- **本地管理**：所有单品都是标准 Markdown 文件，用 iCloud、Obsidian Sync、Google Drive 或 Git 即可自由同步。
- **添加与编辑**：填名称就能保存，支持选图、多选颜色/季节/风格，以及选填价格、购买日期、材质、版型。
- **穿着频率日历**：在单品详情页查看全年 12 个月穿着热力图和当月日历，点「今天穿过」或任意日期即可增删记录，自动计算穿着次数和单次成本。
- **自动维护 AI 索引**：衣柜笔记变动后，自动更新固定的 `Closet/wearmuse-index.json`（可在设置中关闭），保留手动导出快照。
- **AI 协作规范**：仓库内置 [`AGENTS.md`](./AGENTS.md)，让本地或云端 AI 直接读取衣柜、推荐穿搭，并根据购买和穿着记录修改 Markdown 笔记。

## 快速开始

在源码目录（Node.js 22+）运行测试并构建：

```sh
npm run check
```

安装到 Obsidian Vault：

1. 在仓库里创建 `.obsidian/plugins/wearmuse/`。
2. 复制 `main.js`、`manifest.json` 和 `styles.css` 进去。
3. 重载 Obsidian，在第三方插件中启用 WearMuse。
4. 点击侧边栏衣服图标打开衣柜，在设置中可自定义衣柜目录（默认 `Closet/`）、图片目录（默认 `Closet/Images/`）以及是否自动更新 AI 索引。

## 单品笔记格式

插件识别衣柜目录及子目录下包含 `type: clothing` 的 Markdown 笔记：

```yaml
---
type: clothing
name: "黑色背心"
category: "Top"
color: "黑色"
season: "夏季"
style: "简约"
image: "Closet/Images/黑色背心.jpg"
notes: "挂脖款"
price: 129.9
purchaseDate: "2026-03-15"
material: "纯棉"
fit: "修身"
wearCount: 2
wearDates:
  - "2026-05-01"
  - "2026-05-12"
---
```

- `category` 可选：`Top`（上装）、`Bottom`（下装）、`Dress`（连衣裙）、`Outerwear`（外套）、`Shoes`（鞋子）、`Accessory`（配饰）、`Other`（其他）。
- 多值属性（颜色、季节、风格）支持用顿号 `、` 分隔或 YAML 列表。
- `wearDates` 保存每次穿着的 `YYYY-MM-DD` 日期列表，`wearCount` 为总穿着次数；单次成本由 `price / wearCount` 自动计算，无需手动填写。

## 配合 AI 使用

1. **只推荐搭配**：把衣柜目录下的 `wearmuse-index.json`（或手动导出的 `wearmuse-export.json`）发给任意 AI 即可。
2. **让 AI 自动改衣柜**：将本仓库的 [`AGENTS.md`](./AGENTS.md) 复制到你的衣柜目录，或交给支持读写文件的 AI 工具（如 Claude Code、Cursor、Desktop Commander 等）。
   - 说「新买了某件衣服」→ AI 按标准格式新建单品 `.md`。
   - 说「今天穿了某件衣服」→ AI 往 `wearDates` 追加日期并将 `wearCount` 加 1，Obsidian 插件界面会自动刷新。

> 建议：跨设备共享给 AI 时，把整个 Vault 放进 Google Drive / iCloud 等网盘目录即可，插件始终只操作本地文件，避免云端冲突。

## 提交代码

仅提交插件源码与测试，个人衣柜笔记和照片请保存在仓库之外。修改 `src/` 后运行 `npm run check` 验证并重新生成 `main.js`。
