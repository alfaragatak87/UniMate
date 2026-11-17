/*
 * Parser blok Markdown ringan (tanpa DOM) yang dipakai MarkdownText.jsx.
 * Dipisah dari JSX agar bisa diuji langsung dengan node:test.
 */
export const SAFE_LINK = /^(https?:\/\/|mailto:)/iu;
/*
 * Rumus sebaris: $...$ (tanpa spasi tepat di dalam tanda, dan tidak diikuti angka sehingga "Rp5 dan $10" tetap teks)
 * atau \(...\). Diletakkan paling depan agar tanda * di dalam rumus tidak terbaca sebagai huruf miring.
 */
export const INLINE_PATTERN = /(\$(?![\s$])[^$\n]+?(?<![\s\\$])\$(?!\d)|\\\([^\n]+?\\\)|\*\*[^*\n]+\*\*|`[^`\n]+`|\*[^*\s][^*\n]*\*|\[[^\]\n]+\]\([^)\s]+\))/u;

const INLINE_MATH_DOLLAR = /^\$(?![\s$])([^$\n]+?)(?<![\s\\$])\$$/u;
const INLINE_MATH_PAREN = /^\\\(([^\n]+?)\\\)$/u;

// Mengembalikan teks LaTeX bila potongan inline adalah rumus, selain itu null.
export function matchInlineMath(part) {
  const match = INLINE_MATH_DOLLAR.exec(part) ?? INLINE_MATH_PAREN.exec(part);
  return match ? match[1].trim() : null;
}

// Pasangan pembuka dan penutup blok rumus; penutup harus ada, bila tidak teks dianggap paragraf biasa.
const MATH_BLOCK_DELIMITERS = Object.freeze([
  Object.freeze({ open: '$$', close: '$$' }),
  Object.freeze({ open: '\\[', close: '\\]' }),
]);

function readMathBlock(lines, startIndex) {
  const first = lines[startIndex].trim();
  const delimiters = MATH_BLOCK_DELIMITERS.find(pair => first.startsWith(pair.open));
  if (!delimiters) return null;

  const afterOpen = first.slice(delimiters.open.length);
  const sameLineEnd = afterOpen.indexOf(delimiters.close);
  if (sameLineEnd !== -1) {
    return { text: afterOpen.slice(0, sameLineEnd).trim(), nextIndex: startIndex + 1 };
  }

  const body = [afterOpen];
  for (let index = startIndex + 1; index < lines.length; index += 1) {
    const closeAt = lines[index].indexOf(delimiters.close);
    if (closeAt !== -1) {
      body.push(lines[index].slice(0, closeAt));
      return { text: body.join('\n').trim(), nextIndex: index + 1 };
    }
    body.push(lines[index]);
  }
  return null;
}

const HEADING = /^(#{1,4})\s+(.*)$/u;
const BULLET = /^\s*[-*+]\s+(.*)$/u;
const ORDERED = /^\s*\d+[.)]\s+(.*)$/u;
const QUOTE = /^>\s?(.*)$/u;
const FENCE = /^```/u;

export function parseBlocks(source) {
  const lines = String(source).replace(/\r\n?/gu, '\n').split('\n');
  const blocks = [];
  let index = 0;

  while (index < lines.length) {
    const line = lines[index];
    if (line.trim() === '') { index += 1; continue; }

    if (FENCE.test(line)) {
      const body = [];
      index += 1;
      while (index < lines.length && !FENCE.test(lines[index])) { body.push(lines[index]); index += 1; }
      index += 1;
      blocks.push({ type: 'code', text: body.join('\n') });
      continue;
    }
    const math = readMathBlock(lines, index);
    if (math) {
      if (math.text.length > 0) blocks.push({ type: 'math', text: math.text });
      index = math.nextIndex;
      continue;
    }
    const heading = HEADING.exec(line);
    if (heading) { blocks.push({ type: 'heading', level: heading[1].length, text: heading[2] }); index += 1; continue; }

    const listMatcher = BULLET.test(line) ? BULLET : ORDERED.test(line) ? ORDERED : null;
    if (listMatcher) {
      const items = [];
      while (index < lines.length && listMatcher.test(lines[index])) {
        items.push(listMatcher.exec(lines[index])[1]);
        index += 1;
      }
      blocks.push({ type: listMatcher === ORDERED ? 'ol' : 'ul', items });
      continue;
    }
    if (QUOTE.test(line)) {
      const quoted = [];
      while (index < lines.length && QUOTE.test(lines[index])) { quoted.push(QUOTE.exec(lines[index])[1]); index += 1; }
      blocks.push({ type: 'quote', lines: quoted });
      continue;
    }
    const paragraph = [];
    while (
      index < lines.length
      && lines[index].trim() !== ''
      && !FENCE.test(lines[index])
      && readMathBlock(lines, index) === null
      && !HEADING.test(lines[index])
      && !BULLET.test(lines[index])
      && !ORDERED.test(lines[index])
      && !QUOTE.test(lines[index])
    ) { paragraph.push(lines[index]); index += 1; }
    blocks.push({ type: 'p', lines: paragraph });
  }
  return blocks;
}
