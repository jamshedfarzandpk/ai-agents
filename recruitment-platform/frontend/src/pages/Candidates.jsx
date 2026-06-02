import { useEffect, useState, useCallback } from 'react'
import { useNavigate } from 'react-router-dom'
import { Plus, Search, Filter, Upload, Download, Trash2, Eye } from 'lucide-react'
import Table from '../components/Table'
import Badge, { statusColor } from '../components/Badge'
import Modal from '../components/Modal'
import Pagination from '../components/Pagination'
import api from '../lib/api'
import toast from 'react-hot-toast'

const EMPTY = { first_name: '', last_name: '', email: '', phone: '', current_location: '', seniority_level: '', experience_years: '', nationality: '', current_visa_status: '', requires_sponsorship: false, source: 'manual' }

export default function Candidates() {
  const navigate = useNavigate()
  const [data, setData] = useState([])
  const [meta, setMeta] = useState(null)
  const [loading, setLoading] = useState(true)
  const [search, setSearch] = useState('')
  const [page, setPage] = useState(1)
  const [showModal, setShowModal] = useState(false)
  const [form, setForm] = useState(EMPTY)
  const [formErrors, setFormErrors] = useState({})
  const [saving, setSaving] = useState(false)
  const [editId, setEditId] = useState(null)
  const [deleteId, setDeleteId] = useState(null)

  const load = useCallback(() => {
    setLoading(true)
    api.get('/candidates', { params: { page, search, per_page: 15 } })
      .then(r => { setData(r.data.data); setMeta(r.data.meta) })
      .finally(() => setLoading(false))
  }, [page, search])

  useEffect(() => { load() }, [load])

  const openCreate = () => { setEditId(null); setForm(EMPTY); setFormErrors({}); setShowModal(true) }
  const openEdit = (row) => { setEditId(row.id); setForm({ ...EMPTY, ...row }); setFormErrors({}); setShowModal(true) }

  const handleSave = async (e) => {
    e.preventDefault()
    setSaving(true)
    setFormErrors({})
    try {
      if (editId) {
        await api.put(`/candidates/${editId}`, form)
        toast.success('Candidate updated')
      } else {
        await api.post('/candidates', form)
        toast.success('Candidate created')
      }
      setShowModal(false)
      load()
    } catch (err) {
      if (err.response?.status === 422) setFormErrors(err.response.data.errors || {})
    } finally {
      setSaving(false)
    }
  }

  const handleDelete = async () => {
    try {
      await api.delete(`/candidates/${deleteId}`)
      toast.success('Candidate deleted')
      setDeleteId(null)
      load()
    } catch {}
  }

  const columns = [
    { key: 'first_name', label: 'Name', render: (_, row) => (
      <div className="flex items-center gap-2">
        <div className="w-8 h-8 rounded-full bg-indigo-100 flex items-center justify-center text-indigo-700 font-semibold text-xs flex-shrink-0">
          {row.first_name?.[0]?.toUpperCase()}{row.last_name?.[0]?.toUpperCase()}
        </div>
        <span className="font-medium text-gray-900">{row.first_name} {row.last_name}</span>
      </div>
    )},
    { key: 'email', label: 'Email' },
    { key: 'seniority_level', label: 'Seniority', render: v => v ? <Badge label={v} color="indigo" /> : '—' },
    { key: 'experience_years', label: 'Exp. Years', render: v => v ? `${v} yrs` : '—' },
    { key: 'current_location', label: 'Location' },
    { key: 'requires_sponsorship', label: 'Visa', render: v => v ? <Badge label="Required" color="orange" /> : <Badge label="Not needed" color="green" /> },
    { key: 'ai_parse_status', label: 'AI Status', render: v => <Badge label={v || 'pending'} color={statusColor(v)} /> },
    { key: 'id', label: 'Actions', render: (_, row) => (
      <div className="flex items-center gap-1" onClick={e => e.stopPropagation()}>
        <button onClick={() => navigate(`/candidates/${row.id}`)} className="p-1.5 text-gray-400 hover:text-indigo-600 rounded-lg hover:bg-indigo-50 transition-colors"><Eye size={15} /></button>
        <button onClick={() => openEdit(row)} className="p-1.5 text-gray-400 hover:text-blue-600 rounded-lg hover:bg-blue-50 transition-colors text-xs font-medium">Edit</button>
        <button onClick={() => setDeleteId(row.id)} className="p-1.5 text-gray-400 hover:text-red-600 rounded-lg hover:bg-red-50 transition-colors"><Trash2 size={15} /></button>
      </div>
    )},
  ]

  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">Candidates</h1>
          <p className="text-gray-500 text-sm mt-0.5">{meta?.total ?? 0} total candidates</p>
        </div>
        <div className="flex gap-2">
          <button className="inline-flex items-center gap-2 px-3 py-2 text-sm border border-gray-200 rounded-lg text-gray-600 hover:bg-gray-50 transition-colors">
            <Upload size={15} /> Import CSV
          </button>
          <button onClick={openCreate} className="inline-flex items-center gap-2 px-4 py-2 bg-indigo-600 text-white text-sm font-medium rounded-lg hover:bg-indigo-700 transition-colors">
            <Plus size={16} /> Add Candidate
          </button>
        </div>
      </div>

      <div className="bg-white rounded-xl border border-gray-100 shadow-sm overflow-hidden">
        <div className="p-4 border-b border-gray-100 flex gap-3">
          <div className="relative flex-1 max-w-sm">
            <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
            <input value={search} onChange={e => { setSearch(e.target.value); setPage(1) }}
              placeholder="Search candidates..."
              className="w-full pl-9 pr-4 py-2 text-sm border border-gray-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500 bg-gray-50" />
          </div>
          <button className="inline-flex items-center gap-2 px-3 py-2 text-sm border border-gray-200 rounded-lg text-gray-600 hover:bg-gray-50">
            <Filter size={14} /> Filter
          </button>
          <button className="inline-flex items-center gap-2 px-3 py-2 text-sm border border-gray-200 rounded-lg text-gray-600 hover:bg-gray-50">
            <Download size={14} /> Export
          </button>
        </div>
        <Table columns={columns} data={data} loading={loading} onRowClick={row => navigate(`/candidates/${row.id}`)} />
        <Pagination meta={meta} onPageChange={setPage} />
      </div>

      {/* Create/Edit Modal */}
      <Modal open={showModal} onClose={() => setShowModal(false)} title={editId ? 'Edit Candidate' : 'Add Candidate'} size="lg">
        <form onSubmit={handleSave} className="grid grid-cols-2 gap-4">
          {[
            { name: 'first_name', label: 'First Name', required: true },
            { name: 'last_name', label: 'Last Name', required: true },
            { name: 'email', label: 'Email', type: 'email', required: true },
            { name: 'phone', label: 'Phone' },
            { name: 'current_location', label: 'Location' },
            { name: 'nationality', label: 'Nationality' },
            { name: 'current_visa_status', label: 'Current Visa Status' },
            { name: 'experience_years', label: 'Years of Experience', type: 'number' },
          ].map(({ name, label, type = 'text', required }) => (
            <div key={name}>
              <label className="block text-sm font-medium text-gray-700 mb-1">{label}{required && ' *'}</label>
              <input
                type={type}
                value={form[name] || ''}
                onChange={e => setForm({ ...form, [name]: e.target.value })}
                required={required}
                className={`w-full px-3 py-2 text-sm border rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500 ${formErrors[name] ? 'border-red-400' : 'border-gray-200'}`}
              />
              {formErrors[name] && <p className="text-red-500 text-xs mt-0.5">{formErrors[name][0]}</p>}
            </div>
          ))}
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Seniority Level</label>
            <select value={form.seniority_level} onChange={e => setForm({ ...form, seniority_level: e.target.value })}
              className="w-full px-3 py-2 text-sm border border-gray-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500">
              <option value="">Select...</option>
              {['Junior', 'Mid', 'Senior', 'Lead', 'Principal', 'Executive'].map(l => <option key={l} value={l.toLowerCase()}>{l}</option>)}
            </select>
          </div>
          <div className="flex items-center gap-3 pt-4">
            <input type="checkbox" id="visa" checked={!!form.requires_sponsorship}
              onChange={e => setForm({ ...form, requires_sponsorship: e.target.checked })}
              className="w-4 h-4 text-indigo-600 rounded" />
            <label htmlFor="visa" className="text-sm text-gray-700">Requires Visa Sponsorship</label>
          </div>
          <div className="col-span-2 flex justify-end gap-3 pt-2 border-t border-gray-100">
            <button type="button" onClick={() => setShowModal(false)} className="px-4 py-2 text-sm border border-gray-200 rounded-lg text-gray-600 hover:bg-gray-50">Cancel</button>
            <button type="submit" disabled={saving} className="px-5 py-2 bg-indigo-600 text-white text-sm font-medium rounded-lg hover:bg-indigo-700 disabled:opacity-60 flex items-center gap-2">
              {saving && <span className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" />}
              {editId ? 'Save Changes' : 'Create Candidate'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Delete Confirm */}
      <Modal open={!!deleteId} onClose={() => setDeleteId(null)} title="Delete Candidate" size="sm">
        <p className="text-gray-600 text-sm">Are you sure you want to delete this candidate? This action cannot be undone.</p>
        <div className="flex justify-end gap-3 mt-6">
          <button onClick={() => setDeleteId(null)} className="px-4 py-2 text-sm border border-gray-200 rounded-lg text-gray-600 hover:bg-gray-50">Cancel</button>
          <button onClick={handleDelete} className="px-4 py-2 bg-red-600 text-white text-sm font-medium rounded-lg hover:bg-red-700">Delete</button>
        </div>
      </Modal>
    </div>
  )
}
