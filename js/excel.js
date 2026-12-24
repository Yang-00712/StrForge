// The Excel layer of StrForge: the views Excel and 清單 of page ①, laid over the canvas of the app as one HTML element.
// It talks to the app through two functions, receive and next, at the end of this file.
// The parts: codes, rule, xlsx reader, host, Excel view, list, style sheet, exports.

// ==== codes: reading, cutting and changing component codes of any length. No page code in here. ====
const K = (() => {
  // The app's own list of first letters (常駐首碼).
  const LETTERS = ['F', 'V', 'N', 'O', 'T', 'C', 'P', 'R', 'S', 'J', 'I', 'A', 'E'];

  // Cuts at positions: cutAt('M9900000010GF01', [11, 12, 13]) → M9900000010 G F 01
  const cutAt = (text, cuts) => [0, ...cuts].map((a, i) => text.slice(a, cuts[i] ?? text.length));
  const toggle = (cuts, at) => (cuts.includes(at) ? cuts.filter((c) => c !== at) : [...cuts, at].sort((a, b) => a - b));

  // ---- where to cut, worked out from the codes themselves ----------------------------------------
  const isLetter = (ch) => /[A-Za-z\u3400-\u9fff]/.test(ch ?? ''), isDigit = (ch) => /\d/.test(ch ?? ''), isMark = (ch) => !isLetter(ch) && !isDigit(ch);
  // X fills a field up to its full length: FT201XXXX, A2X. An X that starts a word (XV12) does not.
  const isFill = (c, i) => c[i] === 'X' && i > 0 && (c[i + 1] === 'X' || c[i - 1] === 'X' || !isLetter(c[i + 1]));

  // Looks at many codes of the same length at once and returns where nearly all of them have a seam.
  // pairs: the two letters in front of the number are known to be one type (FT PT TV), 'apart': known to be the A or B of a pump and a type.
  function seams(codes, pairs = false) {
    const n = codes[0].length, cuts = new Set();
    const share = (test) => { let hits = 0; for (const c of codes) if (test(c)) hits++; return hits / codes.length; };
    const most = (test) => share(test) >= .6;
    const kinds = (from, to) => new Set(codes.map((c) => c.slice(from, to)));
    // At the end stands a number, or a number with one or two letters behind it (019F).
    let stop = n;
    while (stop > 1 && n - stop < 3 && most((c) => isLetter(c[stop - 1]))) stop--;
    const behind = n - stop;
    // F01-G, V01-A: a mark between them. Not in FT201-F and P102-F, where the letter behind is the type and the number names the equipment.
    if (behind === 1 && most((c) => isMark(c[stop - 1]))) {
      let k = stop - 1;
      while (k > 0 && most((c) => isDigit(c[k - 1]))) k--;
      if (k < stop - 1 && stop - k < 6 && most((c) => isLetter(c[k - 1])) && ([...kinds(stop, n)].every((t) => /[GHLX]/i.test(t)) || ([...kinds(stop, n)].every((t) => /[A-D]/i.test(t)) && kinds(k - 1, k).size > kinds(stop, n).size))) stop--;
    }
    const gap = n - stop - behind; // that mark
    if (behind > 2 || !most((c) => isDigit(c[stop - 1]))) stop = n;
    let end = stop;
    while (end > 0 && most((c) => isDigit(c[end - 1]))) end--;
    if (stop - end > 5) end = stop - 3; // of a very long number the last three digits
    else if (n > stop && n - end - gap > 5) end = n - 5 - gap; // with letters behind it: what changes has five characters at most (01|001PG)
    for (let i = end; i < n; i += i < stop ? stop - i : 1) cuts.add(i);
    // The type before it: one letter, or two that belong together (FL VA PU). Before that, if there is one, the state (G L).
    let front = end;
    if (end < n && most((c) => isLetter(c[end - 1]) && !isFill(c, end - 1))) {
      front = end - 1;
      if (most((c) => isLetter(c[end - 2]))) {
        const first = kinds(end - 2, end - 1), second = kinds(end - 1, end), state = [...first].every((l) => /[GHLX]/i.test(l)), same = first.size === 1 && second.size > 1; // same: always the A of P101A
        const alone = pairs === 'apart' || state || same || (!pairs && kinds(end - 2, end).size > Math.max(first.size, second.size));
        // Three letters that belong together (VLV FLG): the first is not a state, and it changes with the two behind it or stands behind a mark.
        const third = kinds(end - 3, end - 2), whole = most((c) => isLetter(c[end - 3]) && !isFill(c, end - 3)) && ![...third].every((l) => /[GHLX]/i.test(l)) && ((third.size > 1 && kinds(end - 3, end).size === kinds(end - 2, end).size) || most((c) => isMark(c[end - 4])));
        if (whole) front = end - 3;
        else if (!alone) front = end - 2;
        else if ((state || !same || pairs === 'apart') && first.size <= 4 && share((c) => isLetter(c[end - 2]) && c[end - 2] !== 'X') >= .95) { cuts.add(front); front--; }
      }
      cuts.add(front);
    }
    // In front of all that: a word behind a number (0001|FT201) and a number behind filler (FT201XXXX|01).
    for (let i = 1; i < front; i++) {
      const start = (c) => isDigit(c[i - 1]) && isLetter(c[i]) && !isFill(c, i);
      if (most((c) => isMark(c[i - 1]) || isMark(c[i]))
        || most((c) => (start(c) && !isFill(c, i + 1)) || (isFill(c, i - 1) && isDigit(c[i])))
        || (codes.length > 4 && share(start) >= .95)) cuts.add(i); // a letter with filler (310AXXX) ends a word, unless every code has it (M98|MXX)
    }
    cuts.delete(0);
    // One character alone goes with what stands before it (MXX|1 → MXX1), unless a mark parts them.
    const list = [...cuts].sort((a, b) => a - b);
    for (let k = 0; k < list.length && list[k] <= front; k++) {
      const a = list[k - 1] ?? 0, b = list[k];
      if (b - a !== 1 || (!a && b === front) || most((c) => isMark(c[a]) || (b < n && isMark(c[b])) || (a > 0 && isMark(c[a - 1])))) continue;
      list.splice(a ? k - 1 : k, 1);
      k = -1;
    }
    return { cuts: list, front, divided: list.some((c) => c < front) };
  }

  // The codes of many sheets are the same for every sheet, so they are looked at once.
  const looked = new WeakMap();
  function seamsOf(book, pairs) {
    if (!looked.has(book)) looked.set(book, {});
    return looked.get(book)[pairs] ??= seams(book, pairs);
  }

  // sheet: the codes of one sheet; book: those of many sheets, for codes that look unusual in one sheet alone.
  function autoCuts(sheet, book = [], pairs = false) {
    if (!sheet.length) return [];
    const own = seams(sheet, pairs);
    if (book.length > sheet.length) {
      const all = seamsOf(book, pairs), tail = (s) => s.cuts.filter((c) => c >= s.front).join();
      const marks = own.cuts.filter((c) => c < own.front && sheet.filter((t) => isMark(t[c]) || isMark(t[c - 1])).length > sheet.length * .9), word = (c) => sheet.every((t) => isLetter(t[c - 1]) && isLetter(t[c])) && new Set(sheet.map((t) => t.slice(c - 1, c + 1))).size === 1;
      if (all.divided && tail(all) === tail(own) && marks.every((c) => all.cuts.includes(c)) && !all.cuts.some((c) => c < all.front && word(c))) return all.cuts;
    }
    // Digits only in front: what stays the same through the sheet, and what counts up.
    if (!own.divided && own.front > 5) {
      let k = own.front - 2;
      while (k > 1 && new Set(sheet.map((c) => c.slice(0, k))).size > 3) k--;
      if (k > 1 && own.front - k <= 5 && !sheet.some((c) => isMark(c[k]) || isMark(c[k - 1]))) return [k, ...own.cuts];
    }
    return own.cuts;
  }

  // ---- what the pieces are ------------------------------------------------------------------------
  const isState = (t) => /^[GHLX]$/i.test(t);
  const kindOf = (t) => (/^\d+$/.test(t) ? 'digits' : /^[A-Za-z]$/.test(t) ? 'letter' : /[A-Za-z\d\u3400-\u9fff]/.test(t) ? 'word' : 'mark');
  // Finds state, type and number among the pieces: … G F 01 → { state, type, number } as places, -1 for none.
  // from is where the end of the code begins; the pieces before it name the equipment.
  function tailOf(parts) {
    const real = parts.map((_, i) => i).filter((i) => kindOf(parts[i]) !== 'mark'), last = real.length - 1;
    const letters = (k) => k >= 0 && /^([A-Za-z]{1,3}|[\u3400-\u9fff]{1,3})$/.test(parts[real[k]]), digits = (k) => k >= 0 && kindOf(parts[real[k]]) === 'digits';
    let k = last;
    while (letters(k) && last - k < 2) k--;
    if (!digits(k)) return { state: -1, type: -1, number: -1, from: parts.length };
    let type = k < last ? last : letters(k - 1) ? k - 1 : -1, state = k === last && type > 0 && kindOf(parts[real[type - 1]]) === 'letter' ? type - 1 : -1;
    const alone = state >= 0 && kindOf(parts[real[state] - 1] ?? '-') === 'mark';
    if (state >= 0 && real[type] - real[state] > 1 && !isState(parts[real[state]]) && !(alone && isState(parts[real[type]]))) state = -1;
    if (state >= 0 && k === last && kindOf(parts[real[state] - 1] ?? '-') === 'mark' && isState(parts[real[type]]) && !isState(parts[real[state]]) && LETTERS.includes(parts[real[state]].toUpperCase())) [state, type] = [type, state];
    // Behind the number either one can come first: 001 G F, 001 F G.
    if (last - k === 2) [state, type] = isState(parts[real[last]]) && !isState(parts[real[last - 1]]) ? [last, last - 1] : [last - 1, last];
    // F 01 G: the type stands in front of the number, the state behind it.
    if (last - k === 1 && isState(parts[real[last]]) && letters(k - 1) && parts[real[k - 1]].length === 1 && !isState(parts[real[k - 1]])) [state, type] = [last, k - 1];
    const place = (i) => (i < 0 ? -1 : real[i]);
    return { state: place(state), type: place(type), number: real[k], from: real[Math.min(k, type < 0 ? k : type, state < 0 ? k : state)] };
  }

  // B counts 01, 02, 03 …; C counts 010, 020, 030 … One 015 in between does not change that.
  function stepOf(numbers, width = 0) {
    const list = new Set(numbers);
    if (list.size < 4) return width > 2 && list.size && [...list].every((n) => n && n % 10 === 0) ? 10 : 1;
    for (const step of list.size < 8 ? [100, 10] : [100, 10, 5, 2]) if (numbers.filter((n) => n % step === 0).length >= numbers.length * .9) return step;
    return 1;
  }

  // Typing into a text that is there: figures take the place of the last figures (ABC3000, 100 → ABC3100), letters that of the last letters (FB232E, G → FB232G).
  // Both together, begun like the old text, are a new one. → what stays in front, what was typed, what stays behind
  function over(old, t) {
    const run = !t ? null : /^\d+$/.test(t) ? /^(.*?)(\d+)(\D*)$/s : /^\D+$/.test(t) ? /^(.*?)(\D+)(\d*)$/s : null, m = run?.exec(old), figure = (x) => /^\d/.test(x);
    if (!t) return [old, '', ''];
    if (run) return m ? [m[1] + m[2].slice(0, Math.max(0, m[2].length - t.length)), t, m[3]] : ['', t, ''];
    return t.length >= old.length || figure(t) === figure(old) ? ['', t, ''] : [old.slice(0, old.length - t.length), t, ''];
  }

  // The numbers already used behind a stem (M9900000010), each with its type of so many letters: 1 → F, 2 → V …
  // Numbers run on whatever the letter is; the state letter starts no new count either.
  // state: this kind of code has one in front of the type; behind P101 the end BGO004 then belongs to P101B.
  function usedNumbers(lists, stem, width = 1, state = false, only = '', idle = 0) {
    const used = new Map();
    for (const codes of lists) for (const code of codes) {
      if (code.length <= stem.length || !code.startsWith(stem)) continue;
      const m = /^(\D*)(\d{1,9})(\D*)$/.exec(code.slice(stem.length, idle ? -idle : undefined));
      if (!m) continue;
      const t = (m[1] || m[3]).replace(/[^A-Za-z\u3400-\u9fff]/g, '');
      if (state && t.length > width + 1 && !isState(t[0])) continue;
      const name = t.length > width && isState(t.slice(-1)) && !isState(t[0]) ? t.slice(0, width) : t.slice(-width);
      if (!only || name === only) used.set(+m[2], name);
    }
    return used;
  }
  // The number after the last one; when that no longer fits, the first gap. 0: there is none.
  function nextNumber(used, limit, step) {
    let last = 0;
    for (const n of used.keys()) if (n <= limit) last = Math.max(last, n);
    const after = (Math.floor(last / step) + 1) * step;
    if (after <= limit) return after;
    for (let n = step; n <= limit; n += step) if (!used.has(n)) return n;
    return 0;
  }

  return { LETTERS, cutAt, toggle, autoCuts, kindOf, tailOf, isState, stepOf, usedNumbers, over, nextNumber };
})();

