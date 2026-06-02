const variants = {
  green:  'bg-green-100 text-green-700',
  red:    'bg-red-100 text-red-700',
  yellow: 'bg-yellow-100 text-yellow-700',
  blue:   'bg-blue-100 text-blue-700',
  indigo: 'bg-indigo-100 text-indigo-700',
  gray:   'bg-gray-100 text-gray-600',
  orange: 'bg-orange-100 text-orange-700',
  purple: 'bg-purple-100 text-purple-700',
}

export default function Badge({ label, color = 'gray' }) {
  return (
    <span className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium ${variants[color] || variants.gray}`}>
      {label}
    </span>
  )
}

export function statusColor(status) {
  const map = {
    active: 'green', published: 'green', completed: 'green', hired: 'green', approved: 'green',
    draft: 'gray', pending: 'yellow', processing: 'blue', scheduled: 'blue',
    paused: 'orange', closed: 'gray', rejected: 'red', failed: 'red',
    applied: 'indigo', screening: 'blue', interview: 'purple', offer: 'orange',
    awaiting_review: 'yellow', new: 'indigo',
  }
  return map[status?.toLowerCase()] || 'gray'
}
