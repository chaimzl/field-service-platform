/**
 * Orval writes the REST services and the models into two libraries and links them with a
 * relative path. Libraries must import each other through their public alias, so this
 * script (run by Orval after generation) replaces the relative path with the alias.
 *
 * עברית: Orval כותב את שירותי ה-REST ואת המודלים לשתי ספריות ומקשר ביניהן בנתיב יחסי.
 * ספריות חייבות לייבא זו מזו דרך ה-alias הציבורי שלהן, ולכן הסקריפט הזה
 * (ש-Orval מריץ אחרי הייצור) מחליף את הנתיב היחסי ב-alias.
 */
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const servicesDir = 'libs/shared/data-access-api/src/generated';
const relativeModelsImport = /from '(\.\.\/)+api-models\/src\/generated'/g;
const aliasImport = "from '@field-service/shared/api-models'";

for (const entry of readdirSync(servicesDir, { recursive: true })) {
  if (!entry.endsWith('.ts')) continue;

  const file = join(servicesDir, entry);
  const source = readFileSync(file, 'utf8');
  const fixed = source.replace(relativeModelsImport, aliasImport);
  if (fixed !== source) writeFileSync(file, fixed);
}