// ==== rule: what a code in one column makes of the code beside it, learned from the rows that have both. No page code in here. ====
const R = (() => {
  // 82T034 → where each run of letters, digits or marks ends: [2, 3, 6]
  const runs = (t) => [...t.matchAll(/[A-Za-z]+|\d+|[^A-Za-z\d]/g)].map((m) => m.index + m[0].length);
  // P1206-F01 → a0000-a00. All codes of a workbook go through here, so no regular expression.
  function look(t) {
    let s = '';
    for (let i = 0; i < t.length; i++) { const c = t.charCodeAt(i); s += c > 47 && c < 58 ? '0' : (c > 64 && c < 91) || (c > 96 && c < 123) ? 'a' : t[i]; }
    return s;
  }
  const sort = (ch) => (/\d/.test(ch ?? '') ? 1 : /[A-Za-z]/.test(ch ?? '') ? 2 : 0); // a figure, a letter or a mark
  const sorted = (list, key) => { const all = new Map(); for (const x of list) { const k = key(x); if (all.has(k)) all.get(k).push(x); else all.set(k, [x]); } return all; };
  // One slip of the pen among eight rows, or one row in a hundred, does not change a rule.
  const enough = (right, all, part = .01) => all - right <= Math.max(all > 7 ? 1 : 0, all * part);
  const some = (rows) => { const every = Math.ceil(rows.length / 400); return rows.filter((_, i) => i % every === 0); };

  // How often a[i] is b[j].
  function equal(rows) {
    const n = rows[0][0].length, m = rows[0][1].length, all = new Uint32Array(n * m);
    for (const [a, b] of rows) for (let i = 0; i < n; i++) { const ch = a.charCodeAt(i); for (let j = 0; j < m; j++) if (b.charCodeAt(j) === ch) all[i * m + j]++; }
    return all;
  }

  // Which characters of b are taken over from a. rows: [a, b], every a of one length and every b of one length.
  // → for each place of b the place in a, or -1. A few long pieces are more likely than many short ones, and pieces that end where a run ends.
  function takenOver(rows, { may = () => true, part, alike = equal(rows) } = {}) {
    const n = rows[0][0].length, m = rows[0][1].length, count = rows.length;
    const same = Array.from({ length: n }, (_, i) => Array.from({ length: m }, (_, j) => may(i, j) && enough(alike[i * m + j], count, part)));
    // Always the same, unless a place of a tells the odd rows as well: SV once beside eight CV.
    const still = Array.from({ length: m }, (_, j) => { const most = Math.max(...[...sorted(rows, ([, b]) => b[j]).values()].map((l) => l.length)); return enough(most, count) && !Array.from({ length: n }, (_, i) => alike[i * m + j]).some((k) => k > most); });
    const seams = (size, x) => { const at = Array(size + 1).fill(0); for (const r of rows) { at[0]++; for (const e of runs(r[x])) at[e]++; } return at.map((k) => k >= count / 2); };
    const inA = seams(n, 0), inB = seams(m, 1), edge = (i, j) => (inA[i] ? .4 : .8) + (inB[j] ? 0 : .3), worth = (j) => (still[j] && count > 1 ? .5 : 3), again1 = count > 1 ? 1 : 3, NO = -1e9;
    const table = () => Array.from({ length: n + 1 }, () => [NO, NO]);
    // best[i][s]: the best way so far when the last character taken over was a[i - 1]; s: it was the one just before.
    let best = table();
    best[0][0] = 0;
    const back = [];
    for (let j = 0; j < m; j++) {
      const next = table(), came = table(), put = (i, s, v, from) => { if (v > next[i][s]) { next[i][s] = v; came[i][s] = from; } };
      for (let i = 0; i <= n; i++) for (const s of [0, 1]) {
        const v = best[i][s], end = s ? edge(i, j) : 0;
        if (v === NO) continue;
        put(i, 0, v - end, [i, s, -1]);
        for (let k = 0; k < n; k++) if (same[k][j]) put(k + 1, 1, worth(j) + (s && k === i ? v : v - end - edge(k, j) - (k < i ? again1 : 0)), [i, s, k]);
      }
      back.push(came);
      best = next;
    }
    let at = [0, 0], top = NO;
    for (let i = 0; i <= n; i++) for (const s of [0, 1]) { const v = best[i][s] - (s ? edge(i, m) : 0); if (v > top) { top = v; at = [i, s]; } }
    const from = Array(m);
    for (let j = m - 1; j >= 0; j--) { const [i, s, k] = back[j][at[0]][at[1]]; from[j] = k; at = [i, s]; }
    return from;
  }

  // One pair, typed by hand: the F of 7001FT301 has nothing to do with the F of F01. What stands behind the equipment in a, from cut on, is taken over once: where the longer piece of it is, else the last one.
  function once(from, cut) {
    const on = (j) => from[j] >= cut && from[j + 1] === from[j] + 1, long = from.map((_, j) => { let p = j, q = j; while (on(p - 1)) p--; while (on(q)) q++; return q - p; });
    return from.map((i, j) => (i >= cut && from.some((k, x) => k === i && (long[x] > long[j] || (long[x] === long[j] && x > j))) ? -1 : i));
  }

  // The usual text under every key, and how often each place of it is right. entries: [key, text]
  function usual(entries, w) {
    const all = new Map();
    for (const [key, text] of entries) {
      let g = all.get(key);
      if (!g) all.set(key, g = { size: 0, text: Array(w).fill(''), lead: Array(w).fill(0), right: Array(w).fill(0) });
      g.size++;
      for (let j = 0; j < w; j++) if (!g.lead[j]) { g.text[j] = text[j]; g.lead[j] = 1; } else g.lead[j] += g.text[j] === text[j] ? 1 : -1;
    }
    for (const [key, text] of entries) { const g = all.get(key); for (let j = 0; j < w; j++) if (g.text[j] === text[j]) g.right[j]++; }
    return all;
  }
  const sure = (g, j) => g.right[j] >= g.size * .9 || (g.size > 3 && g.right[j] === g.size - 1);
  const letters = (a, end) => a.slice(end).replace(/\d+/g, '0');
  // How likely two pieces of equipment have the same character in place j although their fronts differ: any two, or two that follow each other in the file (a number that counts along).
  function chance(list, j, k) {
    const all = sorted(list, ([, t]) => t[j]), any = [...all.values()].reduce((s, l) => s + (l.length / list.length) ** 2, 0);
    let pairs = 0, same = 0;
    for (let i = 1; i < list.length; i++) { const [[a, t, e], [b, u, f]] = [list[i - 1], list[i]]; if (a.slice(0, e[k]) !== b.slice(0, f[k])) { pairs++; same += t[j] === u[j]; } }
    return Math.max(any, pairs ? same / pairs : 1);
  }

  // How many pieces of equipment differ from another one only in the letter behind the number (P101B beside P101A), where the front is shorter than that.
  function twins(list, k) {
    const seen = new Set(); let more = 0;
    for (const [stem, , ends] of list) {
      const own = stem.replace(/(\d)[^A-Za-z\d]?[A-Za-z][^A-Za-z\d]?$/, '$1');
      if (ends[k] === undefined || ends[k] >= own.length) continue;
      if (seen.has(own)) more++; else seen.add(own);
    }
    return more;
  }

  // The codes of one length. endsOf(a): where the end of the code (type and number) can begin; what stands before it names the equipment.
  function group(rows, endsOf, from = null) {
    const [n, m] = rows[0].map((t) => t.length), again = !from;
    let out = [];
    if (again) {
      const list = some(rows), alike = equal(list);
      from = takenOver(list, { alike });
      if (rows.length === 1) {
        // One pair: behind the longest piece of the equipment stands what belongs to the component, and it comes from the end of a only.
        const cut = endsOf(rows[0][0])[0];
        let at = 0, most = 0;
        from = once(from, cut);
        from.forEach((i, j) => { let k = 0; while (i >= 0 && i + k < cut && from[j + k] === i + k) k++; if (k > most) [most, at] = [k, j + k]; });
        const there = most ? once(takenOver(list, { alike, may: (i, j) => (i < cut) === (j < at) }), cut) : from;
        const own = (l) => l.filter((i) => i >= cut).length;
        if (own(there) && own(there) >= own(from)) from = there; // F01-P1101-1: there it stands in front
      }
      if (rows.length > 30 && alike.some((k) => !enough(k, list.length) && enough(k, list.length, .05))) {
        // A character too many or too few in one of the two codes: such rows do not go by any rule and would hide it.
        const near = takenOver(list, { alike, part: .05 }).flatMap((i, j) => (i < 0 ? [] : [[i, j]])), odd = ([a, b]) => { let k = 0; for (const [i, j] of near) k += a[i] !== b[j]; return k > Math.max(2, near.length / 4); };
        const fine = list.some(odd) ? rows.filter((r) => !odd(r)) : rows;
        if (fine.length < rows.length && fine.length >= rows.length * .95) { out = rows.filter(odd); rows = fine; from = takenOver(some(rows)); }
      }
    }
    const own = from.flatMap((i, j) => (i < 0 ? [j] : [])), w = own.length, over = from.flatMap((i, j) => (i < 0 ? [] : [[i, j]]));
    const fit = rows.filter(([a, b]) => over.every(([i, j]) => a[i] === b[j])), rest = (b) => { let t = ''; for (const j of own) t += b[j]; return t; };
    const ends = fit.map(([a]) => endsOf(a)), alike = (x, size) => { const first = fit[0]?.[x] ?? '', all = Array(size).fill(0); for (const r of fit) { const t = r[x]; for (let i = 0; i < size; i++) if (t[i] === first[i]) all[i]++; } return all; }, sameA = alike(0, n), sameB = alike(1, m);
    // P1101A and P1101B are two pumps, the G and the L of P1101 are not. The equipment that has both letters tells whether the letter in front of the type belongs to its name.
    const first = new Map(), both = new Map();
    fit.forEach(([a], k) => { const [p, q] = ends[k]; if (q === undefined) return; const name = a.slice(0, p), l = a.slice(p, q), f = first.get(name); if (f === undefined) first.set(name, l); else if (f !== l) both.set(name, []); });
    if (both.size) fit.forEach(([a, b], k) => { const [p, q] = ends[k]; if (q !== undefined) both.get(a.slice(0, p))?.push([a.slice(0, q), rest(b)]); });
    let differ = 0;
    for (const l of both.values()) { const [x, ...more] = usual(l, w).values(); differ += more.some((y) => x.text.some((ch, j) => ch !== y.text[j] && x.right[j] >= x.size * .9 && y.right[j] >= y.size * .9)); }
    let best = null;
    for (const which of differ > both.size * .1 ? [1] : [0, 1]) {
      const end = (a, list = endsOf(a)) => list[Math.min(which, list.length - 1)], stems = usual(fit.map(([a, b], k) => [a.slice(0, end(a, ends[k])), rest(b)]), w);
      // Not the same on every row of one piece of equipment. A number belongs to the equipment all the same when only a few have two.
      const free = own.map((_, j) => {
        let right = 0, digits = 0, many = 0, odd = 0;
        for (const g of stems.values()) right += g.right[j];
        if (enough(right, fit.length)) return false;
        for (const g of stems.values()) { digits += g.text[j] >= '0' && g.text[j] <= '9'; if (g.size > 1) { many++; odd += g.right[j] < g.size; } }
        return digits <= stems.size / 2 || odd > many * .2;
      });
      if (!best || free.filter(Boolean).length < best.free.filter(Boolean).length) best = { end, stems, free, which };
      if (!free.some(Boolean)) break;
    }
    // The same name on two sheets: is it one piece of equipment, or does every sheet have its own? null: nothing tells.
    const at = new Map(), two = new Map(), change = Array(w).fill(0), loose = best.free.some(Boolean); let again1 = 0;
    fit.forEach(([a, b, s], k) => {
      const name = a.slice(0, best.end(a, ends[k])), x = at.get(name);
      if (!x) at.set(name, [s, b]); else if (x[0] !== s) { if (!two.has(name)) two.set(name, [s, b]); } else if (loose) { again1++; own.forEach((p, j) => { change[j] += b[p] !== x[1][p]; }); }
    });
    const changes = best.free.map((x, j) => x && change[j] > again1 * .01), others = [...two].filter(([name, [, b]]) => own.some((p, j) => !changes[j] && b[p] !== at.get(name)[1][p])).length;
    // Only sheets that have different texts otherwise tell that it is the same one.
    let told; const roams = () => {
      if (told === undefined) {
        const most = two.size ? usual(fit.map(([, b, s]) => [s, rest(b)]), w) : null; let same = 0;
        for (const [name, [s, b]] of two) { const [s1, b1] = at.get(name), x = most.get(s1).text, y = most.get(s).text; same += own.every((p, j) => changes[j] || b[p] === b1[p]) && own.some((_, j) => !changes[j] && x[j] !== y[j]); }
        told = others + same < 1 || (others === 1 && same < 9) ? null : others <= (others + same) * .1;
      }
      return told;
    };
    const { end, stems, which } = best, own1 = others > 0 && roams() === false, free = own1 ? changes : best.free, list = [...stems].map(([stem, g]) => [stem, g.text, [0, ...runs(stem)].slice(0, -1)]);
    // How much of the front settles each place: nothing (it is always the same), the first run, the first two runs …
    const level = Array(w).fill(-1), tables = [];
    for (let k = 0; k < 9 && level.some((x, j) => x < 0 && !free[j]); k++) {
      const table = usual(list.filter(([, , ends]) => ends[k] !== undefined).map(([stem, t, ends]) => [stem.slice(0, ends[k]), t]), w), more = [...table.values()].filter((g) => g.size > 1), all = more.reduce((s, g) => s + g.size, 0);
      tables.push(table);
      // P101A and P101B are one witness for what goes with P, not two
      const told = k ? all - more.length - twins(list, k) : 0;
      if (more.length > (k ? 1 : 0)) level.forEach((x, j) => { if (x < 0 && !free[j] && all - more.reduce((s, g) => s + g.right[j], 0) <= all * .01 && (!k || chance(list, j, k) ** told < .001)) level[j] = k; });
    }
    // -1 stands beside A and -2 beside B, whatever is in front of it.
    const sign = (a, [p, q] = endsOf(a)) => (q === undefined ? '' : a.slice(p, q)), signs = first.size && level.some((x, j) => x < 0 && !free[j]) ? usual([...new Map(fit.map(([a, b], k) => [a.slice(0, end(a, ends[k])), [sign(a, ends[k]), stems.get(a.slice(0, end(a, ends[k]))).text]])).values()], w) : new Map();
    const more = [...signs.values()].filter((g) => g.size > 1), all = more.reduce((s, g) => s + g.size, 0);
    const bySign = level.map((x, j) => x < 0 && !free[j] && more.length > 1 && all - more.reduce((s, g) => s + g.right[j], 0) <= all * .01 && [...sorted(list, ([, t]) => t[j]).values()].reduce((s, l) => s + (l.length / list.length) ** 2, 0) ** (all - more.length) < .001);
    // What changes on one piece of equipment can go with the letters at the end: F is 10, V is 20.
    const kinds = usual(free.some(Boolean) ? fit.map(([a, b]) => [letters(a, end(a)), rest(b)]) : [], w), byKind = free.map((x, j) => x && enough([...kinds.values()].reduce((s, g) => s + g.right[j], 0), fit.length));
    // FLG beside F: the word belongs together, the F in it is not taken over. Else a new letter would get the rest of another word. The G of GFLG goes with G and L alike: not a part of the word.
    if (again && byKind.some(Boolean)) {
      const [a, b] = fit[0], cut = end(a), apart = [];
      for (const x of b.matchAll(/[A-Za-z]{2,}/g)) {
        const ps = Array.from(x[0], (_, i) => x.index + i), mine = ps.filter((p) => byKind[own.indexOf(p)]), text = (b) => mine.map((p) => b[p]).join('');
        if (mine.length) for (const p of ps) if (from[p] >= cut && new Set(fit.map((r) => r[1][p])).size > 1 && enough([...usual(fit.map(([, b]) => [text(b), b[p]]), 1).values()].reduce((s, g) => s + g.right[0], 0), fit.length)) apart.push(p);
      }
      if (apart.length) return { ...group(rows, endsOf, from.map((i, p) => (apart.includes(p) ? -1 : i))), out };
    }
    // Where the other code goes on with something else, and the words of these rows: PT → at which places of the word that is so.
    const apartAt = new Set(from.flatMap((i, j) => (i < 0 ? [] : [from[j - 1] === i - 1 ? 0 : i, from[j + 1] === i + 1 ? 0 : i + 1]))), words = new Map();
    for (const [a] of fit) for (const m of a.matchAll(/[A-Za-z]+/g)) { const at = words.get(m[0]) ?? words.set(m[0], new Set()).get(m[0]); for (const k of apartAt) if (k > m.index && k < m.index + m[0].length) at.add(k - m.index); }
    const seen = [], cuts = new Set(fit.map(([a], k) => end(a, ends[k]))), signed = ends.some((l) => l.length > 1), known = (a) => { const e = end(a); return a.length !== n || cuts.has(e) ? e : endsOf(a).find((x) => cuts.has(x)) ?? e; }; // LPG-F01: its end begins at the F, not at the G, when all others do
    // Is a built like the rows here? T1201F1 is not one of T101F10. V184AF01 is one of V1840F01: behind the later one of both ends it looks the same. states: the file has GF01 and LF01, then T12GF01 is not T12G with F01.
    const behind = new Map(), fits = (a, states) => {
      const e = end(a), alike = (m) => { const l = look(a.slice(m)), key = m + l; if (!behind.has(key)) behind.set(key, fit.some(([t]) => look(t.slice(m)) === l)); return behind.get(key); };
      return cuts.has(e) || (!states && cuts.has(known(a))) || [...cuts].some((x) => alike(Math.max(e, x)) && !(states && x > e && /[GHLX]/i.test(a.slice(e, x))));
    };
    return { n, out, from, own, end: known, stems, level, tables, free, kinds, byKind, sign, front: (a) => endsOf(a)[0], signs, bySign, lone: which || both.size > 2 ? null : new Map([...first].filter(([name]) => !both.has(name))), roams, own1, tails: new Set(fit.map(([a], k) => look(a.slice(end(a, ends[k]))))), which, signed, fitsIn: fits, words, shapes: new Set(fit.map(([a]) => look(a))),
      // where the other code goes on with something else, and a begins or ends a run of figures or letters
      plain: from.filter((i) => i >= 0).every((i, k, l) => !k || i === l[k - 1] + 1) && from.findLastIndex((i) => i >= 0) - from.findIndex((i) => i >= 0) === from.filter((i) => i >= 0).length - 1, // one stretch of a, with something in front of it or behind it
      breaks: [...apartAt].filter((k) => k > 0 && k < n && fit.length && sort(fit[0][0][k]) !== sort(fit[0][0][k - 1])), same: sameA.map((k, i) => (fit.length && enough(k, fit.length) ? fit[0][0][i] : '')), rows: rows.length, fits: fit.length, had: (i, ch) => (seen[i] ??= new Set(fit.map(([a]) => a[i]))).has(ch), hadWord: (word) => fit.some(([a]) => letters(a, end(a)) === word), still: sameB.map((k) => enough(k, fit.length)), not: new Set(), looks: () => new Set(fit.map(([a]) => look(a))),
      digit: own.map((_, j) => list.reduce((k, [, t]) => k + (t[j] >= '0' && t[j] <= '9'), 0) > list.length / 2),
      // what is always the same in a and is not taken over; the marks that are always there
      left: sameA.map((k, i) => (fit.length && !from.includes(i) && enough(k, fit.length) ? fit[0][0][i] : '')),
      marks: sameA.map((k, i) => (fit.length && enough(k, fit.length) && /[^A-Za-z\d]/.test(fit[0][0][i]) ? fit[0][0][i] : '')), one: fit[0] };
  }
  // What is always the same can stand in both codes all the same: L in P101LF01 and KH_P101_L_F010. Only when it is a whole run in one of them: the 700 of 7001 in M0470000 is chance.
  // → for each place of b the place in a, or -1
  function sameText({ one: [a, b], left, still, from }) {
    const at = takenOver([[a, b]], { may: (i, j) => left[i] && still[j] && from[j] < 0 }), [inA, inB] = [a, b].map((t) => { const cuts = new Set([0, ...runs(t)]); return (p, q) => cuts.has(p) && cuts.has(q); });
    for (let j = 0, k; j < at.length; j = k) {
      k = j + 1;
      if (at[j] < 0) continue;
      while (at[k] === at[k - 1] + 1) k++;
      const x = inA(at[j], at[k - 1] + 1), y = inB(j, k);
      if (!(x && y) && !((x || y) && (k - j > 1 || /[A-Za-z]/.test(b[j])))) at.fill(-1, j, k);
    }
    return at;
  }

  function learn(rows, endsOf) {
    const groups = [];
    const taken = (list) => takenOver(some(list)).filter((i) => i >= 0).length, lists = [];
    for (const list of sorted(rows, ([a, b]) => a.length + ' ' + b.length).values()) {
      // Two plants can have codes of the same lengths, and E27F10 is as long as E110F1. Then more of a is found in b when each of the two is looked at alone.
      const looks = (list, x) => [...sorted(list, (r) => look(r[x])).values()].filter((l) => l.length > Math.max(7, list.length * .05)), apart = (list, x) => { const few = looks(some(list), x), k = few.length > 1 && few.length < 7 && taken(list) + 1; return k && few.every((l) => taken(l) > k) ? looks(list, x) : null; };
      for (const one of apart(list, 1) ?? [list]) { const two = apart(one, 0); if (two) lists.push(...two.map((l) => [l, look(l[0][0])])); else lists.push([one]); }
    }
    for (const [list, own] of lists) {
      const g = group(list, endsOf), looks = own || enough(g.fits, g.rows) ? null : sorted(list, ([a]) => look(a));
      if (looks?.size > 1) for (const [k, own] of looks) { const x = group(own, endsOf); if (x.fits > x.rows * .9) groups.push({ ...x, look: k }); } // two formats of the same lengths
      else if (g.fits > g.rows * .9) groups.push(own ? { ...g, look: own } : g);
      // K8F10 beside many like C12F1: not a slip of the pen, but built in another way.
      const usual = g.out.length ? g.looks() : null, other = usual ? [...sorted(g.out, ([a]) => look(a))].filter(([k]) => !usual.has(k)) : [];
      for (const [k, l] of other) { g.not.add(k); const x = l.length > 2 && group(l, endsOf); if (x && x.fits === x.rows) groups.push({ ...x, look: k }); }
    }
    const goes = (g, [a, b]) => g.n === a.length && g.from.length === b.length && g.from.every((i, j) => i < 0 || a[i] === b[j]);
    // Has every component something of its own in b, or every type (same: of one type)? Then one pair does not tell it for the others.
    const loose = (same) => groups.some((g) => g.rows * 20 >= rows.length && g.free.some((x, j) => x && !(same && g.byKind[j])));
    return {
      loose,
      of: (a) => of(groups, a),
      joined: (pair, a) => joined(groups, pair, a),
      fits: (list) => list.filter((r) => groups.some((g) => goes(g, r))).length >= list.length * .9,
      // The same rule on one sheet: what never changes there although it does on others, as the letters in front of all codes of one plant.
      on(list) {
        const all = new Map(), house = (g) => { if (!all.has(g)) all.set(g, sameHere(g, list.filter((r) => goes(g, r)))); return all.get(g); };
        return { loose, of: (a) => of(groups, a, house, (g) => list.some((r) => goes(g, r))), joined: (pair, a) => joined(groups, pair, a, house, (g) => list.some((r) => goes(g, r))) };
      },
    };
  }
  // → for each place that is not taken over: the character that stands there on the whole sheet, null where the rule is often wrong on this sheet, undefined: as everywhere.
  // about(k, front): does the sheet have codes that begin like this (k: how many runs)?
  function sameHere(g, rows) {
    const here = usual(rows.map(([a, b]) => [a.slice(0, g.end(a)), g.own.map((p) => b[p]).join('')]), g.own.length), texts = [...here.values()].map((x) => x.text), fixed = Array(g.own.length), every = [...g.stems.values()].map((x) => x.text);
    g.level.forEach((k, j) => {
      let odd = 0;
      if (k >= 0) for (const [stem, x] of here) { const t = g.tables[k].get(stem.slice(0, [0, ...runs(stem)][k])); if (t && t.text[j] !== x.text[j]) odd++; }
      if (odd > here.size * .1) fixed[j] = null;
    });
    for (let j = 0; j < g.own.length;) {
      let k = j + 1;
      while (k < g.own.length && g.own[k] === g.own[k - 1] + 1 && g.free[k] === g.free[j]) k++;
      const part = (t) => t.slice(j, k).join(''), one = texts.length && part(texts[0]), all = sorted(every, part), alike = Math.min((all.get(one)?.length ?? 0) / every.length, [...all.values()].reduce((n, l) => n + (l.length / every.length) ** 2, 0));
      const each = !g.free.slice(j, k).some(Boolean) || [...here.values()].every((x) => x.right.slice(j, k).every((n) => n === x.size)); // what a component has for itself is the same here only when it is on every row
      if (each && alike ** (texts.length - 1) < .001 && texts.every((t) => part(t) === one)) for (let x = j; x < k; x++) fixed[x] = texts[0][x];
      j = k;
    }
    const fronts = [];
    return { fixed, has: (stem) => here.has(stem), one: texts.length > 1 ? texts[0].map((ch, j) => (texts.every((t) => t[j] === ch) ? ch : null)) : [], about: (k, front) => (fronts[k] ??= new Set([...here.keys()].map((stem) => stem.slice(0, [0, ...runs(stem)][k])))).has(front) };
  }

  // Codes of another length that are meant like this: enough of them, or several pieces of equipment with rows of their own. A slip of the pen stands alone.
  const meant = (h, g) => h.rows * 20 >= g.rows || (h.stems.size > 1 && h.rows > h.stems.size * 3);
  // Codes with 6" and with 10": the numbers that have more or fewer figures in other rows of the same kind. → [{ i, j: the place in b, more, less: how many, values }]
  function lengthsOf(g, alike) {
    const cut = (h) => { const b = h.one[1], all = runs(b); return all.map((j, k) => ({ i: all[k - 1] ?? 0, j, kind: look(b[j - 1]) })); }, mine = cut(g), found = [];
    for (const h of alike) {
      if (h.from.length === g.from.length || !meant(h, g)) continue;
      const theirs = cut(h), odd = theirs.length === mine.length && theirs.every((x, k) => x.kind === mine[k].kind) ? mine.flatMap((x, k) => (x.j - x.i === theirs[k].j - theirs[k].i ? [] : [k])) : [];
      if (odd.length !== 1 || mine[odd[0]].kind !== '0') continue;
      const { i, j } = mine[odd[0]], y = theirs[odd[0]], by = (y.j - y.i) - (j - i), js = h.own.flatMap((p, k) => (p >= y.i && p < y.j ? [k] : [])), old = found.find((x) => x.i === i), more = () => (js.length === y.j - y.i ? values(h, js) : []);
      if (old) { old.more = Math.max(old.more, by); old.less = Math.max(old.less, -by); const { values: first } = old; old.values = () => [...first(), ...more()]; } else found.push({ i, j, more: Math.max(0, by), less: Math.max(0, -by), values: more });
    }
    return found;
  }

  // Is every number of b that gets a digit from the run [p, q) of a a part of this run?
  function wholeRun({ from, one: [, b] }, p, q) {
    return [...b.matchAll(/\d+/g)].every((x) => { const all = from.slice(x.index, x.index + x[0].length), mine = all.filter((i) => i >= p && i < q); return !mine.length || mine.length === all.length; });
  }
  // The code beside a, as far as the rows tell, or null: { text: its characters, null where they do not tell, from: for each the place in a, or -1,
  //   boxes: [{ i, j, digits, most, over, values }] what is to be typed, over: how many figures in front of it a longer number may cover, unsure: known from one piece of equipment only,
  //   end: where the name of the equipment ends in a, lengths: of the codes beside such ones, roams(): is a name on two sheets the same equipment (null: nothing tells) }
  function of(groups, a, house, here) {
    const near = (g) => { let most = 0; for (const stem of g.stems.keys()) { let k = 0; while (k < stem.length && stem[k] === a[k]) k++; most = Math.max(most, k); } return most; };
    const states = groups.some((g) => g.signed); // where the file has GF01 and LF01, T12GF01 is not T12G with F01
    // Would the other code cut a number or a word of a in two? 2: yes, 1: P104XF01 where nothing has an X: who knows; the A of P104AF01 is the letter of a pump.
    const torn = (g) => (g.shapes.has(look(a)) ? 0 : Math.max(0, ...g.breaks.map((k) => {
      if (!sort(a[k]) || sort(a[k]) !== sort(a[k - 1])) return 0;
      let [p, q] = [k, k];
      while (sort(a[p - 1]) === 2) p--;
      while (sort(a[q]) === 2) q++;
      const word = a.slice(p, q), own = groups.flatMap((h) => h.words.get(word) ?? []);
      if (sort(a[k]) === 2 && own.some((at) => at.has(k - p))) return 0;
      return sort(a[k]) === 1 || own.length ? 2 : /^[A-D]$/i.test(a.slice(p, k)) && groups.some((h) => h.words.has(a.slice(k, q))) ? 0 : 1;
    })));
    const alike = groups.filter((g) => g.n === a.length && (!g.look || g.look === look(a)) && !(g.not.size && g.not.has(look(a))) && g.fitsIn(a, states) && torn(g) < 2 && !g.marks.some((ch, i) => ch && /[A-Za-z\d]/.test(a[i]))); // P101A-F1 is not built like P101-F10, nor T1201F1 like T101F10
    // 7D310__T045LO01 is as long as M0470000110GF01 of another sheet and has nothing to do with it: what the codes of this sheet do counts.
    if (here && !alike.some((g) => g.shapes.has(look(a)) || here(g))) {
      const own = groups.filter(here), built = (l) => l.replace(/a+/g, 'a').replace(/0+/g, '0'), mine = built(look(a)), x = own.length ? whole(own, a) : null;
      if (x || (own.length && !alike.some((g) => [...g.shapes].some((l) => built(l) === mine)))) return x ?? whole(groups, a);
    }
    if (!alike.length) return whole(groups, a);
    // F009 is F9 beside it, T68XXX is T68: a zero or an X where this group always has something else, but another one, or the zero in front of it or the X behind it, does not take it over.
    const filling = (g, i) => g.from.includes(i) && (alike.some((h) => h !== g && h.left[i] === a[i]) || (a[i] === '0' && g.left[i - 1] === '0') || (a[i] === 'X' && g.left[i + 1] === 'X')) && !g.had(i, a[i]);
    const large = Math.max(...alike.map((g) => g.rows)) / 20, off = (g, from = 0) => g.left.some((ch, i) => i >= from && ((ch && ch !== a[i]) || (!ch && filling(g, i))));
    const fitting = alike.map((g) => ({ g, slip: g.rows < 3 && g.rows < large, odd: off(g), known: g.stems.has(a.slice(0, g.end(a))), here: !!here?.(g), near: 0, strange: 0 }));
    // P1101AV23 and T1102SV23 look alike: the ones that have had such a letter in front of the type come first.
    if (fitting.length > 1) { fitting.forEach((x) => { x.near = near(x.g); x.strange = [...x.g.sign(a)].filter((ch, i) => /[A-Za-z]/.test(ch) && !x.g.had(x.g.front(a) + i, ch)).length; }); fitting.sort((x, y) => x.slip - y.slip || x.odd - y.odd || y.known - x.known || x.strange - y.strange || y.here - x.here || y.near - x.near || y.g.rows - x.g.rows); }
    const { g, odd } = fitting[0], { own, digit } = g, end = g.end(a), put = new Map(), open = [];
    // P1105 is on another sheet, where the codes are built in another way than here: it may as well be a new one of this sheet.
    let wide = null, changed = torn(g) > 0 || (!fitting[0].here && fitting.some((x) => x.here && !x.slip && !off(x.g, x.g.end(a)))); // changed: a character that is the same on every row; nobody knows what that does to the other code
    if (odd) for (let i = 0; i < a.length; i++) {
      if (filling(g, i)) return null;
      if (!g.left[i] || a[i] === g.left[i]) continue;
      const to = (g.like ??= sameText(g)).indexOf(i);
      if (to >= 0) { put.set(to, a[i]); changed = true; continue; }
      let [p, q] = [i, i + 1], k = -1;
      if (/\d/.test(g.left[i]) && /\d/.test(a[i])) {
        while (/\d/.test(a[p - 1])) p--;
        while (/\d/.test(a[q])) q++;
        k = Array.from({ length: q - p }, (_, x) => p + x).find((x) => g.from.includes(x)) ?? -1;
      }
      // Only a part of a number is taken over and the other part is new. With zeros in front it is taken over as it is: F100. The number of this component (015 where all are tens) is not known then.
      if (k > i && g.left.slice(p, k).every((ch) => ch === '0')) { if (!wide) { while (a[p] === '0') p++; wide = [p, k]; } }
      else if (k >= 0 && i >= end) open.push([p, q]);
      else if (k >= 0 && !wholeRun(g, p, q)) return null; // K8001 beside T101: who knows what stands beside T201
      else changed = true;
    }
    for (const x of a.matchAll(/\d+/g)) {
      if (g.rows === 1 && x.index >= end) continue; // the number of this component; that of one pair says nothing
      let q = x.index;
      while (q < x.index + x[0].length && g.same[q]) q++;
      if (g.same.slice(x.index, q).every((ch, k) => ch === a[x.index + k])) continue;
      for (let j = 0, k; j < own.length; j = k) {
        for (k = j + 1; own[k] === own[k - 1] + 1 && digit[k] && digit[j]; k++);
        const n = k - j, t = own.slice(j, k).map((p) => (g.still[p] ? g.one[1][p] : ' ')).join('');
        if (n > 1 && digit[j] && n <= q - x.index && t === g.same.slice(x.index, x.index + n).join('') && !own.slice(j, k).some((p) => put.has(p))) { own.slice(j, k).forEach((p, y) => put.set(p, a[x.index + y])); changed = true; }
      }
    }
    // CON where the others are FLG and VLV: only its C is taken over, a guess
    for (const x of a.matchAll(/[A-Za-z]{2,}/g)) if (x.index >= end) { const taken = Array.from(x[0], (_, i) => g.from.includes(x.index + i)); if (taken.includes(true) && taken.includes(false) && !g.hadWord(letters(a, end))) changed = true; }
    // L is LLQ and F is FL beside it: a letter that no such code has had says nothing about the rest of its word
    const tail = end - /(?:^|[^A-Za-z])[A-Za-z]$/.test(a.slice(0, end)); // with the G of P1305G
    if (g.from.some((i, j) => i >= tail && /[A-Za-z]/.test(a[i]) && [j - 1, j + 1].some((k) => g.from[k] < 0 && /[A-Za-z]/.test(g.one[1][k])) && !g.had(i, a[i]))) changed = true;
    if (!g.plain && !g.tails.has(look(a.slice(end)))) changed = true; // K6HF21 beside E27HF1: as long, and nothing in the file is built like it
    const stem = a.slice(0, end), { fixed = [], about, has, one = [] } = house?.(g) ?? {}, ends = [0, ...runs(stem)].slice(0, -1), known = g.own1 && has && !has(stem) ? undefined : g.stems.get(stem), only = !known && g.stems.size === 1 ? [...g.stems.values()][0] : null;
    const text = g.from.map((i) => (i < 0 ? null : a[i])), firm = new Set(), strange = g.lone && (g.lone.get(stem) ?? g.sign(a)) !== g.sign(a); // a letter in front of the type that this equipment has not had
    // Only P1101B is in the file and nothing in it has two such letters: nobody knows whether what stands beside it counts for P1101A. GAS beside G is not beside L.
    if (strange && own.some((p, j) => !g.free[j] && !g.bySign[j] && !g.still[p] && (!/^[GHLX]?$/i.test(g.sign(a)) || (!digit[j] && [p - 1, p + 1].some((q) => g.from[q] >= end && g.from[q] < end + g.sign(a).length))))) changed = true;
    own.forEach((p, j) => {
      const k = g.level[j], front = a.slice(0, ends[k] ?? a.length), t = g.free[j] ? (g.byKind[j] ? g.kinds.get(letters(a, end)) : null) : (known && !(strange && g.bySign[j]) && sure(known, j) ? known : null) ?? only ?? (g.bySign[j] ? g.signs.get(g.sign(a)) : g.tables[k]?.get(front));
      // An area this sheet does not have: then the other sheets know better what stands there.
      if (put.has(p) || (fixed[j] && !(k > 0 && t && sure(t, j) && !about(k, front)))) { text[p] = put.get(p) ?? fixed[j]; firm.add(p); return; }
      if (fixed[j] === null && !known) return;
      if (t && sure(t, j)) text[p] = t.text[j];
      if (g.free[j] || known || (!only && (g.bySign[j] || (g.level[j] >= 0 && g.level[j] < 2)))) firm.add(p);
    });
    // D618 is on another sheet, with U1; here all have U2.
    if (known && has && !has(stem) && own.some((p, j) => one[j] && text[p] === known.text[j] && one[j] !== text[p]) && g.roams() === null) changed = true;
    // A number that counts through the plant is open as a whole, from the first digit that goes with this equipment. With one piece of equipment to go by, every long number is taken for one.
    const stretches = [];
    own.forEach((p, j) => { const l = stretches.at(-1); if (digit[j] && l && l.at(-1) === p - 1) l.push(p); else if (digit[j]) stretches.push([p]); });
    for (const places of stretches) if (places.some((p) => text[p] === null) || (only && places.length > 3)) { let on = false; for (const p of places) { on ||= !firm.has(p); if (on) text[p] = null; } }
    // 1F, B1: letters beside an open place are open with it, unless they are the same everywhere.
    const loose = (j) => !digit[j] && !g.free[j] && !known && g.level[j] !== 0;
    for (let again = true; again;) { again = false; own.forEach((p, j) => { if (text[p] !== null && loose(j) && ((own.includes(p - 1) && text[p - 1] === null) || (own.includes(p + 1) && text[p + 1] === null))) { text[p] = null; again = true; } }); }
    const vary = lengthsOf(g, alike), boxes = [];
    // 6" beside 10": the number is open as a whole.
    for (const { i, j } of vary) if (own.some((p) => p >= i && p < j && text[p] === null)) for (let p = i; p < j; p++) if (own.includes(p)) text[p] = null;
    for (const p of own) {
      if (text[p] !== null) continue;
      const l = boxes.at(-1);
      if (l && p - l.j < 3 && own.includes(l.j) && own.includes(p - 1)) { for (let k = l.j; k < p; k++) text[k] = null; l.j = p + 1; } else boxes.push({ i: p, j: p + 1 });
    }
    for (const b of boxes) {
      const js = own.flatMap((p, j) => (p >= b.i && p < b.j ? [j] : []));
      b.digits = js.every((j) => digit[j]);
      b.loose = js.some((j) => g.free[j] && !g.byKind[j]); // goes with this one component, not with the equipment
      b.most = b.j - b.i;
      b.over = 0;
      if (b.digits) {
        let p = b.i - 1;
        for (; (own.includes(p) || g.still[p]) && /^\d$/.test(text[p]); p--) { b.most++; b.over++; } // 0120 can become 1230
        const k = own.indexOf(p + 1), first = k < 0 ? [text[p + 1]] : [...g.stems.values()].map((s) => s.text[k]);
        if (!/^\d$/.test(text[p] ?? '') && !first.includes('0')) b.most++; // no zeros in front: D98 can become D100
      }
      else {
        for (let p = b.j; own.includes(p) && text[p] === 'X'; p++) b.most++; // FT30XXX can become FT301AX
        if (digit[js[0]]) for (let p = b.i - 1; (own.includes(p) || g.still[p]) && /^\d$/.test(text[p]); p--) b.most++; // 02-A1A can become 10-A1A
      }
      b.values = values(g, js);
      b.kind = js.some((j) => g.byKind[j]); // goes with the letters at the end
      for (const v of vary) if (v.i >= b.i && v.j <= b.j) { b.least = (b.least ?? b.j - b.i) - v.less; b.most += v.more; if (v.i === b.i && v.j === b.j) b.values = [...new Set([...b.values, ...v.values()])].sort((x, y) => x - y); }
    }
    for (const [p, q] of open) for (let j = 0, k; j < text.length; j = k + 1) {
      const from = (x) => g.from[x] >= p && g.from[x] < q;
      for (k = j; from(k); k++) text[k] = null;
      if (k > j) boxes.push({ i: j, j: k, digits: true, loose: true, most: k - j, values: [] });
    }
    boxes.sort((x, y) => x.i - y.i);
    const lengths = new Set(alike.filter((h) => meant(h, g)).map((h) => h.from.length));
    if (wide) { // the figures of F100 that are zeros elsewhere
      const [p, k] = wide, at = g.from.indexOf(k), n = k - p;
      return { g, end, lengths, roams: g.roams, text: [...text.slice(0, at), ...a.slice(p, k), ...text.slice(at)], from: [...g.from.slice(0, at), ...Array.from({ length: n }, (_, x) => p + x), ...g.from.slice(at)], boxes: boxes.map((b) => (b.i < at ? b : { ...b, i: b.i + n, j: b.j + n })), unsure: changed || (!!only && own.length > 0) };
    }
    return { g, end, lengths, roams: g.roams, text, from: g.from, boxes, unsure: changed || (!!only && own.length > 0) };
  }
  // Where in b the part begins that goes with the type and the number: nothing behind it depends on the equipment. -1: there is no such place.
  function rear(g) {
    if (g.rear === undefined) {
      const cut = g.end(g.one[0]), k = (j) => g.own.indexOf(j), mine = (j) => (g.from[j] < 0 ? g.free[k(j)] || g.bySign[k(j)] : g.from[j] >= cut), at = g.from.findIndex((_, j) => mine(j));
      g.rear = at < 0 || g.from.some((_, j) => j > at && !mine(j) && (g.from[j] >= 0 || !g.still[j])) ? -1 : at;
      while (g.rear > 0 && /\d/.test(g.one[1][g.rear]) && g.from[g.rear - 1] < 0 && g.still[g.rear - 1] && g.one[1][g.rear - 1] === '0') g.rear--; // the zero of 01-F, where others have 10-F
    }
    return g.rear;
  }
  // Does the same stand in front of F01-G and of V02 on every piece of equipment that has both?
  function sameFront(g, h) {
    if (g === h) return true;
    const fronts = (g) => (g.fronts ??= new Map([...g.stems].flatMap(([stem, t]) => { const l = g.from.slice(0, rear(g)).map((i, j) => (i < 0 ? t.text[g.own.indexOf(j)] : stem[i])); return l.includes(undefined) ? [] : [[g.which ? stem.replace(/[A-Za-z]$/, '') : stem, l.join('')]]; })));
    if (rear(g) < 0 || rear(h) < 0) return false;
    const mine = fronts(g), both = [...fronts(h)].filter(([stem]) => mine.has(stem));
    return both.length > 1 && enough(both.filter(([stem, t]) => mine.get(stem) === t).length, both.length);
  }
  // The code beside a for equipment that no row has, from one pair of it that was typed by hand: the front is the one of this pair, type and number go by the rule of all the others.
  function joined(groups, [one, two], a, house, here = () => false) {
    // What stands behind the equipment beside t, as if it were equipment of the group g.
    const behind = (g, t) => {
      const cut = g.end(t), end = t.slice(cut), front = [...(g.lone ?? [])].find(([, l]) => l === g.sign(t))?.[0] ?? g.one[0].slice(0, g.end(g.one[0]));
      const x = g.tails.has(look(end)) && front.length + end.length === g.n ? of(groups, front + end, house, here) : null, p = x?.g ? rear(x.g) : -1;
      return p < 0 || x.text.length !== x.g.from.length ? null : { g: x.g, cut, text: x.text.slice(p), from: x.from.slice(p).map((i) => (i < 0 ? -1 : i - front.length + cut)), boxes: x.boxes.filter((m) => m.i >= p).map((m) => ({ ...m, i: m.i - p, j: m.j - p })), unsure: x.unsure };
    };
    const order = groups.map((g) => [g, here(g)]).sort(([x, p], [y, q]) => q - p || y.rows - x.rows).map(([g]) => g), kind = ({ text }) => look(text.map((ch) => ch ?? '?').join('')).replace(/a+/g, 'a').replace(/0+/g, '0');
    let mine;
    if (!order.some((g) => { mine = behind(g, one); return mine && mine.text.length < two.length && mine.text.every((ch, j) => ch === null || ch === two[two.length - mine.text.length + j]); })) return null;
    const n = two.length - mine.text.length, next = order.reduce((x, g) => { if (x) return x; const y = behind(g, a); return y && (kind(y) === kind(mine) || y.text.includes(null) || mine.text.includes(null) || sameFront(mine.g, y.g)) ? y : null; }, null);
    if (!next) return null;
    // A type that is not in the file: its word is known from this pair.
    if (letters(one, mine.cut) === letters(a, next.cut) && next.text.length === mine.text.length) for (const m of next.boxes) if (m.kind && !m.loose) for (let j = m.i; j < m.j; j++) next.text[j] = two[n + j];
    const was = one.slice(0, mine.cut), now = a.slice(0, next.cut), front = takenOver([[was, two.slice(0, n)]]), text = [...two.slice(0, n)];
    if (was.length !== now.length) return null;
    // The L beside the G that was typed: it is put in where the G stands. Nobody knows what else changes with it when something in the front is not taken over and not the same everywhere, or when it is a number.
    let unsure = next.unsure;
    [...now].forEach((ch, i) => {
      if (ch === was[i]) return;
      const js = front.flatMap((k, j) => (k === i ? [j] : []));
      js.forEach((j) => { text[j] = ch; });
      if (!js.length || !/[A-Za-z]/.test(ch) || next.g.own.some((p) => p < rear(next.g) && !next.g.still[p])) unsure = true;
    });
    return { end: next.cut, lengths: new Set([two.length]), roams: () => null, text: [...text, ...next.text], from: [...front, ...next.from], boxes: next.boxes.filter((m) => next.text.slice(m.i, m.j).includes(null)).map((m) => ({ ...m, i: m.i + n, j: m.j + n })), unsure };
  }
  // What stands in these places elsewhere, when a few texts come back again and again: 1 2 3.
  function values(g, js) {
    const from = js.every((j) => g.byKind[j]) ? g.kinds : g.stems, found = new Set([...from.values()].map((s) => js.map((j) => s.text[j]).join('')));
    return found.size < 13 && (from === g.kinds || found.size * 2 <= from.size) ? [...found].sort() : [];
  }
  // A code of a length that is not in the file: only where the one as a whole stands in the other, M05 … E.
  function whole(groups, a) {
    const around = (g) => {
      if (!g.own.length) { const p = g.from[0]; return g.from.every((i, j) => i === p + j) ? { p, q: g.n - p - g.from.length, before: null } : null; } // b is a piece of a
      const p = g.from.indexOf(0), text = [...(g.tables[0]?.values() ?? [])][0]?.text.join('');
      return text && p >= 0 && g.stems.size > 1 && g.level.every((k) => !k) && g.from.every((i, j) => i === (j < p || j >= p + g.n ? -1 : j - p)) ? { p, q: 0, before: text.slice(0, p), behind: text.slice(p) } : null;
    };
    const all = groups.map(around), [one] = all;
    if (!one || new Set(all.map((x) => JSON.stringify(x))).size > 1 || a.length <= one.p + one.q) return null;
    const { p, q, before, behind } = one, [g] = groups;
    // What is left out begins with a - on every row and here with a figure: P9-T1201F01-1201 beside P9-T101F01-101 = T101F01
    if (before === null && g.one && ((p && sort(a[p - 1]) !== sort(g.one[0][p - 1])) || (q && sort(a[a.length - q]) !== sort(g.one[0][g.n - q])))) return null;
    const text = before === null ? a.slice(p, a.length - q) : before + a + behind;
    return { text: [...text], from: [...text].map((_, j) => (before === null ? j + p : j < p || j >= p + a.length ? -1 : j - p)), boxes: [], roams: () => null, unsure: false };
  }

  return { learn, look };
})();

