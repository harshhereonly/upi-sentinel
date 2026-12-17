import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import useApi from '../hooks/useApi'
import { analyticsApi, modelApi } from '../api/endpoints'
import { Badge, Card, DataState, Notice, PageHeader, Stat, Table } from '../components/ui'
import { axis, grid, tooltip } from '../components/charts/theme'
import { featureLabel, formatDate, formatNum, formatPct } from '../utils/format'
import DriftPanel from '../components/DriftPanel'

const f3 = (x) => (x == null ? '—' : x.toFixed(3))

function Confusion({ cm }) {
  if (!cm) return null
  const cells = [['TN', cm.tn, 'bg-slate-800'], ['FP', cm.fp, 'bg-amber-500/15'], ['FN', cm.fn, 'bg-rose-500/15'], ['TP', cm.tp, 'bg-emerald-500/15']]
  return (
    <div className="grid w-64 grid-cols-[auto_1fr_1fr] gap-1 text-center text-xs">
      <span /><span className="text-slate-500">pred legit</span><span className="text-slate-500">pred fraud</span>
      <span className="self-center pr-2 text-right text-slate-500">true legit</span>
      {cells.slice(0, 2).map(([k, v, c]) => <div key={k} className={`rounded p-3 ${c}`}><p className="text-slate-400">{k}</p><p className="text-sm font-semibold text-white">{formatNum(v)}</p></div>)}
      <span className="self-center pr-2 text-right text-slate-500">true fraud</span>
      {cells.slice(2).map(([k, v, c]) => <div key={k} className={`rounded p-3 ${c}`}><p className="text-slate-400">{k}</p><p className="text-sm font-semibold text-white">{formatNum(v)}</p></div>)}
    </div>
  )
}

