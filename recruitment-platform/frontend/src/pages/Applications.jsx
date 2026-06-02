import { useEffect, useState, useCallback } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { Plus, Search, Trash2, Eye } from 'lucide-react'
import Table from '../components/Table'
import Badge, { statusColor } from '../components/Badge'
import Modal from '../components/Modal'
import Pagination from '../components/Pagination'
import api from '../lib/api'
import toast from 'react-hot-toast'

const STAGES = ['applied','screening','phone_review','technical','interview','offer','hired','rejected']
const EMPTY = { job_id: '', candidate_id: '', source: 'direct', stage: 'applied' }

export default function Applications() {
  const navigate = useNavigate()
  const [params] = useSearchParams()
  const jobFilter = params.get('job_id') || ''
  const [data, setData] = useState([])
  const [meta, setMeta] = useState(null)
  const [loading, setLoading] = useState(true)
  const [search, setSearch] = useState('')
  const [stageFilter, setStageFilter] = useState('')
  const [page, setPage] = useState(1)
  const [showModal, setShowModal] = useState(false)
  const [form, setForm] = useState(EMPTY)
  const [saving, setSaving] = useState(false)
  const [deleteId, setDeleteId] = useState(null)
  const [jobs, setJobs] = useState([])
  const [candidates, setCandidates] = useState([])
  const [formErrors, setFormErrors] = useState({})

  const load = useCallback(() => {
    setLoading(true)
    api.get('/applications', { params: { page, search, stage: stageFilter, job_id: jobFilter, per_page: 15 } })
      .then(r => { setData(r.data.data); setMeta(r.data.meta) })
      .finally(() => setLoading(false))
  }, [page, search, stageFilter, jobFilter])

  useEffect(() => { load() }, [load])
  useEffect(() => {
    api.get('/jobs?per_page=100&status=published').then(r => setJobs(r.data.data || []))
    api.get('/candidates?per_page=100').then(r => setCandidates(r.data.data || []))
  }, [])

  const handleSave = async (e) => {
    e.preventDefault()
    setSaving(true)
    setFormErrors({})
    try {
      await api.post('/applications', form)
      toast.success('Application created')
      setShowModal(false)
      load()
    } catch (err) {
      if (err.response?.status === 422) setFormErrors(err.response.data.errors || {})
    } finally { setSaving(false) }
  }

  const handleStageChange = async (appId, newStage) => {
    try {
      await api.patch(`/applications/${appId}/stage`, { stage: newStage })
      toast.success('Stage updated')
      load()
    } catch {}
  }

  const handleDelete = async () => {
    try { await api.delete(`/applications/${deleteId}`); toast.success('Deleted'); setDeleteId(null); load() } catch {}
  }

  const columns = [
    { key: 'candidate_name', label: 'Candidate', render: (v, row) => (
      <div className="flex items-center gap-2">
        <div className="w-8 h-8 rounded-full bg-indigo-100 flex items-center justify-center text-indigo-700 font-semibold text-xs flex-shrink-0">
          {v?.[0]?.toUpperCase()}
        </div>
        <span className="font-medium text-gray-900">{v}</span>
      </div>
    )},
    { key: 'job_title', label: 'Job' },
    { key: 'stage', label: 'Stage', render: (v, row) => (
      <select value={v} onChange={e => { e.stopPropagation(); handleStageChange(row.id, e.target.value) }}
        onClick={e => e.stopPropagation()}
        className="text-xs border border-gray-200 rounded-lg px-2 py-1 focus:outline-none focus:ring-2 focus:ring-indigo-500">
        {STAGES.map(s => <option key={s} value={s} className="capitalize">{s.replace('_',' ')}</option>)}
      </select>
    )},
    { key: 'ranking_score', label: 'AI Score', render: v => v ? (
      <div className="flex items-center gap-1.5">
        <div className="w-16 h-1.5 bg-gray-200 rounded-full overflow-hidden">
          <div className="h-full bg-indigo-500 rounded-full" style={{ width: `${v * 100}%` }} />
        </div>
        <span className="text-xs text-gray-600">{(v * 100).toFixed(0)}%</span>
      </div>
    ) : '—'},
    { key: 'ai_recommendation', label: 'AI Rec.', render: v => v ? <Badge label={v} color={v === 'invite' ? 'green' : v === 'reject' ? 'red' : 'yellow'} /> : '—' },
    { key: 'applied_at', label: 'Applied', render: v => v ? new Date(v).toLocaleDateString() : '—' },
    { key: 'id', label: 'Actions', render: (_, row) => (
      <div className="flex gap-1" onClick={e => e.stopPropagation()}>
        <button onClick={() => navigate(`/applications/${row.id}`)} className="p-1.5 text-gray-400 hover:text-indigo-600 rounded-lg hover:bg-indigo-50"><Eye size={15} /></button>
        <button onClick={() => setDeleteId(row.id)} className="p-1.5 text-gray-400 hover:text-red-600 rounded-lg hover:bg-red-50"><Trash2 size={15} /></button>
      </div>
    )},
  ]

  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">Applications</h1>
          <p className="text-gray-500 text-sm mt-0.5">{meta?.total ?? 0} total applications</p>
        </div>
        <button onClick={() => { setForm(EMPTY); setFormErrors({}); setShowModal(true) }}
          className="inline-flex items-center gap-2 px-4 py-2 bg-indigo-600 text-white text-sm font-medium rounded-lg hover:bg-indigo-700">
          <Plus size={16} /> New Application
        </button>
      </div>

      <div className="bg-white rounded-xl border border-gray-100 shadow-sm overflow-hidden">
        <div className="p-4 border-b border-gray-100 flex gap-3 flex-wrap">
          <div className="relative flex-1 min-w-48">
            <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
            <input value={search} onChange={e => { setSearch(e.target.value); setPage(1) }}
              placeholder="Search applications..."
              className="w-full pl-9 pr-4 py-2 text-sm border border-gray-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500 bg-gray-50" />
          </div>
          <select value={stageFilter} onChange={e => { setStageFilter(e.target.value); setPage(1) }}
            className="px-3 py-2 text-sm border border-gray-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500">
            <option value="">All Stages</option>
            {STAGES.map(s => <option key={s} value={s} className="capitalize">{s.replace('_',' ')}</option>)}
          </select>
        </div>
        <Table columns={columns} data={data} loading={loading} onRowClick={row => navigate(`/applications/${row.id}`)} />
        <Pagination meta={meta} onPageChange={setPage} />
      </div>

      <Modal open={showModal} onClose={() => setShowModal(false)} title="New Application" size="md">
        <form onSubmit={handleSave} className="space-y-4">
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Job *</label>
            <select value={form.job_id} onChange={e => setForm({...form,job_id:e.target.value})} required
              className={`w-full px-3 py-2 text-sm border rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500 ${formErrors.job_id ? 'border-red-400' : 'border-gray-200'}`}>
              <option value="">Select a job...</option>
              {jobs.map(j => <option key={j.id} value={j.id}>{j.title}</option>)}
            </select>
          </div>
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Candidate *</label>
            <select value={form.candidate_id} onChange={e => setForm({...form,candidate_id:e.target.value})} required
              className={`w-full px-3 py-2 text-sm border rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500 ${formErrors.candidate_id ? 'border-red-400' : 'border-gray-200'}`}>
              <option value="">Select a candidate...</option>
              {candidates.map(c => <option key={c.id} value={c.id}>{c.first_name} {c.last_name}</option>)}
            </select>
          </div>
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Source</label>
            <select value={form.source} onChange={e => setForm({...form,source:e.target.value})}
              className="w-full px-3 py-2 text-sm border border-gray-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500">
              {['direct','linkedin','referral','agency','job_board','other'].map(s => <option key={s} value={s}>{s.replace('_',' ')}</option>)}
            </select>
          </div>
          <div className="flex justify-end gap-3 pt-2 border-t border-gray-100">
            <button type="button" onClick={() => setShowModal(false)} className="px-4 py-2 text-sm border border-gray-200 rounded-lg text-gray-600">Cancel</button>
            <button type="submit" disabled={saving} className="px-5 py-2 bg-indigo-600 text-white text-sm font-medium rounded-lg hover:bg-indigo-700 disabled:opacity-60">
              {saving ? 'Creating...' : 'Create Application'}
            </button>
          </div>
        </form>
      </Modal>

      <Modal open={!!deleteId} onClose={() => setDeleteId(null)} title="Delete Application" size="sm">
        <p className="text-gray-600 text-sm">Delete this application? This cannot be undone.</p>
        <div className="flex justify-end gap-3 mt-6">
          <button onClick={() => setDeleteId(null)} className="px-4 py-2 text-sm border border-gray-200 rounded-lg text-gray-600">Cancel</button>
          <button onClick={handleDelete} className="px-4 py-2 bg-red-600 text-white text-sm font-medium rounded-lg hover:bg-red-700">Delete</button>
        </div>
      </Modal>
    </div>
  )
}
