import { TrendingUp, TrendingDown } from 'lucide-react'

export default function StatCard({ title, value, icon: Icon, color = 'indigo', change, changePct }) {
  const colors = {
    indigo: 'bg-indigo-50 text-indigo-600',
    green:  'bg-green-50 text-green-600',
    blue:   'bg-blue-50 text-blue-600',
    orange: 'bg-orange-50 text-orange-600',
    purple: 'bg-purple-50 text-purple-600',
    red:    'bg-red-50 text-red-600',
  }
  const positive = change >= 0
  return (
    <div className="bg-white rounded-xl p-6 shadow-sm border border-gray-100 hover:shadow-md transition-shadow">
      <div className="flex items-center justify-between mb-4">
        <p className="text-sm font-medium text-gray-500">{title}</p>
        <div className={`w-10 h-10 rounded-xl flex items-center justify-center ${colors[color] || colors.indigo}`}>
          <Icon size={20} />
        </div>
      </div>
      <p className="text-3xl font-bold text-gray-900">{value?.toLocaleString() ?? '—'}</p>
      {changePct !== undefined && (
        <div className={`flex items-center gap-1 mt-2 text-sm ${positive ? 'text-green-600' : 'text-red-500'}`}>
          {positive ? <TrendingUp size={14} /> : <TrendingDown size={14} />}
          <span className="font-medium">{positive ? '+' : ''}{changePct}%</span>
          <span className="text-gray-400">vs last month</span>
        </div>
      )}
    </div>
  )
}
