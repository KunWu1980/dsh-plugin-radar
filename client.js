window.__ModuleLoader__.load({
	id: 'dsh-plugin-radar',
	factory(require) {
		const React = require('react');
		const h = React.createElement;

		const NS = 'plugin-radar';
		const PANEL_ID = 'plugin-radar';

		const zh = {
			meta: { title: '插件雷达', description: '一屏掌握自有插件、已安装更新与生态趋势' },
			panel: '插件雷达',
			title: '插件雷达',
			subtitle: 'profile {name} · 更新于 {at}',
			refresh: '刷新',
			refreshing: '抓取中…',
			loading: '正在汇总插件情报…',
			failed: '抓取失败：',
			stale: '本次使用旧缓存，刷新失败：',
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
			submitMarket: '推送到市场',
				submitConfirm: '再点一次确认投稿',
				updateListing: '更新收录信息',
			submitBusy: '投稿中…',
			submitDone: '已投稿，PR 在审：',
			submitFail: '投稿失败：',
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
			sectionStars: '星标榜',
			sectionDownloads: '下载榜',
			emptyMine: '没有检测到 github: 来源的自有插件。可在插件配置的 extraPlugins 里补充仓库（如 "owner/repo"）。',
			emptyInstalled: '这个 profile 没有第三方插件。',
			emptyTrend: '目录数据不可用，检查网络或市场缓存。',
			footerToken: '未配置 GitHub Token，每小时 60 次请求上限；配置后限额 5000。',
			footerTokenOk: '已启用 GitHub Token。',
			catalogLine: '目录 {n} 个插件 · 来源 {src}',
			errorHint: '插件雷达的 HTTP 路由未就绪，请重启 DSH 后重试。',
		};

		const en = {
			meta: { title: 'Plugin Radar', description: 'Own plugins, pending updates and ecosystem trends in one pane' },
			panel: 'Plugin Radar',
			title: 'Plugin Radar',
			subtitle: 'profile {name} · updated {at}',
			refresh: 'Refresh',
			refreshing: 'Crawling…',
			loading: 'Collecting plugin intelligence…',
			failed: 'Crawl failed: ',
			stale: 'Serving stale cache, refresh failed: ',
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
			submitMarket: 'Submit to market',
				submitConfirm: 'Click again to confirm',
				updateListing: 'Update listing',
			submitBusy: 'Submitting…',
			submitDone: 'Submitted, PR pending review: ',
			submitFail: 'Submission failed: ',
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
			sectionStars: 'Top by stars',
			sectionDownloads: 'Top by downloads',
			emptyMine: 'No github: plugins found. Add repos (e.g. "owner/repo") to extraPlugins in the plugin config.',
			emptyInstalled: 'This profile has no third-party plugins.',
			emptyTrend: 'Catalog unavailable — check network or the market cache.',
			footerToken: 'No GitHub token: 60 requests/hour. With one: 5000.',
			footerTokenOk: 'GitHub token active.',
			catalogLine: '{n} plugins in catalog · source {src}',
			errorHint: 'The radar HTTP routes are not ready yet. Restart DSH and retry.',
		};

		const C = {
			text: 'var(--dsw-alias-label-primary)',
			dim: 'var(--dsw-alias-label-secondary)',
			faint: 'var(--dsw-alias-label-tertiary)',
			line: 'var(--dsw-alias-border-l2)',
			lineSoft: 'var(--dsw-alias-border-l1)',
			card: 'var(--dsw-alias-bg-layer-1)',
			cardHi: 'var(--dsw-alias-bg-layer-2)',
			ok: 'var(--dsw-alias-state-success-primary)',
			warn: 'var(--dsw-alias-state-warn-primary)',
			err: 'var(--dsw-alias-state-error-primary)',
			link: 'var(--dsw-alias-link)',
		};

		const page = {
			height: '100%',
			overflowY: 'auto',
			background: 'var(--dsw-alias-bg-base)',
			color: C.text,
			fontSize: 13,
			lineHeight: 1.55,
		};
		const inner = { maxWidth: 1080, margin: '0 auto', padding: '20px 24px 48px' };
		const card = {
			background: C.card,
			border: `1px solid ${C.line}`,
			borderRadius: 10,
			padding: '12px 14px',
			marginBottom: 10,
		};
		const row = (extra) => ({ display: 'flex', alignItems: 'center', gap: 8, ...extra });
		const chip = (tone) => ({
			display: 'inline-flex',
			alignItems: 'center',
			gap: 4,
			padding: '1px 8px',
			borderRadius: 999,
			fontSize: 11,
			lineHeight: '18px',
			border: `1px solid ${tone === 'warn' ? C.warn : tone === 'ok' ? C.ok : tone === 'err' ? C.err : C.line}`,
			color: tone === 'warn' ? C.warn : tone === 'ok' ? C.ok : tone === 'err' ? C.err : C.dim,
			whiteSpace: 'nowrap',
		});
		const button = (primary) => ({
			cursor: 'pointer',
			borderRadius: 8,
			padding: '5px 12px',
			fontSize: 12,
			fontFamily: 'inherit',
			border: `1px solid ${primary ? 'transparent' : C.line}`,
			background: primary ? 'var(--dsw-alias-button-primary-fill)' : 'transparent',
			color: primary ? 'var(--dsw-alias-label-primary-foreground)' : C.dim,
		});
		const link = { color: C.link, textDecoration: 'none' };
		const num = (value) => (typeof value === 'number' && Number.isFinite(value) ? value.toLocaleString() : '—');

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

		function Chip({ children, tone }) {
			return h('span', { style: chip(tone) }, children);
		}

		function Ext({ href, children }) {
			if (!href) return null;
			return h('a', { href, target: '_blank', rel: 'noreferrer', style: link }, children);
		}

		function Kpi({ label, value, tone }) {
			return h(
				'div',
				{ style: { ...card, flex: '1 1 0', minWidth: 128, marginBottom: 0, padding: '10px 12px' } },
				h('div', { style: { fontSize: 22, fontWeight: 600, color: tone || C.text } }, value),
				h('div', { style: { fontSize: 11, color: C.faint, marginTop: 2 } }, label),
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
					{ style: { fontSize: 11, color: C.faint } },
					h('span', { style: { color: C.dim } }, meta[0]),
					` · ${meta.slice(1).join(' · ')}`,
				),
				h('div', { style: { color: C.text, fontSize: 12 } }, item.body || ''),
			);
		}

		function MineCard({ entry, t, onPublish, publishing, confirming }) {
			const comments = entry.comments;
			const submission = entry.submission || {};
			// 已收录的条目也能重投：脚本会就地改原来的 yml（改描述 / 换图标 / 仓库改名后同步地址）
			const canPush = entry.pushable === true && (entry.inCatalog === false || Boolean(entry.market && entry.market.en));
			return h(
				'div',
				{ style: card },
				h(
					'div',
					{ style: row({ justifyContent: 'space-between', alignItems: 'flex-start' }) },
					h(
						'div',
						{ style: { minWidth: 0 } },
						h(
							'div',
							{ style: row({ gap: 8 }) },
							entry.url ? h(Ext, { href: entry.url }, h('strong', { style: { fontSize: 14 } }, entry.name)) : h('strong', { style: { fontSize: 14 } }, entry.name),
							entry.version ? h(Chip, null, `v${entry.version}`) : null,
							entry.local ? h(Chip, { tone: 'warn' }, t('localChip')) : null,
							entry.repo && entry.inCatalog === false ? h(Chip, { tone: 'warn' }, t('notListed')) : null,
							submission.state === 'pending' ? h(Chip, { tone: 'warn' }, t('marketPending', { n: submission.pr || '?' })) : null,
							submission.state === 'merged' ? h(Chip, { tone: 'ok' }, t('marketMerged')) : null,
							submission.state === 'closed' ? h(Chip, { tone: 'err' }, t('marketClosed')) : null,
							entry.latest && entry.latest !== entry.version ? h(Chip, { tone: 'warn' }, `npm ${entry.latest}`) : null,
						),
						entry.description
							? h('div', { style: { color: C.dim, fontSize: 12, marginTop: 2 } }, entry.description)
							: entry.note
								? h('div', { style: { color: C.faint, fontSize: 12, marginTop: 2 } }, entry.note)
								: null,
					),
					h(
						'div',
						{ style: row({ gap: 6, flexShrink: 0 }) },
						h(Chip, null, `★ ${num(entry.stars)}`),
						h(Chip, { tone: entry.openIssues > 0 ? 'warn' : undefined }, t('issuesChip', { n: num(entry.openIssues) })),
						h(Chip, null, t('dlChip', { n: num(entry.downloads) })),
					),
				),
				h(
					'div',
					{ style: row({ gap: 14, marginTop: 8, flexWrap: 'wrap', fontSize: 12, color: C.dim }) },
					entry.release
						? h(
								'span',
								null,
								`${t('release')} `,
								h(Ext, { href: entry.release.url }, h('span', { style: link }, entry.release.tag)),
								` · ${fmtTime(entry.release.at, t)}`,
							)
						: h('span', { style: { color: C.faint } }, `${t('release')} —`),
					entry.pushedAt ? h('span', { style: { color: C.faint } }, t('lastCommit', { when: fmtTime(entry.pushedAt, t) })) : null,
					entry.catalog && entry.catalog.page ? h(Ext, { href: entry.catalog.page }, t('openMarket')) : null,
					canPush
						? h(
								'button',
								{ type: 'button', style: button(false), disabled: publishing, onClick: () => onPublish(entry) },
						publishing
							? t('submitBusy')
							: confirming
								? t('submitConfirm')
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
								{ style: row({ gap: 8 }) },
								h('span', { style: { fontSize: 12, color: C.dim } }, `${t('comments')} ${num(comments.count)}`),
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
					{ style: row({ justifyContent: 'space-between' }) },
					h(
						'div',
						{ style: row({ gap: 8, minWidth: 0 }) },
						item.url ? h(Ext, { href: item.url }, h('strong', null, item.name)) : h('strong', null, item.name),
						h(Chip, null, item.kind === 'git' ? t('kindGit') : item.kind === 'npm' ? t('kindNpm') : t('kindLocal')),
						item.enabled ? null : h(Chip, { tone: 'err' }, t('disabled')),
					),
					h(Chip, { tone }, status),
				),
				h(
					'div',
					{ style: row({ gap: 12, marginTop: 4, fontSize: 12, color: C.dim, flexWrap: 'wrap' }) },
					h('span', null, `${item.version || '?'} → ${target}`),
					item.downloads !== null && item.downloads !== undefined ? h('span', { style: { color: C.faint } }, t('dlChip', { n: num(item.downloads) })) : null,
					item.note ? h('span', { style: { color: C.faint } }, item.note) : null,
				),
			);
		}

		function TrendList({ items, t, showDownloads }) {
			if (!items || !items.length) return h('div', { style: { color: C.faint, padding: '8px 2px', fontSize: 12 } }, t('emptyTrend'));
			return h(
				'div',
				null,
				items.map((item, i) =>
					h(
						'div',
						{ key: `${item.repo}-${i}`, style: { ...card, marginBottom: 6, padding: '8px 12px' } },
						h(
							'div',
							{ style: row({ justifyContent: 'space-between', gap: 10 }) },
							h(
								'div',
								{ style: row({ gap: 8, minWidth: 0, flex: '1 1 auto' }) },
								h('span', { style: { color: C.faint, fontSize: 11, minWidth: 18 } }, String(i + 1)),
								h(Ext, { href: item.page || item.url }, h('span', { style: { color: C.text, fontWeight: 500 } }, item.repo || item.name)),
								item.summary
									? h(
											'span',
											{ style: { color: C.faint, fontSize: 11.5, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' } },
											item.summary,
										)
									: null,
							),
							h(
								'div',
								{ style: row({ gap: 6, flexShrink: 0 }) },
								showDownloads ? h(Chip, null, `↓ ${num(item.downloads)}`) : null,
								h(Chip, null, `★ ${num(item.stars)}`),
								item.added ? h('span', { style: { fontSize: 11, color: C.faint } }, item.added) : null,
							),
						),
					),
				),
			);
		}

		// 上架节奏图：柱高按本维度最大值归一，标签每两根露一次（12 根全露会挤在一起）
		function TrendChart({ series, t }) {
			const scopes = ['week', 'month', 'year'];
			const [scope, setScope] = React.useState('week');
			const rows = (series && series[scope]) || [];
			const max = Math.max(1, ...rows.map((item) => item.count || 0));
			if (!rows.length) return h('div', { style: { color: C.faint, fontSize: 12, padding: '8px 2px' } }, t('emptyTrend'));
			return h(
				'div',
				{ style: { ...card, marginTop: 6 } },
				h(
					'div',
					{ style: row({ gap: 6, marginBottom: 10, flexWrap: 'wrap' }) },
					scopes.map((name) =>
						h(
							'button',
							{
								key: name,
								type: 'button',
								onClick: () => setScope(name),
								style: { ...button(scope === name), padding: '3px 10px', fontSize: 11.5 },
							},
							t(name === 'week' ? 'chartWeek' : name === 'month' ? 'chartMonth' : 'chartYear'),
						),
					),
					h('span', { style: { fontSize: 11, color: C.faint, marginLeft: 4 } }, t('chartHint', { n: series?.retentionDays || 365 })),
				),
				h(
					'div',
					{ style: { ...row({ alignItems: 'flex-end', gap: 4, height: 108, paddingTop: 4 }) } },
					rows.map((item, i) =>
						h(
							'div',
							{ key: `${scope}-${i}`, style: { flex: '1 1 0', minWidth: 0, ...row({ flexDirection: 'column', justifyContent: 'flex-end', gap: 3 }) } },
							h('span', { style: { fontSize: 9.5, color: C.faint, lineHeight: 1 } }, item.count ? String(item.count) : ''),
							h('div', {
								title: `${item.label} · ${item.count}`,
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
					{ style: { ...row({ gap: 4, marginTop: 4 }) } },
					rows.map((item, i) =>
						h('span', { key: `${scope}-label-${i}`, style: { flex: '1 1 0', minWidth: 0, fontSize: 9, color: C.faint, textAlign: 'center', overflow: 'hidden', whiteSpace: 'nowrap' } }, rows.length > 6 && i % 2 ? '' : item.label),
					),
				),
			);
		}

		function RadarPanel(props) {
			const t = typeof props.t === 'function' ? props.t : (key, params) => {
				const value = en[key] || key;
				if (!params || typeof value !== 'string') return value;
				return value.replace(/\{(\w+)\}/g, (whole, name) => (name in params ? String(params[name]) : whole));
			};
			const [report, setReport] = React.useState(null);
			const [busy, setBusy] = React.useState(false);
			const [error, setError] = React.useState('');
			const [tab, setTab] = React.useState('mine');
			const [confirming, setConfirming] = React.useState('');
			const [publishing, setPublishing] = React.useState('');
			const [notice, setNotice] = React.useState(null);
			const [chartOpen, setChartOpen] = React.useState(false);
			const mounted = React.useRef(true);

			React.useEffect(() => () => { mounted.current = false; }, []);

			const load = React.useCallback(async (force) => {
				setBusy(true);
				setError('');
				try {
					const response = await fetch(force ? '/api/plugin-radar/refresh' : '/api/plugin-radar/summary', {
						method: force ? 'POST' : 'GET',
						credentials: 'same-origin',
						headers: { accept: 'application/json' },
					});
					const data = await response.json();
					if (!response.ok) throw new Error(data && data.error ? data.error : `HTTP ${response.status}`);
					if (mounted.current) setReport(data);
				} catch (err) {
					if (mounted.current) setError(String((err && err.message) || err));
				} finally {
					if (mounted.current) setBusy(false);
				}
			}, []);

			React.useEffect(() => { load(false); }, [load]);

			const publish = React.useCallback(async (entry) => {
				if (confirming !== entry.name) {
					setConfirming(entry.name);
					return;
				}
				setConfirming('');
				setPublishing(entry.name);
				setNotice(null);
				try {
					const response = await fetch('/api/plugin-radar/publish', {
						method: 'POST',
						credentials: 'same-origin',
						headers: { 'content-type': 'application/json', accept: 'application/json' },
						body: JSON.stringify({ name: entry.name }),
					});
					const data = await response.json();
					if (!response.ok || !data.ok) throw new Error((data && data.error) || `HTTP ${response.status}`);
					if (mounted.current) setNotice({ tone: 'ok', text: `${t('submitDone')}${data.pr || ''}` });
					await load(true);
				} catch (err) {
					if (mounted.current) setNotice({ tone: 'err', text: `${t('submitFail')}${String((err && err.message) || err)}` });
				} finally {
					if (mounted.current) setPublishing('');
				}
			}, [confirming, load, t]);

			const tabs = [
				['mine', t('tabMine'), report && report.mine ? report.mine.length : 0],
				['installed', t('tabInstalled'), report && report.changes ? report.changes.updatesAvailable : 0],
				['trend', t('tabTrend'), report && report.trend ? report.trend.addedCount : 0],
			];

			const header = h(
				'div',
				{ style: { ...row({ justifyContent: 'space-between', alignItems: 'flex-start' }), marginBottom: 14 } },
				h(
					'div',
					null,
					h('div', { style: { fontSize: 18, fontWeight: 600 } }, t('title')),
					h(
						'div',
						{ style: { fontSize: 11.5, color: C.faint, marginTop: 2 } },
						report
							? t('subtitle', { name: (report.profile && report.profile.name) || '—', at: fmtTime(report.generatedAt, t) })
							: t('loading'),
					),
				),
				h(
					'div',
					{ style: row({ gap: 8 }) },
					busy ? h('span', { style: { fontSize: 11.5, color: C.faint } }, t('refreshing')) : null,
					h('button', { type: 'button', style: button(true), onClick: () => load(true), disabled: busy }, t('refresh')),
				),
			);

			const body = [];
			if (error) {
				body.push(
					h(
						'div',
						{ key: 'err', style: { ...card, borderColor: C.err, color: C.err, fontSize: 12 } },
						t('failed'),
						error,
						h('div', { style: { color: C.faint, marginTop: 4 } }, t('errorHint')),
					),
				);
			}
			if (report && report.stale) {
				body.push(h('div', { key: 'stale', style: { ...card, borderColor: C.warn, color: C.warn, fontSize: 12 } }, t('stale'), report.error || ''));
			}
			if (notice) {
				body.push(
					h(
						'div',
						{ key: 'notice', style: { ...card, borderColor: notice.tone === 'err' ? C.err : C.ok, color: notice.tone === 'err' ? C.err : C.ok, fontSize: 12 } },
						notice.text,
					),
				);
			}

			if (!report) {
				if (!error) body.push(h('div', { key: 'loading', style: { color: C.faint, padding: '24px 2px' } }, t('loading')));
			} else {
				const changes = report.changes || {};
				body.push(
					h(
						'div',
						{ key: 'kpi', style: row({ gap: 10, marginBottom: 14, alignItems: 'stretch' }) },
						h(Kpi, { label: t('kpiUpdates'), value: num(changes.updatesAvailable), tone: changes.updatesAvailable ? C.warn : undefined }),
						h(Kpi, { label: t('kpiComments'), value: num(changes.newComments) }),
						h(Kpi, { label: t('kpiMine'), value: num(report.mine ? report.mine.length : 0) }),
						h(Kpi, { label: t('kpiNew'), value: num(changes.newPluginsInCatalog) }),
					),
				);

				body.push(
					h(
						'div',
						{ key: 'tabs', style: row({ gap: 6, marginBottom: 10 }) },
						tabs.map(([id, label, count]) =>
							h(
								'button',
								{
									key: id,
									type: 'button',
									onClick: () => setTab(id),
									style: {
										...button(id === tab),
										background: id === tab ? C.cardHi : 'transparent',
										borderColor: id === tab ? C.line : 'transparent',
										color: id === tab ? C.text : C.dim,
									},
								},
								label,
								count ? h('span', { style: { color: C.faint, marginLeft: 6, fontSize: 11 } }, String(count)) : null,
							),
						),
					),
				);

				if (tab === 'mine') {
					const mine = report.mine || [];
					body.push(
						h(
							'div',
							{ key: 'mine' },
							mine.length
								? mine.map((entry, i) =>
										h(MineCard, {
											key: `${entry.repo}-${i}`,
											entry,
											t,
											onPublish: publish,
											publishing: publishing === entry.name,
											confirming: confirming === entry.name,
										}),
									)
								: h('div', { style: { ...card, color: C.faint } }, t('emptyMine')),
						),
					);
				}

				if (tab === 'installed') {
					const installed = (report.installed || [])
						.slice()
						.sort((a, b) => Number(b.updatable === true) - Number(a.updatable === true));
					body.push(
						h(
							'div',
							{ key: 'installed' },
							installed.length
								? installed.map((item, i) => h(InstalledRow, { key: `${item.name}-${i}`, item, t }))
								: h('div', { style: { ...card, color: C.faint } }, t('emptyInstalled')),
						),
					);
				}

				if (tab === 'trend') {
					const trend = report.trend || {};
					body.push(
						h(
							'div',
							{ key: 'trend' },
							h(
								'button',
								{
									type: 'button',
									onClick: () => setChartOpen((open) => !open),
									'aria-expanded': chartOpen ? 'true' : 'false',
									title: t('chartHint', { n: trend.series?.retentionDays || 365 }),
									style: {
										background: 'none',
										border: 'none',
										font: 'inherit',
										cursor: 'pointer',
										display: 'flex',
										alignItems: 'center',
										gap: 6,
										fontSize: 12,
										color: C.dim,
										textAlign: 'left',
										margin: '4px 2px 6px',
										padding: '2px 0',
									},
								},
								h('span', null, t('sectionAdded', { days: trend.days || 7 })),
								h('span', { style: { fontSize: 9.5, color: C.faint } }, chartOpen ? '▾' : '▸'),
							),
							chartOpen ? h(TrendChart, { series: trend.series, t }) : null,
							h(TrendList, { items: trend.added, t }),
							h('div', { style: { fontSize: 12, color: C.dim, margin: '14px 2px 6px' } }, t('sectionStars')),
							h(TrendList, { items: trend.stars, t }),
							h('div', { style: { fontSize: 12, color: C.dim, margin: '14px 2px 6px' } }, t('sectionDownloads')),
							h(TrendList, { items: trend.downloads, t, showDownloads: true }),
						),
					);
				}

				const sources = report.sources || {};
				body.push(
					h(
						'div',
						{ key: 'footer', style: { marginTop: 16, fontSize: 11, color: C.faint, ...row({ gap: 12, flexWrap: 'wrap' }) } },
						sources.catalog
							? h('span', null, t('catalogLine', { n: num(trendTotal(report)), src: String(sources.catalog).slice(0, 48) }))
							: null,
						h('span', null, sources.githubToken ? t('footerTokenOk') : t('footerToken')),
					),
				);
			}

			return h('div', { style: page }, h('div', { style: inner }, header, body));
		}

		function trendTotal(report) {
			return report && report.trend && typeof report.trend.totalPlugins === 'number' ? report.trend.totalPlugins : null;
		}

		function RadarIcon() {
			return h(
				'svg',
				{ viewBox: '0 0 24 24', width: 18, height: 18, fill: 'none', stroke: 'currentColor', strokeWidth: 1.7, strokeLinecap: 'round' },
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