// ==== xlsx reader: reads an .xlsx file inside the page. Nothing is uploaded. ====
// Only the parts that are needed are unzipped (sheet list, shared texts, the one chosen sheet),
// so a 19 MB workbook with 150 sheets still opens on a phone.
const X = (() => {
  class XlsxError extends Error {
    constructor(code) { super(code); this.code = code; }
  }

  // ---- zip -------------------------------------------------------------------------------
  const view = async (file, from, to) => new DataView(await file.slice(from, to).arrayBuffer());

  async function zipEntries(file) {
    const size = file.size;
    if (size < 22) throw new XlsxError('not-xlsx');
    const start = await view(file, 0, 8);
    if (start.getUint32(0, false) === 0xD0CF11E0) throw new XlsxError('old-or-locked');
    if (start.getUint32(0, true) !== 0x04034b50) throw new XlsxError('not-xlsx');

    const tailFrom = Math.max(0, size - 65557);
    const tail = await view(file, tailFrom, size);
    let end = tail.byteLength - 22;
    while (end >= 0 && tail.getUint32(end, true) !== 0x06054b50) end--;
    if (end < 0) throw new XlsxError('broken');
    let count = tail.getUint16(end + 10, true);
    let length = tail.getUint32(end + 12, true);
    let offset = tail.getUint32(end + 16, true);
    if (count === 0xFFFF || offset === 0xFFFFFFFF) {
      const locator = end - 20;
      if (locator < 0 || tail.getUint32(locator, true) !== 0x07064b50) throw new XlsxError('broken');
      const at = Number(tail.getBigUint64(locator + 8, true));
      const big = await view(file, at, at + 56);
      count = Number(big.getBigUint64(32, true));
      length = Number(big.getBigUint64(40, true));
      offset = Number(big.getBigUint64(48, true));
    }

    const dir = await view(file, offset, offset + length);
    const names = new TextDecoder();
    const entries = new Map();
    let p = 0;
    for (let i = 0; i < count && p + 46 <= dir.byteLength; i++) {
      if (dir.getUint32(p, true) !== 0x02014b50) throw new XlsxError('broken');
      const nameLength = dir.getUint16(p + 28, true);
      const extraLength = dir.getUint16(p + 30, true);
      const entry = {
        method: dir.getUint16(p + 10, true),
        packed: dir.getUint32(p + 20, true),
        size: dir.getUint32(p + 24, true),
        at: dir.getUint32(p + 42, true),
      };
      const name = names.decode(new Uint8Array(dir.buffer, p + 46, nameLength));
      let x = p + 46 + nameLength;
      const extraEnd = x + extraLength;
      while (x + 4 <= extraEnd) {
        const id = dir.getUint16(x, true), len = dir.getUint16(x + 2, true);
        if (id === 1) {
          let q = x + 4;
          for (const key of ['size', 'packed', 'at']) {
            if (entry[key] === 0xFFFFFFFF && q + 8 <= x + 4 + len) { entry[key] = Number(dir.getBigUint64(q, true)); q += 8; }
          }
        }
        x += 4 + len;
      }
      entries.set(name.replace(/^\//, ''), entry);
      p = extraEnd + dir.getUint16(p + 32, true);
    }
    return entries;
  }

  const canInflate = () => {
    try { new DecompressionStream('deflate-raw'); return true; } catch { return false; }
  };

  async function readText(file, entry, onBytes) {
    const head = await view(file, entry.at, entry.at + 30);
    if (head.getUint32(0, true) !== 0x04034b50) throw new XlsxError('broken');
    const from = entry.at + 30 + head.getUint16(26, true) + head.getUint16(28, true);
    const packed = file.slice(from, from + entry.packed);
    if (entry.method === 0) { const text = await packed.text(); onBytes?.(entry.size); return text; }
    if (entry.method !== 8) throw new XlsxError('broken');
    if (!canInflate()) throw new XlsxError('no-inflate');
    const reader = packed.stream().pipeThrough(new DecompressionStream('deflate-raw')).getReader();
    const decoder = new TextDecoder();
    const parts = [];
    try {
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        parts.push(decoder.decode(value, { stream: true }));
        onBytes?.(value.length);
      }
    } catch { throw new XlsxError('broken'); }
    parts.push(decoder.decode());
    return parts.join('');
  }

  // ---- xml -------------------------------------------------------------------------------
  const NAMED = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };
  const decode = (text) => {
    if (text.includes('&')) {
      text = text.replace(/&(?:#x([0-9a-fA-F]+)|#(\d+)|(\w+));/g, (all, hex, dec, name) => {
        if (name) return NAMED[name] ?? all;
        const code = hex ? parseInt(hex, 16) : +dec;
        return code <= 0x10FFFF ? String.fromCodePoint(code) : all;
      });
    }
    // Letters typed in full width (Ａ１) are the same code.
    if (/[\uFF01-\uFF5E]/.test(text) && /^[ -~\uFF01-\uFF5E\u3000]+$/.test(text)) text = text.normalize('NFKC');
    return text.includes('_x') ? text.replace(/_x([0-9a-fA-F]{4})_/g, (all, hex) => String.fromCharCode(parseInt(hex, 16))) : text;
  };
  const attributes = (text) => {
    const found = {};
    for (const m of text.matchAll(/([\w:.-]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g)) found[m[1]] = decode(m[2] ?? m[3]);
    return found;
  };
  // Some programs write <x:row> instead of <row>.
  const prefixOf = (xml, rootName) => (new RegExp(`<([\\w.-]+:)?${rootName}[\\s>/]`).exec(xml.slice(0, 4000)) ?? [])[1] ?? '';

  // Text of <si> or <is>: all <t> runs, without the reading aids in <rPh>.
  const richText = (xml, p) => {
    if (xml.includes(`<${p}rPh`)) xml = xml.replace(new RegExp(`<${p}rPh[\\s>][\\s\\S]*?</${p}rPh>`, 'g'), '');
    let out = '', i = 0;
    const open = `<${p}t`, close = `</${p}t>`;
    for (;;) {
      i = xml.indexOf(open, i);
      if (i < 0) return decode(out);
      const next = xml[i + open.length];
      const gt = xml.indexOf('>', i);
      if (gt < 0) return decode(out);
      if ((next !== '>' && next !== ' ' && next !== '/') || xml[gt - 1] === '/') { i = gt; continue; }
      const stop = xml.indexOf(close, gt);
      if (stop < 0) return decode(out);
      out += xml.slice(gt + 1, stop);
      i = stop + close.length;
    }
  };

  function parseShared(xml) {
    const p = prefixOf(xml, 'sst');
    const open = `<${p}si`, close = `</${p}si>`;
    const list = [];
    let i = 0;
    for (;;) {
      i = xml.indexOf(open, i);
      if (i < 0) return list;
      const gt = xml.indexOf('>', i);
      if (gt < 0) return list;
      if (xml[gt - 1] === '/') { list.push(''); i = gt; continue; }
      const stop = xml.indexOf(close, gt);
      if (stop < 0) return list;
      list.push(richText(xml.slice(gt + 1, stop), p));
      i = stop + close.length;
    }
  }

  const columnNumber = (letters) => {
    let n = 0;
    for (const ch of letters) n = n * 26 + ch.charCodeAt(0) - 64;
    return n;
  };

  const columnName = (n) => (n > 26 ? columnName(Math.floor((n - 1) / 26)) : '') + String.fromCharCode(65 + ((n - 1) % 26));
  const MOST_COLUMNS = 100;

  // → [{ n: row number, cells: { B: 'text', C: 'text' } }] for the wanted columns, or for the first 100.
  // zeros: how many digits a number is filled up to, by the style of its cell.
  function parseSheet(xml, shared, wanted, zeros) {
    const p = prefixOf(xml, 'worksheet');
    const letters = wanted && new Map(wanted.map((c) => [columnNumber(c), c]));
    const last = letters ? Math.max(...letters.keys()) : MOST_COLUMNS;
    const rowRe = new RegExp(`<${p}row(\\s[^>]*?)?(?:/>|>([\\s\\S]*?)</${p}row>)`, 'g');
    const cellRe = new RegExp(`<${p}c(\\s[^>]*?)?(?:/>|>([\\s\\S]*?)</${p}c>)`, 'g');
    const valueRe = new RegExp(`<${p}v(?:\\s[^>]*)?>([\\s\\S]*?)</${p}v>`);
    const rows = [];
    let rowNumber = 0;
    for (const row of xml.matchAll(rowRe)) {
      const at = /\sr="(\d+)"/.exec(row[1] ?? '');
      rowNumber = at ? +at[1] : rowNumber + 1;
      const cells = {};
      let column = 0, any = false;
      for (const cell of (row[2] ?? '').matchAll(cellRe)) {
        const attr = cell[1] ?? '';
        const ref = /\sr="([A-Z]+)\d+"/.exec(attr);
        column = ref ? columnNumber(ref[1]) : column + 1;
        if (column > last) break;
        const name = letters ? letters.get(column) : columnName(column);
        if (!name || cell[2] === undefined) continue;
        const type = /\st="(\w+)"/.exec(attr)?.[1];
        const value = valueRe.exec(cell[2])?.[1];
        let text = '';
        if (type === 's') text = shared[+value] ?? '';
        else if (type === 'inlineStr') text = richText(cell[2], p);
        else if (type === 'b') text = value === '1' ? 'TRUE' : value === '0' ? 'FALSE' : '';
        else if (value !== undefined) text = /e/i.test(value) && Number.isSafeInteger(+value) ? String(+value) : decode(value);
        text = text.trim();
        if ((!type || type === 'n') && zeros.length && /^\d+$/.test(text)) text = text.padStart(zeros[/\ss="(\d+)"/.exec(attr)?.[1]] ?? 0, '0');
        if (text !== '') { cells[name] = text; any = true; }
      }
      if (any) rows.push({ n: rowNumber, cells });
    }
    return rows;
  }

  // ---- workbook --------------------------------------------------------------------------
  const join = (base, target) => {
    if (target.startsWith('/')) return target.slice(1);
    const parts = base.split('/').slice(0, -1);
    for (const part of target.split('/')) {
      if (part === '..') parts.pop();
      else if (part !== '.') parts.push(part);
    }
    return parts.join('/');
  };
  const relations = (xml, base) => {
    const p = prefixOf(xml, 'Relationships');
    return [...xml.matchAll(new RegExp(`<${p}Relationship\\s([^>]*?)/?>`, 'g'))].map((m) => {
      const a = attributes(m[1]);
      return { id: a.Id, type: a.Type ?? '', path: join(base, a.Target ?? '') };
    });
  };

  async function open(file, onProgress) {
    const entries = await zipEntries(file);
    const need = (path) => {
      const entry = entries.get(path);
      if (!entry) throw new XlsxError('not-xlsx');
      return readText(file, entry);
    };
    let bookPath = 'xl/workbook.xml';
    if (entries.has('_rels/.rels')) {
      const main = relations(await need('_rels/.rels'), '').find((r) => r.type.endsWith('/officeDocument'));
      if (main) bookPath = main.path;
    }
    const book = await need(bookPath);
    const relPath = bookPath.replace(/([^/]+)$/, '_rels/$1.rels');
    const rels = relations(await need(relPath), bookPath);
    const byId = new Map(rels.map((r) => [r.id, r]));
    const p = prefixOf(book, 'workbook');
    const sheets = [...book.matchAll(new RegExp(`<${p}sheet\\s([^>]*?)/?>`, 'g'))].map((m) => {
      const a = attributes(m[1]);
      const idKey = Object.keys(a).find((k) => k.endsWith(':id')) ?? 'id';
      return { name: a.name ?? '', hidden: !!a.state && a.state !== 'visible', path: byId.get(a[idKey])?.path };
    }).filter((s) => s.path && entries.has(s.path));
    if (!sheets.length) throw new XlsxError('not-xlsx');

    const entryOf = (kind) => entries.get(rels.find((r) => r.type.endsWith(kind))?.path);
    let shared, zeros;
    const sharedEntry = entryOf('/sharedStrings');
    // A cell with the format 0000000000 keeps 4710000001 and shows 0004710000001: the width of such formats, by style.
    async function zeroStyles() {
      const entry = entryOf('/styles');
      if (!entry) return [];
      const css = await readText(file, entry), p = prefixOf(css, 'styleSheet'), wide = new Map();
      for (const m of css.matchAll(new RegExp(`<${p}numFmt\\s([^>]*?)/?>`, 'g'))) { const a = attributes(m[1]); if (/^0{2,}$/.test(a.formatCode ?? '')) wide.set(a.numFmtId, a.formatCode.length); }
      if (!wide.size) return [];
      const from = css.indexOf(`<${p}cellXfs`), to = css.indexOf(`</${p}cellXfs>`, from);
      return [...css.slice(from, to).matchAll(new RegExp(`<${p}xf\\s([^>]*?)/?>`, 'g'))].map((m) => wide.get(/numFmtId="(\d+)"/.exec(m[1])?.[1]) ?? 0);
    }

    return {
      sheets,
      // Every text in the whole workbook once loaded; used to see whether a new code already exists anywhere.
      texts: () => shared ?? [],
      async rows(sheet, wanted) {
        const sheetEntry = entries.get(sheet.path);
        const total = sheetEntry.size + (shared || !sharedEntry ? 0 : sharedEntry.size);
        let done = 0;
        const step = (n) => { done += n; onProgress?.(Math.min(1, done / Math.max(1, total))); };
        if (!shared) shared = sharedEntry ? parseShared(await readText(file, sharedEntry, step)) : [];
        zeros ??= await zeroStyles();
        return parseSheet(await readText(file, sheetEntry, step), shared, wanted, zeros);
      },
    };
  }

  // ---- finding the codes -----------------------------------------------------------------
  // A code is one word of letters and digits (dashes and dots allowed, also the long dashes Office puts in by itself); a long number counts too, a price, a date, a telephone number or an address does not.
  // loose: short ones and ones with spaces (P-101 A FV 05) or Chinese as well; tried only when a workbook has nothing better.
  const DATE_OR_PHONE = /^(19|20)\d\d-\d\d?-\d\d?$|^0\d{1,3}-\d{3,4}-?\d{3,4}$/;
  const codeLike = (t, loose) => {
    if (t.length > 60 || !/\d/.test(t)) return false;
    const letters = /[A-Za-z]/.test(t);
    if (loose && t.length > 3 && letters && /^[ -~\u2010-\u2027\u2212\u3400-\u9fff]+$/.test(t)) return true;
    return t.length > 4 && /^[!-~\u2010-\u2027\u2212]+$/.test(t) && (letters ? !/^\w+:\/\/|@\w+\./.test(t) : /^[\d-]{8,}$/.test(t) && !DATE_OR_PHONE.test(t));
  };
  // Figures only with marks between them (01-1205-0012, 12.305.0014), tried when a workbook has nothing else. Dates are left out, also 112.05.18 as written in Taiwan.
  const figureCode = (t) => t.length > 7 && /^\d+([./-]\d+){2,}$/.test(t) && !/^((19|20)?\d|1\d)\d[./-]\d\d?[./-]\d\d?$/.test(t);
  const shape = (t) => t.replace(/\d/g, '9');
  // The lengths most codes have. A heading that happens to look like a code has another one.
  function usualLengths(list) {
    const seen = new Map();
    for (const t of list) seen.set(t.length, (seen.get(t.length) ?? 0) + 1);
    const most = Math.max(...seen.values());
    return new Set([...seen].filter(([, n]) => n === most || (n > 2 && n >= list.length * .02)).map(([length]) => length));
  }

  // Which columns hold codes, and the codes down to the last row:
  // { heads: { B: '16碼', C: '元件編號' }, rows: [{ n: 3, B: '…', C: '…' }] }
  // What to accept when there is nothing better: loose, see above; again: the same codes on many rows, one for each reading;
  // few: a single code, in a column that another sheet of the workbook fills with codes.
  function codeTable(rows, { loose = false, again = false, few = false, figures = false } = {}) {
    const like = (t) => (figures ? figureCode(t) : codeLike(t, loose));
    const names = [...new Set(rows.flatMap((r) => Object.keys(r.cells)))].sort((a, b) => columnNumber(a) - columnNumber(b));
    const foot = {}, heads = {}, first = {}, title = {}, sizes = {}, shapes = {}, lists = [];
    let copy = null; // the same codes once more in the next column
    const before = (c, n) => rows.filter((r) => r.n < n && r.cells[c]).at(-1)?.cells[c].slice(0, 20) ?? '';
    for (const c of names) {
      const filled = rows.filter((r) => r.cells[c]), top = filled[0].cells[c];
      let good = filled.filter((r) => like(r.cells[c]));
      // A heading that looks like a code comes back on every printed page; the codes do not.
      if (good.filter((r) => r.cells[c] === top).length > 2 && new Set(good.map((r) => r.cells[c])).size > good.length * .8) { title[c] = top; good = good.filter((r) => r.cells[c] !== top); }
      if (good.length < (few ? 1 : 3) || good.length < filled.length * .3) continue;
      const texts = good.map((r) => r.cells[c]), usual = usualLengths(texts), different = new Set(texts);
      if (figures && new Set(texts.map((t) => t.replace(/\d+$/, ''))).size > texts.length * .5) continue; // telephone numbers have no front in common
      if (different.size < (few ? 1 : again ? 3 : texts.length * .5)) continue; // the same few words over and over are not codes
      const take = () => { first[c] = good.find((r) => usual.has(r.cells[c].length)).n; sizes[c] = usual; shapes[c] = new Set(texts.map(shape)); };
      // The same codes a second time (a printout beside the table) are no second choice. Right beside them and row by row they are: short code and full code are the same here.
      if (lists.some((l) => texts.filter((t) => l.has(t)).length > texts.length * .9)) {
        const [one] = Object.keys(first);
        if (lists.length === 1 && columnNumber(c) === columnNumber(one) + 1 && good.filter((r) => r.cells[one] === r.cells[c]).length > good.length * .9) copy = take;
        continue;
      }
      take();
      lists.push(different);
      if (lists.length === 4) break;
    }
    if (lists.length === 1) copy?.();
    const found = Object.keys(first);
    for (const c of found) {
      // A code of another length above the first usual one looks like a heading. It is a code when another column has one beside it,
      // or, with a single column, when it begins like the codes below or is the second of its kind.
      const above = rows.filter((r) => r.n < first[c] && r.cells[c] && r.cells[c] !== title[c] && like(r.cells[c]));
      const front = rows.find((r) => r.n === first[c]).cells[c].slice(0, 4);
      const from = found.length > 1 ? above.find((r) => found.some((o) => o !== c && r.n >= first[o] && r.cells[o])) : above.find((r) => r.cells[c].startsWith(front)) ?? above[1];
      if (from) first[c] = from.n;
      heads[c] = before(c, first[c]);
      // Below the table, behind an empty row: a single text of another length and with another beginning is the number of the form.
      const filled = rows.filter((r) => r.cells[c]), usual = (r) => sizes[c].has(r.cells[c].length), below = filled.slice(filled.findLastIndex(usual) + 1), odd = below.filter((r) => codeLike(r.cells[c], loose));
      foot[c] = odd.length === 1 && odd[0].n > filled.findLast(usual).n + 1 && !odd[0].cells[c].startsWith(front) ? odd : [];
    }
    // M99 00000020GF05: a space too many is left out when the code then has one of the usual lengths.
    const clean = (t, c) => { if (!t || t === title[c]) return ''; if (like(t) || shapes[c].has(shape(t))) return t; const bare = t.replace(/\s+/g, ''); return sizes[c].has(bare.length) && like(bare) ? bare : ''; }; // 1906-01-12 among 1205-01-12 is no date
    const list = [];
    for (const r of rows) {
      const row = { n: r.n };
      for (const c of found) { const t = r.n >= first[c] && !foot[c].includes(r) && clean(r.cells[c], c); if (t) row[c] = t; }
      if (Object.keys(row).length > 1) list.push(row);
    }
    return { heads, rows: list };
  }

  return { open, codeTable };
})();

// ==== host: the one element in the page, messages, settings, the kept workbook, pads, touch, place ====
const A = (() => {
  const root = document.createElement('div');
  root.id = 'strforge-excel';
  root.style.display = 'none';
  const $ = (q, at = root) => at.querySelector(q);
  const $$ = (q, at = root) => [...at.querySelectorAll(q)];
  const esc = (t) => String(t ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  const ICON = {
    del: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 5h12v14H9l-7-7zM12.5 9.500l5 5M17.500 9.500l-5 5"/></svg>',
    close: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18"/></svg>',
    plus: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg>',
  };

  // ---- messages to the app: they wait here until the app asks for the next one ------------------
  const waiting = [], asking = [];
  const send = (message) => { const text = JSON.stringify(message); if (asking.length) asking.shift()(text); else waiting.push(text); };
  const next = () => new Promise((go) => { if (waiting.length) go(waiting.shift()); else asking.push(go); });

  // ---- state -----------------------------------------------------------------------------------
  const RIGHT = ['7', '8', '9', 'done', '4', '5', '6', 'clear', '1', '2', '3', 'next', '.', '0', 'del', 'del'];
  const LEFT = ['done', '7', '8', '9', 'clear', '4', '5', '6', 'next', '1', '2', '3', 'del', 'del', '0', '.'];
  const BEFORE = ['7', '8', '9', 'del', '4', '5', '6', '', '1', '2', '3', 'clear', '', '0', '.', 'done'];
  const LAYOUTS = { right: RIGHT, left: LEFT, before: BEFORE };
  const state = { view: 'excel', list: [], column: 'B', sheet: '', cuts: {}, taught: [], lower: false, keys: { cells: RIGHT, side: 'right', height: 58, width: 100 } };

  // Kept on this phone: what was chosen in here, and for the entries that came from Excel their other column.
  const STORE = 'strforge.excel.v1';
  let stored = {}; // entries by their text, until the app has sent its list
  // By their text. Two codes of B can have the same one in C: such a text has a list of entries, in their order.
  function fromExcel() {
    const found = new Map();
    for (const x of state.list) if (x.col !== PLAIN) found.set(x[x.col], [...(found.get(x[x.col]) ?? []), x]);
    return Object.fromEntries([...found].map(([text, own]) => [text, own.length > 1 ? own : own[0]]));
  }
  function keep() {
    const { column, sheet, cuts, taught, lower } = state, entries = stored ?? fromExcel();
    try { localStorage.setItem(STORE, JSON.stringify({ column, sheet, cuts, taught, lower, entries })); } catch { /* private mode or no room: nothing is kept */ }
  }
  function takeKept() {
    let saved;
    try { saved = JSON.parse(localStorage.getItem(STORE)); } catch { return; }
    if (!saved || typeof saved !== 'object') return;
    for (const k of ['column', 'sheet', 'cuts', 'lower']) if (saved[k] && typeof saved[k] === typeof state[k]) state[k] = saved[k];
    if (Array.isArray(saved.taught)) state.taught = saved.taught.filter((x) => ['from', 'to', 'a', 'b'].every((k) => typeof x?.[k] === 'string'));
    if (saved.entries && typeof saved.entries === 'object') stored = saved.entries;
  }

  // ---- the list belongs to the app: plain texts ---------------------------------------------------
  // An entry in here: { col: the column shown, made: the one it was put together in, B: 'M99…', C: '0001…', cut: { B: [lengths], C: [lengths] }, heads: { B: '16碼', C: '元件編號' } };
  // one that did not come from Excel: { col: 'text', text: '…', cut: { text: [length] } }
  const PLAIN = 'text';
  const texts = () => state.list.map((x) => x[x.col]);
  // Whether a kept entry is this text, and its cuts show all of it.
  const whole = (x, text) => x?.[x.col] === text && x.cut?.[x.col] && Object.keys(x.cut).every((c) => typeof x[c] === 'string' && Array.isArray(x.cut[c]) && x.cut[c].reduce((n, k) => n + k, 0) >= x[c].length);
  function takeList({ items }) {
    if (!stored && JSON.stringify(items) === JSON.stringify(texts())) return;
    const have = new Map(Object.entries(stored ?? fromExcel()).map(([text, own]) => [text, [own].flat().filter((x) => whole(x, text))]));
    const take = (text) => have.get(text)?.shift(); // each once: the same text put together in 原本 stays what it is
    forgetUndo();
    stored = null;
    state.list = items.map((text) => ({ ...(take(text) ?? { col: PLAIN, [PLAIN]: text, cut: { [PLAIN]: [text.length] } }) }));
    keep();
    listChanged();
  }
  function tellList() { stored = null; keep(); send({ type: 'list', items: texts() }); }

  // ---- the last workbook, kept on this phone --------------------------------------------------------
  const shelf = (mode, run) => new Promise((resolve, reject) => {
    const ask = indexedDB.open('strforge-excel', 1);
    ask.onupgradeneeded = () => ask.result.createObjectStore('file');
    ask.onerror = () => reject(ask.error);
    ask.onsuccess = () => {
      const db = ask.result;
      try {
        const t = db.transaction('file', mode), found = run(t.objectStore('file'));
        t.oncomplete = () => { db.close(); resolve(found?.result); };
        t.onabort = () => { db.close(); reject(t.error); };
      } catch (error) { db.close(); reject(error); }
    };
  });
  const lastBook = () => shelf('readonly', (s) => s.get('last')).then((x) => (x ? new File([x.bytes], x.name) : null)).catch(() => null);
  // still: whether this workbook is the one that is open. When there is no room for it, the one before goes all the same.
  // copied: gets the copy in memory.
  async function keepBook(file, still, copied) {
    try {
      const bytes = await file.arrayBuffer();
      copied(new Blob([bytes]));
      if (still()) await shelf('readwrite', (s) => { s.put({ name: file.name, bytes }, 'last'); });
    } catch { if (still()) await shelf('readwrite', (s) => { s.clear(); }).catch(() => {}); }
  }

  // ---- pads --------------------------------------------------------------------------------------
  let marked = false;  // true: the old text is highlighted and the next key replaces it
  let tapped = 0;      // when what is typed was tapped last; 0: typing began in another way (打字)
  let writer = null;   // what is typed at the moment: { name, kind, max, over, get, set, draw, done }

  // 'right|58|100|right|-': layout, height, width, side of the own layout, its 16 cells.
  const CELLS = { DONE: 'done', CLEAR: 'clear', NEXT: 'next', BACK: 'del', _: '' };
  function setPad({ text }) {
    const [layout, height, width, side, own = ''] = text.split('|'), cells = own.trim().split(/\s+/), mine = layout === 'own' && cells.length === 16, within = (n, a, b, usual) => (+n ? Math.min(b, Math.max(a, +n)) : usual);
    state.keys = { cells: mine ? cells.map((c) => CELLS[c] ?? (/^[\d.]$/.test(c) ? c : '')) : LAYOUTS[layout] ?? RIGHT, side: (mine ? side : layout) === 'left' ? 'left' : 'right', height: within(height, 44, 76, 58), width: within(width, 64, 100, 100) };
    drawPad();
  }

  // Two neighbouring cells with the same action become one wide key.
  function slots(cells) {
    const list = [];
    for (let i = 0; i < 16; i++) {
      const col = i % 4, before = list[list.length - 1];
      if (col && cells[i] && cells[i] === cells[i - 1] && before?.key === cells[i]) before.cells.push(i);
      else list.push({ key: cells[i], cells: [i] });
    }
    return list;
  }
  const FACE = { abc: 'ABC', del: ICON.del, done: '完成', clear: '清空', next: '下一格', space: '空白', shift: 'A/a', '': '' };
  const SAY = { del: '刪除', '.': '小數點', '': '空的' };
  function keysHtml() {
    const { side, cells } = state.keys, spare = writer.name !== 'twin' ? -1 : cells.includes('.') ? cells.indexOf('.') : cells.indexOf(''); // figures of the other column can turn out to be letters
    return `<div class="keys${side === 'left' ? ' left' : ''}">${slots(cells.map((c, i) => (i === spare ? 'abc' : c))).map((s) => {
      const row = Math.floor(s.cells[0] / 4) + 1, col = (s.cells[0] % 4) + 1;
      const kind = s.key === '' ? ' none' : /^[\d.]$/.test(s.key) ? '' : ' fn';
      return `<button class="key${kind}" data-key="${s.key}" style="grid-area:${row}/${col}/auto/span ${s.cells.length}"${SAY[s.key] ? ` aria-label="${SAY[s.key]}"` : ''}>${FACE[s.key] ?? s.key}</button>`;
    }).join('')}</div>`;
  }
  const ABC = [[...'1234567890'], [...'QWERTYUIOP'], [...'ASDFGHJKL'], ['shift', ...'ZXCVBNM', 'del'], ['clear', 'space', '.', ',', '-', '_', 'done']];
  const abcHtml = () => `<div class="abc">${ABC.map((r) => `<div>${r.map((c) => `<button class="key${FACE[c] ? ' fn' : ''}${c === 'done' ? ' wide' : ''}" data-key="${c}"${SAY[c] ? ` aria-label="${SAY[c]}"` : ''}>${FACE[c] ?? (state.lower ? c.toLowerCase() : c)}</button>`).join('')}</div>`).join('')}</div>`;

  function drawPad() {
    root.style.setProperty('--kh', state.keys.height);
    root.style.setProperty('--kw', state.keys.width);
    const open = !!writer, pad = $('.pad'), abc = writer?.kind === 'text', kind = abc ? 'abc' + state.lower : state.keys.side + state.keys.cells + (writer?.name === 'twin');
    if (open && pad.hidden) last.opened = true;
    pad.hidden = !open;
    if (open && pad.dataset.kind !== kind) { pad.innerHTML = abc ? abcHtml() : keysHtml(); pad.dataset.kind = kind; }
    root.classList.toggle('typing', open);
    root.classList.toggle('piece', open && writer.name === 'piece'); // a piece of a code
  }

  function typed(text, key, kind, max = writer.max) {
    if (kind === 'digits') return /\d/.test(key) && text.length < max ? text + key : text;
    return text.length < Math.min(max ?? 200, 200) ? text + (key === 'space' ? ' ' : state.lower ? key.toLowerCase() : key) : text;
  }
  function press(key) {
    if (!key || !writer) return;
    if (key === 'shift') { state.lower = !state.lower; keep(); drawPad(); return; }
    if (key === 'abc') { writer.kind = 'text'; drawPad(); return; }
    if (key === 'done' || key === 'next') { const { next } = writer; finish(); return key === 'next' ? next?.() : undefined; }
    const w = writer, all = marked || key === 'clear', now = w.get();
    marked = false;
    if (w.over) {
      if (all) Object.assign(w, { old: '', fresh: '' });
      if (key === 'del') { if (w.fresh) w.fresh = w.fresh.slice(0, -1); else Object.assign(w, { old: w.old.slice(0, -1), end: true }); } // deleted by hand: from there on it is typed at the end
      else if (key !== 'clear') w.fresh = typed(w.fresh, key, w.kind, w.end ? w.max - w.old.length : w.max);
      w.split = w.end ? [w.old, w.fresh, ''] : K.over(w.old, w.fresh);
      w.set(w.split.join(''));
    } else w.set(key === 'clear' ? '' : key === 'del' ? (all ? '' : now.slice(0, -1)) : typed(all ? '' : now, key, w.kind));
    w.draw(marked, w.split);
  }

  // Ends typing; what was typed stays.
  function finish() {
    if (!writer) return;
    const w = writer;
    stopWriting();
    w.done();
  }
  function stopWriting() { if (!writer) return; writer = null; marked = false; drawPad(); }
  // What is typed replaces the highlighted text. over: nothing is highlighted, only as much is replaced as is typed.
  function write(name, next, { byTap = false } = {}) {
    finish();
    tapped = byTap ? performance.now() : 0;
    writer = { name, kind: 'text', ...next };
    if (next.over) Object.assign(writer, { old: next.get(), fresh: '', split: [next.get(), '', ''] });
    marked = !next.over && next.get() !== '';
    drawPad();
    next.draw(marked, writer.split);
  }
  // A text is highlighted when typing begins, and stays so when it is tapped twice in a row.
  // Tapped once more, a little later, the highlight goes and the cursor stands at the end; and back again.
  function mark() {
    const now = performance.now(), stay = tapped ? now - tapped < 400 : marked;
    tapped = now;
    if (stay) return;
    marked = !marked && writer.get() !== '';
    writer.draw(marked, writer.split);
  }

  // ---- 清空, with 復原 on the same button --------------------------------------------------------
  let undo = null; // { button, label, back, over, at, timer }
  function forgetUndo() {
    if (!undo) return;
    const { button, label, over, timer } = undo;
    clearTimeout(timer);
    button.textContent = label;
    undo = null;
    over?.();
  }
  // over: what to draw when the offer has ended without being taken.
  function offerUndo(button, back, over) {
    forgetUndo();
    const label = button.textContent;
    button.textContent = '復原';
    undo = { button, label, back, over, at: performance.now(), timer: setTimeout(forgetUndo, 7000) };
  }
  // The page was drawn anew: the offer goes on, on the new button.
  function moveUndo(button) { if (undo && button) { undo.button = button; button.textContent = '復原'; } }
  // true: this button says 復原 at the moment. The second tap of a double tap on 清空 does nothing.
  function takeBack(button) {
    if (undo?.button !== button) return false;
    if (performance.now() - undo.at < 400) return true;
    const { back } = undo;
    undo.over = null;
    forgetUndo();
    back();
    return true;
  }

  // ---- files and clipboard ---------------------------------------------------------------------
  async function saveFile(name, data) {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([data], { type: 'application/octet-stream; charset=utf-8' })); // as the app itself does it in Safari; the ending of the name says what it is
    a.download = name;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 60000);
  }
  async function copy(text) {
    try { await navigator.clipboard.writeText(text); return true; } catch { /* try the old way */ }
    const t = document.createElement('textarea');
    t.value = text;
    t.style.cssText = 'position:fixed;top:0;opacity:0;-webkit-user-select:text;user-select:text';
    root.append(t);
    t.select();
    let ok = false;
    try { ok = document.execCommand('copy'); } catch { ok = false; }
    t.remove();
    return ok;
  }
  // The button itself says what happened, then goes back to its name.
  function tell(button, text) {
    if (button.dataset.label === undefined) button.dataset.label = button.textContent;
    button.textContent = text;
    clearTimeout(button.telling);
    button.telling = setTimeout(() => { button.textContent = button.dataset.label; delete button.dataset.label; }, 1400);
  }

  // ---- touch -----------------------------------------------------------------------------------
  let shown = false;
  const stop = (e) => { e.stopImmediatePropagation(); e.preventDefault(); };
  // Listeners of the window; they do nothing while the layer is away.
  const on = (type, run, first = true) => addEventListener(type, (e) => { if (shown) run(e); }, first);
  // The second tap of a double tap must not hit what the first one has just brought to that place (完成 → the tab bar of the app under it).
  // When a pad has opened, the page has moved up under the finger; that is seen later, so the same place counts longer. Not for the keys: the first of them can be pressed at once.
  let last = { t: -1e9 }, late = false, onKey = false;
  // What is left of a tap on the app that has brought this layer up (復原 in its own list → 清空 in here): a click without a finger landing in here first.
  let came = -1e9;
  const held = new Set(); // the fingers of such taps and those on keys; another finger may rest on the app meanwhile
  function touches() {
    on('pointerdown', (e) => {
      const b = e.target.closest?.('button'), name = b ? JSON.stringify(b.dataset) : e.target.matches?.('.cover') && 'cover', key = !!b?.matches('.key');
      onKey = key;
      late = e.timeStamp - last.t < (last.opened && !key ? 900 : 350) && Math.hypot(e.clientX - last.x, e.clientY - last.y) < 30 && last.name && name !== last.name && !(key && last.key);
      held[late || key ? 'add' : 'delete'](e.pointerId);
      if (late) return stop(e);
      last = { t: e.timeStamp, x: e.clientX, y: e.clientY, name, key };
    });
    // What is left of such a tap does not reach the app either.
    on('pointermove', (e) => { if (held.has(e.pointerId) && e.buttons && !root.contains(e.target)) stop(e); });
    on('pointerup', (e) => { if (held.has(e.pointerId) && !root.contains(e.target)) { release(); stop(e); } });
    on('click', (e) => { if ((late || onKey || (last.t < came && e.timeStamp - came < 700)) && e.detail) stop(e); });
    for (const type of ['pointerup', 'pointercancel', 'blur']) on(type, release, false);

    // Keys act the moment the finger lands, also when two fingers overlap. ⌫ repeats while held.
    const pad = $('.pad');
    pad.addEventListener('pointerdown', (e) => {
      const key = e.target.closest('.key');
      if (!key) return;
      e.preventDefault();
      key.classList.add('down');
      press(key.dataset.key);
      if (key.dataset.key === 'del') { clearTimeout(repeat); repeat = setTimeout(() => { repeat = setInterval(() => press('del'), 75); }, 420); }
    });
    // The keyboard of a computer and assistive tools press keys with a click that has no pointer.
    pad.addEventListener('click', (e) => { const key = e.target.closest('.key'); if (key && e.detail === 0) press(key.dataset.key); });
    root.addEventListener('touchstart', () => {}, { passive: true }); // lets :active show on iPhone
    root.addEventListener('contextmenu', (e) => { if (e.target.closest('.key')) e.preventDefault(); });

    // While a pad is open the keys belong to it, not to the app.
    on('keydown', (e) => {
      if (!writer || e.ctrlKey || e.metaKey || e.altKey) return;
      const map = { Backspace: 'del', Delete: 'clear', Enter: 'done', Tab: 'done', Escape: 'done', Decimal: '.' };
      const text = writer.kind === 'text';
      const key = map[e.key] ?? (text && e.key === ' ' ? 'space' : /^[0-9.]$/.test(e.key) || (text && /^[A-Za-z_,-]$/.test(e.key)) ? e.key.toUpperCase() : null);
      if (!key) return;
      stop(e);
      press(key);
    });
    // The space key also presses the button it was last used on, when it is let go.
    on('keyup', (e) => { if (e.key === ' ' && writer) stop(e); });
  }
  let repeat;
  const release = () => { clearTimeout(repeat); clearInterval(repeat); $$('.key.down').forEach((k) => k.classList.remove('down')); };

  // ---- place -----------------------------------------------------------------------------------
  // stale: something has changed while the layer was away. The same view again only moves it; texts that fill the width are then measured again.
  let stale = true, wide = 0, turning;
  function place({ view, x, y, w, h, foot = 0 }) {
    const back = !shown, other = view !== state.view, turned = w !== wide;
    for (const [k, v] of Object.entries({ x, y, w, h, foot })) root.style.setProperty('--' + k, v + 'px');
    root.style.display = '';
    if (back) came = performance.now();
    shown = true;
    wide = w;
    if (other) { finish(); $('.cover').hidden = true; state.view = view; }
    if (other || (back && (stale || turned))) { clearTimeout(turning); draw(); }
    else if (turned) { clearTimeout(turning); turning = setTimeout(() => { if (writer) writer.draw(marked, writer.split); else draw(); }, 60); }
  }
  function hide() {
    finish();
    release();
    $('.cover').hidden = true;
    root.style.display = 'none';
    shown = late = onKey = false;
  }
  // true: this can be drawn now. Otherwise it is drawn when the layer comes back.
  const ready = () => { stale = !shown; return shown; };

  function start(css) {
    root.innerHTML = `<style>${css}</style><div class="app"><div class="page"><p class="message" role="status" hidden></p><div class="body"></div></div><div class="pad" hidden></div></div>
      <div class="cover" hidden></div><input type="file" accept=".xlsx,.xlsm,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" hidden>`;
    takeKept();
    drawPad();
    touches();
    document.body.append(root);
  }

  return {
    $, $$, esc, ICON, state, keep, tellList, lastBook, keepBook, copy, saveFile, tell, offerUndo, moveUndo, undoing: () => !!undo, forgetUndo, takeBack,
    write, mark, writing: () => writer?.name, finish, stopWriting, ready,
    start, next, place, hide, takeList, setPad,
  };
})();

