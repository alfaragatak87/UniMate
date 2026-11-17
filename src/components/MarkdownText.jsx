import { Fragment } from 'react';
import { INLINE_PATTERN, SAFE_LINK, matchInlineMath, parseBlocks } from './markdownBlocks';
import MathExpression from './MathExpression';
import './MarkdownText.css';

/*
 * Renderer Markdown ringan untuk jawaban AI. Hanya menghasilkan elemen React (tanpa innerHTML),
 * jadi teks dari model tidak pernah dieksekusi sebagai HTML. Tautan dibatasi http/https/mailto.
 * Dukungan: paragraf, judul, daftar, kutipan, blok kode, **tebal**, *miring*, `kode`, [teks](url),
 * dan rumus LaTeX ($...$, \(...\), $$...$$, \[...\]) yang digambar KaTeX lewat MathExpression.
 */
function renderInline(text, keyPrefix = 'i') {
  return text.split(INLINE_PATTERN).map((part, index) => {
    const key = `${keyPrefix}-${index}`;
    if (part.length === 0) return null;
    const tex = matchInlineMath(part);
    if (tex !== null) return <MathExpression key={key} tex={tex} />;
    if (part.startsWith('**') && part.endsWith('**') && part.length > 4) {
      return <strong key={key}>{part.slice(2, -2)}</strong>;
    }
    if (part.startsWith('`') && part.endsWith('`') && part.length > 2) {
      return <code key={key} className="md-inline-code">{part.slice(1, -1)}</code>;
    }
    if (part.startsWith('*') && part.endsWith('*') && part.length > 2) {
      return <em key={key}>{part.slice(1, -1)}</em>;
    }
    const link = /^\[([^\]]+)\]\(([^)\s]+)\)$/u.exec(part);
    if (link) {
      return SAFE_LINK.test(link[2])
        ? <a key={key} href={link[2]} target="_blank" rel="noopener noreferrer">{link[1]}</a>
        : <Fragment key={key}>{link[1]}</Fragment>;
    }
    return <Fragment key={key}>{part}</Fragment>;
  });
}

function renderLines(lines, keyPrefix) {
  return lines.flatMap((line, index) => (
    index === 0
      ? renderInline(line, `${keyPrefix}-${index}`)
      : [<br key={`${keyPrefix}-br-${index}`} />, ...renderInline(line, `${keyPrefix}-${index}`)]
  ));
}

function renderBlock(block, index) {
  const key = `b-${index}`;
  switch (block.type) {
    case 'code':
      return <pre key={key} className="md-code-block"><code>{block.text}</code></pre>;
    case 'math':
      return <MathExpression key={key} tex={block.text} display />;
    case 'heading': {
      const Tag = `h${Math.min(block.level + 2, 6)}`;
      return <Tag key={key} className="md-heading">{renderInline(block.text, key)}</Tag>;
    }
    case 'ul':
      return <ul key={key}>{block.items.map((item, i) => <li key={`${key}-${i}`}>{renderInline(item, `${key}-${i}`)}</li>)}</ul>;
    case 'ol':
      return <ol key={key}>{block.items.map((item, i) => <li key={`${key}-${i}`}>{renderInline(item, `${key}-${i}`)}</li>)}</ol>;
    case 'quote':
      return <blockquote key={key}>{renderLines(block.lines, key)}</blockquote>;
    default:
      return <p key={key}>{renderLines(block.lines, key)}</p>;
  }
}

export default function MarkdownText({ text, className = '' }) {
  if (typeof text !== 'string' || text.length === 0) return null;
  return <div className={`md-text ${className}`.trim()}>{parseBlocks(text).map(renderBlock)}</div>;
}
