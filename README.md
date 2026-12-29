# 插件雷达 · dsh-plugin-radar

**给 DSH 插件开发者用的每日情报面板。** 一屏看完自有插件的评论与下载、已安装插件有没有更新、生态里最近在流行什么。

> 面向 Windows / macOS 上的 DeepSeek Harness 桌面端，第三方开源插件，免登录数据源。

## 项目概述

插件雷达把散在四个地方的信息收进一个侧边栏页面：GitHub 仓库指标、npm 下载量、dshmarket 的插件目录快照、以及市场页每条插件下的 giscus 讨论。它不替代 dshmarket，只回答「今天有变化吗」。

页面分三栏：**我的插件**（`github:` 依赖、`link:`/npm 安装但自己 `package.json` 里声明了同账号仓库的插件，以及通过工作区扫描确认并可选关联 GitHub 仓库的本地项目——未安装也会列出）、**已安装**（全部 profile 依赖，可更新的排最前）、**生态趋势**（近 N 天新上架、星标榜、下载榜）。顶部四张卡是可更新数、新评论数、自有插件数、新上架数，就是「今天变了什么」。

报告生成后写入本机缓存，默认 6 小时内不重复抓取；点「刷新」强制重抓。同一份数据也以 `plugin_radar` 工具暴露，可以直接在对话里问「我的插件今天怎么样」。

所有读取都免登录：GitHub REST 公共接口、npm registry 与 downloads API、`awesome-dsh-plugin` 目录（优先读 dshmarket 的本地缓存，离线也能出报告）、giscus 讨论 API。

## 功能一览

| 模块 | 能力 |
| --- | --- |
| 我的插件 | 星标、开放 issue、最新 Release 与更新说明、最后提交时间 |
| 插件评论 | 市场页讨论的评论总数、新增条数、最新几条评论及作者 |
| 下载量 | npm 包近 30 天下载量（目录快照里的下载数作为兜底） |
| 更新检查 | npm 依赖对比 registry 最新版；`github:` 依赖对比固定提交与仓库 HEAD |
| 生态趋势 | 近 N 天新上架列表、星标榜、下载榜、插件总数；点「近 N 天新上架」那一行标题就地展开周 / 月 / 年上架节奏图 |
| 扫描工作区 / 关联仓库 | 在「我的插件」里填工作区目录扫描候选本地项目/插件；也可直接填 `owner/repo` 链接任意 GitHub 仓库。勾选确认并可选关联仓库，未安装项目也会显示 GitHub 指标 |
| 变化摘要 | 对比上一次快照，给出新评论、新上架、可更新三个计数 |
| 对话工具 | `plugin_radar` 返回 Markdown 日报，可在聊天中直接问 |
| 市场投稿 | 本地开发的插件没被目录收录时，面板上一键建库、提交代码、上传图标并开投稿 PR，并把 PR 状态（待审 / 已合并 / 已关闭）追回来 |
| 本地缓存 | 报告与已读计数落在 `~/.dsh/plugin-radar/`，删掉不丢配置 |

## 安装

### 环境要求

- DeepSeek Harness 桌面端（开发基线 `0.2.x`），宿主需提供 `react` 与 `--dsw-alias-*` 主题变量
- 需要能访问 `api.github.com`、`registry.npmjs.org`、`api.npmjs.org`、`giscus.app`
- 首次出报告建议能读到 dshmarket 的目录缓存 `~/.dsh/dsh-market/catalog-served/`；读不到时自动尝试联网抓取目录

### 通过 GitHub 仓库安装

在 Harness 中打开「插件 → 添加插件」，输入：

```text
https://github.com/KunWu1980/dsh-plugin-radar
```

安装并启用后，侧边栏出现「插件雷达」，点开即用。

### 使用本地源码

```sh
git clone https://github.com/KunWu1980/dsh-plugin-radar.git
cd dsh-plugin-radar
node test/harness.mjs
```

用本地目录安装时保持目录位置稳定，宿主按路径加载。

