const { z } = require('zod');
const { TXN_TYPES, CHANNELS, RISK_LEVELS, ML_STATUS, OUTCOMES } = require('../models/constants');
const { SCENARIOS } = require('../services/simulator');
const { paginationSchema } = require('../utils/pagination');
const { csvEnum } = require('./common');

const vpa = z.string().trim().toLowerCase().regex(/^[a-z0-9._-]{2,64}@[a-z0-9]{2,32}$/, 'must look like name@bank');
const amount = z.number().positive().max(1_000_000).multipleOf(0.01, 'max 2 decimals');

const txnBody = z.object({
  senderVpa: vpa,
  receiverVpa: vpa,
  amount,
  type: z.enum(TXN_TYPES),
  channel: z.enum(CHANNELS).default('APP'),
  deviceId: z.string().trim().max(64).optional(),
  location: z.object({ city: z.string().trim().max(60).optional(), lat: z.number().min(-90).max(90).optional(), lng: z.number().min(-180).max(180).optional() }).optional(),
  initiatedAt: z.coerce.date().optional()
    .refine((d) => !d || d.getTime() <= Date.now() + 60_000, 'cannot be in the future')
    .refine((d) => !d || d.getTime() >= Date.now() - 30 * 86400e3, 'cannot be older than 30 days'),
}).strict().refine((b) => b.senderVpa !== b.receiverVpa, { message: 'sender and receiver must differ', path: ['receiverVpa'] });

module.exports = {
  create: { body: txnBody },
  predict: { body: txnBody },
  simulate: { body: z.object({ scenario: z.enum(SCENARIOS).default('normal'), count: z.number().int().min(1).max(100).default(10) }).strict() },
  list: {
    query: z.object({
      ...paginationSchema,
      sort: z.enum(['initiatedAt', '-initiatedAt', 'amount', '-amount', 'riskScore', '-riskScore']).default('-initiatedAt'),
      from: z.coerce.date().optional(),
      to: z.coerce.date().optional(),
      minAmount: z.coerce.number().min(0).optional(),
      maxAmount: z.coerce.number().min(0).optional(),
      riskLevel: csvEnum(RISK_LEVELS).optional(),
      mlStatus: z.enum(ML_STATUS).optional(),
      outcome: z.enum(OUTCOMES).optional(),
      type: z.enum(TXN_TYPES).optional(),
      q: z.string().trim().max(80).optional(),
    }),
  },
};
