module.exports = {
  preset: 'react-native',
  // functions/ and firestore-tests/ have their own Jest setups
  testPathIgnorePatterns: ['/node_modules/', '<rootDir>/functions/', '<rootDir>/firestore-tests/'],
};
