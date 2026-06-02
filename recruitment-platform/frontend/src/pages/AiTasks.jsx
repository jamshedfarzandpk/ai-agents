import { useEffect, useState, useCallback } from 'react'
import { CheckCircle, XCircle, Clock, Bot, RefreshCw } from 'lucide-react'
import Table from '../components/Table'
import Badge, { statusColor } from '../components/Badge'
import Pagination from '../components/Pagination'
import Modal from '../components/Modal'
import api from '../lib/api'
import toast from 'react-hot-toast'

export default function AiTasks() {
  const [data, setData] = useState([])
  const [meta, setMeta] = useState(null)
  const [loading, setLoading] = useState(true)
  const [page, setPage] = useState(1)
  const [statusFilter, setStatusFilter] = useState('')
  const [reviewTask, setReviewTask] = useState(null)
  const [decision, setDecision] = useState({ approved: true, notes: '' })
  const [submitting, setSubmitting] = useState(false)

  const load = useCallback(() => {
    setLoading(true)
    api.get('/ai-tasks', { params: { page, status: statusFilter, per_page: 15 } })
      .then(r => { setData(r.data.data); setMeta(r.data.meta) })
      .finally(() => setLoading(false))
  }, [page, statusFilter])

  useEffect(() => { load() }, [load])

  const handleReview = async () => {
    setSubmitting(true)
    try {
      await api.post(`/ai-tasks/${reviewTask.id}/review`, decision)
      toast.success(`Task ${decision.approved ? 'approved' : 'rejected'}`)
      setReviewTask(null)
      load()
    } catch {} finally { setSubmitting(false) }
  }

  const handleRetry = async (id) => {
    try { await api.post(`/ai-tasks/${id}/retry`); toast.success('Task retried'); load() } catch {}
  }

  const statusIcon = (s) => {
    if (s === 'completed') return <CheckCircle size={14} className="text-green-500" />
    if (s === 'failed') return <XCircle size={14} className="text-red-500" />
    if (s === 'awaiting_review') return <Clock size={14} className="text-yellow-500" />
    return <Bot size={14} className="text-blue-500" />
  }

  const columns = [
    { key: 'type', label: 'Type', render: v => (
      <div className="flex items-center gap-1.5">
        <Bot size={14} className="text-indigo-500" />
        <span className="capitalize text-gray-700">{v?.replace('_',' ')}</span>
      </div>
    )},
    { key: 'entity_type', label: 'Entity', render: (v, row) => (
      <span className="text-gray-600 capitalize">{v} #{row.entity_id?.slice(0,8)}</span>
    )},
    { key: 'status', label: 'Status', render: v => (
      <div className="flex items-center gap-1.5">
        {statusIcon(v)}
        <Badge label={v?.replace('_',' ')} color={statusColor(v)} />
      </div>
    )},
    { key: 'requires_human_review', label: 'Review Needed', render: v => v ? <Badge label="Yes" color="yellow" /> : <Badge label="No" color="green" /> },
    { key: 'attempts', label: 'Attempts' },
    { key: 'created_at', label: 'Created', render: v => v ? new Date(v).toLocaleString() : '—' },
    { key: 'id', label: 'Actions', render: (_, row) => (
      <div className="flex gap-1" onClick={e => e.stopPropagation()}>
        {row.status === 'awaiting_review' && (
          <button onClick={() => setReviewTask(row)} className="px-2 py-1 text-xs font-medium bg-yellow-50 text-yellow-700 rounded-lg hover:bg-yellow-100 border border-yellow-200">Review</button>
        )}
        {row.status === 'failed' && (
          <button onClick={() => handleRetry(row.id)} className="p-1.5 text-gray-400 hover:text-blue-600 rounded-lg hover:bg-blue-50">
            <RefreshCw size={14} />
          </button>
        )}
      </div>
    )},
  ]

  const pending = data.filter(t => t.status === 'awaiting_review').length

  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">AI Tasks</h1>
          <p className="text-gray-500 text-sm mt-0.5">{meta?.total ?? 0} total tasks • {pending} awaiting review</p>
        </div>
        <button onClick={load} className="inline-flex items-center gap-2 px-3 py-2 text-sm border border-gray-200 rounded-lg text-gray-600 hover:bg-gray-50">
          <RefreshCw size={14} /> Refresh
        </button>
      </div>

      {pending > 0 && (
        <div className="bg-yellow-50 border border-yellow-200 rounded-xl p-4 flex items-center gap-3">
          <Clock size={18} className="text-yellow-600 flex-shrink-0" />
          <div>
            <p className="text-sm font-semibold text-yellow-800">{pending} task{pending > 1 ? 's' : ''} awaiting human review</p>
            <p className="text-xs text-yellow-600">These AI tasks have low confidence and need your approval before proceeding.</p>
          </div>
          <button onClick={() => setStatusFilter('awaiting_review')} className="ml-auto text-xs font-medium text-yellow-700 hover:underline">Filter →</button>
        </div>
      )}

      <div className="bg-white rounded-xl border border-gray-100 shadow-sm overflow-hidden">
        <div className="p-4 border-b border-gray-100 flex gap-3">
          <select value={statusFilter} onChange={e => { setStatusFilter(e.target.value); setPage(1) }}
            className="px-3 py-2 text-sm border border-gray-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500">
            <option value="">All Statuses</option>
            {['pending','processing','completed','failed','awaiting_review','approved','rejected'].map(s => (
              <option key={s} value={s} className="capitalize">{s.replace('_',' ')}</option>
            ))}
          </select>
        </div>
        <Table columns={columns} data={data} loading={loading} />
        <Pagination meta={meta} onPageChange={setPage} />
      </div>

      {/* Review Modal */}
      <Modal open={!!reviewTask} onClose={() => setReviewTask(null)} title="Human Review — AI Task" size="md">
        {reviewTask && (
          <div className="space-y-4">
            <div className="bg-gray-50 rounded-lg p-4 text-sm space-y-2">
              <div className="flex justify-between"><span className="text-gray-500">Task Type</span><span className="font-medium capitalize">{reviewTask.type?.replace('_',' ')}</span></div>
              <div className="flex justify-between"><span className="text-gray-500">Entity</span><span className="font-medium capitalize">{reviewTask.entity_type}</span></div>
              <div className="flex justify-between"><span className="text-gray-500">Attempts</span><span className="font-medium">{reviewTask.attempts}</span></div>
            </div>
            <div>
              <p className="text-sm font-medium text-gray-700 mb-3">Decision</p>
              <div className="flex gap-3">
                <button onClick={() => setDecision({...decision, approved: true})}
                  className={`flex-1 py-2.5 text-sm font-medium rounded-lg border transition-colors ${decision.approved ? 'bg-green-600 text-white border-green-600' : 'border-gray-200 text-gray-600 hover:bg-gray-50'}`}>
                  ✓ Approve
                </button>
                <button onClick={() => setDecision({...decision, approved: false})}
                  className={`flex-1 py-2.5 text-sm font-medium rounded-lg border transition-colors ${!decision.approved ? 'bg-red-600 text-white border-red-600' : 'border-gray-200 text-gray-600 hover:bg-gray-50'}`}>
                  ✗ Reject
                </button>
              </div>
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">Notes (optional)</label>
              <textarea value={decision.notes} onChange={e => setDecision({...decision,notes:e.target.value})} rows={3}
                placeholder="Add review notes..."
                className="w-full px-3 py-2 text-sm border border-gray-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500 resize-none" />
            </div>
            <div className="flex justify-end gap-3 pt-2 border-t border-gray-100">
              <button onClick={() => setReviewTask(null)} className="px-4 py-2 text-sm border border-gray-200 rounded-lg text-gray-600">Cancel</button>
              <button onClick={handleReview} disabled={submitting}
                className={`px-5 py-2 text-white text-sm font-medium rounded-lg disabled:opacity-60 ${decision.approved ? 'bg-green-600 hover:bg-green-700' : 'bg-red-600 hover:bg-red-700'}`}>
                {submitting ? 'Submitting...' : decision.approved ? 'Approve Task' : 'Reject Task'}
              </button>
            </div>
          </div>
        )}
      </Modal>
    </div>
  )
}
