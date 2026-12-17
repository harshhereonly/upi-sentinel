/**
 * Synthetic UPI-style traffic generator for demos and testing. All VPAs are fictional (@simbank / @demopay).
 * Scenarios produce the behavioural patterns the rules and model look for; they are labelled with `scenario`
 * but NOT as fraud — only an analyst can confirm fraud.
 */
const crypto = require('crypto');

const BANKS = ['simbank', 'demopay', 'testupi'];
const MERCHANTS = ['grocer', 'pharma', 'fuelstn', 'cafe', 'bookshop', 'mobilerc', 'electric', 'cinema'];
const rnd = (n) => crypto.randomInt(n);
const pick = (arr) => arr[rnd(arr.length)];
const userVpa = (i) => `user${String(i).padStart(3, '0')}@${BANKS[i % BANKS.length]}`;
const merchantVpa = () => `${pick(MERCHANTS)}${rnd(20)}@demopay`;
const fresh = (prefix) => `${prefix}${crypto.randomBytes(3).toString('hex')}@${pick(BANKS)}`;
// Log-normal-ish everyday amount, roughly ₹50 – ₹8,000.
const everyday = () => Math.round(Math.exp(5 + Math.random() * 4) * 100) / 100;

function lastNightIst(now) {
  // ~02:00–04:00 IST on the most recent night that is in the past.
  const ist = new Date(now.getTime() + 5.5 * 3600e3);
  ist.setUTCHours(2 + rnd(2), rnd(60), 0, 0);
  let t = new Date(ist.getTime() - 5.5 * 3600e3);
  if (t > now) t = new Date(t.getTime() - 24 * 3600e3);
  return t;
}

function generate(scenario, count, now = new Date()) {
  const out = [];
  const at = (secondsAgo) => new Date(now.getTime() - secondsAgo * 1000);
  const base = { channel: 'APP', isSimulated: true, scenario };

  if (scenario === 'normal') {
    for (let i = 0; i < count; i++) {
      const merchant = Math.random() < 0.6;
      out.push({ ...base, channel: merchant ? 'QR' : 'APP', senderVpa: userVpa(rnd(40)), receiverVpa: merchant ? merchantVpa() : userVpa(rnd(40)),
        amount: everyday(), type: merchant ? 'P2M' : 'P2P', initiatedAt: at((count - i) * (30 + rnd(90))) });
    }
  } else if (scenario === 'velocity') {
    const sender = userVpa(rnd(40));
    for (let i = 0; i < count; i++) {
      out.push({ ...base, senderVpa: sender, receiverVpa: fresh('payee'), amount: 1500 + rnd(8000), type: 'P2P', initiatedAt: at((count - i) * 20) });
    }
  } else if (scenario === 'fan_out') {
    const sender = userVpa(rnd(40));
    for (let i = 0; i < count; i++) {
      out.push({ ...base, senderVpa: sender, receiverVpa: fresh('acct'), amount: 5000 + rnd(20000), type: 'P2P', initiatedAt: at((count - i) * 240) });
    }
  } else if (scenario === 'mule') {
    const mule = fresh('collect');
    for (let i = 0; i < count; i++) {
      out.push({ ...base, senderVpa: fresh('victim'), receiverVpa: mule, amount: 2000 + rnd(15000), type: 'P2P', initiatedAt: at((count - i) * 120) });
    }
  } else if (scenario === 'night_new_payee') {
    for (let i = 0; i < count; i++) {
      const t = lastNightIst(now);
      out.push({ ...base, senderVpa: userVpa(rnd(40)), receiverVpa: fresh('new'), amount: 20000 + rnd(70000), type: pick(['P2P', 'CASH_OUT']),
        initiatedAt: new Date(t.getTime() + i * 60000) });
    }
  }
  return out.sort((a, b) => a.initiatedAt - b.initiatedAt); // process in time order so history is consistent
}

module.exports = { generate, SCENARIOS: ['normal', 'velocity', 'fan_out', 'mule', 'night_new_payee'] };
