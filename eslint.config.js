import ts from "typescript-eslint";
import jsdoc from "eslint-plugin-jsdoc";
export default [
  {
    ignores: [
      ".local-docs/**",
      "reports/**",
      "**/*.js",
      "**/*.mjs",
      "dist/**",
      "coverage/**",
      "playwright-report/**",
      "test-results/**",
    ],
  },
  ...ts.configs.strictTypeChecked,
  {
    files: ["**/*.ts"],
    languageOptions: {
      parserOptions: {
        projectService: true,
        tsconfigRootDir: import.meta.dirname,
      },
    },
    rules: {
      eqeqeq: "error",
      "@typescript-eslint/consistent-type-imports": "error",
    },
  },
  {
    files: ["src/**/*.ts", "server/**/*.ts"],
    plugins: { jsdoc },
    rules: {
      complexity: ["error", 8],
      "max-depth": ["error", 3],
      "max-params": ["error", 3],
      "max-lines": [
        "error",
        { max: 200, skipBlankLines: true, skipComments: true },
      ],
      "max-lines-per-function": [
        "error",
        { max: 60, skipBlankLines: true, skipComments: true },
      ],
      "jsdoc/require-jsdoc": ["error", { publicOnly: true }],
      "@typescript-eslint/explicit-module-boundary-types": "error",
    },
  },
];
