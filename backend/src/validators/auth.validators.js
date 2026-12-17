const { z } = require('zod');

// At least 10 chars with a letter and a digit — simple, explainable policy.
const password = z.string().min(10).max(128)
  .regex(/[A-Za-z]/, 'must contain a letter')
  .regex(/\d/, 'must contain a digit');

module.exports = {
  register: { body: z.object({ name: z.string().trim().min(2).max(80), email: z.string().trim().email().max(120), password }).strict() },
  login: { body: z.object({ email: z.string().trim().email(), password: z.string().min(1).max(128) }).strict() },
  password,
};