// ==== Excel view: tap a whole code of a workbook; it comes apart by itself and every piece is changed by tapping ====
const { $, esc, ICON } = A;
const S = () => A.state;
const pad = (n, width) => String(n).padStart(width, '0');
const listed = (text) => S().list.some((x) => Object.keys(x.cut).some((c) => x[c] === text));

// How many blocks fit side by side, by the length of their text.
const BLOCKS = [[2, 6], [3, 5], [5, 4], [8, 3], [13, 2], [Infinity, 1]];
const across = (length) => BLOCKS.find(([max]) => length <= max)[1];

function build() {
  A.start(CSS);
  $('.page').addEventListener('click', tap);
  $('input').onchange = (e) => { const f = e.target.files[0]; e.target.value = ''; if (f) load(f); };
}
// How far the reading is, is not said while 清單 is open: a line coming and going would move the list under the finger.
const say = (text) => { const m = $('.message'); m.textContent = text; m.hidden = !text || (reading && S().view !== 'excel'); };
function draw() {
  if (!A.ready()) return;
  const m = $('.message');
  say(m.hidden || (reading && !src.book) ? m.textContent : '');
  ({ list: drawList, excel: drawExcel })[S().view]();
  A.moveUndo($('[data-do=nolist]'));
}
// The app has changed the list on one of its own pages.
function listChanged() {
  if (S().view === 'list') draw();
  else if (now && !A.writing() && A.ready()) { drawPieces(); drawTray(); }
}

// The code piece by piece, as large as fits on one line. The blue piece is the one the next tap changes.
// glue: this piece belongs to the block before it (F and 01 of a block F01), so there is no gap.
function strip(parts, on, marked, split) {
  const box = $('.strip'), gaps = parts.filter((p, i) => i && !p.glue && !p.mark && !parts[i - 1].mark).length, room = box.clientWidth - 24 - gaps * 5;
  const wide = (p, fs, least) => (p.mark ? p.text.length * fs * .6 : Math.max(least, Math.max((p.lead ?? '').length + p.text.length + (p.rest ?? '').length, 1) * fs * .6 + 12));
  let fs, least;
  for (least of parts.length > 7 ? [30] : [42, 36, 30]) {
    fs = 28;
    while (fs > 13 && parts.reduce((n, p) => n + wide(p, fs, least), 0) > room) fs -= .5;
    if (fs >= 16) break;
  }
  box.innerHTML = parts.map((p, i) => (p.mark ? `<span class="mark" style="--fs:${fs}px">${esc(p.text)}</span>`
    : `<button class="pc${i === on ? ' on' : ''}${i === on && marked ? ' sel' : ''}${p.text ? '' : ' add'}${p.glue ? ' gl' : ''}${parts[i + 1]?.glue ? ' gr' : ''}" data-piece="${i}" aria-pressed="${i === on}" style="--fs:${fs}px;--g:${wide(p, fs, least)};min-width:${Math.floor(wide(p, fs, least))}px"${p.text ? '' : ' aria-label="接在這裡"'}>${p.lead ? `<i>${p.lead}</i>` : ''}${p.text ? '' : ICON.plus}${i === on && split?.[1] && !marked ? `<i class="k">${esc(split[0])}</i><b>${esc(split[1])}</b><i class="k">${esc(split[2])}</i>` : `<b>${esc(p.text)}</b>`}${p.rest ? `<i>${p.rest}</i>` : ''}</button>`)).join('');
  if (box.scrollWidth > box.clientWidth) $('.pc.on', box)?.scrollIntoView({ block: 'nearest', inline: 'center' });
}
const blocks = (list, now) => `<div class="opts" style="grid-template-columns:repeat(${across(Math.max(1, ...list.map((t) => t.length)))},minmax(0,1fr))">${list.map((t, k) => {
  // Characters that are the same as in the block before are dimmed, so the eye goes to what differs.
  const near = list[k - 1] ?? list[k + 1] ?? '';
  let same = 0;
  if (t.length > 4) while (same < t.length - 1 && t[same] === near[same]) same++;
  return `<button data-value="${esc(t)}"${t === now ? ' class="on" aria-pressed="true"' : ''}><i>${esc(t.slice(0, same))}</i>${esc(t.slice(same))}</button>`;
}).join('')}</div>`;
const part = (title, body) => (body ? `<div class="part">${title ? `<header class="low"><h2>${title}</h2></header>` : ''}${body}</div>` : '');
function drawAdd(text) {
  const b = $('[data-do=add]'), there = listed(text);
  b.textContent = there ? '已加入' : '加入清單';
  b.dataset.code = text;
  b.disabled = there || !text.trim();
}

// ---- Excel: where the codes come from ------------------------------------------------------------
// src.sheets[i] = { name, heads: { B: '16碼', C: '元件編號' }, rows: [{ n: 3, B, C }] }; heads names the columns with codes.
let src = { sheets: [] }, at = 0, known = new Set();
// Worked out when needed, forgotten when the source or the cuts change.
let plans, books, views, pairs, twins, rules, table, taken;
const forget = () => { plans = new Map(); books = new Map(); views = new Map(); pairs = new Map(); twins = new Map(); rules = new Map(); table = null; taken = { stem: null }; };
const sheet = () => src.sheets[at];
const columns = () => Object.keys(sheet().heads ?? {});
const codes = (c = S().column, s = at) => (src.sheets[s].rows ?? []).filter((r) => r[c]);

// Every text of the whole workbook: a number can be used up in another sheet.
function learn(texts) { known = new Set(texts); forget(); }
// Codes that are numbers or were written by another program are not among the shared texts of the file.
// begins: what stands in front of the last number of the codes, by column: BM9900000010.
const begin = (t) => t.replace(/\D*\d+\D*$/, '');
function note(s) {
  const before = known.size, seen = new Map(), names = Object.keys(s.heads);
  s.begins = new Set();
  s.some = []; // three rows of every piece of equipment, of every length, and some from all over the sheet: for the rule between the columns
  const every = s.rows.length < 300 ? 1 : Math.ceil(s.rows.length / 60);
  for (const [i, r] of s.rows.entries()) {
    let front = '';
    for (const c of names) if (r[c]) { known.add(r[c]); s.begins.add(c + begin(r[c])); if (/[A-Za-z]0+$/.test(r[c])) s.begins.add(c + begin(r[c].replace(/0+$/, ''))); signs ||= /[^A-Za-z\d]/.test(r[c]); }
    for (const c of names) front += begin(r[c] ?? '') + ' ' + (r[c] ?? '').length + ' ';
    const n = seen.get(front) ?? 0;
    seen.set(front, n + 1);
    if (n < 3 || i % every === 0) s.some.push(r);
  }
  twins = new Map();
  if (known.size === before) return;
  taken = { stem: null };
  grown = true;
}
let grown = false, signs = false; // signs: codes with - . / in them

