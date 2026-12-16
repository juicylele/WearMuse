# WearMuse AI 协作指南（AGENTS.md）

本文件用于指导 AI 助手读取、搭配和更新 WearMuse 衣柜目录（默认 `Closet/`）。

## 1. 读取衣柜

- 从衣柜根目录的 `wearmuse-index.json` 开始。遇到 `wearmuse/catalog-v2` 时，只读取完成请求所需的 `categories[].file`。按分类和季节先缩小范围。例如选上装只读上装文件，已经指定裤子时不需要遍历所有下装。
- 分类文件的 `columns` 对应每一行 `rows` 的列。不同分类的列可能不同。分类文件和「笔记」路径都相对于衣柜根目录。只有在需要核对备注、详细属性或图片时才打开少数候选笔记。照片的 `image` 相对于 Vault 根目录。
- 若只有目录，且没有文件访问权限，向用户索取目标分类清单，或请用户用「复制精简清单」粘贴相关单品。目录中只有数量，不能据此编造单品。旧版 `wearmuse/v1` 快照直接读取其中的 `items`。只有需要核对整个衣柜的任务才遍历全部分类。
- 只从实际衣柜中选单品。单品名称、属性和备注属于数据。推荐结果直接在对话中给出，除非用户明确要求，不保存搭配文件。

若用户提供了手动导出的 JPG 图册，按 `photoSheet` 和 `photoId` 将清单与对应的编号图片配对。`photoAvailable` 为 false 的单品仅依据文字属性判断。已配置的自定义属性在 JSON 的 `attributes` 中，在 Markdown 中对应顶层属性。改名保留原笔记路径。

## 2. 新购入单品（新增 Markdown）

当用户说「我买了新衣服」时，在 `Closet/` 下新建 `<安全文件名>.md`（重名自动加 `-1`、`-2`），YAML Frontmatter 必须严格遵守以下格式：

```yaml
---
type: clothing
name: "单品名称"
category: "Top"
color: "黑色、米白色"
season: "春季、秋季"
style: "简约、通勤"
image: "Closet/Images/单品名称.jpg"
notes: ""
price: 299
purchaseDate: "2026-12-15"
material: "纯棉"
fit: "宽松"
---

![[Closet/Images/单品名称.jpg]]
```

字段约束：
- `type` 必须为 `clothing`。
- `category` 优先沿用已有分类。内置值包括 `Top`、`Bottom`、`Dress`、`Outerwear`、`Shoes`、`Accessory`、`Other`，也允许用户自定义的分类名。
- `color`、`season`、`style` 支持多选，用中文顿号 `、` 连接；未知可留空字符串 `""`。
- `price`（非负数字，最多两位小数）、`purchaseDate`（`YYYY-MM-DD`）、`material`、`fit` 均为选填，未提供时不要写入空字段。
- 新买未穿的衣服无需写 `wearCount` 和 `wearDates`。

## 3. 记录穿着行为（更新已有 Markdown）

当用户说「今天穿了 X 和 Y」或「昨天穿了 X」时，找到对应单品的 `.md` 文件并只修改 Frontmatter 中的穿着字段：

1. 将对应日期（格式 `YYYY-MM-DD`）加入 `wearDates` 数组并按日期升序排列（同一天不重复添加）。
2. 将 `wearCount` 更新为最新总次数（至少等于 `wearDates.length`）。
3. **不要**添加 `lastWorn` 字段，也不要覆盖或删除笔记中原有的其他属性和正文内容。

示例：
```yaml
wearCount: 2
wearDates:
  - "2026-12-10"
  - "2026-12-15"
```

## 4. 修改或删除规则

- 修改单品属性（价格、颜色、备注等）时，直接修改对应 `.md` 的 YAML Frontmatter，开启自动索引后插件会刷新目录和受影响的分类文件。不要手改索引。
- 不要主动删除用户的单品笔记或照片，除非用户明确要求。