## 配置

写在插件行的 `config` 里，全部可选：

| 键 | 默认 | 说明 |
| --- | --- | --- |
| `refreshHours` | `6` | 缓存有效期（1–72 小时），过期后打开面板自动重抓 |
| `trendDays` | `7` | 「新上架」回看天数 |
| `trendCount` | `10` | 每个榜单的条数 |
| `timeoutMs` | `12000` | 单次网络请求超时 |
| `githubToken` | 空 | 也可用环境变量 `GITHUB_TOKEN` / `GH_TOKEN`；不配则每小时 60 次请求 |
| `useGitCredential` | `true` | 令牌为空时借用本机 `git credential fill` 里 github.com 的登录（5000 次/小时）；不想让插件碰凭据就设 `false` |
| `extraPlugins` | `[]` | 额外关注的仓库，`"owner/repo"` 或 `"npm:包名"` |
| `minePlugins` | `[]` | 写死的自有插件名单（包名，如 `["dsh-books-plugin"]`）。装成 `link:`、`github:` 还是归档 URL、登录哪个账号都不影响，名字在名单里就一定出现在「我的插件」 |
| `mineProjects` | `[]` | 预置本地项目列表 `{name, dir?, repo?}`；通常不用写，面板「扫描工作区」确认后会自动写入 `~/.dsh/plugin-radar/mine.json` |
| `profileDir` | `$DSH_PROFILE_DIR` | 要统计的 profile 目录 |

「我的插件」判定顺序，前一条命中就不再往下走：

1. **名单与已确认项目**——`minePlugins` 里写死的名字、`mine.json` 的 `plugins` 名字，以及 `projects` 里确认过的本地项目（可带 `dir` 和 `repo`）一定列。`mine.json` 改完刷新面板即生效，不用重启，配置里的名单优先。本地项目不要求已安装：`dsh-library-sources` 这类没有 `package.json` 的索引项目，只要扫描确认并关联仓库也会出现。
2. **当前登录账号**——`git credential fill` 里的 github.com 登录名，或配置的 `githubToken` 对应的 `/user`，同 owner 的仓库算自有。这条取代了早先「只看 `github:` 依赖」的写法：那种写法会在依赖改成归档 URL 或 `link:` 后把整张列表清空。
3. **`github:` 规格里钉的 owner**——没有令牌时用。
4. **各插件 `package.json` 的 `repository` owner**——前三者都拿不到时退化，此时无法区分你我，只能宁可多列不可漏。

仓库地址的来源：先看安装规格本身（`github:owner/repo` 与 `codeload.github.com/owner/repo/tar.gz/<sha>` 都能直接解析出 `owner/repo`），再看插件 `package.json` 的 `repository` 或已确认项目里填写的 `repo`，再看工作区目录的 `git remote`，没有就按包名在已知账号下探一次同名仓库。都拿不到时仍会列出，标「本地开发」，GitHub 那几格留空，不会因为没发布就整条消失。令牌只用于提高 GitHub 限额，不需要任何写权限。

## 典型操作流程

### 每天打开看一眼

点侧边栏「插件雷达」。顶部四张卡有数字变化就往下看对应分栏：可更新 → 已安装栏最上面的几行；新评论 → 我的插件栏的评论块。

### 扫描工作区并关联 GitHub 仓库

「我的插件」右上角点「扫描工作区」，填入工作区目录（例如 `D:\移动云盘同步盘\来自Timi彭海峰\插件开发`）后点「扫描」。结果会列出该目录下有 `.git`、`package.json` 或 `cordis.patch.yml` 的候选项目：

