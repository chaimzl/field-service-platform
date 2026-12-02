/**
 * Enforces the project rule that every comment is written twice: in English, for AI tools and for
 * searching by the terms of docs/HANDOVER.md, and in Hebrew, for the people who maintain the code.
 * Run by `npm run lint`. Exits with an error and lists every comment that has no Hebrew.
 *
 * עברית: אוכף את כלל הפרויקט שכל הערה נכתבת פעמיים: באנגלית, עבור כלי AI ועבור חיפוש לפי המונחים
 * שב-docs/HANDOVER.md, ובעברית, עבור האנשים שמתחזקים את הקוד. מופעל על ידי npm run lint,
 * ונכשל עם רשימה של כל הערה שאין בה עברית.
 */
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { extname, join, relative } from 'node:path';
import { findCommentBlocks } from './comment-blocks.mjs';

/**
 * Hand-written code. Generated code and tool boilerplate are not checked.
 * עברית: קוד שנכתב ביד. קוד מיוצר וקובצי תצורה של כלים אינם נבדקים.
 */
const ROOTS = ['apps', 'libs', 'tools', 'eslint.config.mjs', 'orval.config.ts'];
const EXTENSIONS = new Set(['ts', 'mts', 'mjs', 'html', 'css']);
const SKIPPED_FOLDERS = new Set(['node_modules', 'dist', 'generated', '.angular', 'test-output']);
const SKIPPED_FILES = new Set(['test-setup.ts', 'vite.config.mts']);
/**
 * Config files of each project; only our own Playwright config carries comments worth translating.
 * עברית: קובצי התצורה של כל פרויקט; רק תצורת ה-Playwright שלנו מכילה הערות שכדאי לתרגם.
 */
const SKIPPED_PROJECT_CONFIGS = /^(?!playwright\.config).*\.config\.m?[jt]s$/;

/**
 * Comments that are instructions to a tool, not explanations for a reader.
 * עברית: הערות שהן הוראות לכלי ולא הסבר לקורא.
 */
const TOOL_DIRECTIVE = /^\s*[/*!]*\s*(eslint-|prettier-|@ts-|istanbul |<reference |@type |@typedef |@param |@returns )/;

/**
 * The Hebrew part is recognised by its marker ("עברית:"), or by the one-line form "English · עברית".
 * Looking for any Hebrew letter is not enough: an English comment may quote a Hebrew example.
 *
 * עברית: החלק העברי מזוהה לפי הסימון שלו, או לפי הצורה החד-שורתית (אנגלית, נקודה אמצעית, עברית).
 * חיפוש של אות עברית כלשהי אינו מספיק, כי הערה באנגלית עשויה לצטט דוגמה בעברית.
 */
const HEBREW_PART = /עברית:|·\s*[א-ת]/;
const LATIN_LETTER = /[A-Za-z]/;

function sourceFiles(path, isRoot = true) {
  if (statSync(path).isFile()) return [path];

  return readdirSync(path, { withFileTypes: true }).flatMap((entry) => {
    const child = join(path, entry.name);
    if (entry.isDirectory()) return SKIPPED_FOLDERS.has(entry.name) ? [] : sourceFiles(child, false);

    const checked =
      EXTENSIONS.has(extname(entry.name).slice(1)) &&
      !SKIPPED_FILES.has(entry.name) &&
      (isRoot || !SKIPPED_PROJECT_CONFIGS.test(entry.name) || path.startsWith('tools'));
    return checked ? [child] : [];
  });
}

/**
 * A comment needs Hebrew when it says something in words and is not a tool directive.
 * עברית: הערה צריכה חלק בעברית כשהיא אומרת משהו במילים ואינה הוראה לכלי.
 */
function needsHebrew(text) {
  const explanation = text
    .split('\n')
    .filter((line) => !TOOL_DIRECTIVE.test(line))
    .join('\n');
  return LATIN_LETTER.test(explanation) && !HEBREW_PART.test(explanation);
}

const missing = [];
let total = 0;

for (const file of ROOTS.flatMap((root) => sourceFiles(root))) {
  const source = readFileSync(file, 'utf8');
  for (const block of findCommentBlocks(source, extname(file).slice(1))) {
    total++;
    if (needsHebrew(block.text)) {
      const line = source.slice(0, block.start).split('\n').length;
      missing.push(`${relative('.', file).replaceAll('\\', '/')}:${line}  ${block.text.trim().split('\n')[0].slice(0, 70)}`);
    }
  }
}

if (missing.length > 0) {
  console.error(`${missing.length} of ${total} comments have no Hebrew explanation:\n`);
  console.error(missing.join('\n'));
  console.error('\nEvery comment needs an English part and a Hebrew part. See docs/HANDOVER.md, "Comments".');
  process.exit(1);
}

console.log(`Comments: all ${total} have an English and a Hebrew part.`);
