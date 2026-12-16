# 插件雷达 · dsh-plugin-radar

**给 DSH 插件开发者用的每日情报面板。** 一屏看完自有插件的评论与下载、已安装插件有没有更新、生态里最近在流行什么。

> 面向 Windows / macOS 上的 DeepSeek Harness 桌面端，第三方开源插件，免登录数据源。

## 项目概述

插件雷达把散在四个地方的信息收进一个侧边栏页面：GitHub 仓库指标、npm 下载量、dshmarket 的插件目录快照、以及市场页每条插件下的 giscus 讨论。它不替代 dshmarket，只回答「今天有变化吗」。

页面分三栏：**我的插件**（`github:` 依赖、以及 `link:`/npm 安装但自己 `package.json` 里声明了同账号仓库的插件）、**已安装**（全部 profile 依赖，可更新的排最前）、**生态趋势**（近 N 天新上架、星标榜、下载榜）。顶部四张卡是可更新数、新评论数、自有插件数、新上架数，就是「今天变了什么」。

报告生成后写入本机缓存，默认 6 小时内不重复抓取；点「刷新」强制重抓。同一份数据也以 `plugin_radar` 工具暴露，可以直接在对话里问「我的插件今天怎么样」。

所有读取都免登录：GitHub REST 公共接口、npm registry 与 downloads API、`awesome-dsh-plugin` 目录（优先读 dshmarket 的本地缓存，离线也能出报告）、giscus 讨论 API。

## 功能一览

| 模块 | 能力 |
| --- | --- |
| 我的插件 | 星标、开放 issue、最新 Release 与更新说明、最后提交时间 |
| 插件评论 | 市场页讨论的评论总数、新增条数、最新几条评论及作者 |
| 下载量 | npm 包近 30 天下载量（目录快照里的下载数作为兜底） |
| 更新检查 | npm 依赖对比 registry 最新版；`github:` 依赖对比固定提交与仓库 HEAD |
| 生态趋势 | 近 N 天新上架列表、星标榜、下载榜、插件总数 |
| 变化摘要 | 对比上一次快照，给出新评论、新上架、可更新三个计数 |
| 对话工具 | `plugin_radar` 返回 Markdown 日报，可在聊天中直接问 |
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
| `extraPlugins` | `[]` | 额外关注的仓库，`"owner/repo"` 或 `"npm:包名"` |
| `profileDir` | `$DSH_PROFILE_DIR` | 要统计的 profile 目录 |

`github:` 形式的依赖会被自动认作自有插件，不用再配 `extraPlugins`。本地 `link:` 安装（开发中的插件）按两条线索找回仓库：先看它自己 `package.json` 里的 `repository` 字段，没有就按包名在已知账号下探一次同名仓库；只认同一个 owner 下的仓库，fork 来的别人插件不会被算进来。两条线索都没有时仍会列出，标「本地开发」，GitHub 那几格留空，不会因为没发布就整条消失。令牌只用于提高 GitHub 限额，不需要任何写权限。

## 典型操作流程

### 每天打开看一眼

点侧边栏「插件雷达」。顶部四张卡有数字变化就往下看对应分栏：可更新 → 已安装栏最上面的几行；新评论 → 我的插件栏的评论块。

### 在对话里问

```text
用 plugin_radar 看一下我的插件今天有没有新评论，以及已安装插件里哪些能更新。
```

工具返回一段 Markdown：自有插件的星标 / issue / 下载 / 最新评论，已安装插件的版本对比，以及趋势榜前三。

### 强制重新抓取

面板右上角「刷新」按钮，或 `POST /api/plugin-radar/refresh`。同一天反复刷会消耗 GitHub 匿名限额（60 次/小时），插件多时不一定划算。

## 隐私与安全边界

- 报告缓存 `cache.json`、已读计数 `state.json` 存放在本机 `~/.dsh/plugin-radar/`，不上传任何位置。
- 只发读取请求：GitHub 公共 REST、npm 公共 API、giscus 公共讨论接口。不发仓库写操作，不需要 OAuth 授权。
- `githubToken` 若填写，仅随请求头发给 `api.github.com`，不写入缓存、不写日志。
- 读取的 profile `package.json` 与 `node_modules` 只在本机解析，用于版本对比。
- 插件评论来自公开讨论区，内容是第三方文本，面板原样截断展示，不做富文本渲染。

## 常见问题

**面板是空的？** 先看 Harness 日志里有没有 `slot.crashed`。该面板依赖 `main` 与 `sidebar.panellist` 两个槽位和宿主 `react` 模块表。

**「暂无讨论」是什么意思？** 该插件还没被 `awesome-dsh-plugin` 目录收录，或讨论区还没有人发言。评论只统计市场页的 giscus 讨论。

**版本显示「—」？** 该依赖是本地路径或私有包，registry 查不到最新版；自有插件仍会显示 GitHub 指标。

**为什么 git 依赖显示可更新？** 判断依据是「固定的提交 sha 是否等于仓库 HEAD」，HEAD 动了就算有更新，不代表有新版本号。

**会消耗 GitHub 限额吗？** 会。匿名 60 次/小时，配置令牌后 5000 次/小时。缓存 6 小时就是为了压住这个量。

## 开发与贡献

```sh
node test/harness.mjs     # 桩 ctx，跑一次真实抓取，打印日报与关键字段
node --check index.js client.js
```

`test/harness.mjs` 不发网络请求给宿主，只把 `ctx` 打桩，因此可以在没有 Harness 的环境里验证抓取逻辑。欢迎通过 Issue 报告可复现问题，附日志前请去掉个人信息与令牌。

本项目使用 MIT License。

## 网络与代理

GitHub 与 npm 在国内访问不稳时，按 Harness 自身的代理设置走；插件不内置镜像。抓取失败的行会显示降级内容，不会让整份报告失败。
