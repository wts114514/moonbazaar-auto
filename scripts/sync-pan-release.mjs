#!/usr/bin/env node
// ============================================================
// 发布同步脚本：把 GitHub Release 产物同步到 Cloud-R2pan 网盘并更新 latest.yml
// - 优先使用 Cloud-R2pan v2「版本目录」接口：/api/sync/update/file + /update/<version>/<file>
// - 若线上网盘尚未部署 v2，则安全回退到现有 /api/sync/upload + /api/sync/publish（每次上传生成新 id，不覆盖历史版本，不调用 cleanup）
// - latest.yml 的 path/url 必须为 https://pan.moonbazaar.de5.net/... 国内直链；sha512 由真实 exe 计算；严禁包含便携版
// - 所有凭据仅从环境变量读取：R2PAN_SYNC_TOKEN（必需）、UPDATE_ADMIN_TOKEN（可选）
//
// 用法：
//   node scripts/sync-pan-release.mjs --dist ./dist --version 1.0.15 --tag v1.0.15 \
//     --notes-file ./RELEASE_NOTES-1.0.15.md --manifest ./pan-manifest-1.0.15.json --latest-out ./latest.yml
// ============================================================
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { pathToFileURL } from 'node:url';

export const PAN_BASE_DEFAULT = 'https://pan.moonbazaar.de5.net';
const GITHUB_REPO = 'wts114514/moonbazaar-auto';

function parseArgs(argv) {
  const out = {};
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (!a.startsWith('--')) continue;
    const key = a.slice(2);
    if (key === 'check-only' || key === 'help') { out[key] = true; continue; }
    const val = argv[i + 1];
    if (val === undefined || val.startsWith('--')) { out[key] = true; continue; }
    out[key] = val;
    i++;
  }
  return out;
}

function sha256(buf) { return crypto.createHash('sha256').update(buf).digest('hex'); }
function sha512Base64(buf) { return crypto.createHash('sha512').update(buf).digest('base64'); }

function semverParts(v) { return String(v).replace(/^v/, '').split('.').map(n => parseInt(n, 10) || 0); }
function isValidVersion(v) { return /^\d+\.\d+\.\d+(?:[-+][0-9A-Za-z.-]+)?$/.test(v); }

function readFileOrThrow(p, label) {
  if (!fs.existsSync(p)) throw new Error(`缺少${label}: ${p}`);
  return fs.readFileSync(p);
}

function buildLatestYml({ version, installerName, installerUrl, size, sha512, releaseDate }) {
  if (/portable/i.test(installerName) || /portable/i.test(installerUrl)) {
    throw new Error('latest.yml 严禁包含便携版');
  }
  if (!/^https:\/\/pan\.moonbazaar\.de5\.net\/update\//.test(installerUrl) && !/^https:\/\/pan\.moonbazaar\.de5\.net\/s\//.test(installerUrl)) {
    throw new Error(`latest.yml URL 必须是 pan.moonbazaar.de5.net 国内直链: ${installerUrl}`);
  }
  return [
    `version: ${version}`,
    'files:',
    `  - url: ${installerUrl}`,
    `    sha512: ${sha512}`,
    `    size: ${size}`,
    `path: ${installerUrl}`,
    `sha512: ${sha512}`,
    `releaseDate: '${releaseDate}'`,
    '',
  ].join('\n');
}

