import { useEffect, useState, useCallback } from 'react'
import { useNavigate } from 'react-router-dom'
import { Plus, Search } from 'lucide-react'
import Table from '../components/Table'
import Badge, { statusColor } from '../components/Badge'
import Pagination from '../components/Pagination'
import Modal from '../components/Modal'
import api from '../lib/api'
import toast from 'react-hot-toast'

export default function Interviews() {
  const navigate = useNavigate()
  const [data, setData] = useState([])
  const [meta, setMeta] = useState(null)
  const [loading, setLoading] = useState(true)
  const [search, setSearch] = useState('')
  const [page, setPage] = useState(1)
  const [showModal, setShowModal] = useState(false)
  const [form, setForm] = useState({ application_id: '', type: 'ai_first_round', template: 'mixed', language: 'en', max_questions: 10 })
  const [applications, setApplications] = useState([])
  const [saving, setSaving] = useState(false)

  const load = useCallback(() => {
    setLoading(true)
    api.get('/interviews', { params: { page, search, per_page: 15 } })
      .then(r => { setData(r.data.data); setMeta(r.data.meta) })
      .finally(() => setLoading(false))
  }, [page, search])

  useEffect(() => { load() }, [load])
  useEffect(() => {
    api.get('/applications?per_page=100').then(r => setApplications(r.data.data || []))
  }, [])

  const handleCreate = async (e) => {
    e.preventDefault()
    setSaving(true)
    try {
      await api.post('/interviews', form)
      toast.success('Interview session created')
      setShowModal(false)
      load()
    } catch {} finally { setSaving(false) }
  }

  const columns = [
    { key: 'candidate_name', label: 'Candidate' },
    { key: 'job_title', label: 'Job' },
    { key: 'type', label: 'Type', render: v => <Badge label={v?.replace('_',' ')} color="blue" /> },
    { key: 'template', label: 'Template', render: v => <Badge label={v} color="purple" /> },
    { key: 'overall_score', label: 'Score', render: v => v ? (
      <div className="flex items-center gap-1.5">
        <div className="w-16 h-1.5 bg-gray-200 rounded-full">
          <div className="h-full bg-indigo-500 rounded-full" style={{ width: `${v * 100}%` }} />
        </div>
        <span className="text-xs">{(v * 100).toFixed(0)}%</span>
      </div>
    ) : '—'},
    { key: 'recommendation', label: 'Recommendation', render: v => v ? <Badge label={v} color={v === 'proceed' ? 'green' : v === 'reject' ? 'red' : 'yellow'} /> : '—' },
    { key: 'status', label: 'Status', render: v => <Badge label={v || 'scheduled'} color={statusColor(v)} /> },
    { key: 'scheduled_at', label: 'Scheduled', render: v => v ? new Date(v).toLocaleDateString() : '—' },
  ]

  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">Interviews</h1>
          <p className="text-gray-500 text-sm mt-0.5">{meta?.total ?? 0} interview sessions</p>
        </div>
        <button onClick={() => setShowModal(true)}
          className="inline-flex items-center gap-2 px-4 py-2 bg-indigo-600 text-white text-sm font-medium rounded-lg hover:bg-indigo-700">
          <Plus size={16} /> Schedule Interview
        </button>
      </div>

      <div className="bg-white rounded-xl border border-gray-100 shadow-sm overflow-hidden">
        <div className="p-4 border-b border-gray-100">
          <div className="relative max-w-sm">
            <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
            <input value={search} onChange={e => { setSearch(e.target.value); setPage(1) }}
              placeholder="Search interviews..."
              className="w-full pl-9 pr-4 py-2 text-sm border border-gray-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500 bg-gray-50" />
          </div>
        </div>
        <Table columns={columns} data={data} loading={loading} />
        <Pagination meta={meta} onPageChange={setPage} />
      </div>

      <Modal open={showModal} onClose={() => setShowModal(false)} title="Schedule Interview" size="md">
        <form onSubmit={handleCreate} className="space-y-4">
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Application *</label>
            <select value={form.application_id} onChange={e => setForm({...form,application_id:e.target.value})} required
              className="w-full px-3 py-2 text-sm border border-gray-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500">
              <option value="">Select application...</option>
              {applications.map(a => <option key={a.id} value={a.id}>{a.candidate_name} — {a.job_title}</option>)}
            </select>
          </div>
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">Interview Type</label>
              <select value={form.type} onChange={e => setForm({...form,type:e.target.value})}
                className="w-full px-3 py-2 text-sm border border-gray-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500">
                {['ai_first_round','human','panel'].map(t => <option key={t} value={t}>{t.replace('_',' ')}</option>)}
              </select>
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">Template</label>
              <select value={form.template} onChange={e => setForm({...form,template:e.target.value})}
                className="w-full px-3 py-2 text-sm border border-gray-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500">
                {['technical','behavioural','mixed'].map(t => <option key={t} value={t}>{t}</option>)}
              </select>
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">Language</label>
              <select value={form.language} onChange={e => setForm({...form,language:e.target.value})}
                className="w-full px-3 py-2 text-sm border border-gray-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500">
                {[['en','English'],['de','German'],['fr','French'],['es','Spanish'],['nl','Dutch'],['pl','Polish']].map(([v,l]) => <option key={v} value={v}>{l}</option>)}
              </select>
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">Max Questions</label>
              <input type="number" min={5} max={20} value={form.max_questions} onChange={e => setForm({...form,max_questions:+e.target.value})}
                className="w-full px-3 py-2 text-sm border border-gray-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500" />
            </div>
          </div>
          <div className="flex justify-end gap-3 pt-2 border-t border-gray-100">
            <button type="button" onClick={() => setShowModal(false)} className="px-4 py-2 text-sm border border-gray-200 rounded-lg text-gray-600">Cancel</button>
            <button type="submit" disabled={saving} className="px-5 py-2 bg-indigo-600 text-white text-sm font-medium rounded-lg hover:bg-indigo-700 disabled:opacity-60">
              {saving ? 'Creating...' : 'Create Interview'}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  )
}
