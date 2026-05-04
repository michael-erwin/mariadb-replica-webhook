// generate-token.js
require('dotenv').config();
const jwt = require('jsonwebtoken');

const expiresIn = process.argv[2] || process.env.JWT_EXPIRES_IN || '5m';

const token = jwt.sign(
  { role: 'admin' },
  process.env.JWT_SECRET,
  { expiresIn }
);

console.log(`Token (expires in ${expiresIn}):\n`);
console.log(token);