// generate-token.js
require('dotenv').config();
const jwt = require('jsonwebtoken');

const expiresIn = process.argv[2] || process.env.JWT_EXPIRES_IN || '5m';

// Determine if token should expire
const isNonExpiring = expiresIn.toLowerCase() === 'never' || expiresIn.toLowerCase() === 'none';

const signOptions = {
  role: 'admin'
};

const jwtOptions = isNonExpiring ? {} : { expiresIn };

const token = jwt.sign(
  signOptions,
  process.env.JWT_SECRET,
  jwtOptions
);

const expirationText = isNonExpiring ? 'never expires' : `expires in ${expiresIn}`;
console.log(`Token (${expirationText}):\n`);
console.log(token);