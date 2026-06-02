import { useEffect, useState, useCallback } from 'react'
import { Plus, Search, Building2, Trash2 } from 'lucide-react'
import Table from '../components/Table'
import Badge, { statusColor } from '../components/Badge'
import Modal from '../components/Modal'
import Pagination from '../components/Pagination'
import api from '../lib/api'
import toast from 'react-hot-toast'

const EMPTY = { name: '', slug: '', plan: 'starter', gdpr_dpo_email: '', data_retention_days: 730, billing_email: '' }

export default function Organizations() {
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
    api.get('/organizations', { params: { page, search, per_page: 15 } })
      .then(r => { setData(r.data.data); setMeta(r.data.meta) })
      .finally(() => setLoading(false))
  }, [page, search])

  useEffect(() => { load() }, [load])

  const openCreate = () => { setEditId(null); setForm(EMPTY); setFormErrors({}); setShowModal(true) }
  const openEdit = (row) => { setEditId(row.id); setForm({...EMPTY,...row}); setFormErrors({}); setShowModal(true) }

  const handleSave = async (e) => {
    e.preventDefault()
    setSaving(true)
    setFormErrors({})
    try {
      if (editId) { await api.put(`/organizations/${editId}`, form); toast.success('Updated') }
      else { await api.post('/organizations', form); toast.success('Created') }
      setShowModal(false); load()
    } catch (err) {
      if (err.response?.status === 422) setFormErrors(err.response.data.errors || {})
    } finally { setSaving(false) }
  }

  const handleDelete = async () => {
    try { await api.delete(`/organizations/${deleteId}`); toast.success('Deleted'); setDeleteId(null); load() } catch {}
  }

  const columns = [
    { key: 'name', label: 'Organization', render: (v, row) => (
      <div className="flex items-center gap-2">
        <div className="w-8 h-8 rounded-lg bg-indigo-100 flex items-center justify-center text-indigo-700 font-bold text-xs">
          {v?.[0]?.toUpperCase()}
        </div>
        <div>
          <p className="font-medium text-gray-900">{v}</p>
          <p className="text-xs text-gray-400">{row.slug}</p>
        </div>
      </div>
    )},
    { key: 'plan', label: 'Plan', render: v => <Badge label={v} color={v === 'enterprise' ? 'purple' : v === 'professional' ? 'blue' : 'gray'} /> },
    { key: 'status', label: 'Status', render: v => <Badge label={v || 'active'} color={statusColor(v || 'active')} /> },
    { key: 'users_count', label: 'Users', render: v => v ?? 0 },
    { key: 'jobs_count', label: 'Jobs', render: v => v ?? 0 },
    { key: 'candidates_count', label: 'Candidates', render: v => v ?? 0 },
    { key: 'created_at', label: 'Created', render: v => v ? new Date(v).toLocaleDateString() : '—' },
    { key: 'id', label: 'Actions', render: (_, row) => (
      <div className="flex gap-1" onClick={e => e.stopPropagation()}>
        <button onClick={() => openEdit(row)} className="px-2 py-1 text-xs text-gray-500 hover:text-blue-600 rounded-lg hover:bg-blue-50">Edit</button>
        <button onClick={() => setDeleteId(row.id)} className="p-1.5 text-gray-400 hover:text-red-600 rounded-lg hover:bg-red-50"><Trash2 size={14} /></button>
      </div>
    )},
  ]

  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">Organizations</h1>
          <p className="text-gray-500 text-sm mt-0.5">{meta?.total ?? 0} organizations</p>
        </div>
        <button onClick={openCreate} className="inline-flex items-center gap-2 px-4 py-2 bg-indigo-600 text-white text-sm font-medium rounded-lg hover:bg-indigo-700">
          <Plus size={16} /> Add Organization
        </button>
      </div>

      <div className="bg-white rounded-xl border border-gray-100 shadow-sm overflow-hidden">
        <div className="p-4 border-b border-gray-100">
          <div className="relative max-w-sm">
            <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
            <input value={search} onChange={e => { setSearch(e.target.value); setPage(1) }}
              placeholder="Search organizations..."
              className="w-full pl-9 pr-4 py-2 text-sm border border-gray-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500 bg-gray-50" />
          </div>
        </div>
        <Table columns={columns} data={data} loading={loading} />
        <Pagination meta={meta} onPageChange={setPage} />
      </div>

      <Modal open={showModal} onClose={() => setShowModal(false)} title={editId ? 'Edit Organization' : 'Add Organization'} size="lg">
        <form onSubmit={handleSave} className="grid grid-cols-2 gap-4">
          {[['name','Name',true],['slug','Slug',true],['gdpr_dpo_email','DPO Email'],['billing_email','Billing Email']].map(([n,l,req]) => (
            <div key={n}>
              <label className="block text-sm font-medium text-gray-700 mb-1">{l}{req&&' *'}</label>
              <input value={form[n]||''} onChange={e=>setForm({...form,[n]:e.target.value})} required={req}
                className={`w-full px-3 py-2 text-sm border rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500 ${formErrors[n]?'border-red-400':'border-gray-200'}`} />
              {formErrors[n]&&<p className="text-red-500 text-xs mt-0.5">{formErrors[n][0]}</p>}
            </div>
          ))}
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Plan</label>
            <select value={form.plan} onChange={e=>setForm({...form,plan:e.target.value})}
              className="w-full px-3 py-2 text-sm border border-gray-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500">
              {['starter','professional','enterprise'].map(p=><option key={p} value={p} className="capitalize">{p}</option>)}
            </select>
          </div>
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Data Retention (days)</label>
            <input type="number" value={form.data_retention_days} onChange={e=>setForm({...form,data_retention_days:+e.target.value})}
              className="w-full px-3 py-2 text-sm border border-gray-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500" />
          </div>
          <div className="col-span-2 flex justify-end gap-3 pt-2 border-t border-gray-100">
            <button type="button" onClick={()=>setShowModal(false)} className="px-4 py-2 text-sm border border-gray-200 rounded-lg text-gray-600">Cancel</button>
            <button type="submit" disabled={saving} className="px-5 py-2 bg-indigo-600 text-white text-sm font-medium rounded-lg hover:bg-indigo-700 disabled:opacity-60">
              {saving?'Saving...':editId?'Save Changes':'Create'}
            </button>
          </div>
        </form>
      </Modal>

      <Modal open={!!deleteId} onClose={()=>setDeleteId(null)} title="Delete Organization" size="sm">
        <p className="text-gray-600 text-sm">Delete this organization and all related data? This cannot be undone.</p>
        <div className="flex justify-end gap-3 mt-6">
          <button onClick={()=>setDeleteId(null)} className="px-4 py-2 text-sm border border-gray-200 rounded-lg text-gray-600">Cancel</button>
          <button onClick={handleDelete} className="px-4 py-2 bg-red-600 text-white text-sm font-medium rounded-lg hover:bg-red-700">Delete</button>
        </div>
      </Modal>
    </div>
  )
}
