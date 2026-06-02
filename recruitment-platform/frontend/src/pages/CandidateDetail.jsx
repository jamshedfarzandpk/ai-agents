import { useEffect, useState } from 'react'
import { useParams, Link, useNavigate } from 'react-router-dom'
import { ArrowLeft, Mail, Phone, MapPin, Globe, Edit, Trash2, Bot, FileText, Star } from 'lucide-react'
import Badge, { statusColor } from '../components/Badge'
import Modal from '../components/Modal'
import api from '../lib/api'
import toast from 'react-hot-toast'

export default function CandidateDetail() {
  const { id } = useParams()
  const navigate = useNavigate()
  const [candidate, setCandidate] = useState(null)
  const [applications, setApplications] = useState([])
  const [loading, setLoading] = useState(true)
  const [showEdit, setShowEdit] = useState(false)
  const [form, setForm] = useState({})
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    Promise.all([
      api.get(`/candidates/${id}`),
      api.get(`/candidates/${id}/applications`),
    ]).then(([c, a]) => {
      setCandidate(c.data)
      setApplications(a.data.data || [])
      setForm(c.data)
    }).finally(() => setLoading(false))
  }, [id])

  const handleSave = async (e) => {
    e.preventDefault()
    setSaving(true)
    try {
      const res = await api.put(`/candidates/${id}`, form)
      setCandidate(res.data)
      setShowEdit(false)
      toast.success('Candidate updated')
    } catch {} finally { setSaving(false) }
  }

  const handleTriggerAI = async (type) => {
    try {
      await api.post(`/candidates/${id}/ai-tasks`, { type })
      toast.success(`${type.replace('_', ' ')} task created`)
    } catch {}
  }

  if (loading) return (
    <div className="flex items-center justify-center h-64">
      <div className="w-8 h-8 border-4 border-indigo-500 border-t-transparent rounded-full animate-spin" />
    </div>
  )

  if (!candidate) return <p className="text-gray-500">Candidate not found.</p>

  const profile = candidate.profile || {}

  return (
    <div className="space-y-6 max-w-5xl">
      <div className="flex items-center gap-3">
        <button onClick={() => navigate(-1)} className="p-2 rounded-lg text-gray-400 hover:text-gray-600 hover:bg-gray-100 transition-colors">
          <ArrowLeft size={18} />
        </button>
        <div className="flex-1">
          <h1 className="text-2xl font-bold text-gray-900">{candidate.first_name} {candidate.last_name}</h1>
          <p className="text-gray-500 text-sm">{candidate.seniority_level} • {candidate.experience_years} years experience</p>
        </div>
        <div className="flex gap-2">
          <button onClick={() => handleTriggerAI('cv_parse')} className="inline-flex items-center gap-2 px-3 py-2 text-sm border border-indigo-200 text-indigo-600 rounded-lg hover:bg-indigo-50 transition-colors">
            <Bot size={15} /> Parse CV
          </button>
          <button onClick={() => setShowEdit(true)} className="inline-flex items-center gap-2 px-3 py-2 text-sm bg-indigo-600 text-white rounded-lg hover:bg-indigo-700 transition-colors">
            <Edit size={15} /> Edit
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Left: Profile */}
        <div className="lg:col-span-2 space-y-5">
          <div className="bg-white rounded-xl border border-gray-100 shadow-sm p-6">
            <div className="flex items-start gap-4 mb-6">
              <div className="w-16 h-16 rounded-full bg-indigo-100 flex items-center justify-center text-indigo-700 font-bold text-xl">
                {candidate.first_name?.[0]}{candidate.last_name?.[0]}
              </div>
              <div>
                <h2 className="text-lg font-semibold text-gray-900">{candidate.first_name} {candidate.last_name}</h2>
                <div className="flex flex-wrap gap-3 mt-2 text-sm text-gray-500">
                  <span className="flex items-center gap-1"><Mail size={13} />{candidate.email}</span>
                  {candidate.phone && <span className="flex items-center gap-1"><Phone size={13} />{candidate.phone}</span>}
                  {candidate.current_location && <span className="flex items-center gap-1"><MapPin size={13} />{candidate.current_location}</span>}
                </div>
                <div className="flex flex-wrap gap-2 mt-3">
                  <Badge label={candidate.seniority_level || 'Unknown'} color="indigo" />
                  <Badge label={candidate.ai_parse_status || 'pending'} color={statusColor(candidate.ai_parse_status)} />
                  {candidate.requires_sponsorship && <Badge label="Visa Required" color="orange" />}
                  {candidate.gdpr_consent_given && <Badge label="GDPR Consent" color="green" />}
                </div>
              </div>
            </div>
            {profile.summary && (
              <div className="mb-5">
                <h3 className="text-sm font-semibold text-gray-700 mb-2">Summary</h3>
                <p className="text-sm text-gray-600 leading-relaxed">{profile.summary}</p>
              </div>
            )}
            {profile.skills?.length > 0 && (
              <div className="mb-5">
                <h3 className="text-sm font-semibold text-gray-700 mb-2">Skills</h3>
                <div className="flex flex-wrap gap-2">
                  {profile.skills.map((s, i) => (
                    <span key={i} className="px-2.5 py-1 bg-gray-100 text-gray-700 text-xs rounded-full">{typeof s === 'string' ? s : s.name}</span>
                  ))}
                </div>
              </div>
            )}
            {profile.work_experience?.length > 0 && (
              <div>
                <h3 className="text-sm font-semibold text-gray-700 mb-3">Work Experience</h3>
                <div className="space-y-3">
                  {profile.work_experience.map((exp, i) => (
                    <div key={i} className="border-l-2 border-indigo-200 pl-3">
                      <p className="text-sm font-medium text-gray-900">{exp.title}</p>
                      <p className="text-xs text-gray-500">{exp.company} • {exp.start_date} – {exp.end_date || 'Present'}</p>
                      {exp.description && <p className="text-xs text-gray-600 mt-1">{exp.description}</p>}
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Right: Applications + Stats */}
        <div className="space-y-5">
          <div className="bg-white rounded-xl border border-gray-100 shadow-sm p-5">
            <h3 className="text-sm font-semibold text-gray-700 mb-3">Applications</h3>
            {applications.length === 0 ? (
              <p className="text-xs text-gray-400">No applications yet</p>
            ) : applications.map(app => (
              <Link key={app.id} to={`/applications/${app.id}`} className="flex items-center justify-between py-2 hover:bg-gray-50 rounded-lg px-1 -mx-1 transition-colors">
                <div>
                  <p className="text-sm font-medium text-gray-800">{app.job_title}</p>
                  <p className="text-xs text-gray-400">{app.applied_at}</p>
                </div>
                <Badge label={app.stage} color={statusColor(app.stage)} />
              </Link>
            ))}
          </div>
          <div className="bg-white rounded-xl border border-gray-100 shadow-sm p-5">
            <h3 className="text-sm font-semibold text-gray-700 mb-3">AI Score</h3>
            {candidate.ranking_score ? (
              <div className="text-center">
                <div className="text-4xl font-bold text-indigo-600">{(candidate.ranking_score * 100).toFixed(0)}%</div>
                <p className="text-xs text-gray-400 mt-1">Average match score</p>
                <div className="flex items-center justify-center gap-1 mt-2">
                  {[1,2,3,4,5].map(s => (
                    <Star key={s} size={14} fill={s <= Math.round(candidate.ranking_score * 5) ? '#6366f1' : 'none'} stroke="#6366f1" />
                  ))}
                </div>
              </div>
            ) : <p className="text-xs text-gray-400">Not ranked yet</p>}
          </div>
        </div>
      </div>

      {/* Edit Modal */}
      <Modal open={showEdit} onClose={() => setShowEdit(false)} title="Edit Candidate" size="lg">
        <form onSubmit={handleSave} className="grid grid-cols-2 gap-4">
          {[['first_name','First Name'],['last_name','Last Name'],['email','Email'],['phone','Phone'],['current_location','Location'],['nationality','Nationality']].map(([n,l]) => (
            <div key={n}>
              <label className="block text-sm font-medium text-gray-700 mb-1">{l}</label>
              <input value={form[n] || ''} onChange={e => setForm({...form,[n]:e.target.value})}
                className="w-full px-3 py-2 text-sm border border-gray-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500" />
            </div>
          ))}
          <div className="col-span-2 flex justify-end gap-3 pt-2 border-t border-gray-100 mt-2">
            <button type="button" onClick={() => setShowEdit(false)} className="px-4 py-2 text-sm border border-gray-200 rounded-lg text-gray-600">Cancel</button>
            <button type="submit" disabled={saving} className="px-5 py-2 bg-indigo-600 text-white text-sm font-medium rounded-lg hover:bg-indigo-700 disabled:opacity-60">
              {saving ? 'Saving...' : 'Save Changes'}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  )
}
