const nextJest = require('next/jest');

const createJestConfig = nextJest({
  dir: './',
});

const customJestConfig = {
  setupFilesAfterEnv: ['<rootDir>/jest.setup.js'],
  moduleNameMapper: {
    '^@/components/(.*)$': '<rootDir>/components/$1',
    '^@/pages/(.*)$': '<rootDir>/pages/$1',
    '^@/lib/(.*)$': '<rootDir>/lib/$1',
  },
  testEnvironment: 'jest-environment-node',
  collectCoverageFrom: [
    'pages/api/**/*.js',
    'lib/**/*.js',
    'worker.js',
    '!**/node_modules/**',
  ],
};

module.exports = createJestConfig(customJestConfig);
