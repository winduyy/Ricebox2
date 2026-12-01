import { useEffect, useMemo, useState } from 'react'
import './App.css'
import './orders.css'
import Success from './Success'
import { MENU, CATEGORIES, ADDONS, FREE_ONGKIR_MIN, DISKON_MIN_BOX, DISKON_PERSEN, rupiah, WA_NUMBER, itemDisplayName, itemSubLabel, calcTotals } from './data'
import { useTestimonials, addTestimonial, calcRatingSummary, fmtTestiDate } from './testimonials'
import MyOrders from './MyOrders'
import Chatbot from './Chatbot'
import { createOrder, useOrders, getMyCodes } from './store'

const tomorrow = () => {
  const d = new Date(); d.setDate(d.getDate() + 1)
  return d.toISOString().slice(0, 10)
}

const calc = calcTotals

function Thumb({ item, className = '' }) {
  if (item.img) return <img className={className} src={item.img} alt={item.name} loading="lazy" />
  return <div className={`thumb-emoji ${className}`} style={{ background: `radial-gradient(circle at 30% 30%, #fff, ${item.color})` }}><span>{item.emoji}</span></div>
}

const toCart = (m, extra = {}) => ({
  key: String(m.id),
  id: m.id,
  name: m.name,
  cat: m.cat,
  img: m.img,
  emoji: m.emoji,
  color: m.color,
  extra: !!m.extra,
  isPackage: !!m.isPackage,
  boxesCount: m.boxesCount || 1,
  drinks: [],
  iceLevel: null,
  sugarLevel: null,
  addons: [],
  note: '',
  unit: m.price,
  qty: 1,
  ...extra,
})

/* ---------------- Navbar ---------------- */
function Navbar({ count, onCart, go, page }) {
  const [scrolled, setScrolled] = useState(false)
  useEffect(() => {
    const f = () => setScrolled(window.scrollY > 20)
    window.addEventListener('scroll', f); return () => window.removeEventListener('scroll', f)
  }, [])
  const link = (p, label, id) => <button type="button" onClick={() => go(p)} id={id} className={page === p ? 'active' : ''}>{label}</button>
  return (
    <header className={`nav ${scrolled || page !== 'home' ? 'nav--solid' : ''}`}>
      <div className="container nav__inner">
        <button type="button" className="logo" onClick={() => go('home')} id="nav-logo">
          <span className="logo__icon">🍱</span> Nyam<b>Box</b>
        </button>
        <nav className="nav__links">
          {link('home', 'Beranda', 'nav-beranda')}
          {link('katalog', 'Katalog', 'nav-katalog')}
          {link('cara-pesan', 'Cara Pesan', 'nav-cara')}
          {link('testimoni', 'Testimoni', 'nav-testi')}
          {link('pesanan', '📦 Pesanan Saya', 'nav-pesanan')}
          <button type="button" className="btn-cart" onClick={onCart} id="nav-keranjang">
            🛒 Keranjang <span key={count} className="badge pop">{count}</span>
          </button>
        </nav>
      </div>
    </header>
  )
}

/* ---------------- Hero ---------------- */
function Hero({ go }) {
  return (
    <section className="hero" id="beranda">
      <div className="blob blob--1" /><div className="blob blob--2" />
      <div className="container hero__grid">
        <div className="hero__text reveal">
          <span className="chip">🔥 Pre-order untuk besok sudah dibuka</span>
          <h1>Ricebox hangat, siap antar ke <span className="hl">kantor</span> dan <span className="hl">acara</span> Anda.</h1>
          <p>Nasi pulen, lauk dimasak pagi ini, dikemas rapi. Pesan minimal H-1, gratis ongkir untuk pemesanan di atas {rupiah(FREE_ONGKIR_MIN)}.</p>
          <div className="hero__cta">
            <a href="#/katalog" className="btn btn--primary" id="hero-katalog" onClick={e => { if (go) { e.preventDefault(); go('katalog') } }}>Lihat Katalog →</a>
            <a href="#/cara-pesan" className="btn btn--ghost" id="hero-cara" onClick={e => { if (go) { e.preventDefault(); go('cara-pesan') } }}>Cara Pesan</a>
          </div>
          <div className="hero__pills">
            <span>✅ Dimasak fresh tiap pagi</span>
            <span>🏷️ Diskon {DISKON_PERSEN}% mulai {DISKON_MIN_BOX} box</span>
            <span>🏷️ Nama tertera di label box</span>
          </div>
        </div>
        <div className="hero__img reveal">
          <div className="hero__circle" />
          <img src="/img/hero_ricebox.png" alt="Ricebox ayam dengan nasi putih" />
          <div className="float-card float-card--a">⭐ 4.9 <small>dari 1.500+ pesanan</small></div>
          <div className="float-card float-card--b">🛵 Antar tepat waktu</div>
        </div>
      </div>
      <div className="container stats">
        {[['1.500+', 'Box terjual'], ['50+', 'Kantor langganan'], ['4.9/5', 'Rating pelanggan'], ['H-1', 'Pre-order']].map(([a, b]) => (
          <div key={b} className="stat"><b>{a}</b><span>{b}</span></div>
        ))}
      </div>
    </section>
  )
}

/* ---------------- Beranda Sections (Fitur 1 - 4) ---------------- */

// 1. Preview Menu Terlaris
function BestSellersSection({ onPick, go }) {
  const topMenu = useMemo(() => {
    return MENU.filter(m => !m.extra).sort((a, b) => b.sold - a.sold).slice(0, 4)
  }, [])

  return (
    <section className="section home-section" id="menu-terlaris">
      <div className="container">
        <div className="section__head">
          <span className="eyebrow">Favorit Pelanggan</span>
          <h2>Menu Paling Laris</h2>
          <p>Pilihan utama kantor & acara dengan rasa teruji dan rating tertinggi.</p>
        </div>
        <div className="grid">
          {topMenu.map((m, i) => (
            <article key={m.id} className="card" style={{ animationDelay: `${i * 80}ms` }}>
              <div className="card__img">
                <Thumb item={m} />
                <span className="card__tag">{m.tag || 'Terlaris'}</span>
              </div>
              <div className="card__body">
                <div className="card__meta">⭐ {m.rating} · {m.sold} terjual{m.spicy ? ' · ' + '🌶️'.repeat(m.spicy) : ''}</div>
                <h3>{m.name}</h3>
                <p>{m.desc}</p>
                <div className="card__foot">
                  <b>{rupiah(m.price)}</b>
                  <button type="button" className="btn btn--primary btn--sm" id={`home-pilih-${m.id}`} onClick={() => onPick(m)}>Pilih</button>
                </div>
              </div>
            </article>
          ))}
        </div>
        <div style={{ textAlign: 'center', marginTop: '36px' }}>
          <button type="button" className="btn btn--ghost" onClick={() => go('katalog')} id="home-lihat-katalog">
            Lihat Semua Menu di Katalog →
          </button>
        </div>
      </div>
    </section>
  )
}

