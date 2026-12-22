import tseslint from 'typescript-eslint';

export default tseslint.config(
  { ignores: ['**/dist/', '**/node_modules/', '.data/', 'conversacion/'] },
  ...tseslint.configs.recommended,
  {
    files: ['**/*.{ts,tsx}'],
    languageOptions: { parserOptions: { project: ['apps/api/tsconfig.json', 'apps/web/tsconfig.json'], tsconfigRootDir: import.meta.dirname } },
    rules: {
      '@typescript-eslint/no-floating-promises': 'error',
      '@typescript-eslint/no-explicit-any': 'off', // Las filas de pg se validan con Zod al salir.
      'no-eval': 'error',
      'no-restricted-syntax': ['error', {
        selector: "JSXAttribute[name.name='dangerouslySetInnerHTML']", message: 'Riesgo de XSS: React ya escapa el texto.',
      }],
    },
  },
  {
    // La ruta pública (Sprint 3) no puede tocar módulos con sesión.
    files: ['apps/api/src/public/**'],
    rules: { 'no-restricted-imports': ['error', { patterns: ['**/modules/*'] }] },
  },
  { files: ['**/test/**'], rules: { '@typescript-eslint/no-floating-promises': 'off' } },
);
