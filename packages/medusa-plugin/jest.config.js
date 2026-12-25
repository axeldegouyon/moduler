/**
 * Unit tests run without services; integration tests need PostgreSQL. HTTP tests run
 * a whole store on the built plugin, so run `npm run build` first.
 */
const kinds = {
  unit: ["**/__tests__/**/*.unit.spec.ts"],
  integration: ["**/__tests__/**/*.integration.spec.ts"],
  http: ["**/integration-tests/http/*.http.spec.ts"],
};

module.exports = {
  preset: "@medusajs/test-utils",
  transform: {
    "^.+\\.[jt]s$": [
      "@swc/jest",
      {
        jsc: {
          parser: { syntax: "typescript", decorators: true },
          transform: { legacyDecorator: true, decoratorMetadata: true },
          target: "es2021",
        },
      },
    ],
  },
  // A whole store takes about a minute to load from a slow disk, such as a Windows drive under WSL.
  testTimeout: 180_000,
  testMatch: kinds[process.env.TEST_TYPE] ?? Object.values(kinds).flat(),
  modulePathIgnorePatterns: ["<rootDir>/\\.medusa/"],
  collectCoverageFrom: [
    "src/**/*.ts",
    "!src/admin/**",
    "!src/**/__tests__/**",
    "!src/**/migrations/**",
  ],
};