export default function ModelAnalytics() {
  const perf = useApi(() => analyticsApi.modelPerformance(), [])
  const versions = useApi(() => modelApi.versions(), [])
  const m = perf.data?.activeModel
  const tests = m?.offlineTest ? Object.entries(m.offlineTest) : []
  const comparison = m?.validationComparison ? Object.entries(m.validationComparison).map(([name, r]) => ({ name, ...r })) .sort((a, b) => b.val.pr_auc - a.val.pr_auc) : []
  const importance = m?.globalFeatureImportance ? Object.entries(m.globalFeatureImportance).slice(0, 10).map(([k, v]) => ({ feature: featureLabel(k), value: v })) : []
  const online = perf.data?.online

  return (
    <>
      <PageHeader title="Model analytics" subtitle="Offline evaluation on PaySim, plus live behaviour on this system's simulated traffic." />
      <DataState loading={perf.loading} error={perf.error} onRetry={perf.reload} empty={!m} emptyMessage="No active model registered">
        {m && (
          <>
            <Notice tone="info">{perf.data.offlineNote} The model is selected by validation PR-AUC; accuracy is not used because fraud is ~0.13% of rows.</Notice>
            <div className="mt-6 grid gap-6 xl:grid-cols-3">
              <Card title="Active model">
                <dl className="grid grid-cols-2 gap-4">
                  <Stat label="Version">{m.version}</Stat>
                  <Stat label="Algorithm">{m.algorithm}</Stat>
                  <Stat label="Feature set">{m.featureSet}</Stat>
                  <Stat label="Trained">{formatDate(m.trainedAt, false)}</Stat>
                  <Stat label="Threshold (max F1)">{f3(m.threshold)}</Stat>
                  <Stat label="Threshold (high recall)">{f3(m.thresholdHighRecall)}</Stat>
                  <Stat label="Anomaly-only PR-AUC">{f3(m.anomaly?.test_pr_auc_as_standalone_detector)}</Stat>
                  <Stat label="ML service"><Badge value={perf.data.serving.mlService?.model_loaded ? 'OK' : 'UNAVAILABLE'} /> <span className="text-xs text-slate-500">{perf.data.serving.mlService?.model_version}</span></Stat>
                </dl>
              </Card>
              <Card className="xl:col-span-2" title="Test-set results" subtitle="Chronological hold-out, evaluated once">
                <div className="grid gap-6 md:grid-cols-2">
                  {tests.map(([policy, t]) => (
                    <div key={policy}>
                      <p className="mb-2 text-xs font-medium text-slate-400">{policy.replace(/_/g, ' ')}</p>
                      <dl className="mb-3 grid grid-cols-3 gap-3">
                        <Stat label="Precision">{formatPct(t.precision)}</Stat><Stat label="Recall">{formatPct(t.recall)}</Stat><Stat label="F1">{f3(t.f1)}</Stat>
                        <Stat label="PR-AUC">{f3(t.pr_auc)}</Stat><Stat label="ROC-AUC">{f3(t.roc_auc)}</Stat><Stat label="Frauds">{formatNum(t.positives)}</Stat>
                      </dl>
                      <Confusion cm={t.confusion_matrix} />
                    </div>
                  ))}
                </div>
              </Card>
            </div>

            <div className="mt-6 grid gap-6 xl:grid-cols-2">
              <Card title="Algorithm comparison" subtitle="Validation set; best tuned configuration of each" bodyClass="p-0">
                <Table rowKey="name" rows={comparison} columns={[
                  { key: 'name', label: 'Model', render: (r) => <span className={r.name === m.algorithm ? 'font-semibold text-sky-300' : ''}>{r.name.replace(/_/g, ' ')}</span> },
                  { key: 'cv', label: 'CV PR-AUC', className: 'text-right', render: (r) => f3(r.cv_pr_auc) },
                  { key: 'pr', label: 'Val PR-AUC', className: 'text-right', render: (r) => f3(r.val.pr_auc) },
                  { key: 'roc', label: 'Val ROC-AUC', className: 'text-right', render: (r) => f3(r.val.roc_auc) },
                  { key: 'f1', label: 'Val F1', className: 'text-right', render: (r) => f3(r.val.f1) },
                ]} />
              </Card>
              <Card title="Global feature importance" subtitle="Mean |SHAP| on a test sample">
                <ResponsiveContainer width="100%" height={280}>
                  <BarChart data={importance} layout="vertical" margin={{ left: 30 }}>
                    <CartesianGrid {...grid} horizontal={false} vertical />
                    <XAxis type="number" {...axis} />
                    <YAxis type="category" dataKey="feature" {...axis} width={170} />
                    <Tooltip {...tooltip} formatter={(v) => v.toFixed(4)} />
                    <Bar dataKey="value" fill="#38bdf8" radius={[0, 4, 4, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </Card>
            </div>

            <div className="mt-6 grid gap-6 xl:grid-cols-2">
              <Card title="Live performance (analyst-labelled)" subtitle={online?.note}>
                {online?.labelledTransactions ? (
                  <div className="flex flex-wrap items-start gap-8">
                    <dl className="grid grid-cols-2 gap-4">
                      <Stat label="Labelled">{formatNum(online.labelledTransactions)}</Stat>
                      <Stat label="Precision">{formatPct(online.precision)}</Stat>
                      <Stat label="Recall">{formatPct(online.recall)}</Stat>
                      <Stat label="F1">{f3(online.f1)}</Stat>
                    </dl>
                    <Confusion cm={online.confusionMatrix} />
                  </div>
                ) : <p className="text-sm text-slate-500">No closed cases yet. Close cases in the Investigation Centre to build live labels.</p>}
              </Card>
              <Card title="Serving" subtitle="Last 1,000 assessments" bodyClass="p-0">
                <Table rowKey="mlStatus" rows={perf.data.serving.recentAssessments} columns={[
                  { key: 'mlStatus', label: 'ML status', render: (r) => <Badge value={r.mlStatus} /> },
                  { key: 'count', label: 'Assessments', className: 'text-right', render: (r) => formatNum(r.count) },
                  { key: 'lat', label: 'Avg end-to-end latency', className: 'text-right', render: (r) => `${r.avgLatencyMs} ms` },
                ]} />
              </Card>
            </div>
          </>
        )}
      </DataState>

      <div className="mt-6"><DriftPanel /></div>

      <Card className="mt-6" title="Registered model versions" bodyClass="p-0">
        <DataState loading={versions.loading} error={versions.error} onRetry={versions.reload} empty={!versions.data?.length}>
          <Table rowKey="version" rows={versions.data || []} columns={[
            { key: 'v', label: 'Version', render: (v) => <span className="font-mono text-xs">{v.version}</span> },
            { key: 'alg', label: 'Algorithm', render: (v) => v.algorithm },
            { key: 'fs', label: 'Features', render: (v) => v.featureSet },
            { key: 'pr', label: 'Test PR-AUC', className: 'text-right', render: (v) => f3(v.metrics?.test?.at_val_max_f1_threshold?.pr_auc) },
            { key: 'st', label: 'Status', render: (v) => (v.isActive ? <Badge value="OK" /> : v.deployable ? <span className="text-xs text-slate-500">inactive</span> : <span className="text-xs text-rose-300" title={v.notes}>not deployable</span>) },
            { key: 't', label: 'Trained', render: (v) => <span className="text-xs">{formatDate(v.trainedAt, false)}</span> },
          ]} />
        </DataState>
      </Card>
    </>
  )
}
