import { useState } from 'react'
import { initials } from '../lib/utils'

export default function RepAvatar({ rep, size = 32, ring = false }) {
  const [failed, setFailed] = useState(false)
  const color = rep?.color || '#6d675d'
  const boxShadow = ring ? `0 0 0 2px ${color}` : undefined
  if (rep?.avatar_url && !failed) {
    return (
      <img
        src={rep.avatar_url} alt="" referrerPolicy="no-referrer" onError={() => setFailed(true)}
        className="rounded-full object-cover flex-shrink-0"
        style={{ width: size, height: size, border: `2px solid ${color}`, boxShadow }}
      />
    )
  }
  return (
    <span
      aria-hidden="true"
      className="rounded-full grid place-items-center flex-shrink-0 font-bold text-white"
      style={{ width: size, height: size, background: color, fontSize: size * 0.38, boxShadow }}
    >
      {initials(rep?.name)}
    </span>
  )
}
