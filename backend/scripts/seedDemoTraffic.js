/** Fills an EMPTY database with simulated traffic so a fresh demo is not blank. Does nothing if transactions exist. */
const mongoose = require('mongoose');
const { connectDB } = require('../src/config/db');
const Transaction = require('../src/models/Transaction');
const { generate } = require('../src/services/simulator');
const { createAndAssess } = require('../src/services/assessmentService');
const { toPaise } = require('../src/utils/money');

(async () => {
  await connectDB();
  if (await Transaction.exists({})) console.log('transactions exist, skipping demo traffic');
  else {
    const day = 24 * 3600e3;
    const plan = [6, 5, 4, 3, 2, 1, 0].map((d) => ['normal', 20, d * day]);
    plan.push(['mule', 8, 0], ['velocity', 8, 0], ['fan_out', 6, 0], ['night_new_payee', 4, 0]);
    for (const [scenario, count, ago] of plan) {
      for (const { amount, ...t } of generate(scenario, count, new Date(Date.now() - ago))) await createAndAssess({ ...t, amountPaise: toPaise(amount) });
    }
    console.log('demo traffic created');
  }
  await mongoose.disconnect();
  process.exit(0);
})().catch((e) => { console.error(e.message); process.exit(1); });
