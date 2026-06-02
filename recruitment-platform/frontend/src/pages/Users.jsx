import { useEffect, useState, useCallback } from 'react'
import { Plus, Search, Trash2, Shield } from 'lucide-react'
import Table from '../components/Table'
import Badge, { statusColor } from '../components/Badge'
import Modal from '../components/Modal'
import Pagination from '../components/Pagination'
import api from '../lib/api'
import toast from 'react-hot-toast'

const ROLES = ['super_admin','org_admin','recruiter','hiring_manager','read_only']
const EMPTY = { name: '', email: '', password: '', role: 'recruiter', org_id: '' }

export default function Users() {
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
  const [orgs, setOrgs] = useState([])

  const load = useCallback(() => {
    setLoading(true)
    api.get('/users', { params: { page, search, per_page: 15 } })
      .then(r => { setData(r.data.data); setMeta(r.data.meta) })
      .finally(() => setLoading(false))
  }, [page, search])

  useEffect(() => { load() }, [load])
  useEffect(() => { api.get('/organizations?per_page=100').then(r => setOrgs(r.data.data || [])) }, [])

  const openCreate = () => { setEditId(null); setForm(EMPTY); setFormErrors({}); setShowModal(true) }
  const openEdit = (row) => { setEditId(row.id); setForm({...EMPTY,...row,password:''}); setFormErrors({}); setShowModal(true) }

  const handleSave = async (e) => {
    e.preventDefault()
    setSaving(true)
    setFormErrors({})
    const payload = editId ? { ...form } : form
    if (editId && !payload.password) delete payload.password
    try {
      if (editId) { await api.put(`/users/${editId}`, payload); toast.success('User updated') }
      else { await api.post('/users', payload); toast.success('User created') }
      setShowModal(false); load()
    } catch (err) {
      if (err.response?.status === 422) setFormErrors(err.response.data.errors || {})
    } finally { setSaving(false) }
  }

  const handleDelete = async () => {
    try { await api.delete(`/users/${deleteId}`); toast.success('Deleted'); setDeleteId(null); load() } catch {}
  }

  const roleColor = (r) => ({ super_admin:'purple', org_admin:'indigo', recruiter:'blue', hiring_manager:'green', read_only:'gray' }[r] || 'gray')

  const columns = [
    { key: 'name', label: 'Name', render: (v, row) => (
      <div className="flex items-center gap-2">
        <div className="w-8 h-8 rounded-full bg-indigo-100 flex items-center justify-center text-indigo-700 font-bold text-xs">{v?.[0]?.toUpperCase()}</div>
        <div>
          <p className="font-medium text-gray-900">{v}</p>
          <p className="text-xs text-gray-400">{row.email}</p>
        </div>
      </div>
    )},
    { key: 'role', label: 'Role', render: v => <Badge label={v?.replace('_',' ')} color={roleColor(v)} /> },
    { key: 'org_name', label: 'Organization' },
    { key: 'status', label: 'Status', render: v => <Badge label={v||'active'} color={statusColor(v||'active')} /> },
    { key: 'last_login_at', label: 'Last Login', render: v => v ? new Date(v).toLocaleDateString() : 'Never' },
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
          <h1 className="text-2xl font-bold text-gray-900">Users</h1>
          <p className="text-gray-500 text-sm mt-0.5">{meta?.total ?? 0} users</p>
        </div>
        <button onClick={openCreate} className="inline-flex items-center gap-2 px-4 py-2 bg-indigo-600 text-white text-sm font-medium rounded-lg hover:bg-indigo-700">
          <Plus size={16} /> Add User
        </button>
      </div>

      <div className="bg-white rounded-xl border border-gray-100 shadow-sm overflow-hidden">
        <div className="p-4 border-b border-gray-100">
          <div className="relative max-w-sm">
            <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
            <input value={search} onChange={e => { setSearch(e.target.value); setPage(1) }}
              placeholder="Search users..."
              className="w-full pl-9 pr-4 py-2 text-sm border border-gray-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500 bg-gray-50" />
          </div>
        </div>
        <Table columns={columns} data={data} loading={loading} />
        <Pagination meta={meta} onPageChange={setPage} />
      </div>

      <Modal open={showModal} onClose={() => setShowModal(false)} title={editId ? 'Edit User' : 'Add User'} size="md">
        <form onSubmit={handleSave} className="space-y-4">
          {[['name','Full Name',true,'text'],['email','Email',true,'email'],['password',editId?'New Password (leave blank to keep)':'Password',!editId,'password']].map(([n,l,req,t]) => (
            <div key={n}>
              <label className="block text-sm font-medium text-gray-700 mb-1">{l}{req&&' *'}</label>
              <input type={t} value={form[n]||''} onChange={e=>setForm({...form,[n]:e.target.value})} required={req}
                className={`w-full px-3 py-2 text-sm border rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500 ${formErrors[n]?'border-red-400':'border-gray-200'}`} />
              {formErrors[n]&&<p className="text-red-500 text-xs mt-0.5">{formErrors[n][0]}</p>}
            </div>
          ))}
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">Role</label>
              <select value={form.role} onChange={e=>setForm({...form,role:e.target.value})}
                className="w-full px-3 py-2 text-sm border border-gray-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500">
                {ROLES.map(r=><option key={r} value={r}>{r.replace('_',' ')}</option>)}
              </select>
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">Organization</label>
              <select value={form.org_id||''} onChange={e=>setForm({...form,org_id:e.target.value})}
                className="w-full px-3 py-2 text-sm border border-gray-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500">
                <option value="">Select org...</option>
                {orgs.map(o=><option key={o.id} value={o.id}>{o.name}</option>)}
              </select>
            </div>
          </div>
          <div className="flex justify-end gap-3 pt-2 border-t border-gray-100">
            <button type="button" onClick={()=>setShowModal(false)} className="px-4 py-2 text-sm border border-gray-200 rounded-lg text-gray-600">Cancel</button>
            <button type="submit" disabled={saving} className="px-5 py-2 bg-indigo-600 text-white text-sm font-medium rounded-lg hover:bg-indigo-700 disabled:opacity-60">
              {saving?'Saving...':editId?'Save Changes':'Create User'}
            </button>
          </div>
        </form>
      </Modal>

      <Modal open={!!deleteId} onClose={()=>setDeleteId(null)} title="Delete User" size="sm">
        <p className="text-gray-600 text-sm">Delete this user account?</p>
        <div className="flex justify-end gap-3 mt-6">
          <button onClick={()=>setDeleteId(null)} className="px-4 py-2 text-sm border border-gray-200 rounded-lg text-gray-600">Cancel</button>
          <button onClick={handleDelete} className="px-4 py-2 bg-red-600 text-white text-sm font-medium rounded-lg hover:bg-red-700">Delete</button>
        </div>
      </Modal>
    </div>
  )
}
