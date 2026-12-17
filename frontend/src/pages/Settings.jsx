import { useEffect, useState } from 'react'
import useApi from '../hooks/useApi'
import { settingsApi } from '../api/endpoints'
import { errorMessage } from '../api/client'
import { useAuth } from '../context/AuthContext'
import { Button, Card, DataState, Field, Input, Notice, PageHeader, Table } from '../components/ui'
import { formatDate } from '../utils/format'

const RULE_FIELDS = [
  ['velocityWindowMin', 'Velocity window (min)'], ['velocityMaxTxns', 'Velocity: max txns'],
  ['fanOutWindowMin', 'Fan-out window (min)'], ['fanOutMaxReceivers', 'Fan-out: max receivers'],
  ['fanInWindowMin', 'Mule fan-in window (min)'], ['fanInMaxSenders', 'Mule fan-in: max senders'],
  ['amountSpikeMultiplier', 'Amount spike ×'], ['nightStartHour', 'Night start hour (IST)'], ['nightEndHour', 'Night end hour (IST)'],
  ['nightMinAmount', 'Night min amount (₹)'], ['noHistoryLargeAmount', 'No-history large amount (₹)'],
]

export default function Settings() {
  const { isAdmin } = useAuth()
  const res = useApi(() => settingsApi.getRisk(), [])
  const [cfg, setCfg] = useState(null)
  const [msg, setMsg] = useState(null)
  const [busy, setBusy] = useState(false)
  useEffect(() => {
    if (!res.data) return
    const c = structuredClone(res.data)
    c.levels = { ruleMediumFloor: 50, ruleHighFloor: 85, ...c.levels } // older config versions predate these fields
    setCfg(c)
  }, [res.data])

  const set = (group, key) => (e) => setCfg({ ...cfg, [group]: { ...cfg[group], [key]: e.target.value === '' ? '' : Number(e.target.value) } })
  const save = async () => {
    setBusy(true); setMsg(null)
    try {
      const r = await settingsApi.updateRisk({ weights: cfg.weights, levels: cfg.levels, rules: cfg.rules })
      setMsg({ tone: 'ok', text: `Saved as version ${r.data.version}. New transactions use it immediately.` }); res.reload({ silent: true })
    } catch (err) { setMsg({ tone: 'error', text: errorMessage(err) }) } finally { setBusy(false) }
  }
  const num = (group, key, step = 1) => <Input type="number" step={step} disabled={!isAdmin} value={cfg[group][key]} onChange={set(group, key)} />

  return (
    <>
      <PageHeader title="Settings" subtitle={isAdmin ? 'Tune the hybrid risk engine. Every change is versioned and audit-logged.' : 'Read-only: only admins can change risk settings.'} />
      {msg && <div className="mb-4"><Notice tone={msg.tone}>{msg.text}</Notice></div>}
      <DataState loading={res.loading} error={res.error} onRetry={res.reload}>
        {cfg && (
          <div className="grid gap-6 xl:grid-cols-3">
            <Card title="Score weights" subtitle={`Active version ${res.data.version} · updated ${formatDate(res.data.updatedAt)}`}>
              <div className="space-y-3">
                <Field label="ML model" hint="Probability mapped through validated thresholds">{num('weights', 'ml', 0.05)}</Field>
                <Field label="Anomaly (Isolation Forest)">{num('weights', 'anomaly', 0.05)}</Field>
                <Field label="Behavioural rules">{num('weights', 'rules', 0.05)}</Field>
              </div>
            </Card>
            <Card title="Risk level cut-offs" subtitle="Score ≥ cut-off → level">
              <div className="space-y-3">
                <Field label="MEDIUM from">{num('levels', 'medium')}</Field>
                <Field label="HIGH from" hint="HIGH and CRITICAL create alerts">{num('levels', 'high')}</Field>
                <Field label="CRITICAL from">{num('levels', 'critical')}</Field>
                <Field label="Rule score forcing MEDIUM" hint="Needs 2+ rules; a single rule is max 30 points">{num('levels', 'ruleMediumFloor')}</Field>
                <Field label="Rule score forcing HIGH" hint="3+ independent patterns. 101 disables.">{num('levels', 'ruleHighFloor')}</Field>
              </div>
            </Card>
            <Card title="Rule parameters">
              <div className="grid grid-cols-2 gap-3">
                {RULE_FIELDS.map(([k, label]) => <Field key={k} label={label}>{num('rules', k)}</Field>)}
              </div>
            </Card>
          </div>
        )}
        {isAdmin && cfg && <div className="mt-6 flex justify-end"><Button loading={busy} onClick={save}>Save new version</Button></div>}
      </DataState>
      {isAdmin && <AuditLog />}
    </>
  )
}

function AuditLog() {
  const res = useApi(() => settingsApi.audit({ limit: 15 }), [])
  return (
    <Card className="mt-6" title="Recent audit log" subtitle="Append-only record of security-relevant actions" bodyClass="p-0">
      <DataState loading={res.loading} error={res.error} onRetry={res.reload} empty={!res.data?.length}>
        <Table rows={res.data || []} columns={[
          { key: 'at', label: 'When', render: (l) => <span className="text-xs">{formatDate(l.createdAt)}</span> },
          { key: 'who', label: 'Actor', render: (l) => <span className="text-xs">{l.actor?.name || 'system'}</span> },
          { key: 'action', label: 'Action', render: (l) => <span className="font-mono text-xs text-slate-300">{l.action}</span> },
          { key: 'entity', label: 'Entity', render: (l) => <span className="text-xs text-slate-500">{l.entityType}</span> },
          { key: 'ip', label: 'IP', render: (l) => <span className="text-xs text-slate-600">{l.ip}</span> },
        ]} />
      </DataState>
    </Card>
  )
}