- `kind=plugin` 的带 `dsh.bundle` / `cordis.patch.yml`；`kind=project` 是普通仓库项目（如 `dsh-library-sources`）。
- 每个候选可勾选，默认只预选未安装且尚未在名单里的项目；勾选后确认保存才会写入 `mine.json`。
- 可填写或修改「GitHub 仓库（可选）」，格式 `owner/repo`；留空则只作为本地项目列出，不关联远端指标。
- 不在本地工作区的项目（例如 `awesome-dsh-plugin` 这类独立仓库）可在「或直接关联 GitHub 仓库」里填 `owner/repo`，无需本地目录；显示名默认取仓库名。
- 保存后自动刷新，项目出现在「我的插件」中。未安装项目会标「关联项目」和「未安装」，它不会触发市场投稿按钮（投稿只对已安装的本地插件开放）。

所需 GitHub 账号仍是当前 `git credential fill` 登录名或 `githubToken` 的 `/user`；扫描只读取本地目录（候选仓库识别来自 `package.json` 与 `.git`），不写任何远端状态；保存只写本机 `~/.dsh/plugin-radar/mine.json`。

### 在对话里问

```text
用 plugin_radar 看一下我的插件今天有没有新评论，以及已安装插件里哪些能更新。
```

工具返回一段 Markdown：自有插件的星标 / issue / 下载 / 最新评论，已安装插件的版本对比，以及趋势榜前三。

### 强制重新抓取

面板右上角「刷新」按钮，或 `POST /api/plugin-radar/refresh`。同一天反复刷会消耗 GitHub 匿名限额（60 次/小时），插件多时不一定划算。

### 把本地插件推送到市场

插件的 `package.json` 里补一段元数据，市场需要的三样东西都在这里（不写也能投：英文描述会退回用仓库简介，分类默认 `tools`）：

```json
{
	"dsh": {
		"market": {
			"category": "tools",
			"en": "One sentence, ending with a period, saying what the plugin does.",
			"zh": "一句中文说明，可选。"
		}
	}
}
```

图标放 `assets/icon-180.png`（180×180 位图，市场不收 SVG；没有就用你的 GitHub 头像）。然后在雷达「我的插件」里点「投稿到市场」——会先弹出写明插件名与后果的确认对话框，确认后才执行。等价命令行：

```text
node --use-system-ca <插件目录>/bin/release.mjs --dir <插件目录> --category tools --en "..." --zh "..." --icon-file <插件目录>/assets/icon-180.png
```

提交后雷达的卡片上会出现「市场待审 #PR」。维护者合并、目录重建完成之前，`inCatalog` 仍是 `false`——这是正常的，目录快照有延迟。

投稿请求带幂等键：网络中断或超时时界面会标记「结果尚未确认」，不会自动重发。约 9 分钟内可用原键重试；之后只能刷新对账，或放弃后用新键重新发起。刷新若看到已有待审/已合并/已关闭的投稿，会清掉未确认状态并提示现状。本地发布子进程超时同样算“结果未确认”（不是确定失败），因为 PR/分支可能已经创建。

`link:` 装的（本地开发中）会连代码一起提交；`github:` 装的只有 `node_modules` 快照，所以只投目录条目（`--no-publish`），不会拿快照覆盖仓库里的源码树。

局限：投稿用的是你本机的 GitHub 凭据（`git credential fill` 读到的令牌，或配置里的 `githubToken`），需要 `repo` 权限；PR 能不能合、多久合由上游维护者的自动门（gate）和人工评审决定，本插件不代替评审。

## 隐私与安全边界

- 报告缓存 `cache.json`、已读计数 `state.json` 存放在本机 `~/.dsh/plugin-radar/`，不上传任何位置。
- 平时只发读取请求：GitHub 公共 REST、npm 公共 API、giscus 公共讨论接口。只有你确认「投稿到市场」时才会写：建库、提交代码、上传图标、开投稿 PR——不写别人的仓库，只在你自己的 fork 跟上游开 PR。
- 令牌来源只有两个：配置里的 `githubToken`（或环境变量），或本机 `git credential fill` 里 github.com 那条（`useGitCredential: false` 可关）。令牌只放进 `authorization` 头发给 `api.github.com`，不落盘、不进缓存、不打日志。
- `githubToken` 若填写，仅随请求头发给 `api.github.com`，不写入缓存、不写日志。
- 读取的 profile `package.json` 与 `node_modules` 只在本机解析，用于版本对比。
- 插件评论来自公开讨论区，内容是第三方文本，面板原样截断展示，不做富文本渲染。

