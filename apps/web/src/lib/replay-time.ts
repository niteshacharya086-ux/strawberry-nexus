/** Clamp a seek to a finite, known duration. */
export function clampTime(time: number, duration: number): number {
  if (!Number.isFinite(time) || !Number.isFinite(duration) || duration <= 0) return 0
  return Math.max(0, Math.min(time, duration))
}
export function formatTime(seconds: number): string {
  const ms = Math.round(Math.max(0, Number.isFinite(seconds) ? seconds : 0) * 1000)
  const hours = Math.floor(ms / 3600000), minutes = Math.floor(ms / 60000) % 60
  const secs = Math.floor(ms / 1000) % 60
  return (hours ? hours + ':' : '') + String(minutes).padStart(2, '0') + ':' + String(secs).padStart(2, '0') +
    '.' + String(ms % 1000).padStart(3, '0')
}
/** Accept decimal seconds or MM:SS.mmm / HH:MM:SS.mmm. */
export function parseTime(input: string): number | null {
  const text = input.trim()
  if (!/^\d+(?::\d{1,2}){0,2}(?:\.\d{1,3})?$/.test(text)) return null
  const parts = text.split(':').map(Number)
  if (parts.length > 1 && parts.slice(1).some(n => n >= 60)) return null
  const seconds = parts.reduce((total, n) => total * 60 + n, 0)
  return Number.isFinite(seconds) && seconds <= 31536000 ? seconds : null
}
