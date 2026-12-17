import { useState } from 'react'
import useApi from '../hooks/useApi'
import { userApi } from '../api/endpoints'
import { errorMessage } from '../api/client'
import { useAuth } from '../context/AuthContext'
import { Badge, Button, Card, DataState, Input, Notice, PageHeader, Pagination, Select, Table } from '../components/ui'
import { formatDate } from '../utils/format'

export default function Users() {
  const { user: me } = useAuth()
  const [q, setQ] = useState('')
  const [role, setRole] = useState('')
  const [page, setPage] = useState(1)
  const [msg, setMsg] = useState(null)
  const res = useApi(() => userApi.list({ page, limit: 20, ...(q && { q }), ...(role && { role }) }), [q, role, page])

  const update = async (u, body) => {
    setMsg(null)
    try { await userApi.update(u._id, body); await res.reload({ silent: true }); setMsg({ tone: 'ok', text: `${u.name} updated` }) } catch (err) { setMsg({ tone: 'error', text: errorMessage(err) }) }
  }

  return (
    <>
      <PageHeader title="User management" subtitle="Admins can change roles and disable accounts. Disabled users are signed out on their next request." />
      {msg && <div className="mb-4"><Notice tone={msg.tone}>{msg.text}</Notice></div>}
      <div className="mb-4 flex gap-3">
        <Input className="w-64" placeholder="Search name or email" value={q} onChange={(e) => { setQ(e.target.value); setPage(1) }} />
        <Select className="w-40" value={role} onChange={(e) => { setRole(e.target.value); setPage(1) }} placeholder="Any role" options={['ADMIN', 'ANALYST']} />
      </div>
      <Card bodyClass="p-0">
        <DataState loading={res.loading} error={res.error} onRetry={res.reload} empty={!res.data?.length}>
          <Table rows={res.data || []} columns={[
            { key: 'name', label: 'Name', render: (u) => <span className="text-slate-200">{u.name}{u._id === me._id && <span className="ml-2 text-xs text-slate-500">(you)</span>}</span> },
            { key: 'email', label: 'Email', render: (u) => <span className="text-xs">{u.email}</span> },
            { key: 'role', label: 'Role', render: (u) => <Badge value={u.role} /> },
            { key: 'active', label: 'Status', render: (u) => (u.isActive ? <span className="text-xs text-emerald-400">active</span> : <span className="text-xs text-rose-400">disabled</span>) },
            { key: 'last', label: 'Last login', render: (u) => <span className="text-xs text-slate-500">{formatDate(u.lastLoginAt)}</span> },
            { key: 'act', label: '', render: (u) => u._id !== me._id && (
              <div className="flex justify-end gap-2">
                <Button variant="secondary" className="px-2 py-1 text-xs" onClick={() => update(u, { role: u.role === 'ADMIN' ? 'ANALYST' : 'ADMIN' })}>{u.role === 'ADMIN' ? 'Make analyst' : 'Make admin'}</Button>
                <Button variant={u.isActive ? 'danger' : 'secondary'} className="px-2 py-1 text-xs" onClick={() => update(u, { isActive: !u.isActive })}>{u.isActive ? 'Disable' : 'Enable'}</Button>
              </div>
            ) },
          ]} />
          <Pagination meta={res.meta} onPage={setPage} />
        </DataState>
      </Card>
    </>
  )
}
