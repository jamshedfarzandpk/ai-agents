import { useEffect, useState } from 'react'
import { useParams, useNavigate, Link } from 'react-router-dom'
import { ArrowLeft, Bot, MessageSquare, Star, ChevronRight } from 'lucide-react'
import Badge, { statusColor } from '../components/Badge'
import api from '../lib/api'
import toast from 'react-hot-toast'

const STAGES = ['applied','screening','phone_review','technical','interview','offer','hired','rejected']

export default function ApplicationDetail() {
  const { id } = useParams()
  const navigate = useNavigate()
  const [app, setApp] = useState(null)
  const [loading, setLoading] = useState(true)
  const [notes, setNotes] = useState('')
  const [savingNotes, setSavingNotes] = useState(false)

  useEffect(() => {
    api.get(`/applications/${id}`).then(r => {
      setApp(r.data)
      setNotes(r.data.recruiter_notes || '')
    }).finally(() => setLoading(false))
  }, [id])

  const handleStageChange = async (stage) => {
    try {
      const res = await api.patch(`/applications/${id}/stage`, { stage })
      setApp({ ...app, stage })
      toast.success('Stage updated')
    } catch {}
  }

  const handleSaveNotes = async () => {
    setSavingNotes(true)
    try {
      await api.patch(`/applications/${id}/notes`, { notes })
      toast.success('Notes saved')
    } finally { setSavingNotes(false) }
  }

  const triggerRanking = async () => {
    try {
      await api.post(`/applications/${id}/rank`)
      toast.success('Ranking task created')
    } catch {}
  }

  if (loading) return <div className="flex items-center justify-center h-64"><div className="w-8 h-8 border-4 border-indigo-500 border-t-transparent rounded-full animate-spin" /></div>
  if (!app) return <p className="text-gray-500">Application not found.</p>

  const stageIdx = STAGES.indexOf(app.stage)

  return (
    <div className="space-y-6 max-w-5xl">
      <div className="flex items-center gap-3">
        <button onClick={() => navigate(-1)} className="p-2 rounded-lg text-gray-400 hover:text-gray-600 hover:bg-gray-100"><ArrowLeft size={18} /></button>
        <div className="flex-1">
          <h1 className="text-2xl font-bold text-gray-900">{app.candidate_name}</h1>
          <div className="flex items-center gap-2 mt-1 text-sm text-gray-500">
            <Link to={`/jobs/${app.job_id}`} className="hover:text-indigo-600">{app.job_title}</Link>
            <ChevronRight size={14} />
            <Badge label={app.stage} color={statusColor(app.stage)} />
          </div>
        </div>
        <div className="flex gap-2">
          <button onClick={triggerRanking} className="inline-flex items-center gap-2 px-3 py-2 text-sm border border-indigo-200 text-indigo-600 rounded-lg hover:bg-indigo-50">
            <Bot size={15} /> Rank
          </button>
        </div>
      </div>

      {/* Stage pipeline */}
      <div className="bg-white rounded-xl border border-gray-100 shadow-sm p-6">
        <h3 className="text-sm font-semibold text-gray-700 mb-4">Pipeline Progress</h3>
        <div className="flex items-center gap-0 overflow-x-auto pb-2">
          {STAGES.map((s, i) => {
            const done = i < stageIdx
            const active = i === stageIdx
            const isReject = s === 'rejected'
            return (
              <div key={s} className="flex items-center flex-shrink-0">
                <button
                  onClick={() => handleStageChange(s)}
                  className={`px-3 py-1.5 text-xs font-medium rounded-lg transition-colors whitespace-nowrap
                    ${active ? (isReject ? 'bg-red-600 text-white' : 'bg-indigo-600 text-white')
                      : done ? 'bg-indigo-100 text-indigo-700'
                      : 'bg-gray-100 text-gray-500 hover:bg-gray-200'}`}
                >
                  {s.replace('_', ' ')}
                </button>
                {i < STAGES.length - 1 && <div className={`w-4 h-0.5 ${done ? 'bg-indigo-300' : 'bg-gray-200'}`} />}
              </div>
            )
          })}
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2 space-y-5">
          {/* AI Assessment */}
          {(app.ranking_score || app.ai_recommendation || app.ai_reasoning) && (
            <div className="bg-white rounded-xl border border-gray-100 shadow-sm p-6">
              <div className="flex items-center gap-2 mb-4">
                <Bot size={18} className="text-indigo-600" />
                <h3 className="text-sm font-semibold text-gray-900">AI Assessment</h3>
              </div>
              <div className="flex items-center gap-6 mb-4">
                {app.ranking_score && (
                  <div className="text-center">
                    <div className="text-3xl font-bold text-indigo-600">{(app.ranking_score * 100).toFixed(0)}%</div>
                    <p className="text-xs text-gray-400 mt-0.5">Match Score</p>
                  </div>
                )}
                {app.ai_recommendation && (
                  <Badge label={app.ai_recommendation} color={app.ai_recommendation === 'invite' ? 'green' : app.ai_recommendation === 'reject' ? 'red' : 'yellow'} />
                )}
              </div>
              {app.ai_reasoning && <p className="text-sm text-gray-600 bg-gray-50 rounded-lg p-3 leading-relaxed">{app.ai_reasoning}</p>}
            </div>
          )}

          {/* Recruiter Notes */}
          <div className="bg-white rounded-xl border border-gray-100 shadow-sm p-6">
            <h3 className="text-sm font-semibold text-gray-700 mb-3">Recruiter Notes</h3>
            <textarea value={notes} onChange={e => setNotes(e.target.value)} rows={4} placeholder="Add notes about this candidate..."
              className="w-full px-3 py-2 text-sm border border-gray-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500 resize-none" />
            <div className="flex justify-end mt-3">
              <button onClick={handleSaveNotes} disabled={savingNotes} className="px-4 py-2 bg-indigo-600 text-white text-sm font-medium rounded-lg hover:bg-indigo-700 disabled:opacity-60">
                {savingNotes ? 'Saving...' : 'Save Notes'}
              </button>
            </div>
          </div>
        </div>

        <div className="space-y-5">
          <div className="bg-white rounded-xl border border-gray-100 shadow-sm p-5">
            <h3 className="text-sm font-semibold text-gray-700 mb-3">Details</h3>
            <div className="space-y-2 text-sm">
              {[
                ['Source', app.source?.replace('_', ' ')],
                ['Applied', app.applied_at ? new Date(app.applied_at).toLocaleDateString() : '—'],
                ['Last Updated', app.updated_at ? new Date(app.updated_at).toLocaleDateString() : '—'],
              ].map(([k, v]) => (
                <div key={k} className="flex justify-between">
                  <span className="text-gray-500">{k}</span>
                  <span className="text-gray-800 font-medium capitalize">{v || '—'}</span>
                </div>
              ))}
            </div>
            <div className="mt-4 pt-4 border-t border-gray-100">
              <Link to={`/candidates/${app.candidate_id}`} className="text-sm text-indigo-600 hover:underline">View Candidate Profile →</Link>
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}