// Codes of one length are cut at the same places. One code per piece of equipment is enough to see where.
const onePerGroup = (list) => [...new Map(list.map((t) => [t.replace(/[A-Za-z]{0,3}\d{1,4}$/, ''), t])).values()];
function book(n) {
  if (!books.has(n)) {
    const all = onePerGroup([...known].filter((t) => t.length === n && /^[ -~\u2010-\u2027\u2212\u3400-\u9fff]*\d[ -~\u2010-\u2027\u2212\u3400-\u9fff]*$/.test(t) && (src.look?.loose || !t.includes(' ')))), every = Math.ceil(all.length / 1500);
    books.set(n, all.filter((_, i) => i % every === 0));
  }
  return books.get(n);
}
// Two formats can have the same length. Here they differ by how many digits stand at the end and how many letters behind them …
const form = (t) => {
  const n = t.length, letter = (ch) => (ch >= 'A' && ch <= 'Z') || (ch >= 'a' && ch <= 'z');
  let i = n;
  while (i && n - i < 3 && letter(t[i - 1])) i--;
  let j = i;
  while (j && t[j - 1] >= '0' && t[j - 1] <= '9') j--;
  return `${n}/${i - j}/${n - i}`;
};
// … and here by where there are letters and where digits, which is needed only when a sheet mixes two kinds.
const look = R.look;
function plan(text, c = S().column, s = at) {
  const of = (kind) => {
    const mine = kind(text), key = [s, c, mine].join(' '), like = (t) => kind(t) === mine;
    if (!plans.has(key)) {
      const z = idle(text, c, s), bare = (list) => (z ? list.map((t) => t.slice(0, -z)) : list), here = bare(codes(c, s).map((r) => r[c]).filter((t) => t.length === text.length && like(t))), own = onePerGroup(here);
      if (!books.has(mine)) books.set(mine, book(text.length).filter(like));
      const others = bare(books.get(mine)), letters = pumps(mine, kind) > 2 ? 'apart' : pairsOfLetters(here), cuts = own.length ? K.autoCuts(own, others, letters) : K.autoCuts(others, [], letters);
      plans.set(key, z ? [...cuts, text.length - z] : cuts);
    }
    return plans.get(key);
  };
  const cuts = of(form);
  return K.tailOf(said(text, K.cutAt(text, cuts), c, s)).from > 1 ? cuts : of(look);
}
// F04H0: zeros behind the letter that ends the code, the same on the whole sheet, say nothing. → how many there are
function idle(text, c = S().column, s = at) {
  const zeros = /[A-Za-z]\d{1,4}[A-Za-z]{1,2}(0{1,3})$/.exec(text)?.[1] ?? '';
  if (!zeros) return 0;
  const mine = form(text), key = [s, c, mine, 'idle'].join(' ');
  if (!pairs.has(key)) {
    const end = (k) => k.slice(k.indexOf('/')), rows = codes(c, s).filter((r) => form(r[c]) === mine);
    pairs.set(key, (rows.length ? rows : codes(c, s).filter((r) => end(form(r[c])) === end(mine))).every((r) => r[c].endsWith(zeros)));
  }
  return pairs.get(key) ? zeros.length : 0;
}
// The pieces without them.
const said = (text, parts, c, s) => { const z = idle(text, c, s); return z && /^0+$/.test(parts.at(-1)) && parts.at(-1).length === z ? parts.slice(0, -1) : parts; };
// FT PT TV: on one piece of equipment the first of the two letters changes as well, and the numbers run on.
// A state letter does not change there, and with the A and B of P101A and P101B every number comes twice.
function pairsOfLetters(list) {
  const seen = new Map();
  for (const t of new Set(list)) {
    const m = /^(.*?)([A-Za-z])([A-Za-z])(\d+)[A-Za-z]?$/.exec(t);
    if (!m) continue;
    if (!seen.has(m[1])) seen.set(m[1], { first: new Set(), second: new Set(), numbers: new Set(), codes: 0 });
    const own = seen.get(m[1]);
    own.first.add(m[2]);
    own.second.add(m[3]);
    own.numbers.add(m[4]);
    own.codes++;
  }
  const more = [...seen.values()].filter((x) => x.second.size > 1);
  return more.length > 2 && more.filter((x) => x.first.size > 1 && x.numbers.size === x.codes).length > more.length * .5;
}
// The codes of the workbook by their kind (form or look), sorted once.
function ofKind(kind) {
  const key = kind === form ? 'by form' : 'by look';
  if (!books.has(key)) {
    const seen = new Map();
    for (const t of known) { const k = kind(t), list = seen.get(k); if (list) list.push(t); else seen.set(k, [t]); }
    books.set(key, seen);
  }
  return books.get(key);
}
const ahead = () => { ofKind(look); }; // so that the first tap does not have to wait for it
// Is a code of the file built like this one: letters, figures and marks in the same places?
function built(text, c, s) {
  const mine = look(text), key = 'built ' + mine;
  if (!books.has(key)) books.set(key, codes(c, s).some((r) => r[c].length === text.length && look(r[c]) === mine) || ofKind(look).has(mine));
  return books.get(key);
}
// Has this equipment codes with the type alone behind its name, P1206F01?
function alone(name) {
  if (!books.has('alone')) books.set('alone', new Set([...known].flatMap((t) => /^(.*[^A-Za-z])[A-Za-z]\d+[A-Za-z]?$/.exec(t)?.[1] ?? [])));
  return books.get('alone').has(name);
}
// The A of P1206AF01 names a pump of its own, with its own numbers. The G of P1206GF01 does not, nor the S of T1109SV01, where T1109F01 is there as well.
const isPump = (parts, tail) => tail.state >= 0 && tail.state < tail.type && !K.isState(parts[tail.state]) && !alone(parts.slice(0, tail.state).join('')) && pumps(form(parts.join('')), form) > 0;
// P1206A and P1206B are two pumps, S is the spare one: in this workbook the same numbers come with both letters. Then the letter is a piece of its own on every sheet, also where each pump of the sheet is there with one letter only.
// The S and the C of SV and CV are not: P1206 has F and V alone as well. Nor the A and the C of AA AP CP CT, where every letter has other ones behind it. With SV CV BV DV alone there is no A.
// → how many pieces of equipment show it, 0 when most of them do not
function pumps(mine, kind) {
  const key = 'pumps ' + mine;
  if (!books.has(key)) {
    const seen = new Map();
    let only = true;
    for (const t of ofKind(kind).get(mine) ?? []) {
      const m = /^(.*?)([A-Za-z])([A-Za-z])(\d+)[A-Za-z]?$/.exec(t);
      if (!m) continue;
      if (!(only = /[A-DS]/i.test(m[2]))) break;
      if (!seen.has(m[1])) seen.set(m[1], { first: new Set(), types: new Map(), numbers: new Set(), codes: 0 });
      const own = seen.get(m[1]);
      own.first.add(m[2]);
      own.numbers.add(m[4]);
      own.codes++;
      if (!own.types.has(m[3])) own.types.set(m[3], new Set());
      own.types.get(m[3]).add(m[2]);
    }
    const more = only ? [...seen].filter(([, x]) => x.first.size > 1) : [];
    books.set(key, more.filter(([name, x]) => x.numbers.size < x.codes && (x.first.has('A') || x.first.has('a')) && !alone(name) && [...x.types.values()].filter((l) => l.size > 1).length * 2 >= x.types.size).length > more.length * .5 ? more.length : 0);
  }
  return books.get(key);
}
function auto(text, c = S().column, s = at) {
  const like = known.has(text) || built(text, c, s) ? null : cutLike(text, c, s); // P9-T1201-V-002 is as long as P9-T101-LF-001
  if (like) return like;
  const cuts = plan(text, c, s);
  if (cuts.length && K.tailOf(said(text, K.cutAt(text, cuts), c, s)).number >= 0) return cuts;
  const z = idle(text, c, s), own = z ? K.autoCuts([text.slice(0, -z)]) : []; // no other code is as long: what is known of its end still holds
  if (own.length) return [...own, text.length - z];
  // P1101ASV01 where all types of the file have one letter: cut like P1101AV01, the A is the pump
  const q = text.length - (/[^A-Za-z\d]?\d{1,4}[A-Za-z]?$/.exec(text)?.[0].length ?? 0);
  if (/[A-Za-z]{3}$/.test(text.slice(0, q))) for (const n of [1, 2]) {
    const one = text.slice(0, q - 1 - n) + text.slice(q - 1), at = ofKind(look).has(look(one)) ? plan(one, c, s) : [];
    if (at.length && K.tailOf(K.cutAt(one, at)).state >= 0) return at.map((x) => (x > q - 1 - n ? x + n : x));
  }
  return K.autoCuts([text]);
}
// P12001AF01 where the file has P1201AF01, P1101AF10 where it has P1101AF9 at most: the same but for the length of a number, so it is cut in the same places.
function cutLike(text, c, s) {
  const runs = (l) => l.match(/a+|0+|[^a0]/g) ?? [], mine = look(text), shape = (l) => l.replace(/0+/g, '0'), n = runs(mine);
  if (!books.has('shapes')) { const all = new Map(); for (const l of ofKind(look).keys()) { const k = shape(l); if (all.has(k)) all.get(k).push(l); else all.set(k, [l]); } books.set('shapes', all); }
  const far = (l) => runs(l).reduce((d, r, i) => d + Math.abs(r.length - n[i].length), 0), [best] = (books.get('shapes').get(shape(mine)) ?? []).filter((l) => l !== mine).map((l) => [far(l), l]).sort((x, y) => x[0] - y[0] || ofKind(look).get(y[1]).length - ofKind(look).get(x[1]).length);
  if (!best || best[0] > 2) return null;
  const one = ofKind(look).get(best[1])[0], cuts = plan(one, c, s), found = new Set();
  if (!cuts.length || K.tailOf(K.cutAt(one, cuts)).number < 0) return null;
  runs(best[1]).reduce(([p, q], r, i) => { for (const x of cuts) if (x === p) found.add(q); else if (x > p && x < p + r.length && r.length === n[i].length) found.add(q + x - p); return [p + r.length, q + n[i].length]; }, [0, 0]);
  return [...found].filter((x) => x > 0 && x < text.length).sort((x, y) => x - y);
}

// Cuts made by hand: cuts[length] = [{ cuts, seam }]. They count for every code of that length whose pieces begin with the same kind of character.
const side = (t, i) => (/[A-Za-z]/.test(t[i]) ? 'a' : /\d/.test(t[i]) ? '0' : '-');
const seam = (t, cuts) => cuts.map((i) => side(t, i)).join();
const hands = (text) => S().cuts[text.length] ?? [];
const hand = (text) => hands(text).find((h) => (h.cuts.length || text === cutting) && seam(text, h.cuts) === h.seam)?.cuts;
// Where the end of the code begins: M9900000010GF01 → 11.
const endOf = (text, cuts, c = S().column, s = at) => { const parts = K.cutAt(text, cuts), { number, from } = ends(text, parts, c, s); return number < 0 ? text.length : parts.slice(0, from).join('').length; };
// → { cuts: every seam, soft: those inside a block that the person wants to see whole }
// Cut as 5,7,3 the block F01 stays one block. The letter and the number in it still change one after the other.
function cutsFor(text, c, s) {
  const free = auto(text, c, s), own = hand(text);
  if (!own?.length) return { cuts: free, soft: [], end: endOf(text, free, c, s) };
  const last = own.at(-1), end = endOf(text, free, c, s), soft = /^([A-Za-z]+|\d+)$/.test(text.slice(last)) ? [] : free.filter((x) => x >= end && x > last);
  return { cuts: [...own, ...soft], soft, end };
}
// A code of the workbook, cut: { seams, soft, parts, glue: which parts belong to the one before, tail, end, front: everything before type and number, cuts: the seams to be seen }
function view(text, c = S().column, s = at) {
  const key = s + c + text;
  if (!views.has(key)) {
    const { cuts: seams, soft, end } = cutsFor(text, c, s), parts = K.cutAt(text, seams), tail = ends(text, parts, c, s), to = tail.type >= 0 ? Math.min(tail.type, tail.number) : tail.number >= 0 ? tail.number : parts.length;
    views.set(key, { seams, cuts: seams.filter((x) => !soft.includes(x)), parts, glue: parts.map((_, i) => soft.includes(seams[i - 1])), tail, end, front: parts.slice(0, to).join('') });
  }
  return views.get(key);
}
// V012A V012B, V012-A: one letter in front of the number and one behind it. The type is the one that differs more on this sheet.
// With a mark in front of the number as well (V-012-A) only when A to D stand behind it: in P-B-012-F the F is the type.
function ends(text, parts, c, s) {
  const tail = K.tailOf(said(text, parts, c, s)), n = tail.number, one = (k) => /^[A-Za-z]$/.test(parts[k] ?? ''), mark = (k) => !!parts[k] && K.kindOf(parts[k]) === 'mark', apart = mark(n - 1), front = apart ? n - 2 : n - 1, back = mark(n + 1) ? n + 2 : n + 1;
  if (n < 1 || tail.type !== back || tail.state >= 0 || !one(front) || !one(back) || (apart && !mark(front - 1))) return tail;
  const mine = form(text), key = [s, c, mine, 'ends'].join(' ');
  if (!pairs.has(key)) {
    const list = codes(c, s).map((r) => r[c]).filter((t) => form(t) === mine), kinds = (k) => { const i = parts.slice(0, k).join('').length; return new Set(list.map((t) => t[i])); }, behind = kinds(back);
    pairs.set(key, kinds(front).size > behind.size && (!apart || [...behind].every((t) => /[A-D]/i.test(t))));
  }
  return pairs.get(key) ? { state: back, type: front, number: n, from: front } : tail;
}
// The lengths of the blocks as they are seen.
const lengths = ({ parts, glue }) => parts.reduce((list, t, i) => { if (glue[i]) list.push(list.pop() + t.length); else list.push(t.length); return list; }, []).filter(Boolean);
// The pieces of every code on this sheet.
const all = () => table ??= codes().map((r) => { const { parts, tail } = view(r[S().column]); return { p: parts, tail, form: form(r[S().column]) }; });

// ---- Excel: the same component in the other column ---------------------------------------------------
// What a code says apart from its cuts: { stem: the equipment, state, type, number }
// Read by the automatic cuts: where a person cuts it does not change what it says. Only where those do not fit the other column, the person's cuts count (byHand).
function named(text, c, s, byHand = false) {
  const parts = K.cutAt(text, auto(text, c, s)), v = byHand ? view(text, c, s) : { parts, tail: ends(text, parts, c, s) }, get = (k) => (v.tail[k] < 0 ? '' : v.parts[v.tail[k]]);
  return v.tail.number < 0 ? null : { parts: v.parts, tail: v.tail, stem: byHand ? text.slice(0, v.end) : v.parts.slice(0, v.tail.from).join(''), state: get('state'), type: get('type'), number: get('number') };
}
// Two columns go together when their numbers do: 01 and 010 on nearly every row. → 10, or 0 when they do not.
function ratio(s, c, o, byHand = false) {
  const key = [s, c, o, byHand].join(' ');
  if (!pairs.has(key)) {
    const rows = (src.sheets[s].rows ?? []).filter((r) => r[c] && r[o]), every = Math.ceil(rows.length / 400), seen = new Map();
    let both = 0;
    rows.forEach((r, i) => {
      if (i % every) return;
      const a = named(r[c], c, s, byHand), b = named(r[o], o, s, byHand);
      if (!a || !b || !+a.number) return;
      both++;
      if (a.type === b.type && (!a.state || !b.state || a.state === b.state)) { const x = +b.number / +a.number; seen.set(x, (seen.get(x) ?? 0) + 1); }
    });
    const [x, times] = [...seen].sort((a, b) => b[1] - a[1])[0] ?? [0, 0];
    pairs.set(key, times >= both * .9 ? x : 0);
  }
  return pairs.get(key);
}
// The column beside c that names the same components: one that counts along, or else one with a different text on every row.
function partner(c = S().column, s = at) {
  const key = [s, c].join(' ');
  if (!pairs.has(key)) {
    const others = Object.keys(src.sheets[s].heads ?? {}).filter((x) => x !== c), own = (x) => { const list = codes(x, s).map((r) => r[x]); return new Set(list).size > list.length * .95; };
    pairs.set(key, others.find((x) => ratio(s, c, x) || ratio(s, c, x, true)) ?? others.find(own) ?? null);
  }
  return pairs.get(key);
}
// The code in column o for a code in column c. A new one is worked out from its neighbours on the same equipment: same letters, and the number times the ratio.
// This sheet first, then the others: equipment put together by tapping may stand on another one.
// Equipment that is on no sheet goes by the rule between the columns.
const twin = (text, c, o) => found(text, c, o).text;
// → { text, or null, by: 'file', 'rule' or '' }; rule: false when only the file counts
function found(text, c, o, rule = true) {
  if (!o || !text) return { text: null, by: '' };
  const key = [at, c, o, rule, text].join(' ');
  if (!twins.has(key)) {
    // Only on sheets that have this equipment: working out the cuts of 150 sheets takes seconds. What follows the stem has one number at most; it can stand right behind the digits of the stem.
    const stem = text.slice(0, endOf(text, auto(text, c), c)), begins = [stem.replace(/\D+$/, ''), begin(stem)].map((x) => c + x);
    const itself = (s) => s.rows?.find((r) => r[c] === text && r[o])?.[o] ?? null;
    let there = itself(src.sheets[at]), unsure = false, from = at;
    if (!there) {
      let other = null;
      if (known.has(text)) for (const s of src.sheets) if ((other = itself(s))) break;
      for (const s of new Set([at, ...src.sheets.keys()])) {
        const near = begins.some((x) => src.sheets[s].begins?.has(x)) ? twinOn(s, text, c, o) : null;
        if (other && (!near || s !== at || other.startsWith(stemOf(near.text, o)))) { there = other; from = null; break; } // the row itself, on another sheet; the same name can be other equipment there
        if (near) { there = rule && near.rows && toRule(near, s, text, c, o) ? null : near.text; unsure = !!there && !!near.unsure; from = s; break; }
      }
    }
    // D618 of another sheet: U1-D618 there and U2 on all rows here. The names that are on two sheets tell whether it is the same one.
    if (there && from !== at) { const x = ruleOf(c, o).of(text); if (x?.text.some((ch, p) => ch !== there[p])) { const same = x.roams(); if (same === false) there = null; else if (same === null && x.text.some((ch, p) => ch !== null && ch !== there[p])) unsure = true; } }
    const own = there || !rule ? null : complete(ruled(text, c, o));
    twins.set(key, { text: there ?? own, by: there ? 'file' : own ? 'rule' : '', unsure });
  }
  return twins.get(key);
}
// The rule answers instead of the neighbour when it is right for this equipment all the same: one row has a slip of the pen, or a letter there changes from row to row.
function toRule(near, s, text, c, o) {
  const here = ruleOf(c, o).of(text), mine = complete(here), rare = (b) => { const seen = new Map(); for (const r of near.rows) { const t = r[o].slice(b.i, b.j); seen.set(t, (seen.get(t) ?? 0) + 1); } return near.rows.length - Math.max(...seen.values()); };
  if (!here || mine === near.text || (!mine && !here.boxes.some((b) => b.loose && rare(b) > (near.rows.length > 3 ? 1 : 0)))) return false;
  const rule = ruleOf(c, o, s);
  return near.rows.filter((r) => { const x = rule.of(r[c]); return x?.text.length === r[o].length && x.text.every((ch, i) => ch === null || ch === r[o][i]); }).length * 2 > near.rows.length;
}
// → { text, rows: of the same equipment when the text was worked out from them }
function twinOn(s, text, c, o) {
  const rows = src.sheets[s].rows ?? [], same = rows.find((r) => r[c] === text && r[o]);
  if (same) return { text: same[o] };
  const byHand = !ratio(s, c, o), own = named(text, c, at, byHand), name = own?.state && stemOf(text, c), whose = name?.length > own?.stem.length ? name : own?.stem, letter = (r) => named(r[c], c, s, byHand).state;
  const all = own ? rows.filter((r) => r[o] && r[c]?.startsWith(whose) && named(r[c], c, s, byHand)?.stem === own.stem).slice(0, 40) : [], alike = own?.state ? all.filter((r) => letter(r) === own.state) : all, kinds = new Map();
  for (const r of alike.length ? alike : all) { const n = named(r[o], o, s, byHand), k = n ? n.parts.map((t, i) => (i === n.tail.number || i === n.tail.type || i === n.tail.state ? '' : t)).join(' ') : ''; if (kinds.has(k)) kinds.get(k).push(r); else kinds.set(k, [r]); }
  const [most, next] = [...kinds.values()].sort((x, y) => y.length - x.length), near = most?.[0], home = near && named(near[o], o, s, byHand), times = home && ratio(s, c, o, byHand);
  if (!times) return null;
  const number = String(Math.round(+own.number * times * 1e6) / 1e6), { parts, tail } = home;
  if (!/^\d+$/.test(number) || number.length > home.number.length) return null;
  if (own.state && !alike.length && (tail.state < 0 || next)) return null; // the first SV of T1109: the code beside its V has no place for the S; the first code of pump S: A and B are not alike
  const put = { [tail.number]: number.padStart(home.number.length, '0') };
  if (tail.type >= 0) put[tail.type] = own.type;
  if (tail.state >= 0 && own.state) put[tail.state] = own.state;
  const rule = ruleOf(c, o).of(text); // a letter in front of the type that this equipment has not had, or a size that every component has for itself
  return { text: parts.map((t, i) => put[i] ?? t).join(''), rows: all, unsure: ((!alike.length || s !== at) && !!rule?.unsure) || !!rule?.boxes.some((b) => b.loose) || (next?.length === most.length && !complete(rule)) };
}

// ---- Excel: the rule between two columns ---------------------------------------------------------------
// M05 … E around the short code, a number that goes with the equipment: learned from all sheets that have both columns.
// When this sheet does not go by it, from this sheet alone.
const couples = (s, c, o) => (s.some ?? []).flatMap((r) => (r[c] && r[o] ? [[r[c], r[o], s]] : []));
const complete = (x) => (x?.text.every((ch) => ch !== null) ? x.text.join('') : null);
function ruleOf(c, o, s = at) {
  const key = c + ' ' + o, have = src.sheets.filter((s) => s.rows).length, old = rules.get(key);
  if (!old || (have > old.have && (have === src.sheets.length || have >= old.have * 2))) {
    rules.set(key, { have, all: R.learn(src.sheets.flatMap((s) => couples(s, c, o)), endsOf(c)), sheets: new Map() });
    twins = new Map();
  }
  const { all, sheets } = rules.get(key);
  if (!sheets.has(s)) { const here = couples(src.sheets[s], c, o); sheets.set(s, all.fits(here) ? all.on(here) : R.learn(here, endsOf(c, s))); }
  return sheets.get(s);
}
// What the rule says about a code, with what was typed by hand for this piece of equipment put in.
function ruled(text, c, o) {
  const rule = ruleOf(c, o), x = rule.of(text), all = typedFor(text, c, o), own = all[0];
  if (!own) return x;
  // What belongs to one component only, or to another letter at the end, does not count for this one.
  const [a, b, way, book] = own, kind = (t) => t.slice(stemOf(t, c).length).replace(/\d+/g, ''), y = a === text ? x : rule.of(a), places = y && typedIn(y, b)?.filter(([i, j]) => a === text || !y.boxes.some((m) => m.i < j && m.j > i && (m.loose || (m.kind && kind(a) !== kind(text)))));
  if (x && places) { const z = putIn(x, moved(places, y.text, x.text)); return { ...z, boxes: z.boxes.filter((m) => way || m.value === undefined), unsure: false, usual: x.lengths?.has(z.text.length) ? z.text.length : x.text.length }; }
  if (x && book !== src.name) return x; // typed for a workbook where the codes are built in another way
  // The rule does not know such codes at all: the pair itself is one.
  if (a === text) return { text: [...b], from: [], boxes: [{ i: 0, j: b.length, digits: false, most: 60, values: [], value: b }], unsure: false };
  for (const pair of rule.joined ? all : []) { const both = rule.joined(pair, text); if (both) return both; }
  const z = R.learn([own], endsOf(c)).of(text), zero = (t) => named(t, c, at)?.number[0] === '0';
  return z ? { ...z, unsure: rule.loose(kind(a) === kind(text)) || (zero(a) !== zero(text) && !zeros(c, o)) } : x && { ...x, unsure: true };
}
// Does the number beside 01 begin with a zero as well?
function zeros(c, o, s = at) {
  const key = [s, c, o, 'zeros'].join(' ');
  if (!pairs.has(key)) {
    const first = couples(src.sheets[s], c, o).slice(0, 4000).filter(([a]) => named(a, c, s)?.number[0] === '0').slice(0, 200);
    pairs.set(key, first.filter(([a, b]) => named(b, o, s)?.number[0] === '0' || (b.match(/\d+/g) ?? []).some((t) => t[0] === '0' && +t && +t % +named(a, c, s).number === 0)).length >= first.length * .9);
  }
  return pairs.get(key);
}
// The pairs that were typed by hand for this piece of equipment: [its code in c, its code in o, true: the one in o was typed, the workbook that was open]. First the one for this very code, then those with an end like this one, F01 beside V02, and the newest before the older ones.
function typedFor(text, c, o) {
  const stem = stemOf(text, c), end = (t) => look(t.slice(stemOf(t, c).length)), bare = (t) => t.replace(/0+/g, '0'), mine = end(text);
  const far = ([a]) => (a === text ? 0 : end(a) === mine ? 1 : bare(end(a)) === bare(mine) ? 2 : 3);
  const all = [...S().taught].reverse().flatMap((l) => (l.from === c && l.to === o ? [[l.a, l.b, true, l.book]] : l.from === o && l.to === c ? [[l.b, l.a, false, l.book]] : [])).filter(([a]) => a === text || (stem && stemOf(a, c) === stem));
  return all.length > 1 ? all.sort((x, y) => far(x) - far(y)) : all;
}
const byHand = (text, c, o) => typedFor(text, c, o)[0] ?? null;
// The name of the equipment. P1101A and P1101B are two when the rule has learned it; G and L of one pump are not.
function stemOf(text, c = S().column) {
  const key = [at, c, text, 'stem'].join(' ');
  if (!twins.has(key)) { const o = partner(c), name = text.slice(0, (o && ruleOf(c, o).of(text)?.end) ?? endsOf(c)(text)[0]); twins.set(key, name); }
  return twins.get(key);
}
// Where a code says something else than the rule, or the rule says nothing: [from, to, what is there]. null: it does not go by this rule at all.
function typedIn(y, b) {
  const n = y.text.length, places = [];
  if (b.length !== n) { // a text longer or shorter than its box: what stands between the boxes tells where each one ends
    const plain = (i, j) => y.text.slice(i, j).join('').replace(/[^A-Za-z\d]/g, '\\$&');
    for (const begins of [(m) => m.i, (m) => m.i - (m.over ?? 0)]) { // the number may cover the figures in front of its box: D100 beside D98
      const at = y.boxes.map((m, k) => plain(y.boxes[k - 1]?.j ?? 0, begins(m)) + (m.digits ? '(\\d+?)' : '(.+?)'));
      const found = at.length && new RegExp(`^${at.join('')}${plain(y.boxes.at(-1)?.j ?? n)}$`).exec(b);
      if (found) return y.boxes.map((m, k) => [begins(m), m.j, found[k + 1]]);
    }
    return null;
  }
  let other = 0;
  y.text.forEach((ch, p) => {
    if (ch === b[p]) return;
    if (ch !== null) other++;
    const l = places.at(-1);
    if (l?.[1] === p) { l[1]++; l[2] += b[p]; } else places.push([p, p + 1, b[p]]);
  });
  const over = places.length === 1 && y.boxes.some((m) => places[0][0] <= m.i && places[0][1] === m.j); // a long number, over what stood in front of its box
  return other > Math.max(2, n / 3) && !over ? null : places;
}
// The same places in another code of the equipment: as far from the beginning or from the end, whichever is alike.
function moved(places, a, b) {
  let front = 0, back = 0;
  while (front < a.length && front < b.length && a[front] === b[front]) front++;
  while (back < a.length && back < b.length && a[a.length - 1 - back] === b[b.length - 1 - back]) back++;
  return places.flatMap(([i, j, t]) => (j <= front ? [[i, j, t]] : a.length - i <= back ? [[i + b.length - a.length, j + b.length - a.length, t]] : []));
}
// Puts texts into places. Each place becomes a box with this value, so that it can be typed again.
function putIn(x, places) {
  let { text, from, boxes } = x;
  for (const [i, j, t] of [...places].sort((a, b) => b[0] - a[0])) {
    const more = t.length - (j - i), old = boxes.find((b) => b.i < j && b.j > i);
    text = [...text.slice(0, i), ...t, ...text.slice(j)];
    from = [...from.slice(0, i), ...Array(t.length).fill(-1), ...from.slice(j)];
    boxes = [...boxes.filter((b) => b.j <= i), { i, j: j + more, digits: old?.digits ?? /^\d+$/.test(t), least: old?.digits ? (old.least ?? old.j - old.i) + old.i - i : old?.least, most: Math.max(old?.most ?? 5, t.length), over: Math.max(0, (old?.over ?? 0) - (old ? old.i - i : 0)), values: old?.values ?? [], loose: old?.loose, value: t }, ...boxes.filter((b) => b.i >= j).map((b) => ({ ...b, i: b.i + more, j: b.j + more }))];
  }
  return { ...x, text, from, boxes };
}
// Where the end of a code can begin: at the state letter or behind it. The rows tell which.
function endsOf(c, s = at) {
  const seen = new Map();
  return (text) => {
    const k = known.has(text) || built(text, c, s) ? form(text) : look(text); // T1201F1 is as long as T101F10, but its end begins elsewhere
    if (!seen.has(k)) {
      const x = named(text, c, s), upTo = (i) => x.parts.slice(0, i).join('').length;
      seen.set(k, !x ? [text.length] : x.tail.state >= 0 && x.tail.state < x.tail.type ? [upTo(x.tail.from), upTo(x.tail.type)] : [upTo(x.tail.from)]);
    }
    return seen.get(k);
  };
}

// ---- Excel: the code being changed -----------------------------------------------------------------
// now = { text: as it was picked, parts, glue, tail: { state, type, number, from }, on: the blue piece, hand: number chosen by hand,
//   mine: the pieces as the person picked or chose them, lead: how much of the end stands in the piece before the tail (000010G|F01),
//   kind: letters in the type, row: the row that was tapped }
// and while a piece is typed: was = the piece before, fill = [what comes in front, what comes behind] of a text too short.
let now = null, last = '', query = '', place = 0, cutting = null, back = false; // back: the list has not been seen since the last pick
const whole = () => now.parts.join('');
// The other column of the code on the screen: of the row that was tapped, as long as nothing is changed. Two rows can have the same code in one column.
const rowOf = (c) => (now.row?.[c] === whole() ? now.row : null);
const beside = (c, o) => (rowOf(c)?.[o] ? now.row[o] : twin(whole(), c, o));
const isMark = (i) => now.parts[i] !== '' && K.kindOf(now.parts[i]) === 'mark';

function pick(text) {
  const { parts, glue, tail, end } = view(text);
  now = { text, parts: [...parts], glue, tail, on: 0, hand: false, mine: [...parts], lead: Math.max(0, parts.slice(0, tail.from).join('').length - end), kind: tail.type < 0 ? 1 : parts[tail.type].length || 1 };
  now.on = home();
  back = true;
}
// Where every new code starts: at the type, or else at the number, or else at the last piece.
const home = () => (now.tail.type >= 0 ? now.tail.type : now.tail.number >= 0 ? now.tail.number : Math.max(0, now.parts.findLastIndex((_, i) => !isMark(i))));

