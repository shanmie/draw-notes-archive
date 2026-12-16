(function (root) {
  'use strict';
  const N = 49;
  const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
  function validRows(rows) {
    if (!Array.isArray(rows)) throw new TypeError('rows must be an array');
    return rows.filter(r => Array.isArray(r) && r.length >= 9);
  }
  function field(row, mode) { return mode === 'extra' ? [Number(row[8])] : row.slice(2, 8).map(Number); }
  function history(rows, mode) { return validRows(rows).map(r => field(r, mode).filter(n => n >= 1 && n <= N)); }
  function rankScores(score) {
    return Array.from({ length: N }, (_, i) => i + 1).sort((a, b) => (score[b] - score[a]) || (a - b)).slice(0, 6).sort((a, b) => a - b);
  }
  function frequencies(h, w) {
    const f = Array(N + 1).fill(0), start = Math.max(0, h.length - w);
    for (let i = start; i < h.length; i++) for (const n of h[i]) f[n]++;
    return f;
  }
  function gaps(h) {
    const g = Array(N + 1).fill(h.length + 1);
    for (let i = h.length - 1; i >= 0; i--) for (const n of h[i]) if (g[n] === h.length + 1) g[n] = h.length - i;
    return g;
  }
  function deterministicRandom(seed) {
    let s = Number(seed) >>> 0; if (s === 0) s = 0x9e3779b9;
    return () => { s ^= s << 13; s ^= s >>> 17; s ^= s << 5; return (s >>> 0) / 4294967296; };
  }
  function randomPick(seed) {
    const a = Array.from({ length: N }, (_, i) => i + 1), r = deterministicRandom(seed);
    for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
    return a.slice(0, 6).sort((x, y) => x - y);
  }
  function transitionScore(h, w) {
    // Conditional transition: among earlier draws whose previous numbers overlap
    // the latest draw, count what appeared in the following draw.
    const f = frequencies(h, w), score = Array(N + 1).fill(0), anchor = h[h.length - 1] || [], start = Math.max(1, h.length - w);
    for (let i = start; i < h.length; i++) {
      const prev = h[i - 1], cur = h[i];
      if (!prev.some(p => anchor.includes(p))) continue;
      for (const n of cur) score[n] += 1;
    }
    return Array.from({ length: N + 1 }, (_, n) => n ? (score[n] + 0.05 * f[n]) : -Infinity);
  }
  function featureSnapshots(h, w) {
    const m = h.length, fs = [], gs = [], f = Array(N + 1).fill(0), g = Array(N + 1).fill(1);
    fs.push(f.slice()); gs.push(g.slice());
    for (let i = 0; i < m; i++) { for (let n = 1; n <= N; n++) g[n]++; for (const n of h[i]) { f[n]++; g[n] = 1; } fs.push(f.slice()); gs.push(g.slice()); }
    return { fs, gs };
  }
  function mlScore(h, w, stats) {
    // One-vs-rest online logistic models. Every row used here predates the prediction point.
    const m = h.length, f = frequencies(h, w), g = gaps(h), out = Array(N + 1).fill(0), snap = stats || featureSnapshots(h, w);
    for (let n = 1; n <= N; n++) {
      let b = 0, wf = 0, wg = 0;
      const begin = Math.max(0, m - Math.min(80, m));
      for (let epoch = 0; epoch < 5; epoch++) for (let i = begin; i < m; i++) {
        const recent = (snap.fs[i][n] - (snap.fs[Math.max(0, i - w)][n] || 0)) / Math.max(1, w);
        const gap = snap.gs[i][n] / Math.max(1, w);
        const x1 = recent, x2 = clamp(gap, 0, 2), y = h[i].includes(n) ? 1 : 0;
        const z = clamp(b + wf * x1 - wg * x2, -12, 12), p = 1 / (1 + Math.exp(-z)), d = y - p, lr = 0.12 / (1 + epoch * 0.4);
        b += lr * d; wf += lr * d * x1; wg -= lr * d * x2;
      }
      const recent = f[n] / Math.max(1, w), gap = g[n] / Math.max(1, w);
      out[n] = b + wf * recent - wg * clamp(gap, 0, 2);
    }
    return out;
  }
  const methods = [
    { id: 'hot', name: '追热号', desc: '近窗口出现次数最多' },
    { id: 'cold', name: '选冷号', desc: '近窗口出现次数最少' },
    { id: 'overdue', name: '遗漏号', desc: '距离上次出现期数最长' },
    { id: 'decay', name: '时间衰减', desc: '近期记录权重更高' },
    { id: 'repeat', name: '重号趋势', desc: '参考上一期号码与近期频率' },
    { id: 'cooccur', name: '跟随关系', desc: '参考上一期开奖后下一期的转移频率' },
    { id: 'balance', name: '均衡组合', desc: '三个号码区间各取两个高分号码' },
    { id: 'ensemble', name: '综合评分', desc: '合并多种可解释指标' },
    { id: 'ml', name: '逻辑回归', desc: '仅用历史前缀训练的轻量逻辑回归模型' },
    { id: 'random', name: '随机基线', desc: '可复现的均匀随机选号' }
  ];
  function predict(rows, opts) {
    opts = Object.assign({ w: 20, mode: 'main', seed: 42 }, opts || {});
    const h = history(rows, opts.mode), w = Math.max(1, Math.floor(opts.w));
    const f = frequencies(h, w), g = gaps(h), last = h[h.length - 1] || [], stats = featureSnapshots(h, w);
    const decay = Array(N + 1).fill(0);
    for (let i = Math.max(0, h.length - w); i < h.length; i++) { const weight = Math.exp((i - h.length + 1) / Math.max(2, w / 2)); for (const n of h[i]) decay[n] += weight; }
    const repeat = Array.from({ length: N + 1 }, (_, n) => (last.includes(n) ? 2 : 0) + f[n] / Math.max(1, w));
    const scores = {
      hot: Array.from({ length: N + 1 }, (_, n) => f[n]),
      cold: Array.from({ length: N + 1 }, (_, n) => -f[n]),
      overdue: Array.from({ length: N + 1 }, (_, n) => g[n]),
      decay,
      repeat,
      cooccur: transitionScore(h, w),
      balance: Array.from({ length: N + 1 }, (_, n) => decay[n] + 0.05 * f[n] + 0.02 * (n % 2 ? 1 : -1)),
      ensemble: Array.from({ length: N + 1 }, (_, n) => f[n] * 0.30 + decay[n] * 0.40 + g[n] * 0.12 + repeat[n] * 0.18),
      ml: mlScore(h, w, stats)
    };
    const out = {};
    for (const method of methods) {
      if (method.id === 'random') out[method.id] = randomPick(Number(opts.seed) + h.length * 1009 + (opts.mode === 'extra' ? 7919 : 0));
      else if (method.id === 'balance') {
        const picks = []; for (const [a, b] of [[1, 16], [17, 33], [34, 49]]) picks.push(...Array.from({ length: b - a + 1 }, (_, j) => a + j).sort((x, y) => (scores.balance[y] - scores.balance[x]) || x - y).slice(0, 2));
        out[method.id] = picks.sort((x, y) => x - y);
      } else out[method.id] = rankScores(scores[method.id]);
    }
    if(opts.trace)Object.assign(opts.trace,{scores,w,main:out});
    return out;
  }
  function binom(n, k) { if (k < 0 || k > n) return 0; let x = 1; for (let i = 1; i <= k; i++) x = x * (n - k + i) / i; return x; }
  function baseline(n, mode) {
    n = Math.max(0, Math.floor(n));
    if (mode === 'extra') {
      const q = 6 / 49; let d = [1]; for (let i = 0; i < n; i++) { const z = Array(d.length + 1).fill(0); for (let k = 0; k < d.length; k++) { z[k] += d[k] * (1 - q); z[k + 1] += d[k] * q; } d = z; }
      let c = 0, lo = null, hi = d.length - 1; for (let k = 0; k < d.length; k++) { c += d[k]; if (lo === null && c >= .025) lo = k; if (c >= .975) { hi = k; break; } }
      return { mean: n * q, lo: lo === null ? 0 : lo, hi, prize: n * q };
    }
    const p = Array.from({ length: 7 }, (_, k) => binom(6, k) * binom(43, 6 - k) / binom(49, 6));
    let d = [1]; for (let i = 0; i < n; i++) { const q = Array(d.length + 6).fill(0); for (let k = 0; k < d.length; k++) for (let j = 0; j <= 6; j++) q[k + j] += d[k] * p[j]; d = q; }
    let c = 0, lo = null, hi = d.length - 1; for (let k = 0; k < d.length; k++) { c += d[k]; if (lo === null && c >= .025) lo = k; if (c >= .975) { hi = k; break; } }
    return { mean: n * 36 / 49, lo: lo === null ? 0 : lo, hi, prize: n * (p[3] + p[4] + p[5] + p[6]) };
  }
  function run(rows, opts) { opts = Object.assign({ w: 20, mode: 'main', seed: 42 }, opts || {}); const out = []; for (let i = Math.max(1, opts.w); i < validRows(rows).length; i++) out.push({ i, period: rows[i][0], picks: predict(rows.slice(0, i), opts) }); return out; }
  const Engine = { N, methods, predict, run, baseline, validRows };
  root.Engine = Engine;
  if (typeof module !== 'undefined' && module.exports) module.exports = Engine;
})(typeof globalThis !== 'undefined' ? globalThis : this);
