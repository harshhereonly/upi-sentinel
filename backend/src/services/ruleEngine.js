/**
 * Behavioural rules. Each rule adds points (0–100 total) and a human-readable reason.
 * Design rule: amount on its own is never treated as proof of fraud — every amount rule needs extra context,
 * and the rule weight in the hybrid score (default 0.25) means rules alone cannot push a txn to HIGH.
 */
function evaluateRules({ features, context }, cfg) {
  const hits = [];
  const add = (code, points, reason) => hits.push({ code, points, reason });
  const { amount, senderPrevMean, velocityCount, distinctReceivers, receiverDistinctSenders } = context;
  const hour = features.hour_of_day;
  const isNewReceiver = features.is_new_receiver_for_sender === 1;
  const inNight = cfg.nightStartHour <= cfg.nightEndHour
    ? hour >= cfg.nightStartHour && hour <= cfg.nightEndHour
    : hour >= cfg.nightStartHour || hour <= cfg.nightEndHour;

  if (velocityCount >= cfg.velocityMaxTxns) {
    add('VELOCITY_BURST', 30, `${velocityCount} payments from this sender within ${cfg.velocityWindowMin} min`);
  }
  if (distinctReceivers >= cfg.fanOutMaxReceivers) {
    add('FAN_OUT', 25, `Sender paid ${distinctReceivers} different receivers within ${cfg.fanOutWindowMin} min`);
  }
  if (receiverDistinctSenders >= cfg.fanInMaxSenders) {
    add('MULE_FAN_IN', 30, `Receiver got money from ${receiverDistinctSenders} different senders within ${cfg.fanInWindowMin} min`);
  }
  if (isNewReceiver && senderPrevMean && features.sender_prev_txn_count >= 3 && amount >= cfg.amountSpikeMultiplier * senderPrevMean) {
    add('NEW_RECEIVER_AMOUNT_SPIKE', 30,
      `First payment to this receiver and ${(amount / senderPrevMean).toFixed(1)}× the sender's usual amount`);
  }
  if (inNight && isNewReceiver && amount >= cfg.nightMinAmount) {
    add('NIGHT_NEW_RECEIVER', 15, `Payment of ₹${amount.toLocaleString('en-IN')} to a new receiver at ${hour}:00 IST`);
  }
  if (features.sender_prev_txn_count === 0 && amount >= cfg.noHistoryLargeAmount) {
    add('LARGE_AMOUNT_NO_HISTORY', 15, `₹${amount.toLocaleString('en-IN')} from a sender with no prior history`);
  }

  return { ruleScore: Math.min(100, hits.reduce((s, h) => s + h.points, 0)), triggeredRules: hits };
}

module.exports = { evaluateRules };