// The numbers behind this equipment: which are taken and by which letter, and which one is next.
function numbers() {
  const { parts, tail, kind } = now, mine = form(now.text), here = all().filter((x) => x.p[x.tail.number]).map((x) => ({ t: x.p[x.tail.number], like: x.form === mine })), widths = new Set(here.map((x) => x.t.length));
  const zeros = widths.size < 2 || here.some((x) => x.t.length > 1 && x.t[0] === '0'); // 01 02 … 10, not 1 2 … 10
  const width = Math.min(9, zeros ? (now.was ?? parts[tail.number]).length || 2 : Math.max(...widths)), near = here.filter((x) => x.like), step = K.stepOf((near.length ? near : here).map((x) => +x.t), width);
  const pump = isPump(parts, tail), before = parts.slice(0, pump ? tail.type : tail.from).join(''), stem = before.slice(0, before.length - now.lead), state = !!now.lead || (!pump && tail.state >= 0 && tail.state < tail.type);
  const only = tail.type >= 0 && byLetter() ? parts[tail.type] : '', silent = idle(now.text, S().column, at);
  if (taken.stem !== stem + '\n' + only) taken = { stem: stem + '\n' + only, used: K.usedNumbers([known], stem, kind, state, only, silent) };
  const c = S().column, o = partner(c), list = S().list.map((x) => x[c] ?? found(x[o] ?? x.text, o, c, false).text ?? x.text ?? '');
  const used = new Map([...taken.used, ...K.usedNumbers([list], stem, kind, state, only, silent)]);
  const most = Math.max(0, ...[...used].filter(([, type]) => type || tail.type < 0).map(([n]) => n)), limit = 10 ** Math.max(width, String(most).length) - 1; // 01 … 99, 100
  return { used, width, limit, step, next: K.nextNumber(used, limit, step), text: (n) => (zeros ? pad(n, width) : String(n)) };
}
function byLetter() {
  const key = at + S().column + ' by letter';
  if (!pairs.has(key)) {
    const seen = new Map();
    for (const { p, tail } of all()) if (tail.type >= 0 && p[tail.number]) { const e = p.slice(0, isPump(p, tail) ? tail.type : tail.from).join(''), own = seen.get(e) ?? seen.set(e, { letters: new Set(), numbers: new Set(), pairs: new Set() }).get(e); own.letters.add(p[tail.type]); own.numbers.add(+p[tail.number]); own.pairs.add(p[tail.type] + +p[tail.number]); }
    const more = [...seen.values()].filter((x) => x.letters.size > 1);
    pairs.set(key, more.length > 0 && more.filter((x) => x.pairs.size > x.numbers.size * 1.3).length > more.length * .5);
  }
  return pairs.get(key);
}
function propose() {
  if (now.hand || now.tail.number < 0) return;
  const n = numbers();
  if (n.next) now.parts[now.tail.number] = n.text(n.next);
}

// What this sheet has in place i: near = together with the pieces before it, far = elsewhere.
function choices(i) {
  const near = new Set(), far = new Set(), before = now.parts.slice(0, i).join('\n');
  for (const { p } of all()) if (p.length === now.parts.length) (p.slice(0, i).join('\n') === before ? near : far).add(p[i]);
  near.forEach((t) => far.delete(t));
  const sort = (set) => { const list = [...set]; return list.every((t) => K.kindOf(t) === 'digits') ? list.sort((a, b) => a - b) : list; };
  return { near: sort(near), far: sort(far) };
}
// The same place in all codes of this length in the whole workbook, for the letters typed so far.
function elsewhere(i, typed) {
  const cuts = view(now.text).seams, n = now.text.length, found = new Set();
  for (const t of known) if (t.length === n) { const p = t.slice(cuts[i - 1] ?? 0, cuts[i] ?? n); if (p.toUpperCase().includes(typed)) found.add(p); if (found.size >= 60) break; }
  return found;
}
// A sheet can have G only. The states of the whole workbook can be chosen all the same.
function states(i) {
  const k = view(now.text).seams[i - 1] ?? 0, n = now.text.length, mine = form(now.text), found = new Set(), pump = isPump(now.parts, now.tail);
  for (const t of known) if (t.length === n && (pump ? /[A-DS]/i : /[GHLX]/i).test(t[k]) && !found.has(t[k]) && form(t) === mine) found.add(t[k]);
  return [...found];
}

function choose(i, text, was = now.parts[i]) {
  const { parts, tail } = now, c = S().column, o = partner(c), before = parts.map((t, k) => (k === i ? was : t)).join('');
  // The number that was typed for the other column is corrected here before anything was added with it: it still belongs to the same equipment.
  const own = o && text && i < tail.from && now.row?.[c] !== before && !S().list.some((e) => e[c] && stemOf(e[c], c) === stemOf(before, c)) && S().taught.some((l) => l.from === o && l.to === c && stemOf(l.b, c) === stemOf(before, c)) ? found(before, c, o).text : null;
  parts[i] = now.mine[i] = text;
  if (i === tail.number) { now.hand = true; return; }
  if (i === tail.state) now.made = parts.slice(0, i + 1).join('\n');
  if (i !== tail.type) { follow(i); now.hand = now.hand && tail.number >= 0 && !numbers().used.has(+parts[tail.number]); } // a number chosen by hand stays as long as it is free
  if (own && !found(whole(), c, o, false).text) {
    const x = ruleOf(c, o).of(whole()); // when the other code follows from this one, it is another piece of equipment
    if (x && !complete(x) && x.text.length === own.length && x.text.every((ch, p) => ch === null || ch === own[p])) teach(o, c, own, whole());
  }
  propose();
  now.on = i === tail.type ? (tail.number >= 0 ? tail.number : i) : after(i);
}
// Another piece of equipment has its own loop numbers and its own state: when the pieces do not occur together,
// those behind the changed one are taken from the most similar code of this sheet that has the new piece; the piece next to it counts most.
// It starts from what the person chose, so a wrong tap can be taken back, and leaves alone what this sheet does not have at all.
function follow(i) {
  const { parts, tail, mine } = now, end = tail.from + (tail.state === tail.from), like = all().map((x) => x.p).filter((p) => p.length === parts.length), same = (p, to) => parts.every((t, k) => k >= to || t === p[k]);
  for (let k = i + 1; k < end; k++) parts[k] = mine[k];
  if (now.made === parts.slice(0, end).join('\n') || like.some((p) => same(p, end)) || parts.some((t, k) => k > i && k < end && !like.some((p) => p[k] === t))) return;
  let best = null, most = -1;
  for (const p of like) if (same(p, i + 1)) { let n = 0; for (let k = i + 1; k < end; k++) n = n * 2 + (p[k] === parts[k]); if (n > most) { most = n; best = p; } }
  if (best) for (let k = i + 1; k < end; k++) parts[k] = best[k];
}
// The next piece that needs a decision; with one possibility there is none to make.
function after(i) {
  for (let k = i + 1; k < now.tail.from || k === now.tail.state; k++) if (!isMark(k) && choices(k).near.length !== 1) return k;
  return i < now.tail.from || i === now.tail.state ? home() : i;
}

function itemFor() {
  const text = whole(), c = S().column, o = partner(c), { heads } = sheet(), item = { col: c, made: c, [c]: text, cut: { [c]: lengths(now) }, heads: { [c]: heads[c] } }, there = beside(c, o);
  if (there) { item[o] = there; item.cut[o] = lengths(view(there, o)); item.heads[o] = heads[o]; }
  return item;
}
function addExcel() {
  A.finish();
  const text = whole();
  if (!text.trim() || listed(text)) return;
  A.forgetUndo();
  settle();
  remember();
  S().list.push(itemFor());
  if (src.sheets.some((s) => !s.rows)) early.push(S().list.at(-1));
  now.hand = false;
  now.on = home();
  if (now.tail.type < 0) propose();
  A.tellList();
  draw();
}
// The code beside the one on the screen: { o, text: its characters, null where nobody knows them, from: for each the place in a, boxes: what is typed by hand, unsure }
function other(a = whole()) {
  const c = S().column, o = partner(c);
  if (!o || !a.trim()) return null;
  const there = now.row?.[c] === a && now.row[o] ? { text: now.row[o], by: 'file' } : found(a, c, o);
  if (there.by === 'file') { const x = rules.has(c + ' ' + o) ? ruleOf(c, o).of(a) : null; return { o, text: [...there.text], from: complete(x) === there.text ? x.from : [], boxes: [], unsure: !!there.unsure }; }
  const x = ruled(a, c, o) ?? { text: [null], from: [-1], boxes: [{ i: 0, j: 1, digits: false, most: 60, values: [] }], unsure: false }, mine = given?.stem === c + stemOf(a) ? given.values : [];
  const y = putIn(x, x.boxes.flatMap((b, k) => (b.value === undefined && mine[k] && (!b.loose || given.a === a) ? [placeOf(x, k, mine[k])] : []))), back = found(complete(y), o, c);
  return { o, ...y, unsure: y.unsure || (back.by === 'file' && back.text !== a) || (y.boxes.length > 0 && claimed(complete(y), o, a, c)) }; // in the file it stands beside another code
}
// What was typed is in the list already, beside another piece of equipment.
function claimed(b, o, a, c) {
  if (!b) return false;
  const p = stemOf(b, o), q = stemOf(a, c);
  return !!p && !!q && S().list.some((e) => e[o]?.startsWith(p) && e[c] && !e[c].startsWith(q) && stemOf(e[o], o) === p && stemOf(e[c], c) !== q) && ruleOf(c, o).of(a)?.roams() !== false;
}
// More figures than there is room for take the place of what stands before them. A word with X behind it is filled up with X, or takes the place of some.
function placeOf(x, k, t) {
  const { i, j, digits } = x.boxes[k];
  if (digits) return [Math.max(x.boxes[k - 1]?.j ?? 0, i - Math.max(0, Math.min(x.boxes[k].over ?? 0, t.length - (j - i)))), j, t]; // over the figures in front of it, never over the D of D99
  let more = 0, less = 0;
  while (x.text[j + more] === 'X' && more < t.length - (j - i)) more++;
  while (!more && /^\d$/.test(x.text[i - less - 1] ?? '') && /^\d+/.exec(t)?.[0].length > less + 1 && less < t.length - (j - i)) less++; // 10-A1A over 02-A1A
  return [i - less, j + more, x.text[j] === 'X' ? t.padEnd(j - i, 'X') : t];
}
let boxing = null; // the box that is being typed: { a, x, k, t }
let early = []; // entries that were added while sheets were still missing
let given = null; // what was typed as long as other boxes of the same code are open: { stem, values }
function typeBox(k) {
  A.finish();
  const a = whole(), x = other(a), box = x?.boxes[k];
  if (!box) return;
  const was = x.text[box.j] === 'X' ? (box.value ?? '').replace(/X+$/, '') : box.value ?? '';
  boxing = { a, x, k, was, t: was };
  A.write('twin', {
    kind: box.digits && !/\D/.test(boxing.t) ? 'digits' : 'text', max: box.most, over: true,
    get: () => boxing.t,
    set: (t) => { boxing.t = t; },
    draw: (marked, split) => { Object.assign(boxing, { marked, split }); drawTwin(); $('.tray').innerHTML = part('', box.values.length ? blocks(box.values, boxing.t) : ''); },
    done: () => give(boxing.t),
    next() { const { boxes = [] } = other() ?? {}, open = [...boxes.keys()].filter((i) => i !== k && !boxes[i].value); if (open.length) typeBox(open.find((i) => i > k) ?? open[0]); },
  }, { byTap: true });
}
// What was typed counts for the whole piece of equipment, on this phone and from now on.
function give(typed) {
  const { a, x, k, was } = boxing, c = S().column, box = x.boxes[k], t = typed.trim();
  boxing = null;
  if (t !== was) {
    const y = t ? putIn(x, [placeOf(x, k, box.digits ? t.padStart(box.least ?? box.j - box.i, '0') : t)]) : null, b = complete(y);
    if (!b) given = { stem: c + stemOf(a), a, values: (y ?? x).boxes.map((m, i) => (t || i !== k ? m.value : undefined)) };
    if (b || !t) teach(c, x.o, a, b, box.loose);
  }
  draw();
}
// b: null: what was typed for this piece of equipment is forgotten. one: it was typed for this component only.
function teach(from, to, a, b, one = false) {
  const stem = stemOf(a, from), mine = (text) => text === a || (stem && stemOf(text, from) === stem), partnerOf = (e) => found(e[from], from, to).text;
  // Entries of the list that had to wait for it, or got what was typed before. Where one name stands for two pieces of equipment, U1 and U2, only the first kind.
  // No code of the file is built like this one, so it was typed as a whole. Then what is in the list stays as it was seen, and so do the pairs that say the same about the equipment: F01 and N10.
  const rule = ruleOf(from, to), whole = b && !rule.of(a), front = (x, y) => { const cut = stemOf(x, from).length, j = R.learn([[x, y]], endsOf(from)).of(x)?.from.findIndex((i) => i >= cut) ?? -1; return j < 0 ? y : y.slice(0, j); }, name = whole && front(a, b);
  const stays = (l) => { const [x, y] = l.from === from ? [l.a, l.b] : [l.b, l.a]; return whole && x !== a && !rule.of(x) && front(x, y) === name; };
  const old = S().taught.filter((l) => l.from === from && l.to === to && mine(l.a)).map((l) => stemOf(l.b, to)), apart = b && ruleOf(from, to).of(a)?.roams() === false;
  const wait = S().list.filter((e) => e[from] && ((e.made ?? e.col) !== to || (!one && e[to] && old.includes(stemOf(e[to], to)))) && mine(e[from]) && (!e[to] || (!apart && !(whole && e[from] !== a) && e[to] === partnerOf(e))));
  S().taught = S().taught.filter((l) => (!(l.from === from && l.to === to && mine(l.a)) && !(l.from === to && l.to === from && mine(l.b))) || stays(l));
  if (b) S().taught = [...S().taught, { from, to, a, b, book: src.name }].slice(-300);
  twins = new Map();
  for (const e of wait) {
    const t = !e[to] && ruled(e[from], from, to)?.unsure ? null : partnerOf(e); // what has to be looked at first does not go into the list by itself
    if (t) { putBeside(e, to, t); continue; }
    if ((one && e[from] !== a) || (e.made ?? e.col) === to) continue; // what an entry was put together in stays as it is
    for (const own of [e, e.cut, e.heads]) delete own[to];
    if (e.col === to) { e.col = from; e.wish = to; } // the other code is shown until this one is known again
  }
  if (wait.some((e) => e.col === to || e.wish === to)) A.tellList();
  A.keep();
}
function putBeside(e, c, text) { e[c] = text; e.cut[c] = lengths(view(text, c)); e.heads[c] = sheet().heads[c]; if (e.wish === c) e.col = c; }
// A place that the code beside it does not speak of was changed (1F → 2F): that counts for the whole piece of equipment as well. Behind the equipment it is this component's own.
function remember() {
  const c = S().column, o = partner(c), b = whole(), a = o && !rowOf(c) && found(b, c, o);
  if (!a?.text || a.by === 'file') return;
  const back = found(a.text, o, c), stem = stemOf(b, c);
  if (back.by === 'file' || back.text === b) return;
  if (!stem || !back.text?.startsWith(stem)) return teach(o, c, a.text, b);
  // P9T213C → P9T213B, a letter right in front of the type: the code beside it has a box there.
  const x = ruleOf(o, c).of(a.text), was = x && typedIn(x, back.text), box = was && typedIn(x, b)?.map(([i, j, t], k) => t !== was[k]?.[2] && x.boxes.find((m) => m.i <= i && m.j >= j)).find(Boolean);
  if (box || !x) teach(o, c, a.text, b, box ? box.loose : true); // of a new length: there is only the pair that was typed
}
// Typed box by box, and complete only since the number was changed: it counts like a pair that was complete at once.
function settle() {
  const c = S().column, o = partner(c), a = whole();
  if (!given || !o || rowOf(c) || found(a, c, o).text) return;
  const x = other(a), b = complete(x);
  if (b) teach(c, o, a, b, x.boxes.some((m) => m.loose));
}
// One line under the pieces. What the blue piece becomes there is lighter; what nobody knows is a box.
function drawTwin(a) {
  const el = $('.twin'), x = boxing?.x ?? other(a);
  el.hidden = !x;
  if (!x) return;
  const p = now.parts.slice(0, now.on).join('').length, q = p + (a ? a.length - now.parts.join('').length : 0) + now.parts[now.on].length;
  let html = '', chars = 0;
  const begins = (b, n) => (b.digits && boxing?.k === n ? b.i - Math.max(0, Math.min(b.over ?? 0, boxing.t.length - (b.j - b.i))) : b.i); // a longer number covers the figures in front of its box, never the D of D99
  for (let j = 0; j < x.text.length;) {
    const k = x.boxes.findIndex((b, n) => j === begins(b, n)), b = x.boxes[k];
    if (b) {
      const typing = boxing?.k === k, t = typing ? boxing.t : b.value ?? '', size = b.j - b.i, front = b.digits && t ? '0'.repeat(Math.max(0, (b.least ?? size) - t.length)) : t ? '' : '?'.repeat(size), [kept, fresh, behind] = typing && !boxing.marked && boxing.split[1] ? boxing.split : ['', t, ''];
      html += `<b data-box="${k}" class="${typing ? 'on' : ''}${typing && boxing.marked ? ' sel' : ''}"><i>${front}</i><i class="k">${esc(kept)}</i><s>${esc(fresh)}</s><i class="k">${esc(behind)}</i></b>`;
      chars += Math.max(size, t.length) + 1.6;
      j = b.j;
      continue;
    }
    const bright = x.from[j] >= p && x.from[j] < q && !boxing;
    let e = j + 1;
    while (e < x.text.length && !x.boxes.some((y, n) => e === begins(y, n)) && (x.from[e] >= p && x.from[e] < q && !boxing) === bright) e++;
    html += `<u${bright ? ' class="h"' : ''}>${esc(x.text.slice(j, e).join(''))}</u>`;
    chars += e - j;
    j = e;
  }
  el.innerHTML = `<em>${x.o}</em><span>${html}</span>`;
  el.style.setProperty('--fs', Math.min(19, (el.clientWidth - 28) / (Math.max(chars, 12) * .61)) + 'px');
  el.setAttribute('aria-label', `${x.o} 欄 ${x.text.map((ch) => ch ?? '?').join('')}`);
}

// B or C: what is on the screen goes along. A code without a counterpart stays where it is.
let wish = '';
function turn(c) {
  A.finish();
  const from = S().column;
  if (c === from) return;
  if (now) settle();
  const row = now && rowOf(from), there = now && beside(from, c), big = cutting && twin(cutting, from, c);
  if (now && !there) { const k = cutting ? -1 : other()?.boxes.findIndex((b) => !b.value) ?? -1; return k < 0 ? say(`${c} 欄沒有對應的編號`) : typeBox(k); }
  if (now) remember();
  const role = now && ['type', 'number', 'state'].find((r) => now.tail[r] === now.on), hand = now?.hand;
  last = (row ? row[c] : twin(last, from, c)) ?? '';
  S().column = wish = c;
  table = null;
  now = null;
  if (cutting) { endCut(); cutting = big || codes()[0]?.[c] || null; }
  if (there) { pick(there); now.row = row; now.hand = hand; if (role && now.tail[role] >= 0) now.on = now.tail[role]; }
  A.keep();
  draw();
}

// ---- Excel: page ------------------------------------------------------------------------------------
const nameOf = (s) => (/^\d+$/.test(s.name) ? '工作表 ' : '') + s.name;
const bookBar = () => `<div class="book"><button class="btn" data-do="import">匯入</button><button class="btn" data-do="sheet"><span>${esc(nameOf(sheet()))}</span></button>
  ${columns().map((x) => `<button class="btn side${x === S().column ? ' on' : ''}" data-col="${x}" aria-pressed="${x === S().column}">${x}</button>`).join('')}<button class="btn${cutting ? ' open' : ''}" data-do="cut" aria-pressed="${!!cutting}">切點</button></div>`;

function drawExcel() {
  if (!src.book) return drawStart();
  if (grown && !now && !cutting) { grown = false; forget(); } // the later sheets tell more about the cuts
  if (!codes().length) { $('.body').innerHTML = bookBar() + '<p class="empty">這張工作表沒有編號</p>'; return; }
  if (cutting) return drawCut();
  if (now) return drawNow();
  $('.body').innerHTML = `${bookBar()}<div class="find"><button class="field bare" data-do="find" aria-label="篩選"><span class="val"><b></b></span></button><button class="btn" data-do="nofind" aria-label="清掉篩選">${ICON.close}</button></div>
    <div class="rows"></div>`;
  drawCodes();
  const here = $('.row.on');
  $('.rows').scrollTop = place;
  $('.rows').onscroll = (e) => { place = e.target.scrollTop; };
  if (back && here && (here.offsetTop < place || here.offsetTop > place + $('.rows').clientHeight - 60)) here.scrollIntoView({ block: 'center' });
  back = false;
}

// One code as text: small gaps where it is cut, dimmed as far as the row above says the same, hits of the filter in blue.
function paint(text, cuts, faint, words) {
  const hit = new Set(), big = text.toUpperCase();
  for (const w of words) for (let i = big.indexOf(w); i >= 0; i = big.indexOf(w, i + 1)) for (let k = 0; k < w.length; k++) hit.add(i + k);
  let html = '', before = null;
  for (let i = 0; i < text.length; i++) {
    const look = hit.has(i) ? 'h' : i < faint ? 'f' : '', gap = cuts.includes(i);
    if (gap || look !== before) html += `${i ? '</u>' : ''}<u class="${look}${gap ? ' g' : ''}">`;
    html += esc(text[i]);
    before = look;
  }
  return html + '</u>';
}
const bare = (t) => t.replace(/[^A-Z\d]/g, '');
// The filter looks at the whole row: 201 in column B also finds the B code of FT201. 12P115 finds 12/P115 too.
function drawCodes(marked) {
  const words = query.toUpperCase().split(' ').filter(Boolean), c = S().column, o = partner(c), typing = A.writing() === 'find', f = $('.find .field');
  $('b', f).textContent = query || (typing ? '' : '篩選');
  f.style.setProperty('--n', Math.max(2, query.length));
  f.classList.toggle('on', typing);
  f.classList.toggle('sel', typing && !!marked);
  f.classList.toggle('hint', !query && !typing);
  $('[data-do=nofind]').hidden = !query;
  const fits = (r) => {
    r.search ??= Object.keys(r).filter((k) => k !== 'n').map((k) => r[k]).join(' ').toUpperCase();
    return words.every((w) => r.search.includes(w) || (signs && bare(w) && (r.bare ??= bare(r.search)).includes(bare(w))));
  };
  const list = [];
  let more = 0;
  sheet().rows.forEach((r, i) => { if (r[c] && fits(r)) list.push([at, i]); });
  if (words.length) src.sheets.forEach((x, s) => { if (s !== at) (x.rows ?? []).forEach((r, i) => { if (r[c] && fits(r) && ++more <= 100) list.push([s, i]); }); });
  const typed = query.trim();
  let base = '', from = at;
  const html = ([s, i]) => {
    const r = src.sheets[s].rows[i], text = r[c], { cuts, front: mine } = view(text, c, s), pair = r[o] && view(r[o], o, s);
    let head = '', faint = 0;
    if (s !== from) { head = `<h2>${esc(nameOf(src.sheets[s]))}</h2>`; from = s; base = ''; }
    if (mine !== base) head += pair ? `<h3>${paint(pair.front, pair.cuts, 0, words)}</h3>` : '<h3></h3>'; else faint = mine.length;
    base = mine;
    return `${head}<button class="row${text === last ? ' on' : ''}" data-row="${s}.${i}"><em>${r.n}</em><span>${paint(text, cuts, faint, words)}</span></button>`;
  };
  const box = $('.rows'), longest = list.reduce((n, [s, i]) => { const t = src.sheets[s].rows[i][c]; return Math.max(n, t.length + view(t, c, s).cuts.length * .42); }, 1);
  box.style.setProperty('--fs', Math.min(21, (box.clientWidth - 92) / (longest * .6 + 1.5)) + 'px');
  box.innerHTML = '';
  if (!list.length && src.sheets.some((s) => !s.rows)) { box.innerHTML = '<p class="empty">其他工作表還在讀</p>'; return; }
  if (!list.length) { box.innerHTML = typed.length > 3 ? `<button class="btn use" data-do="use"><span>用「${esc(typed)}」</span></button>` : '<p class="empty">沒有符合的</p>'; return; }
  fill(box, list, html, more > 100 ? `<p class="empty">還有 ${more - 100} 筆，再多打幾個字</p>` : '');
}
// Long lists are added part by part, so that typing never waits for them.
let filling = 0;
function fill(box, list, html, end) {
  const mine = ++filling, seen = last ? list.findIndex(([s, i]) => src.sheets[s].rows[i][S().column] === last) : 0;
  let done = 0;
  const next = (n) => {
    box.insertAdjacentHTML('beforeend', list.slice(done, done += n).map(html).join('') + (done >= list.length ? end : ''));
    if (done < list.length) requestAnimationFrame(() => { if (mine === filling && box.isConnected) next(300); });
  };
  next(Math.max(200, seen + 60, Math.ceil(place / 46) + 60)); // as far as the place where the list was left
}

// The picked code on top, below it everything that can stand in the place of the blue piece.
function drawNow() {
  if (A.writing() !== 'twin') boxing = null;
  $('.body').innerHTML = `${bookBar()}<div class="strip"></div><button class="twin" data-do="twin"></button><p class="where" role="status"></p><div class="tray scroll"></div>
    <div class="foot three"><button class="btn" data-do="back">換一串</button><button class="btn" data-do="type">打字</button><button class="btn main" data-do="add"></button></div>`;
  drawPieces();
  drawTray(true);
}
function drawPieces(marked, split) {
  const [lead, rest] = now.fill && now.parts[now.on] ? now.fill(now.parts[now.on]) : ['', ''];
  strip(now.parts.map((text, i) => (i === now.on ? { text, lead, rest, glue: now.glue[i] } : { text, mark: isMark(i), glue: now.glue[i] })), now.on, marked, split);
  const text = now.parts.map((t, i) => (i === now.on ? lead + t + rest : t)).join('');
  drawAdd(text);
  drawTwin(text);
  $('.where').textContent = where(text);
}
function where(text) {
  const c = S().column, r = now.row?.[c] === text ? now.row : sheet().rows.find((x) => x[c] === text), usual = now.text.length;
  if (r) return `${nameOf(sheet())}　第 ${r.n} 列` + (partner() && !r[partner()] ? `，${partner()} 空白` : '');
  const x = other(text), look = x?.usual && x.usual !== x.text.length ? `，${x.o} ${x.text.length} 碼，原本 ${x.usual} 碼` : x?.unsure ? `，請核對 ${x.o}` : '';
  if (known.has(text)) { const s = src.sheets.find((x) => x.rows?.some((y) => y[c] === text)); return `${s ? nameOf(s) : '別張工作表'}已經有${look}`; }
  if (text.length !== usual) return `${text.length} 碼，原本 ${usual} 碼${look}`;
  const { type, number } = now.tail, taken = type >= 0 && number >= 0 && numbers().used.get(+now.parts[number]);
  return taken && !listed(text) ? `${now.parts[number]} 已經是 ${taken}${look}` : `新編號${look}`;
}

