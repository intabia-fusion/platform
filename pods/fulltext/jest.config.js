module.exports = {
  preset: 'ts-jest',
  testEnvironment: 'node',
  testMatch: ['**/?(*.)+(spec|test).[jt]s?(x)'],
  testPathIgnorePatterns: ['/node_modules/', '\\.bench\\.[jt]sx?$'],
  roots: ['./src'],
  coverageReporters: ['text-summary', 'html'],
  transform: {
    '^.+\\.tsx?$': 'ts-jest',
    '\\.js$': '<rootDir>/../../common/scripts/jest.esbuild-transform.cjs'
  },
  transformIgnorePatterns: ['/node_modules/(?!(?:.*/)?@platformatic/(?:kafka|wasm-utils|dynamic-buffer)/)']
}
