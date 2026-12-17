# 读论文提问卡 · Reading Card

一个 Zotero 插件。读论文时，右侧栏多一张“提问卡”：告诉你现在是第几遍、这一遍读哪里、要回答哪几问，并记下每一遍读了多久。三遍读下来，问对问题，看穿这篇论文是怎么拼出来的，再接到你自己的研究上。

![界面预览](docs/界面预览.png)

## 安装

1. 到 [Releases](https://github.com/Francis-Zxp/zotero-reading-card/releases/latest) 下载最新的 `reading-card-<版本>.xpi`。
2. 打开 Zotero，菜单 **工具 → 插件**，点右上角的齿轮，选 **从文件安装插件…**，选刚下载的文件。
3. 选中任意一篇文献，或在阅读器里打开 PDF，右侧栏会出现“提问卡”。

需要 Zotero 7 或更新的版本。界面是中文的。

## 自动更新

装好以后不用再手动装新版。Zotero 自己会查，插件也会在启动后和每隔几小时查一次。查到新版后，等你停下来（表停着，写的字都存好了）才换，写过的卡都在。卡片右上角的 ⋯ 菜单里可以马上检查、马上更新（表在走也行，换完接着走）、退回上一版，也可以关掉自动更新。

## 主要功能

- 三遍读法：第一遍弄清问什么、在哪做、结果多大；第二遍看懂怎么做、靠不靠得住；第三遍合上论文讲一遍。每一遍有建议时间和要回答的几问。
- 每一问两格：原文（可以直接粘贴，也可以在 PDF 里选中文字点题号放进来）和“我的话”。
- 正着计时，分开记每一遍读了多久；Zotero 卡住或电脑睡着的那段不算。
- 文章类型：实证、设计案例、理论、综述、方法，题目的说法跟着换。
- 第 8 问“这篇缝合了什么”：把论文拼起来的几样现成东西记成 A + B + C → 新问题。
- 没懂的地方：读的时候的疑问单独记，带页码。
- 交给 AI：按第几遍给不同的任务（核对、导读、考考我、写终稿……），把要发给 AI 的整段话复制到剪贴板；AI 的回复可以贴回卡里，按题分好，用蓝字显示。
- 读完一篇出一张收获卡；文献台账一篇一行，可以导出 Markdown 和 CSV。
- 专注：阅读器旁边只留提问卡。

完整的说明在插件里：卡片右上角 ⋯ 菜单 → **使用说明**（也就是 [src/content/help.md](src/content/help.md)）。每一版改了什么见 [CHANGELOG.md](CHANGELOG.md)。

## 数据和隐私

- 卡片存成每篇文献下面的一条子笔记，跟着 Zotero 同步；另外在 Zotero 数据文件夹里存一份备份。不需要注册账号。
- 插件只在检查更新时联网：读这个仓库 `release/` 里的 `latest.json` 和 `update.json`，有新版时下载安装包。
- “交给 AI”只把文字复制到剪贴板，由你自己粘到想用的 AI 里。插件不会把你的笔记、PDF 或任何内容发到别处。

## 许可

MIT，见 [LICENSE](LICENSE)。

---

## English

**Reading Card** is a Zotero plugin for reading papers in three passes. It adds a question card to the item pane and the reader side pane: for each pass it tells you where to read and which questions to answer, and it records how long each pass took. The interface is in Chinese.

- **Install:** download the latest `reading-card-<version>.xpi` from [Releases](https://github.com/Francis-Zxp/zotero-reading-card/releases/latest), then in Zotero choose **Tools → Plugins**, click the gear icon and pick **Install Plugin From File…**. Requires Zotero 7 or later.
- **Updates:** once installed, the plugin updates itself. A new version is switched in only when you pause (timer stopped, everything saved). The ⋯ menu on the card lets you check now, update now, roll back to the previous version, or turn automatic updates off.
- **Privacy:** cards are saved as child notes in your Zotero library (plus a local backup). The plugin goes online only to check for updates (`latest.json` and `update.json` in this repository's `release/` folder) and to download a new version. "交给 AI" (hand off to AI) only copies text to the clipboard; nothing is sent anywhere by the plugin.
- **License:** MIT.
