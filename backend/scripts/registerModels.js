/**
 * Registers every trained model bundle in ml/artifacts into the ModelVersion collection and marks one active.
 * Usage: node scripts/registerModels.js [activeVersion=v1.1.0]
 */
const fs = require('fs');
const path = require('path');
const mongoose = require('mongoose');
const { connectDB } = require('../src/config/db');
const ModelVersion = require('../src/models/ModelVersion');

const ARTIFACTS = process.env.ARTIFACTS_DIR || path.resolve(__dirname, '../../ml/artifacts');

async function registerModels(active = 'v1.1.0') {
  const dirs = fs.readdirSync(ARTIFACTS).filter((d) => !d.startsWith('smoke') && fs.existsSync(path.join(ARTIFACTS, d, 'metadata.json')));
  for (const dir of dirs) {
    const meta = JSON.parse(fs.readFileSync(path.join(ARTIFACTS, dir, 'metadata.json'), 'utf8'));
    const metrics = JSON.parse(fs.readFileSync(path.join(ARTIFACTS, dir, 'metrics.json'), 'utf8'));
    const deployable = meta.feature_set !== 'with_balance';
    await ModelVersion.updateOne({ version: meta.version }, {
      $set: {
        algorithm: meta.algorithm, featureSet: meta.feature_set, features: meta.features,
        threshold: meta.threshold, thresholdHighRecall: meta.threshold_high_recall, trainedAt: meta.trained_at,
        dataset: { sha256: meta.dataset?.sha256, rows: meta.dataset?.cleaning?.rows_out },
        split: meta.split, metrics, globalFeatureImportance: meta.global_feature_importance, deployable,
        notes: deployable ? undefined : 'Uses PaySim balance columns, which leak the simulator fraud mechanism. Comparison only.',
      },
    }, { upsert: true });
    console.log(`registered ${meta.version} (${meta.algorithm}, ${meta.feature_set})`);
  }
  const target = await ModelVersion.findOne({ version: active });
  if (!target) throw new Error(`Model ${active} not found in ml/artifacts`);
  if (!target.deployable) throw new Error(`Model ${active} is marked non-deployable`);
  await ModelVersion.updateMany({ isActive: true, version: { $ne: active } }, { isActive: false });
  await ModelVersion.updateOne({ version: active }, { isActive: true });
  console.log(`active model: ${active}`);
}

if (require.main === module) {
  connectDB().then(() => registerModels(process.argv[2])).then(() => mongoose.disconnect())
    .catch((e) => { console.error(e.message); process.exit(1); });
}

module.exports = { registerModels };
