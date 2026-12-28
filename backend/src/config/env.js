// Validates environment variables once at startup so misconfiguration fails fast, not mid-request.
require('dotenv').config({ quiet: true });
const { z } = require('zod');

const schema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().positive().default(5000),
  MONGO_URI: z.string().min(1),
  CLIENT_ORIGIN: z.string().url(),
  ML_SERVICE_URL: z.string().url(),
  ML_TIMEOUT_MS: z.coerce.number().int().positive().default(1500),
  ML_API_KEY: z.string().optional().or(z.literal('').transform(() => undefined)),
  // Optional. When set: Socket.IO Redis adapter (multi-instance broadcast) + shared rate-limit store.
  REDIS_URL: z.string().url().optional().or(z.literal('').transform(() => undefined)),
  JWT_SECRET: z.string().min(32, 'JWT_SECRET must be at least 32 characters'),
  JWT_EXPIRES_IN: z.string().default('8h'),
  BCRYPT_ROUNDS: z.coerce.number().int().min(4).max(15).default(12),
  // Number of reverse proxies in front of the app; too high lets clients spoof their IP and dodge rate limits.
  TRUST_PROXY_HOPS: z.coerce.number().int().min(0).max(5).default(1),
  // Single-container deployments: serve the built SPA from this folder.
  STATIC_DIR: z.string().optional(),
  // Free hosts sleep without inbound traffic; when set, the app requests its own public address every
  // KEEP_AWAKE_MINUTES. It only prevents sleep if that is shorter than the host's idle limit (15 min on Render free).
  KEEP_AWAKE_URL: z.string().url().optional().or(z.literal('').transform(() => undefined)),
  KEEP_AWAKE_MINUTES: z.coerce.number().int().min(5).max(1440).default(30),
  // Load testing only; refused in production below.
  RATE_LIMIT_DISABLED: z.enum(['true', 'false']).default('false').transform((v) => v === 'true'),
  SEED_ADMIN_EMAIL: z.string().email().optional(),
  SEED_ADMIN_PASSWORD: z.string().min(10).optional(),
  SEED_ANALYST_EMAIL: z.string().email().optional(),
  SEED_ANALYST_PASSWORD: z.string().min(10).optional(),
});

const parsed = schema.safeParse(process.env);
if (!parsed.success) {
  console.error('Invalid environment configuration:', parsed.error.flatten().fieldErrors);
  process.exit(1);
}

// Refuse obviously unsafe production configs instead of running with them.
if (parsed.data.NODE_ENV === 'production') {
  const problems = [];
  if (!parsed.data.ML_API_KEY) problems.push('ML_API_KEY must be set so only the backend can call the ML service');
  if (/change[-_ ]?me|secret|example/i.test(parsed.data.JWT_SECRET)) problems.push('JWT_SECRET looks like a placeholder');
  if (parsed.data.RATE_LIMIT_DISABLED) problems.push('RATE_LIMIT_DISABLED is for local load tests only');
  if (parsed.data.CLIENT_ORIGIN === '*') problems.push('CLIENT_ORIGIN must be an explicit origin');
  if (problems.length) {
    console.error('Unsafe production configuration:', problems);
    process.exit(1);
  }
}

module.exports = parsed.data;
