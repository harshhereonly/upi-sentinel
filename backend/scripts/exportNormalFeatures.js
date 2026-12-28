/**
 * Writes model inputs for simulated NORMAL traffic (72 h, fresh throwaway database) to a JSON file.
 * Used by ml/src/refit_anomaly.py. Usage: node scripts/exportNormalFeatures.js <out.json>
 */
const fs = require('fs');
const mongoose = require('mongoose');
const Transaction = require('../src/models/Transaction');
const { generate } = require('../src/services/simulator');
const { buildFeatures } = require('../src/services/featureBuilder');
const { DEFAULTS_DB = 'mongodb://127.0.0.1:27017/upi_sentinel_refit_tmp' } = process.env;

(async () => {
  await mongoose.connect(DEFAULTS_DB);
  if (!mongoose.connection.name.endsWith('_tmp')) throw new Error('Refusing to run: database name must end with _tmp (it is dropped)');
  await mongoose.connection.db.dropDatabase();
  const rows = [];
  const windows = { velocityWindowMin: 10, fanOutWindowMin: 60, fanInWindowMin: 60 }; // only feed rule context, not features
  for (let h = 72; h >= 1; h -= 3) {
    for (const { amount, ...rest } of generate('normal', 20, new Date(Date.now() - h * 3600e3))) {
      const doc = { ...rest, amountPaise: Math.round(amount * 100), txnRef: `REFIT${rows.length}` };
      rows.push((await buildFeatures(doc, windows)).features);
      await Transaction.collection.insertOne(doc);
    }
  }
  await mongoose.connection.db.dropDatabase();
  await mongoose.disconnect();
  fs.writeFileSync(process.argv[2], JSON.stringify(rows));
  console.log(`wrote ${rows.length} rows`);
})().catch((e) => { console.error(e.message); process.exit(1); });
