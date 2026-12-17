// 一条命令发完一个 DSH 插件：建库 → 提交 →（可选）Release →（可选）投市场目录。
// 提交走 GitHub 的 Git Data API，不经过 git 传输层，所以不要求本地有 .git，也不受 443 被重置影响。
//
//   node tools/dsh-release.mjs --dir plugin-radar
//   node tools/dsh-release.mjs --dir plugin-radar --tag v0.1.0 --asset dist/x.tgz
//   node tools/dsh-release.mjs --dir plugin-radar --category market --en "..." --zh "..." --icon-file assets/icon-180.png
//
// 开关：--dry-run 只打印计划；--no-publish / --no-market 跳过步骤；--private 建私有库。

import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { basename, join, relative, resolve } from 'node:path';

const argv = process.argv.slice(2);
const arg = (n, d) => {
  const i = argv.indexOf(`--${n}`);
  return i >= 0 ? argv[i + 1] : d;
};
const flag = (n) => argv.includes(`--${n}`);

const dir = resolve(arg('dir', '.'));
const pkg = JSON.parse(readFileSync(join(dir, 'package.json'), 'utf8'));
const repo = arg('repo', pkg.name);
const description = arg('description', pkg.description || '');
const isPrivate = flag('private');
const tag = arg('tag');
const notesFile = arg('notes');
const asset = arg('asset');
const category = arg('category');
const en = arg('en');
const zh = arg('zh');
const iconFile = arg('icon-file');
const dryRun = flag('dry-run');
const UPSTREAM = 'awesome-dsh-plugin/awesome-dsh-plugin';

const say = (msg) => console.log(dryRun ? `[dry] ${msg}` : msg);
// 相对路径先按当前目录找，找不到再按插件目录找
const pick = (p) => (p && !existsSync(resolve(p)) && existsSync(resolve(dir, p)) ? resolve(dir, p) : resolve(p));

function token() {
  // 优先用环境变量（插件面板可把 config.githubToken 传进来），其次读 Windows 凭据管理器
  const fromEnv = (process.env.GITHUB_TOKEN || process.env.GH_TOKEN || '').trim();
  if (fromEnv) return fromEnv;
  try {
    const out = execFileSync('git', ['credential', 'fill'], { input: 'protocol=https\nhost=github.com\n', encoding: 'utf8' });
    const line = out.split('\n').find((l) => l.startsWith('password='));
    if (line) return line.slice(9).trim();
  } catch {
    /* git 不在 PATH 或没有凭据 —— 落到下面的报错 */
  }
  throw new Error('没有可用的 GitHub 令牌：先在 config.githubToken 里填写，或在凭据管理器里登录过 github.com');
}

const TOKEN = token();
const HEADERS = {
  authorization: `Bearer ${TOKEN}`,
  accept: 'application/vnd.github+json',
  'user-agent': 'dsh-release',
  'content-type': 'application/json',
};

async function api(path, init = {}) {
  if (dryRun && init.method && init.method !== 'GET') return { status: 200, json: {} };
  const url = path.startsWith('http') ? path : `https://api.github.com${path}`;
  const res = await fetch(url, { ...init, headers: { ...HEADERS, ...(init.headers || {}) } });
  const text = await res.text();
  let json;
  try {
    json = text ? JSON.parse(text) : {};
  } catch {
    json = { raw: text };
  }
  return { status: res.status, json };
}

function whoami() {
  return api('/user').then((r) => {
    if (r.status !== 200) throw new Error(`令牌无效：${r.status}`);
    return r.json.login;
  });
}

const SKIP = new Set(['.git', 'node_modules', '.DS_Store', 'Thumbs.db']);
const MAX_BLOB = 5 * 1024 * 1024;

function walk(root, base = root) {
  const out = [];
  for (const name of readdirSync(root)) {
    if (SKIP.has(name) || name.endsWith('.TMP') || name.endsWith('.bak')) continue;
    const full = join(root, name);
    const st = statSync(full);
    if (st.isDirectory()) out.push(...walk(full, base));
    else if (st.size <= MAX_BLOB) out.push({ path: relative(base, full).split('\\').join('/'), full });
    else console.log(`跳过（>5MB）${relative(base, full)}`);
  }
  return out;
}

// git 对象哈希：sha1("blob <字节数>\0" + 内容)，与 GitHub 的 blob sha 一致
function blobSha(buf) {
  return createHash('sha1').update(`blob ${buf.length}\0`).update(buf).digest('hex');
}

function localTree() {
  return new Map(walk(dir).map((f) => [f.path, blobSha(readFileSync(f.full))]));
}

async function remoteTree(owner) {
  const r = await api(`/repos/${owner}/${repo}/git/trees/main?recursive=1`);
  if (r.status !== 200) return null;
  const map = new Map();
  for (const e of r.json.tree) if (e.type === 'blob') map.set(e.path, e.sha);
  return map;
}

function sameTree(a, b) {
  if (!a || !b || a.size !== b.size) return false;
  for (const [path, sha] of a) if (b.get(path) !== sha) return false;
  return true;
}

