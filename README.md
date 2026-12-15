# WearMuse

在 Obsidian 中用 Markdown 管理衣柜。每件衣服是一篇本地笔记，图片保存在仓库内，不绑定云盘，也不需要账号或 API Key。

**0.6.0 开发预览** · 中文界面 · 本地运行。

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

## 编辑衣柜

- 点单品卡片，再点「补充信息」或「编辑信息」。改名只更新 `name`，笔记路径保持不变，原有链接仍可使用。可修改分类、颜色、季节、风格、备注和购买信息。
- 点原图更换照片，点 × 移除照片关联。保存替换时新建图片，保留原图。笔记正文开头的标准封面 `![[原图路径]]` 会一起更新，正文里的其他插图保留。
- 分类下拉框可直接选择「＋ 自定义分类」。在 WearMuse 设置中也可以保存常用分类和自定义属性，如 `品牌、尺码、购买渠道`。保存后重新打开单品表单，在「自定义属性」中填写。属性以普通 Markdown 笔记的顶层 YAML 字段保存。自定义输入采用文本，移除设置不会删除笔记里的原值。
- 只有配置过的自定义字段会进入搜索和 AI 清单。请勿把隐私信息设为导出字段。

## 批量导入旧衣柜

1. 先将旧衣柜笔记和附件放在当前 Vault 中，保留原来的目录结构。已经在衣柜目录内且带有 `type: clothing` 的笔记会被自动识别。
2. 点顶部向上箭头，或执行「WearMuse: 批量导入衣柜」。选择来源文件夹，点「预览单品」。扫描包含子目录。支持常见中英文 YAML 字段、Dataview 行内字段和本地 Markdown 图片链接。
3. 检查清单。已导入的路径和未识别的普通笔记会跳过。同名或图片路径无法解析的单品默认不勾选。点击导入后会新建笔记，只复制已识别的属性并记录来源路径 `wearmuseSource`，不改原笔记。图片仍引用原附件，保留附件目录以免断链。

示例旧笔记

```markdown
图片:: ![[照片/羊毛开衫.jpg]]
Type:: top
Price:: 199
次数:: 5
Function:: 保暖
```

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

- `category` 可选：`Top`（上装）、`Bottom`（下装）、`Dress`（连衣裙）、`Outerwear`（外套）、`Shoes`（鞋子）、`Accessory`（配饰）、`Other`（其他），也可以填写自定义分类名称。
- 多值属性（颜色、季节、风格）支持用顿号 `、` 分隔或 YAML 列表。
- `wearDates` 保存每次穿着的 `YYYY-MM-DD` 日期列表，`wearCount` 为总穿着次数；单次成本由 `price / wearCount` 自动计算，无需手动填写。

## 导出图片给 AI

点顶部向下箭头，选「导出清单和图册」。插件会在衣柜目录下新建 `WearMuse-AI-日期` 文件夹，重名会加序号。把里面的 `wearmuse.json` 和 `look-01.jpg` 等图片一起发给 AI。每页最多 12 件，每张图片下方的编号对应 JSON 中的 `photoId`。图片缺失、超过 20 MB 或无法解码时，缩略图位置显示「暂无照片」，清单中的 `photoAvailable` 为 false。

只需要文字时，选择「仅导出 JSON 清单」。自动维护的索引仍使用原来的相对路径，图册仅在手动选择后生成。导出文件包含备注、价格和穿着记录，发送前请检查。

## 配合 AI 使用

1. **只推荐搭配**：把衣柜目录下的 `wearmuse-index.json`（或手动导出的 `wearmuse-export.json`）发给任意 AI 即可。
2. **让 AI 自动改衣柜**：将本仓库的 [`AGENTS.md`](./AGENTS.md) 复制到你的衣柜目录，或交给支持读写文件的 AI 工具（如 Claude Code、Cursor、Desktop Commander 等）。
   - 说「新买了某件衣服」→ AI 按标准格式新建单品 `.md`。
   - 说「今天穿了某件衣服」→ AI 往 `wearDates` 追加日期并将 `wearCount` 加 1，Obsidian 插件界面会自动刷新。

> 建议：跨设备共享给 AI 时，把整个 Vault 放进 Google Drive / iCloud 等网盘目录即可，插件始终只操作本地文件，避免云端冲突。

## 测试

运行 `npm run check`。构建完成后，可用浏览器打开 `tests/mobile.html`，在 320、390、430 和 1120 像素的模拟窗口中检查溢出和操作流程。测试使用内存中的模拟库。Obsidian 自身的主题、键盘和系统选图交互还需要在设备上确认。

## 提交代码

仅提交插件源码与测试，个人衣柜笔记和照片请保存在仓库之外。修改 `src/` 后运行 `npm run check` 验证并重新生成 `main.js`。
