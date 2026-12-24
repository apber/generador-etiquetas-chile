// Back of a label without a nutrition table (24-12-2026): infusions and spices (RSA art. 115 b ii) and products that have no
// data yet. Two columns instead of the empty place of the table: on the left the texts and the dates; on the right the
// signature and the social block, bigger. With a barcode, the right column is the signature and the code, as in the
// other labels, and the social block goes beside the dates.
//
// The letter is as big as it fits: the sizes of the left column depend on --k, and layout.js tries NO_TABLE_SCALES from the
// biggest one until the back measures the minimum. If not even today's size (1) fits, the label grows, and the variants of
// back.js, which go after this one, are used if the panel at full width is shorter.

import { BACK } from './geometry.js';
import { bindWords } from './html.js';
import { allergenLines, barcodeBlock, fechas, hasBarcode, ingredientLines, packerLines, px, redesColumn, signature } from './back.js';

/** Letter sizes to try, as times the one of the other labels: 1.5, 1.48 … 1. */
export const NO_TABLE_SCALES = Array.from({ length: 26 }, (_, i) => (150 - 2 * i) / 100);

const MIN_GAP = 3;       // between the texts and the dates
const HEAD_ROOM = 2.5;   // empty space over the bird of the signature that is not needed here
/** A measure of the left column, at the size being tried (up to max times). */
const sized = (max = NO_TABLE_SCALES[0]) => (v) => `calc(${v}px * min(var(--k), ${max}))`;
const size = sized();

/** The texts, in reading order. No line ends in a short word and a scientific name (in italics) is not split in two. */
function texts(c) {
  const name = `<div style="font-family: Montserrat, sans-serif; font-weight: 800; font-size: ${size(8.5)}; letter-spacing: 0.4px; line-height: 1.1; color: ${c.ring}">${c.name}</div>`;
  const ingredients = ingredientLines(c).join('<br>').replace(/\(?<i>.*?<\/i>[^\s<]*/g, (m) => `<span style="white-space: nowrap">${m}</span>`);
  const paragraphs = [ingredients, allergenLines(c).join('<br>'), ...c.extra, c.storage, packerLines(c).join('<br>')].filter(Boolean);
  return bindWords(name + paragraphs.map((t) => `<div style="margin-top: ${size(2.6)}">${t}</div>`).join(''));
}

/** A column of blocks. layout.js gives it the whole height of the back; the free space goes between the blocks. */
const column = (key, style, blocks) => `<div class="reg" data-key="${key}" data-fill="1" style="display: flex; flex-direction: column; ${style}">`
  + `${blocks.map((b, i) => `<div class="blk" style="margin-top: ${i ? MIN_GAP : 0}px">${b}</div>`).join('')}</div>`;

/** HTML of the variant (see backVariantHtml in back.js for the coordinates, edge and inset). */
export function noTableVariantHtml(c, edge, inset) {
  const x = edge === 'straight' ? BACK.textX - BACK.shift + inset : BACK.textX;   // with the step, all the texts at the margin under it
  const redes = (k, qrSize) => (c.handles.length || c.qr
    ? `<div style="display: flex; align-items: center; gap: ${px(5, k)}px; font-family: 'Roboto Condensed', Arial, sans-serif; color: #2B1A10">${redesColumn(c, k, c.qrAt(qrSize))}</div>` : '');
  let bottom, right;
  if (hasBarcode(c)) {
    const code = barcodeBlock(c);
    bottom = `<div style="display: flex; justify-content: space-between; align-items: flex-start; gap: 8px">${fechas({ size: sized(1.2), colWidth: 62, room: 19, gap: 7 })}${redes(1.05, 37)}</div>`;
    right = column('right', 'flex: none; margin-left: 2px', [`<div style="margin-top: ${-HEAD_ROOM}px; width: ${px(code.w)}px">${signature(c)}<div style="height: 1px"></div>${code.html}</div>`]);
  } else {
    bottom = fechas({ size: sized(1.25), colWidth: 88, room: 21, gap: 10 });
    right = column('right', 'flex: none; align-items: center; justify-content: space-evenly; padding: 0 4px 0 8px; border-left: 0.75px solid #B9A78E',
      [`<div style="margin-top: ${px(-HEAD_ROOM, 1.7)}px">${signature(c, 1.7)}</div>`, redes(1.12, 47)].filter(Boolean));
  }
  const left = column('left', `flex: 1 1 0; min-width: 0; justify-content: space-between; font-family: 'Roboto Condensed', Arial, sans-serif; font-size: ${size(6.2)}; line-height: 1.19; color: #2B1A10`,
    [texts(c), bottom]);
  return `<div class="rev" data-variant="no-table" data-scales="${NO_TABLE_SCALES}" style="position: relative; width: ${BACK.width}px; height: ${px(BACK.cut + 64)}px">`
    + `<div style="position: absolute; left: ${px(x)}px; top: 5px; width: ${px(BACK.contentRight - x)}px; display: flex; align-items: flex-start; gap: 7px">${left}${right}</div></div>`;
}