// 2. Keunggulan Ricebox
function FeaturesSection() {
  const features = [
    {
      icon: '🍳',
      title: 'Dimasak Fresh Tiap Pagi',
      desc: 'Lauk dimasak subuh hari pengantaran dari bahan segar, bukan makanan beku atau sisa kemarin.',
    },
    {
      icon: '🏷️',
      title: 'Label Nama Tiap Box',
      desc: 'Bebas request nama penerima di tutup box. Sangat rapi & tidak akan tertukar saat dibagikan di kantor.',
    },
    {
      icon: '🛵',
      title: 'Tepat Waktu Sesuai Jadwal',
      desc: 'Kurir kami memastikan pesanan tiba hangat tepat sebelum jam makan siang atau rundown acara dimulai.',
    },
    {
      icon: '💰',
      title: 'Diskon Grosir 10%',
      desc: `Diskon 10% otomatis mulai ${DISKON_MIN_BOX} box, plus gratis ongkir untuk pemesanan di atas ${rupiah(FREE_ONGKIR_MIN)}.`,
    },
  ]

  return (
    <section className="section home-section home-section--alt" id="keunggulan">
      <div className="container">
        <div className="section__head">
          <span className="eyebrow">Kenapa Memilih Kami</span>
          <h2>Keunggulan Nyam Box</h2>
          <p>Kualitas rasa, higienitas kemasan, dan ketepatan waktu adalah prioritas kami.</p>
        </div>
        <div className="features-grid">
          {features.map((f) => (
            <div key={f.title} className="feature-card">
              <div className="feature-icon">{f.icon}</div>
              <h3>{f.title}</h3>
              <p>{f.desc}</p>
            </div>
          ))}
        </div>
      </div>
    </section>
  )
}

// 3. Solusi untuk Berbagai Acara
function EventSolutionsSection() {
  const solutions = [
    {
      icon: '🏢',
      title: 'Makan Siang Kantor & Meeting',
      desc: 'Solusi santap siang praktis untuk karyawan divisi, rapat mingguan, atau jamuan makan siang klien tanpa repot mencuci piring.',
      tags: ['Diskon 10%', 'Label Nama Karyawan', 'Antar Tepat Waktu'],
    },
    {
      icon: '🎓',
      title: 'Seminar, Workshop & Kampus',
      desc: 'Kemasan eksklusif dan porsi mengenyangkan yang disukai peserta seminar, pemateri tamu, maupun panitia event kampus.',
      tags: ['Bisa Ribuan Box', 'Menu Variatif', 'Rapi & Higienis'],
    },
    {
      icon: '🎊',
      title: 'Syukuran & Acara Keluarga',
      desc: 'Sajian hidangan lezat komplit khas nusantara untuk acara arisan, aqiqah, pengajian, tasyakuran, atau reuni keluarga.',
      tags: ['Bahan 100% Halal', 'Paket Rendang Komplit', 'Pelengkap Lengkap'],
    },
  ]

  return (
    <section className="section home-section" id="solusi-acara">
      <div className="container">
        <div className="section__head">
          <span className="eyebrow">Solusi Praktis</span>
          <h2>Cocok untuk Berbagai Acara</h2>
          <p>Apapun kebutuhan konsumsi Anda, kami siap mengemas dan mengantar dengan rapi.</p>
        </div>
        <div className="solutions-grid">
          {solutions.map((s) => (
            <div key={s.title} className="solution-card">
              <div className="solution-header">
                <span className="solution-icon">{s.icon}</span>
                <h3>{s.title}</h3>
              </div>
              <p>{s.desc}</p>
              <div className="solution-tags">
                {s.tags.map((t) => (
                  <span key={t}>✓ {t}</span>
                ))}
              </div>
            </div>
          ))}
        </div>
      </div>
    </section>
  )
}

// 4. Banner Promo Grosir & Hubungi WhatsApp
function PromoBannerSection() {
  const waMsg = encodeURIComponent('Halo Nyam Box, saya ingin konsultasi menu dan pre-order ricebox untuk acara/kantor.')

  return (
    <section className="home-section" style={{ paddingTop: 0 }} id="promo-banner">
      <div className="container">
        <div className="promo-banner">
          <div className="promo-text">
            <span className="promo-badge">🎉 Penawaran Khusus Acara & Kantor</span>
            <h2>Punya Agenda Kantor atau Acara Besar Minggu Ini?</h2>
            <p>
              Nikmati diskon grosir 10%, gratis ongkir, serta konsultasi gratis penyesuaian menu dan jadwal antar sesuai rundown acara Anda.
            </p>
          </div>
          <div className="promo-actions">
            <a
              className="btn btn--banner-wa"
              href={`https://wa.me/${WA_NUMBER}?text=${waMsg}`}
              target="_blank"
              rel="noreferrer"
              id="banner-wa-konsultasi"
            >
              <span>💬</span> Hubungi WhatsApp Kami
            </a>
          </div>
        </div>
      </div>
    </section>
  )
}

// Komponen Pembungkus Beranda (HomePage)
function HomePage({ onPick, onQuick, go }) {
  return (
    <>
      <Hero go={go} />
      <BestSellersSection onPick={onPick} onQuick={onQuick} go={go} />
      <FeaturesSection />
      <EventSolutionsSection go={go} />
      <PromoBannerSection />
    </>
  )
}

