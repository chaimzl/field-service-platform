import nx from '@nx/eslint-plugin';

/**
 * Architecture rules, enforced by lint.
 *
 * scope: who owns the code
 *   shared      - used by both apps, depends on nothing app-specific
 *   dispatcher  - dispatcher app only
 *   technician  - technician app only
 *   tools       - development tools (the mock server)
 *
 * type: what kind of code it is, from the top layer down
 *   app -> feature -> ui / data-access -> util -> model
 *   A library may only depend on layers below it.
 *   e2e projects stand outside the app and use utilities only.
 *
 * עברית: כללי הארכיטקטורה, נאכפים על ידי lint.
 * scope - מי הבעלים של הקוד: shared (משותף לשתי האפליקציות), dispatcher (סדרן בלבד),
 * technician (טכנאי בלבד), tools (כלי פיתוח, שרת הדמה).
 * type - סוג הקוד, מהשכבה העליונה למטה: app -> feature -> ui / data-access -> util -> model.
 * ספרייה רשאית להיות תלויה רק בשכבות שמתחתיה. פרויקטי e2e עומדים מחוץ לאפליקציה ומשתמשים ב-util בלבד.
 */
export default [
  ...nx.configs['flat/base'],
  ...nx.configs['flat/typescript'],
  ...nx.configs['flat/javascript'],
  {
      "ignores": [
        "**/dist",
        "**/generated",
        "**/vite.config.*.timestamp*",
        "**/vitest.config.*.timestamp*"
      ]
  },
  {
    files: ['**/*.ts', '**/*.tsx', '**/*.js', '**/*.jsx'],
    rules: {
      '@nx/enforce-module-boundaries': [
        'error',
        {
          enforceBuildableLibDependency: true,
          allow: ['^.*/eslint(\\.base)?\\.config\\.[cm]?[jt]s$'],
          depConstraints: [
            { sourceTag: 'scope:shared', onlyDependOnLibsWithTags: ['scope:shared'] },
            { sourceTag: 'scope:dispatcher', onlyDependOnLibsWithTags: ['scope:dispatcher', 'scope:shared'] },
            { sourceTag: 'scope:technician', onlyDependOnLibsWithTags: ['scope:technician', 'scope:shared'] },
            { sourceTag: 'scope:tools', onlyDependOnLibsWithTags: ['scope:shared'] },

            {
              sourceTag: 'type:app',
              onlyDependOnLibsWithTags: ['type:feature', 'type:ui', 'type:data-access', 'type:util', 'type:model'],
            },
            {
              sourceTag: 'type:feature',
              onlyDependOnLibsWithTags: ['type:ui', 'type:data-access', 'type:util', 'type:model'],
            },
            { sourceTag: 'type:ui', onlyDependOnLibsWithTags: ['type:ui', 'type:util', 'type:model'] },
            { sourceTag: 'type:data-access', onlyDependOnLibsWithTags: ['type:data-access', 'type:util', 'type:model'] },
            { sourceTag: 'type:util', onlyDependOnLibsWithTags: ['type:util', 'type:model'] },
            { sourceTag: 'type:model', onlyDependOnLibsWithTags: ['type:model'] },
            // End-to-end tests drive the app from outside; they share only test helpers and API types.
            // עברית: בדיקות קצה-לקצה מפעילות את האפליקציה מבחוץ; הן חולקות רק עזרי בדיקה וטיפוסי API.
            { sourceTag: 'type:e2e', onlyDependOnLibsWithTags: ['type:util', 'type:model'] },
          ],
        },
      ],
      // A leading underscore marks a parameter or variable that is unused on purpose.
      // עברית: קו תחתון בתחילת השם מסמן פרמטר או משתנה שאינו בשימוש בכוונה.
      '@typescript-eslint/no-unused-vars': [
        'warn',
        { argsIgnorePattern: '^_', varsIgnorePattern: '^_', ignoreRestSiblings: true },
      ],
    },
  },
];
