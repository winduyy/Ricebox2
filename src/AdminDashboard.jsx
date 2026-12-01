import { useState, useEffect, useCallback, useRef } from 'react'
import {
  useOrders,
  STATUSES,
  CANCELLED,
  setStatus,
  archiveOrder,
  restoreOrder,
  importLocalOrders,
  exportOrdersUrl,
  fetchSalesStats,
  fetchSummaryStats,
  fetchHealth,
  subscribeOrderStream,
  fmtDate,
  fmtTime,
  statusClass,
} from './store'
import { rupiah } from './data'
import Chat from './Chat'
import { StatusTracker } from './MyOrders'
import { OrderReceipt } from './OrderReceipt'
import SalesChart from './components/SalesChart'

const NEXT_LABEL = { 'Pesanan Dibuat': '🛵 Antar Sekarang', 'Diantar': '🎉 Tandai Selesai' }

export default function AdminDashboard() {
  const [showArchived, setShowArchived] = useState(false)
  const { orders, loading, error, refresh } = useOrders({ isAdmin: true, archived: showArchived })
  const [selected, setSelected] = useState(null)
  const [filter, setFilter] = useState('Semua')
  const [migrating, setMigrating] = useState(false)
  const [migrateMsg, setMigrateMsg] = useState(null)
  const [actionBusy, setActionBusy] = useState(false)
  const [actionErr, setActionErr] = useState('')

  const [chartMode, setChartMode] = useState('week')
  const [chartMetric, setChartMetric] = useState('omzet')
  const [chartIncludeArchived, setChartIncludeArchived] = useState(false)
  const [salesData, setSalesData] = useState(null)
  const [salesLoading, setSalesLoading] = useState(true)
  const [salesError, setSalesError] = useState(null)
  const [summaryData, setSummaryData] = useState(null)
  const [storageMode, setStorageMode] = useState(null)
  const [refreshing, setRefreshing] = useState(false)
  const sseDebounceRef = useRef(null)

  const loadSales = useCallback(async (mode, metric, includeArchived = false) => {
    setSalesLoading(true)
    setSalesError(null)
    try {
      const data = await fetchSalesStats({ mode, metric, includeArchived })
      setSalesData(data)
    } catch (err) {
      setSalesError(err.message || 'Gagal memuat grafik penjualan.')
    } finally {
      setSalesLoading(false)
    }
  }, [])

  const loadSummary = useCallback(async () => {
    try {
      const data = await fetchSummaryStats()
      setSummaryData(data)
    } catch {
      // kartu ringkas opsional; abaikan jika gagal sementara
    }
  }, [])

  useEffect(() => {
    let active = true
    Promise.resolve().then(() => {
      if (active) loadSales(chartMode, chartMetric, chartIncludeArchived)
    })
    return () => {
      active = false
    }
  }, [chartMode, chartMetric, chartIncludeArchived, loadSales])

  useEffect(() => {
    let active = true
    fetchSummaryStats()
      .then((data) => {
        if (active) setSummaryData(data)
      })
      .catch(() => {})
    fetchHealth()
      .then((h) => {
        if (active && h?.storage) setStorageMode(h.storage)
      })
      .catch(() => {})
    return () => {
      active = false
    }
  }, [])

  useEffect(() => {
    const unsub = subscribeOrderStream(() => {
      if (sseDebounceRef.current) clearTimeout(sseDebounceRef.current)
      sseDebounceRef.current = setTimeout(() => {
        loadSales(chartMode, chartMetric, chartIncludeArchived)
        loadSummary()
      }, 600)
    })
    return () => {
      unsub()
      if (sseDebounceRef.current) clearTimeout(sseDebounceRef.current)
    }
  }, [chartMode, chartMetric, chartIncludeArchived, loadSales, loadSummary])

  const handleExportChartCSV = () => {
    if (!salesData?.periods?.length) return
    const esc = (v) => {
      const s = String(v ?? '').replace(/"/g, '""')
      return /[",\n\r]/.test(s) ? `"${s}"` : s
    }
    const header = ['periode', 'omzet', 'jumlah pesanan', 'rata-rata per pesanan']
    const lines = [header.join(',')]
    for (const p of salesData.periods) {
      lines.push([p.label, p.omzet, p.count, p.avgOrder].map(esc).join(','))
    }
    const blob = new Blob(['\uFEFF' + lines.join('\r\n')], { type: 'text/csv;charset=utf-8;' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `nyambox-penjualan-${chartMode}-${new Date().toISOString().slice(0, 10)}.csv`
    document.body.appendChild(a)
    a.click()
    a.remove()
    URL.revokeObjectURL(url)
  }

  const list = filter === 'Semua' || showArchived ? orders : orders.filter(o => o.status === filter)
  const order = orders.find(o => o.kode === selected) || list[0]
  const count = (s) => orders.filter(o => o.status === s).length
  const omzet = orders.filter(o => o.status !== CANCELLED && !o.deletedAt).reduce((s, o) => s + o.t.total, 0)

  const productStats = {}
  orders.filter(o => o.status !== CANCELLED && !o.deletedAt).forEach(o => o.items.forEach(i => {
    productStats[i.id] ??= { name: i.name, sold: 0 }
    productStats[i.id].sold += i.qty
  }))
  const productList = Object.values(productStats).sort((a, b) => b.sold - a.sold).slice(0, 8)

  const idx = order ? STATUSES.indexOf(order.status) : -1
  const next = idx >= 0 && idx < STATUSES.length - 1 ? STATUSES[idx + 1] : null

  const handleImport = async () => {
    if (!confirm('Unggah data pesanan lokal (localStorage) ke server?\nData yang sudah ada di server tidak akan ditimpa.')) return
    setMigrating(true)
    setMigrateMsg(null)
    try {
      const res = await importLocalOrders()
      await refresh()
      loadSales(chartMode, chartMetric, chartIncludeArchived)
      loadSummary()
      setMigrateMsg(`✅ Migrasi selesai: ${res.uploaded} diunggah, ${res.skipped} dilewati (sudah ada), ${res.failed} gagal.`)
    } catch (err) {
      setMigrateMsg(`⚠️ Gagal mengunggah: ${err.message}`)
    } finally {
      setMigrating(false)
    }
  }

  const handleRefreshAll = async () => {
    if (refreshing) return
    setRefreshing(true)
    try {
      await Promise.all([
        refresh(),
        loadSales(chartMode, chartMetric, chartIncludeArchived),
        loadSummary(),
      ])
    } finally {
      setRefreshing(false)
    }
  }

  const runOrderAction = async (fn, onDone) => {
    if (actionBusy) return
    setActionBusy(true)
    setActionErr('')
    try {
      await fn()
      if (onDone) onDone()
      loadSales(chartMode, chartMetric, chartIncludeArchived)
      loadSummary()
    } catch (err) {
      setActionErr(err.message || 'Gagal memproses aksi pesanan. Coba lagi.')
    } finally {
      setActionBusy(false)
    }
  }

  return (
    <section className="section page page--admin">
      <div className="container">
        <div className="section__head">
          <span className="eyebrow">Admin</span>
          <h2>Dashboard Admin Nyam Box</h2>
          <p>Kelola pesanan, perbarui status pengantaran, dan balas chat pelanggan.</p>
        </div>

        {storageMode === 'ephemeral' && (
          <div className="conn-banner" role="status">
            ⚠️ Mode database sementara aktif (Vercel tanpa Turso). Pesanan dari perangkat/browser lain dapat terpisah antar server atau hilang saat server idle. Setel <code>TURSO_DATABASE_URL</code> &amp; <code>TURSO_AUTH_TOKEN</code> di Environment Variables Vercel lalu Redeploy agar seluruh riwayat pesanan tersimpan permanen.
          </div>
        )}

        {error && (
          <div className="conn-banner" role="status">
            ⚠️ {error}
          </div>
        )}

        <div className="admin-stats">
          <div className="stat">
            <b>{showArchived ? orders.length : (summaryData?.allOrders ?? orders.length)}</b>
            <span>
              {showArchived
                ? 'Pesanan diarsipkan'
                : summaryData?.archivedOrders > 0
                  ? `Total pesanan (${orders.length} aktif · ${summaryData.archivedOrders} arsip)`
                  : 'Total pesanan'}
            </span>
          </div>
          <div className="stat"><b>{count('Pesanan Dibuat')}</b><span>🧾 Perlu disiapkan</span></div>
          <div className="stat"><b>{count('Diantar')}</b><span>🛵 Sedang diantar</span></div>
          <div className="stat"><b>{rupiah(omzet)}</b><span>Omzet</span></div>
        </div>

        {summaryData && (
          <div className="admin-summary-cards" aria-label="Ringkasan penjualan WIB">
            <div className="stat stat--sub">
              <b>{rupiah(summaryData.today.omzet)}</b>
              <span>Hari ini · {summaryData.today.count} pesanan</span>
            </div>
            <div className="stat stat--sub">
              <b>{rupiah(summaryData.week.omzet)}</b>
              <span>Minggu ini · {summaryData.week.count} pesanan</span>
            </div>
            <div className="stat stat--sub">
              <b>{rupiah(summaryData.month.omzet)}</b>
              <span>Bulan ini · {summaryData.month.count} pesanan</span>
            </div>
            <div className="stat stat--sub">
              <b>{rupiah(summaryData.avgOrderValue)}</b>
              <span>Rata-rata pesanan · {summaryData.activeOrders} aktif</span>
            </div>
          </div>
        )}

        <div className="panel sales-panel">
          <div className="sales-panel__head">
            <div>
              <h3>📈 Grafik Penjualan</h3>
              <small className="muted">Zona waktu WIB (Asia/Jakarta) · Pesanan dibatalkan tidak dihitung</small>
            </div>
            <div className="sales-panel__controls">
              <div className="seg" role="group" aria-label="Pilih periode grafik">
                <button
                  type="button"
                  id="chart-mode-week"
                  className={`pill ${chartMode === 'week' ? 'pill--active' : ''}`}
                  onClick={() => setChartMode('week')}
                >
                  Per Minggu
                </button>
                <button
                  type="button"
                  id="chart-mode-month"
                  className={`pill ${chartMode === 'month' ? 'pill--active' : ''}`}
                  onClick={() => setChartMode('month')}
                >
                  Per Bulan
                </button>
              </div>
              <div className="seg" role="group" aria-label="Pilih metrik grafik">
                <button
                  type="button"
                  id="chart-metric-omzet"
                  className={`pill ${chartMetric === 'omzet' ? 'pill--active' : ''}`}
                  onClick={() => setChartMetric('omzet')}
                >
                  Omzet (Rp)
                </button>
                <button
                  type="button"
                  id="chart-metric-count"
                  className={`pill ${chartMetric === 'count' ? 'pill--active' : ''}`}
                  onClick={() => setChartMetric('count')}
                >
                  Jumlah Pesanan
                </button>
              </div>
              <button
                type="button"
                id="chart-include-archived"
                className={`pill ${chartIncludeArchived ? 'pill--active' : ''}`}
                onClick={() => setChartIncludeArchived(v => !v)}
              >
                🗂️ Sertakan Arsip
              </button>
              <button
                type="button"
                id="chart-export-csv"
                className="btn btn--ghost btn--sm"
                onClick={handleExportChartCSV}
                disabled={!salesData?.periods?.length}
              >
                ⬇️ Ekspor CSV
              </button>
              <button
                type="button"
                id="admin-refresh-all"
                className="btn btn--ghost btn--sm"
                onClick={handleRefreshAll}
                disabled={refreshing}
              >
                {refreshing ? '⏳ Memuat…' : '🔄 Muat Ulang'}
              </button>
            </div>
          </div>

          {salesData && !salesLoading && !salesError && (
            <div className="sales-panel__kpis">
              <div className="sales-kpi">
                <small>Total ({salesData.periods.length} {chartMode === 'month' ? 'bulan' : 'minggu'})</small>
                <b>{chartMetric === 'count' ? `${salesData.totals.count} pesanan` : rupiah(salesData.totals.omzet)}</b>
              </div>
              <div className="sales-kpi">
                <small>Rata-rata / {chartMode === 'month' ? 'bulan' : 'minggu'}</small>
                <b>{chartMetric === 'count' ? `${salesData.totals.avgPerPeriod} pesanan` : rupiah(salesData.totals.avgPerPeriod)}</b>
              </div>
              <div className="sales-kpi">
                <small>Vs periode sebelumnya</small>
                {(() => {
                  const pct = salesData.previousChangePct?.[chartMetric]
                  if (pct === null || pct === undefined) {
                    return <b className="delta delta--flat">— Belum ada pembanding</b>
                  }
                  if (pct > 0) return <b className="delta delta--up">▲ +{pct}%</b>
                  if (pct < 0) return <b className="delta delta--down">▼ {pct}%</b>
                  return <b className="delta delta--flat">0% (Tetap)</b>
                })()}
              </div>
            </div>
          )}

          {salesLoading ? (
            <div className="sales-panel__skeleton" aria-busy="true" aria-label="Memuat grafik penjualan">
              <div className="skeleton-row" />
              <div className="skeleton-row" style={{ height: 140 }} />
              <div className="skeleton-row" style={{ width: '60%' }} />
            </div>
          ) : salesError ? (
            <div className="sales-panel__state">
              <p>⚠️ {salesError}</p>
              <button
                type="button"
                id="chart-retry"
                className="btn btn--primary btn--sm"
                onClick={() => loadSales(chartMode, chartMetric, chartIncludeArchived)}
              >
                Coba lagi
              </button>
            </div>
          ) : salesData?.periods?.length ? (
            <>
              {salesData.totals.count === 0 && (
                <p className="muted small" style={{ marginBottom: 10 }}>
                  📊 Belum ada transaksi aktif pada rentang {chartMode === 'month' ? 'bulanan' : 'mingguan'} ini — grafik akan langsung terisi saat pesanan masuk.
                </p>
              )}
              <SalesChart periods={salesData.periods} metric={chartMetric} mode={chartMode} />
            </>
          ) : (
            <div className="sales-panel__state">
              <div style={{ fontSize: '2.2rem' }}>📊</div>
              <b>Belum ada pesanan pada periode ini</b>
              <p className="muted small">Grafik penjualan akan terisi otomatis saat pesanan masuk.</p>
            </div>
          )}
        </div>

        <div className="filters" style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center' }}>
          {['Semua', ...STATUSES, CANCELLED].map(s => (
            <button
              type="button"
              key={s}
              className={`pill ${filter === s && !showArchived ? 'pill--active' : ''}`}
              onClick={() => { setShowArchived(false); setFilter(s); setSelected(null); setActionErr('') }}
              id={`admin-filter-${s}`}
            >
              {s}
            </button>
          ))}
          <button
            type="button"
            className={`pill ${showArchived ? 'pill--active' : ''}`}
            onClick={() => { setShowArchived(a => !a); setFilter('Semua'); setSelected(null); setActionErr('') }}
            id="admin-filter-arsip"
          >
            🗂️ Arsip{summaryData?.archivedOrders > 0 ? ` (${summaryData.archivedOrders})` : ''}
          </button>
          <span style={{ flex: 1 }} />
          <a className="btn btn--ghost btn--sm" href={exportOrdersUrl('json')} download id="admin-export-json">⬇️ Ekspor JSON</a>
          <a className="btn btn--ghost btn--sm" href={exportOrdersUrl('csv')} download id="admin-export-csv">⬇️ Ekspor CSV</a>
          <button
            type="button"
            className="btn btn--ghost btn--sm"
            onClick={handleImport}
            disabled={migrating}
            id="admin-import-local"
          >
            {migrating ? '⏳ Mengunggah…' : '☁️ Unggah data lokal ke server'}
          </button>
        </div>

        {migrateMsg && (
          <div className="panel" style={{ padding: '12px 16px', marginBottom: 16, display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <span>{migrateMsg}</span>
            <button type="button" className="link" onClick={() => setMigrateMsg(null)}>✕ Tutup</button>
          </div>
        )}

        {loading ? (
          <div className="panel" style={{ padding: 24 }}>
            <div className="skeleton-row" />
            <div className="skeleton-row" />
            <div className="skeleton-row" style={{ width: '70%' }} />
          </div>
        ) : orders.length === 0 ? (
          <div className="empty-state panel">
            <div>📭</div>
            <h3>{showArchived ? 'Tidak ada pesanan di arsip' : 'Belum ada pesanan masuk'}</h3>
            <p className="muted">Pesanan pelanggan akan muncul di sini secara real-time.</p>
          </div>
        ) : (
          <div className="admin-layout">
            <aside className="order-list">
              {list.length === 0 && <p className="muted small">Tidak ada pesanan.</p>}
              {list.map(o => (
                <button type="button" key={o.kode} id={`admin-order-${o.kode}`} className={`order-item ${o.kode === order?.kode ? 'on' : ''}`} onClick={() => { setSelected(o.kode); setActionErr('') }}>
                  <div><b>{o.kode}</b>{o.unreadAdmin > 0 && <span className="unread">{o.unreadAdmin}</span>}</div>
                  <small>{o.nama} · {rupiah(o.t.total)}</small>
                  <small>{fmtDate(o.createdAt)} {fmtTime(o.createdAt)}</small>
                  <span className={statusClass(o.status)}>{o.status}</span>
                </button>
              ))}
            </aside>

            {order && (
              <div className="order-detail panel">
                <div className="order-detail__top">
                  <div><h3>{order.kode}</h3><small className="muted">Dibuat {fmtDate(order.createdAt)} {fmtTime(order.createdAt)}</small></div>
                  <span className={statusClass(order.status)}>{order.status}</span>
                </div>
                <StatusTracker order={order} />
                {actionErr && <small className="err" style={{ display: 'block', marginTop: 10 }}>⚠️ {actionErr}</small>}
                <div className="status-actions">
                  {!order.deletedAt && next && (
                    <button
                      type="button"
                      className="btn btn--primary grow"
                      id="admin-next-status"
                      disabled={actionBusy}
                      onClick={() => runOrderAction(() => setStatus(order.kode, next))}
                    >
                      {actionBusy ? 'Menyimpan…' : NEXT_LABEL[order.status]}
                    </button>
                  )}
                  {!order.deletedAt && order.status !== CANCELLED && order.status !== 'Selesai' && (
                    <button
                      type="button"
                      className="btn btn--ghost"
                      id="admin-cancel"
                      disabled={actionBusy}
                      onClick={() => {
                        if (confirm('Batalkan pesanan ini?')) runOrderAction(() => setStatus(order.kode, CANCELLED))
                      }}
                    >
                      Batalkan
                    </button>
                  )}
                  {order.deletedAt ? (
                    <button
                      type="button"
                      className="btn btn--primary"
                      id="admin-restore"
                      disabled={actionBusy}
                      onClick={() => runOrderAction(() => restoreOrder(order.kode), () => setSelected(null))}
                    >
                      {actionBusy ? 'Memulihkan…' : '♻️ Pulihkan'}
                    </button>
                  ) : (
                    <button
                      type="button"
                      className="btn btn--danger"
                      id="admin-archive"
                      disabled={actionBusy}
                      onClick={() => {
                        if (confirm('Arsipkan pesanan ini? (Bisa dipulihkan nanti)')) {
                          runOrderAction(() => archiveOrder(order.kode), () => setSelected(null))
                        }
                      }}
                    >
                      🗂️ Arsipkan
                    </button>
                  )}
                </div>
                <OrderReceipt order={order} />
              </div>
            )}

            <div className="admin-side">
              {order && <Chat key={order.kode} order={order} me="admin" title={`Chat: ${order.nama}`} />}
              <div className="panel sales-summary">
                <h3>📊 Menu Terlaris</h3>
                {productList.map((p, i) => (
                  <div key={p.name} className="sales-row"><span>{i + 1}. {p.name}</span><b>{p.sold}</b></div>
                ))}
              </div>
            </div>
          </div>
        )}
      </div>
    </section>
  )
}
