<div align="center">

<img src="docs/images/banner.png" alt="读论文提问卡：一篇论文读三遍，读完画成两张图" width="100%">

<p>
<a href="https://github.com/Francis-Zxp/zotero-reading-card/releases/latest"><img src="docs/images/btn-download.png" height="46" alt="下载插件"></a>&nbsp;&nbsp;<a href="#安装"><img src="docs/images/btn-start.png" height="46" alt="安装步骤"></a>
</p>

**简体中文** · [English](#english) · [更新记录](CHANGELOG.md)

[![最新版本](https://img.shields.io/github/v/release/Francis-Zxp/zotero-reading-card?color=ff5a1c&label=release&style=flat-square)](https://github.com/Francis-Zxp/zotero-reading-card/releases/latest)
[![Zotero 7 到 11](https://img.shields.io/badge/Zotero-7--11-b53732?style=flat-square)](#需要什么)
[![许可 MIT](https://img.shields.io/badge/license-MIT-397956?style=flat-square)](LICENSE)
[![中文界面](https://img.shields.io/badge/%E7%95%8C%E9%9D%A2-%E4%B8%AD%E6%96%87-52525b?style=flat-square)](#需要什么)

</div>

论文读完，合上 PDF 就忘了重点，重读又不知道该问什么。**读论文提问卡** 在 Zotero 右侧栏告诉你每一遍读哪里、答哪几问。你用自己的话写答案，AI 对照全文把批注写在你的答案上，读完三遍再画成结果总览图和研究框架图。

## 三遍读法

<img src="docs/images/three-passes.png" alt="三遍读一篇实证论文，从研究问题和结果，到方法和局限，最后合上论文复述" width="100%">

- **第一遍 · 建议 15 分钟**　看标题先猜结果，再读摘要、方法开头和主要图表，弄清作者问了什么、在哪儿做的、结果有多大。
- **第二遍 · 建议 60 分钟**　细读方法、讨论和局限，看看证据能不能支撑结论，哪些做法自己也能用。
- **第三遍 · 隔一天，建议 3 分钟**　合上论文讲一遍，对照读前的猜测，讲不清的地方回到原题补上。

## 功能一览

<table>
<tr>
<td width="50%" valign="top">
<img src="docs/images/thumbs/reading.jpg" width="100%" alt="写到一半的提问卡，浅色和深色：正在写的那一题是一张白卡，右下角一个黑按钮"><br>
<strong>一次只看一件事</strong><br>
做到哪一题，哪一题就是一张白卡，别的题收成一行，鼠标停一下看全文。粘进来很长的原文先收成六行，点一下在卡片里整篇看，或者一下挪到“原文”那一栏。不知道下一步做什么，看右下角的黑按钮，它只写现在最该做的那一件。
</td>
<td width="50%" valign="top">
<img src="docs/images/thumbs/check.jpg" width="100%" alt="AI 核对以后，浅色和深色：读错的词在答案里划掉，旁边写着正确说法"><br>
<strong>批注写在你的答案上</strong><br>
读错的词划掉，旁边写上对的；漏看的补在句末；没把握的请你去看那一页。点一下就改好，改过的都能撤销。核实过的原句可以一键标进 PDF。
</td>
</tr>
<tr>
<td width="50%" valign="top">
<img src="docs/images/thumbs/atlas.jpg" width="100%" alt="研究框架图的两种画法：后面是极简灰，前面是插图。例子是虚构的论文"><br>
<strong>一篇论文，两种图</strong><br>
<strong>结果总览图</strong> 帮你记住这篇做了什么、得到什么数。<strong>研究框架图</strong> 讲清变量、步骤和关系，两种画法任选：<strong>极简灰</strong> 白底细线，便宜的模型也能画整齐；<strong>插图</strong> 把研究对象画出来，像期刊正文里的图。画完 AI 会对着原文再查，字双击就能改。
</td>
<td width="50%" valign="top">
<img src="docs/images/thumbs/figure.jpg" width="100%" alt="读图，浅色和深色：中文盖在原图文字的位置"><br>
<strong>读图读表</strong><br>
框住一张图或表，译文盖在原来的位置，按住看原图，拿不准的词点一下看原词。图和表用满侧栏的宽度。漏了一处，说一句“左下角没翻译”就补上。表格能看双语和原文，数字还可以用 MinerU 再读一遍，逐格核对。
</td>
</tr>
<tr>
<td width="50%" valign="top">
<img src="docs/images/thumbs/looks.jpg" width="100%" alt="同一张卡的三种背景：米白、雾绿、玻璃"><br>
<strong>像笔记本，也能和 Zotero 融在一起</strong><br>
点 <strong>Aa</strong> 换背景、字体和字号。背景有跟随 Zotero、米白、羊皮纸、雾绿、夜灯、玻璃和自选颜色，电脑里装着的字体都能用，字从 88% 到 130%。
</td>
<td width="50%" valign="top">
<img src="docs/images/thumbs/mark.jpg" width="100%" alt="对话里说一句按颜色标，回答列出研究目的、方法、主要结果三处原句，圆点是标进 PDF 的颜色"><br>
<strong>说一声就标</strong><br>
“用黄色标出研究目的，用蓝色标出方法”。AI 找到原句就标进 PDF，下面列出原句、中文意思和页码，点一行翻过去，一下能撤销。问“在什么位置”就只列原句，先不动 PDF。表格里的数也能标，要一字不差才标。
<br><br>
<strong>点页码，亮原句</strong><br>
回答里的页码点一下，PDF 翻过去，它依据的那句话亮起来给你核对，几秒后自己淡掉。问图时，图和图题一起亮，正文里讲这张图的几句也列出来，点哪句去哪句。
<br><br>
<strong>表格按行列读</strong><br>
PDF 里的表抽成文字会散掉。插件照每个字的位置把行列拼回去再发给 AI，拿不准的按原页的位置排开并说明。表是图片时，由你选的看图模型来读。
<br><br>
<strong>原文和页码一起进来</strong><br>
在 PDF 里选中一句，点题号就贴进卡片。画过的高亮按颜色归到对应的题，点一下填进去。
</td>
</tr>
<tr>
<td width="50%" valign="top">
<img src="docs/images/thumbs/listen.jpg" width="100%" alt="听读：念到哪一句，论文里对应的那几行就亮起来；右边是播放台和整篇稿子"><br>
<strong>听论文</strong><br>
侧栏里多一个耳机。AI 把整篇改写成能听懂的中文，一句一句念，参考文献自动跳过。也能改成六到十分钟的双人导读，或者照着<strong>原文</strong>、<strong>译文</strong>一句句念。念原文不用任何模型。
<br><br>
<strong>听到哪，原文亮到哪</strong><br>
念到哪句，PDF 里它依据的那几行英文就亮起来，颜色跟着声音往前走，页面自己翻。对不对，一眼就能核对。页面上盖着 Prism 的译文时，光亮在译文上。点一下能把这句标进 PDF；<strong>锁定页面</strong>、<strong>放大</strong>、<strong>专注</strong>三个按钮管怎么看。
</td>
<td width="50%" valign="top">
<strong>声音随你挑</strong><br>
不用密钥也能听：免费的离线声音点一下就下载，断网也能念中文和英文。想更像真人，接上 MOSS、Qwen、阿里、豆包或谷歌，用你自己的密钥，MOSS 一篇约三毛钱，还能写一句话，现做一个声音。念过的句子存在本机，再听不花钱、不联网。
<br><br>
<strong>听到一半就问</strong><br>
没听懂，在论文上的浮窗里打字或说话问一句。朗读先停下，回答依据的那句原文先亮，再开口告诉你。按播放，页面回到刚才那句，接着念。说话用电脑自带的语音输入就行，也可以下载离线听写。
<br><br>
<strong>垫一点背景声</strong><br>
白噪声、雨声、海浪，或者自己的音乐，有自己的音量，不会盖过人声。
<br><br>
<strong>六套样子，两种浮窗</strong><br>
边光、流光、像素潮、落点、字纹、星盘，画面都跟着真声音动。侧栏收起来，论文下边浮出一条细条，也可以换成带换句按钮的卡片。
</td>
</tr>
<tr>
<td width="50%" valign="middle">
<strong>没懂的地方</strong><br>
选中读不懂的句子点「?」，连页码一起记下，弄懂一条划掉一条，也能让 AI 一次讲清。
</td>
<td width="50%" valign="middle">
<strong>分遍计时</strong><br>
写下第一个字就开始。Zotero 卡住或电脑休眠超过 2 分钟的那段不算，可以补回。
</td>
</tr>
<tr>
<td width="50%" valign="middle">
<strong>这篇缝合了什么</strong><br>
把作者借来的理论、工具和方法写成「A + B + C → 新问题」，再想想换掉哪一块就是自己的题目。
</td>
<td width="50%" valign="middle">
<strong>收获和文献台账</strong><br>
读完有一页收获：核心问题、怎么缝的、猜的和发现的差在哪。每篇导出一份 Markdown，在 CSV 台账里占一行。
</td>
</tr>
</table>

实证、设计案例、理论、综述、方法五种文章，问题的说法会跟着变。强调色、小球颜色和动效也能改。

<details>
<summary><strong>怎样连上 AI？</strong></summary>

点卡片右下角的 **连接 AI**，选 DeepSeek、OpenAI，或者填一个兼容 OpenAI 接口的地址，粘贴密钥。看清要发出去哪些内容，再点 **连上并核对**。读图和译图要另外选一个能看图的模型。不连 AI 也能读、能记、能导出，还可以把提示词复制给网页版 AI。

</details>

## 安装

1. 在 [Releases](https://github.com/Francis-Zxp/zotero-reading-card/releases/latest) 下载最新的 `reading-card-<版本>.xpi`。
2. 打开 Zotero，选 **工具 → 插件**，点右上角的齿轮，选 **从文件安装插件…**，打开刚下载的文件并确认。
3. 在文库里选中一篇文献，或在阅读器里打开 PDF，右侧栏就会出现「提问卡」。

### 需要什么

- **Zotero 7 到 11**。从 1.9.4 起只在 Zotero 11 上测；还在用旧版 Zotero 的话，留在 [1.9.3](https://github.com/Francis-Zxp/zotero-reading-card/releases/tag/v1.9.3) 更稳。
- **插件界面为中文**。不接 AI 也可以读论文、填卡和导出。

## 自动更新

Zotero 会检查更新，插件默认在启动 20 秒后查一次，之后每 3 小时查一次。自动安装会等你停表、退出输入框、保存好内容；正在听读、写稿时也先不换。更新后，写过的卡和打了一半没发的问题都在。

卡片右上角的 **⋯** 菜单可以检查更新、立即更新、退回上一版或关闭自动更新。

## 数据和隐私

> [!WARNING]
> **用「卡里的 AI」时，点任务就会把从 PDF 提取的全文发给你配置的服务，过长会截断。** 随同发出的还有提示词、文献信息、相关卡片内容和未解决的疑问。选「连到我的题目」还会附上你的研究题目。追问会带上此前的对话和你引用的批注。画论文图也会发送全文、你的答案和研究题目，一张图请 AI 三次；设置里选了「画图参考」，还会附上那份技能说明的一段。读图会把框选的图片发给你选的看图服务，点「用 MinerU 核对数字」时，表格图片还会上传到 `mineru.net`，两边不一样的数会再请看图服务看一次。服务可能收费，发送前请确认这些内容可以分享。

- **听读**：点「生成听读稿」会把正文分段发给文字模型的服务，认出来的参考文献不发。念的时候，念到哪句就把哪句发给你选的那家声音服务，念过的录音存在本机。用离线声音或系统自带的声音时，句子不离开这台电脑；离线声音和离线听写从 GitHub 下载一次。旧稿子对回原文先在本机做，拿不准的几句会连同附近的原文发给文字模型认一次，可以关掉。照着译文念、又没有现成的译文时，正文会发给文字模型去翻。边听边问，会把问题、刚听到的那一句和论文全文发给文字模型的服务；问到图或表，那张图发给看图模型的服务；回答发给声音服务去念。背景声在本机播放。说话提问选了离线听写，录音只在本机认、不存盘；选了阿里、豆包、谷歌，录音会发给它；用电脑自带的语音输入，由 Windows 处理。收费的声音服务要自己注册、充值，密钥存在 Zotero 的密码库里。
- **保存卡片**无需另注册账号。每篇文献的卡片存为一条子笔记，随 Zotero 同步，并在 Zotero 数据文件夹里备份。附件还没有上级条目时，卡片先只存在本机。打了一半没发的问题也只记在本机。
- **回答和追问**会另存为「AI 解答」子笔记，需要有可写的文献条目。群组文库里的子笔记对组员可见。
- **复制模式**只把文字放进剪贴板，由你决定粘给谁。这时读图、画论文图和最下面的输入框仍然用卡里连的 AI。选「本机 agent」时，复制的文字还可能包含附件路径、条目链接和标识。
- **连接设置**中的各种密钥和 MinerU 令牌保存在 Zotero 的密码库里，不写入设置文件。设置页里用圆点遮着，点小眼睛才显示。没有接入服务时，插件不会把论文或图片发给它。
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

- **One thing at a time.** The question you are working on is the only white card. The others fold to one line each, with the full text on hover, and the card glides to whichever one you pick. Long pasted passages fold too. A single black button in the corner always shows the next step.
- **Corrections on your own words.** The AI reads the full text and marks up your answers in place: a wrong word is struck through with the right one next to it, a missed point is added at the end of the sentence, and anything it can’t verify sends you to the page. Every change can be undone. Verified quotes can be underlined in the PDF.
- **Two figures per paper.** The **results overview** helps you remember what was done and what was found. The **research framework** explains variables, steps and relations in one of two styles: a quiet grey diagram that any model can produce, or an illustration that draws the study itself, for stronger models. The AI checks the figure against the paper, and you can double-click any text to edit it.
- **Figures and tables.** Select a figure to see the translation in place, and hold to compare it with the original. Tables come in translated, bilingual and original views. When the AI reads the full text, tables that can be rebuilt with confidence keep their rows and columns. MinerU can read the numbers a second time.
- **Your look.** Follow Zotero or pick ivory, parchment, soft green, night, glass or your own color. Any installed font works, in six sizes.
- **Ask for highlights.** Say “mark the aim in yellow and the methods in blue”. The card finds the sentences, highlights them in the PDF and lists each one with its page. Ask where something is and it lists the sentences without touching the PDF. One click undoes the last batch.
- **Listen to a paper.** The AI rewrites the paper as spoken Chinese and reads it sentence by sentence. The lines it is based on light up in the PDF as it speaks, so you can check every claim against the source; one click keeps the highlight, and focus mode hides everything but the paper and the captions. If a Prism translation covers the page, the light falls on the translated sentence. Click a sentence to jump to it, turn the script into a six to ten minute dialogue, have the original text or its translation read out line by line, or stop and ask right in the floating player, typed or spoken: the line that holds the answer lights up before the answer is read out. The reference list is skipped. The default voice is free, needs no key and works offline after one download. For a more natural voice, connect MOSS, Qwen, Alibaba Cloud, Doubao or Google with your own key. You can add rain, waves, noise or your own music, and pick one of six player styles and a slim or a card-shaped floating player.
- **Your notes stay linked.** Select a passage and click a question number to save it with its page. Click **?** to save something you don’t understand yet. Timers run separately for each pass and skip gaps over two minutes.
- **Paper types and reading log.** Prompts adapt to empirical studies, design cases, theory papers, reviews and methods papers. Question 4 of the second pass asks what the authors combined, as *A + B + C → new question*. Export one Markdown file per paper and a CSV log.

### Installation

Works with **Zotero 7 to 11**. From 1.9.4 on it is tested on Zotero 11 only, so on older versions [1.9.3](https://github.com/Francis-Zxp/zotero-reading-card/releases/tag/v1.9.3) is the safer choice. The plugin interface is in **Chinese**. AI is optional.

1. Download the latest `reading-card-<version>.xpi` from [Releases](https://github.com/Francis-Zxp/zotero-reading-card/releases/latest).
2. In Zotero, go to **Tools → Plugins**, click the gear icon, choose **Install Plugin From File…**, select the downloaded file and confirm.
3. Select a paper in your library or open a PDF in the reader. Look for **提问卡** in the right sidebar.

### Automatic updates

Zotero checks for updates. The plugin also checks 20 seconds after startup and every three hours by default. Automatic installation waits until the timer stops, you leave the input field and your work is saved. It also waits while a paper is being read aloud or a script is being written. Your cards stay in place, and so does a question you have typed but not sent. Use the card’s **⋯** menu to check now, update now, roll back or turn off automatic updates.

### Data and privacy

> [!WARNING]
> **Starting an in-card task sends the PDF’s extracted full text to your configured AI service.** Very long texts are truncated. The request includes the prompt, citation, relevant card entries and open questions. The **连到我的题目** task also includes your research topic. Follow-ups resend the conversation with any correction you quote. Drawing a framework figure also sends the full text, your answers and your research topic, in three requests, plus an excerpt of the local drawing guide if you chose one in settings. Reading a figure sends the selected image to the vision service you chose. Checking numbers with MinerU uploads the table image to `mineru.net`, and any mismatched numbers go back to the vision service for a second look. Your provider may charge for requests. Check that you can share this material before sending it.

- **Listening.** Generating a script sends the body of the paper to your text model service in parts, without the reference list when it can be recognised. While it reads aloud, each sentence goes to the voice service you chose, and the audio is kept on your computer. With the free offline voice or the system voice nothing leaves your computer; the offline voice and offline dictation are downloaded once from GitHub. Scripts written by 1.9.4 are matched to the paper on your computer, and only the few doubtful sentences are checked by your text model, which you can turn off. Reading a translation that does not exist yet sends the body to your text model. Spoken questions stay on your computer with offline dictation, and go to Alibaba Cloud, Doubao or Google only if you choose them. A question goes to the text model service together with the sentence you just heard and the full text of the paper. If you ask about a figure or table, its picture goes to the vision model service. The voice service reads the answers aloud. Background sound plays locally.
- **Storage.** No separate plugin account is needed. Cards sync as Zotero child notes, with backups in the Zotero data folder. Attachments without a parent item have only a local backup. A question you have typed but not sent is also kept on your computer only.
- **Conversations.** For writable parent items, completed answers and follow-ups are saved in a separate **AI 解答** child note. Group members can see child notes in a group library.
- **Copy mode** only puts text on the clipboard. You choose where to paste it. Figures, paper figures and the input box still use the AI connected in the card. Local agent mode can include the attachment path, item link and identifiers.
- **Connection.** Zotero’s password manager stores all keys and the MinerU token outside the settings file. The settings page shows them as dots until you click the eye. Without a configured service, the plugin does not send papers or images to it.
- **Updates.** The plugin reads [`release/latest.json`](release/latest.json) and Zotero reads [`release/update.json`](release/update.json) from this GitHub repository. Turning off automatic updates stops automatic installation. Checks and package downloads can still occur.

The [user guide](src/content/help.md) is also available under **⋯ → 使用说明**. See the [changelog](CHANGELOG.md) and [MIT license](LICENSE).
