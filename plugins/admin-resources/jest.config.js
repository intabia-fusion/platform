module.exports = {
  preset: 'ts-jest',
  testEnvironment: 'node',
  moduleNameMapper: { '^csv-parse/browser/esm/sync$': 'csv-parse/sync' },
  testMatch: ['**/?(*.)+(spec|test).[jt]s?(x)']
}
