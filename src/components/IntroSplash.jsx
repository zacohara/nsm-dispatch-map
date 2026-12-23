import { useEffect, useState } from 'react'

const KEY = 'nsm-dispatch-intro-played'

// Brand intro. Plays once per browser session, and any click or key skips it.
export default function IntroSplash() {
  const [visible, setVisible] = useState(() => {
    try {
      if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return false
      return !sessionStorage.getItem(KEY)
    } catch { return false }
  })

  useEffect(() => {
    if (!visible) return
    try { sessionStorage.setItem(KEY, '1') } catch { /* private mode */ }
    const close = () => setVisible(false)
    const timer = setTimeout(close, 7000)
    window.addEventListener('keydown', close)
    return () => { clearTimeout(timer); window.removeEventListener('keydown', close) }
  }, [visible])

  if (!visible) return null
  const close = () => setVisible(false)
  return (
    <div className="fixed inset-0 z-[5000] bg-mortar-950 brick-texture flex items-center justify-center cursor-pointer" onClick={close}>
      <video
        src="/intro.mp4" poster="/intro-poster.jpg" autoPlay muted playsInline onEnded={close} onError={close}
        className="max-h-[92dvh] max-w-[92vw] object-contain"
      />
      <button type="button" className="btn absolute bottom-6 right-6">Skip</button>
    </div>
  )
}
