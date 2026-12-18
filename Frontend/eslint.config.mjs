import daStyle from 'eslint-config-dicodingacademy';

export default [
  {
    files: ['src/**/*.{js,jsx}'],
    rules: {
      ...daStyle.rules,
    },
    languageOptions: {
      ecmaVersion: 'latest',
      sourceType: 'module',
      parserOptions: {
        ecmaFeatures: {
          jsx: true,
        },
      },
    },
  },
];
