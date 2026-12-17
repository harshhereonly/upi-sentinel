import { useState } from 'react'
import { Link } from 'react-router-dom'
import { Zap, Send, FlaskConical } from 'lucide-react'
import { txnApi } from '../api/endpoints'
import { errorMessage } from '../api/client'
import { Badge, Button, Card, Field, Input, Notice, PageHeader, RiskScore, Select } from '../components/ui'
import { formatINR, maskVpa } from '../utils/format'

const SCENARIOS = [
  { value: 'normal', label: 'Normal everyday traffic', desc: 'Repeat users paying merchants and friends, daytime, small amounts.' },
  { value: 'velocity', label: 'Velocity burst', desc: 'One sender makes many payments within minutes.' },
  { value: 'fan_out', label: 'Fan-out', desc: 'One sender pays many new accounts within an hour.' },
  { value: 'mule', label: 'Mule collection', desc: 'Many different senders pay the same new account.' },
  { value: 'night_new_payee', label: 'Night payment to new payee', desc: 'Large payments to new receivers between 2 and 4 AM IST.' },
]

export default function Simulator() {
  const [sim, setSim] = useState({ scenario: 'normal', count: 20 })
  const [simResult, setSimResult] = useState(null)
  const [manual, setManual] = useState({ senderVpa: 'user001@simbank', receiverVpa: 'cafe3@demopay', amount: '450', type: 'P2M', channel: 'QR' })
  const [manualResult, setManualResult] = useState(null)
  const [busy, setBusy] = useState(null)
  const [error, setError] = useState(null)

  const run = async (kind, fn) => {
    setBusy(kind); setError(null)
    try { await fn() } catch (err) { setError(errorMessage(err)) } finally { setBusy(null) }
  }
  const manualBody = () => ({ ...manual, amount: Number(manual.amount) })
  const set = (k) => (e) => setManual({ ...manual, [k]: e.target.value })

  return (
    <>
      <PageHeader title="Transaction simulator" subtitle="Generate synthetic UPI-style transactions. Every generated VPA is fictional (@simbank, @demopay, @testupi)." />
      {error && <div className="mb-6"><Notice tone="error">{error}</Notice></div>}
      <div className="grid gap-6 xl:grid-cols-2">
        <Card title="Scenario generator" subtitle="Transactions are created and scored one by one, in time order">
          <div className="space-y-3">
            {SCENARIOS.map((s) => (
              <label key={s.value} className={`flex cursor-pointer gap-3 rounded-lg border p-3 ${sim.scenario === s.value ? 'border-sky-500/60 bg-sky-500/5' : 'border-slate-800 hover:border-slate-700'}`}>
                <input type="radio" className="mt-1 accent-sky-500" checked={sim.scenario === s.value} onChange={() => setSim({ ...sim, scenario: s.value })} />
                <div><p className="text-sm font-medium text-slate-200">{s.label}</p><p className="text-xs text-slate-500">{s.desc}</p></div>
              </label>
            ))}
            <div className="flex items-end gap-3">
              <Field label="Count (1–100)"><Input type="number" min={1} max={100} value={sim.count} onChange={(e) => setSim({ ...sim, count: Number(e.target.value) })} /></Field>
              <Button loading={busy === 'sim'} onClick={() => run('sim', async () => setSimResult((await txnApi.simulate(sim)).data))}><Zap className="h-4 w-4" />Generate</Button>
            </div>
          </div>
          {simResult && (
            <div className="mt-5 rounded-lg border border-slate-800 bg-slate-950/50 p-4 text-sm">
              <p className="text-slate-200">Created <b>{simResult.created}</b> transactions, <b>{simResult.alertsCreated}</b> alerts.</p>
              <div className="mt-2 flex flex-wrap gap-2">{Object.entries(simResult.byRiskLevel).map(([l, n]) => <span key={l} className="flex items-center gap-1"><Badge kind="risk" value={l} /><span className="text-xs text-slate-400">{n}</span></span>)}</div>
              <Link to={`/transactions?sort=-initiatedAt`} className="mt-3 inline-block text-xs text-sky-400 hover:underline">View in monitoring →</Link>
            </div>
          )}
        </Card>

        <Card title="Single transaction" subtitle="Score a hand-built transaction. Dry run stores nothing.">
          <div className="grid grid-cols-2 gap-3">
            <Field label="Sender VPA"><Input value={manual.senderVpa} onChange={set('senderVpa')} /></Field>
            <Field label="Receiver VPA"><Input value={manual.receiverVpa} onChange={set('receiverVpa')} /></Field>
            <Field label="Amount (₹)"><Input type="number" min="0.01" step="0.01" value={manual.amount} onChange={set('amount')} /></Field>
            <Field label="Type"><Select value={manual.type} onChange={set('type')} options={['P2P', 'P2M', 'CASH_OUT', 'CASH_IN']} /></Field>
            <Field label="Channel"><Select value={manual.channel} onChange={set('channel')} options={['APP', 'QR', 'COLLECT']} /></Field>
          </div>
          <div className="mt-4 flex gap-2">
            <Button variant="secondary" loading={busy === 'dry'} onClick={() => run('dry', async () => setManualResult({ ...(await txnApi.predict(manualBody())).data, dry: true }))}><FlaskConical className="h-4 w-4" />Dry run</Button>
            <Button loading={busy === 'create'} onClick={() => run('create', async () => {
              const r = (await txnApi.create(manualBody())).data
              setManualResult({ assessment: r.transaction.assessment, transaction: r.transaction, alert: r.alert })
            })}><Send className="h-4 w-4" />Create &amp; score</Button>
          </div>
          {manualResult && (
            <div className="mt-5 space-y-2 rounded-lg border border-slate-800 bg-slate-950/50 p-4 text-sm">
              <div className="flex items-center justify-between">
                <span className="text-slate-400">{manualResult.dry ? 'Dry run (not stored)' : <Link className="text-sky-400 hover:underline" to={`/transactions/${manualResult.transaction._id}`}>{manualResult.transaction.txnRef}</Link>}</span>
                <Badge kind="risk" value={manualResult.assessment.riskLevel} />
              </div>
              <RiskScore score={manualResult.assessment.riskScore} level={manualResult.assessment.riskLevel} />
              <p className="text-xs text-slate-400">p(fraud) {manualResult.assessment.fraudProbability?.toFixed(3) ?? 'n/a'} · anomaly {manualResult.assessment.anomalyScore?.toFixed(2) ?? 'n/a'} · rules {manualResult.assessment.ruleScore}</p>
              {manualResult.assessment.triggeredRules.map((r) => <p key={r.code} className="text-xs text-amber-300">• {r.reason}</p>)}
              {manualResult.alert && <p className="text-xs text-rose-300">Alert raised ({manualResult.alert.severity}).</p>}
              <p className="text-xs text-slate-500">{maskVpa(manual.senderVpa)} → {maskVpa(manual.receiverVpa)} · {formatINR(Number(manual.amount))}</p>
            </div>
          )}
        </Card>
      </div>
    </>
  )
}