/* ---------------- Katalog ---------------- */
function Katalog({ onPick, onQuick }) {
  const [q, setQ] = useState('')
  const [cat, setCat] = useState('Semua')
  const [sort, setSort] = useState('terlaris')
  const list = useMemo(() => {
    let l = MENU.filter(m => {
      const matchCat =
        cat === 'Semua' ||
        (cat === 'Paket' ? m.cat === 'Paket' || m.cat === 'Paket Acara' : m.cat === cat)
      const matchQuery = (m.name + m.desc).toLowerCase().includes(q.toLowerCase())
      return matchCat && matchQuery
    })
    const s = { terlaris: (a, b) => b.sold - a.sold, murah: (a, b) => a.price - b.price, mahal: (a, b) => b.price - a.price, rating: (a, b) => b.rating - a.rating }
    return [...l].sort(s[sort])
  }, [q, cat, sort])

  return (
    <section className="section section--pink page" id="katalog">
      <div className="container">
        <div className="section__head">
          <span className="eyebrow">Menu Kami</span>
          <h2>Katalog Nyam Box</h2>
          <p>Pilih menu favorit, tambahkan pelengkap, dan pesan untuk besok.</p>
        </div>
        <div className="toolbar">
          <div className="search">
            <span>🔍</span>
            <input id="search-menu" value={q} onChange={e => setQ(e.target.value)} placeholder="Cari menu, contoh: rendang" />
          </div>
          <select id="sort-menu" value={sort} onChange={e => setSort(e.target.value)}>
            <option value="terlaris">Terlaris</option>
            <option value="rating">Rating tertinggi</option>
            <option value="murah">Harga termurah</option>
            <option value="mahal">Harga termahal</option>
          </select>
        </div>
        <div className="filters">
          {CATEGORIES.map(c => (
            <button type="button" key={c} id={`filter-${c}`} className={`pill ${cat === c ? 'pill--active' : ''}`} onClick={() => setCat(c)}>{c}</button>
          ))}
        </div>
        <div className="grid">
          {list.map((m, i) => (
            <article key={m.id} className="card" style={{ animationDelay: `${i * 70}ms` }}>
              <div className="card__img">
                <Thumb item={m} />
                <span className={`card__tag ${m.extra ? 'card__tag--extra' : ''}`}>{m.tag}</span>
              </div>
              <div className="card__body">
                <div className="card__meta">⭐ {m.rating} · {m.sold} terjual{m.spicy ? ' · ' + '🌶️'.repeat(m.spicy) : ''}</div>
                <h3>{m.name}</h3>
                <p>{m.desc}</p>
                <div className="card__foot">
                  <b>{rupiah(m.price)}</b>
                  {m.cat === 'Pelengkap'
                    ? <button type="button" className="btn btn--ghost btn--sm" id={`tambah-${m.id}`} onClick={() => onQuick(m)}>+ Tambah</button>
                    : <button type="button" className="btn btn--primary btn--sm" id={`pilih-${m.id}`} onClick={() => onPick(m)}>Pilih</button>}
                </div>
              </div>
            </article>
          ))}
          {list.length === 0 && <div className="empty">😕 Menu “{q}” tidak ditemukan.</div>}
        </div>
      </div>
    </section>
  )
}