/** 校验 latest.yml 内容（要求 path/url 为网盘直链、sha512 与真实 exe 一致、不含便携版） */
export function validateLatestYmlText(ymlText, { version, installerSha512, installerSize }) {
  const errors = [];
  if (!/^version:\s*([^\s]+)\s*$/m.test(ymlText) || (ymlText.match(/^version:\s*([^\s]+)\s*$/m) || [])[1] !== version) errors.push('version_mismatch');
  if (/portable/i.test(ymlText)) errors.push('portable_in_latest_yml');
  const urls = [...ymlText.matchAll(/^\s*(?:-\s*)?(?:url|path):\s*(\S+)\s*$/gm)].map(m => m[1].replace(/^['"]|['"]$/g, ''));
  const allowed = /^https:\/\/pan\.moonbazaar\.de5\.net\/(update\/[^/]+\/|s\/[^/]+\/download$)/;
  if (urls.length === 0) errors.push('no_url');
  for (const u of urls) {
    if (!allowed.test(u)) errors.push(`url_not_domestic_direct:${u}`);
  }
  const shas = [...ymlText.matchAll(/^\s*sha512:\s*(\S+)\s*$/gm)].map(m => m[1].replace(/^['"]|['"]$/g, ''));
  if (shas.length === 0 || shas.some(s => s !== installerSha512)) errors.push('sha512_mismatch');
  const sizes = [...ymlText.matchAll(/^\s*size:\s*(\d+)\s*$/gm)].map(m => Number(m[1]));
  if (installerSize && (sizes.length === 0 || sizes.some(s => s !== installerSize))) errors.push('size_mismatch');
  if (!/^path:\s*https:\/\/pan\.moonbazaar\.de5\.net\//m.test(ymlText)) errors.push('path_not_domestic');
  return { ok: errors.length === 0, errors };
}

export function discoverArtifacts(distDir, version, notesFile) {
  if (!isValidVersion(version)) throw new Error(`非法版本号: ${version}`);
  const installer = `MoonBazaarHelper-Setup-${version}.exe`;
  const aliases = [
    `moonbazaar-helper-Setup-${version}.exe`,
    `moonbazaar-helper.Setup.${version}.exe`,
  ];
  const portableCandidates = [
    `MoonBazaarHelper-Portable-${version}.exe`,
    `MoonBazaarHelper-Portable-${version}.zip`,
  ];
  const portable = portableCandidates.find(n => fs.existsSync(path.join(distDir, n)));
  if (!portable) throw new Error(`缺少便携版产物（应为 ${portableCandidates.join(' 或 ')}）`);
  const installerPath = path.join(distDir, installer);
  if (!fs.existsSync(installerPath)) throw new Error(`缺少安装版主产物: ${installerPath}`);
  const items = [];
  for (const name of [installer, ...aliases]) {
    const p = path.join(distDir, name);
    if (!fs.existsSync(p)) throw new Error(`缺少安装版别名产物: ${p}`);
    items.push({ role: name === installer ? 'installer' : 'alias', name, path: p, buf: fs.readFileSync(p) });
  }
  const installerSha = sha256(items[0].buf);
  for (const it of items.slice(1)) {
    if (sha256(it.buf) !== installerSha) throw new Error(`别名 exe 内容与主安装包不一致: ${it.name}`);
  }
  let notesName = `RELEASE_NOTES-${version}.md`;
  let notesBuf;
  if (notesFile && fs.existsSync(notesFile)) {
    notesBuf = fs.readFileSync(notesFile);
    notesName = `RELEASE_NOTES-${version}.md`;
  } else {
    const existing = path.join(distDir, notesName);
    notesBuf = fs.existsSync(existing)
      ? fs.readFileSync(existing)
      : Buffer.from(`## MoonBazaar Helper v${version}\n\n详见 GitHub Release: https://github.com/${GITHUB_REPO}/releases/tag/v${version}\n`, 'utf8');
  }
  const pName = portable;
  const pBuf = fs.readFileSync(path.join(distDir, pName));
  return {
    installer: items[0],
    aliases: items.slice(1),
    portable: { role: 'portable', name: pName, path: path.join(distDir, pName), buf: pBuf },
    notes: { role: 'notes', name: notesName, path: notesFile || path.join(distDir, notesName), buf: notesBuf },
  };
}

async function fetchWithTimeout(url, opts = {}, timeoutMs = 15000) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try { return await fetch(url, { ...opts, signal: ctrl.signal }); }
  finally { clearTimeout(timer); }
}

async function requestWithRetry(url, optsFactory, { retries = 2, timeoutMs = 60000 } = {}) {
  let lastErr;
  for (let attempt = 0; attempt <= retries; attempt++) {
    try {
      const res = await fetchWithTimeout(url, typeof optsFactory === 'function' ? optsFactory() : optsFactory, timeoutMs);
      if ((res.status === 429 || res.status >= 500) && attempt < retries) {
        await res.arrayBuffer().catch(() => {});
        await new Promise(r => setTimeout(r, 1000 * (attempt + 1)));
        continue;
      }
      return res;
    } catch (e) {
      lastErr = e;
      if (attempt < retries) { await new Promise(r => setTimeout(r, 1000 * (attempt + 1))); continue; }
      throw lastErr;
    }
  }
  throw lastErr || new Error('request failed');
}

function authHeaders(token) {
  return { Authorization: `Bearer ${token}` };
}

async function detectPanCapabilities(base) {
  try {
    const res = await fetchWithTimeout(`${base}/update/capabilities`, { headers: { Accept: 'application/json' } }, 8000);
    if (!res.ok) return null;
    const j = await res.json();
    if (j && j.ok === true && Number(j.api) >= 2) return j;
  } catch (e) { /* 旧版网盘无此路由 */ }
  return null;
}

async function uploadV2(base, token, version, item) {
  const res = await requestWithRetry(`${base}/api/sync/update/file`, () => ({
    method: 'POST',
    headers: {
      ...authHeaders(token),
      'X-Version': version,
      'X-File-Name': encodeURIComponent(item.name),
      'Content-Type': 'application/octet-stream',
      'Content-Length': String(item.buf.length),
    },
    body: item.buf,
  }), { timeoutMs: 180000 });
  const text = await res.text();
  let j;
  try { j = JSON.parse(text); } catch { throw new Error(`上传 ${item.name} 响应非 JSON (HTTP ${res.status}): ${text.slice(0, 200)}`); }
  if (!res.ok || !j.ok) throw new Error(`上传 ${item.name} 失败 (HTTP ${res.status}): ${text.slice(0, 300)}`);
  return { name: item.name, url: j.url || `${base}/update/${version}/${encodeURIComponent(item.name)}`, size: j.size ?? item.buf.length };
}

async function uploadLegacy(base, token, version, item, publicBase = base) {
  const up = await requestWithRetry(`${base}/api/sync/upload`, () => ({
    method: 'POST',
    headers: {
      ...authHeaders(token),
      'X-File-Name': encodeURIComponent(item.name),
      'Content-Type': 'application/octet-stream',
      'Content-Length': String(item.buf.length),
    },
    body: item.buf,
  }), { timeoutMs: 180000 });
  const upText = await up.text();
  let j;
  try { j = JSON.parse(upText); } catch { throw new Error(`上传 ${item.name} 响应非 JSON (HTTP ${up.status}): ${upText.slice(0, 200)}`); }
  if (!up.ok || !j.ok || !j.id) throw new Error(`上传 ${item.name} 失败 (HTTP ${up.status}): ${upText.slice(0, 300)}`);
  const pub = await requestWithRetry(`${base}/api/sync/publish`, () => ({
    method: 'POST',
    headers: { ...authHeaders(token), 'Content-Type': 'application/json' },
    body: JSON.stringify({
      file_id: j.id,
      market_title: `MoonBazaar Helper v${version} · ${item.name}`,
      market_desc: `v${version} 发布产物（${item.role}，历史版本目录不覆盖）`,
    }),
  }), { timeoutMs: 30000 });
  const pubText = await pub.text();
  let pj;
  try { pj = JSON.parse(pubText); } catch { throw new Error(`发布 ${item.name} 响应非 JSON (HTTP ${pub.status})`); }
  if (!pub.ok || !pj.ok || !pj.url) throw new Error(`发布 ${item.name} 失败 (HTTP ${pub.status}): ${pubText.slice(0, 300)}`);
  const directUrl = `${publicBase}${pj.url}/download`;
  return { name: item.name, fileId: j.id, shareId: pj.id, shareUrl: pj.url, url: directUrl, size: j.size ?? item.buf.length };
}

async function verifyRemoteHead(url, expectedSize) {
  try {
    const res = await requestWithRetry(url, () => ({ method: 'HEAD' }), { retries: 1, timeoutMs: 20000 });
    if (res.status >= 400) throw new Error(`HTTP ${res.status}`);
    const len = Number(res.headers.get('content-length') || 0);
    if (expectedSize && len && len !== expectedSize) throw new Error(`size mismatch remote=${len} local=${expectedSize}`);
    return true;
  } catch (e) {
    throw new Error(`直链校验失败 ${url}: ${e.message}`);
  }
}

async function notifyAdmin(info) {
  const token = process.env.UPDATE_ADMIN_TOKEN;
  const apiBase = (process.env.UPDATE_API_BASE || 'https://api.moonbazaar.de5.net').replace(/\/+$/, '');
  if (!token) { console.log('[admin] 未设置 UPDATE_ADMIN_TOKEN，跳过 Worker KV 更新（Worker 仍会有内置默认值）'); return false; }
  try {
    const res = await fetchWithTimeout(`${apiBase}/api/admin/update-info`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ token, info }),
    }, 15000);
    const text = await res.text();
    if (!res.ok) { console.warn(`[admin] 更新 Worker 版本信息失败 HTTP ${res.status}: ${text.slice(0, 200)}`); return false; }
    console.log('[admin] Worker 版本信息已更新:', text.slice(0, 200));
    return true;
  } catch (e) {
    console.warn('[admin] 更新 Worker 版本信息异常:', e.message);
    return false;
  }
}

export async function syncRelease(opts) {
  const {
    distDir, version, tag = `v${version}`, notesFile, manifestPath, latestOut,
    base = process.env.PAN_BASE_URL || PAN_BASE_DEFAULT, apiBase: rawApiBase = process.env.PAN_API_BASE || '',
    token = process.env.R2PAN_SYNC_TOKEN,
    checkOnly = false,
  } = opts;
  const apiBase = String(rawApiBase || base).replace(/\/+$/, '');
  const publicBase = String(base).replace(/\/+$/, '');
  if (!checkOnly && !token) throw new Error('缺少环境变量 R2PAN_SYNC_TOKEN');
  if (!fs.existsSync(distDir)) throw new Error(`dist 目录不存在: ${distDir}`);

  const art = discoverArtifacts(distDir, version, notesFile);
  const installerBuf = art.installer.buf;
  const installerSha256 = sha256(installerBuf);
  const installerSha512 = sha512Base64(installerBuf);
  const installerSize = installerBuf.length;

  const capabilities = checkOnly ? { api: 2, versionedDirectories: true } : await detectPanCapabilities(apiBase);
  const mode = capabilities ? 'v2-versioned-directory' : 'legacy-upload-publish';
  console.log(`[pan-sync] version=${version} tag=${tag} mode=${mode} base=${publicBase} api=${apiBase}`);
  console.log(`[pan-sync] installer=${art.installer.name} size=${installerSize} sha256=${installerSha256} sha512=${installerSha512}`);

  if (checkOnly) {
    const yml = buildLatestYml({
      version, installerName: art.installer.name,
      installerUrl: `${publicBase}/update/${version}/${encodeURIComponent(art.installer.name)}`,
      size: installerSize, sha512: installerSha512, releaseDate: new Date().toISOString(),
    });
    const check = validateLatestYmlText(yml, { version, installerSha512, installerSize });
    if (!check.ok) throw new Error('latest.yml 校验失败: ' + check.errors.join(', '));
    console.log('[pan-sync] check-only 通过（未上传）');
    return { version, tag, mode: 'check-only', latestYml: yml, files: {
      installer: { name: art.installer.name, url: `${publicBase}/update/${version}/${art.installer.name}`, size: installerSize, sha256: installerSha256, sha512: installerSha512 },
      aliases: art.aliases.map(a => ({ name: a.name, size: a.buf.length, sha256: sha256(a.buf) })),
      portable: { name: art.portable.name, size: art.portable.buf.length, sha256: sha256(art.portable.buf) },
      notes: { name: art.notes.name, size: art.notes.buf.length },
    } };
  }

  const manifest = {
    version, tag, base: publicBase, apiBase, mode,
    generatedAt: new Date().toISOString(),
    installer: { name: art.installer.name, size: installerSize, sha256: installerSha256, sha512: installerSha512 },
    aliases: [],
    portable: { name: art.portable.name, size: art.portable.buf.length, sha256: sha256(art.portable.buf) },
    notes: { name: art.notes.name, size: art.notes.buf.length, sha256: sha256(art.notes.buf) },
    latestYml: null,
    immutableHistory: true,
  };

  let installerUrl;
  let portableUrl;
  const uploadOrder = [art.installer, ...art.aliases, art.portable, art.notes];

  if (mode === 'v2-versioned-directory') {
    // 禁止覆盖历史版本目录：若版本目录已存在任一安装包（含已定版），直接拒绝
    const probe = await fetchWithTimeout(`${apiBase}/update/${version}/${encodeURIComponent(art.installer.name)}`, { method: 'HEAD' }, 10000);
    if (probe.status === 200) throw new Error(`版本目录 ${version} 已存在历史产物，禁止覆盖`);
    for (const item of uploadOrder) {
      const r = await uploadV2(apiBase, token, version, item);
      const publicUrl = `${publicBase}/update/${version}/${encodeURIComponent(item.name)}`;
      if (item.role === 'installer') { installerUrl = publicUrl; manifest.installer.url = publicUrl; }
      else if (item.role === 'alias') manifest.aliases.push({ name: item.name, url: publicUrl, size: r.size, sha256: sha256(item.buf) });
      else if (item.role === 'portable') { portableUrl = publicUrl; manifest.portable.url = publicUrl; }
      else if (item.role === 'notes') manifest.notes.url = publicUrl;
      console.log(`[pan-sync] uploaded ${item.name} -> ${publicUrl}`);
    }
  } else {
    for (const item of uploadOrder) {
      const r = await uploadLegacy(apiBase, token, version, item, publicBase);
      // 仅对关键产物做一次 HEAD 直链校验（走 API 域避免自定义域 CDN 挑战），避免同一 IP 触发重复下载统计
      if (item.role === 'installer' || item.role === 'portable') await verifyRemoteHead(`${apiBase}${r.shareUrl}/download`, r.size);
      if (item.role === 'installer') { installerUrl = r.url; manifest.installer.url = r.url; manifest.installer.shareUrl = r.shareUrl; manifest.installer.fileId = r.fileId; manifest.installer.verified = true; }
      else if (item.role === 'alias') manifest.aliases.push({ name: item.name, url: r.url, shareUrl: r.shareUrl, size: r.size, sha256: sha256(item.buf), verified: false });
      else if (item.role === 'portable') { portableUrl = r.url; manifest.portable.url = r.url; manifest.portable.shareUrl = r.shareUrl; manifest.portable.verified = true; }
      else if (item.role === 'notes') { manifest.notes.url = r.url; manifest.notes.shareUrl = r.shareUrl; }
      console.log(`[pan-sync] uploaded+published ${item.name} -> ${r.url}`);
    }
  }

  const releaseDate = new Date().toISOString();
  const latestYml = buildLatestYml({
    version, installerName: art.installer.name, installerUrl,
    size: installerSize, sha512: installerSha512, releaseDate,
  });
  const check = validateLatestYmlText(latestYml, { version, installerSha512, installerSize });
  if (!check.ok) throw new Error('latest.yml 校验失败: ' + check.errors.join(', '));

  let latestYmlUrl;
  if (mode === 'v2-versioned-directory') {
    const ymlItem = { role: 'latest-yml', name: 'latest.yml', buf: Buffer.from(latestYml, 'utf8') };
    await uploadV2(apiBase, token, version, ymlItem);
    const fin = await requestWithRetry(`${apiBase}/api/sync/update/latest`, () => ({
      method: 'POST',
      headers: { ...authHeaders(token), 'Content-Type': 'application/json' },
      body: JSON.stringify({ version, latestYml }),
    }), { timeoutMs: 30000 });
    const finText = await fin.text();
    if (!fin.ok) throw new Error(`更新 latest.yml 失败 (HTTP ${fin.status}): ${finText.slice(0, 300)}`);
    latestYmlUrl = `${publicBase}/update/latest.yml`;
  } else {
    const ymlItem = { role: 'latest-yml', name: 'latest.yml', buf: Buffer.from(latestYml, 'utf8') };
    const r = await uploadLegacy(apiBase, token, version, ymlItem, publicBase);
    latestYmlUrl = r.url;
    await verifyRemoteHead(`${apiBase}${r.shareUrl}/download`, r.size);
  }
  manifest.latestYml = { name: 'latest.yml', url: latestYmlUrl, size: Buffer.byteLength(latestYml), sha256: sha256(Buffer.from(latestYml, 'utf8')), content: latestYml };

  const githubBase = `https://github.com/${GITHUB_REPO}/releases`;
  await notifyAdmin({
    version,
    downloadUrl: installerUrl,
    proxyUrl: installerUrl,
    portableUrl,
    latestYmlUrl,
    githubUrl: `${githubBase}/latest`,
    githubDownloadUrl: `${githubBase}/download/${tag}/${art.installer.name}`,
    githubPortableUrl: `${githubBase}/download/${tag}/${art.portable.name}`,
  });

  if (latestOut) { fs.mkdirSync(path.dirname(path.resolve(latestOut)), { recursive: true }); fs.writeFileSync(latestOut, latestYml, 'utf8'); }
  if (manifestPath) { fs.mkdirSync(path.dirname(path.resolve(manifestPath)), { recursive: true }); fs.writeFileSync(manifestPath, JSON.stringify(manifest, null, 2), 'utf8'); }
  console.log('[pan-sync] mapping:', JSON.stringify({
    installerUrl, portableUrl, latestYmlUrl,
    aliases: manifest.aliases.map(a => a.url),
  }, null, 2));
  return { ...manifest, latestYmlText: latestYml };
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  if (args.help) {
    console.log('用法: node scripts/sync-pan-release.mjs --dist <dir> --version <x.y.z> [--tag vx.y.z] [--notes-file <md>] [--manifest <json>] [--latest-out <yml>] [--base URL] [--check-only]');
    return;
  }
  const version = args.version || (args.tag ? String(args.tag).replace(/^v/, '') : '');
  const distDir = path.resolve(args.dist || 'dist');
  if (!version) throw new Error('必须提供 --version 或 --tag');
  const result = await syncRelease({
    distDir, version, tag: args.tag || `v${version}`,
    notesFile: args['notes-file'] ? path.resolve(args['notes-file']) : undefined,
    manifestPath: args.manifest ? path.resolve(args.manifest) : undefined,
    latestOut: args['latest-out'] ? path.resolve(args['latest-out']) : undefined,
    base: args.base || process.env.PAN_BASE_URL || PAN_BASE_DEFAULT,
    apiBase: args['api-base'] || process.env.PAN_API_BASE || '',
    token: process.env.R2PAN_SYNC_TOKEN,
    checkOnly: !!args['check-only'],
  });
  console.log('PAN_SYNC_RESULT=' + JSON.stringify({
    version: result.version, mode: result.mode,
    installerUrl: result.installer?.url || '',
    portableUrl: result.portable?.url || '',
    latestYmlUrl: result.latestYml?.url || '',
  }));
}

if (import.meta.url === pathToFileURL(process.argv[1] || '').href) {
  main().catch((e) => { console.error('[pan-sync] 失败:', e.message); process.exit(1); });
}
