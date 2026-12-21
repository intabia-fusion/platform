module.exports = {
  preset: 'ts-jest',
  testEnvironment: 'node',
  testMatch: ['**/?(*.)+(spec|test).[jt]s?(x)'],
  roots: ['./src'],
  collectCoverage: true,
  coverageReporters: ['text-summary', 'html', 'lcov'],
  coverageDirectory: 'coverage',
  transform: {
    '^.+\\.tsx?$': 'ts-jest',
    '\\.js$': '<rootDir>/../../../../common/scripts/jest.esbuild-transform.cjs'
  },
  transformIgnorePatterns: ['/node_modules/(?!(?:.*/)?@platformatic/(?:kafka|wasm-utils|dynamic-buffer)/)']
}
