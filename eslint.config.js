import firebaseRulesPlugin from '@firebase/eslint-plugin-security-rules';

export default [
  {
    ignores: ['dist/**/*', 'node_modules/**/*', 'deliverables/**/*'],
  },
  firebaseRulesPlugin.configs['flat/recommended'],
];