## 常见问题

**面板是空的？** 先看 Harness 日志里有没有 `slot.crashed`。该面板依赖 `main` 与 `sidebar.panellist` 两个槽位和宿主 `react` 模块表。

**「暂无讨论」是什么意思？** 该插件还没被 `awesome-dsh-plugin` 目录收录，或讨论区还没有人发言。评论只统计市场页的 giscus 讨论。

**版本显示「—」？** 该依赖是本地路径或私有包，registry 查不到最新版；自有插件仍会显示 GitHub 指标。

**为什么 git 依赖显示可更新？** 判断依据是「固定的提交 sha 是否等于仓库 HEAD」，HEAD 动了就算有更新，不代表有新版本号。

**会消耗 GitHub 限额吗？** 会。匿名 60 次/小时，配置令牌后 5000 次/小时。缓存 6 小时就是为了压住这个量。

**趋势图的年维度为什么只有两三根柱子？** 年维度只保留最近 365 天（配置里写死，不提供开关），按日历年切柱，所以跨年时也就两根。上架日期全部来自市场目录的 `added` 字段，不额外攒历史。

## 开发与贡献

```sh
node test/harness.mjs     # 桩 ctx，跑一次真实抓取，打印日报与关键字段
npm test                  # 离线测试：客户端状态机、发布闸门、错误分类与静态可访问性守卫（不联网）
node --check index.js client.js
```

`test/harness.mjs` 不发网络请求给宿主，只把 `ctx` 打桩，因此可以在没有 Harness 的环境里验证抓取逻辑。欢迎通过 Issue 报告可复现问题，附日志前请去掉个人信息与令牌。

`npm test` 使用 Node 自带测试运行器和一个轻量 React/fetch/时钟替身驱动真实 `client.js`，不联网、不写 profile、不创建 PR。

本项目使用 MIT License。

## 网络与代理

GitHub 与 npm 在国内访问不稳时，按 Harness 自身的代理设置走；插件不内置镜像。抓取失败的行会显示降级内容，不会让整份报告失败。

本机开了 TLS 接管型加速器（如 Steam++，把 GitHub 域名指到 127.0.0.1）时，DSH 宿主进程若未带 `--use-system-ca`，Node 默认 CA 不信任系统根证书会导致所有 GitHub 请求失败。插件启动时会把系统根证书追加到当前进程默认 CA 集合（`tls.getCACertificates('system')` → `tls.setDefaultCACertificates`），不关闭证书校验，也不需要重启 DSH。

## 更新日志

### 0.3.0 — 2026-12-25

- **可访问性**：主导航改为完整 tablist/tab/tabpanel（方向键、Home/End、roving tabIndex）；趋势图提供含零值的数据表与周期选择态；确认投稿使用可访问的 alertdialog，滤镜/刷新清理待确认状态。
- **状态可靠性**：客户端读写有超时、取消、latest-wins 与安全 busy 计数；投稿全局串行并支持幂等键、同键合并/回放与 409；子进程超时按未确认处理，刷新对账会清理过期 key。
- **错误恢复与文案**：结构化错误码、按原因本地化的恢复文案，不再一律建议重启；原始详情折叠为诊断；中英文流程动词统一。
- **视觉与适配**：只使用 14 个公开主题 token；状态色不作正文；字号用 em 并设 12px 地板；KPI/头部可换行、长文本 anywhere、窄窗容器查询；按钮补齐状态样式。
- **测试**：50 项离线测试通过（含网络超时/取消、并发写锁、幂等、错误分类、ARIA 静态守卫）。

[![](https://img.shields.io/badge/powered_by-dsh-4D6BFE?style=flat-square&logo=deepseek&logoColor=white)](https://github.com/deepseek-ai/deepseek-harness)
