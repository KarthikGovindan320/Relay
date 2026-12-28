# Code quality

Run npm run check. tsconfig.json and tsconfig.server.json require strict indexing and optional properties. eslint.config.js bounds source complexity at eight, nesting at three and parameters at three. Knip checks reachability. tests/quality.test.ts guards the domain boundary. Keep I/O, identity and time in adapters.