async function publish(owner) {
  const local = localTree();
  if (sameTree(local, await remoteTree(owner))) {
    say(`内容无变化，跳过提交（${local.size} 个文件）`);
    return;
  }
  if (dryRun) return say(`将提交 ${local.size} 个文件`);

  // 空仓库不能直接建树，先用 Contents API 塞一个占位提交
  const seed = await api(`/repos/${owner}/${repo}/contents/.gitignore`, {
    method: 'PUT',
    body: JSON.stringify({ message: 'init', content: Buffer.from('node_modules/\n').toString('base64') }),
  });
  if (seed.status >= 300 && seed.status !== 422) throw new Error(`初始化失败：${seed.status} ${JSON.stringify(seed.json).slice(0, 200)}`);

  const tree = [];
  for (const f of walk(dir)) {
    const blob = await api(`/repos/${owner}/${repo}/git/blobs`, {
      method: 'POST',
      body: JSON.stringify({ content: readFileSync(f.full).toString('base64'), encoding: 'base64' }),
    });
    if (blob.status !== 201) throw new Error(`blob 失败 ${f.path}: ${blob.status}`);
    tree.push({ path: f.path, mode: '100644', type: 'blob', sha: blob.json.sha });
  }
  const t = await api(`/repos/${owner}/${repo}/git/trees`, { method: 'POST', body: JSON.stringify({ tree }) });
  if (t.status !== 201) throw new Error(`tree 失败：${t.status} ${JSON.stringify(t.json).slice(0, 200)}`);

  const ref = await api(`/repos/${owner}/${repo}/git/ref/heads/main`);
  const parents = ref.status === 200 ? [ref.json.object.sha] : [];
  const c = await api(`/repos/${owner}/${repo}/git/commits`, {
    method: 'POST',
    body: JSON.stringify({ message: arg('message', `Release ${repo} ${pkg.version || ''}`.trim()), tree: t.json.sha, parents }),
  });
  if (c.status !== 201) throw new Error(`commit 失败：${c.status} ${JSON.stringify(c.json).slice(0, 200)}`);
  const upd = parents.length
    ? await api(`/repos/${owner}/${repo}/git/refs/heads/main`, { method: 'PATCH', body: JSON.stringify({ sha: c.json.sha }) })
    : await api(`/repos/${owner}/${repo}/git/refs`, { method: 'POST', body: JSON.stringify({ ref: 'refs/heads/main', sha: c.json.sha }) });
  if (upd.status >= 300) throw new Error(`更新 ref 失败：${upd.status} ${JSON.stringify(upd.json).slice(0, 200)}`);
  say(`已提交 ${tree.length} 个文件`);
}

async function release(owner) {
  if (dryRun) return say(`将创建 Release ${tag}${asset ? ` 并上传 ${asset}` : ''}`);
  const body = notesFile ? readFileSync(pick(notesFile), 'utf8') : description;
  const rel = await api(`/repos/${owner}/${repo}/releases`, {
    method: 'POST',
    body: JSON.stringify({ tag_name: tag, name: arg('title', `${repo} ${tag}`), body, draft: flag('draft'), prerelease: flag('prerelease') }),
  });
  if (rel.status !== 201) throw new Error(`建 Release 失败：${rel.status} ${JSON.stringify(rel.json).slice(0, 200)}`);
  say(`已发布 ${rel.json.html_url || tag}`);
  if (!asset) return;
  const bin = readFileSync(pick(asset));
  const up = await fetch(`https://uploads.github.com/repos/${owner}/${repo}/releases/${rel.json.id}/assets?name=${encodeURIComponent(basename(asset))}`, {
    method: 'POST',
    headers: { authorization: `Bearer ${TOKEN}`, 'user-agent': 'dsh-release', 'content-type': 'application/octet-stream', 'content-length': String(bin.length) },
    body: bin,
  });
  say(`附件上传 ${up.status}`);
}

