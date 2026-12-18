'use strict';

// 香港备用资料源。主源为公开的香港民生资讯历史页，页面明确标注资料来自 HKJC。
// 这里只负责读取和严格校验，不修改 archive.json，也不把某一期号码写死。
const SOURCES = Object.freeze([
  'https://homehk.org/marksix'
]);

function parseHomeHK(html) {
  const text = String(html || '').replace(/\\"/g, '"');
  const out = [], seen = new Set();
  // homehk embeds the current history as JSON in a Next.js data script.
  const re = /\{"drawNo":"(\d{2}\/\d{3})","drawDate":"(\d{4}-\d\d-\d\d)","numbers":\[(.*?)\],"specialNumber":"(\d{1,2})"/g;
  let m;
  while ((m = re.exec(text))) {
    const nums = [...m[3].matchAll(/"(\d{1,2})"/g)].map(x => Number(x[1]));
    if (nums.length !== 6) continue;
    const row = [m[1], m[2], ...nums, Number(m[4])];
    if (seen.has(row[0])) {
      const old = out.find(x => x[0] === row[0]);
      if (JSON.stringify(old) !== JSON.stringify(row)) throw new Error('香港备用源期号内容冲突：' + row[0]);
      continue;
    }
    seen.add(row[0]); out.push(row);
  }
  // The page's current card is also exposed in the description meta tag even
  // when the embedded history list is a cached older window.
  const meta = text.match(/第\s*(\d{2}\/\d{3})\s*期（(\d{4}-\d\d-\d\d)）六合彩攪珠結果：\s*([\d\s]+)，特別號碼\s*(\d{1,2})/);
  if (meta) {
    const nums = meta[3].trim().split(/\s+/).map(Number);
    if (nums.length === 6) {
      const row = [meta[1], meta[2], ...nums, Number(meta[4])];
      const old = out.find(x => x[0] === row[0]);
      if (old && JSON.stringify(old) !== JSON.stringify(row)) throw new Error('香港备用源当前期内容冲突：' + row[0]);
      if (!old) out.push(row);
    }
  }
  if (!out.length) throw new Error('香港备用源未找到历史记录');
  return out.sort((a, b) => a[1].localeCompare(b[1]) || a[0].localeCompare(b[0], 'en', { numeric: true }));
}

function same(a, b) { return JSON.stringify(a) === JSON.stringify(b); }
function validateRows(rows) {
  const seen = new Map();
  for (const row of rows) {
    if (!Array.isArray(row) || row.length !== 9) throw new Error('香港备用源记录结构无效');
    if (!/^\d{2}\/\d{3}$/.test(row[0]) || !/^\d{4}-\d\d-\d\d$/.test(row[1])) throw new Error('香港备用源期号或日期无效');
    const ns = row.slice(2).map(Number);
    if (ns.some(n => !Number.isInteger(n) || n < 1 || n > 49) || new Set(ns).size !== 7) throw new Error('香港备用源号码无效');
    if (seen.has(row[0]) && !same(seen.get(row[0]), row)) throw new Error('香港备用源期号冲突：' + row[0]);
    seen.set(row[0], row);
  }
  return [...seen.values()].sort((a, b) => a[1].localeCompare(b[1]) || a[0].localeCompare(b[0], 'en', { numeric: true }));
}

async function read(url, timeout = 16000) {
  const r = await fetch(url, { redirect: 'error', cache: 'no-store', signal: AbortSignal.timeout(timeout), headers: { 'user-agent': 'number-notes-hk-fallback/1.0' } });
  if (!r.ok) throw new Error('HTTP ' + r.status);
  const text = await r.text(); if (text.length > 4000000) throw new Error('香港备用源响应过大');
  return text;
}

async function fetchHK(base) {
  if (!Array.isArray(base) || base.length < 3) throw new Error('香港备用源需要至少三条本地记录');
  require('./sync-feed.js');
  const observed = validateRows(parseHomeHK(await read(SOURCES[0])));
  const primary = DrawFeed.parse(observed.map(row=>[row[0].replace('/',''),...row.slice(1)].join(',')).join('\n'),'hk');
  // append enforces three-row overlap, contiguous issue/date and all number checks.
  return DrawFeed.append(base, primary, 'hk');
}

module.exports = { SOURCES, parseHomeHK, validateRows, fetchHK };
