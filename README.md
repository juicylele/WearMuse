# WearMuse

Turn your Obsidian vault into a calm, local-first digital wardrobe. Every piece of clothing is a plain Markdown note with local photos—no cloud lock-in, no accounts, no network requests, and no API keys.

**[📖 阅读中文新手教程](#中文使用教程)** · **[🤖 AI Guide (AGENTS.md)](./AGENTS.md)**

---

## English Quick-Start Guide

> **UI Language Note**: The plugin interface is currently in **Simplified Chinese (`简体中文`)**. All underlying Markdown frontmatter keys (`name`, `category`, `color`, `season`, `price`, `wearDates`, etc.) and built-in categories (`Top`, `Bottom`, `Dress`, `Outerwear`, `Shoes`, `Accessory`, `Other`) use standard English keys.

### 1. Install & Open Your Wardrobe

1. Install **WearMuse** from Obsidian **Community plugins** (or copy `main.js`, `manifest.json`, and `styles.css` from the latest GitHub Release into `<vault>/.obsidian/plugins/wearmuse/`), then enable it.
2. Click the **shirt icon** in the left ribbon (or run `WearMuse: 打开衣柜` from the Command Palette).

### 2. Add Your First Garment (Takes 10 Seconds)

1. Click **`+ 添加单品`** (*Add item*) in the top-right corner.
2. **Name is the only required field**—you can always add photos or details later:
   - **Photo**: Click or drag & drop an image (`JPEG`, `PNG`, `WebP`, `GIF`, up to 20 MB).
   - **Tags**: Pick one or multiple **Colors** (20 built-in swatches + custom input), **Seasons**, and **Styles**.
   - **Optional Details**: Expand the section at the bottom to record **Price**, **Purchase date**, **Material**, **Fit**, or your own custom attributes.
3. Click **`保存单品`** (*Save*). WearMuse creates a clean Markdown note in `Closet/` and stores the photo in `Closet/Images/`.

### 3. Track Daily Wears & Cost per Wear

1. Click any clothing card to open its detail view.
2. Click **`今天穿过`** (*Worn today*) for a one-tap check-in, or click **any date on the monthly calendar** to log/remove past wears.
3. WearMuse updates the 12-month heatmap and calculates **Cost per Wear** (`price / wearCount`) automatically.

### 4. Review Wardrobe Stats

Click **`统计`** (*Stats*, bar-chart icon at the top) to see:
- **Total Items**, **Known Total Value**, and **Average Cost per Wear** (across your whole closet or per category).
- Ranked tabs for **Most Worn** (`最常穿`), **Unworn** (`未穿过`), and **Long Idle** (`长期闲置`, switchable between 30 / 90 / 180 / 365+ days).

### 5. Get Outfit Ideas from AI

| Scenario | How to use |
| :--- | :--- |
| **Web Chat AI** *(ChatGPT, Claude, Gemini, etc.)* | Filter your closet (optional) → click **`导出衣柜`** → pick categories → click **`复制精简清单`** (*Copy compact list*) and paste into chat. Need visual matching? Click **`导出清单和图册`** to generate numbered JPEG contact sheets (`look-01.jpg`, 12 items/page) + `wearmuse.json`. |
| **Local Vault AI** *(Claude Code, Cursor, Antigravity, etc.)* | Point your agent to [`AGENTS.md`](./AGENTS.md). It reads the lightweight `Closet/wearmuse-index.json` catalog first and opens only the relevant category files—saving tokens and keeping private notes unread until needed. |

### 6. Import Existing Notes (Optional)

Already tracking clothes in Obsidian with YAML or Dataview (`Key:: Value`)? Click the **upload arrow** in the header (`批量导入衣柜`), enter your old folder path (e.g. `OldCloset`), preview recognized items, and import. WearMuse creates standardized notes in `Closet/` and references your existing images **without modifying your original notes**.

### Privacy & Vault File Behavior

- **100% Offline**: WearMuse makes **zero network requests** and includes no telemetry.
- **Safe Deletion**: Any rolled-back photo or cleaned-up category index file uses Obsidian's `fileManager.trashFile`, respecting your **Files & links → Deleted files** setting.
- **Files Written in Your Vault**:
  - Clothing notes (`Closet/*.md` with `type: clothing`) and uploaded images (`Closet/Images/*`).
  - **Automatic AI Index** *(enabled by default; toggle off anytime via **Settings → WearMuse → 自动更新 AI 索引**)*: Once your wardrobe folder exists, WearMuse incrementally maintains `Closet/wearmuse-index.json` and `Closet/WearMuse-Index/*.json`. Unrelated files at those paths are never overwritten.
  - **Manual Exports**: `Closet/wearmuse-export*.json` and `Closet/WearMuse-AI-YYYY-MM-DD/` are created only when you explicitly click export.

---

## 中文使用教程

**WearMuse** 让你在 Obsidian 里像翻杂志一样打理衣柜。

它的核心理念很简单：**每件衣服就是一篇普通的本地 Markdown 笔记，照片直接存在你的库里**。不需要注册账号、不绑定任何云盘、不联网、就算以后不用插件了，你的衣柜笔记和照片依然完好可读。

下面用 **5 步**带你从零上手：

---

### 第一步：打开你的衣柜

1. 在 Obsidian **第三方插件（Community plugins）** 中启用 **WearMuse**。
2. 点击左侧边栏的 **👕 衬衫图标**（或按 `Cmd/Ctrl + P` 搜索 `WearMuse: 打开衣柜`），就能看到衣柜主界面。

> **默认文件存在哪？**
> 笔记默认保存在 `Closet/`，照片保存在 `Closet/Images/`。如果你想换个文件夹名，随时去 **设置 → WearMuse** 修改并点「保存」即可。

---

### 第二步：录入第一件衣服（最快只需填个名字）

刚开始整理衣柜最怕麻烦，WearMuse 支持**先建档、后补全**：

1. 点击右上角的 **`+ 添加单品`**。
2. **必填项只有「名称」**（比如 `白色纯棉T恤`），没拍照片也可以直接保存，之后随时补。
3. 如果手头有图或想顺手多填一点：
   - **传照片**：点击方框选图，或直接把照片拖进去（支持 JPG / PNG / WebP / GIF，最大 20 MB）。
   - **打标签**：点选**颜色**（内置 20 种直观色块，也可点 `+ 自定义` 输入新颜色）、**季节**、**风格**，全部支持多选。
   - **记账与细节**（可选）：点开底部的「价格、购买日期、材质、版型」折叠栏按需填写。
4. 点击 **`保存单品`**，第一件衣服就入柜了！

**之后想改信息或换照片？**
点开衣服卡片 → 点 **`补充信息` / `编辑信息`**：
- 点原图可以换新照片，点右上角 `×` 可以移除照片。
- 点底部的 **`打开笔记编辑`** 可以直接打开对应的 Markdown 原文写穿搭心得。

---

### 第三步：日常打卡穿着 & 看「单次成本」

买得贵不代表浪费，穿得够多才划算：

1. 今天穿了哪件衣服，点开它的卡片，按一下 **`今天穿过`**（按钮会变成红色的 **`今日已穿`**）。
2. **忘记打卡想补录？** 直接在详情页下方的**月历**里点击对应日期就能补上；点错了再点一次即可取消。
3. 如果填过价格，卡片和详情页都会自动算出**单次穿着成本**（`价格 ÷ 穿着次数`，例如 `¥65/次`），还可以翻看全年 12 个月的穿着热力分布。

---

### 第四步：筛选找衣服 & 盘点闲置

衣服多了之后，你可以这样快速找衣服和做断舍离：

- **快速找衣服**：
  - 左侧（手机端为顶部横栏）按**分类**切换；
  - 点顶部 **🔍 放大镜**搜关键词（名称、颜色、材质、版型、备注都能搜到）；
  - 按**颜色、季节**筛选，或按 **`最近添加 / 按名称 / 常穿优先 / 少穿优先`** 排序，还可以在**网格 / 列表**视图间切换。
- **看衣柜统计**：点击顶部的 **📊 `统计`** 按钮：
  - 一眼看到衣柜**单品总数**、**已知总价**、**平均单次成本**（支持按单个分类查看，比如“只看外套花了多少钱”）。
  - 切换 **`最常穿`**、**`未穿过`**、**`长期闲置`**（支持切换 30 / 90 / 180 / 365 天没穿过的衣服），点击列表里的衣服可直接跳到详情页。

> 💡 **进阶技巧：想记录「品牌」「尺码」或「购买渠道」？**
> 打开 **设置 → WearMuse**，在「自定义分类」或「自定义属性」里输入名称（用顿号分隔，如 `品牌、尺码、洗护方式`）并点 **保存**。之后添加或编辑衣服时，表单里就会自动多出这些输入框！

---

### 第五步：让 AI 当你的私人造型师

WearMuse 专门针对 AI 做了省流与隐私优化，不管你用**网页聊天 AI** 还是**本地 AI 助手**都很方便：

| 你的使用方式 | 怎么操作 | 适合什么场景 |
| :--- | :--- | :--- |
| **方式 A：粘贴给网页 AI**（豆包 / ChatGPT / Claude / Gemini） | 先在衣柜里按季节或颜色筛出范围（可选） → 点顶部 **`导出衣柜`** → 勾选想搭配的分类 → 点 **`复制精简清单`**，直接粘贴到聊天框提问 | 最快、最常用！复制的文字不含隐私备注和照片，也不会在库里生成多余文件 |
| **方式 B：带照片发给多模态 AI**（让 AI 看款式配色） | 点顶部 **`导出衣柜`** → 点 **`导出清单和图册`**，在 `Closet/WearMuse-AI-日期/` 下生成带 `001` 编号的拼图（每张最多 12 件）和 `wearmuse.json`，一起拖进聊天框 | 衣服款式特殊、需要 AI 看图配色和看版型时（完整导出含价格与备注，分享前请留意） |
| **方式 C：本地 AI 直接读写衣柜**（Claude Code / Cursor / Antigravity） | 把仓库里的 [`AGENTS.md`](./AGENTS.md) 交给能访问本地库的 AI，它会自动先读轻量的 `Closet/wearmuse-index.json` 目录，只按需打开对应分类清单 | 不仅能推荐穿搭，还能直接对 AI 说「今天穿了黑背心和牛仔裤」或「新买了件 299 元的风衣」，让 AI 自动帮你建笔记和打卡 |

**可以直接复制试试的 AI 提问模板：**
> *“以下是我衣柜里的部分单品清单：[粘贴精简清单]。明天上海多云 14~20°C，需要去办公室开会，请只用清单里有的衣服帮我搭 2 套简洁通勤穿搭，并优先盘活穿得少的单品。”*

---

### 进阶：已有旧衣柜笔记？一键批量导入

如果你以前在 Obsidian 里用其他模板或 Dataview 记过衣服，不用手动重录：

1. 确保旧衣柜笔记和图片已经在当前 Vault 内。
2. 点击衣柜顶部的 **⬆️ 向上箭头**（或执行命令 `WearMuse: 批量导入衣柜`）。
3. 填写旧笔记所在的文件夹路径（例如 `OldCloset`），点击 **`预览单品`**。插件会自动识别常见中英文 YAML 属性和 Dataview 行内字段，例如：
   ```markdown
   图片:: ![[照片/羊毛开衫.jpg]]
   Type:: top
   Price:: 199
   次数:: 5
   Function:: 保暖
   ```
4. 检查识别出的列表（重名或找不到图片的条目会自动取消勾选提醒你核对），点击 **`导入选中的单品`**。
   - **无损迁移**：导入只会在 `Closet/` 下新建标准笔记并直接引用原图片路径，**绝不会修改或删除你的原笔记**（请保留原附件目录以免图片断链）。

---

### 常见问题与安心说明

#### 1. 单品 Markdown 笔记长什么样？我自己手改笔记可以吗？

完全可以！插件识别衣柜目录（含子目录）下所有带 `type: clothing` 的笔记，你在编辑器里直接改 YAML 属性，衣柜界面会自动刷新：

```yaml
---
type: clothing
name: "黑色背心"
category: "Top"
color: "黑色"
season: "夏季"
style: "简约"
image: "Closet/Images/黑色背心.jpg"
notes: "挂脖款，适合配高腰裤"
price: 129.9
purchaseDate: "2026-03-15"
material: "纯棉"
fit: "修身"
wearCount: 2
wearDates:
  - "2026-05-01"
  - "2026-05-12"
---

![[Closet/Images/黑色背心.jpg]]
```

#### 2. 给衣服改名或换照片，会弄断双链或删掉旧照片吗？

- **改名不断链**：编辑单品名称只更新 `name` 属性，不会重命名 `.md` 文件路径，你之前在日记里写的 `[[黑色背心]]` 链接依然有效。
- **换图不删旧图**：更换照片时会保存为新文件并自动替换笔记正文开头的标准封面图，旧照片和你在正文下方手写的其他插图都会安全保留。

#### 3. 衣柜里的 `wearmuse-index.json` 和 `WearMuse-Index/` 是什么？

这是给本地 AI 助手准备的**轻量分类目录**（`wearmuse/catalog-v2`）。默认开启「自动更新 AI 索引」时，插件只增量更新变化了的分类文件，且里面不含私密备注、完整日期和自定义属性。如果你不用本地 AI 读库，可以在 **设置 → WearMuse** 中随时关闭「自动更新 AI 索引」。

#### 4. 开发者如何本地运行测试与构建？

在源码目录（需 Node.js 22+）执行 `npm run check` 即可完成离线测试、构建与语法检查；构建后也可在浏览器打开 `tests/mobile.html` 预览 320px ~ 1120px 不同屏幕宽度下的响应式布局。

---

## License

[MIT](./LICENSE)
