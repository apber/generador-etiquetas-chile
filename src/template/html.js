// Small HTML helpers for the template.

export const esc = (s) => String(s ?? '')
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/** Short words that do not stay at the end of a line, apart from the one they go with. */
export const SHORT_WORDS = ['de', 'del', 'con', 'sin', 'y', 'e', 'o', 'u', 'en', 'a', 'al', 'la', 'el', 'las', 'los', 'para', 'por'];
const SHORT_WORD = new RegExp(`(?<=^|[\\s(>])(${SHORT_WORDS.join('|')}) (?=\\S)`, 'gi');
const NUMBER = /(?<=\p{L}) (?=\d)|(?<=\d) (?=(?:g|kg|mg|ml|l|cc|cm)\b)/gu;   // «casa 10», «5 g»
/** Joins with hard spaces the words that a line end does not separate (text or HTML: the tags of the template have no such words). */
export const bindWords = (html) => html.replace(SHORT_WORD, '$1\u00a0').replace(NUMBER, '\u00a0');

/** An icon given as inline SVG markup or as an image address, drawn at `size` px. */
export function icon(src, size = 8, inline = false) {
  const extra = inline ? '; display: inline-block; vertical-align: -1.3px' : '';
  const box = `width: ${size}px; height: ${size}px`;
  if (!src) return `<span style="flex: none; display: inline-block; ${box}${inline ? '; vertical-align: -1.3px' : ''}"></span>`;
  if (src.trim().startsWith('<svg')) {
    const own = size === 8 ? '' : `; ${box}`;   // at 8 px, the width and height of the SVG itself
    return src.trim().replace(/^<svg\b([^>]*?)(\sstyle="[^"]*")?([^>]*)>/, (m, a, st, b) => `<svg${a}${b} style="flex: none${extra}${own}">`);
  }
  return `<img src="${esc(src)}" alt="" style="flex: none${extra}; ${box}">`;
}
