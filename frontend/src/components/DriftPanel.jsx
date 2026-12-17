import { useState } from 'react'
import { Bar, BarChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import useApi from '../hooks/useApi'
import { analyticsApi } from '../api/endpoints'
import { Card, DataState, Notice, Select, cx } from './ui'
import { axis, grid, tooltip } from './charts/theme'
import { featureLabel, formatDate } from '../utils/format'

const TONE = { STABLE: 'text-emerald-400', MODERATE: 'text-amber-400', SIGNIFICANT: 'text-rose-400' }

export default function DriftPanel() {
  const [window, setWindow] = useState(500)
  const res = useApi(() => analyticsApi.drift({ window }), [window])
  const [selected, setSelected] = useState(null)
  const d = res.data
  const rows = d && !d.insufficientData ? [...d.scores.map((s) => ({ name: s.score, ...s, kind: 'score' })), ...d.features.map((f) => ({ name: f.feature, ...f, kind: 'feature' }))] : []
  const current = rows.find((r) => r.name === selected) || rows[0]

  return (
    <Card title="Drift monitoring (PSI)" subtitle="Recent live inputs and scores compared with the model's training distribution"
      action={<Select className="w-40" value={window} onChange={(e) => setWindow(Number(e.target.value))} options={[200, 500, 1000, 2000].map((n) => ({ value: n, label: `Last ${n} txns` }))} />}>
      <DataState loading={res.loading} error={res.error} onRetry={res.reload}>
        {d?.insufficientData && <Notice tone="info">{d.message} Currently {d.sampleSize}.</Notice>}
        {d && !d.insufficientData && (
          <>
            <p className="mb-4 text-xs text-slate-500">
              Model {d.modelVersion} · {d.sampleSize} transactions from {formatDate(d.from)} to {formatDate(d.to)} · overall{' '}
              <span className={cx('font-semibold', TONE[d.overall])}>{d.overall}</span> · PSI {d.thresholds.stable} stable, {d.thresholds.moderate} moderate, {d.thresholds.significant} significant
            </p>
            <div className="grid gap-6 lg:grid-cols-5">
              <div className="lg:col-span-2">
                <table className="w-full text-sm">
                  <thead><tr className="text-xs text-slate-500"><th className="py-1.5 text-left font-medium">Input / score</th><th className="text-right font-medium">PSI</th><th className="text-right font-medium">Status</th></tr></thead>
                  <tbody className="divide-y divide-slate-800">
                    {rows.map((r) => (
                      <tr key={r.name} onClick={() => setSelected(r.name)} className={cx('cursor-pointer hover:bg-slate-800/40', current?.name === r.name && 'bg-slate-800/60')}>
                        <td className="py-1.5 text-slate-300">{r.kind === 'score' ? <b>{r.name.replace(/_/g, ' ')}</b> : featureLabel(r.name)}</td>
                        <td className="text-right tabular-nums text-slate-300">{r.psi.toFixed(3)}</td>
                        <td className={cx('text-right text-xs font-medium', TONE[r.status])}>{r.status}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <div className="lg:col-span-3">
                <p className="mb-2 text-xs text-slate-400">Share of rows per bin: <b className="text-slate-200">{current && (current.kind === 'score' ? current.name : featureLabel(current.name))}</b></p>
                <ResponsiveContainer width="100%" height={260}>
                  <BarChart data={current?.bins || []}>
                    <CartesianGrid {...grid} />
                    <XAxis dataKey="bin" {...axis} interval={0} angle={-25} textAnchor="end" height={60} />
                    <YAxis {...axis} tickFormatter={(v) => `${Math.round(v * 100)}%`} width={40} />
                    <Tooltip {...tooltip} formatter={(v) => `${(v * 100).toFixed(1)}%`} />
                    <Legend wrapperStyle={{ fontSize: 12 }} />
                    <Bar dataKey="train" name="Training (PaySim)" fill="#64748b" radius={[3, 3, 0, 0]} />
                    <Bar dataKey="live" name="Live (simulated)" fill="#38bdf8" radius={[3, 3, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>
            <div className="mt-4"><Notice tone="warn">{d.note}</Notice></div>
          </>
        )}
      </DataState>
    </Card>
  )
}
