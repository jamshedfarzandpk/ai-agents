import { useEffect, useState, useCallback } from 'react'
import { useNavigate } from 'react-router-dom'
import { Plus, Search, Filter, Trash2, Eye, Globe, MapPin } from 'lucide-react'
import Table from '../components/Table'
import Badge, { statusColor } from '../components/Badge'
import Modal from '../components/Modal'
import Pagination from '../components/Pagination'
import api from '../lib/api'
import toast from 'react-hot-toast'

const EMPTY = { title: '', department: '', location: '', country_code: 'GB', employment_type: 'full_time', remote_options: 'hybrid', seniority_level: '', min_years_experience: 0, salary_min: '', salary_max: '', salary_currency: 'EUR', visa_sponsorship: false, description: '', requirements: '', status: 'draft' }

export default function Jobs() {
  const navigate = useNavigate()
  const [data, setData] = useState([])
  const [meta, setMeta] = useState(null)
  const [loading, setLoading] = useState(true)
  const [search, setSearch] = useState('')
  const [page, setPage] = useState(1)
  const [statusFilter, setStatusFilter] = useState('')
  const [showModal, setShowModal] = useState(false)
  const [form, setForm] = useState(EMPTY)
  const [formErrors, setFormErrors] = useState({})
  const [saving, setSaving] = useState(false)
  const [editId, setEditId] = useState(null)
  const [deleteId, setDeleteId] = useState(null)

  const load = useCallback(() => {
    setLoading(true)
    api.get('/jobs', { params: { page, search, status: statusFilter, per_page: 15 } })
      .then(r => { setData(r.data.data); setMeta(r.data.meta) })
      .finally(() => setLoading(false))
  }, [page, search, statusFilter])

  useEffect(() => { load() }, [load])

  const openCreate = () => { setEditId(null); setForm(EMPTY); setFormErrors({}); setShowModal(true) }
  const openEdit = (row) => { setEditId(row.id); setForm({ ...EMPTY, ...row }); setFormErrors({}); setShowModal(true) }

  const handleSave = async (e) => {
    e.preventDefault()
    setSaving(true)
    setFormErrors({})
    try {
      if (editId) {
        await api.put(`/jobs/${editId}`, form)
        toast.success('Job updated')
      } else {
        await api.post('/jobs', form)
        toast.success('Job created')
      }
      setShowModal(false)
      load()
    } catch (err) {
      if (err.response?.status === 422) setFormErrors(err.response.data.errors || {})
    } finally { setSaving(false) }
  }

  const handlePublish = async (id) => {
    try { await api.post(`/jobs/${id}/publish`); toast.success('Job published'); load() } catch {}
  }

  const handleDelete = async () => {
    try { await api.delete(`/jobs/${deleteId}`); toast.success('Job deleted'); setDeleteId(null); load() } catch {}
  }

  const columns = [
    { key: 'title', label: 'Job Title', render: (v, row) => (
      <div>
        <p className="font-medium text-gray-900">{v}</p>
        <p className="text-xs text-gray-400">{row.department}</p>
      </div>
    )},
    { key: 'location', label: 'Location', render: (v, row) => (
      <span className="flex items-center gap-1 text-gray-600"><MapPin size={13} />{v || '—'}</span>
    )},
    { key: 'remote_options', label: 'Remote', render: v => v ? <Badge label={v.replace('_',' ')} color="blue" /> : '—' },
    { key: 'employment_type', label: 'Type', render: v => v ? <Badge label={v.replace('_',' ')} color="gray" /> : '—' },
    { key: 'visa_sponsorship', label: 'Visa', render: v => v ? <Badge label="Yes" color="green" /> : <Badge label="No" color="gray" /> },
    { key: 'status', label: 'Status', render: v => <Badge label={v} color={statusColor(v)} /> },
    { key: 'id', label: 'Actions', render: (_, row) => (
      <div className="flex items-center gap-1" onClick={e => e.stopPropagation()}>
        <button onClick={() => navigate(`/jobs/${row.id}`)} className="p-1.5 text-gray-400 hover:text-indigo-600 rounded-lg hover:bg-indigo-50"><Eye size={15} /></button>
        {row.status === 'draft' && <button onClick={() => handlePublish(row.id)} className="px-2 py-1 text-xs font-medium text-green-600 hover:bg-green-50 rounded-lg transition-colors">Publish</button>}
        <button onClick={() => openEdit(row)} className="p-1.5 text-xs font-medium text-gray-500 hover:text-blue-600 rounded-lg hover:bg-blue-50">Edit</button>
        <button onClick={() => setDeleteId(row.id)} className="p-1.5 text-gray-400 hover:text-red-600 rounded-lg hover:bg-red-50"><Trash2 size={15} /></button>
      </div>
    )},
  ]

  const F = ({ name, label, children, required }) => (
    <div>
      <label className="block text-sm font-medium text-gray-700 mb-1">{label}{required && ' *'}</label>
      {children}
      {formErrors[name] && <p className="text-red-500 text-xs mt-0.5">{formErrors[name][0]}</p>}
    </div>
  )

  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">Jobs</h1>
          <p className="text-gray-500 text-sm mt-0.5">{meta?.total ?? 0} total jobs</p>
        </div>
        <button onClick={openCreate} className="inline-flex items-center gap-2 px-4 py-2 bg-indigo-600 text-white text-sm font-medium rounded-lg hover:bg-indigo-700 transition-colors">
          <Plus size={16} /> Post Job
        </button>
      </div>

      <div className="bg-white rounded-xl border border-gray-100 shadow-sm overflow-hidden">
        <div className="p-4 border-b border-gray-100 flex gap-3 flex-wrap">
          <div className="relative flex-1 min-w-48">
            <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
            <input value={search} onChange={e => { setSearch(e.target.value); setPage(1) }}
              placeholder="Search jobs..."
              className="w-full pl-9 pr-4 py-2 text-sm border border-gray-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500 bg-gray-50" />
          </div>
          <select value={statusFilter} onChange={e => { setStatusFilter(e.target.value); setPage(1) }}
            className="px-3 py-2 text-sm border border-gray-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500 bg-white">
            <option value="">All Statuses</option>
            {['draft','published','paused','closed'].map(s => <option key={s} value={s} className="capitalize">{s}</option>)}
          </select>
        </div>
        <Table columns={columns} data={data} loading={loading} onRowClick={row => navigate(`/jobs/${row.id}`)} />
        <Pagination meta={meta} onPageChange={setPage} />
      </div>

      {/* Job Modal */}
      <Modal open={showModal} onClose={() => setShowModal(false)} title={editId ? 'Edit Job' : 'Create Job'} size="xl">
        <form onSubmit={handleSave} className="grid grid-cols-2 gap-4">
          <div className="col-span-2">
            <F name="title" label="Job Title" required>
              <input value={form.title} onChange={e => setForm({...form,title:e.target.value})} required
                className="w-full px-3 py-2 text-sm border border-gray-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500" />
            </F>
          </div>
          <F name="department" label="Department">
            <input value={form.department || ''} onChange={e => setForm({...form,department:e.target.value})}
              className="w-full px-3 py-2 text-sm border border-gray-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500" />
          </F>
          <F name="location" label="Location">
            <input value={form.location || ''} onChange={e => setForm({...form,location:e.target.value})}
              className="w-full px-3 py-2 text-sm border border-gray-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500" />
          </F>
          <F name="employment_type" label="Employment Type">
            <select value={form.employment_type} onChange={e => setForm({...form,employment_type:e.target.value})}
              className="w-full px-3 py-2 text-sm border border-gray-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500">
              {['full_time','part_time','contract','freelance'].map(t => <option key={t} value={t}>{t.replace('_',' ')}</option>)}
            </select>
          </F>
          <F name="remote_options" label="Remote Options">
            <select value={form.remote_options} onChange={e => setForm({...form,remote_options:e.target.value})}
              className="w-full px-3 py-2 text-sm border border-gray-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500">
              {['on_site','hybrid','remote'].map(t => <option key={t} value={t}>{t.replace('_',' ')}</option>)}
            </select>
          </F>
          <F name="salary_min" label="Salary Min (EUR)">
            <input type="number" value={form.salary_min || ''} onChange={e => setForm({...form,salary_min:e.target.value})}
              className="w-full px-3 py-2 text-sm border border-gray-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500" />
          </F>
          <F name="salary_max" label="Salary Max (EUR)">
            <input type="number" value={form.salary_max || ''} onChange={e => setForm({...form,salary_max:e.target.value})}
              className="w-full px-3 py-2 text-sm border border-gray-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500" />
          </F>
          <div className="col-span-2">
            <F name="description" label="Job Description">
              <textarea value={form.description || ''} onChange={e => setForm({...form,description:e.target.value})} rows={3}
                className="w-full px-3 py-2 text-sm border border-gray-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500 resize-none" />
            </F>
          </div>
          <div className="col-span-2">
            <F name="requirements" label="Requirements">
              <textarea value={form.requirements || ''} onChange={e => setForm({...form,requirements:e.target.value})} rows={3}
                className="w-full px-3 py-2 text-sm border border-gray-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500 resize-none" />
            </F>
          </div>
          <div className="flex items-center gap-3">
            <input type="checkbox" id="visa_job" checked={!!form.visa_sponsorship} onChange={e => setForm({...form,visa_sponsorship:e.target.checked})} className="w-4 h-4 text-indigo-600 rounded" />
            <label htmlFor="visa_job" className="text-sm text-gray-700">Offers Visa Sponsorship</label>
          </div>
          <div className="col-span-2 flex justify-end gap-3 pt-2 border-t border-gray-100">
            <button type="button" onClick={() => setShowModal(false)} className="px-4 py-2 text-sm border border-gray-200 rounded-lg text-gray-600">Cancel</button>
            <button type="submit" disabled={saving} className="px-5 py-2 bg-indigo-600 text-white text-sm font-medium rounded-lg hover:bg-indigo-700 disabled:opacity-60">
              {saving ? 'Saving...' : editId ? 'Save Changes' : 'Create Job'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Delete Confirm */}
      <Modal open={!!deleteId} onClose={() => setDeleteId(null)} title="Delete Job" size="sm">
        <p className="text-gray-600 text-sm">Are you sure you want to delete this job posting?</p>
        <div className="flex justify-end gap-3 mt-6">
          <button onClick={() => setDeleteId(null)} className="px-4 py-2 text-sm border border-gray-200 rounded-lg text-gray-600">Cancel</button>
          <button onClick={handleDelete} className="px-4 py-2 bg-red-600 text-white text-sm font-medium rounded-lg hover:bg-red-700">Delete</button>
        </div>
      </Modal>
    </div>
  )
}
