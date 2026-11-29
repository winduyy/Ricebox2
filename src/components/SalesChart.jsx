import { useState } from 'react'
import { rupiah } from '../data'
import { formatCompactValue } from '../salesStats'

function niceMax(rawMax, metric) {
  if (!rawMax || rawMax <= 0) return metric === 'count' ? 4 : 100_000
  const exp = Math.pow(10, Math.floor(Math.log10(rawMax)))
  const norm = rawMax / exp
  let step
  if (norm <= 1.2) step = 1.2
  else if (norm <= 2) step = 2
  else if (norm <= 4) step = 4
  else if (norm <= 5) step = 5
  else if (norm <= 8) step = 8
  else step = 10
  const ceiling = step * exp
  return metric === 'count' ? Math.max(4, Math.ceil(ceiling)) : ceiling
}

export default function SalesChart({ periods = [], metric = 'omzet', mode = 'week' }) {
  const [activeIdx, setActiveIdx] = useState(null)

  if (!periods.length) return null

  const W = 680
  const H = 260
  const PAD = { top: 28, right: 18, bottom: 54, left: 56 }
  const plotW = W - PAD.left - PAD.right
  const plotH = H - PAD.top - PAD.bottom

  const values = periods.map((p) => Number(p[metric] || 0))
  const maxVal = niceMax(Math.max(...values, 0), metric)
  const ticks = [0, 0.25, 0.5, 0.75, 1].map((r) => Math.round(maxVal * r))

  const slotW = plotW / periods.length
  const barW = Math.min(44, Math.max(14, slotW * 0.56))
  const rotateLabels = periods.length > 6

  const activePeriod = activeIdx !== null ? periods[activeIdx] : null
  const activeLeftPct = activeIdx !== null
    ? Math.min(82, Math.max(18, ((PAD.left + slotW * (activeIdx + 0.5)) / W) * 100))
    : 50

  return (
    <div className="sales-chart">
      <div className="sales-chart__svg-wrap">
        <svg
          viewBox={`0 0 ${W} ${H}`}
          className="sales-chart__svg"
          role="img"
          aria-label={`Grafik penjualan ${mode === 'month' ? 'per bulan' : 'per minggu'} berdasarkan ${metric === 'count' ? 'jumlah pesanan' : 'omzet'}`}
        >
          {/* Garis bantu horizontal + label sumbu Y */}
          {ticks.map((t, idx) => {
            const y = PAD.top + plotH - (t / maxVal) * plotH
            return (
              <g key={idx}>
                <line
                  x1={PAD.left}
                  y1={y}
                  x2={W - PAD.right}
                  y2={y}
                  stroke={idx === 0 ? '#d8c5c8' : '#f1e4e6'}
                  strokeDasharray={idx === 0 ? undefined : '4 4'}
                  strokeWidth="1"
                />
                <text
                  x={PAD.left - 8}
                  y={y + 4}
                  textAnchor="end"
                  className="sales-chart__axis-y"
                >
                  {formatCompactValue(t, metric)}
                </text>
              </g>
            )
          })}

          {/* Batang per periode */}
          {periods.map((p, i) => {
            const val = Number(p[metric] || 0)
            const barH = val > 0 ? Math.max(4, (val / maxVal) * plotH) : 0
            const cx = PAD.left + slotW * (i + 0.5)
            const x = cx - barW / 2
            const y = PAD.top + plotH - barH
            const isCurrent = Boolean(p.isCurrent || i === periods.length - 1)
            const isActive = activeIdx === i

            const ariaLabel = `${p.label}${isCurrent ? ' (berjalan)' : ''}: Omzet ${rupiah(p.omzet)}, ${p.count} pesanan, rata-rata ${rupiah(p.avgOrder)}`

            return (
              <g
                key={p.key}
                className={`sales-chart__bar-group ${isCurrent ? 'is-current' : ''} ${isActive ? 'is-active' : ''}`}
                tabIndex={0}
                role="button"
                aria-label={ariaLabel}
                onMouseEnter={() => setActiveIdx(i)}
                onMouseLeave={() => setActiveIdx((cur) => (cur === i ? null : cur))}
                onFocus={() => setActiveIdx(i)}
                onBlur={() => setActiveIdx((cur) => (cur === i ? null : cur))}
                onClick={() => setActiveIdx((cur) => (cur === i ? null : i))}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault()
                    setActiveIdx((cur) => (cur === i ? null : i))
                  }
                }}
              >
                {/* Area klik transparan agar bar bernilai 0 atau kecil tetap mudah di-tap */}
                <rect
                  x={PAD.left + slotW * i}
                  y={PAD.top}
                  width={slotW}
                  height={plotH}
                  fill="transparent"
                />
                {barH > 0 ? (
                  <rect
                    x={x}
                    y={y}
                    width={barW}
                    height={barH}
                    rx={Math.min(6, barW / 2)}
                    className="sales-chart__bar"
                  />
                ) : (
                  <rect
                    x={x}
                    y={PAD.top + plotH - 2}
                    width={barW}
                    height={2}
                    rx={1}
                    className="sales-chart__bar sales-chart__bar--zero"
                  />
                )}

                {isCurrent && (
                  <text
                    x={cx}
                    y={Math.max(12, y - 6)}
                    textAnchor="middle"
                    className="sales-chart__current-tag"
                  >
                    berjalan
                  </text>
                )}

                <text
                  x={cx}
                  y={PAD.top + plotH + 16}
                  textAnchor={rotateLabels ? 'end' : 'middle'}
                  transform={rotateLabels ? `rotate(-28 ${cx} ${PAD.top + plotH + 16})` : undefined}
                  className={`sales-chart__axis-x ${isCurrent ? 'is-current' : ''}`}
                >
                  {p.shortLabel || p.label}
                </text>
              </g>
            )
          })}
        </svg>

        {activePeriod && (
          <div
            className="sales-chart__tooltip"
            style={{ left: `${activeLeftPct}%` }}
            role="status"
          >
            <div className="sales-chart__tooltip-head">
              <b>{activePeriod.label}</b>
              {(activePeriod.isCurrent || activeIdx === periods.length - 1) && (
                <span className="sales-chart__badge">berjalan</span>
              )}
            </div>
            <div>Omzet: <b>{rupiah(activePeriod.omzet)}</b></div>
            <div>Pesanan: <b>{activePeriod.count}</b> ({activePeriod.boxes || 0} box)</div>
            <div>Rata-rata: <b>{rupiah(activePeriod.avgOrder)}</b>/pesanan</div>
          </div>
        )}
      </div>

      <div className="sales-chart__legend">
        <span><i className="dot-legend dot-legend--normal" /> Periode selesai</span>
        <span><i className="dot-legend dot-legend--current" /> Periode berjalan</span>
      </div>
    </div>
  )
}
