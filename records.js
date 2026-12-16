(function (root) {
  'use strict';

  const RED = new Set([1, 2, 7, 8, 12, 13, 18, 19, 23, 24, 29, 30, 34, 35, 40, 45, 46]);
  const BLUE = new Set([3, 4, 9, 10, 14, 15, 20, 25, 26, 31, 36, 37, 41, 42, 47, 48]);
  const ZODIACS = ['鼠', '牛', '虎', '兔', '龙', '蛇', '马', '羊', '猴', '鸡', '狗', '猪'];

  // Lunar New Year dates. A date before the listed boundary belongs to the previous zodiac year.
  const NEW_YEAR = {
    2002: '2002-02-12', 2003: '2003-02-01', 2004: '2004-01-22', 2005: '2005-02-09',
    2006: '2006-01-29', 2007: '2007-02-18', 2008: '2008-02-07', 2009: '2009-01-26',
    2010: '2010-02-14', 2011: '2011-02-03', 2012: '2012-01-23', 2013: '2013-02-10',
    2014: '2014-01-31', 2015: '2015-02-19', 2016: '2016-02-08', 2017: '2017-01-28',
    2018: '2018-02-16', 2019: '2019-02-05', 2020: '2020-01-25', 2021: '2021-02-12',
    2022: '2022-02-01', 2023: '2023-01-22', 2024: '2024-02-10', 2025: '2025-01-29',
    2026: '2026-02-17', 2027: '2027-02-06', 2028: '2028-01-26', 2029: '2029-02-13',
    2030: '2030-02-03'
  };

  function fail(line, message) { throw new Error('第' + line + '行：' + message); }

  function tokenize(src) {
    const out = []; let buf = ''; let quoted = false;
    for (let i = 0; i < src.length; i++) {
      const ch = src[i];
      if (ch === '"') {
        if (quoted && src[i + 1] === '"') { buf += '"'; i++; }
        else quoted = !quoted;
      } else if (!quoted && /[\s,，+]/.test(ch)) {
        if (buf) { out.push(buf); buf = ''; }
      } else buf += ch;
    }
    if (quoted) throw new Error('CSV 引号未闭合');
    if (buf) out.push(buf);
    return out;
  }

  function validDate(s) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
    const d = new Date(s + 'T00:00:00Z');
    return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s;
  }

  function parse(text) {
    if (typeof text !== 'string') throw new Error('导入内容必须是文本');
    const rows = [];
    const lines = text.replace(/^\uFEFF/, '').split(/\r?\n/);
    lines.forEach((raw, index) => {
      const line = index + 1;
      const src = raw.trim();
      if (!src || /^(#|\/\/)/.test(src)) return;
      if (/^(期号|期數)(?:[\s,，+]|$)/.test(src)) return;
      let tokens;
      try { tokens = tokenize(src); } catch (e) { fail(line, e.message); }
      if (tokens.length < 9) {
        // Permit common column headings, but reject every other non-empty line.
        if (/^(期号|期數|日期|号码|號碼|正码|正碼|特别|特別)(?:[\s,，+]|$)/.test(src) && !/\d/.test(src)) return;
        fail(line, '需要期号、日期和7个号码');
      }
      const issue = tokens[0];
      if (!/^[a-z0-9][a-z0-9./_-]{0,39}$/i.test(issue)) fail(line, '期号含有不允许的字符');
      const date = tokens[1];
      if (!validDate(date)) fail(line, '日期无效，应为真实的 YYYY-MM-DD');
      const nums = tokens.slice(2).map((v) => {
        if (!/^\d{1,2}$/.test(v)) fail(line, '号码必须是1至49的整数');
        const n = Number(v);
        if (n < 1 || n > 49) fail(line, '号码必须介于1至49');
        return n;
      });
      if (nums.length !== 7) fail(line, '需要恰好7个号码');
      if (new Set(nums).size !== 7) fail(line, '同一期号码不能重复');
      rows.push([issue, date, ...nums.slice(0, 6).sort((a, b) => a - b), nums[6]]);
    });
    return rows;
  }

  function key(row) { return String(row[0]); }
  function same(a, b) { return JSON.stringify(a) === JSON.stringify(b); }

  function merge(base, incoming) {
    const oldRows = Array.isArray(base) ? base.map((r) => r.slice()) : [];
    const all = oldRows.slice();
    const byIssue = new Map(all.map((r) => [key(r), r]));
    const byDate = new Map(all.map((r) => [r[1], r]));
    let added = 0, skipped = 0;
    const conflicts = [];
    for (const next of (incoming || [])) {
      const prior = byIssue.get(key(next));
      const datePrior = byDate.get(next[1]);
      if (prior) {
        if (same(prior, next)) skipped++;
        else conflicts.push({ old: prior.slice(), next: next.slice(), reason: '同一期号数据不同' });
        continue;
      }
      if (datePrior && datePrior[0] !== next[0]) {
        conflicts.push({ old: datePrior.slice(), next: next.slice(), reason: '同一天对应多个期号' });
        continue;
      }
      all.push(next.slice()); byIssue.set(key(next), next); byDate.set(next[1], next); added++;
    }
    all.sort((a, b) => a[1].localeCompare(b[1]) || a[0].localeCompare(b[0], 'en', { numeric: true }));
    const gaps = [];
    const groups = new Map();
    for (const r of all) {
      // Only separated issue IDs have a safe year/sequence boundary. Plain numeric
      // IDs are deliberately excluded so 2026365 and 2027001 cannot look adjacent.
      const m = /^(.+[\/.-])(\d+)$/.exec(r[0]);
      if (!m) continue;
      const prefix = m[1];
      if (!groups.has(prefix)) groups.set(prefix, []);
      groups.get(prefix).push({ n: Number(m[2]), raw: r[0] });
    }
    for (const [prefix, vals] of groups) {
      vals.sort((a, b) => a.n - b.n);
      for (let i = 1; i < vals.length; i++) if (vals[i].n > vals[i - 1].n + 1) {
        const width = Math.max(String(vals[i - 1].raw).split(/[\/.-]/).pop().length, String(vals[i].raw).split(/[\/.-]/).pop().length);
        const pad = (n) => String(n).padStart(width, '0');
        gaps.push(prefix + pad(vals[i - 1].n + 1) + '至' + prefix + pad(vals[i].n - 1));
      }
    }
    return { rows: all, added, skipped, conflicts, gaps };
  }

  function lunarYearOf(isoDate) {
    if (!validDate(isoDate)) throw Error('日期格式无效。');
    const y=+isoDate.slice(0,4);
    return y-Number(Boolean(NEW_YEAR[y]&&isoDate<NEW_YEAR[y]));
  }

  function zodiac(n, isoDate) {
    if (!Number.isInteger(n) || n < 1 || n > 49) throw new Error('号码必须介于1至49');
    if (!validDate(isoDate)) throw new Error('日期无效，应为真实的 YYYY-MM-DD');
    const lunarYear = lunarYearOf(isoDate);
    // Horse is the 2026 zodiac year. Number 1 is Horse in the supplied 2026 card.
    const yearIndex = ((lunarYear - 2026) % 12 + 12) % 12;
    const base = (6 + yearIndex) % 12; // index of the zodiac assigned to number 1
    return ZODIACS[(base - (n - 1)) % 12 < 0 ? (base - (n - 1)) % 12 + 12 : (base - (n - 1)) % 12];
  }

  function color(n) {
    if (!Number.isInteger(n) || n < 1 || n > 49) throw new Error('号码必须介于1至49');
    return RED.has(n) ? '红' : BLUE.has(n) ? '蓝' : '绿';
  }

  root.Records = Object.freeze({ parse, merge, zodiac, color, lunarYearOf, colors: { red: [...RED], blue: [...BLUE] } });
})(typeof globalThis !== 'undefined' ? globalThis : this);