async function market(owner) {
  if (!en) throw new Error('投市场需要 --en 描述');
  if (dryRun) return say(`将提交 data/plugins/${owner}__${repo}.yml（category ${category || 'ui'}）并开 PR`);

  let iconUrl;
  if (iconFile) {
    const bin = readFileSync(pick(iconFile));
    const cur = await api(`/repos/${owner}/${repo}/contents/assets/icon-180.png`);
    iconUrl = `https://raw.githubusercontent.com/${owner}/${repo}/main/assets/icon-180.png`;
    if (cur.status === 200 && cur.json.sha === blobSha(bin)) {
      say(`图标未变化 ${iconUrl}`);
    } else {
      const put = await api(`/repos/${owner}/${repo}/contents/assets/icon-180.png`, {
        method: 'PUT',
        body: JSON.stringify({ message: 'Add market icon', content: bin.toString('base64'), ...(cur.status === 200 ? { sha: cur.json.sha } : {}) }),
      });
      if (put.status >= 300) throw new Error(`图标上传失败：${put.status}`);
      say(`图标已更新 ${iconUrl}`);
    }
  }

  const fork = UPSTREAM.split('/')[1];
  const branch = `market/add-${repo}`;
  const path = `data/plugins/${owner}__${repo}.yml`;
  const open = await api(`/repos/${UPSTREAM}/pulls?state=open&head=${owner}:${branch}`);
  const prUrl = Array.isArray(open.json) && open.json[0]?.html_url;
  // 已有未合并的 PR：就地改文件，绝不重建分支（删分支会顺手关掉 PR）
  const onBranch = (await api(`/repos/${owner}/${fork}/contents/${path}?ref=${branch}`)).json.sha;
  if (!prUrl) {
    // 新分支必须从自己 fork 的 head 长出；fork 落后时先同步上游
    await api(`/repos/${owner}/${fork}/merge-upstream`, { method: 'POST', body: JSON.stringify({ branch: 'main' }) });
    const baseSha = (await api(`/repos/${owner}/${fork}/git/ref/heads/main`)).json.object?.sha;
    if (!baseSha) throw new Error('读不到 fork 的 main，先手动同步 fork');
    const existing = await api(`/repos/${owner}/${fork}/git/ref/heads/${branch}`);
    if (existing.status === 200) {
      // 上次的 PR 已合并、分支还留在 fork 里：直接重置到上游 main 再开新 PR
      const reset = await api(`/repos/${owner}/${fork}/git/refs/heads/${branch}`, { method: 'PATCH', body: JSON.stringify({ sha: baseSha, force: true }) });
      if (reset.status >= 300) throw new Error(`重置分支失败：${reset.status} ${JSON.stringify(reset.json).slice(0, 200)}`);
      say(`分支 ${branch} 已重置到上游 main`);
    } else {
      const ref = await api(`/repos/${owner}/${fork}/git/refs`, { method: 'POST', body: JSON.stringify({ ref: `refs/heads/${branch}`, sha: baseSha }) });
      if (ref.status !== 201) throw new Error(`建分支失败：${ref.status} ${JSON.stringify(ref.json).slice(0, 200)}`);
    }
  }

  const yaml = [
    `url: ${arg('url') || `https://github.com/${owner}/${repo}`}`,
    `name: ${owner}/${repo}`,
    `category: ${category || 'ui'}`,
    ...(iconUrl ? [`icon: ${iconUrl}`] : []),
    'description:',
    `  en: '${en.replace(/'/g, "''")}'`,
    ...(zh ? [`  zh: '${zh.replace(/'/g, "''")}'`] : []),
    '',
  ].join('\n');

  const ymlBuf = Buffer.from(yaml);
  if (onBranch && onBranch === blobSha(ymlBuf)) {
    say(`${path} 未变化`);
    if (prUrl) return say(`PR 已存在：${prUrl}`);
  }
  const put = await api(`/repos/${owner}/${fork}/contents/${path}`, {
    method: 'PUT',
    body: JSON.stringify({ message: `Add ${owner}/${repo}`, content: Buffer.from(yaml).toString('base64'), branch, ...(onBranch ? { sha: onBranch } : {}) }),
  });
  if (put.status >= 300) throw new Error(`写入 ${path} 失败：${put.status} ${JSON.stringify(put.json).slice(0, 200)}`);
  say(`已提交 ${path}`);

  if (prUrl) {
    say(`PR 已存在：${prUrl}（已就地更新）`);
    return;
  }
  const pr = await api(`/repos/${UPSTREAM}/pulls`, {
    method: 'POST',
    body: JSON.stringify({
      title: `Add ${owner}/${repo}`,
      head: `${owner}:${branch}`,
      base: 'main',
      body: [`Adds a DSH plugin that ${en.replace(/\.$/, '').toLowerCase()}.`, '', `Repo: https://github.com/${owner}/${repo}`].join('\n'),
    }),
  });
  if (pr.status !== 201) throw new Error(`开 PR 失败：${pr.status} ${JSON.stringify(pr.json).slice(0, 300)}`);
  say(`PR: ${pr.json.html_url}`);
}

// ---- 主流程 ----
const owner = await whoami();
console.log(`目标：${owner}/${repo}（${dir}）`);

if (!flag('no-publish')) {
  const info = await api(`/repos/${owner}/${repo}`);
  if (info.status === 404) {
    const created = await api('/user/repos', { method: 'POST', body: JSON.stringify({ name: repo, private: isPrivate, description, auto_init: false }) });
    if (created.status !== 201) throw new Error(`建库失败：${created.status} ${JSON.stringify(created.json).slice(0, 300)}`);
    say(`已创建仓库 ${owner}/${repo}`);
  } else if (info.status === 200) {
    say(`仓库已存在 ${info.json.html_url}`);
  } else {
    throw new Error(`读取仓库失败：${info.status}`);
  }
  await publish(owner);
}

if (tag) await release(owner);
if (category) await market(owner);

if (!dryRun) console.log(`完成 → https://github.com/${owner}/${repo}`);
