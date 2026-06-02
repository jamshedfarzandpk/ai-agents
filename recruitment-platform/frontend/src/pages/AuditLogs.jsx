import { useEffect, useState, useCallback } from 'react'
import { Search, Shield, Download } from 'lucide-react'
import Table from '../components/Table'
import Pagination from '../components/Pagination'
import api from '../lib/api'

export default function AuditLogs() {
  const [data, setData] = useState([])
  const [meta, setMeta] = useState(null)
  const [loading, setLoading] = useState(true)
  const [search, setSearch] = useState('')
  const [page, setPage] = useState(1)
  const [actionFilter, setActionFilter] = useState('')

  const load = useCallback(() => {
    setLoading(true)
    api.get('/audit-logs', { params: { page, search, action: actionFilter, per_page: 20 } })
      .then(r => { setData(r.data.data); setMeta(r.data.meta) })
      .finally(() => setLoading(false))
  }, [page, search, actionFilter])

  useEffect(() => { load() }, [load])

  const actorTypeColor = (t) => t === 'ai_agent' ? 'text-purple-600 bg-purple-50' : t === 'system' ? 'text-orange-600 bg-orange-50' : 'text-blue-600 bg-blue-50'

  const columns = [
    { key: 'occurred_at', label: 'Time', render: v => v ? (
      <span className="text-xs text-gray-500 whitespace-nowrap">{new Date(v).toLocaleString()}</span>
    ) : '—'},
    { key: 'actor_name', label: 'Actor', render: (v, row) => (
      <div className="flex items-center gap-1.5">
        <span className={`px-1.5 py-0.5 text-xs rounded font-medium ${actorTypeColor(row.actor_type)}`}>{row.actor_type || 'user'}</span>
        <span className="text-sm text-gray-700">{v || 'System'}</span>
      </div>
    )},
    { key: 'action', label: 'Action', render: v => (
      <code className="text-xs bg-gray-100 px-2 py-0.5 rounded text-gray-700">{v}</code>
    )},
    { key: 'subject_type', label: 'Subject', render: (v, row) => v ? (
      <span className="text-sm text-gray-600">{v} <span className="text-gray-400 text-xs">#{row.subject_id?.slice(0,8)}</span></span>
    ) : '—'},
    { key: 'ip_address', label: 'IP', render: v => <span className="text-xs text-gray-400 font-mono">{v || '—'}</span> },
  ]

  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-slate-100 flex items-center justify-center">
            <Shield size={20} className="text-slate-600" />
          </div>
          <div>
            <h1 className="text-2xl font-bold text-gray-900">Audit Logs</h1>
            <p className="text-gray-500 text-sm mt-0.5">Immutable record of all platform activity</p>
          </div>
        </div>
        <button className="inline-flex items-center gap-2 px-3 py-2 text-sm border border-gray-200 rounded-lg text-gray-600 hover:bg-gray-50">
          <Download size={14} /> Export CSV
        </button>
      </div>

      <div className="bg-yellow-50 border border-yellow-200 rounded-xl px-4 py-3 text-sm text-yellow-800 flex items-center gap-2">
        <Shield size={14} className="flex-shrink-0" />
        Audit logs are immutable — no records can be edited or deleted. All entries include actor, action, timestamp and IP.
      </div>

      <div className="bg-white rounded-xl border border-gray-100 shadow-sm overflow-hidden">
        <div className="p-4 border-b border-gray-100 flex gap-3 flex-wrap">
          <div className="relative flex-1 min-w-48">
            <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
            <input value={search} onChange={e => { setSearch(e.target.value); setPage(1) }}
              placeholder="Search actions..."
              className="w-full pl-9 pr-4 py-2 text-sm border border-gray-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500 bg-gray-50" />
          </div>
          <select value={actionFilter} onChange={e => { setActionFilter(e.target.value); setPage(1) }}
            className="px-3 py-2 text-sm border border-gray-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500">
            <option value="">All Actions</option>
            {['auth.login.success','auth.login.failed','candidate.created','candidate.updated','candidate.deleted',
              'job.created','job.published','application.stage.changed','ai_task.reviewed','gdpr.erasure.completed'].map(a => (
              <option key={a} value={a}>{a}</option>
            ))}
          </select>
        </div>
        <Table columns={columns} data={data} loading={loading} />
        <Pagination meta={meta} onPageChange={setPage} />
      </div>
    </div>
  )
}
