# WearMuse

在 Obsidian 中用 Markdown 管理衣柜。每件衣物对应一篇笔记，图片保存在仓库内。插件在本地运行，无需账户、API Key 或独立 Vault。

**0.1.0 开发预览** · 中文界面 · 桌面端与移动端仍需在 Obsidian 内实测。

## 快速开始

在源码目录使用 Node.js 22 或更高版本运行以下命令，无需安装依赖。

```sh
npm run check
```

这会运行测试、构建插件并检查生成文件的语法。单独构建可用 `npm run build`。

1. 在测试 Vault 内创建 `.obsidian/plugins/wearmuse/`。
2. 将构建生成的 `main.js`、根目录的 `manifest.json` 和 `styles.css` 复制进去。
3. 重新加载 Obsidian，在第三方插件中启用 WearMuse。
4. 点击侧栏衣服图标，或从命令面板选择「WearMuse: 打开衣柜」。
5. 在设置中选择衣柜目录和图片目录，默认分别为 `Closet/` 和 `Closet/Images/`。修改设置不会搬移文件。

从 Closet Context 预览版升级时，请先禁用旧插件，并在 WearMuse 中重新选择原目录。原有单品笔记可以继续使用。

## 使用

- **添加单品**　填写名称、分类、颜色、季节、风格、备注，可附一张不超过 20 MB 的 JPEG、PNG、WebP 或 GIF 图片。重名文件会自动加编号。
- **浏览和编辑**　在网格中搜索、按分类筛选。点击卡片即可在 Obsidian 中编辑原笔记。
- **导出 AI 清单**　在衣柜目录生成新的 `wearmuse-export.json`。重复导出保留旧文件。导出包含所有已识别单品的属性、备注和相对路径，不含照片内容。分享前请检查个人信息。

WearMuse 不会自行上传文件。可将清单交给聊天助手，也可自行授权本地编程助手编辑衣柜目录。建议先备份笔记，再批量修改。

## 单品格式

当前仅识别衣柜目录及子目录中含有 `type: clothing` 的 Markdown 笔记。图片路径从 Vault 根目录起算。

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
---
```

分类值沿用已有笔记格式。上装、下装、连衣裙、外套、鞋子、配饰和其他分别对应 `Top`、`Bottom`、`Dress`、`Outerwear`、`Shoes`、`Accessory`、`Other`。

## 开发计划

- [ ] 支持自定义属性和字段映射
- [ ] 增加可选图片压缩，默认保留原图
- [ ] 自动维护衣柜索引，保留手动导出
- [ ] 按需生成衣柜目录的 AGENTS.md，保护用户已有指令
- [ ] 在桌面端和手机端验证录入、检索、编辑和导出

当前范围不包含云端同步、内置 AI、自动抠图或自由拼贴。

## 提交代码

仅将插件代码放进此 Git 仓库。请把个人 Vault 和照片保存在仓库之外。修改 `src/` 中的源文件后重新构建，生成的 `main.js` 仅用于安装和发布。