/* ---------------- Modal Detail ---------------- */
function DetailModal({ item, onClose, onAdd }) {
  const isPkg = !!item.isPackage
  const isDrink = item.cat === 'Minuman'
  const isAirMineral = isDrink && item.name.toLowerCase().includes('air mineral')
  const hasIceOption = isDrink && !isAirMineral
  const isSweetDrink = isDrink && !isAirMineral && !item.name.toLowerCase().includes('tawar')

  const slotsCount = isPkg ? (item.drinkSlots || 1) : 0
  const drinksList = useMemo(() => MENU.filter(m => m.cat === 'Minuman'), [])
  const baseDrinkPrice = item.baseDrinkPrice || 4000
  const defaultDrink = useMemo(
    () => drinksList.find(d => d.price <= baseDrinkPrice)?.name || drinksList[0]?.name || '',
    [drinksList, baseDrinkPrice]
  )

  const [selectedDrinks, setSelectedDrinks] = useState(() => Array(slotsCount).fill(defaultDrink))
  const [drinkErr, setDrinkErr] = useState('')
  const [iceLevel, setIceLevel] = useState('Normal')
  const [sugarLevel, setSugarLevel] = useState('Normal')
  const [addons, setAddons] = useState([])
  const [qty, setQty] = useState(1)
  const [note, setNote] = useState('')

  // Hitung selisih harga minuman jika memilih minuman yang lebih mahal dari harga dasar paket
  const extraDrinksFee = useMemo(() => {
    if (!isPkg) return 0
    return selectedDrinks.reduce((sum, drinkName) => {
      if (!drinkName) return sum
      const d = drinksList.find(x => x.name === drinkName)
      return sum + (d ? Math.max(0, d.price - baseDrinkPrice) : 0)
    }, 0)
  }, [isPkg, selectedDrinks, drinksList, baseDrinkPrice])

  const addonsFee = !isDrink ? ADDONS.filter(a => addons.includes(a.id)).reduce((s, a) => s + a.price, 0) : 0
  const unit = item.price + extraDrinksFee + addonsFee

  const toggle = (id) => setAddons(a => a.includes(id) ? a.filter(x => x !== id) : [...a, id])

  const filledCount = selectedDrinks.filter(Boolean).length
  const remainingDrinks = slotsCount - filledCount
  const isReady = !isPkg || remainingDrinks === 0

  const handleAdd = () => {
    if (!isReady) {
      const missingIdx = selectedDrinks.findIndex(d => !d)
      setDrinkErr(`Silakan pilih ${remainingDrinks} minuman lagi sebelum menambahkan ke keranjang.`)
      const el = document.getElementById(`drink-slot-${missingIdx >= 0 ? missingIdx : 0}`)
      if (el) {
        el.scrollIntoView({ behavior: 'smooth', block: 'center' })
        el.focus()
      }
      return
    }
    setDrinkErr('')
    let key
    if (isPkg) {
      const drinksKey = [...selectedDrinks].sort().join('|')
      const addonsKey = [...addons].sort().join(',')
      key = `${item.id}-${drinksKey}-${addonsKey}-${note.trim()}`
    } else if (isDrink) {
      const iceKey = hasIceOption ? iceLevel : ''
      const sugarKey = isSweetDrink ? sugarLevel : ''
      key = `${item.id}-${iceKey}-${sugarKey}-${note.trim()}`
    } else {
      key = `${item.id}-${[...addons].sort().join(',')}-${note.trim()}`
    }

    onAdd(toCart(item, {
      key,
      drinks: isPkg ? selectedDrinks : [],
      iceLevel: isDrink && hasIceOption ? iceLevel : null,
      sugarLevel: isDrink && isSweetDrink ? sugarLevel : null,
      addons: isDrink ? [] : addons,
      note,
      unit,
      qty,
    }))
  }

  return (
    <div className="overlay" onClick={onClose}>
      <div className="modal" onClick={e => e.stopPropagation()}>
        <button type="button" className="close" onClick={onClose} id="modal-close" aria-label="Tutup">✕</button>
        <Thumb className="modal__img" item={item} />
        <div className="modal__body">
          <div className="card__meta">⭐ {item.rating} · {item.sold} terjual</div>
          <h3>{item.name}</h3>
          <p className="muted">{item.desc}</p>

          {/* Opsi Kustomisasi Minuman (Es & Gula) */}
          {isDrink && (
            <div className="drink-custom-section">
              {hasIceOption && (
                <div className="drink-custom-group">
                  <h4>🧊 Pilihan Es</h4>
                  <div className="drink-opt-pills">
                    {['Normal', 'Less Ice', 'Tanpa Es'].map(opt => (
                      <button
                        key={opt}
                        type="button"
                        className={`drink-opt-pill ${iceLevel === opt ? 'active' : ''}`}
                        onClick={() => setIceLevel(opt)}
                        id={`ice-${opt.toLowerCase().replace(/\s+/g, '-')}`}
                      >
                        {opt}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {isSweetDrink && (
                <div className="drink-custom-group">
                  <h4>🍯 Pilihan Gula</h4>
                  <div className="drink-opt-pills">
                    {['Normal', 'Less Sugar', 'Tanpa Gula'].map(opt => (
                      <button
                        key={opt}
                        type="button"
                        className={`drink-opt-pill ${sugarLevel === opt ? 'active' : ''}`}
                        onClick={() => setSugarLevel(opt)}
                        id={`sugar-${opt.toLowerCase().replace(/\s+/g, '-')}`}
                      >
                        {opt}
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Isi Paket */}
          {isPkg && item.contents && (
            <div className="package-box">
              <h4>🍱 Isi Paket:</h4>
              <ul className="package-list">
                {item.contents.map((c, idx) => (
                  <li key={idx}><i>✓</i> {c}</li>
                ))}
              </ul>
            </div>
          )}

          {/* Pilihan Minuman per Slot */}
          {isPkg && (
            <div className="package-drinks-section">
              <h4>
                🥤 Pilihan Minuman <small>({slotsCount} minuman wajib dipilih)</small>
              </h4>
              <div className="drink-slots">
                {Array.from({ length: slotsCount }).map((_, idx) => (
                  <div key={idx} className="drink-slot-item">
                    <label className="drink-slot-label" htmlFor={`drink-slot-${idx}`}>
                      <span>Slot Minuman {slotsCount > 1 ? `#${idx + 1}` : ''}</span>
                      {selectedDrinks[idx] ? (
                        <small className="green">
                          {(() => {
                            const d = drinksList.find(x => x.name === selectedDrinks[idx])
                            const diff = d ? Math.max(0, d.price - baseDrinkPrice) : 0
                            return diff > 0 ? `+${rupiah(diff)}` : 'Termasuk'
                          })()}
                        </small>
                      ) : (
                        <small className="err">*Belum dipilih</small>
                      )}
                    </label>
                    <select
                      id={`drink-slot-${idx}`}
                      className="input drink-select"
                      value={selectedDrinks[idx]}
                      onChange={e => {
                        const val = e.target.value
                        setDrinkErr('')
                        setSelectedDrinks(prev => {
                          const next = [...prev]
                          next[idx] = val
                          return next
                        })
                      }}
                    >
                      <option value="">— Pilih Minuman {slotsCount > 1 ? `Slot ${idx + 1}` : ''} —</option>
                      {drinksList.map(d => {
                        const diff = Math.max(0, d.price - baseDrinkPrice)
                        const diffText = diff > 0 ? ` (+${rupiah(diff)})` : ' (Termasuk)'
                        return (
                          <option key={d.id} value={d.name}>
                            {d.name}{diffText}
                          </option>
                        )
                      })}
                    </select>
                  </div>
                ))}
              </div>
              {slotsCount > 1 && selectedDrinks[0] && (
                <button
                  type="button"
                  className="drink-quick-sync"
                  id="btn-sync-drinks"
                  onClick={() => { setDrinkErr(''); setSelectedDrinks(Array(slotsCount).fill(selectedDrinks[0])) }}
                >
                  ⚡ Samakan semua slot ({selectedDrinks[0]})
                </button>
              )}
            </div>
          )}

          {/* Tambahan untuk makanan (bukan minuman) */}
          {!isDrink && (
            <>
              <h4>Tambahan <small>(opsional)</small></h4>
              {ADDONS.map(a => (
                <label key={a.id} className={`addon ${addons.includes(a.id) ? 'addon--on' : ''}`}>
                  <input type="checkbox" id={`addon-${a.id}`} checked={addons.includes(a.id)} onChange={() => toggle(a.id)} />
                  <span className="check" />
                  <span className="addon__name">{a.name}</span>
                  <span>+{rupiah(a.price)}</span>
                </label>
              ))}
            </>
          )}

          <input
            className="input"
            id="modal-note"
            placeholder={isDrink ? "Catatan minuman (mis. minta sedotan / gelas terpisah)" : "Catatan (mis. sambal dipisah / es sedikit)"}
            value={note}
            onChange={e => setNote(e.target.value)}
          />

          {drinkErr && <small className="err" style={{ display: 'block', marginTop: 8 }}>{drinkErr}</small>}

          <div className="modal__foot">
            <Qty value={qty} set={setQty} />
            <button type="button" className="btn btn--primary grow" id="modal-tambah" onClick={handleAdd}>
              {isReady ? `Tambah · ${rupiah(unit * qty)}` : `Pilih ${remainingDrinks} minuman lagi`}
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}

function Qty({ value, set, min = 1 }) {
  return (
    <div className="qty">
      <button type="button" onClick={() => set(Math.max(min, value - 1))} aria-label="kurang">−</button>
      <span>{value}</span>
      <button type="button" onClick={() => set(value + 1)} aria-label="tambah">+</button>
    </div>
  )
}

const itemLabel = (i) => itemSubLabel(i)

/* ---------------- Cart Drawer ---------------- */
function CartDrawer({ open, cart, setQty, remove, onClose, onCheckout, onQuick, onShop }) {
  const t = calc(cart)
  const sisa = DISKON_MIN_BOX - t.boxes
  const saran = MENU.filter(m => m.extra && !cart.some(c => c.id === m.id)).slice(0, 4)
  return (
    <>
      <div className={`overlay overlay--drawer ${open ? 'show' : ''}`} onClick={onClose} />
      <aside className={`drawer ${open ? 'open' : ''}`}>
        <div className="drawer__head">
          <h3>🛒 Keranjang <small>({t.boxes} box{t.items - t.boxes > 0 ? ` + ${t.items - t.boxes} item` : ''})</small></h3>
          <button type="button" className="close close--static" onClick={onClose} id="cart-close" aria-label="Tutup keranjang">✕</button>
        </div>
        {cart.length === 0 ? (
          <div className="drawer__empty"><div>🍱</div><p>Keranjang masih kosong.</p><button type="button" className="btn btn--primary" onClick={onShop} id="cart-mulai-belanja">Mulai Belanja</button></div>
        ) : (
          <>
            <div className="drawer__items">
              {cart.map(i => (
                <div key={i.key} className="line">
                  <Thumb item={i} />
                  <div className="line__info">
                    <b>{itemDisplayName(i)}</b>
                    <small>{itemLabel(i)}{i.note && ` · “${i.note}”`}</small>
                    <span className="price">{rupiah(i.unit)}/{i.extra ? 'pcs' : 'box'}</span>
                    <div className="line__act">
                      <Qty value={i.qty} set={(v) => setQty(i.key, v)} />
                      <button type="button" className="link" onClick={() => remove(i.key)}>Hapus</button>
                    </div>
                  </div>
                </div>
              ))}
              {saran.length > 0 && (
                <div className="upsell">
                  <h4>🥤 Lengkapi pesananmu</h4>
                  <div className="upsell__row">
                    {saran.map(m => (
                      <button type="button" key={m.id} className="upsell__item" onClick={() => onQuick(m)} id={`saran-${m.id}`}>
                        <Thumb item={m} />
                        <span>{m.name}</span>
                        <b>+{rupiah(m.price)}</b>
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>
            <div className="drawer__foot">
              <div className={`nudge ${sisa <= 0 ? 'nudge--ok' : ''}`}>
                {sisa > 0 ? <>🎁 Tambah <b>{sisa} box</b> lagi untuk diskon {DISKON_PERSEN}%</> : <>🎉 Hore! Diskon {DISKON_PERSEN}% aktif</>}
                <div className="bar"><i style={{ width: `${Math.min(100, t.boxes / DISKON_MIN_BOX * 100)}%` }} /></div>
              </div>
              <Summary t={t} />
              <button type="button" className="btn btn--primary w100" onClick={onCheckout} id="cart-checkout">Lanjut ke Pengiriman →</button>
            </div>
          </>
        )}
      </aside>
    </>
  )
}

function Summary({ t }) {
  return (
    <div className="summary">
      <div><span>Subtotal ({t.boxes} box{t.items - t.boxes > 0 ? ` + ${t.items - t.boxes} item` : ''})</span><span>{rupiah(t.subtotal)}</span></div>
      {t.diskon > 0 && <div className="green"><span>Diskon grosir {DISKON_PERSEN}%</span><span>−{rupiah(t.diskon)}</span></div>}
      <div><span>Ongkir</span><span>{t.ongkir === 0 ? <em className="green">GRATIS</em> : rupiah(t.ongkir)}</span></div>
      <div className="total"><span>Total</span><span>{rupiah(t.total)}</span></div>
    </div>
  )
}

/* ---------------- Checkout ---------------- */
function Checkout({ cart, onBack, onDone }) {
  const t = calc(cart)
  const [f, setF] = useState({ nama: '', wa: '', label: '', tanggal: tomorrow(), jam: '11:30', alamat: '', catatan: '', bayar: 'transfer' })
  const [err, setErr] = useState({})
  const [submitting, setSubmitting] = useState(false)
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value })

  const submit = async (e) => {
    e.preventDefault()
    if (submitting) return
    const er = {}
    if (!f.nama.trim()) er.nama = 'Nama wajib diisi'
    if (!/^(08|628|\+628)\d{7,12}$/.test(f.wa.replace(/[\s-]/g, ''))) er.wa = 'Nomor WhatsApp tidak valid (contoh 0812xxxx)'
    if (f.tanggal < tomorrow()) er.tanggal = 'Pemesanan minimal H-1'
    if (!f.alamat.trim()) er.alamat = 'Alamat wajib diisi'
    setErr(er)
    if (Object.keys(er).length) return
    setSubmitting(true)
    try {
      await onDone({ ...f, items: cart, t })
    } catch (error) {
      setErr({ form: error.message || 'Gagal membuat pesanan. Coba lagi.' })
      setSubmitting(false)
    }
  }

  const F = ({ k, label, children, full }) => (
    <div className={`field ${full ? 'full' : ''}`}>
      <label htmlFor={`f-${k}`}>{label}</label>
      {children}
      {err[k] && <small className="err">{err[k]}</small>}
    </div>
  )

  if (cart.length === 0) {
    return (
      <section className="section checkout">
        <div className="container">
          <div className="empty-state panel">
            <div>🛒</div>
            <h2>Keranjang masih kosong</h2>
            <p className="muted">Tambahkan menu favorit terlebih dahulu sebelum melanjutkan ke pengiriman.</p>
            <button type="button" className="btn btn--primary" onClick={onBack} id="checkout-empty-katalog">Lihat Katalog →</button>
          </div>
        </div>
      </section>
    )
  }

  return (
    <section className="section checkout">
      <div className="container">
        <button type="button" className="link back" onClick={onBack} id="back-katalog">← Kembali ke Katalog</button>
        <div className="steps">
          {['Keranjang', 'Data Pengiriman', 'Selesai'].map((s, i) => <span key={s} className={i <= 1 ? 'on' : ''}><i>{i + 1}</i>{s}</span>)}
        </div>
        <form className="checkout__grid" onSubmit={submit} noValidate>
          <div className="panel">
            <h3>📦 Data Pengiriman</h3>
            <div className="form">
              {F({ k: 'nama', label: 'Nama Penerima', full: true, children: <input id="f-nama" className="input" value={f.nama} onChange={set('nama')} placeholder="Nama lengkap" /> })}
              {F({ k: 'wa', label: 'Nomor WhatsApp', children: <input id="f-wa" className="input" value={f.wa} onChange={set('wa')} placeholder="08xxxxxxxxxx" inputMode="tel" /> })}
              {F({ k: 'label', label: 'Nama di label box (opsional)', children: <input id="f-label" className="input" value={f.label} onChange={set('label')} placeholder="mis. Divisi Marketing" /> })}
              {F({ k: 'tanggal', label: 'Tanggal antar', children: <input id="f-tanggal" type="date" min={tomorrow()} className="input" value={f.tanggal} onChange={set('tanggal')} /> })}
              {F({ k: 'jam', label: 'Jam antar', children: (
                <select id="f-jam" className="input" value={f.jam} onChange={set('jam')}>
                  {['07:00', '09:00', '11:30', '13:00', '16:00', '18:00'].map(j => <option key={j}>{j}</option>)}
                </select>) })}
              {F({ k: 'alamat', label: 'Alamat Lengkap', full: true, children: <textarea id="f-alamat" className="input" rows="2" value={f.alamat} onChange={set('alamat')} placeholder="Jalan, nomor, gedung/lantai, patokan" /> })}
              {F({ k: 'catatan', label: 'Catatan untuk dapur', full: true, children: <textarea id="f-catatan" className="input" rows="2" value={f.catatan} onChange={set('catatan')} placeholder="mis. 5 box tidak pedas" /> })}
            </div>
            <h4>Metode Pembayaran</h4>
            <div className="pay">
              {[['transfer', '🏦', 'Transfer Bank', 'BCA / BRI / Mandiri'], ['qris', '📱', 'QRIS', 'Semua e-wallet'], ['cod', '💵', 'Bayar di Tempat', 'COD saat box tiba']].map(([v, ic, n, d]) => (
                <label key={v} className={`pay__opt ${f.bayar === v ? 'on' : ''}`}>
                  <input type="radio" name="bayar" id={`pay-${v}`} checked={f.bayar === v} onChange={() => setF({ ...f, bayar: v })} />
                  <span className="pay__ic">{ic}</span><b>{n}</b><small>{d}</small>
                </label>
              ))}
            </div>
          </div>
          <aside className="panel panel--sticky">
            <h3>🧾 Ringkasan</h3>
            {cart.map(i => (
              <div key={i.key} className="line line--sm">
                <Thumb item={i} />
                <div className="line__info"><b>{itemDisplayName(i)} ×{i.qty}</b><small>{itemLabel(i)}</small></div>
                <span>{rupiah(i.unit * i.qty)}</span>
              </div>
            ))}
            <Summary t={t} />
            {err.form && <small className="err" style={{ display: 'block', marginBottom: 8 }}>{err.form}</small>}
            <button type="submit" className="btn btn--primary w100" id="buat-pesanan" disabled={submitting}>
              {submitting ? 'Membuat pesanan…' : 'Buat Pesanan'}
            </button>
          </aside>
        </form>
      </div>
    </section>
  )
}

/* ---------------- Cara Pesan, Testimoni, Footer ---------------- */
function CaraPesan({ go }) {
  const s = [
    ['🍱', 'Pilih Menu', 'Buka katalog, pilih ricebox dan lauk/pelengkap favorit Anda.'],
    ['🛒', 'Isi Keranjang', 'Tentukan jumlah box, diskon grosir 10% otomatis terhitung mulai 5 box.'],
    ['📍', 'Data Pengiriman', 'Tentukan tanggal pre-order (minimal H-1), jam antar, dan alamat lengkap.'],
    ['💬', 'Konfirmasi WhatsApp', 'Kirim rincian pesanan ke WhatsApp kami untuk konfirmasi dan proses masak.']
  ]
  return (
    <section className="section page page--cara" id="cara-pesan">
      <div className="container">
        <div className="section__head">
          <span className="eyebrow">Mudah & Cepat</span>
          <h2>Cara Pesan</h2>
          <p>Pre-order mudah melalui katalog dan langsung konfirmasi pesanan via WhatsApp.</p>
        </div>
        <div className="steps-grid">
          {s.map(([ic, h, p], i) => (
            <div key={h} className="step-card">
              <span className="step-card__no">{i + 1}</span>
              <div className="step-card__ic">{ic}</div>
              <h3>{h}</h3>
              <p>{p}</p>
            </div>
          ))}
        </div>
        <div className="page-cta"><a href="#/katalog" className="btn btn--primary" id="cara-ke-katalog" onClick={e => { if (go) { e.preventDefault(); go('katalog') } }}>Mulai Pesan Sekarang →</a></div>
      </div>
    </section>
  )
}

function Testimoni({ go }) {
  const testimonials = useTestimonials()
  const { avg, count } = calcRatingSummary(testimonials)

  const [nama, setNama] = useState('')
  const [rating, setRating] = useState(5)
  const [hoverRating, setHoverRating] = useState(0)
  const [isi, setIsi] = useState('')
  const [menu, setMenu] = useState('')
  const [errors, setErrors] = useState({})
  const [submitting, setSubmitting] = useState(false)
  const [successMsg, setSuccessMsg] = useState('')
  const [visibleCount, setVisibleCount] = useState(6)

  // Menu dan paket untuk pilihan menu yang diulas
  const menuOptions = useMemo(() => MENU.filter(m => !m.extra), [])

  const ratingLabels = {
    1: 'Kecewa (1/5)',
    2: 'Kurang Puas (2/5)',
    3: 'Cukup (3/5)',
    4: 'Puas (4/5)',
    5: 'Sangat Puas (5/5)',
  }

  const handleSubmit = (e) => {
    e.preventDefault()
    const err = {}
    const trimmedNama = nama.trim()
    const trimmedIsi = isi.trim()

    if (!trimmedNama) {
      err.nama = 'Nama wajib diisi'
    } else if (trimmedNama.length > 50) {
      err.nama = 'Nama maksimal 50 karakter'
    }

    if (!rating || rating < 1 || rating > 5) {
      err.rating = 'Pilih rating bintang 1 sampai 5'
    }

    if (!trimmedIsi) {
      err.isi = 'Isi ulasan wajib diisi'
    } else if (trimmedIsi.length < 10) {
      err.isi = 'Isi ulasan minimal 10 karakter'
    } else if (trimmedIsi.length > 300) {
      err.isi = 'Isi ulasan maksimal 300 karakter'
    }

    setErrors(err)
    if (Object.keys(err).length > 0) return

    setSubmitting(true)
    try {
      addTestimonial({
        nama: trimmedNama,
        rating,
        isi: trimmedIsi,
        menu: menu.trim(),
      })

      // Bersihkan form & tampilkan pesan terima kasih
      setNama('')
      setRating(5)
      setIsi('')
      setMenu('')
      setErrors({})
      setSuccessMsg('🎉 Terima kasih atas ulasan Anda! Testimoni berhasil dikirim.')
      setTimeout(() => setSuccessMsg(''), 5000)
    } catch (error) {
      setErrors({ form: error.message || 'Gagal mengirim testimoni. Silakan coba lagi.' })
    } finally {
      setSubmitting(false)
    }
  }

  const visibleList = testimonials.slice(0, visibleCount)

  return (
    <section className="section section--pink page" id="testimoni">
      <div className="container">
        <div className="section__head">
          <span className="eyebrow">Kata Mereka</span>
          <h2>Testimoni Pelanggan</h2>
          <p>Ulasan jujur dari kantor, kampus, dan penyelenggara acara yang telah mempercayakan konsumsi pada Nyam Box.</p>
        </div>

        {/* Ringkasan Rata-rata Rating & Jumlah Ulasan */}
        <div className="testi-header-summary">
          <div className="rating-badge">
            <span className="stars">{'★'.repeat(Math.max(1, Math.round(Number(avg))))}</span>
            <b>{avg} / 5.0</b>
            <span>({count} Ulasan)</span>
          </div>
        </div>

        {/* Form Tulis Testimoni */}
        <div className="testi-form-wrapper">
          <div className="panel">
            <h3>✍️ Tulis Testimoni</h3>
            <p className="muted small" style={{ marginBottom: '18px' }}>
              Bagikan pengalaman Anda memesan di Nyam Box untuk membantu pelanggan lainnya.
            </p>

            {successMsg && (
              <div className="testi-alert-success" id="testi-success-alert" style={{ marginBottom: '16px' }}>
                <span>{successMsg}</span>
              </div>
            )}
            {errors.form && (
              <small className="err" style={{ display: 'block', marginBottom: '12px' }}>
                {errors.form}
              </small>
            )}

            <form onSubmit={handleSubmit} className="testi-form" noValidate>
              <div className="field">
                <label htmlFor="testi-nama">
                  Nama Anda / Kantor <span className="err">*</span>
                </label>
                <input
                  id="testi-nama"
                  className="input"
                  placeholder="Contoh: Rina / Divisi Operasional"
                  value={nama}
                  maxLength={50}
                  onChange={e => setNama(e.target.value)}
                />
                {errors.nama && <small className="err">{errors.nama}</small>}
              </div>

              <div className="field">
                <label>
                  Rating Bintang <span className="err">*</span>
                </label>
                <div className="star-rating">
                  {[1, 2, 3, 4, 5].map(star => {
                    const active = (hoverRating || rating) >= star
                    return (
                      <button
                        key={star}
                        type="button"
                        id={`star-${star}`}
                        className={`star-btn ${active ? 'active' : ''}`}
                        onClick={() => setRating(star)}
                        onMouseEnter={() => setHoverRating(star)}
                        onMouseLeave={() => setHoverRating(0)}
                        aria-label={`${star} Bintang`}
                      >
                        ★
                      </button>
                    )
                  })}
                  <span className="star-rating-label">
                    {ratingLabels[hoverRating || rating]}
                  </span>
                </div>
                {errors.rating && <small className="err">{errors.rating}</small>}
              </div>

              <div className="field">
                <label htmlFor="testi-menu">
                  Menu yang Dipesan <small className="muted">(opsional)</small>
                </label>
                <select
                  id="testi-menu"
                  className="input"
                  value={menu}
                  onChange={e => setMenu(e.target.value)}
                >
                  <option value="">— Pilih Menu / Paket yang Dipesan —</option>
                  {menuOptions.map(m => (
                    <option key={m.id} value={m.name}>
                      {m.name}
                    </option>
                  ))}
                </select>
              </div>

              <div className="field">
                <label htmlFor="testi-isi">
                  Isi Ulasan <span className="err">*</span>
                </label>
                <textarea
                  id="testi-isi"
                  className="input"
                  rows="3"
                  maxLength={300}
                  placeholder="Ceritakan rasa masakan, kemasan, atau ketepatan pengantaran kami... (10 - 300 karakter)"
                  value={isi}
                  onChange={e => setIsi(e.target.value)}
                />
                <div className={`char-counter ${isi.trim().length > 0 && isi.trim().length < 10 ? 'warning' : ''}`}>
                  {isi.length}/300 karakter {isi.trim().length > 0 && isi.trim().length < 10 && '· (Minimal 10 karakter)'}
                </div>
                {errors.isi && <small className="err">{errors.isi}</small>}
              </div>

              <button
                type="submit"
                className="btn btn--primary"
                id="btn-kirim-testimoni"
                disabled={submitting}
                style={{ alignSelf: 'flex-start' }}
              >
                {submitting ? 'Mengirim...' : 'Kirim Testimoni'}
              </button>
            </form>
          </div>
        </div>

        {/* Daftar Testimoni Pelanggan */}
        <div className="testi">
          {visibleList.map(item => (
            <figure key={item.id} className="testi__card">
              <div className="testi__top">
                <div className="stars">{'★'.repeat(Number(item.rating) || 5)}</div>
                <span className="testi__date">{fmtTestiDate(item.tanggal)}</span>
              </div>
              <blockquote>“{item.isi}”</blockquote>
              <figcaption>
                <span className="avatar">{(item.nama || 'P')[0].toUpperCase()}</span>
                <div style={{ display: 'flex', flexDirection: 'column' }}>
                  <span>{item.nama}</span>
                  {item.menu && <span className="testi-badge-menu">🍱 {item.menu}</span>}
                </div>
              </figcaption>
            </figure>
          ))}
        </div>

        {/* Tombol Muat Lebih Banyak */}
        {testimonials.length > visibleCount && (
          <div style={{ textAlign: 'center', marginTop: '28px' }}>
            <button
              type="button"
              className="btn btn--ghost"
              id="testi-load-more"
              onClick={() => setVisibleCount(c => c + 6)}
            >
              Muat Lebih Banyak ({testimonials.length - visibleCount} ulasan lagi)
            </button>
          </div>
        )}

        <div className="page-cta">
          <a href="#/katalog" className="btn btn--primary" id="testi-ke-katalog" onClick={e => { if (go) { e.preventDefault(); go('katalog') } }}>
            Coba Sendiri, Lihat Katalog →
          </a>
        </div>
      </div>
    </section>
  )
}

function Footer({ go }) {
  return (
    <footer className="footer">
      <div className="container footer__grid">
        <div><div className="logo logo--light"><span className="logo__icon">🍱</span> Nyam<b>Box</b></div><p>Ricebox hangat untuk kantor, kampus, dan acara Anda.</p></div>
        <div><h4>Jam Operasional</h4><p>Senin – Sabtu<br />06.00 – 19.00 WIB</p></div>
        <div><h4>Kontak</h4><p>📞 0831-7582-5081<br />📍 Jl. Contoh No. 12, Kota Anda<br />📸 @nyambox.id</p></div>
      </div>
      <p className="footer__copy">© 2026 Nyam Box · Praktikum E-Commerce Manajemen Informatika<br />Sebagian foto: Wikimedia Commons (CC BY-SA)<br /><button type="button" className="footer__admin" onClick={() => go('admin')} id="footer-admin">🔐 Admin</button></p>
    </footer>
  )
}

/* ---------------- App ---------------- */
const ROUTES = ['home', 'katalog', 'cara-pesan', 'testimoni', 'pesanan', 'checkout', 'success', 'admin']
const getRoute = () => { const r = location.hash.replace(/^#\/?/, ''); return ROUTES.includes(r) ? r : 'home' }

function AdminRedirect() {
  useEffect(() => { window.location.replace('/admin') }, [])
  return null
}

export default function App() {
  const [cart, setCart] = useState(() => JSON.parse(localStorage.getItem('ricebox-cart') || '[]'))
  const [pick, setPick] = useState(null)
  const [drawer, setDrawer] = useState(false)
  const [page, setPage] = useState(getRoute)
  const [lastKode, setLastKode] = useState(() => getMyCodes()[0] || null)
  const [lastOrder, setLastOrder] = useState(null)
  const [toast, setToast] = useState('')
  const { orders } = useOrders()
  const order = orders.find(o => o.kode === lastKode) || (lastOrder?.kode === lastKode ? lastOrder : null)

  useEffect(() => {
    const f = () => { setPage(getRoute()); window.scrollTo({ top: 0 }) }
    window.addEventListener('hashchange', f); return () => window.removeEventListener('hashchange', f)
  }, [])
  useEffect(() => { localStorage.setItem('ricebox-cart', JSON.stringify(cart)) }, [cart])
  useEffect(() => { if (!toast) return; const t = setTimeout(() => setToast(''), 2200); return () => clearTimeout(t) }, [toast])
  useEffect(() => { document.body.style.overflow = pick || drawer ? 'hidden' : '' }, [pick, drawer])
  useEffect(() => {
    const titles = { home: 'Beranda', katalog: 'Katalog', 'cara-pesan': 'Cara Pesan', testimoni: 'Testimoni', pesanan: 'Pesanan Saya', checkout: 'Checkout', success: 'Pesanan Berhasil', admin: 'Admin' }
    document.title = `${titles[page] || 'Nyam Box'} — Nyam Box`
  }, [page])

  const go = (p) => {
    setDrawer(false)
    setPick(null)
    if (p === 'admin') {
      window.location.href = '/admin'
      return
    }
    const targetHash = p === 'home' ? '#/' : `#/${p}`
    if (location.hash === targetHash || (p === 'home' && !location.hash)) {
      setPage(p)
      window.scrollTo({ top: 0, behavior: 'smooth' })
    } else {
      location.hash = targetHash
      setPage(p)
    }
  }
  const add = (item) => {
    setCart(c => { const ex = c.find(i => i.key === item.key); return ex ? c.map(i => i.key === item.key ? { ...i, qty: i.qty + item.qty } : i) : [...c, item] })
    setPick(null); setToast(`✅ ${item.qty}× ${item.name} masuk keranjang`)
  }
  const quick = (m) => add(toCart(m))
  const count = cart.reduce((s, i) => s + i.qty, 0)

  return (
    <>
      <Navbar count={count} onCart={() => setDrawer(true)} go={go} page={page} />
      <main key={page} className="page-anim">
        {page === 'home' && <HomePage onPick={setPick} onQuick={quick} go={go} />}
        {page === 'katalog' && <Katalog onPick={setPick} onQuick={quick} />}
        {page === 'cara-pesan' && <CaraPesan go={go} />}
        {page === 'testimoni' && <Testimoni go={go} />}
        {page === 'pesanan' && <MyOrders initial={lastKode} onShop={() => go('katalog')} />}
        {page === 'checkout' && <Checkout cart={cart} onBack={() => go('katalog')} onDone={async (o) => { const created = await createOrder(o); setLastOrder(created); setLastKode(created.kode); setCart([]); go('success') }} />}
        {page === 'success' && (order ? <Success order={order} onHome={() => go('home')} onOrders={() => go('pesanan')} onTestimoni={() => go('testimoni')} /> : <Hero go={go} />)}
        {page === 'admin' && <AdminRedirect />}
      </main>
      <Footer go={go} />
      {pick && <DetailModal item={pick} onClose={() => setPick(null)} onAdd={add} />}
      <CartDrawer open={drawer} cart={cart} onClose={() => setDrawer(false)} onQuick={quick} onShop={() => { setDrawer(false); go('katalog') }}
        setQty={(k, v) => setCart(c => c.map(i => i.key === k ? { ...i, qty: v } : i))}
        remove={(k) => setCart(c => c.filter(i => i.key !== k))}
        onCheckout={() => { setDrawer(false); go('checkout') }} />
      {count > 0 && page === 'katalog' && !drawer && (
        <button type="button" className="fab" onClick={() => setDrawer(true)} id="fab-cart">🛒 {count} item · {rupiah(calc(cart).total)}</button>
      )}
      {toast && <div className="toast">{toast}</div>}
      {page !== 'admin' && <Chatbot onPick={setPick} onQuick={quick} go={go} />}
    </>
  )
}