const alphabet = (like) => [...(/[a-z]/.test(like) ? 'abcdefghijklmnopqrstuvwxyz' : 'ABCDEFGHIJKLMNOPQRSTUVWXYZ')];
function drawTray(fresh, typed) {
  const tray = $('.tray'), i = now.on, text = now.parts[i], { type, number } = now.tail;
  tray.innerHTML = i === number ? numberTray() : i === type && /^[A-Za-z]?$/.test(now.was ?? text) ? letterTray(text, i) : pieceTray(i, typed);
  tray.classList.toggle('pop', !!fresh);
  const on = $('[data-value].on', tray);
  if (fresh || typed !== undefined) tray.scrollTop = 0;
  if (on && fresh) { const by = on.getBoundingClientRect().bottom + 12 - tray.getBoundingClientRect().bottom; if (by > 0) tray.scrollTop = by; }
}
const letters = (list, now, big) => `<div class="abcs${big ? ' big' : ''}">${list.map((l) => `<button data-value="${l}"${l === now ? ' class="on" aria-pressed="true"' : ''}>${l}</button>`).join('')}</div>`;
function letterTray(text, i) {
  const { near, far } = choices(i), all = alphabet(now.was ?? text), usual = K.LETTERS.map((l) => (all.includes(l) ? l : l.toLowerCase()));
  const first = [...usual, ...[...near, ...far].filter((l) => all.includes(l) && !usual.includes(l))];
  const long = [...near, ...far].filter((l) => l.length > 1 && /^[A-Za-z]+$/.test(l));
  return part('', letters(first, text, true)) + part('', long.length ? blocks(long, text) : '') + part('其他', letters(all.filter((l) => !first.includes(l)), text));
}
// 01–99, or 010–990 where the numbers go up in tens. Numbers in use show their letter.
function numberTray() {
  const n = numbers(), text = now.parts[now.on], span = 100 * n.step, pages = Math.floor(n.limit / span) + 1;
  now.page ??= Math.floor((+text || n.next) / span);
  const cells = [];
  for (let v = now.page * span || n.step; v < (now.page + 1) * span && v <= n.limit; v += n.step) {
    const t = n.text(v), used = n.used.get(v);
    cells.push(`<button data-value="${t}" class="${t === text ? 'on' : ''}${used === undefined ? '' : ' used'}"${t === text ? ' aria-pressed="true"' : ''}>${t}${used ? `<small>${esc(used)}</small>` : ''}</button>`);
  }
  // Longer numbers come in hundreds: those in use, the current one, and the one after.
  const used = new Set([...n.used.keys(), n.next, n.next + span].map((v) => Math.floor(v / span)).filter((k) => k < pages)).add(now.page);
  const list = pages > 10 ? [...used].sort((a, b) => a - b) : Array.from({ length: pages }, (_, k) => k);
  const tabs = pages < 2 ? '' : `<div class="pages">${list.map((k) => `<button data-page="${k}"${k === now.page ? ' class="on" aria-pressed="true"' : ''}>${n.text(k * span || n.step)}～</button>`).join('')}</div>`;
  return `${tabs}<div class="cells${n.width > 3 ? ' wide' : ''}">${cells.join('')}</div>`;
}
function pieceTray(i, typed) {
  const { near, far } = choices(i), text = typed === '' ? now.was : now.parts[i], kind = K.kindOf(now.was ?? text);
  if (typed) {
    const found = [...new Set([...near, ...far].filter((t) => t.toUpperCase().includes(typed.toUpperCase())).concat(kind === 'word' ? [...elsewhere(i, typed.toUpperCase())] : []))].slice(0, 60);
    return part('', found.length ? blocks(found) : '');
  }
  let rest = '';
  if (i === now.tail.state) far.push(...states(i).filter((l) => !near.includes(l) && !far.includes(l)));
  else if (kind === 'letter') rest = letters(alphabet(now.was ?? text).filter((l) => !near.includes(l) && !far.includes(l)), text);
  if (kind === 'digits') {
    const width = (now.was ?? text).length, step = K.stepOf([...near, ...far].map(Number), width), limit = 10 ** width - 1, seen = new Set([...near, ...far]), front = now.parts.slice(0, i).join('');
    for (const t of known) if (t.length === now.text.length && t.startsWith(front)) seen.add(t.substr(front.length, width)); // on another sheet
    const free = limit / step < 100 ? Array.from({ length: Math.floor(limit / step) }, (_, k) => pad((k + 1) * step, width)).filter((t) => !seen.has(t)) : [];
    if (free.length) rest = blocks(free, text);
  }
  return part('', near.length ? blocks(near, text) : '') + part(near.length ? '其他' : '', far.length ? blocks(far, text) : '') + part(near.length || far.length ? '沒用過的' : '', rest);
}

// 打字: the blue piece is typed, as much of it as is to change. A shorter word is filled up with X, a shorter number with zeros, as in the piece before.
// V15 typed at the letter is the letter and the number (15V where the number comes first); only 15: the letter stays.
function typeNow(how) {
  const i = now.on, was = now.parts[i], digits = K.kindOf(was) === 'digits', filled = /X$/.test(was) || all().some(({ p }) => p.length === now.parts.length && /.XX$/.test(p[i]));
  const size = i === now.tail.number ? Math.min(was.length, named(now.text, S().column, at, true)?.number.length ?? 9) : was.length; // 05 after 100 is 05 again
  const beside = [now.parts[i - 1]?.slice(-1) ?? '', now.parts[i + 1]?.[0] ?? ''], free = i !== now.tail.number && !beside.some((ch) => /\d/.test(ch)) && beside.some((ch) => /[^A-Za-z\d]/.test(ch)); // the 101 of T-101 can become 1201
  now.was = was;
  now.fill = (t) => (digits ? ['0'.repeat(Math.max(0, size - t.length)), ''] : ['', filled ? 'X'.repeat(Math.max(0, was.length - t.length)) : '']);
  if (filled) now.parts[i] = was.replace(/X+$/, '');
  const from = now.parts[i];
  A.write('piece', {
    kind: digits ? 'digits' : 'text', max: digits ? Math.max(was.length + (free ? 2 : i === now.tail.number ? 1 : 0), 2) : 40, over: !digits || i !== now.tail.number, // 5 at the number is 05, not the end of 14
    get: () => now.parts[i],
    set: (t) => { now.parts[i] = t; delete now.page; },
    draw: (marked, split) => { drawPieces(marked, split); drawTray(false, split ? split[1] : marked ? '' : now.parts[i]); },
    done() {
      const t = now.parts[i].trim(), [lead, rest] = t ? now.fill(t) : ['', ''];
      delete now.was;
      delete now.fill;
      delete now.page;
      const place = now.tail.number, both = i !== now.tail.type || place < 0 ? null : ((digits ? /^(?<l>[A-Za-z]{1,3})(?<n>\d+)$/ : /^(?<l>[A-Za-z]{0,3})(?<n>\d+)$/).exec(t) ?? (place < i ? /^(?<n>\d+)(?<l>[A-Za-z]{1,3})$/.exec(t) : null))?.groups;
      if (both) { choose(i, both.l || was); now.parts[place] = numbers().text(+both.n); now.hand = true; }
      else if (t === from || lead + t + rest === was || (t === '' && i === now.tail.number)) now.parts[i] = was;
      else choose(i, lead + t + rest, was);
      draw();
    },
  }, how);
}
function tapNow(i) {
  if (A.writing() === 'piece' && now.on === i) return A.mark();
  if (now.on === i && !A.writing()) return typeNow({ byTap: true });
  A.finish();
  now.on = i;
  delete now.page;
  drawPieces();
  drawTray(true);
}

// ---- Excel: moving the cuts by hand -----------------------------------------------------------------
// The whole column with the cut lines through it, and one code in big characters to tap on.
const likeCut = () => codes().filter((r) => form(r[S().column]) === form(cutting));
function drawCut(top) {
  const c = S().column, text = cutting, n = text.length, rows = likeCut(), marks = hand(text) ?? auto(text);
  const stops = [0, ...marks, n], row = Math.max(0, rows.findIndex((r) => r[c] === text)), end = stops.length - 2;
  const fs = Math.max(13, Math.min(21, ($('.body').clientWidth - 88 - stops.length * 9) / (n * .6)));
  $('.body').innerHTML = `${bookBar()}<p class="where">點字和字的中間，切一刀</p>
    <div class="lines"><div style="--fs:${fs}px"><div class="here" style="top:${row * 34}px"></div>
      <div class="col no"><pre>${rows.map((r) => r.n).join('\n')}</pre></div>
      ${stops.slice(0, -1).map((a, i) => `<div class="col${i ? '' : ' first'}"><pre>${esc(rows.map((r) => r[c].slice(a, i === end ? undefined : stops[i + 1])).join('\n'))}</pre></div>`).join('')}<div class="col end"></div></div></div>
    <div class="tiles"></div>
    <div class="foot three"><button class="btn" data-do="uncut">清空</button><button class="btn" data-do="auto">自動切割</button><button class="btn main" data-do="done">完成</button></div>`;
  // Where the letters are wider than .6 of their size, the table is made smaller until it fits.
  const lines = $('.lines');
  for (let size = fs; size > 13 && lines.scrollWidth > lines.clientWidth + 1;) lines.firstElementChild.style.setProperty('--fs', (size = Math.max(13, size - .5)) + 'px');
  drawTiles(marks);
  lines.scrollTop = top ?? Math.max(0, row * 34 - 68);
}
function drawTiles(marks) {
  const n = cutting.length, half = Math.ceil(n / Math.min(innerHeight < 640 ? 3 : 9, Math.max(n > 11 ? 2 : 1, Math.ceil(n / 13)))), rows = [];
  for (let a = 0; a < n; a += half) rows.push([a, Math.min(n, a + half)]);
  const most = Math.max(...rows.map(([a, b]) => marks.filter((m) => m > a && m < b).length));
  const w = Math.min(54, Math.floor(($('.tiles').clientWidth - 20 - (most + 1) * 10) / half));
  $('.tiles').innerHTML = rows.map(([a, b]) => `<div>${[...cutting.slice(a, b)].map((ch, k) => {
    const i = a + k, s = i === 0 || marks.includes(i), e = i === n - 1 || marks.includes(i + 1);
    return `<button class="tile${s ? ' s' : ''}${e ? ' e' : ''}${marks.includes(i + 1) ? ' cut' : ''}" data-tile="${i}" style="width:${w}px" aria-label="第 ${i + 1} 個字 ${esc(ch)}">${esc(ch)}</button>`;
  }).join('')}</div>`).join('');
}
function setCuts(list) {
  const kinds = (cuts) => [...new Set([cutting, ...likeCut().map((r) => r[S().column])].map((t) => seam(t, cuts)))], others = hands(cutting).filter((h) => !kinds(h.cuts).includes(h.seam));
  S().cuts[cutting.length] = list && list.join() !== auto(cutting).join() ? [...kinds(list).map((seam) => ({ cuts: list, seam })), ...others] : others;
  cutAnew();
  drawCut($('.lines').scrollTop);
}
function cutAnew() {
  views = new Map();
  pairs = new Map();
  twins = new Map();
  table = null;
  taken = { stem: null };
  A.keep();
}
// Left without a single cut, the codes are cut by themselves again.
function endCut() {
  if (!cutting) return;
  const own = hands(cutting), kept = own.filter((h) => h.cuts.length);
  if (kept.length < own.length) { S().cuts[cutting.length] = kept; cutAnew(); }
  cutting = null;
}
function tapTile(e, b) {
  // the left half of a character cuts before it, the right half after it
  const i = +b.dataset.tile, r = b.getBoundingClientRect(), mark = e.detail && e.clientX < r.left + r.width / 2 ? i : i + 1;
  if (mark > 0 && mark < cutting.length) setCuts(K.toggle(hand(cutting) ?? auto(cutting), mark));
}
function tapLine(e) {
  const lines = $('.lines');
  if (!lines?.contains(e.target)) return;
  const row = Math.floor((e.clientY - $('pre', lines).getBoundingClientRect().top) / 34), hit = likeCut()[row];
  if (hit) { cutting = hit[S().column]; drawCut(lines.scrollTop); }
}

// ---- taps ---------------------------------------------------------------------------------------------
const DO = {
  import: () => $('input').click(),
  sheet: () => openSheets(),
  cut() {
    if (cutting) return DO.done();
    if (!codes().length) return;
    A.finish();
    const c = S().column;
    cutting = now ? now.text : codes().some((r) => r[c] === last) ? last : codes()[0][c];
    draw();
  },
  uncut: () => setCuts([]),
  auto: () => setCuts(null),
  done() { endCut(); if (now) { const { hand, row } = now; pick(whole()); Object.assign(now, { hand, row }); } draw(); },
  find: () => (A.writing() === 'find' ? A.mark() : A.write('find', { get: () => query, set: (t) => { query = t; place = 0; }, draw: (marked) => { drawCodes(marked); $('.rows').scrollTop = place; }, done: () => drawCodes() }, { byTap: true })),
  nofind() { query = ''; place = 0; back = true; if (A.writing() === 'find') A.stopWriting(); draw(); },
  use() { A.finish(); pick(query.trim()); draw(); },
  back() { A.finish(); now = null; draw(); },
  type() { if (A.writing() !== 'piece') typeNow(); },
  twin(b, e) {
    // A box can be narrow: the finger may miss it by a little.
    const off = (box) => { const r = box.getBoundingClientRect(); return Math.max(r.left - e.clientX, e.clientX - r.right, 0); }, [hit] = e.detail ? [...b.querySelectorAll('[data-box]')].filter((x) => off(x) < 16).sort((x, y) => off(x) - off(y)) : [];
    if (boxing) return +(hit?.dataset.box ?? boxing.k) === boxing.k ? A.mark() : typeBox(+hit.dataset.box);
    const x = other(), k = +(hit?.dataset.box ?? x.boxes.findIndex((y) => !y.value));
    if (k >= 0) typeBox(k); else turn(x.o);
  },
  add: () => addExcel(),
  copy: (b) => A.copy(lines()).then((ok) => A.tell(b, ok ? '已複製' : '沒有複製到')),
  export: (b) => A.saveFile('StrForge_Export.xlsx', workbook(inColumns())).then(() => A.tell(b, '已匯出'), () => A.tell(b, '沒有匯出')),
  nolist(b) { if (!A.takeBack(b)) changeList(() => []); },
};

function tap(e) {
  const b = e.target.closest('button'), d = b?.dataset;
  if (!b) return tapLine(e);
  if (d.do) return DO[d.do](b, e);
  if (d.col) return turn(d.col);
  if (d.row) {
    const [s, i] = d.row.split('.').map(Number), text = src.sheets[s].rows[i][S().column];
    A.finish();
    if (s !== at) { at = s; table = null; place = 0; S().sheet = sheet().name; A.keep(); }
    last = text;
    pick(text);
    now.row = src.sheets[s].rows[i];
    return draw();
  }
  if (d.flip) return flip(d.flip);
  if (d.remove !== undefined) return changeList((list) => list.filter((_, i) => i !== +d.remove));
  if (d.tile !== undefined) return tapTile(e, b);
  if (d.piece !== undefined) return tapNow(+d.piece);
  if (d.page) { now.page = +d.page; return drawTray(); }
  if (d.value !== undefined) {
    if (boxing) { A.stopWriting(); return give(d.value); }
    // A block tapped while the piece is being typed is what was looked for.
    if (A.writing()) { A.stopWriting(); now.parts[now.on] = now.was; delete now.was; delete now.fill; }
    A.forgetUndo();
    const on = now.on;
    if (d.value === now.parts[on] && on !== now.tail.type && on !== now.tail.number) now.on = after(on); // it is there already: nothing else changes
    else choose(on, d.value);
    if (now.on !== on) delete now.page;
    drawPieces();
    drawTray(now.on !== on);
  }
}

// ---- opening a workbook ----------------------------------------------------------------------------------
const WRONG = { 'not-xlsx': '這不是 Excel 檔（.xlsx）', 'old-or-locked': '舊格式或有密碼，請另存成 .xlsx', broken: '檔案不完整，打不開', 'no-inflate': '這支手機的系統太舊，讀不了' };
// Repeated codes, and short ones or ones with spaces, count only where there are no better ones; a single code only when it is all there is.
const LOOKS = [{}, { again: true }, { loose: true }, { loose: true, again: true }, { figures: true }, { few: true }];
let turnNow = 0, reading = false;
// again: the workbook of the last time, opened by itself on the sheet and column that were open.
async function load(file, again = false) {
  const mine = ++turnNow;
  let open = false, source = file; // the file itself can go away; the copy that is kept takes over
  reading = true;
  if (!src.book) draw();
  say('讀取中');
  try {
    const book = await X.open({ size: file.size, slice: (a, b) => source.slice(a, b) }, (part) => { if (!open && mine === turnNow) say(`讀取 ${Math.round(part * 100)}%`); });
    const sheets = book.sheets.filter((s) => !s.hidden).map((s) => ({ name: s.name, from: s }));
    const hits = LOOKS.map(() => -1);
    for (const [i, s] of sheets.entries()) {
      const rows = await book.rows(s.from);
      if (mine !== turnNow) return;
      LOOKS.forEach((look, k) => { if (hits[k] < 0 && X.codeTable(rows, look).rows.length) hits[k] = i; });
      if (hits[0] >= 0) break;
    }
    const best = hits.findIndex((i) => i >= 0), look = LOOKS[best];
    let found = hits[best];
    if (best < 0) return failed(again ? '' : '這個檔案找不到編號');
    await read(book, sheets[found], null, look);
    const was = again ? sheets.findIndex((s) => s.name === S().sheet) : -1;
    if (was >= 0 && was !== found) await readWhole(book, sheets[was], Object.keys(sheets[found].heads), look).then(() => { found = was; }, () => {});
    if (mine !== turnNow) return;
    src = { name: file.name, book, sheets, look };
    given = null;
    early = [];
    signs = reading = false;
    learn(book.texts());
    sheets.filter((s) => s.rows).forEach(note);
    endCut();
    open = true;
    enter(found, again ? S().column : wish);
    if (!again) A.keepBook(file, () => src.book === book, (copy) => { source = copy; });
    // The other sheets follow in the background, for the filter.
    const wanted = columns();
    // The rule between the columns is learned on the way, so that no tap has to wait for it.
    const pause = (ms) => new Promise((go) => setTimeout(go, ms)), rule = async (ms) => { for (const c of columns()) { await pause(ms); if (src.book !== book) return; if (partner(c)) ruleOf(c, partner(c)); } };
    let next = 1;
    for (const [i, s] of sheets.entries()) {
      if (!s.rows) await read(book, s, wanted).catch(() => Object.assign(s, { rows: [], heads: {}, part: true }));
      if (src.book !== book) return;
      await pause();
      if (i + 1 >= next && i + 1 < sheets.length) { next = (i + 1) * 2; await rule(); if (src.book !== book) return; }
    }
    if (query && $('.rows') && A.ready()) drawCodes();
    await rule(50);
    if (src.book !== book) return;
    for (const e of early.splice(0)) { // the whole file may tell something else than its first sheets
      const c = e.made, o = partner(c), t = o && S().list.includes(e) && !byHand(e[c], c, o) && twin(e[c], c, o);
      if (t && t !== e[o]) { putBeside(e, o, t); A.tellList(); A.keep(); }
    }
    if (now && $('.twin') && !A.writing() && A.ready()) { drawTwin(whole()); $('.where').textContent = where(whole()); } // what was shown may have come from the first sheets only
    await pause(50);
    if (src.book === book) ahead();
  } catch (error) {
    if (mine === turnNow) failed(again ? '' : WRONG[error?.code] ?? '讀不了這個檔案');
  }
}
function failed(text) {
  reading = false;
  if (!src.book) draw();
  say(text);
}
// Without a workbook there is one button and nothing else; while the first one is read, only the message.
let tried = false;
function drawStart() {
  if (!tried) { tried = true; reopen(); }
  $('.body').innerHTML = reading ? '' : '<div class="empty"><button class="btn main start" data-do="import">匯入 Excel</button></div>';
}
// The workbook of the last time. A sheet name is kept as soon as there has been one; the button comes when nothing is found, or when the phone does not answer.
async function reopen() {
  const mine = turnNow, giveUp = setTimeout(() => { if (mine === turnNow) failed(''); }, 5000);
  if (S().sheet) { reading = true; say('讀取中'); }
  const file = await A.lastBook();
  clearTimeout(giveUp);
  if (mine !== turnNow) return; // another one was chosen in the meantime
  if (file) load(file, true); else if (reading) failed('');
}
// wanted: only these columns, which is quicker. Such a sheet is read once more when it is opened, it may have others as well.
async function read(book, s, wanted, look = src.look) {
  let found = X.codeTable(await book.rows(s.from, wanted), wanted ? { ...look, few: true } : look);
  if (wanted && !found.rows.length) { wanted = null; found = X.codeTable(await book.rows(s.from), look); }
  Object.assign(s, found, { part: !!wanted || !found.rows.length });
  if (book === src.book) note(s);
}
// A sheet as it is shown: every column with codes, also when only another way of looking finds them.
async function readWhole(book, s, wanted, look) {
  await read(book, s, null, look);
  if (!s.rows.length) await read(book, s, wanted, look);
  for (const other of LOOKS.slice(1, 4)) if (!s.rows.length) await read(book, s, null, other);
}
// column: the one that was chosen, if any; without one the sheet opens on the column with clearly more codes.
function enter(i, column = wish) {
  if (S().view === 'excel') A.stopWriting();
  $('.cover').hidden = true;
  at = i;
  table = null;
  now = null;
  query = last = '';
  place = 0;
  if (columns().includes(column)) S().column = column;
  else if (!columns().includes(S().column) && columns().length) S().column = columns()[0];
  if (!column) for (const x of columns()) if (codes(x).length > codes().length * 1.5) S().column = x;
  S().sheet = sheet().name;
  A.keep();
  say('');
  draw();
}

let asked = 0;
function openSheets() {
  A.finish();
  const cover = $('.cover'), size = (s) => [...s.name].reduce((n, ch) => n + (ch > '\u2e7f' ? 1.7 : 1), 0), room = src.sheets.filter((s) => size(s) > 5.8).length > src.sheets.length / 2 ? 12 : 5.8; // five names side by side, three when most are longer; one that does not fit gets a row of its own
  cover.innerHTML = `<div class="drawer" role="dialog" aria-label="工作表"><header><h2>${esc(src.name || '工作表')}</h2><button class="btn" data-close style="width:52px;padding:0" aria-label="關閉">${ICON.close}</button></header>
    <div class="names${room > 6 ? ' long' : ''}">${src.sheets.map((s, i) => `<button data-sheet="${i}" class="${size(s) > room ? 'wide' : ''}${i === at ? ' on' : ''}"${i === at ? ' aria-current="true"' : ''}>${esc(s.name)}</button>`).join('')}</div></div>`;
  cover.hidden = false;
  $('.on', cover)?.scrollIntoView({ block: 'center' });
  cover.onclick = async (e) => {
    const b = e.target.closest('[data-sheet]');
    if (!b && !e.target.closest('[data-close]') && e.target.closest('.drawer')) return;
    cover.hidden = true;
    if (!b) return;
    const mine = ++asked, i = +b.dataset.sheet, s = src.sheets[i], { book } = src;
    if (i === at && !s.part) return;
    try {
      if (!s.rows || s.part) {
        say('讀取中');
        await readWhole(book, s, columns(), src.look);
      }
      if (mine !== asked || book !== src.book) return;
      endCut();
      enter(i);
    } catch { say('這張工作表讀不了'); }
  };
}

