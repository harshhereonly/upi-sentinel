/**
 * Creates demo ADMIN and ANALYST accounts from SEED_* env vars (idempotent) and registers ML models.
 * Usage: npm run seed
 */
const bcrypt = require('bcrypt');
const mongoose = require('mongoose');
const env = require('../src/config/env');
const { connectDB } = require('../src/config/db');
const User = require('../src/models/User');
const { getActiveRiskConfig } = require('../src/services/riskConfigService');
const { registerModels } = require('./registerModels');

async function ensureUser(name, email, password, role) {
  if (!email || !password) return console.log(`skip ${role}: SEED_${role}_EMAIL / _PASSWORD not set`);
  if (await User.exists({ email })) return console.log(`${role} ${email} already exists`);
  await User.create({ name, email, role, passwordHash: await bcrypt.hash(password, env.BCRYPT_ROUNDS) });
  console.log(`created ${role} ${email}`);
}

(async () => {
  await connectDB();
  await ensureUser('Demo Admin', env.SEED_ADMIN_EMAIL, env.SEED_ADMIN_PASSWORD, 'ADMIN');
  await ensureUser('Demo Analyst', env.SEED_ANALYST_EMAIL, env.SEED_ANALYST_PASSWORD, 'ANALYST');
  await getActiveRiskConfig();
  console.log('risk config ready');
  await registerModels(process.env.MODEL_VERSION || 'v1.1.0');
  await mongoose.disconnect();
})().catch((e) => { console.error(e); process.exit(1); });
