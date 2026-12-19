<div align="center">

<img src="docs/images/banner.png" alt="读论文提问卡：每一遍都问对问题，三遍读懂一篇论文" width="100%">

<p>
<a href="https://github.com/Francis-Zxp/zotero-reading-card/releases/latest"><img src="docs/images/btn-download.png" height="46" alt="下载插件"></a>&nbsp;&nbsp;<a href="#安装"><img src="docs/images/btn-start.png" height="46" alt="安装步骤"></a>
</p>

**简体中文** · [English](#english) · [更新记录](CHANGELOG.md)

[![最新版本](https://img.shields.io/github/v/release/Francis-Zxp/zotero-reading-card?color=ff5a1c&label=release&style=flat-square)](https://github.com/Francis-Zxp/zotero-reading-card/releases/latest)
[![Zotero 7+](https://img.shields.io/badge/Zotero-7%2B-b53732?style=flat-square)](#需要什么)
[![许可 MIT](https://img.shields.io/badge/license-MIT-397956?style=flat-square)](LICENSE)
[![中文界面](https://img.shields.io/badge/%E7%95%8C%E9%9D%A2-%E4%B8%AD%E6%96%87-52525b?style=flat-square)](#需要什么)

</div>

论文读完，合上 PDF 就忘了重点，重读又不知道该问什么。**读论文提问卡** 在 Zotero 右侧栏提示你每一遍读哪里、答哪几问。先摘原文，再用自己的话讲清这篇论文，想想哪些方法能用到自己的研究里。

## 三遍读法

<img src="docs/images/three-passes.png" alt="三遍读一篇实证论文，从研究问题和结果，到方法和局限，最后合上论文复述" width="100%">

- **第一遍 · 建议 15 分钟**　看标题先猜结果，再读摘要、方法开头和主要图表，弄清作者问了什么、在哪儿做的、结果有多大。
- **第二遍 · 建议 60 分钟**　细读方法、讨论和局限，看看证据能不能支撑结论，哪些做法自己也能用。
- **第三遍 · 隔一天，建议 3 分钟**　合上论文讲一遍，对照读前的猜测，讲不清的地方回到原题补上。

## 功能一览

<table>
<tr>
<td width="50%" valign="top">
<a href="docs/界面预览.png"><img src="docs/images/thumbs/reading.jpg" width="100%" alt="阅读中的提问卡，浅色和深色：计时头部、三遍进度，只有正在写的题是白卡"></a><br>
<strong>阅读中</strong><br>
只有正在写的那一题浮成白卡，勾了完成就收成两行。写下第一个字就开始计时，超时和建议时间写在分钟旁边。
</td>
<td width="50%" valign="top">
<a href="docs/界面预览.png"><img src="docs/images/thumbs/check.jpg" width="100%" alt="AI 核对后的指正清单，浅色和深色：读错的词划掉，后面跟着正确说法"></a><br>
<strong>AI 核对</strong><br>
底部一条就能连 AI、核对和追问。读错的词划掉、后面紧跟正确说法，点页码跳到 PDF，也能一键画到 PDF 上。不连 AI 也能复制提示词给网页版 AI。
</td>
</tr>
<tr>
<td width="50%" rowspan="3" valign="middle">
<a href="docs/界面预览.png"><img src="docs/images/thumbs/figure.jpg" width="100%" alt="图表助手，浅色和深色：中文盖在原图文字的位置"></a><br>
<strong>读图</strong><br>
框住一张图或表，先看缩略图再决定读不读。读完中文直接盖在原图文字的位置，按住看原文，拿不准的词点一下看原词。
</td>
<td width="50%" valign="middle">
<strong>外观</strong><br>
在 Zotero 设置里换强调色（6 个预设，也能自己调），动效可选丰富、克制或关闭；浅色、深色都照顾到。
</td>
</tr>
<tr>
<td width="50%" valign="middle">
<strong>每问两格</strong><br>
把摘录粘进「原文」，或在 PDF 里选中文字、点题号，连同页码一起填入，再用「我的话」写下自己的理解。
</td>
</tr>
<tr>
<td width="50%" valign="middle">
<strong>没懂的地方</strong><br>
在 PDF 里选中读不懂的句子，点「?」连页码一起记下，弄懂一条就勾掉一条。
</td>
</tr>
<tr>
<td width="50%" valign="top">
<strong>分遍计时</strong><br>
每遍都从零往上计时，Zotero 卡住或电脑休眠超过 2 分钟的那段时间默认不计，可以补回。
</td>
<td width="50%" valign="top">
<strong>文章类型</strong><br>
选实证、设计案例、理论、综述或方法，第一遍的目标和第 3 至 6 问的题目或提示会跟着变。
</td>
</tr>
<tr>
<td width="50%" valign="top">
<strong>第 8 问 · 这篇缝合了什么？</strong><br>
把作者借来的理论、数据或方法写成「A + B + C → 新问题」，再想想换掉哪一块就能用在自己的研究里。
</td>
<td width="50%" valign="top">
<strong>收获卡和文献台账</strong><br>
写完「讲」和「归类」就有收获卡，点「导出全部」，每篇论文会生成一份 Markdown 笔记，在 CSV 台账里占一行。
</td>
</tr>
</table>

<details>
<summary><strong>怎样在卡里问 AI？</strong></summary>

在 Zotero 的设置里接上自己的 AI 服务，可用兼容 OpenAI 接口的官方服务或中转站。在卡里选任务就能直接提问，也可以逐条追问核对意见。

用 **图表助手** 框住一张图或表，看图模型会读出文字、翻成中文，叠在原来的位置。表格还可以用 MinerU 再读一遍，逐格核对。

</details>

## 安装

1. 在 [Releases](https://github.com/Francis-Zxp/zotero-reading-card/releases/latest) 下载最新的 `reading-card-<版本>.xpi`。
2. 打开 Zotero，选 **工具 → 插件**，点右上角的齿轮，选 **从文件安装插件…**，打开刚下载的文件并确认。
3. 在文库里选中一篇文献，或在阅读器里打开 PDF，右侧栏就会出现「提问卡」。

### 需要什么

- **Zotero 7 或更新版本**。
- **插件界面为中文**。不接 AI 也可以读论文、填卡和导出。

## 自动更新

Zotero 会检查更新，插件默认在启动 20 秒后查一次，之后每 3 小时查一次。自动安装会等你停表、退出输入框、保存好内容，更新后写过的卡都在。

卡片右上角的 **⋯** 菜单可以检查更新、立即更新、退回上一版或关闭自动更新。计时中也能选「现在更新」，更新后接着计时。

## 数据和隐私

> [!WARNING]
> **用「卡里的 AI」时，点任务就会把从 PDF 提取的全文发给你配置的服务，过长会截断。** 随同发出的还有提示词、文献信息、相关卡片内容和未解决的疑问。选「连到我的题目」还会附上你的研究题目。追问会带上此前的对话和你引用的指正。图表助手会把框选的图片发给同一服务，填了 MinerU 令牌时，表格图片还会上传到 `mineru.net`。服务可能收费，发送前请确认这些内容可以分享。

- **保存卡片**无需另注册账号。每篇文献的卡片存为一条子笔记，随 Zotero 同步，并在 Zotero 数据文件夹里备份。附件还没有上级条目时，卡片先只存在本机。
- **回答和追问**会另存为「AI 解答」子笔记，需要有可写的文献条目。群组文库里的子笔记对组员可见。
- **复制模式**只把文字放进剪贴板，由你决定粘给谁。选「本机 agent」时，复制的文字还可能包含附件路径、条目链接和标识。
- **连接设置**中的 AI 密钥和 MinerU 令牌保存在 Zotero 的密码库里，不写入设置文件。没有接入服务时，插件不会把论文或图片发给它。
- **检查更新**时，插件和 Zotero 分别读取本仓库的 [`release/latest.json`](release/latest.json) 和 [`release/update.json`](release/update.json)，按需从 GitHub 下载安装包。关闭自动更新后仍会检查，也可能下载，但不会自动安装。

## 完整说明

在卡片右上角选 **⋯ → 使用说明**，或直接读 [使用说明](src/content/help.md) 和 [更新记录](CHANGELOG.md)。

## 许可

[MIT](LICENSE)

---

## English

You close a paper and realize you can’t explain what the authors found. **Reading Card** adds questions to Zotero’s item and reader sidebars. Each pass tells you where to look, what to ask and how long you’ve spent reading. Here’s a suggested schedule for an empirical paper.

### Three passes

1. **First pass · 15 min.** Predict the result from the title. Read the abstract, the start of the methods section and the main figures or tables. What did the authors ask, where did they study it and how large was the effect?
2. **Second pass · 60 min.** Read the methods, discussion and limitations. How well does the evidence support the conclusion? Which ideas could you use in your own work?
3. **Third pass · 3 min the next day.** Close the paper, explain it from memory, compare the result with your prediction and revisit anything you couldn’t explain.

### Features

- **Focus** hides the other sections in the reader sidebar. A count-up timer tracks each pass separately and skips gaps over two minutes if Zotero stalls or your computer sleeps.
- **In your own words.** Paste a passage or select it in the PDF and click a question number to include the page. Write your answer separately. Click **?** to save a passage and page as an open question.
- **Paper types.** The prompts adapt to empirical studies, design cases, theory papers, reviews and methods papers. Question 8 asks what the authors combined to answer a new question, in the form *A + B + C → new question*.
- **AI handoff (交给 AI).** Tasks vary by pass, from reading guidance and answer checks to quizzes and final answers. Paste the final answers back to see them in blue under each question.
- **In-card AI and figure assistant (optional).** Connect an OpenAI-compatible provider or relay in Zotero’s settings. Ask questions in the card, follow up on individual corrections and mark matched passages in the PDF. Select a figure or table to translate the text into Chinese in place. You can also cross-check tables cell by cell with MinerU.
- **Takeaways and reading log.** Retell the paper and give it a category to see your takeaway card. Fill in both the prediction and the comparison to see them together. Export one Markdown file per paper and a CSV log with one row per paper.

### Installation

Requires **Zotero 7 or later**. The plugin interface is in **Chinese**. AI is optional.

1. Download the latest `reading-card-<version>.xpi` from [Releases](https://github.com/Francis-Zxp/zotero-reading-card/releases/latest).
2. In Zotero, go to **Tools → Plugins**, click the gear icon, choose **Install Plugin From File…**, select the downloaded file and confirm.
3. Select a paper in your library or open a PDF in the reader. Look for **提问卡** in the right sidebar.

### Automatic updates

Zotero checks for updates. The plugin also checks 20 seconds after startup and every three hours by default. Automatic installation waits until the timer stops, you leave the input field and your work is saved. Your cards stay in place. Use the card’s **⋯** menu to check now, update now, roll back or turn off automatic updates. If you update manually while timing a pass, the timer resumes afterwards.

### Data and privacy

> [!WARNING]
> **Starting an in-card task sends the PDF’s extracted full text to your configured AI service.** Very long texts are truncated. The request includes the prompt, citation, relevant card entries and open questions. The **连到我的题目** task also includes your research topic. Follow-ups resend the conversation with any correction you quote. The figure assistant sends the selected image to the same service. If you enter a MinerU token, table images also go to `mineru.net`. Your provider may charge for requests. Check that you can share this material before sending it.

- **Storage.** No separate plugin account is needed. Cards sync as Zotero child notes, with backups in the Zotero data folder. Attachments without a parent item have only a local backup.
- **Conversations.** For writable parent items, completed answers and follow-ups are saved in a separate **AI 解答** child note. Group members can see child notes in a group library.
- **Copy mode** only puts text on the clipboard. You choose where to paste it. Local agent mode can include the attachment path, item link and identifiers.
- **Connection.** Zotero’s password manager stores the AI key and MinerU token outside the settings file. Without a configured service, the plugin does not send papers or images to it.
- **Updates.** The plugin reads [`release/latest.json`](release/latest.json) and Zotero reads [`release/update.json`](release/update.json) from this GitHub repository. Turning off automatic updates stops automatic installation. Checks and package downloads can still occur.

The [user guide](src/content/help.md) is also available under **⋯ → 使用说明**. See the [changelog](CHANGELOG.md) and [MIT license](LICENSE).
