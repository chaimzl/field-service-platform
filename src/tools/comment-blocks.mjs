/**
 * Finds the comments in a source file. Used by check-comments.mjs.
 *
 * A "block" is one comment as a reader sees it: a slash-star comment, an HTML comment,
 * or a run of consecutive double-slash lines.
 *
 * עברית: מאתר את ההערות בקובץ מקור, לשימוש הבדיקה check-comments.mjs.
 * "בלוק" הוא הערה אחת כפי שהקורא רואה אותה: הערת slash-star, הערת HTML, או רצף שורות של double-slash.
 */

/** @typedef {{ kind: 'block' | 'line' | 'html', start: number, end: number, text: string }} CommentBlock */

/**
 * Returns the comment blocks of a file, in order.
 * `start` and `end` are character offsets of the whole comment, delimiters included.
 *
 * עברית: מחזיר את בלוקי ההערות בקובץ לפי הסדר. start ו-end הם מיקומי התווים של ההערה כולה, כולל הסימנים התוחמים.
 *
 * @param {string} source
 * @param {string} extension file extension without the dot
 * @returns {CommentBlock[]}
 */
export function findCommentBlocks(source, extension) {
  if (extension === 'html') return htmlComments(source, 0, source.length);
  if (extension === 'css') return cssComments(source);
  return mergeLineComments(scriptComments(source), source);
}

function htmlComments(source, from, to) {
  const blocks = [];
  let position = from;
  while (position < to) {
    const start = source.indexOf('<!--', position);
    if (start === -1 || start >= to) break;
    const close = source.indexOf('-->', start);
    if (close === -1) break;
    blocks.push({ kind: 'html', start, end: close + 3, text: source.slice(start + 4, close) });
    position = close + 3;
  }
  return blocks;
}

/**
 * CSS has only slash-star comments. Strings are skipped, because a path in an "@source" rule
 * (a folder glob with stars and slashes) contains the same characters as a comment.
 *
 * עברית: ב-CSS יש רק הערות slash-star. מחרוזות מדולגות, כי נתיב כמו זה שב-@source מכיל את אותם תווים של הערה.
 */
function cssComments(source) {
  const blocks = [];
  let index = 0;

  while (index < source.length) {
    const char = source[index];

    if (char === '/' && source[index + 1] === '*') {
      const close = source.indexOf('*/', index + 2);
      const end = close === -1 ? source.length : close + 2;
      blocks.push({ kind: 'block', start: index, end, text: source.slice(index + 2, end - 2) });
      index = end;
    } else if (char === "'" || char === '"') {
      index = endOfString(source, index, char);
    } else {
      index++;
    }
  }
  return blocks;
}

/**
 * Walks through TypeScript or JavaScript one character at a time, so that comment markers inside
 * strings (a URL, a glob such as "src/**") are not mistaken for comments.
 * HTML comments inside template strings are reported too, because Angular templates live there.
 *
 * עברית: עובר על קוד TypeScript או JavaScript תו אחר תו, כדי שסימני הערה בתוך מחרוזות (כתובת URL, תבנית glob)
 * לא ייחשבו בטעות להערות. הערות HTML בתוך template strings מדווחות גם הן, כי שם נמצאות תבניות Angular.
 */
function scriptComments(source) {
  const blocks = [];
  let index = 0;

  while (index < source.length) {
    const char = source[index];
    const next = source[index + 1];

    if (char === '/' && next === '/') {
      const end = endOfLine(source, index);
      blocks.push({ kind: 'line', start: index, end, text: source.slice(index + 2, end) });
      index = end;
    } else if (char === '/' && next === '*') {
      const close = source.indexOf('*/', index + 2);
      const end = close === -1 ? source.length : close + 2;
      blocks.push({ kind: 'block', start: index, end, text: source.slice(index + 2, end - 2) });
      index = end;
    } else if (char === "'" || char === '"') {
      index = endOfString(source, index, char);
    } else if (char === '`') {
      const end = endOfString(source, index, '`');
      blocks.push(...htmlComments(source, index, end));
      index = end;
    } else {
      index++;
    }
  }
  return blocks;
}

function endOfLine(source, from) {
  const newline = source.indexOf('\n', from);
  return newline === -1 ? source.length : newline;
}

/**
 * The offset just after the closing quote of the string that opens at `from`.
 * עברית: המיקום שמיד אחרי המירכאות הסוגרות של המחרוזת שנפתחת ב-from.
 */
function endOfString(source, from, quote) {
  let index = from + 1;
  while (index < source.length && source[index] !== quote) {
    index += source[index] === '\\' ? 2 : 1;
  }
  return index + 1;
}

/**
 * Joins double-slash comments on consecutive lines into one block, so that a Hebrew line
 * written under an English line counts as the same comment.
 *
 * עברית: מאחד הערות double-slash בשורות עוקבות לבלוק אחד, כך ששורה בעברית שנכתבה מתחת לשורה באנגלית
 * נחשבת לאותה הערה.
 */
function mergeLineComments(blocks, source) {
  const merged = [];
  for (const block of blocks) {
    const previous = merged.at(-1);
    const onlyWhitespaceBetween = previous && /^\s*$/.test(source.slice(previous.end, block.start));
    const isNextLine = previous && source.slice(previous.end, block.start).split('\n').length === 2;

    if (block.kind === 'line' && previous?.kind === 'line' && onlyWhitespaceBetween && isNextLine) {
      previous.end = block.end;
      previous.text += '\n' + block.text;
    } else {
      merged.push({ ...block });
    }
  }
  return merged;
}
