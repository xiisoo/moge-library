# 墨阁 · 私人书库

把 `G:\book` 里的一堆电子书、思维导图、读书笔记，整理成一个可以检索、可以记录阅读状态的书架。

这是一个**零依赖**的本地 Web 应用：后端是一个 Node.js 单文件服务，前端是原生 HTML / CSS / JavaScript，不需要 `npm install`，也不需要联网。

## 在线书目

- 公开书目站：<https://xiisoo.github.io/moge-library/>
- 源码仓库：<https://github.com/xiisoo/moge-library>

公开站只展示书名、作者、简介与格式，**不包含电子书文件**；阅读进度、评分和笔记只保存在本机 `data/library.json`，不会上传。

![公开书目站](site/screenshots/catalog.png)

## 快速开始

**方式一：双击启动**

双击 `启动书库.bat`，会自动判断服务是否已在运行：没运行就启动，已在运行就直接打开浏览器（<http://127.0.0.1:8787>）。

**方式二：命令行**

```bash
node server.js
```

然后在浏览器访问 <http://127.0.0.1:8787>。

> 需要 Node.js 18 及以上版本。默认只监听 `127.0.0.1`，不对外网开放。

> 已注册 Windows 计划任务 `MogeBookLibrary`：登录 Windows 后会自动在后台启动服务，平时不需要手动运行。

### 管理登录自启

```powershell
Get-ScheduledTask -TaskName MogeBookLibrary        # 查看状态
Stop-ScheduledTask -TaskName MogeBookLibrary       # 停止（下次登录会自动再启动）
Unregister-ScheduledTask -TaskName MogeBookLibrary -Confirm:$false  # 取消自启
```

## 功能

- **自动扫描书库**：读取 `G:\book` 下的书籍目录，识别 EPUB / PDF / MOBI / AZW3 等电子书，并把 `-思维导图`、`-读书笔记`、`-图鉴` 等文件归为「配套资料」；新放进来的文件夹也会自动收录。
- **书架视图**：网格 / 列表两种布局，按最近更新、书名、评分、容量排序。
- **检索与筛选**：按书名、作者、标签、简介搜索；按「正在读 / 已读完 / 想读 / 收藏」和分类筛选。
- **阅读管理**：阅读状态、进度百分比、五星评分、收藏、标签。
- **读书笔记**：每本书一份笔记，输入后自动保存。
- **阅读记录**：一页总览全库每本书的进度与笔记，可直接拖动进度、切换状态、写下笔记，改动自动保存。
- **直接阅读**：PDF、HTML、图片在浏览器中打开；EPUB / MOBI / AZW3 一键下载。大文件支持 Range 请求，PDF 可以边下边看。
- **深链**：地址栏 `#book=sanguo` 这样的链接可以直接打开某本书的详情。
- **手动添加**：不在书库目录里的书，也可以先建一条记录。
- **零散资料**：根目录下没有归入任何书籍的文件，会集中显示在「零散资料」。
- **主题专题**：没有电子书原文、只有自制书单和路线图的专题（比如「哲学入门」），也能作为一册放进书库，详情页直接打开。
- **公开书目站**：把书目导出为纯静态页面，部署在 GitHub Pages；电子书与个人阅读记录都不进仓库。

![书目详情](site/screenshots/detail.png)

## 书库是怎么整理的

扫描规则写在 `server.js` 顶部的 `SEEDS` 数组里，每一条对应一本书：

```js
{
  id: 'sanguo',
  title: '三国演义',
  author: '罗贯中',
  category: '古典名著',
  folder: '三国演义',        // 对应 G:\book\三国演义
  keyword: null,             // null 表示整个文件夹都属于这本书
  description: '……',
  tags: ['四大名著', '章回体'],
}
```

- 书名、作者、分类、简介、标签都可以在界面里修改，修改后写回 `data/library.json`。
- 扫描时按**文件名包含 `keyword`** 来归属文件，所以 `其它` 文件夹里的《二十四史》《小岛经济学》等可以被拆成不同的书。
- 想新增一本本地书：新建文件夹放进去，然后在页面点「重新扫描」即可自动收录（作者会尝试从「文件夹名 - 作者」中读取）；如果希望它有更准确的作者、分类和简介，在 `SEEDS` 里加一条即可。
- 手动添加的书保存在 `data/library.json` 的 `custom` 列表中。
- 有的条目本身就是策划出来的专题（书单、路线图、图鉴），没有电子书原文：在 `SEEDS` 里给那条加上 `materialOnly: true`，就不会因为没有电子书而被跳过。

## 数据与备份

所有阅读状态、评分、标签和笔记都保存在：

```text
data/library.json
```

这个文件可以随时备份；删除它只会丢失你的阅读记录，不会动到任何电子书原文件。服务只读取书籍文件，不会修改或删除它们。

> 首次运行时，三国演义、红楼梦、水浒传会带一份示例阅读状态（进度 / 评分），方便直接看到界面效果；在详情页改掉即可，所有记录都以你自己的修改为准。

## 更新公开书目

改完本地书库后，保持服务运行，执行：

```bash
npm run build:catalog
```

它会重新读取 `/api/library`，只把书名、作者、分类、简介、标签、格式和文件数量写入 `site/data/catalog.json`，不会带上进度、评分、笔记或文件路径。提交并推送 `site/` 后，GitHub Pages 会自动更新。

## 目录结构

```text
G:\book
├── server.js            # 零依赖后端：扫描、API、文件服务
├── public/
│   ├── index.html       # 页面骨架
│   ├── styles.css       # 宣纸 + 墨色的界面
│   └── app.js           # 书架、检索、详情、笔记
├── data/library.json    # 阅读记录（自动生成）
├── 启动书库.bat          # 双击启动
├── README.md
├── site/                # 公开书目站（静态，部署到 GitHub Pages）
│   ├── data/catalog.json  # 由 scripts/build-catalog.js 生成
│   ├── index.html
│   ├── styles.css
│   └── app.js
├── scripts/build-catalog.js  # 从本地 API 生成公开书目，自动剔除进度与笔记
├── 哲学入门/             # 主题专题：书单 + 路线图 + 书目获取 + 导读手册（PDF）
├── docs/导读手册-源文件.html  # 导读手册的 HTML 源，改完用 Chrome 重新打印成 PDF
├── 三国演义/ …           # 原有书籍目录，保持不动
└── 其它/
```

## API

| 方法 | 路径 | 说明 |
| --- | --- | --- |
| GET | `/api/library` | 扫描并返回整座书库 |
| POST | `/api/scan` | 重新扫描 |
| POST | `/api/books` | 手动添加一本书 |
| PATCH | `/api/books/:id` | 更新状态、进度、评分、标签、笔记等 |
| DELETE | `/api/books/:id` | 删除手动添加的书 |
| GET | `/api/file?p=<相对路径>` | 读取书籍文件，支持 Range |

## 小技巧

- 按 `/` 快速聚焦搜索框；`Esc` 关闭详情弹窗。
- 网格 / 列表的选择会记在浏览器里。
- 同一本书有多个格式时，详情页会列出全部文件，按需选择。
- 如果 8787 端口被占用，可以用 `set PORT=9000 && node server.js` 换一个端口。
