const bcrypt = require('bcrypt');
const jwt = require('jsonwebtoken');
const env = require('../config/env');
const User = require('../models/User');
const ApiError = require('../utils/ApiError');
const { audit } = require('../services/auditService');

const sign = (user) =>
  jwt.sign({ sub: String(user._id), role: user.role }, env.JWT_SECRET, { algorithm: 'HS256', expiresIn: env.JWT_EXPIRES_IN });

// Self-registration always creates an ANALYST; admins are seeded or promoted by another admin.
async function register(req, res) {
  const { name, email, password } = req.body;
  if (await User.exists({ email: email.toLowerCase() })) throw new ApiError(409, 'CONFLICT', 'Email already registered');
  const user = await User.create({ name, email, passwordHash: await bcrypt.hash(password, env.BCRYPT_ROUNDS), role: 'ANALYST' });
  await audit({ req, actor: user._id, action: 'USER_REGISTERED', entityType: 'User', entityId: user._id });
  res.status(201).json({ success: true, data: { token: sign(user), user } });
}

// Same error for unknown email and wrong password, so accounts cannot be enumerated.
async function login(req, res) {
  const { email, password } = req.body;
  const user = await User.findOne({ email: email.toLowerCase() }).select('+passwordHash');
  const ok = user && user.isActive && (await bcrypt.compare(password, user.passwordHash));
  if (!ok) {
    await audit({ req, actor: user?._id ?? null, action: 'LOGIN_FAILED', entityType: 'User', entityId: user?._id });
    throw new ApiError(401, 'INVALID_CREDENTIALS', 'Invalid email or password');
  }
  user.lastLoginAt = new Date();
  await user.save();
  await audit({ req, actor: user._id, action: 'LOGIN', entityType: 'User', entityId: user._id });
  res.json({ success: true, data: { token: sign(user), user } });
}

const me = (req, res) => res.json({ success: true, data: req.user });

// JWTs are stateless: logout is client-side token removal; we record it for the audit trail.
async function logout(req, res) {
  await audit({ req, action: 'LOGOUT', entityType: 'User', entityId: req.user._id });
  res.json({ success: true, data: { message: 'Logged out' } });
}

module.exports = { register, login, me, logout };