// ==== list: everything collected, ready to copy or export ====
const lines = () => S().list.map((x) => x[x.col] + '\n').join(''); // line ends as today
// The file: the columns as they stand in the workbook, B and C side by side, one row for every entry, whichever of them the list shows.
// What was put together in 原本 is a single text; it has a column of its own in front.
function inColumns() {
  const [plain, rows] = [true, false].map((want) => S().list.filter((x) => (x.col === 'text') === want));
  const names = [...new Set(rows.flatMap((x) => Object.keys(x.cut)))].sort((a, b) => a.length - b.length || (a < b ? -1 : 1));
  return [...(plain.length ? [plain.map((x) => x.text)] : []), ...names.map((c) => rows.map((x) => x[c] ?? ''))];
}
// An .xlsx with one sheet. Every cell is text, so 0001 and 1E05 stay as they are, and every column is as wide as its longest text.
function workbook(columns) {
  const XML = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n', MAIN = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main', REL = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships', PACK = 'http://schemas.openxmlformats.org/package/2006/', TYPE = 'application/vnd.openxmlformats-officedocument.spreadsheetml.';
  const safe = (t) => t.replace(/[\x00-\x08\x0b\x0c\x0e-\x1f\ufffe\uffff]/g, '').replace(/_(?=x[\da-f]{4}_)/gi, '_x005F_').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;'); // _x0041_ would be read as A
  const name = (c) => (c > 25 ? name(Math.floor(c / 26) - 1) : '') + String.fromCharCode(65 + (c % 26)), pen = document.createElement('canvas').getContext('2d'), ids = new Map();
  pen.font = '13.333px Arial'; // 10 points, a digit counts as 7 pixels: the unit of the widths
  const cols = columns.map((list, c) => `<col min="${c + 1}" max="${c + 1}" width="${Math.min(80, Math.max(9, list.reduce((w, t) => Math.max(w, pen.measureText(t).width), 0) / 7 + 2)).toFixed(2)}" style="1" customWidth="1"/>`);
  const rows = Array.from({ length: Math.max(...columns.map((list) => list.length)) }, (_, i) => `<row r="${i + 1}">${columns.map((list, c) => {
    if (!list[i]) return '';
    if (!ids.has(list[i])) ids.set(list[i], ids.size);
    return `<c r="${name(c)}${i + 1}" s="1" t="s"><v>${ids.get(list[i])}</v></c>`;
  }).join('')}</row>`);
  const area = `A1:${name(columns.length - 1)}${rows.length}`, cells = columns.reduce((n, list) => n + list.filter(Boolean).length, 0);
  return zip([
    ['[Content_Types].xml', `${XML}<Types xmlns="${PACK}content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="${TYPE}sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="${TYPE}worksheet+xml"/><Override PartName="/xl/styles.xml" ContentType="${TYPE}styles+xml"/><Override PartName="/xl/sharedStrings.xml" ContentType="${TYPE}sharedStrings+xml"/></Types>`],
    ['_rels/.rels', `${XML}<Relationships xmlns="${PACK}relationships"><Relationship Id="rId1" Type="${REL}/officeDocument" Target="xl/workbook.xml"/></Relationships>`],
    ['xl/workbook.xml', `${XML}<workbook xmlns="${MAIN}" xmlns:r="${REL}"><sheets><sheet name="清單" sheetId="1" r:id="rId1"/></sheets></workbook>`],
    ['xl/_rels/workbook.xml.rels', `${XML}<Relationships xmlns="${PACK}relationships"><Relationship Id="rId1" Type="${REL}/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="${REL}/styles" Target="styles.xml"/><Relationship Id="rId3" Type="${REL}/sharedStrings" Target="sharedStrings.xml"/></Relationships>`],
    ['xl/worksheets/sheet1.xml', `${XML}<worksheet xmlns="${MAIN}"><dimension ref="${area}"/><cols>${cols.join('')}</cols><sheetData>${rows.join('')}</sheetData><ignoredErrors><ignoredError sqref="${area}" numberStoredAsText="1"/></ignoredErrors></worksheet>`],
    ['xl/styles.xml', `${XML}<styleSheet xmlns="${MAIN}"><fonts count="1"><font><sz val="10"/><name val="Arial"/><family val="2"/></font></fonts><fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills><borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="2"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="49" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/></cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>`],
    ['xl/sharedStrings.xml', `${XML}<sst xmlns="${MAIN}" count="${cells}" uniqueCount="${ids.size}">${[...ids.keys()].map((t) => `<si><t${/^\s|\s$|\n/.test(t) ? ' xml:space="preserve"' : ''}>${safe(t)}</t></si>`).join('')}</sst>`],
  ]);
}
// The files go in as they are, not packed: not every phone can do that, and they are small.
function zip(files) {
  const utf8 = new TextEncoder(), bytes = (...fields) => Uint8Array.from(fields.flatMap(([value, size]) => Array.from({ length: size }, (_, i) => (value >>> (8 * i)) & 255)));
  const sums = Uint32Array.from({ length: 256 }, (_, n) => { for (let k = 0; k < 8; k++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1; return n; });
  const out = [], index = [];
  let at = 0, size = 0;
  for (const [name, text] of files) {
    const n = utf8.encode(name), data = utf8.encode(text), sum = ~data.reduce((c, b) => sums[(c ^ b) & 255] ^ (c >>> 8), -1) >>> 0;
    const about = [[20, 2], [0, 2], [0, 2], [0, 2], [33, 2], [sum, 4], [data.length, 4], [data.length, 4], [n.length, 2], [0, 2]]; // version, flags, not packed, 0:00, 1 January 1980, sum, size twice, name, nothing more
    const head = bytes([0x04034b50, 4], ...about), line = bytes([0x02014b50, 4], [20, 2], ...about, [0, 2], [0, 2], [0, 2], [0, 4], [at, 4]);
    out.push(head, n, data);
    index.push(line, n);
    at += head.length + n.length + data.length;
    size += line.length + n.length;
  }
  return new Blob([...out, ...index, bytes([0x06054b50, 4], [0, 2], [0, 2], [files.length, 2], [files.length, 2], [size, 4], [at, 4], [0, 2])]);
}
let listed_at = 0; // how far 清單 was scrolled
// The heading of a column: on the open sheet, or as it was when the entry was made.
const headOf = (c) => sheet()?.heads?.[c] ?? S().list.findLast((x) => x.heads?.[c])?.heads[c] ?? '';
// With the last one gone the page is empty, so 復原 takes its own place there.
const ALONE = '<div class="empty"><button class="btn" data-do="nolist" style="min-width:160px">清空</button></div>';
function drawList() {
  const list = S().list;
  if (!list.length) { $('.body').innerHTML = A.undoing() ? ALONE : '<p class="empty">還沒有編號</p>'; return; }
  const both = list.filter((x) => Object.keys(x.cut).length > 1), names = [...new Set(both.flatMap((x) => Object.keys(x.cut)))].sort(), every = (c) => both.every((x) => x.col === c), shown = names.find(every);
  const size = (t) => Math.max(13, Math.min(21, ($('.body').clientWidth - 24 - 104) / (t.length * .6 + 1.8)));
  $('.body').innerHTML = `${both.length ? `<div class="seg flip">${names.map((c) => `<button data-flip="${c}" class="${every(c) ? 'on' : ''}" aria-pressed="${every(c)}">${c}　${esc(headOf(c))}</button>`).join('')}</div>` : ''}
    <ol class="list">${list.map((x, i) => {
      const text = x[x.col];
      let p = 0;
      return `<li${shown && x.col !== shown ? ' class="other"' : ''}><em>${i + 1}</em><span style="font-size:${size(text)}px">${x.cut[x.col].map((n) => `<u>${esc(text.slice(p, p += n))}</u>`).join('')}</span><button data-remove="${i}" data-of="${list.length}" aria-label="移除 ${esc(text)}">${ICON.close}</button></li>`;
    }).join('')}</ol><div class="foot three"><button class="btn" data-do="nolist">清空</button><button class="btn" data-do="copy">複製</button><button class="btn main" data-do="export">匯出 Excel</button></div>`;
  $('.list').scrollTop = listed_at;
  $('.list').onscroll = (e) => { listed_at = e.target.scrollTop; };
}
function changeList(change) {
  A.forgetUndo();
  const before = S().list, top = $('.list')?.scrollTop ?? 0;
  S().list = change([...before]);
  A.tellList();
  draw();
  if ($('.list')) $('.list').scrollTop = top;
  if (!$('[data-do=nolist]')) $('.body').innerHTML = ALONE;
  A.offerUndo($('[data-do=nolist]'), () => {
    S().list = before;
    for (const e of src.book ? before : []) { const o = columns().includes(e.col) && partner(e.col), t = o && !e[o] && byHand(e[e.col], e.col, o)?.[3] === src.name && found(e[e.col], e.col, o).text; if (t) putBeside(e, o, t); } // what was typed for the others meanwhile
    A.tellList();
    draw();
  }, () => { if (S().view === 'list' && !S().list.length) draw(); });
}
// B or C for every entry that has both: other texts in the list of the app.
function flip(c) {
  A.forgetUndo();
  const others = S().list.filter((x) => x[c] && x.col !== c);
  others.forEach((x) => { x.col = c; });
  S().list.forEach((x) => { x.wish = c; }); // one that has no such code yet shows it as soon as it has
  if (others.length) A.tellList();
  draw();
}

// ==== style sheet ====
const CSS = `
/* Every colour here is taken from the app. */
#strforge-excel {
  color-scheme: dark;
  --bg: #121212;
  --card: #1B222C;  --card-line: #303B49;
  --in: #202A36;    --in-line: #46566A;
  --out: #151B23;
  --text: #E8EEF5;  --title: #F4F7FB;  --soft: #92A2B6;
  --blue: #2378C9;  --focus: #4EA7FF;
  --btn: #2A3543;   --btn-down: #3A4859;
  --chip: #263548;
  --pad: #101117;   --pad-line: #3A4050;
  --key: #2E3440;   --fn: #3B4252;  --fn-text: #E5E9F0;  --key-down: #56617A;
  --mono: Menlo, ui-monospace, Consolas, monospace;
  --kh: 58; --kw: 100;
  --padw: min(100vw, 560px);
  /* The rectangle the app gives. While a pad is open it goes down to the edge of the window. */
  position: fixed; z-index: 10; left: var(--x); top: var(--y); width: var(--w); height: var(--h);
  background: var(--bg); color: var(--text); overflow: hidden; touch-action: none; overscroll-behavior: contain;
  font: 500 16px/1.3 -apple-system, BlinkMacSystemFont, "PingFang TC", "Noto Sans TC", "Microsoft JhengHei", system-ui, sans-serif;
  -webkit-text-size-adjust: 100%; -webkit-user-select: none; user-select: none; -webkit-touch-callout: none;
}
#strforge-excel.typing { height: auto; bottom: 0; }
#strforge-excel, #strforge-excel * { box-sizing: border-box; margin: 0; min-width: 0; -webkit-tap-highlight-color: transparent; }
#strforge-excel button { font: inherit; color: inherit; border: 0; background: none; padding: 0; cursor: pointer; touch-action: manipulation; }
#strforge-excel button:focus-visible { outline: 3px solid var(--focus); outline-offset: 2px; }
#strforge-excel [hidden] { display: none !important; }
#strforge-excel svg { width: 22px; height: 22px; fill: none; stroke: currentColor; stroke-width: 2; stroke-linecap: round; stroke-linejoin: round; flex: none; }

#strforge-excel .app { height: 100%; max-width: 560px; margin: 0 auto; display: flex; flex-direction: column; }
#strforge-excel .page { flex: 1; min-height: 0; display: flex; flex-direction: column; container: strforge-excel / size; }
#strforge-excel .body { flex: 1; min-height: 0; display: flex; flex-direction: column; }
/* The page itself does not pan, so every part that scrolls says that it does. In both directions: Chromium drops the first tap after a quick swipe that was not allowed. */
#strforge-excel :is(.scroll, .rows, .list, .names, .pad, .strip, .lines) { touch-action: pan-x pan-y; overscroll-behavior: contain; }
/* The same for a swipe where nothing scrolls. Only overflow: auto lifts the ban of the page; there is nothing in here to scroll. The iPhone keeps the ban, it drops no taps. */
@supports not (-webkit-touch-callout: none) {
  #strforge-excel, #strforge-excel .cover { overflow: auto; touch-action: pan-x pan-y; overscroll-behavior: contain; }
  #strforge-excel .app { overflow: clip; }
}
#strforge-excel .scroll { flex: 1; min-height: 0; overflow-y: auto; overscroll-behavior: contain; padding: 10px 12px 14px; }

/* ---- buttons ---- */
#strforge-excel .key, #strforge-excel .btn, #strforge-excel .seg button, #strforge-excel .opts button, #strforge-excel .abcs button, #strforge-excel .cells button, #strforge-excel .pages button, #strforge-excel .names button, #strforge-excel .row, #strforge-excel .tile, #strforge-excel .pc { transition: background-color .18s; }
#strforge-excel :is(.field, .pc:not(.on), .list button):active { background: var(--btn-down); transition: none; }
#strforge-excel .key.down, #strforge-excel :is(.btn, .seg button, .opts button, .abcs button, .cells button, .pages button, .names button, .row, .tile):active { transition: none; }
#strforge-excel .btn { height: 48px; padding: 0 12px; border-radius: 10px; background: var(--btn); font-size: 16px; font-weight: 600; white-space: nowrap; display: flex; align-items: center; justify-content: center; gap: 8px; }
#strforge-excel .btn span { overflow: hidden; text-overflow: ellipsis; }
#strforge-excel .btn:active { background: var(--btn-down); }
#strforge-excel .btn.main { background: var(--blue); color: #fff; }
#strforge-excel .btn.main:active { background: #1B62A6; }
#strforge-excel .btn:disabled { opacity: .45; }
#strforge-excel .start { height: 84px; min-width: 240px; border-radius: 14px; font-size: 26px; }
#strforge-excel .seg { display: grid; grid-auto-flow: column; grid-auto-columns: minmax(0, 1fr); gap: 8px; }
#strforge-excel .seg button { color: var(--soft); }
#strforge-excel .seg button { height: 48px; border-radius: 10px; background: var(--btn); font-weight: 600; font-size: 16px; }
#strforge-excel .seg button:active { background: var(--btn-down); }
#strforge-excel .seg .on, #strforge-excel .side.on { color: #fff; box-shadow: inset 0 -3px 0 var(--focus); }
#strforge-excel .btn.open { color: #fff; box-shadow: inset 0 0 0 2px var(--focus); }

/* What is typed into is lighter and has an edge. */
#strforge-excel .field { container-type: inline-size; height: 62px; border-radius: 10px; padding: 5px 8px 6px; text-align: center; display: flex; flex-direction: column; justify-content: space-between; overflow: hidden; background: var(--in); border: 1px solid var(--in-line); }
#strforge-excel .val { display: block; height: 28px; font-size: 24px; font-size: min(24px, calc(100cqw / (var(--n, 1) * .6))); line-height: 28px; font-weight: 600; font-variant-numeric: tabular-nums; white-space: nowrap; }
#strforge-excel .val b { display: inline-block; height: 28px; line-height: 28px; font-weight: inherit; vertical-align: top; }
#strforge-excel .bare { height: 50px; padding: 0 6px; justify-content: center; text-align: center; }
#strforge-excel .field.on { border: 3px solid var(--focus); padding: 3px 6px 4px; }
#strforge-excel .bare.on { padding: 0 4px; }
#strforge-excel .field.sel b { background: var(--blue); color: #fff; box-shadow: -4px 0 var(--blue), 4px 0 var(--blue); }
#strforge-excel .field.on:not(.sel) b::after { content: ""; display: inline-block; width: 2px; height: 1em; margin-left: 2px; vertical-align: -.12em; background: var(--focus); animation: strforge-excel-caret 1.1s steps(2, jump-none) infinite; }
@keyframes strforge-excel-caret { to { opacity: 0; } }

/* ---- pads ---- */
#strforge-excel .pad { position: relative; z-index: 1; background: var(--pad); border-top: 1px solid var(--pad-line); padding: 10px 10px max(10px, var(--foot, 0px)); } /* stays on top when a low window leaves the page too little room */
#strforge-excel .keys { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 8px; width: calc(var(--kw) * 1%); margin-left: auto; touch-action: none; }
#strforge-excel .keys.left { margin-left: 0; margin-right: auto; }
#strforge-excel .key { height: min(calc(var(--kh) * 1px), 11.5vh); border-radius: 10px; background: var(--key); color: #fff; font-size: calc(var(--kh) * .48px); font-weight: 600; font-variant-numeric: tabular-nums; display: grid; place-items: center; touch-action: none; white-space: nowrap; }
#strforge-excel .key.fn { background: var(--fn); color: var(--fn-text); font-size: min(17px, calc(((var(--padw) - 20px) * var(--kw) / 100 - 24px) * .078)); }
#strforge-excel .key.fn svg { width: 28px; height: 28px; }
#strforge-excel .key.down { background: var(--key-down); }
/* the strips between the keys belong to the nearest key */
#strforge-excel .key { position: relative; }
#strforge-excel .key::after { content: ""; position: absolute; inset: -4px; }
#strforge-excel .abc .key::after { inset: -3.5px -2.5px; }
#strforge-excel .key.none { background: transparent; }
#strforge-excel .abc { display: grid; gap: 7px; }
#strforge-excel .abc div { display: flex; gap: 5px; justify-content: center; }
#strforge-excel .abc .key { flex: 0 1 calc(10% - 4.5px); height: max(44px, min(calc(var(--kh) * .84px), 8.2vh)); font-size: 21px; border-radius: 8px; }
#strforge-excel .abc .key.fn { flex: 1 1 13%; font-size: 16px; }
#strforge-excel .abc .key.wide { flex: 1.300 1 15%; }

/* ---- Excel ---- */
#strforge-excel .message, #strforge-excel .where { flex: none; padding: 0 12px 8px; color: var(--soft); font-size: 15px; line-height: 20px; min-height: 28px; text-align: center; }
#strforge-excel .book { flex: none; display: grid; grid-auto-flow: column; grid-template-columns: 1fr 1.450fr; grid-auto-columns: .8fr; gap: 8px; padding: 0 12px 10px; }
#strforge-excel .book .btn:last-child { min-width: 64px; }
#strforge-excel .book .btn { padding: 0 2px; }
#strforge-excel .side { font: 600 20px/1 var(--mono); color: var(--soft); }
#strforge-excel.typing :is(.foot, .book) { display: none; }
#strforge-excel .foot { flex: none; display: grid; gap: 8px; padding: 10px 12px; border-top: 1px solid var(--card-line); background: var(--bg); }
#strforge-excel .foot.three { grid-template-columns: repeat(3, minmax(0, 1fr)); }
#strforge-excel .foot .btn { height: 52px; padding: 0 4px; }

#strforge-excel .rows { flex: 1; min-height: 0; overflow-y: auto; overscroll-behavior: contain; border-top: 1px solid var(--card-line); padding-bottom: 14px; position: relative; }
#strforge-excel .rows h2 { font-size: 16px; font-weight: 600; text-align: center; padding: 18px 0 2px; color: var(--title); }
#strforge-excel .rows h3 { min-height: 14px; font: 600 14px/34px var(--mono); text-align: center; color: var(--soft); border-top: 1px solid var(--card-line); }
#strforge-excel .rows h3:first-child, #strforge-excel .rows h2 + h3 { border-top: 0; }
#strforge-excel .row { display: grid; grid-template-columns: 44px minmax(0, 1fr) 44px; align-items: center; width: 100%; height: 46px; }
#strforge-excel .row em { font-style: normal; font-size: 13px; color: var(--soft); font-variant-numeric: tabular-nums; }
#strforge-excel .row span { font: 600 var(--fs)/1 var(--mono); font-variant-ligatures: none; white-space: pre; }
#strforge-excel .row:active { background: var(--btn-down); }
#strforge-excel .row.on { background: #4EA7FF2B; }
#strforge-excel u { text-decoration: none; }
#strforge-excel u.g { margin-left: .25em; }
#strforge-excel u.f { color: #74859C; }
#strforge-excel u.h { color: var(--focus); }
#strforge-excel .use { margin: 24px auto; font-family: var(--mono); max-width: calc(100% - 24px); }

#strforge-excel .lines { flex: 1; min-height: 0; overflow: auto; overscroll-behavior: contain; border-top: 1px solid var(--card-line); background: var(--out); }
#strforge-excel .lines > div { position: relative; display: flex; width: max-content; min-width: 100%; }
#strforge-excel .col { flex: 1 0 auto; }
#strforge-excel .col.no, #strforge-excel .col.end { flex: 0 0 44px; }
#strforge-excel .col + .col:not(.first, .end) { border-left: 3px solid var(--focus); }
#strforge-excel .col pre { font: 600 var(--fs, 19px)/34px var(--mono); font-variant-ligatures: none; text-align: center; padding: 0 4px; }
#strforge-excel .col.no pre { color: var(--soft); font: 500 13px/34px -apple-system, "PingFang TC", sans-serif; font-variant-numeric: tabular-nums; }
#strforge-excel .here { position: absolute; left: 0; right: 0; height: 34px; background: #4EA7FF2B; pointer-events: none; }

#strforge-excel .tiles { flex: none; display: grid; gap: 8px; padding: 12px 10px 2px; border-top: 1px solid var(--card-line); }
#strforge-excel .tiles div { display: flex; justify-content: center; }
#strforge-excel .tiles + .foot { border-top: 0; }
#strforge-excel .tile:active { background: var(--btn-down); }
#strforge-excel .tile { position: relative; flex: none; height: 54px; background: var(--chip); font: 600 26px/54px var(--mono); text-align: center; border-radius: 0; }
#strforge-excel .tile.s { border-radius: 8px 0 0 8px; margin-left: 5px; }
#strforge-excel .tile.e { border-radius: 0 8px 8px 0; margin-right: 5px; }
#strforge-excel .tile.s.e { border-radius: 8px; }
#strforge-excel .tile:not(.e)::after { content: ""; position: absolute; right: -1px; top: 8px; bottom: 8px; border-right: 2px dotted var(--in-line); }
#strforge-excel .tile.cut::after { content: ""; position: absolute; right: -7px; top: -4px; bottom: -4px; width: 4px; border: 0; border-radius: 2px; background: var(--focus); }

#strforge-excel .strip { flex: none; display: flex; gap: 5px; padding: 0 12px 10px; overflow-x: auto; }
#strforge-excel .strip .mark { flex: none; margin: 0 -5px; font: 600 var(--fs)/62px var(--mono); color: var(--soft); white-space: pre; }
#strforge-excel .pc.add { color: var(--soft); }
#strforge-excel .pc.add.on { background: var(--in); color: var(--soft); }
#strforge-excel:is(:not(.typing), .piece) .pc.add.on { box-shadow: inset 0 0 0 3px var(--focus); }
#strforge-excel .pc { height: 62px; flex: var(--g) 1 0; border-radius: 10px; background: var(--chip); font: 600 var(--fs)/62px var(--mono); font-variant-ligatures: none; text-align: center; white-space: pre; overflow: hidden; }
#strforge-excel .pc.on { background: var(--blue); color: #fff; }
#strforge-excel.typing:not(.piece) .pc.on { background: var(--chip); color: inherit; }
/* The code in the other column, as it becomes. */
#strforge-excel .twin { flex: none; display: flex; align-items: center; justify-content: center; gap: 10px; min-height: 44px; margin: -4px 12px 2px; border-radius: 10px; font: 600 var(--fs)/1 var(--mono); font-variant-ligatures: none; color: var(--soft); white-space: pre; }
#strforge-excel .twin:active { background: var(--btn-down); }
#strforge-excel .twin em { font-style: normal; }
#strforge-excel .twin .h { color: var(--text); }
#strforge-excel .twin b { display: inline-block; margin: 0 3px; padding: 7px 5px; border-radius: 8px; background: var(--in); color: #fff; font-weight: inherit; box-shadow: inset 0 0 0 2px var(--focus); }
#strforge-excel .twin i { font-style: normal; color: #74859C; }
#strforge-excel .twin i.k { color: var(--soft); }
#strforge-excel .twin s { text-decoration: none; }
#strforge-excel .twin .sel s { background: var(--blue); box-shadow: 0 0 0 3px var(--blue); }
#strforge-excel .twin .on:not(.sel) s::after { content: ""; display: inline-block; width: 2px; height: 1em; margin: 0 0 0 1px; vertical-align: -.12em; background: var(--focus); animation: strforge-excel-caret 1.1s steps(2, jump-none) infinite; }
#strforge-excel .pc.add { display: grid; place-items: center; }
#strforge-excel .pc.add svg { width: 26px; height: 26px; }
#strforge-excel .pc.add b:empty { display: none; }
#strforge-excel.piece .pc.add.on svg { display: none; }
#strforge-excel.piece .pc.add.on b:empty { display: inline-block; }
#strforge-excel .pc.add b { font-size: min(var(--fs), 20px); font-family: -apple-system, "PingFang TC", "Noto Sans TC", sans-serif; font-weight: 500; }
#strforge-excel.piece .pc.on:not(.sel) b::after { content: ""; display: inline-block; width: 2px; height: 1em; margin-left: 2px; vertical-align: -.12em; background: var(--focus); animation: strforge-excel-caret 1.1s steps(2, jump-none) infinite; }
#strforge-excel.piece .pc.on { background: var(--in); box-shadow: inset 0 0 0 3px var(--focus); }
/* F and 01 of a block F01: two pieces that stand together. */
#strforge-excel .pc.gl { margin-left: -4px; border-top-left-radius: 0; border-bottom-left-radius: 0; }
#strforge-excel .pc.gr { border-top-right-radius: 0; border-bottom-right-radius: 0; }
#strforge-excel .pc.sel b { background: var(--blue); color: #fff; box-shadow: 0 0 0 4px var(--blue); }
#strforge-excel .pc b { font-weight: inherit; }
#strforge-excel .pc i { font-style: normal; color: #74859C; }
#strforge-excel .pc i.k { color: var(--soft); }
#strforge-excel .tray { border-top: 1px solid var(--card-line); }
#strforge-excel .part + .part { margin-top: 14px; }
#strforge-excel .part > header { display: flex; align-items: center; gap: 8px; min-height: 24px; margin-bottom: 8px; }
#strforge-excel .part h2 { flex: 1; font-size: 16px; font-weight: 600; color: var(--soft); }
#strforge-excel .find { flex: none; display: flex; gap: 8px; padding: 0 12px 10px; }
#strforge-excel .find .field { flex: 1; }
#strforge-excel .find .hint b { color: var(--soft); font-size: 17px; font-weight: 500; }
#strforge-excel .find .btn { width: 56px; height: 50px; padding: 0; }
#strforge-excel .opts { display: grid; gap: 8px; }
#strforge-excel .opts button { height: 50px; border-radius: 10px; background: var(--chip); font: 600 18px/50px var(--mono); font-variant-ligatures: none; white-space: nowrap; }
#strforge-excel .opts button:active { background: var(--btn-down); }
#strforge-excel .opts i { font-style: normal; color: #7F90A6; }
#strforge-excel .opts .on { background: var(--blue); color: #fff; }
#strforge-excel .opts .on i { color: #BBD9F5; }
#strforge-excel .abcs { display: grid; grid-template-columns: repeat(7, minmax(0, 1fr)); gap: 6px; }
#strforge-excel .abcs button { height: 48px; border-radius: 10px; background: var(--chip); font: 600 20px/48px var(--mono); }
#strforge-excel .abcs.big { grid-template-columns: repeat(5, minmax(0, 1fr)); gap: 8px; }
#strforge-excel .abcs.big button { height: 58px; font-size: 26px; line-height: 58px; }
#strforge-excel .cells { display: grid; grid-template-columns: repeat(6, minmax(0, 1fr)); gap: 8px; }
#strforge-excel .cells.wide { grid-template-columns: repeat(5, minmax(0, 1fr)); }
#strforge-excel .cells button { position: relative; height: 50px; border-radius: 10px; background: var(--chip); font: 600 20px/50px var(--mono); }
#strforge-excel .cells small { position: absolute; top: 4px; right: 6px; font: 600 12px/1 var(--mono); }
#strforge-excel .cells .used { background: var(--out); color: #74859C; }
#strforge-excel .pages { display: grid; grid-template-columns: repeat(5, minmax(0, 1fr)); gap: 6px; margin-bottom: 12px; }
#strforge-excel .pages button { height: 44px; border-radius: 10px; background: var(--btn); color: var(--soft); font: 600 16px/44px var(--mono); }
#strforge-excel .pages .on { color: #fff; box-shadow: inset 0 -3px 0 var(--focus); }
#strforge-excel :is(.abcs, .cells) button:active { background: var(--btn-down); }
#strforge-excel :is(.abcs, .cells) .on { background: var(--blue); color: #fff; }
#strforge-excel .pop :is(.opts, .abcs, .cells) button { animation: strforge-excel-pop .15s ease-out both; }
@keyframes strforge-excel-pop { from { opacity: 0; transform: scale(.86); } }

/* ---- list ---- */
#strforge-excel .flip { flex: none; padding: 0 12px 6px; }
#strforge-excel .list { flex: 1; min-height: 0; overflow-y: auto; list-style: none; padding: 0 0 8px; }
#strforge-excel .list li { display: grid; grid-template-columns: 52px minmax(0, 1fr) 52px; text-align: center; align-items: center; min-height: 56px; border-bottom: 1px solid var(--card-line); }
#strforge-excel .list em { font-style: normal; color: var(--soft); font-size: 14px; }
#strforge-excel .list span { font: 600 18px/1.25 var(--mono); font-variant-ligatures: none; white-space: pre-wrap; overflow-wrap: anywhere; }
#strforge-excel .list .other span { color: #74859C; }
#strforge-excel .list span u + u { margin-left: .28em; }
#strforge-excel .list button { width: 52px; height: 52px; display: grid; place-items: center; color: var(--soft); }
#strforge-excel .empty { flex: 1; display: grid; place-items: center; color: var(--soft); font-size: 17px; padding: 24px; text-align: center; }

/* ---- sheets ---- */
#strforge-excel .cover { position: fixed; inset: 0; z-index: 10; background: #000000B0; display: flex; align-items: flex-end; justify-content: center; }
#strforge-excel .drawer { width: 100%; max-width: 560px; max-height: 72%; display: flex; flex-direction: column; background: var(--card); border-top: 1px solid var(--card-line); border-radius: 16px 16px 0 0; }
#strforge-excel .drawer header { display: flex; align-items: center; padding: 6px 12px 0 16px; height: 60px; }
#strforge-excel .drawer h2 { flex: 1; font-size: 17px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
#strforge-excel .names { display: grid; grid-template-columns: repeat(5, minmax(0, 1fr)); gap: 8px; overflow-y: auto; overscroll-behavior: contain; padding: 4px 12px max(16px, var(--foot, 0px)); }
#strforge-excel .names button { height: 50px; border-radius: 10px; background: var(--btn); font-weight: 600; font-size: 17px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; padding: 0 4px; }
#strforge-excel .names button:active { background: var(--btn-down); }
#strforge-excel .names .on { background: var(--blue); }
#strforge-excel .names.long { grid-template-columns: repeat(3, minmax(0, 1fr)); }
#strforge-excel .names.long button { font-size: 15px; }
#strforge-excel .names .wide { grid-column: 1 / -1; height: auto; min-height: 50px; padding: 6px 10px; font-size: 15px; line-height: 1.3; white-space: normal; }

/* ---- the phone on its side: the pad stands beside the page ---- */
@media (orientation: landscape) and (max-height: 480px) {
  #strforge-excel { --padw: min(50vw, 420px); }
  #strforge-excel .app { max-width: none; display: grid; grid-template: minmax(0, 1fr) / minmax(0, 1fr) auto; }
  #strforge-excel .pad { width: var(--padw); overflow-y: auto; border-top: 0; border-left: 1px solid var(--pad-line); display: grid; align-content: center; }
  #strforge-excel .key { height: min(calc(var(--kh) * 1px), calc((100vh - var(--y)) / 4 - 14px)); }
  #strforge-excel .abc .key { height: calc((100vh - var(--y)) / 5 - 14px); }
  #strforge-excel .book { padding-top: max(0px, 10px - var(--y)); } /* the buttons of the app above it keep their distance themselves */
}

/* Between the buttons and the tabs of the app little height is left then: what scrolls stands beside the rest. */
@container strforge-excel (min-width: 560px) and (max-height: 330px) {
  #strforge-excel .body { display: grid; grid-template: auto auto auto auto minmax(0, 1fr) auto / minmax(0, 1fr) minmax(0, 1fr); }
  #strforge-excel .body > :is(.rows, .tray, .lines, .list) { grid-area: 1 / 2 / 7 / 3; contain: size; border-top: 0; border-left: 1px solid var(--card-line); }
  #strforge-excel .body > .empty { grid-area: 2 / 1 / 7 / 3; }
  #strforge-excel .foot { grid-row: 6; align-self: end; border-top: 0; padding: 6px 12px; }
  #strforge-excel .foot .btn { height: 46px; }
  #strforge-excel .tiles { border-top: 0; padding-top: 4px; grid-auto-rows: minmax(0, 44px); } /* three rows are lower, so that the buttons below stay free */
  #strforge-excel .tile { height: auto; line-height: 1; }
}

html { overscroll-behavior: none; }
@supports not (-webkit-touch-callout: none) { #strforge-excel { opacity: .999; } } /* Chromium: an opaque box over the canvas leaves a black strip of it below */
@media (prefers-reduced-motion: reduce) { #strforge-excel * { animation: none !important; transition: none !important; } }
`;

// ==== exports ====
build();

// The app sends one message as JSON: place, hide, list or pad. A mistake in here must not stop the app.
export function receive(json) {
  try {
    const message = JSON.parse(json);
    ({ place: A.place, hide: A.hide, list: A.takeList, pad: A.setPad })[message.type]?.(message);
  } catch (e) { console.error(e); }
}

// A promise for the next message to the app, as JSON.
export function next() { return A.next(); }
