import { useEffect, useState } from 'react'
import { useParams, useNavigate, Link } from 'react-router-dom'
import { ArrowLeft, MapPin, Clock, DollarSign, Users, Globe, Edit } from 'lucide-react'
import Badge, { statusColor } from '../components/Badge'
import api from '../lib/api'
import toast from 'react-hot-toast'

export default function JobDetail() {
  const { id } = useParams()
  const navigate = useNavigate()
  const [job, setJob] = useState(null)
  const [applications, setApplications] = useState([])
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    Promise.all([
      api.get(`/jobs/${id}`),
      api.get(`/jobs/${id}/applications`),
    ]).then(([j, a]) => {
      setJob(j.data)
      setApplications(a.data.data || [])
    }).finally(() => setLoading(false))
  }, [id])

  const handlePublish = async () => {
    try { await api.post(`/jobs/${id}/publish`); toast.success('Job published'); setJob({ ...job, status: 'published' }) } catch {}
  }

  if (loading) return <div className="flex items-center justify-center h-64"><div className="w-8 h-8 border-4 border-indigo-500 border-t-transparent rounded-full animate-spin" /></div>
  if (!job) return <p className="text-gray-500">Job not found.</p>

  return (
    <div className="space-y-6 max-w-5xl">
      <div className="flex items-center gap-3">
        <button onClick={() => navigate(-1)} className="p-2 rounded-lg text-gray-400 hover:text-gray-600 hover:bg-gray-100"><ArrowLeft size={18} /></button>
        <div className="flex-1">
          <h1 className="text-2xl font-bold text-gray-900">{job.title}</h1>
          <p className="text-gray-500 text-sm">{job.department} • {job.organization?.name}</p>
        </div>
        <div className="flex gap-2">
          {job.status === 'draft' && (
            <button onClick={handlePublish} className="px-4 py-2 bg-green-600 text-white text-sm font-medium rounded-lg hover:bg-green-700">Publish</button>
          )}
          <button onClick={() => navigate(`/applications?job_id=${id}`)} className="inline-flex items-center gap-2 px-3 py-2 text-sm border border-gray-200 rounded-lg text-gray-600 hover:bg-gray-50">
            <Users size={15} /> {applications.length} Applications
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2 space-y-5">
          <div className="bg-white rounded-xl border border-gray-100 shadow-sm p-6">
            <div className="flex items-center justify-between mb-5">
              <Badge label={job.status} color={statusColor(job.status)} />
              {job.visa_sponsorship && <Badge label="Visa Sponsorship Available" color="green" />}
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-4 mb-6 pb-6 border-b border-gray-100">
              {[
                { icon: MapPin, label: 'Location', val: job.location || '—' },
                { icon: Globe, label: 'Remote', val: job.remote_options?.replace('_',' ') || '—' },
                { icon: Clock, label: 'Type', val: job.employment_type?.replace('_',' ') || '—' },
                { icon: DollarSign, label: 'Salary', val: job.salary_min && job.salary_max ? `€${Number(job.salary_min).toLocaleString()} – €${Number(job.salary_max).toLocaleString()}` : '—' },
                { icon: Users, label: 'Min. Experience', val: job.min_years_experience ? `${job.min_years_experience} years` : '—' },
              ].map(({ icon: Icon, label, val }) => (
                <div key={label} className="flex items-start gap-2">
                  <Icon size={15} className="text-gray-400 mt-0.5 flex-shrink-0" />
                  <div>
                    <p className="text-xs text-gray-400">{label}</p>
                    <p className="text-sm font-medium text-gray-800 capitalize">{val}</p>
                  </div>
                </div>
              ))}
            </div>
            {job.description && (
              <div className="mb-5">
                <h3 className="text-sm font-semibold text-gray-700 mb-2">Description</h3>
                <p className="text-sm text-gray-600 leading-relaxed whitespace-pre-line">{job.description}</p>
              </div>
            )}
            {job.requirements && (
              <div>
                <h3 className="text-sm font-semibold text-gray-700 mb-2">Requirements</h3>
                <p className="text-sm text-gray-600 leading-relaxed whitespace-pre-line">{job.requirements}</p>
              </div>
            )}
          </div>
        </div>

        <div className="space-y-5">
          <div className="bg-white rounded-xl border border-gray-100 shadow-sm p-5">
            <h3 className="text-sm font-semibold text-gray-700 mb-3">Applications ({applications.length})</h3>
            <div className="space-y-2">
              {applications.slice(0, 8).map(app => (
                <Link key={app.id} to={`/applications/${app.id}`} className="flex items-center justify-between py-1.5 hover:bg-gray-50 rounded-lg px-1 -mx-1">
                  <span className="text-sm text-gray-700">{app.candidate_name}</span>
                  <Badge label={app.stage} color={statusColor(app.stage)} />
                </Link>
              ))}
              {applications.length > 8 && <Link to={`/applications?job_id=${id}`} className="text-xs text-indigo-600 hover:underline">View all {applications.length} →</Link>}
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}
