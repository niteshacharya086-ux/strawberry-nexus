// Decorative contour lines, drawn locally without external artwork.
const contours = Array.from({ length: 23 }, (_, ring) => {
  const radius = 20 + ring * 11
  const points = Array.from({ length: 121 }, (_, i) => {
    const t = i / 120 * Math.PI * 2
    const r = radius * (1 + 0.13 * Math.sin(3*t + ring*.06) + 0.08 * Math.cos(5*t - ring*.07))
    return [410 + r * Math.cos(t) * 1.25, 122 + r * Math.sin(t) * .7]
  })
  return points.map(([x,y], i) => (i ? 'L' : 'M') + x.toFixed(1) + ' ' + y.toFixed(1)).join(' ') + 'Z'
})
export function HeroArt() {
  return <svg className="hero-art" viewBox="0 0 600 250" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
    <defs><pattern id="hero-grid" width="24" height="24" patternUnits="userSpaceOnUse"><path d="M24 0H0V24" fill="none" stroke="#ff8c99" strokeOpacity=".13" strokeWidth=".8" /></pattern></defs>
    <rect width="600" height="250" fill="url(#hero-grid)" />
    <g fill="none" stroke="#ff8795" strokeWidth="1">{contours.map((d,i) => <path d={d} key={i} opacity={.19 + (i%4)*.055} />)}</g>
    <g stroke="#ffb7bf" fill="none" opacity=".55"><circle cx="410" cy="122" r="29" strokeDasharray="2 4" /><circle cx="410" cy="122" r="13" /><path d="M410 82v19m0 42v19m-40-40h19m42 0h19" /></g>
    <circle cx="410" cy="122" r="3" fill="#ffd5da" />
    <g fill="#ffb7bf" opacity=".7"><circle cx="284" cy="74" r="2" /><circle cx="510" cy="166" r="2" /><circle cx="352" cy="191" r="2" /></g>
  </svg>
}
