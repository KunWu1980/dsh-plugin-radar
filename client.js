window.__ModuleLoader__.load({
	id: 'dsh-plugin-radar',
	factory(require) {
		const React = require('react');
		const h = React.createElement;

		const NS = 'plugin-radar';
		const PANEL_ID = 'plugin-radar';
		// Browser-side budgets. Reads wait past the server's per-request 12s upstream
		// timeout; publish waits past the 300s release script timeout so a server
		// outcome still reaches the UI first. A timeout never triggers an automatic
		// resend of a write.
		const READ_TIMEOUT_MS = 45000;
		const PUBLISH_TIMEOUT_MS = 330000;
		// The server gate keeps a completed result for 10 minutes after the run
		// finished. Our window starts when the key was created and is shorter, so
		// "retry with the same key" is only offered while the replay is still there.
		const IDEMPOTENCY_RETRY_WINDOW_MS = 9 * 60 * 1000;
		const PENDING_KEY = 'plugin-radar.pending-publish';

		const zh = {
			meta: { title: '插件雷达', description: '一屏掌握自有插件、已安装更新与生态趋势' },
			panel: '插件雷达',
			title: '插件雷达',
			subtitle: 'profile {name} · 更新于 {at}',
			refresh: '刷新',
			refreshing: '正在刷新…',
			refreshDone: '刷新完成 · 更新于 {at}',
			loadDone: '已加载 · 更新于 {at}',
			loading: '正在刷新插件情报…',
			refreshFailedShort: '刷新失败',
			tabsLabel: '插件雷达视图',
			tabMine: '我的插件',
			tabInstalled: '已安装',
			tabTrend: '生态趋势',
			kpiUpdates: '可更新',
			kpiComments: '新评论',
			kpiMine: '自有插件',
			kpiNew: '新增上架',
			release: '最新版本',
			comments: '评论',
			newComments: '{n} 条新',
			noDiscussion: '暂无讨论，去市场页抢首评',
			viewAll: '查看全部',
			openMarket: '打开市场页',
			upToDate: '已是最新',
			updatable: '可更新',
			unknown: '无法判断',
			disabled: '未启用',
			dlChip: '下载 {n}',
			issuesChip: 'issue {n}',
			localChip: '本地开发',
			notListed: '市场未收录',
			projectChip: '关联项目',
			notInstalledChip: '未安装',
			scanOpen: '扫描工作区',
			scanClose: '收起',
			scanTitle: '添加本地项目或 GitHub 仓库',
			scanHint: '扫描指定工作区列出本地候选；也可直接填 owner/repo 关联 GitHub 仓库（无需本地目录）。候选勾选并保存后才会出现在「我的插件」，每个项目可填写或修改关联仓库（可留空）。',
			scanRootLabel: '工作区目录',
			scanRootPlaceholder: '例如 D:\\我的插件工作区',
			scanRun: '扫描',
			scanRunning: '扫描中…',
			scanEmpty: '没有发现可添加的本地项目。',
			scanNeedRoot: '请先填写工作区目录。',
			scanNeedSelection: '请至少勾选一个本地项目。',
			scanKindPlugin: 'DSH 插件',
			scanKindProject: '本地项目',
			scanInstalled: '已安装',
			scanInMine: '已在名单',
			scanRepoLabel: 'GitHub 仓库（可选）',
			scanRepoPlaceholder: 'owner/repo',
			scanDirectRepoLabel: '或直接关联 GitHub 仓库（owner/repo）',
			scanDirectRepoPlaceholder: 'owner/repo，例如 KunWu1980/awesome-dsh-plugin',
			scanAddRepo: '添加仓库',
			scanNeedRepo: '请填写 GitHub 仓库（owner/repo）。',
			scanSave: '保存到「我的插件」',
			scanSaving: '保存中…',
			scanSaved: '已保存，正在刷新…',
			scanFailed: '操作失败：{message}',
			submitMarket: '投稿到市场',
			updateListing: '更新市场收录',
			submitBusy: '投稿中…',
			submitDone: '投稿已提交，PR 等待审核',
			marketPending: '市场待审 #{n}',
			marketMerged: '投稿已合并·等目录重建',
			marketClosed: '投稿已关闭',
			replyCount: '{n} 回复',
			lastCommit: '最后提交 {when}',
			agoNow: '刚刚',
			agoMin: '{n} 分钟前',
			agoHour: '{n} 小时前',
			agoDay: '{n} 天前',
			kindGit: 'git 固定提交',
			kindNpm: 'npm',
			kindLocal: '本地',
			sectionAdded: '近 {days} 天新上架',
			chartWeek: '周',
			chartMonth: '月',
			chartYear: '年',
			chartHint: '上架数量 · 保留 {n} 天',
			chartTitle: '上架趋势',
			chartPeriods: '统计周期',
			chartTableToggle: '查看数据表',
			chartTableCaption: '{period}上架数量，共 {n} 个周期',
			chartColPeriod: '周期',
			chartColCount: '上架数量',
			sectionStars: '星标榜',
			sectionDownloads: '下载榜',
			emptyMine: '还没有自有插件或本地项目。点上方「扫描工作区」选择目录，确认候选项目并可选关联 GitHub 仓库。',
			emptyInstalled: '这个 profile 没有第三方插件。',
			emptyTrend: '目录数据不可用，检查网络或市场缓存。',
			footerToken: '未配置 GitHub Token，每小时 60 次请求上限；配置后限额 5000。',
			footerTokenOk: '已启用 GitHub Token。',
			catalogLine: '目录 {n} 个插件 · 来源 {src}',
			techDetails: '技术详情',
			stale: '正在使用旧缓存',
			writeBusy: '正在投稿 {name}，其他投稿入口暂时停用。',
			writeLocked: '正在投稿 {name}，完成前暂不能投稿其他插件。',
			unknownTitle: '投稿结果尚未确认',
			unknownBody: '{name} 的投稿请求在收到结果前中断，可能已经送达。可以先刷新查看状态；在约 9 分钟的幂等窗口内也可以用原键重试，窗口内不会创建第二份投稿。过期后只能刷新核对，不能再直接重投。',
			unknownInProgress: '{name} 已有一份投稿正在进行。请等待约 {n} 秒后刷新查看结果。',
			unknownExpired: '幂等重试窗口已过期：旧请求不能再直接重投。请先刷新查看是否已有待审投稿；确认没有后，用“放弃这次请求”再重新发起。',
			unknownRetry: '重试这次投稿',
			unknownRefresh: '刷新查看状态',
			unknownDrop: '放弃这次请求',
			reconcilePending: '已找到 {name} 的市场投稿（PR #{n}，待审核）。已经不需要再重试，旧的“结果未确认”已清除。',
			reconcileMerged: '已找到 {name} 的市场投稿（已合并）。旧的“结果未确认”已清除，不需要再重试。',
			reconcileClosed: '已找到 {name} 的市场投稿（已关闭）。旧的“结果未确认”已清除；如需重新投稿，请重新确认。',
			retryAfterSeconds: '建议 {n} 秒后重试。',
			confirmTitle: '确认投稿到市场',
			confirmName: '插件：{name}',
			confirmCreate: '将在 awesome-dsh-plugin 市场目录中新建一条收录，并从你的 GitHub 账号发起 PR。',
			confirmUpdate: '将更新 awesome-dsh-plugin 市场目录里已有的收录信息（描述、图标等），并从你的 GitHub 账号发起 PR。',
			confirmMarket: '提交后需要等待市场维护者审核。',
			cancel: '取消',
			confirmSubmit: '确认投稿',
		};

		const en = {
			meta: { title: 'Plugin Radar', description: 'Own plugins, pending updates and ecosystem trends in one pane' },
			panel: 'Plugin Radar',
			title: 'Plugin Radar',
			subtitle: 'profile {name} · updated {at}',
			refresh: 'Refresh',
			refreshing: 'Refreshing…',
			refreshDone: 'Refreshed · updated {at}',
			loadDone: 'Loaded · updated {at}',
			loading: 'Refreshing plugin intelligence…',
			refreshFailedShort: 'Refresh failed',
			tabsLabel: 'Plugin Radar views',
			tabMine: 'My plugins',
			tabInstalled: 'Installed',
			tabTrend: 'Ecosystem',
			kpiUpdates: 'updates',
			kpiComments: 'new comments',
			kpiMine: 'own plugins',
			kpiNew: 'new listings',
			release: 'latest release',
			comments: 'comments',
			newComments: '{n} new',
			noDiscussion: 'No discussion yet — be the first on the market page',
			viewAll: 'View all',
			openMarket: 'Market page',
			upToDate: 'up to date',
			updatable: 'update available',
			unknown: 'unknown',
			disabled: 'disabled',
			dlChip: '{n} downloads',
			issuesChip: '{n} issues',
			localChip: 'local dev',
			notListed: 'not listed',
			projectChip: 'linked project',
			notInstalledChip: 'not installed',
			scanOpen: 'Scan workspace',
			scanClose: 'Hide',
			scanTitle: 'Add local projects or a GitHub repository',
			scanHint: 'Scan a workspace for local candidates, or enter owner/repo to link a GitHub repository directly (no local folder needed). Tick and save candidates to add them to My plugins; each project can have an optional GitHub repository.',
			scanRootLabel: 'Workspace folder',
			scanRootPlaceholder: 'e.g. D:\\my-plugins',
			scanRun: 'Scan',
			scanRunning: 'Scanning…',
			scanEmpty: 'No local projects found.',
			scanNeedRoot: 'Enter a workspace folder first.',
			scanNeedSelection: 'Select at least one local project.',
			scanKindPlugin: 'DSH plugin',
			scanKindProject: 'Local project',
			scanInstalled: 'Installed',
			scanInMine: 'In list',
			scanRepoLabel: 'GitHub repo (optional)',
			scanRepoPlaceholder: 'owner/repo',
			scanDirectRepoLabel: 'Or link a GitHub repository directly (owner/repo)',
			scanDirectRepoPlaceholder: 'owner/repo, e.g. KunWu1980/awesome-dsh-plugin',
			scanAddRepo: 'Add repository',
			scanNeedRepo: 'Enter a GitHub repository (owner/repo).',
			scanSave: 'Save to My plugins',
			scanSaving: 'Saving…',
			scanSaved: 'Saved. Refreshing…',
			scanFailed: 'Failed: {message}',
			submitMarket: 'Submit to market',
			updateListing: 'Update market listing',
			submitBusy: 'Submitting…',
			submitDone: 'Submitted — PR pending review',
			marketPending: 'market PR #{n}',
			marketMerged: 'PR merged · catalog rebuild pending',
			marketClosed: 'submission closed',
			replyCount: '{n} replies',
			lastCommit: 'last commit {when}',
			agoNow: 'just now',
			agoMin: '{n} min ago',
			agoHour: '{n} h ago',
			agoDay: '{n} d ago',
			kindGit: 'git pin',
			kindNpm: 'npm',
			kindLocal: 'local',
			sectionAdded: 'Added in the last {days} days',
			chartWeek: 'Week',
			chartMonth: 'Month',
			chartYear: 'Year',
			chartHint: 'New listings · {n}-day window',
			chartTitle: 'Listing trend',
			chartPeriods: 'Chart period',
			chartTableToggle: 'Show data table',
			chartTableCaption: 'New listings by {period}, {n} periods',
			chartColPeriod: 'Period',
			chartColCount: 'New listings',
			sectionStars: 'Top by stars',
			sectionDownloads: 'Top by downloads',
			emptyMine: 'No own plugins or local projects yet. Use "Scan workspace" above to pick a folder, confirm candidates, and optionally link GitHub repositories.',
			emptyInstalled: 'This profile has no third-party plugins.',
			emptyTrend: 'Catalog unavailable — check network or the market cache.',
			footerToken: 'No GitHub token: 60 requests/hour. With one: 5000.',
			footerTokenOk: 'GitHub token active.',
			catalogLine: '{n} plugins in catalog · source {src}',
			techDetails: 'Technical details',
			stale: 'Showing the previous cached report',
			writeBusy: 'Submitting {name}. Other submission controls are temporarily disabled.',
			writeLocked: 'Submitting {name}; other submissions are unavailable until it finishes.',
			unknownTitle: 'Submission outcome not confirmed',
			unknownBody: 'The request for {name} was interrupted before a result arrived and may already have reached the server. Refresh to check the status; within the roughly 9-minute idempotency window you can also retry with the same key without creating a second submission. Once the window has passed, only refresh/check is allowed.',
			unknownInProgress: 'A submission for {name} is already in progress. Wait about {n} seconds, then refresh to check the result.',
			unknownExpired: 'The idempotency retry window has expired, so the old request cannot be retried directly. Refresh first to see whether a pending submission exists; if none appears, discard this request and start a new one.',
			unknownRetry: 'Retry this submission',
			unknownRefresh: 'Refresh status',
			unknownDrop: 'Discard this request',
			reconcilePending: 'Found a market submission for {name} (PR #{n}, pending review). No retry is needed; the old unconfirmed state has been cleared.',
			reconcileMerged: 'Found a merged market submission for {name}. No retry is needed; the old unconfirmed state has been cleared.',
			reconcileClosed: 'Found a closed market submission for {name}. The old unconfirmed state has been cleared; confirm again if you want to submit anew.',
			retryAfterSeconds: 'Suggested retry after {n} seconds.',
			confirmTitle: 'Submit to the market?',
			confirmName: 'Plugin: {name}',
			confirmCreate: 'This adds a new listing to the awesome-dsh-plugin catalog and opens a pull request from your GitHub account.',
			confirmUpdate: 'This updates the existing awesome-dsh-plugin listing (description, icon, and similar fields) and opens a pull request from your GitHub account.',
			confirmMarket: 'A market maintainer must review it after submission.',
			cancel: 'Cancel',
			confirmSubmit: 'Submit',
		};

		// code -> [zh title, zh hint, en title, en hint, zh publish hint?, en publish hint?]
		const ERR = {
			bad_request: ['请求无效', '这次请求没有被插件雷达接受。请刷新页面后重试。', 'Invalid request', 'Radar could not accept this request. Refresh the page and try again.', '这次投稿请求没有被接受，可以重新发起投稿。', 'The submission request was not accepted; you can start it again.'],
			not_found: ['未找到插件', '该插件可能已不在当前 profile 中。刷新后再试。', 'Plugin not found', 'The plugin may no longer be in this profile. Refresh and try again.', '该插件可能已不在当前 profile 中，刷新后再试。', 'The plugin may no longer be in this profile. Refresh and try again.'],
			publish_invalid: ['暂时无法投稿', '补全插件的市场描述（dsh.market.en）或本地目录后，再从插件卡片重试。', 'Submission not possible yet', 'Add a market description (dsh.market.en) or fix the local plugin folder, then try submitting again from its card.', '补全插件的市场描述或本地目录后，可以重新投稿。', 'Add the market description or fix the local plugin folder, then submit again.'],
			publish_in_progress: ['已有投稿正在进行', '请等待当前投稿结束，再刷新查看结果。', 'A submission is already in progress', 'Wait for the current submission to finish, then refresh to see the result.', '该插件已有投稿正在进行，请稍后刷新查看结果。', 'This plugin already has a submission in progress; refresh later to see the result.'],
			idempotency_conflict: ['投稿请求冲突', '这次请求的幂等键属于另一份投稿。请刷新页面后重新发起投稿。', 'Submission conflict', 'This request conflicts with the idempotency key of another submission. Refresh the page, then start the submission again.', '这次请求的幂等键属于另一份投稿，请重新发起投稿。', 'The idempotency key belongs to another submission. Start it again.'],
			publish_failed: ['投稿失败', '发布脚本没有完成。根据技术详情修正后，可以重新投稿。', 'Submission failed', 'The release script did not finish. Fix the cause shown in the details, then submit again.', '发布脚本没有完成。根据技术详情修正后，可以重新投稿。', 'The release script did not finish. Fix the cause shown in the details, then submit again.'],
			timeout: ['请求超时', '服务没有及时响应。已有内容已保留，可稍后刷新重试。', 'Request timed out', 'The service did not answer in time. Existing content is kept; refresh to try again later.', '投稿请求超时，结果尚未确认。请重试这次投稿或刷新查看状态。', 'The submission timed out before a result arrived. Retry this submission or refresh the status.'],
			rate_limited: ['GitHub 请求受限', '已触发请求频率限制。请等待一段时间再刷新；配置 GitHub Token 可提高限额。', 'GitHub rate limit reached', 'Requests are temporarily limited. Wait a while before refreshing; a GitHub token raises the limit.', 'GitHub 请求受限，请稍后重新投稿；配置 GitHub Token 可提高限额。', 'GitHub is rate-limiting requests. Submit again later; a GitHub token raises the limit.'],
			unauthorized: ['GitHub 未授权', '检查 GitHub Token 是否有效、是否有目标仓库的权限，然后刷新重试。', 'GitHub authorization failed', 'Check that the GitHub token is valid and can access the target repository, then refresh to retry.', '检查 GitHub Token 是否有效、是否有目标仓库的权限，然后重新投稿。', 'Check that the GitHub token is valid and can access the target repository, then submit again.'],
			upstream_unavailable: ['上游服务暂时不可用', 'GitHub 或 npm 暂时没有正常响应。稍后刷新再试。', 'Upstream service unavailable', 'GitHub or npm did not respond normally. Refresh again later.', 'GitHub 或 npm 暂时没有正常响应，请稍后重新投稿。', 'GitHub or npm did not respond normally. Submit again later.'],
			network: ['网络连接失败', '无法连接到插件雷达路由。检查网络后刷新重试。', 'Network connection failed', 'Could not reach the radar route. Check your connection, then refresh to retry.', '网络中断，投稿结果尚未确认。请重试这次投稿或刷新查看状态。', 'The network dropped before a result arrived. Retry this submission or refresh the status.'],
			internal: ['插件雷达内部错误', '刷新重试；若持续出现，请查看技术详情并反馈给插件作者。', 'Plugin Radar internal error', 'Refresh to retry. If it keeps happening, check the technical details and report them to the plugin author.', '插件雷达内部出错，可以重新投稿；若持续出现，请查看技术详情。', 'Radar hit an internal error. You can submit again; if it persists, check the technical details.'],
			bad_response: ['响应无法解析', '路由返回了意外的内容。刷新重试；若持续出现，检查插件安装是否完整。', 'Unexpected response', 'The route returned something Radar could not read. Refresh to retry; if it persists, check that the plugin is installed completely.', '路由返回了意外内容，投稿结果尚未确认。请重试这次投稿或刷新查看状态。', 'The route returned an unexpected response. Retry this submission or refresh the status.'],
			route_missing: ['插件雷达路由未就绪', '本地 HTTP 路由没有注册（404）。确认插件已启用且安装完整；刚更新过插件的话，重启 DSH 后再试。', 'Radar route is not ready', 'The local HTTP route is not registered (404). Check that the plugin is enabled and installed completely; if you just updated it, restart DSH and try again.', '本地 HTTP 路由没有注册，投稿没有开始。确认插件已启用且安装完整后再试。', 'The local HTTP route is not registered, so nothing was submitted. Check that the plugin is enabled and installed completely, then try again.'],
			unknown: ['请求失败', '刷新重试；若持续出现，请查看技术详情。', 'Request failed', 'Refresh to retry. If it keeps happening, check the technical details.', '投稿没有完成。请刷新查看状态后再决定是否重试。', 'The submission did not finish. Refresh the status before deciding whether to retry.'],
		};
		for (const [code, row] of Object.entries(ERR)) {
			zh[`err_${code}_title`] = row[0];
			zh[`err_${code}_hint`] = row[1];
			en[`err_${code}_title`] = row[2];
			en[`err_${code}_hint`] = row[3];
			zh[`pub_${code}_hint`] = row[4] || row[1];
			en[`pub_${code}_hint`] = row[5] || row[3];
		}

		const C = {
			text: 'var(--dsw-alias-label-primary)',
			dim: 'var(--dsw-alias-label-secondary)',
			faint: 'var(--dsw-alias-label-secondary)',
			line: 'var(--dsw-alias-border-l2)',
			lineSoft: 'var(--dsw-alias-border-l1)',
			card: 'var(--dsw-alias-bg-layer-1)',
			cardHi: 'var(--dsw-alias-bg-layer-2)',
			ok: 'var(--dsw-alias-state-success-primary)',
			warn: 'var(--dsw-alias-state-warn-primary)',
			err: 'var(--dsw-alias-state-error-primary)',
			link: 'var(--dsw-alias-brand-primary)',
		};

		// Size roles follow the host font size: body text inherits, small labels get
		// a 12px floor, headings scale with em. No critical text below 12px.
		const FS = {
			title: '1.35em',
			heading: '1.08em',
			kpi: '1.7em',
			small: 'max(0.86em, 12px)',
			tiny: 'max(0.78em, 12px)',
		};

		const CSS = [
			'.pr-root{font-size:inherit;line-height:1.55;container-type:inline-size;overflow-wrap:anywhere;}',
			'.pr-root *,.pr-root *::before,.pr-root *::after{box-sizing:border-box;}',
			'.pr-inner{max-width:1080px;margin:0 auto;padding:20px 24px 48px;}',
			'@container (max-width:560px){.pr-inner{padding:14px 12px 36px;}}',
			'.pr-header{display:flex;align-items:flex-start;justify-content:space-between;gap:10px 14px;flex-wrap:wrap;margin-bottom:14px;}',
			'.pr-header-main{flex:1 1 180px;min-width:0;}',
			'.pr-header-actions{display:flex;align-items:center;gap:8px;flex-wrap:wrap;min-width:0;}',
			'.pr-kpi{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(128px,100%),1fr));gap:10px;margin-bottom:14px;align-items:stretch;}',
			'.pr-tablist{display:flex;flex-wrap:wrap;gap:6px;margin-bottom:10px;}',
			'.pr-tab{background:transparent;border-color:transparent;color:var(--dsw-alias-label-secondary);}',
			'.pr-tab:hover:not(:disabled){background:var(--dsw-alias-bg-layer-2);}',
			'.pr-tab[aria-selected="true"]{background:var(--dsw-alias-bg-layer-2);border-color:var(--dsw-alias-border-l2);color:var(--dsw-alias-label-primary);font-weight:600;}',
			'.pr-btn{cursor:pointer;border-radius:8px;min-height:28px;padding:5px 12px;font:inherit;font-size:max(0.86em,12px);line-height:1.4;border:1px solid var(--dsw-alias-border-l2);background:transparent;color:var(--dsw-alias-label-primary);}',
			'.pr-btn:hover:not(:disabled){background:var(--dsw-alias-bg-layer-2);}',
			'.pr-btn:active:not(:disabled){background:var(--dsw-alias-bg-layer-2);transform:translateY(1px);}',
			'.pr-btn:focus-visible{outline-offset:2px;}',
			'.pr-btn:disabled{cursor:not-allowed;opacity:.6;}',
			'.pr-btn[aria-busy="true"]{cursor:progress;}',
			'.pr-btn-primary{background:var(--dsw-alias-brand-primary);border-color:var(--dsw-alias-brand-primary);color:var(--dsw-alias-bg-base);font-weight:600;}',
			'.pr-btn-primary:hover:not(:disabled){background:var(--dsw-alias-brand-primary);filter:brightness(1.08);}',
			'.pr-btn-primary:active:not(:disabled){background:var(--dsw-alias-brand-primary);filter:brightness(.92);}',
			'.pr-btn-primary:disabled{background:var(--dsw-alias-bg-layer-2);border-color:var(--dsw-alias-border-l2);color:var(--dsw-alias-label-secondary);opacity:1;cursor:not-allowed;}',
			'.pr-btn-danger{border-color:var(--dsw-alias-state-error-primary);}',
			'.pr-btn-danger:hover:not(:disabled){background:var(--dsw-alias-bg-layer-2);}',
			'.pr-btn-ghost{border-color:transparent;background:transparent;padding:2px 0;min-height:28px;}',
			'.pr-btn-ghost:hover:not(:disabled){background:transparent;text-decoration:underline;}',
			'.pr-btn-ghost:active:not(:disabled){background:transparent;transform:none;}',
			'.pr-input{box-sizing:border-box;width:100%;min-height:28px;padding:5px 8px;font:inherit;font-size:max(0.86em,12px);line-height:1.4;border-radius:8px;border:1px solid var(--dsw-alias-border-l2);background:var(--dsw-alias-bg-layer-1);color:var(--dsw-alias-label-primary);}',
			'.pr-input:focus-visible{outline-offset:2px;}',
			'.pr-scan-item{display:flex;flex-direction:column;gap:6px;padding:8px 0;border-top:1px solid var(--dsw-alias-border-l1);}',
			'.pr-scan-row{display:flex;align-items:center;gap:8px;flex-wrap:wrap;min-width:0;}',
			'.pr-overlay{position:fixed;inset:0;z-index:1000;display:flex;align-items:center;justify-content:center;padding:16px;background:rgba(0,0,0,.48);}',
			'.pr-dialog{width:min(440px,100%);max-height:calc(100vh - 32px);overflow:auto;background:var(--dsw-alias-bg-layer-1);border:1px solid var(--dsw-alias-border-l2);border-radius:12px;padding:16px 18px;box-shadow:0 12px 40px rgba(0,0,0,.35);color:var(--dsw-alias-label-primary);}',
		].join('\n');

		const page = {
			height: '100%',
			overflowY: 'auto',
			background: 'var(--dsw-alias-bg-base)',
			color: C.text,
		};
		const card = {
			background: C.card,
			border: `1px solid ${C.line}`,
			borderRadius: 10,
			padding: '12px 14px',
			marginBottom: 10,
			minWidth: 0,
			overflowWrap: 'anywhere',
		};
		const row = (extra) => ({ display: 'flex', alignItems: 'center', gap: 8, ...extra });
		const chip = (tone) => ({
			display: 'inline-flex',
			alignItems: 'center',
			gap: 4,
			padding: '1px 8px',
			borderRadius: 999,
			fontSize: FS.tiny,
			lineHeight: 1.45,
			border: `1px solid ${tone === 'warn' ? C.warn : tone === 'ok' ? C.ok : tone === 'err' ? C.err : C.line}`,
			color: C.text,
			whiteSpace: 'nowrap',
			maxWidth: '100%',
		});
		const link = { color: C.link, textDecoration: 'underline', textUnderlineOffset: 2, overflowWrap: 'anywhere' };
		const srOnly = { position: 'absolute', width: 1, height: 1, padding: 0, margin: -1, overflow: 'hidden', clip: 'rect(0 0 0 0)', whiteSpace: 'nowrap', border: 0 };
		const thStyle = { textAlign: 'left', padding: '4px 6px', borderBottom: `1px solid ${C.line}`, fontWeight: 600, color: C.text };
		const tdStyle = { padding: '4px 6px', borderBottom: `1px solid ${C.lineSoft}`, color: C.text };
		const num = (value) => (typeof value === 'number' && Number.isFinite(value) ? value.toLocaleString() : '—');

		/* ------------------------------------------------------- request layer */

		function makeError(code, message, extra = {}) {
			const known = Object.prototype.hasOwnProperty.call(ERR, code) ? code : 'unknown';
			const error = new Error(message || known);
			error.radar = true;
			error.code = known;
			error.retryable = extra.retryable === true;
			error.retryAfter = typeof extra.retryAfter === 'number' && Number.isFinite(extra.retryAfter) && extra.retryAfter > 0 ? extra.retryAfter : null;
			error.status = Number(extra.status) || 0;
			error.detail = extra.detail === undefined ? String(message || '') : String(extra.detail);
			return error;
		}

		function isRadarError(error) {
			return Boolean(error && error.radar === true);
		}

		function statusToCode(status) {
			if (status === 400) return 'bad_request';
			if (status === 401 || status === 403) return 'unauthorized';
			if (status === 404) return 'not_found';
			if (status === 409) return 'publish_in_progress';
			if (status === 422) return 'publish_invalid';
			if (status === 429) return 'rate_limited';
			if (status === 500) return 'internal';
			if (status > 500) return 'upstream_unavailable';
			return 'unknown';
		}

		function errorFromBody(response, data, text) {
			const status = Number(response.status) || 0;
			const body = data && typeof data === 'object' ? data : null;
			const structured = body && typeof body.code === 'string' && Object.prototype.hasOwnProperty.call(ERR, body.code);
			const code = structured ? body.code : status === 404 ? 'route_missing' : statusToCode(status);
			let retryAfter = body && Number(body.retryAfter) > 0 ? Number(body.retryAfter) : null;
			if (!retryAfter) {
				const header = Number(response.headers && response.headers.get && response.headers.get('retry-after'));
				if (Number.isFinite(header) && header > 0) retryAfter = header;
			}
			const detail = body ? (body.message || body.error || text) : text || `HTTP ${status}`;
			return makeError(code, detail, {
				status,
				detail: String(detail).slice(0, 600),
				retryable: body && typeof body.retryable === 'boolean' ? body.retryable : false,
				retryAfter,
			});
		}

		/** One fetch with an AbortController and a timeout that also covers the body read. */
		function createRequest(path, init, timeoutMs) {
			const controller = new AbortController();
			let timedOut = false;
			const timer = setTimeout(() => {
				timedOut = true;
				try { controller.abort(); } catch {}
			}, timeoutMs);
			const promise = (async () => {
				try {
					const response = await fetch(path, { ...init, signal: controller.signal });
					const text = await response.text();
					let data = null;
					let badJson = false;
					if (text) {
						try { data = JSON.parse(text); } catch { badJson = true; }
					}
					if (!response.ok) throw errorFromBody(response, badJson ? null : data, text);
					if (badJson || !data || typeof data !== 'object') {
						throw makeError('bad_response', `HTTP ${response.status}`, { status: response.status, detail: String(text || '').slice(0, 400), retryable: true });
					}
					if (data.ok === false) throw errorFromBody(response, data, text);
					return data;
				} catch (error) {
					if (isRadarError(error)) throw error;
					if (timedOut) throw makeError('timeout', 'Request timed out', { retryable: true });
					if (controller.signal.aborted) throw makeError('aborted', 'Request aborted');
					if (error && (error.name === 'TypeError' || /network|fetch failed|load failed/i.test(String(error.message || '')))) {
						throw makeError('network', String((error && error.message) || error), { retryable: true, detail: String((error && error.message) || error) });
					}
					throw makeError('internal', String((error && error.message) || error), { detail: String((error && error.message) || error) });
				} finally {
					clearTimeout(timer);
				}
			})();
			return { promise, abort: () => { try { controller.abort(); } catch {} } };
		}

		function isOutcomeUnknown(error) {
			const code = error && error.code;
			// These are explicit answers from the route: nothing was started (or the
			// release script finished with a failure). Anything else may have run.
			return !['bad_request', 'not_found', 'route_missing', 'publish_invalid', 'publish_failed', 'unauthorized', 'rate_limited', 'idempotency_conflict'].includes(code);
		}

		function newIdempotencyKey(name) {
			const random = typeof crypto !== 'undefined' && crypto && typeof crypto.randomUUID === 'function'
				? crypto.randomUUID()
				: `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`;
			// Random segment first: a very long plugin name can no longer push the
			// uniquifying part past the server's 200-character key limit.
			return `radar:${random}:${name}`.slice(0, 200);
		}

		function retryWindowOpen(attempt) {
			if (!attempt || typeof attempt.key !== 'string' || !attempt.key) return false;
			if (typeof attempt.at !== 'number' || !Number.isFinite(attempt.at)) return false;
			const age = Date.now() - attempt.at;
			return age >= 0 && age < IDEMPOTENCY_RETRY_WINDOW_MS;
		}

		function readStoredAttempts() {
			try {
				if (typeof sessionStorage === 'undefined') return {};
				const raw = sessionStorage.getItem(PENDING_KEY);
				const parsed = raw ? JSON.parse(raw) : null;
				if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
				const clean = {};
				for (const [name, entry] of Object.entries(parsed)) {
					if (entry && typeof entry.key === 'string' && entry.key) {
						clean[name] = {
							key: entry.key,
							code: typeof entry.code === 'string' ? entry.code : 'unknown',
							// Entries written before timestamps existed get at=0 and are treated as
							// expired: only check-then-decide paths are allowed for them.
							at: typeof entry.at === 'number' && Number.isFinite(entry.at) ? entry.at : 0,
						};
					}
				}
				return clean;
			} catch {
				return {};
			}
		}

		function saveStoredAttempts(attempts) {
			try {
				if (typeof sessionStorage === 'undefined') return;
				const names = Object.keys(attempts);
				if (!names.length) {
					sessionStorage.removeItem(PENDING_KEY);
					return;
				}
				const clean = {};
				for (const name of names) clean[name] = { key: attempts[name].key, code: attempts[name].code || 'unknown', at: attempts[name].at || 0 };
				sessionStorage.setItem(PENDING_KEY, JSON.stringify(clean));
			} catch {
				// Storage may be unavailable (private mode); the in-memory key still works.
			}
		}

		function errorCopy(t, code, context) {
			const known = Object.prototype.hasOwnProperty.call(ERR, code) ? code : 'unknown';
			const hintKey = context === 'publish' ? `pub_${known}_hint` : `err_${known}_hint`;
			return { title: t(`err_${known}_title`), hint: t(hintKey) };
		}

		function fmtTime(value, t) {
			if (!value) return '—';
			const date = new Date(value);
			if (Number.isNaN(date.getTime())) return '—';
			const diff = Date.now() - date.getTime();
			if (diff < 60e3) return t('agoNow');
			if (diff < 3600e3) return t('agoMin', { n: Math.round(diff / 60e3) });
			if (diff < 86400e3) return t('agoHour', { n: Math.round(diff / 3600e3) });
			if (diff < 30 * 86400e3) return t('agoDay', { n: Math.round(diff / 86400e3) });
			return date.toISOString().slice(0, 10);
		}

		function Details({ t, lines }) {
			const text = lines.filter(Boolean).join('\n');
			if (!text) return null;
			return h(
				'details',
				{ style: { marginTop: 6 } },
				h('summary', { style: { cursor: 'pointer', color: C.dim, fontSize: FS.small } }, t('techDetails')),
				h(
					'pre',
					{ style: { margin: '6px 0 0', padding: '8px 10px', background: C.cardHi, border: `1px solid ${C.lineSoft}`, borderRadius: 8, whiteSpace: 'pre-wrap', overflowWrap: 'anywhere', fontSize: FS.small, color: C.dim, maxHeight: 200, overflowY: 'auto' } },
					text,
				),
			);
		}

		function ErrorBody({ t, error, context }) {
			const copy = errorCopy(t, error.code, context);
			return [
				h(
					'div',
					{ key: 'head', style: row({ gap: 6, alignItems: 'baseline', flexWrap: 'wrap' }) },
					h('span', { 'aria-hidden': 'true', style: { color: C.err, fontWeight: 700 } }, '!'),
					h('strong', { style: { color: C.text, fontSize: FS.heading } }, copy.title),
				),
				h('div', { key: 'hint', style: { color: C.text, fontSize: FS.small, marginTop: 3, overflowWrap: 'anywhere' } }, copy.hint),
				error.retryAfter
					? h('div', { key: 'retry', style: { color: C.dim, fontSize: FS.small, marginTop: 2 } }, t('retryAfterSeconds', { n: error.retryAfter }))
					: null,
				h(Details, { key: 'detail', t, lines: [error.status ? `HTTP ${error.status}` : null, error.code ? `code: ${error.code}` : null, error.detail] }),
			];
		}

		/* ------------------------------------------------------------ sections */

		function Chip({ children, tone }) {
			return h('span', { style: chip(tone) }, children);
		}

		function Ext({ href, children }) {
			if (!href) return null;
			return h('a', { href, target: '_blank', rel: 'noreferrer', style: link }, children);
		}

		function Kpi({ label, value, tone }) {
			const border = tone === 'warn' ? C.warn : tone === 'ok' ? C.ok : tone === 'err' ? C.err : undefined;
			return h(
				'div',
				{ style: { ...card, marginBottom: 0, padding: '10px 12px', ...(border ? { borderColor: border } : {}) } },
				h('div', { style: { fontSize: FS.kpi, fontWeight: 600, color: C.text, lineHeight: 1.25 } }, value),
				h('div', { style: { fontSize: FS.small, color: C.dim, marginTop: 2 } }, label),
			);
		}

		function CommentLine({ item, t }) {
			const meta = [`@${item.author}`, fmtTime(item.at, t)];
			if (item.replies) meta.push(t('replyCount', { n: item.replies }));
			return h(
				'div',
				{ style: { marginTop: 6, paddingLeft: 8, borderLeft: `2px solid ${C.lineSoft}` } },
				h(
					'div',
					{ style: { fontSize: FS.tiny, color: C.dim } },
					h('span', null, meta[0]),
					` · ${meta.slice(1).join(' · ')}`,
				),
				h('div', { style: { color: C.text, fontSize: FS.small, overflowWrap: 'anywhere' } }, item.body || ''),
			);
		}

		function MineCard({ entry, t, onAsk, publishingName }) {
			const comments = entry.comments;
			const submission = entry.submission || {};
			const isPublishing = publishingName === entry.name;
			const lockedByOther = Boolean(publishingName) && !isPublishing;
			// 已收录的条目也能重投：脚本会就地改原来的 yml（改描述 / 换图标 / 仓库改名后同步地址）
			const canPush = entry.pushable === true && (entry.inCatalog === false || Boolean(entry.market && entry.market.en));
			return h(
				'div',
				{ style: card },
				h(
					'div',
					{ style: row({ justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: 8 }) },
					h(
						'div',
						{ style: { minWidth: 0, flex: '1 1 200px' } },
						h(
							'div',
							{ style: row({ gap: 8, flexWrap: 'wrap' }) },
							entry.url ? h(Ext, { href: entry.url }, h('strong', { style: { fontSize: FS.heading } }, entry.name)) : h('strong', { style: { fontSize: FS.heading } }, entry.name),
							entry.version ? h(Chip, null, `v${entry.version}`) : null,
							entry.local ? h(Chip, { tone: 'warn' }, t('localChip')) : null,
							entry.project ? h(Chip, null, t('projectChip')) : null,
							entry.installed === false ? h(Chip, null, t('notInstalledChip')) : null,
							entry.repo && entry.inCatalog === false && entry.installed !== false && !entry.project ? h(Chip, { tone: 'warn' }, t('notListed')) : null,
							submission.state === 'pending' ? h(Chip, { tone: 'warn' }, t('marketPending', { n: submission.pr || '?' })) : null,
							submission.state === 'merged' ? h(Chip, { tone: 'ok' }, t('marketMerged')) : null,
							submission.state === 'closed' ? h(Chip, { tone: 'err' }, t('marketClosed')) : null,
							entry.latest && entry.latest !== entry.version ? h(Chip, { tone: 'warn' }, `npm ${entry.latest}`) : null,
						),
						entry.description
							? h('div', { style: { color: C.dim, fontSize: FS.small, marginTop: 2, overflowWrap: 'anywhere' } }, entry.description)
							: entry.note
								? h('div', { style: { color: C.dim, fontSize: FS.small, marginTop: 2, overflowWrap: 'anywhere' } }, entry.note)
								: null,
					),
					h(
						'div',
						{ style: row({ gap: 6, flexWrap: 'wrap', minWidth: 0 }) },
						h(Chip, null, `★ ${num(entry.stars)}`),
						h(Chip, { tone: entry.openIssues > 0 ? 'warn' : undefined }, t('issuesChip', { n: num(entry.openIssues) })),
						h(Chip, null, t('dlChip', { n: num(entry.downloads) })),
					),
				),
				h(
					'div',
					{ style: row({ gap: 14, marginTop: 8, flexWrap: 'wrap', fontSize: FS.small, color: C.dim }) },
					entry.release
						? h(
								'span',
								null,
								`${t('release')} `,
								h(Ext, { href: entry.release.url }, h('span', { style: link }, entry.release.tag)),
								` · ${fmtTime(entry.release.at, t)}`,
							)
						: h('span', { style: { color: C.dim } }, `${t('release')} —`),
					entry.pushedAt ? h('span', { style: { color: C.dim } }, t('lastCommit', { when: fmtTime(entry.pushedAt, t) })) : null,
					entry.catalog && entry.catalog.page ? h(Ext, { href: entry.catalog.page }, t('openMarket')) : null,
					canPush
						? h(
								'button',
								{
									type: 'button',
									className: 'pr-btn',
									disabled: Boolean(publishingName),
									'aria-busy': isPublishing ? 'true' : 'false',
									title: lockedByOther ? t('writeLocked', { name: publishingName }) : undefined,
									onClick: (event) => onAsk(entry, event && event.currentTarget),
								},
								isPublishing
									? t('submitBusy')
									: entry.inCatalog
										? t('updateListing')
										: t('submitMarket'),
							)
						: null,
				),
				comments
					? h(
							'div',
							{ style: { marginTop: 8 } },
							h(
								'div',
								{ style: row({ gap: 8, flexWrap: 'wrap' }) },
								h('span', { style: { fontSize: FS.small, color: C.dim } }, `${t('comments')} ${num(comments.count)}`),
								entry.newComments > 0 ? h(Chip, { tone: 'warn' }, t('newComments', { n: entry.newComments })) : null,
								comments.exists
									? h(Ext, { href: comments.url }, t('viewAll'))
									: h(Ext, { href: (entry.catalog && entry.catalog.page) || entry.url }, t('noDiscussion')),
							),
							(comments.latest || []).slice(0, 2).map((item, i) => h(CommentLine, { key: i, item, t })),
						)
					: null,
			);
		}

		function InstalledRow({ item, t }) {
			const tone = item.updatable === true ? 'warn' : item.updatable === false ? 'ok' : undefined;
			const status = item.updatable === true ? t('updatable') : item.updatable === false ? t('upToDate') : t('unknown');
			const target = item.latest || (item.headSha ? item.headSha.slice(0, 7) : '?');
			return h(
				'div',
				{ style: { ...card, marginBottom: 8, padding: '10px 12px' } },
				h(
					'div',
					{ style: row({ justifyContent: 'space-between', flexWrap: 'wrap', gap: 6 }) },
					h(
						'div',
						{ style: row({ gap: 8, minWidth: 0, flexWrap: 'wrap', flex: '1 1 160px' }) },
						item.url ? h(Ext, { href: item.url }, h('strong', null, item.name)) : h('strong', null, item.name),
						h(Chip, null, item.kind === 'git' ? t('kindGit') : item.kind === 'npm' ? t('kindNpm') : t('kindLocal')),
						item.enabled ? null : h(Chip, { tone: 'err' }, t('disabled')),
					),
					h(Chip, { tone }, status),
				),
				h(
					'div',
					{ style: row({ gap: 12, marginTop: 4, fontSize: FS.small, color: C.dim, flexWrap: 'wrap' }) },
					h('span', null, `${item.version || '?'} → ${target}`),
					item.downloads !== null && item.downloads !== undefined ? h('span', { style: { color: C.dim } }, t('dlChip', { n: num(item.downloads) })) : null,
					item.note ? h('span', { style: { color: C.dim, overflowWrap: 'anywhere' } }, item.note) : null,
				),
			);
		}

		function TrendList({ items, t, showDownloads }) {
			if (!items || !items.length) return h('div', { style: { color: C.dim, padding: '8px 2px', fontSize: FS.small } }, t('emptyTrend'));
			return h(
				'div',
				null,
				items.map((item, i) =>
					h(
						'div',
						{ key: `${item.repo}-${i}`, style: { ...card, marginBottom: 6, padding: '8px 12px' } },
						h(
							'div',
							{ style: row({ justifyContent: 'space-between', gap: 10, flexWrap: 'wrap' }) },
							h(
								'div',
								{ style: row({ gap: 8, minWidth: 0, flex: '1 1 180px', flexWrap: 'wrap' }) },
								h('span', { style: { color: C.dim, fontSize: FS.tiny, minWidth: 18 } }, String(i + 1)),
								h(Ext, { href: item.page || item.url }, h('span', { style: { color: C.text, fontWeight: 500, overflowWrap: 'anywhere' } }, item.repo || item.name)),
								item.summary
									? h(
											'span',
											{ style: { color: C.dim, fontSize: FS.small, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', minWidth: 0, flex: '1 1 120px' } },
											item.summary,
										)
									: null,
							),
							h(
								'div',
								{ style: row({ gap: 6, flexWrap: 'wrap', minWidth: 0 }) },
								showDownloads ? h(Chip, null, `↓ ${num(item.downloads)}`) : null,
								h(Chip, null, `★ ${num(item.stars)}`),
								item.added ? h('span', { style: { fontSize: FS.tiny, color: C.dim } }, item.added) : null,
							),
						),
					),
				),
			);
		}

		// 上架节奏图：柱高按本维度最大值归一。图是装饰性概览，等价数据在下方表格里（含零值）。
		function TrendChart({ series, t }) {
			const scopes = ['week', 'month', 'year'];
			const [scope, setScope] = React.useState('week');
			const rows = (series && series[scope]) || [];
			const max = Math.max(1, ...rows.map((item) => item.count || 0));
			const scopeLabel = scope === 'week' ? t('chartWeek') : scope === 'month' ? t('chartMonth') : t('chartYear');
			if (!rows.length) return h('div', { style: { color: C.dim, fontSize: FS.small, padding: '8px 2px' } }, t('emptyTrend'));
			return h(
				'div',
				{ role: 'group', 'aria-label': t('chartTitle'), style: { ...card, marginTop: 6 } },
				h(
					'div',
					{ style: row({ gap: 6, marginBottom: 10, flexWrap: 'wrap' }) },
					h(
						'div',
						{ role: 'group', 'aria-label': t('chartPeriods'), style: row({ gap: 6, flexWrap: 'wrap' }) },
						scopes.map((name) =>
							h(
								'button',
								{
									key: name,
									type: 'button',
									className: 'pr-btn',
									'aria-pressed': scope === name ? 'true' : 'false',
									onClick: () => setScope(name),
								},
								t(name === 'week' ? 'chartWeek' : name === 'month' ? 'chartMonth' : 'chartYear'),
							),
						),
					),
					h('span', { style: { fontSize: FS.small, color: C.dim, marginLeft: 4 } }, t('chartHint', { n: series?.retentionDays || 365 })),
				),
				h(
					'div',
					// The plot scrolls inside the card instead of squeezing labels when the host
					// font is large or the panel is narrow. The table below is the canonical readout.
					{ style: { overflowX: 'auto', overflowY: 'hidden', margin: '0 -2px', padding: '0 2px' } },
					h(
						'div',
						{ style: { minWidth: 420 } },
						h(
							'div',
							{ 'aria-hidden': 'true', style: { ...row({ alignItems: 'flex-end', gap: 4, height: 112, paddingTop: 4 }) } },
							rows.map((item, i) =>
								h(
									'div',
									{ key: `${scope}-bar-${i}`, style: { flex: '1 1 0', minWidth: 0, ...row({ flexDirection: 'column', justifyContent: 'flex-end', gap: 3 }) } },
									h('span', { style: { fontSize: FS.tiny, color: C.dim, lineHeight: 1.1, whiteSpace: 'nowrap' } }, String(item.count ?? 0)),
									h('div', {
										style: {
											width: '100%',
											height: `${Math.max(2, Math.round(((item.count || 0) / max) * 74))}px`,
											background: 'var(--dsw-alias-brand-primary)',
											borderRadius: 3,
											opacity: item.count ? 0.85 : 0.25,
										},
									}),
								),
							),
						),
						h(
							'div',
							{ 'aria-hidden': 'true', style: row({ gap: 4, marginTop: 4, alignItems: 'flex-start' }) },
							rows.map((item, i) =>
								h('span', { key: `${scope}-label-${i}`, style: { flex: '1 1 0', minWidth: 0, fontSize: FS.tiny, color: C.dim, textAlign: 'center', overflowWrap: 'anywhere', wordBreak: 'break-word', lineHeight: 1.2 } }, item.label),
							),
						),
					),
				),
				h(
					'details',
					{ style: { marginTop: 10, fontSize: FS.small, color: C.dim } },
					h('summary', { style: { cursor: 'pointer', minHeight: 24, display: 'flex', alignItems: 'center' } }, t('chartTableToggle')),
					h(
						'div',
						{ style: { overflowX: 'auto', marginTop: 6 } },
						h(
							'table',
							{ style: { width: '100%', borderCollapse: 'collapse', fontSize: FS.small, color: C.text } },
							h('caption', { style: { textAlign: 'left', color: C.dim, paddingBottom: 4, fontSize: FS.small } }, t('chartTableCaption', { period: scopeLabel, n: rows.length })),
							h('thead', null, h('tr', null, h('th', { scope: 'col', style: thStyle }, t('chartColPeriod')), h('th', { scope: 'col', style: { ...thStyle, textAlign: 'right' } }, t('chartColCount')))),
							h(
								'tbody',
								null,
								rows.map((item, i) =>
									h(
										'tr',
										{ key: `${scope}-row-${i}` },
										h('th', { scope: 'row', style: { ...tdStyle, fontWeight: 500, textAlign: 'left' } }, item.label),
										h('td', { style: { ...tdStyle, textAlign: 'right', fontVariantNumeric: 'tabular-nums' } }, String(item.count ?? 0)),
									),
								),
							),
						),
					),
				),
			);
		}

		/* --------------------------------------------------------------- panel */

		function ScanPanel({ t, initialRoot, onSaved, onClose }) {
			const [root, setRoot] = React.useState(initialRoot || '');
			const [busy, setBusy] = React.useState(false);
			const [saving, setSaving] = React.useState(false);
			const [error, setError] = React.useState('');
			const [result, setResult] = React.useState(null);
			const [selected, setSelected] = React.useState({});
			const [repos, setRepos] = React.useState({});
			const [directRepo, setDirectRepo] = React.useState('');
			const aliveRef = React.useRef(true);
			const reqRef = React.useRef(null);

			React.useEffect(() => {
				aliveRef.current = true;
				return () => {
					aliveRef.current = false;
					if (reqRef.current) reqRef.current.abort();
				};
			}, []);

			React.useEffect(() => {
				if (!root && initialRoot) setRoot(initialRoot);
			}, [initialRoot, root]);

			const scan = async () => {
				if (busy || saving) return;
				const value = root.trim();
				if (!value) {
					setError(t('scanNeedRoot'));
					return;
				}
				setBusy(true);
				setError('');
				const req = createRequest(
					'/api/plugin-radar/scan',
					{
						method: 'POST',
						credentials: 'same-origin',
						headers: { 'content-type': 'application/json', accept: 'application/json' },
						body: JSON.stringify({ root: value }),
					},
					READ_TIMEOUT_MS,
				);
				reqRef.current = req;
				try {
					const data = await req.promise;
					if (!aliveRef.current) return;
					setResult(data);
					const nextSelected = {};
					const nextRepos = {};
					for (const candidate of data.candidates || []) {
						nextSelected[candidate.name] = !candidate.inMine && !candidate.installed;
						nextRepos[candidate.name] = candidate.repo || '';
					}
					setSelected(nextSelected);
					setRepos(nextRepos);
				} catch (err) {
					if (aliveRef.current && !(err && err.code === 'aborted')) {
						setError(t('scanFailed', { message: (err && (err.detail || err.message)) || String(err) }));
					}
				} finally {
					if (reqRef.current === req) reqRef.current = null;
					if (aliveRef.current) setBusy(false);
				}
			};

			const save = async () => {
				if (busy || saving || !result) return;
				const items = (result.candidates || [])
					.filter((candidate) => selected[candidate.name])
					.map((candidate) => ({ name: candidate.name, dir: candidate.dir, repo: (repos[candidate.name] || '').trim() }));
				if (!items.length) {
					setError(t('scanNeedSelection'));
					return;
				}
				setSaving(true);
				setError('');
				const req = createRequest(
					'/api/plugin-radar/mine',
					{
						method: 'POST',
						credentials: 'same-origin',
						headers: { 'content-type': 'application/json', accept: 'application/json' },
						body: JSON.stringify({ items }),
					},
					READ_TIMEOUT_MS,
				);
				reqRef.current = req;
				try {
					await req.promise;
					if (!aliveRef.current) return;
					setResult((previous) =>
						previous
							? {
									...previous,
									candidates: (previous.candidates || []).map((candidate) =>
										selected[candidate.name]
											? {
													...candidate,
													inMine: true,
													linkedRepo: (repos[candidate.name] || '').trim(),
													repo: (repos[candidate.name] || '').trim() || candidate.detectedRepo || '',
												}
											: candidate,
									),
								}
							: previous,
					);
					if (typeof onSaved === 'function') onSaved();
				} catch (err) {
					if (aliveRef.current && !(err && err.code === 'aborted')) {
						setError(t('scanFailed', { message: (err && (err.detail || err.message)) || String(err) }));
					}
				} finally {
					if (reqRef.current === req) reqRef.current = null;
					if (aliveRef.current) setSaving(false);
				}
			};

			// 工作区里没有的项目（比如 GitHub 上单独的仓库）可以直接按 owner/repo 关联
			const addDirect = async () => {
				if (busy || saving) return;
				const value = directRepo.trim();
				if (!value) {
					setError(t('scanNeedRepo'));
					return;
				}
				setSaving(true);
				setError('');
				const req = createRequest(
					'/api/plugin-radar/mine',
					{
						method: 'POST',
						credentials: 'same-origin',
						headers: { 'content-type': 'application/json', accept: 'application/json' },
						body: JSON.stringify({ items: [{ repo: value }] }),
					},
					READ_TIMEOUT_MS,
				);
				reqRef.current = req;
				try {
					await req.promise;
					if (!aliveRef.current) return;
					setDirectRepo('');
					if (typeof onSaved === 'function') onSaved();
				} catch (err) {
					if (aliveRef.current && !(err && err.code === 'aborted')) {
						setError(t('scanFailed', { message: (err && (err.detail || err.message)) || String(err) }));
					}
				} finally {
					if (reqRef.current === req) reqRef.current = null;
					if (aliveRef.current) setSaving(false);
				}
			};

			const candidates = (result && result.candidates) || [];
			return h(
				'div',
				{ style: { ...card, marginBottom: 10 }, role: 'region', 'aria-label': t('scanTitle') },
				h(
					'div',
					{ style: row({ justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' }) },
					h('strong', { style: { fontSize: FS.heading } }, t('scanTitle')),
					h('button', { type: 'button', className: 'pr-btn pr-btn-ghost', onClick: onClose }, t('scanClose')),
				),
				h('p', { style: { margin: '4px 0 8px', fontSize: FS.small, color: C.dim } }, t('scanHint')),
				h('label', { style: { display: 'block', fontSize: FS.small, color: C.text, marginBottom: 4 } }, t('scanRootLabel')),
				h(
					'div',
					{ style: row({ gap: 8, flexWrap: 'wrap' }) },
					h('input', {
						className: 'pr-input',
						style: { flex: '1 1 260px', width: 'auto' },
						type: 'text',
						value: root,
						placeholder: t('scanRootPlaceholder'),
						'aria-label': t('scanRootLabel'),
						onChange: (event) => setRoot(event.target.value),
						onKeyDown: (event) => {
							if (event.key === 'Enter') scan();
						},
						disabled: busy || saving,
					}),
					h(
						'button',
						{
							type: 'button',
							className: 'pr-btn pr-btn-primary',
							onClick: scan,
							disabled: busy || saving,
							'aria-busy': busy ? 'true' : 'false',
						},
						busy ? t('scanRunning') : t('scanRun'),
					),
				),
				h(
					'div',
					{ style: { marginTop: 10 } },
					h('label', { style: { display: 'block', fontSize: FS.small, color: C.text, marginBottom: 4 } }, t('scanDirectRepoLabel')),
					h(
						'div',
						{ style: row({ gap: 8, flexWrap: 'wrap' }) },
						h('input', {
							className: 'pr-input',
							style: { flex: '1 1 260px', width: 'auto' },
							type: 'text',
							value: directRepo,
							placeholder: t('scanDirectRepoPlaceholder'),
							'aria-label': t('scanDirectRepoLabel'),
							onChange: (event) => setDirectRepo(event.target.value),
							onKeyDown: (event) => {
								if (event.key === 'Enter') addDirect();
							},
							disabled: busy || saving,
						}),
						h(
							'button',
							{
								type: 'button',
								className: 'pr-btn',
								onClick: addDirect,
								disabled: busy || saving,
								'aria-busy': saving ? 'true' : 'false',
							},
							t('scanAddRepo'),
						),
					),
				),
				error ? h('div', { role: 'alert', style: { fontSize: FS.small, color: C.text, marginTop: 6 } }, error) : null,
				result
					? candidates.length
						? h(
								'div',
								{ style: { marginTop: 8 } },
								h('div', { style: { fontSize: FS.small, color: C.dim, marginBottom: 4 } }, result.root),
								candidates.map((candidate) =>
									h(
										'div',
										{ key: candidate.name, className: 'pr-scan-item' },
										h(
											'div',
											{ className: 'pr-scan-row' },
											h(
												'label',
												{ style: { display: 'flex', alignItems: 'center', gap: 6, minWidth: 0 } },
												h('input', {
													type: 'checkbox',
													checked: Boolean(selected[candidate.name]),
													onChange: (event) =>
														setSelected((previous) => ({ ...previous, [candidate.name]: event.target.checked })),
													disabled: saving,
												}),
												h('strong', { style: { fontSize: FS.small } }, candidate.name),
											),
											h(Chip, null, candidate.kind === 'plugin' ? t('scanKindPlugin') : t('scanKindProject')),
											candidate.installed ? h(Chip, null, t('scanInstalled')) : h(Chip, null, t('notInstalledChip')),
											candidate.inMine ? h(Chip, { tone: 'ok' }, t('scanInMine')) : null,
										),
										candidate.description
											? h('div', { style: { fontSize: FS.small, color: C.dim } }, candidate.description)
											: null,
										h('div', { style: { fontSize: FS.tiny, color: C.dim } }, candidate.dir),
										h('label', { style: { display: 'block', fontSize: FS.small, color: C.text } }, t('scanRepoLabel')),
										h('input', {
											className: 'pr-input',
											type: 'text',
											value: repos[candidate.name] || '',
											placeholder: t('scanRepoPlaceholder'),
											'aria-label': `${candidate.name} ${t('scanRepoLabel')}`,
											onChange: (event) =>
												setRepos((previous) => ({ ...previous, [candidate.name]: event.target.value })),
											disabled: saving,
										}),
									),
								),
								h(
									'div',
									{ style: row({ justifyContent: 'flex-end', marginTop: 8 }) },
									h(
										'button',
										{
											type: 'button',
											className: 'pr-btn pr-btn-primary',
											onClick: save,
											disabled: busy || saving,
											'aria-busy': saving ? 'true' : 'false',
										},
										saving ? t('scanSaving') : t('scanSave'),
									),
								),
							)
						: h('div', { style: { fontSize: FS.small, color: C.dim, marginTop: 8 } }, t('scanEmpty'))
					: null,
			);
		}

		function RadarPanel(props) {
			const t = typeof props.t === 'function' ? props.t : (key, params) => {
				const value = en[key] || key;
				if (!params || typeof value !== 'string') return value;
				return value.replace(/\{(\w+)\}/g, (whole, name) => (name in params ? String(params[name]) : whole));
			};
			const tRef = React.useRef(t);
			tRef.current = t;

			const [report, setReport] = React.useState(null);
			const [busy, setBusy] = React.useState(false);
			const [error, setError] = React.useState(null);
			const [tab, setTab] = React.useState('mine');
			const [pendingConfirm, setPendingConfirm] = React.useState(null);
			const [publishing, setPublishing] = React.useState('');
			const [notice, setNotice] = React.useState(null);
			const [uncertain, setUncertain] = React.useState(() => readStoredAttempts());
			const [chartOpen, setChartOpen] = React.useState(false);
			const [scanOpen, setScanOpen] = React.useState(false);
			const [announce, setAnnounce] = React.useState('');

			const aliveRef = React.useRef(true);
			const seqRef = React.useRef(0);
			const controllersRef = React.useRef(new Set());
			const publishControllersRef = React.useRef(new Set());
			const attemptsRef = React.useRef(null);
			if (attemptsRef.current === null) attemptsRef.current = { ...uncertain };
			const writeRef = React.useRef(null);
			const pendingRef = React.useRef(null);
			const triggerRef = React.useRef(null);
			const restoreRef = React.useRef(null);
			const cancelRef = React.useRef(null);
			const confirmRef = React.useRef(null);
			const statusRef = React.useRef(null);
			const dialogRef = React.useRef(null);
			const tabRefs = React.useRef({});
			const noticeRef = React.useRef(null);
			const uncertainRefs = React.useRef({});
			const focusOutcomeRef = React.useRef(null);

			// Refresh is also a reconciliation step: a pending/merged/closed submission
			// proves the earlier request got through. Drop its uncertain key (so it can
			// never be replayed) and say what the market currently shows.
			function reconcileReport(data) {
				const attempts = attemptsRef.current;
				const names = Object.keys(attempts || {});
				if (!names.length || !data || !Array.isArray(data.mine)) return;
				const cleared = [];
				for (const name of names) {
					const row = data.mine.find((item) => item && item.name === name);
					const submission = row && row.submission;
					const state = submission && (submission.state === 'pending' || submission.state === 'merged' || submission.state === 'closed') ? submission.state : '';
					if (!state) continue;
					delete attempts[name];
					cleared.push({ name, state, pr: submission.pr || null });
				}
				if (!cleared.length) return;
				saveStoredAttempts(attempts);
				setUncertain((previous) => {
					let changed = false;
					const next = { ...previous };
					for (const item of cleared) {
						if (item.name in next) {
							delete next[item.name];
							changed = true;
						}
					}
					return changed ? next : previous;
				});
				const last = cleared[cleared.length - 1];
				const key = last.state === 'pending' ? 'reconcilePending' : last.state === 'merged' ? 'reconcileMerged' : 'reconcileClosed';
				focusOutcomeRef.current = 'notice';
				setNotice({ tone: 'info', text: tRef.current(key, { name: last.name, n: last.pr || '?' }) });
			}

			const load = React.useCallback(async (force) => {
				const seq = ++seqRef.current;
				for (const request of Array.from(controllersRef.current)) request.abort();
				controllersRef.current.clear();
				const request = createRequest(
					force ? '/api/plugin-radar/refresh' : '/api/plugin-radar/summary',
					{ method: force ? 'POST' : 'GET', credentials: 'same-origin', headers: { accept: 'application/json' } },
					READ_TIMEOUT_MS,
				);
				controllersRef.current.add(request);
				if (pendingRef.current) {
					pendingRef.current = null;
					restoreRef.current = null;
					setPendingConfirm(null);
				}
				setBusy(true);
				setError(null);
				try {
					const data = await request.promise;
					if (!aliveRef.current || seqRef.current !== seq) return;
					reconcileReport(data);
					setReport(data);
					setPendingConfirm(null);
					pendingRef.current = null;
					setAnnounce(tRef.current(force ? 'refreshDone' : 'loadDone', { at: fmtTime(data.generatedAt, tRef.current) }));
				} catch (err) {
					if (!aliveRef.current || seqRef.current !== seq) return;
					if (err && err.code === 'aborted') return;
					setError(err);
				} finally {
					controllersRef.current.delete(request);
					if (aliveRef.current && seqRef.current === seq) setBusy(controllersRef.current.size > 0);
				}
			}, []);

			React.useEffect(() => {
				aliveRef.current = true;
				return () => {
					aliveRef.current = false;
					for (const request of Array.from(controllersRef.current)) request.abort();
					for (const request of Array.from(publishControllersRef.current)) request.abort();
					controllersRef.current.clear();
					publishControllersRef.current.clear();
				};
			}, []);

			React.useEffect(() => {
				load(false);
			}, [load]);

			React.useEffect(() => {
				if (pendingConfirm) {
					if (cancelRef.current && typeof cancelRef.current.focus === 'function') cancelRef.current.focus();
					return;
				}
				const restore = restoreRef.current;
				restoreRef.current = null;
				if (restore === 'trigger' && triggerRef.current && typeof triggerRef.current.focus === 'function') triggerRef.current.focus();
				if (restore === 'status' && statusRef.current && typeof statusRef.current.focus === 'function') statusRef.current.focus();
			}, [pendingConfirm]);

			React.useEffect(() => {
				// The transient "submitting" banner disappears when a request settles;
				// move focus to the persistent result notice (or the uncertain card)
				// instead of letting it fall back to <body>.
				const target = focusOutcomeRef.current;
				if (!target) return;
				focusOutcomeRef.current = null;
				let node = null;
				if (target === 'notice') node = noticeRef.current;
				else if (target === 'trigger') node = triggerRef.current;
				else if (target && typeof target === 'object' && target.name) node = uncertainRefs.current[target.name];
				if (node && typeof node.focus === 'function') node.focus();
			}, [notice, uncertain]);

			React.useEffect(() => {
				// Any fresh report invalidates a half-open confirmation for stale data.
				pendingRef.current = null;
				setPendingConfirm(null);
			}, [report]);

			const selectTab = (id) => {
				if (pendingRef.current) {
					pendingRef.current = null;
					restoreRef.current = null;
					setPendingConfirm(null);
				}
				setTab(id);
			};

			const onTabKeyDown = (event, id) => {
				const order = ['mine', 'installed', 'trend'];
				const at = order.indexOf(id);
				let next = null;
				if (event.key === 'ArrowRight') next = order[(at + 1) % order.length];
				else if (event.key === 'ArrowLeft') next = order[(at - 1 + order.length) % order.length];
				else if (event.key === 'Home') next = order[0];
				else if (event.key === 'End') next = order[order.length - 1];
				if (!next) return;
				if (typeof event.preventDefault === 'function') event.preventDefault();
				selectTab(next);
				const node = tabRefs.current[next];
				if (node && typeof node.focus === 'function') node.focus();
			};

			const askPublish = (entry, trigger) => {
				if (writeRef.current) return;
				const known = attemptsRef.current[entry.name];
				if (known && !retryWindowOpen(known)) {
					// The server replay window is over: only refresh/reconcile is allowed.
					setUncertain((previous) => ({
						...previous,
						[entry.name]: previous[entry.name] || { code: known.code || 'unknown', retryAfter: null },
					}));
					return;
				}
				triggerRef.current = trigger || null;
				const pending = { name: entry.name, inCatalog: entry.inCatalog === true };
				pendingRef.current = pending;
				restoreRef.current = null;
				setPendingConfirm(pending);
			};

			const cancelConfirm = () => {
				if (!pendingRef.current) return;
				pendingRef.current = null;
				restoreRef.current = 'trigger';
				setPendingConfirm(null);
			};

			const onDialogKeyDown = (event) => {
				if (event.key === 'Escape') {
					if (typeof event.preventDefault === 'function') event.preventDefault();
					cancelConfirm();
					return;
				}
				if (event.key !== 'Tab') return;
				const nodes = [cancelRef.current, confirmRef.current].filter(Boolean);
				if (!nodes.length) return;
				const current = nodes.indexOf(event.target);
				const dir = event.shiftKey ? -1 : 1;
				const nextIndex = current === -1 ? (event.shiftKey ? nodes.length - 1 : 0) : (current + dir + nodes.length) % nodes.length;
				if (typeof event.preventDefault === 'function') event.preventDefault();
				const node = nodes[nextIndex];
				if (node && typeof node.focus === 'function') node.focus();
			};

			const dropAttempt = (name) => {
				if (writeRef.current) return;
				delete attemptsRef.current[name];
				saveStoredAttempts(attemptsRef.current);
				focusOutcomeRef.current = 'trigger';
				setUncertain((prev) => {
					if (!(name in prev)) return prev;
					const next = { ...prev };
					delete next[name];
					return next;
				});
			};

			const startPublish = async (name) => {
				if (writeRef.current) return;
				let attempt = attemptsRef.current[name];
				if (attempt && !retryWindowOpen(attempt)) {
					// The server replay TTL is over. Never resend an old key: only
					// refresh/reconcile (or an explicit discard + new confirmation).
					setUncertain((previous) => ({
						...previous,
						[name]: previous[name] || { code: attempt.code || 'unknown', retryAfter: null },
					}));
					return;
				}
				const token = {};
				writeRef.current = token;
				if (!attempt || typeof attempt.key !== 'string' || !attempt.key) {
					attempt = { key: newIdempotencyKey(name), code: 'active', at: Date.now() };
				} else {
					attempt = { ...attempt, code: 'active' };
				}
				attemptsRef.current[name] = attempt;
				saveStoredAttempts(attemptsRef.current);
				setUncertain((prev) => {
					if (!(name in prev)) return prev;
					const next = { ...prev };
					delete next[name];
					return next;
				});
				setNotice(null);
				setPublishing(name);
				let request = null;
				try {
					request = createRequest(
						'/api/plugin-radar/publish',
						{
							method: 'POST',
							credentials: 'same-origin',
							headers: { 'content-type': 'application/json', accept: 'application/json' },
							body: JSON.stringify({ name, idempotencyKey: attempt.key }),
						},
						PUBLISH_TIMEOUT_MS,
					);
					publishControllersRef.current.add(request);
					const data = await request.promise;
					delete attemptsRef.current[name];
					saveStoredAttempts(attemptsRef.current);
					if (aliveRef.current) {
						focusOutcomeRef.current = 'notice';
						setNotice({ tone: 'ok', pr: data.pr || null, output: data.output || '' });
					}
					if (aliveRef.current) await load(true);
				} catch (err) {
					if (isOutcomeUnknown(err)) {
						attemptsRef.current[name] = { key: attempt.key, code: (err && err.code) || 'unknown', at: attempt.at || Date.now() };
						saveStoredAttempts(attemptsRef.current);
						if (aliveRef.current) {
							focusOutcomeRef.current = { name };
							setUncertain((prev) => ({
								...prev,
								[name]: { code: (err && err.code) || 'unknown', retryAfter: err && err.retryAfter ? err.retryAfter : null },
							}));
						}
					} else {
						delete attemptsRef.current[name];
						saveStoredAttempts(attemptsRef.current);
						if (aliveRef.current) {
							focusOutcomeRef.current = 'notice';
							setNotice({
								tone: 'err',
								code: (err && err.code) || 'unknown',
								detail: (err && (err.detail || err.message)) || '',
								status: (err && err.status) || 0,
								retryAfter: err && err.retryAfter ? err.retryAfter : null,
							});
						}
					}
				} finally {
					if (request) publishControllersRef.current.delete(request);
					if (writeRef.current === token) {
						writeRef.current = null;
						if (aliveRef.current) setPublishing('');
					}
				}
			};

			const confirmPending = () => {
				const pending = pendingRef.current;
				if (!pending) return;
				pendingRef.current = null;
				restoreRef.current = 'status';
				setPendingConfirm(null);
				startPublish(pending.name);
			};

			const tabs = [
				['mine', t('tabMine'), report && report.mine ? report.mine.length : 0],
				['installed', t('tabInstalled'), report && report.changes ? report.changes.updatesAvailable : 0],
				['trend', t('tabTrend'), report && report.trend ? report.trend.addedCount : 0],
			];

			const header = h(
				'div',
				{ className: 'pr-header' },
				h(
					'div',
					{ className: 'pr-header-main' },
					h('div', { style: { fontSize: FS.title, fontWeight: 600, lineHeight: 1.25 } }, t('title')),
					h(
						'div',
						{ style: { fontSize: FS.small, color: C.dim, marginTop: 2, overflowWrap: 'anywhere' } },
						report
							? t('subtitle', { name: (report.profile && report.profile.name) || '—', at: fmtTime(report.generatedAt, t) })
							: busy
								? t('loading')
								: error
									? t('refreshFailedShort')
									: t('loading'),
					),
				),
				h(
					'div',
					{ className: 'pr-header-actions' },
					h(
						'button',
						{ type: 'button', className: 'pr-btn pr-btn-primary', onClick: () => load(true), disabled: busy, 'aria-busy': busy ? 'true' : 'false' },
						busy ? t('refreshing') : t('refresh'),
					),
				),
			);

			const body = [];
			body.push(h('div', { key: 'announce', role: 'status', 'aria-live': 'polite', 'aria-atomic': 'true', style: srOnly }, announce));

			if (error) {
				body.push(
					h(
						'div',
						{ key: 'err', role: 'alert', style: { ...card, borderColor: C.err } },
						h(ErrorBody, { t, error, context: 'read' }),
					),
				);
			}
			if (report && report.stale) {
				const staleError = {
					code: report.errorCode || 'unknown',
					retryAfter: report.errorRetryAfter || null,
					detail: report.error || '',
					status: 0,
				};
				body.push(
					h(
						'div',
						{ key: 'stale', role: 'status', style: { ...card, borderColor: C.warn } },
						h('strong', { style: { fontSize: FS.heading, color: C.text } }, t('stale')),
						h('div', { key: 'body', style: { marginTop: 3 } }, h(ErrorBody, { t, error: staleError, context: 'read' })),
					),
				);
			}
			if (notice && notice.tone === 'ok') {
				body.push(
					h(
						'div',
						{ key: 'notice-ok', role: 'status', ref: noticeRef, tabIndex: -1, style: { ...card, borderColor: C.ok } },
						h('strong', { style: { fontSize: FS.heading, color: C.text } }, t('submitDone')),
						notice.pr ? h('div', { style: { marginTop: 2 } }, h(Ext, { href: notice.pr }, notice.pr)) : null,
						h(Details, { t, lines: [notice.output] }),
					),
				);
			}
			if (notice && notice.tone === 'err') {
				body.push(
					h(
						'div',
						{ key: 'notice-err', role: 'alert', ref: noticeRef, tabIndex: -1, style: { ...card, borderColor: C.err } },
						h(ErrorBody, { t, error: notice, context: 'publish' }),
					),
				);
			}
			if (notice && notice.tone === 'info') {
				body.push(
					h(
						'div',
						{ key: 'notice-info', role: 'status', ref: noticeRef, tabIndex: -1, style: { ...card, borderColor: C.line, color: C.text, fontSize: FS.small } },
						notice.text,
					),
				);
			}
			for (const name of Object.keys(uncertain)) {
				const entry = uncertain[name] || {};
				const code = entry.code || 'unknown';
				const inProgress = code === 'publish_in_progress';
				const canRetry = retryWindowOpen(attemptsRef.current[name]);
				body.push(
					h(
						'div',
						{
							key: `uncertain-${name}`,
							role: 'alert',
							ref: (el) => { uncertainRefs.current[name] = el; },
							tabIndex: -1,
							style: { ...card, borderColor: C.warn },
						},
						h('strong', { style: { fontSize: FS.heading, color: C.text } }, t('unknownTitle')),
						h(
							'div',
							{ style: { fontSize: FS.small, color: C.text, marginTop: 3, overflowWrap: 'anywhere' } },
							inProgress ? t('unknownInProgress', { name, n: entry.retryAfter || 5 }) : t('unknownBody', { name }),
						),
						h('div', { style: { fontSize: FS.small, color: C.dim, marginTop: 2 } }, errorCopy(t, code, 'publish').title),
						h(
							'div',
							{ style: row({ gap: 8, flexWrap: 'wrap', marginTop: 8 }) },
							canRetry
								? h(
										'button',
										{
											type: 'button',
											className: 'pr-btn pr-btn-primary',
											onClick: () => startPublish(name),
											disabled: Boolean(publishing),
											'aria-busy': publishing === name ? 'true' : 'false',
										},
										publishing === name ? t('submitBusy') : t('unknownRetry'),
									)
								: null,
							h('button', { type: 'button', className: 'pr-btn', onClick: () => load(true), disabled: busy }, t('unknownRefresh')),
							h('button', { type: 'button', className: 'pr-btn', onClick: () => dropAttempt(name), disabled: Boolean(publishing) }, t('unknownDrop')),
						),
						!canRetry ? h('div', { style: { fontSize: FS.small, color: C.text, marginTop: 6 } }, t('unknownExpired')) : null,
					),
				);
			}
			if (publishing) {
				body.push(
					h(
						'div',
						{ key: 'write-status', ref: statusRef, tabIndex: -1, role: 'status', style: { ...card, borderColor: C.line, fontSize: FS.small, color: C.text } },
						t('writeBusy', { name: publishing }),
					),
				);
			}

			if (!report) {
				if (!error) {
					body.push(h('div', { key: 'loading', role: 'status', 'aria-live': 'polite', 'aria-busy': 'true', style: { color: C.dim, padding: '24px 2px', fontSize: FS.small } }, t('loading')));
				}
			} else {
				const changes = report.changes || {};
				body.push(
					h(
						'div',
						{ key: 'kpi', className: 'pr-kpi' },
						h(Kpi, { label: t('kpiUpdates'), value: num(changes.updatesAvailable), tone: changes.updatesAvailable ? 'warn' : undefined }),
						h(Kpi, { label: t('kpiComments'), value: num(changes.newComments) }),
						h(Kpi, { label: t('kpiMine'), value: num(report.mine ? report.mine.length : 0) }),
						h(Kpi, { label: t('kpiNew'), value: num(changes.newPluginsInCatalog) }),
					),
				);

				body.push(
					h(
						'div',
						{ key: 'tabs', role: 'tablist', 'aria-label': t('tabsLabel'), className: 'pr-tablist' },
						tabs.map(([id, label, count]) =>
							h(
								'button',
								{
									key: id,
									type: 'button',
									role: 'tab',
									id: `radar-tab-${id}`,
									className: 'pr-btn pr-tab',
									'aria-selected': tab === id ? 'true' : 'false',
									'aria-controls': `radar-panel-${id}`,
									tabIndex: tab === id ? 0 : -1,
									ref: (el) => { tabRefs.current[id] = el; },
									onClick: () => selectTab(id),
									onKeyDown: (event) => onTabKeyDown(event, id),
								},
								label,
								count ? h('span', { style: { color: C.dim, marginLeft: 6, fontSize: FS.tiny } }, String(count)) : null,
							),
						),
					),
				);

				// Every tab's aria-controls points at a real, labelled panel. Inactive
				// panels stay mounted with `hidden` so the relationship never dangles.
				const mine = report.mine || [];
				const minePanel = h(
					'div',
					{ key: 'mine', role: 'tabpanel', id: 'radar-panel-mine', 'aria-labelledby': 'radar-tab-mine', tabIndex: 0, hidden: tab !== 'mine' },
					h(
						'div',
						{ style: row({ justifyContent: 'flex-end', marginBottom: 10 }) },
						h(
							'button',
							{
								type: 'button',
								className: 'pr-btn',
								onClick: () => setScanOpen((open) => !open),
								'aria-expanded': scanOpen ? 'true' : 'false',
								'aria-controls': 'radar-scan-panel',
							},
							t('scanOpen'),
						),
					),
					h(
						'div',
						{ id: 'radar-scan-panel', hidden: !scanOpen },
						scanOpen
							? h(ScanPanel, {
									key: 'scan-panel',
									t,
									initialRoot: report.scanRoot || '',
									onSaved: () => load(true),
									onClose: () => setScanOpen(false),
								})
							: null,
					),
					mine.length
						? mine.map((entry, i) =>
								h(MineCard, {
									key: `${entry.repo}-${i}`,
									entry,
									t,
									onAsk: askPublish,
									publishingName: publishing,
								}),
							)
						: h('div', { style: { ...card, color: C.dim } }, t('emptyMine')),
				);

				const installed = (report.installed || [])
					.slice()
					.sort((a, b) => Number(b.updatable === true) - Number(a.updatable === true));
				const installedPanel = h(
					'div',
					{ key: 'installed', role: 'tabpanel', id: 'radar-panel-installed', 'aria-labelledby': 'radar-tab-installed', tabIndex: 0, hidden: tab !== 'installed' },
					installed.length
						? installed.map((item, i) => h(InstalledRow, { key: `${item.name}-${i}`, item, t }))
						: h('div', { style: { ...card, color: C.dim } }, t('emptyInstalled')),
				);

				const trend = report.trend || {};
				const trendPanel = h(
					'div',
					{ key: 'trend', role: 'tabpanel', id: 'radar-panel-trend', 'aria-labelledby': 'radar-tab-trend', tabIndex: 0, hidden: tab !== 'trend' },
					h(
						'div',
						{ style: { display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap', margin: '4px 2px 6px' } },
						h(
							'button',
							{
								type: 'button',
								className: 'pr-btn pr-btn-ghost',
								onClick: () => setChartOpen((open) => !open),
								'aria-expanded': chartOpen ? 'true' : 'false',
								'aria-controls': 'radar-chart-panel',
							},
							h('span', null, t('sectionAdded', { days: trend.days || 7 })),
							h('span', { 'aria-hidden': 'true', style: { fontSize: FS.small, color: C.dim } }, chartOpen ? '▾' : '▸'),
						),
					),
					h('div', { id: 'radar-chart-panel', hidden: !chartOpen }, chartOpen ? h(TrendChart, { series: trend.series, t }) : null),
					h(TrendList, { items: trend.added, t }),
					h('div', { style: { fontSize: FS.small, color: C.dim, margin: '14px 2px 6px' } }, t('sectionStars')),
					h(TrendList, { items: trend.stars, t }),
					h('div', { style: { fontSize: FS.small, color: C.dim, margin: '14px 2px 6px' } }, t('sectionDownloads')),
					h(TrendList, { items: trend.downloads, t, showDownloads: true }),
				);
				body.push(minePanel, installedPanel, trendPanel);

				const sources = report.sources || {};
				body.push(
					h(
						'div',
						{ key: 'footer', style: { marginTop: 16, fontSize: FS.small, color: C.dim, ...row({ gap: 12, flexWrap: 'wrap' }) } },
						sources.catalog ? h('span', null, t('catalogLine', { n: num(trendTotal(report)), src: String(sources.catalog).slice(0, 48) })) : null,
						h('span', null, sources.githubToken ? t('footerTokenOk') : t('footerToken')),
					),
				);
			}

			const dialog = pendingConfirm
				? h(
						'div',
						{
							className: 'pr-overlay',
							onMouseDown: (event) => {
								if (event.target === event.currentTarget) cancelConfirm();
							},
						},
						h(
							'div',
							{
								ref: dialogRef,
								role: 'alertdialog',
								'aria-modal': 'true',
								'aria-labelledby': 'radar-confirm-title',
								'aria-describedby': 'radar-confirm-desc',
								className: 'pr-dialog',
								onKeyDown: onDialogKeyDown,
							},
							h('h2', { id: 'radar-confirm-title', style: { margin: '0 0 8px', fontSize: FS.heading, fontWeight: 600, lineHeight: 1.3, color: C.text } }, t('confirmTitle')),
							h(
								'div',
								{ id: 'radar-confirm-desc', style: { fontSize: FS.small, color: C.text, display: 'grid', gap: 6 } },
								h('p', { style: { margin: 0, fontWeight: 600, overflowWrap: 'anywhere' } }, t('confirmName', { name: pendingConfirm.name })),
								h('p', { style: { margin: 0 } }, pendingConfirm.inCatalog ? t('confirmUpdate') : t('confirmCreate')),
								h('p', { style: { margin: 0, color: C.dim } }, t('confirmMarket')),
							),
							h(
								'div',
								{ style: row({ justifyContent: 'flex-end', gap: 8, marginTop: 14, flexWrap: 'wrap' }) },
								h('button', { type: 'button', ref: cancelRef, className: 'pr-btn', onClick: cancelConfirm }, t('cancel')),
								h('button', { type: 'button', ref: confirmRef, className: 'pr-btn pr-btn-danger', onClick: confirmPending }, t('confirmSubmit')),
							),
						),
					)
				: null;

			return h(
				'div',
				{ className: 'pr-root', style: page },
				h('style', null, CSS),
				h(
					'div',
					{ className: 'pr-inner' },
					header,
					h('div', { 'aria-busy': busy ? 'true' : 'false' }, body),
				),
				dialog,
			);
		}

		function trendTotal(report) {
			return report && report.trend && typeof report.trend.totalPlugins === 'number' ? report.trend.totalPlugins : null;
		}

		function RadarIcon() {
			return h(
				'svg',
				{ viewBox: '0 0 24 24', width: 18, height: 18, fill: 'none', stroke: 'currentColor', strokeWidth: 1.7, strokeLinecap: 'round', 'aria-hidden': 'true', focusable: 'false' },
				h('circle', { cx: 12, cy: 12, r: 9 }),
				h('circle', { cx: 12, cy: 12, r: 5, opacity: 0.6 }),
				h('path', { d: 'M12 12 L18.4 6.4' }),
				h('circle', { cx: 15.2, cy: 9.6, r: 1.2, fill: 'currentColor', stroke: 'none' }),
				h('path', { d: 'M12 3v2 M12 19v2 M3 12h2 M19 12h2', opacity: 0.5 }),
			);
		}

		return {
			inject: ['slots', 'locale'],
			apply(ctx) {
				ctx.effect(() => ctx.locale.register(NS, { zh, en }), 'plugin-radar: dictionaries');
				ctx.slots.inject('main', () =>
					ctx.slots.register({ name: 'main', key: PANEL_ID, locale: NS, inject: () => ({ t: ctx.locale.bind(NS) }) }, RadarPanel),
				);
				ctx.slots.inject('sidebar.panellist', () =>
					ctx.slots.register({ name: 'sidebar.panellist', id: PANEL_ID, order: 28, locale: NS, label: () => ctx.locale.bind(NS)('panel') }, RadarIcon),
				);
			},
		};
	},
});
