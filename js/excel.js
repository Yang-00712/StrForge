// The Excel layer of StrForge: the views Excel and 清單 of page ①, laid over the canvas of the app as one HTML element.
// It talks to the app through two functions, receive and next, at the end of this file.
// The parts: codes, xlsx reader, host, Excel view, list, style sheet, exports.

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
  // pairs: the two letters in front of the number are known to be one type (FT PT TV).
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
        const alone = state || same || (!pairs && kinds(end - 2, end).size > Math.max(first.size, second.size));
        // Three letters that belong together (VLV FLG): the first is not a state, and it changes with the two behind it or stands behind a mark.
        const third = kinds(end - 3, end - 2), whole = most((c) => isLetter(c[end - 3]) && !isFill(c, end - 3)) && ![...third].every((l) => /[GHLX]/i.test(l)) && ((third.size > 1 && kinds(end - 3, end).size === kinds(end - 2, end).size) || most((c) => isMark(c[end - 4])));
        if (whole) front = end - 3;
        else if (!alone) front = end - 2;
        else if ((state || !same) && first.size <= 4 && share((c) => isLetter(c[end - 2]) && c[end - 2] !== 'X') >= .95) { cuts.add(front); front--; }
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

  // The numbers already used behind a stem (M9900000010), each with its type of so many letters: 1 → F, 2 → V …
  // Numbers run on whatever the letter is; the state letter starts no new count either.
  // state: this kind of code has one in front of the type; behind P101 the end BGO004 then belongs to P101B.
  function usedNumbers(lists, stem, width = 1, state = false, only = '') {
    const used = new Map();
    for (const codes of lists) for (const code of codes) {
      if (code.length <= stem.length || !code.startsWith(stem)) continue;
      const m = /^(\D*)(\d{1,9})(\D*)$/.exec(code.slice(stem.length));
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

  return { LETTERS, cutAt, toggle, autoCuts, kindOf, tailOf, isState, stepOf, usedNumbers, nextNumber };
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
    const before = (c, n) => rows.filter((r) => r.n < n && r.cells[c]).at(-1)?.cells[c].slice(0, 20) ?? '';
    for (const c of names) {
      const filled = rows.filter((r) => r.cells[c]), top = filled[0].cells[c];
      let good = filled.filter((r) => like(r.cells[c]));
      // A heading that looks like a code comes back on every printed page; the codes do not.
      if (good.filter((r) => r.cells[c] === top).length > 2 && new Set(good.map((r) => r.cells[c])).size > good.length * .8) { title[c] = top; good = good.filter((r) => r.cells[c] !== top); }
      if (good.length < (few ? 1 : 3) || good.length < filled.length * .3) continue;
      const texts = good.map((r) => r.cells[c]), usual = usualLengths(texts), different = new Set(texts);
      if (figures && new Set(texts.map((t) => t.replace(/\d+$/, ''))).size > texts.length * .5) continue; // telephone numbers have no front in common
      // The same few words over and over are not codes; the same codes a second time (a printout beside the table) are no second choice.
      if (different.size < (few ? 1 : again ? 3 : texts.length * .5) || lists.some((l) => texts.filter((t) => l.has(t)).length > texts.length * .9)) continue;
      first[c] = good.find((r) => usual.has(r.cells[c].length)).n;
      sizes[c] = usual;
      shapes[c] = new Set(texts.map(shape));
      lists.push(different);
      if (lists.length === 4) break;
    }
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
  const state = { view: 'excel', list: [], column: 'B', sheet: '', cuts: {}, lower: false, keys: { cells: RIGHT, side: 'right', height: 58, width: 100 } };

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
    const { column, sheet, cuts, lower } = state, entries = stored ?? fromExcel();
    try { localStorage.setItem(STORE, JSON.stringify({ column, sheet, cuts, lower, entries })); } catch { /* private mode or no room: nothing is kept */ }
  }
  function takeKept() {
    let saved;
    try { saved = JSON.parse(localStorage.getItem(STORE)); } catch { return; }
    if (!saved || typeof saved !== 'object') return;
    for (const k of ['column', 'sheet', 'cuts', 'lower']) if (saved[k] && typeof saved[k] === typeof state[k]) state[k] = saved[k];
    if (saved.entries && typeof saved.entries === 'object') stored = saved.entries;
  }

  // ---- the list belongs to the app: plain texts ---------------------------------------------------
  // An entry in here: { col: the column shown, B: 'M99…', C: '0001…', cut: { B: [lengths], C: [lengths] }, heads: { B: '16碼', C: '元件編號' } };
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
  let writer = null;   // what is typed at the moment: { name, kind, max, get, set, draw, done }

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
  const FACE = { del: ICON.del, done: '完成', clear: '清空', next: '下一格', space: '空白', shift: 'A/a', '': '' };
  const SAY = { del: '刪除', '.': '小數點', '': '空的' };
  function keysHtml() {
    return `<div class="keys${state.keys.side === 'left' ? ' left' : ''}">${slots(state.keys.cells).map((s) => {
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
    const open = !!writer, pad = $('.pad'), abc = writer?.kind === 'text', kind = abc ? 'abc' + state.lower : state.keys.side + state.keys.cells;
    pad.hidden = !open;
    if (open && pad.dataset.kind !== kind) { pad.innerHTML = abc ? abcHtml() : keysHtml(); pad.dataset.kind = kind; }
    root.classList.toggle('typing', open);
    root.classList.toggle('piece', open && writer.name === 'piece'); // a piece of a code
  }

  function typed(text, key, kind) {
    if (kind === 'digits') return /\d/.test(key) && text.length < writer.max ? text + key : text;
    return text.length < 200 ? text + (key === 'space' ? ' ' : state.lower ? key.toLowerCase() : key) : text;
  }
  function press(key) {
    if (!key || !writer) return;
    if (key === 'shift') { state.lower = !state.lower; keep(); drawPad(); return; }
    if (key === 'done' || key === 'next') return finish();
    const now = writer.get();
    writer.set(key === 'clear' ? '' : key === 'del' ? (marked ? '' : now.slice(0, -1)) : typed(marked ? '' : now, key, writer.kind));
    marked = false;
    writer.draw(marked);
  }

  // Ends typing; what was typed stays.
  function finish() {
    if (!writer) return;
    const w = writer;
    stopWriting();
    w.done();
  }
  function stopWriting() { if (!writer) return; writer = null; marked = false; drawPad(); }
  // What is typed replaces the highlighted text.
  function write(name, next, { byTap = false } = {}) {
    finish();
    tapped = byTap ? performance.now() : 0;
    writer = { name, kind: 'text', ...next };
    marked = next.get() !== '';
    drawPad();
    next.draw(marked);
  }
  // A text is highlighted when typing begins, and stays so when it is tapped twice in a row.
  // Tapped once more, a little later, the highlight goes and the cursor stands at the end; and back again.
  function mark() {
    const now = performance.now(), stay = tapped ? now - tapped < 400 : marked;
    tapped = now;
    if (stay) return;
    marked = !marked && writer.get() !== '';
    writer.draw(marked);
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
  let last = { t: -1e9 }, late = false, onKey = false;
  // What is left of a tap on the app that has brought this layer up (復原 in its own list → 清空 in here): a click without a finger landing in here first.
  let came = -1e9;
  const held = new Set(); // the fingers of such taps and those on keys; another finger may rest on the app meanwhile
  function touches() {
    on('pointerdown', (e) => {
      const b = e.target.closest?.('button'), name = b ? JSON.stringify(b.dataset) : e.target.matches?.('.cover') && 'cover', key = !!b?.matches('.key');
      onKey = key;
      late = e.timeStamp - last.t < 350 && Math.hypot(e.clientX - last.x, e.clientY - last.y) < 30 && last.name && name !== last.name && !(key && last.key);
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
    else if (turned) { clearTimeout(turning); turning = setTimeout(() => { if (writer) writer.draw(marked); else draw(); }, 60); }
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
function strip(parts, on, marked) {
  const box = $('.strip'), gaps = parts.filter((p, i) => i && !p.glue && !p.mark && !parts[i - 1].mark).length, room = box.clientWidth - 24 - gaps * 5;
  const wide = (p, fs, least) => (p.mark ? p.text.length * fs * .6 : Math.max(least, Math.max((p.lead ?? '').length + p.text.length + (p.rest ?? '').length, 1) * fs * .6 + 12));
  let fs, least;
  for (least of parts.length > 7 ? [30] : [42, 36, 30]) {
    fs = 28;
    while (fs > 13 && parts.reduce((n, p) => n + wide(p, fs, least), 0) > room) fs -= .5;
    if (fs >= 16) break;
  }
  box.innerHTML = parts.map((p, i) => (p.mark ? `<span class="mark" style="--fs:${fs}px">${esc(p.text)}</span>`
    : `<button class="pc${i === on ? ' on' : ''}${i === on && marked ? ' sel' : ''}${p.text ? '' : ' add'}${p.glue ? ' gl' : ''}${parts[i + 1]?.glue ? ' gr' : ''}" data-piece="${i}" aria-pressed="${i === on}" style="--fs:${fs}px;--g:${wide(p, fs, least)};min-width:${Math.floor(wide(p, fs, least))}px"${p.text ? '' : ' aria-label="接在這裡"'}>${p.lead ? `<i>${p.lead}</i>` : ''}${p.text ? '' : ICON.plus}<b>${esc(p.text)}</b>${p.rest ? `<i>${p.rest}</i>` : ''}</button>`)).join('');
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
let plans, books, views, pairs, twins, table, taken;
const forget = () => { plans = new Map(); books = new Map(); views = new Map(); pairs = new Map(); twins = new Map(); table = null; taken = { stem: null }; };
const sheet = () => src.sheets[at];
const columns = () => Object.keys(sheet().heads ?? {});
const codes = (c = S().column, s = at) => (src.sheets[s].rows ?? []).filter((r) => r[c]);

// Every text of the whole workbook: a number can be used up in another sheet.
function learn(texts) { known = new Set(texts); forget(); }
// Codes that are numbers or were written by another program are not among the shared texts of the file.
// begins: what stands in front of the last number of the codes, by column: BM9900000010.
const begin = (t) => t.replace(/\D*\d+\D*$/, '');
function note(s) {
  const before = known.size;
  s.begins = new Set();
  for (const r of s.rows) for (const c of Object.keys(s.heads)) if (r[c]) { known.add(r[c]); s.begins.add(c + begin(r[c])); signs ||= /[^A-Za-z\d]/.test(r[c]); }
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
const form = (t) => t.length + '/' + /(\d*)([A-Za-z]{0,3})$/.exec(t).slice(1).map((x) => x.length).join('/');
// … and here by where there are letters and where digits, which is needed only when a sheet mixes two kinds.
const look = (t) => t.replace(/[A-Za-z]/g, 'a').replace(/\d/g, '0');
function plan(text, c = S().column, s = at) {
  const of = (kind) => {
    const mine = kind(text), key = [s, c, mine].join(' '), like = (t) => kind(t) === mine;
    if (!plans.has(key)) {
      const here = codes(c, s).map((r) => r[c]).filter((t) => t.length === text.length && like(t)), own = onePerGroup(here);
      if (!books.has(mine)) books.set(mine, book(text.length).filter(like));
      const others = books.get(mine);
      plans.set(key, own.length ? K.autoCuts(own, others, pairsOfLetters(here)) : K.autoCuts(others));
    }
    return plans.get(key);
  };
  const cuts = of(form);
  return K.tailOf(K.cutAt(text, cuts)).from > 1 ? cuts : of(look);
}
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
function auto(text, c, s) {
  const cuts = plan(text, c, s);
  return cuts.length && K.tailOf(K.cutAt(text, cuts)).number >= 0 ? cuts : K.autoCuts([text]);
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
  const tail = K.tailOf(parts), n = tail.number, one = (k) => /^[A-Za-z]$/.test(parts[k] ?? ''), mark = (k) => !!parts[k] && K.kindOf(parts[k]) === 'mark', apart = mark(n - 1), front = apart ? n - 2 : n - 1, back = mark(n + 1) ? n + 2 : n + 1;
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
function twin(text, c, o) {
  if (!o || !text) return null;
  const key = [at, c, o, text].join(' ');
  if (!twins.has(key)) {
    // Only on sheets that have this equipment: working out the cuts of 150 sheets takes seconds. What follows the stem has one number at most; it can stand right behind the digits of the stem.
    const stem = text.slice(0, endOf(text, auto(text, c), c)), begins = [stem.replace(/\D+$/, ''), begin(stem)].map((x) => c + x);
    const here = src.sheets[at].rows?.find((r) => r[c] === text); // its other cell, also when it is empty
    let there = here?.[o] ?? null;
    if (!here) for (const s of new Set([at, ...src.sheets.keys()])) if (begins.some((x) => src.sheets[s].begins?.has(x)) && (there = twinOn(s, text, c, o))) break;
    twins.set(key, there);
  }
  return twins.get(key);
}
function twinOn(s, text, c, o) {
  const rows = src.sheets[s].rows ?? [], same = rows.find((r) => r[c] === text);
  if (same) return same[o] ?? null;
  const byHand = !ratio(s, c, o), own = named(text, c, at, byHand), near = own && rows.find((r) => r[o] && r[c]?.startsWith(own.stem) && named(r[c], c, s, byHand)?.stem === own.stem), home = near && named(near[o], o, s, byHand), times = home && ratio(s, c, o, byHand);
  if (!times) return null;
  const number = String(Math.round(+own.number * times * 1e6) / 1e6), { parts, tail } = home;
  if (!/^\d+$/.test(number) || number.length > home.number.length) return null;
  const put = { [tail.number]: number.padStart(home.number.length, '0') };
  if (tail.type >= 0) put[tail.type] = own.type;
  if (tail.state >= 0 && own.state) put[tail.state] = own.state;
  return parts.map((t, i) => put[i] ?? t).join('');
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
const beside = (c, o) => (rowOf(c) ? now.row[o] ?? null : twin(whole(), c, o));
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
  const width = Math.min(9, zeros ? (now.was ?? parts[tail.number]).length || 2 : Math.max(...widths)), step = K.stepOf(here.filter((x) => x.like).map((x) => +x.t), width);
  const before = parts.slice(0, tail.from).join(''), stem = before.slice(0, before.length - now.lead), state = !!now.lead || (tail.state >= 0 && tail.state < tail.type);
  const only = tail.type >= 0 && byLetter() ? parts[tail.type] : '';
  if (taken.stem !== stem + '\n' + only) taken = { stem: stem + '\n' + only, used: K.usedNumbers([known], stem, kind, state, only) };
  const c = S().column, o = partner(c), list = S().list.map((x) => x[c] ?? twin(x[o] ?? x.text, o, c) ?? x.text ?? '');
  const used = new Map([...taken.used, ...K.usedNumbers([list], stem, kind, state, only)]);
  const most = Math.max(0, ...[...used].filter(([, type]) => type || tail.type < 0).map(([n]) => n)), limit = 10 ** Math.max(width, String(most).length) - 1; // 01 … 99, 100
  return { used, width, limit, step, next: K.nextNumber(used, limit, step), text: (n) => (zeros ? pad(n, width) : String(n)) };
}
function byLetter() {
  const key = at + S().column + ' by letter';
  if (!pairs.has(key)) {
    const seen = new Map();
    for (const { p, tail } of all()) if (tail.type >= 0 && p[tail.number]) { const e = p.slice(0, tail.from).join(''), own = seen.get(e) ?? seen.set(e, { letters: new Set(), numbers: new Set(), pairs: new Set() }).get(e); own.letters.add(p[tail.type]); own.numbers.add(+p[tail.number]); own.pairs.add(p[tail.type] + +p[tail.number]); }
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
  const k = view(now.text).seams[i - 1] ?? 0, n = now.text.length, mine = form(now.text), found = new Set();
  for (const t of known) if (t.length === n && K.isState(t[k]) && !found.has(t[k]) && form(t) === mine) found.add(t[k]);
  return [...found];
}

function choose(i, text) {
  const { parts, tail } = now;
  parts[i] = now.mine[i] = text;
  if (i === tail.number) { now.hand = true; return; }
  if (i === tail.state) now.made = parts.slice(0, i + 1).join('\n');
  if (i !== tail.type) { follow(i); now.hand = now.hand && !numbers().used.has(+parts[tail.number]); } // a number chosen by hand stays as long as it is free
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
  const text = whole(), c = S().column, o = partner(c), { heads } = sheet(), item = { col: c, [c]: text, cut: { [c]: lengths(now) }, heads: { [c]: heads[c] } }, there = beside(c, o);
  if (there) { item[o] = there; item.cut[o] = lengths(view(there, o)); item.heads[o] = heads[o]; }
  return item;
}
function addExcel() {
  A.finish();
  const text = whole();
  if (!text.trim() || listed(text)) return;
  A.forgetUndo();
  S().list.push(itemFor());
  now.hand = false;
  now.on = home();
  if (now.tail.type < 0) propose();
  A.tellList();
  draw();
}
// B or C: what is on the screen goes along. A code without a counterpart stays where it is.
let wish = '';
function turn(c) {
  A.finish();
  const from = S().column;
  if (c === from) return;
  const row = now && rowOf(from), there = now && beside(from, c), big = cutting && twin(cutting, from, c);
  if (now && !there) return say(`${c} 欄沒有對應的編號`);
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
  $('.body').innerHTML = `${bookBar()}<div class="strip"></div><p class="where" role="status"></p><div class="tray scroll"></div>
    <div class="foot three"><button class="btn" data-do="back">換一串</button><button class="btn" data-do="type">打字</button><button class="btn main" data-do="add"></button></div>`;
  drawPieces();
  drawTray(true);
}
function drawPieces(marked) {
  const [lead, rest] = now.fill && now.parts[now.on] && !marked ? now.fill(now.parts[now.on]) : ['', ''];
  strip(now.parts.map((text, i) => (i === now.on ? { text, lead, rest, glue: now.glue[i] } : { text, mark: isMark(i), glue: now.glue[i] })), now.on, marked);
  const text = now.parts.map((t, i) => (i === now.on ? lead + t + rest : t)).join('');
  drawAdd(text);
  $('.where').textContent = where(text);
}
function where(text) {
  const c = S().column, r = now.row?.[c] === text ? now.row : sheet().rows.find((x) => x[c] === text), usual = now.text.length;
  if (r) return `${nameOf(sheet())}　第 ${r.n} 列`;
  if (known.has(text)) { const s = src.sheets.find((x) => x.rows?.some((y) => y[c] === text)); return `${s ? nameOf(s) : '別張工作表'}已經有`; }
  if (text.length !== usual) return `${text.length} 碼，原本 ${usual} 碼`;
  const { type, number } = now.tail, taken = type >= 0 && number >= 0 && numbers().used.get(+now.parts[number]);
  return taken && !listed(text) ? `${now.parts[number]} 已經是 ${taken}` : '新編號';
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
  const { near, far } = choices(i), text = now.parts[i], kind = K.kindOf(now.was ?? text);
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

// 打字: the blue piece is typed. A shorter word is filled up with X, a shorter number with zeros, as in the piece before.
// V15 typed at the letter is the letter and the number (15V where the number comes first); only 15: the letter stays.
function typeNow(how) {
  const i = now.on, was = now.parts[i], digits = K.kindOf(was) === 'digits', filled = /X$/.test(was) || all().some(({ p }) => p.length === now.parts.length && /.XX$/.test(p[i]));
  now.was = was;
  now.fill = (t) => (digits ? ['0'.repeat(Math.max(0, was.length - t.length)), ''] : ['', filled ? 'X'.repeat(Math.max(0, was.length - t.length)) : '']);
  A.write('piece', {
    kind: digits ? 'digits' : 'text', max: digits ? Math.max(was.length + (i === now.tail.number), 2) : 40,
    get: () => now.parts[i],
    set: (t) => { now.parts[i] = t; delete now.page; },
    draw: (marked) => { drawPieces(marked); drawTray(false, marked ? '' : now.parts[i]); },
    done() {
      const t = now.parts[i].trim(), [lead, rest] = t ? now.fill(t) : ['', ''];
      delete now.was;
      delete now.fill;
      delete now.page;
      const place = now.tail.number, both = i !== now.tail.type || place < 0 ? null : ((digits ? /^(?<l>[A-Za-z]{1,3})(?<n>\d+)$/ : /^(?<l>[A-Za-z]{0,3})(?<n>\d+)$/).exec(t) ?? (place < i ? /^(?<n>\d+)(?<l>[A-Za-z]{1,3})$/.exec(t) : null))?.groups;
      if (both) { choose(i, both.l || was); now.parts[place] = numbers().text(+both.n); now.hand = true; }
      else if (t === was || (t === '' && i === now.tail.number)) now.parts[i] = was;
      else choose(i, lead + t + rest);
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
  add: () => addExcel(),
  copy: (b) => A.copy(lines()).then((ok) => A.tell(b, ok ? '已複製' : '沒有複製到')),
  export: (b) => A.saveFile('StrForge_Export.xlsx', workbook(inColumns())).then(() => A.tell(b, '已匯出'), () => A.tell(b, '沒有匯出')),
  nolist(b) { if (!A.takeBack(b)) changeList(() => []); },
};

function tap(e) {
  const b = e.target.closest('button'), d = b?.dataset;
  if (!b) return tapLine(e);
  if (d.do) return DO[d.do](b);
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
    signs = reading = false;
    learn(book.texts());
    sheets.filter((s) => s.rows).forEach(note);
    endCut();
    open = true;
    enter(found, again ? S().column : wish);
    if (!again) A.keepBook(file, () => src.book === book, (copy) => { source = copy; });
    // The other sheets follow in the background, for the filter.
    const wanted = columns();
    for (const s of sheets) { if (!s.rows) await read(book, s, wanted).catch(() => Object.assign(s, { rows: [], heads: {}, part: true })); if (src.book !== book) return; await new Promise((go) => setTimeout(go)); }
    if (query && $('.rows') && A.ready()) drawCodes();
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
  A.offerUndo($('[data-do=nolist]'), () => { S().list = before; A.tellList(); draw(); }, () => { if (S().view === 'list' && !S().list.length) draw(); });
}
// B or C for every entry that has both: other texts in the list of the app.
function flip(c) {
  A.forgetUndo();
  const others = S().list.filter((x) => x[c] && x.col !== c);
  others.forEach((x) => { x.col = c; });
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
  #strforge-excel .body { display: grid; grid-template: auto auto minmax(0, 1fr) auto / minmax(0, 1fr) minmax(0, 1fr); }
  #strforge-excel .body > :is(.rows, .tray, .lines, .list) { grid-area: 1 / 2 / 5 / 3; contain: size; border-top: 0; border-left: 1px solid var(--card-line); }
  #strforge-excel .body > .empty { grid-area: 2 / 1 / 5 / 3; }
  #strforge-excel .foot { grid-row: 4; align-self: end; border-top: 0; padding: 6px 12px; }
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
