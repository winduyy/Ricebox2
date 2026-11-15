import { useEffect, useState } from 'react'

/**
 * Modul Penyimpanan & Layanan Testimoni Ricebox.
 * Saat ini menggunakan localStorage dan event bus browser agar reaktif dan sinkron antar-tab.
 * Struktur data dirancang bersih dan modular sehingga lapisan ini dapat diganti
 * dengan REST API / backend database (Supabase, Firebase, Node.js) tanpa mengubah UI.
 */

const KEY = 'ricebox-testimonials'
const EVT = 'ricebox-testimonials-change'

/** Data awal (seed) testimoni bawaan */
export const SEED_TESTIMONIALS = [
  {
    id: 'seed-1',
    nama: 'Rina, HRD PT Maju',
    rating: 5,
    isi: 'Pesan 40 box untuk rapat, datang tepat waktu dan nama tiap orang ada di label. Rapi banget!',
    menu: 'Paket Rapat / Acara (5 Box)',
    tanggal: '2026-11-10T09:30:00.000Z',
  },
  {
    id: 'seed-2',
    nama: 'Dimas, Mahasiswa',
    rating: 5,
    isi: 'Geprek sambal bawangnya nagih, harga ramah kantong. Langganan tiap Jumat.',
    menu: 'Rice Bowl Ayam Geprek Sambal Bawang',
    tanggal: '2026-11-08T13:15:00.000Z',
  },
  {
    id: 'seed-3',
    nama: 'Bu Sari, Arisan',
    rating: 5,
    isi: 'Paket rendang komplit enak, porsinya pas. Ibu-ibu arisan pada nanya pesan di mana.',
    menu: 'Paket Acara Rendang Komplit',
    tanggal: '2026-11-04T16:00:00.000Z',
  },
]

/**
 * Bersihkan string untuk mencegah serangan XSS / injeksi HTML.
 */
export function sanitizeInput(str) {
  if (typeof str !== 'string') return ''
  return str
    .replace(/[<>]/g, '') // Hapus kurung siku tag HTML
    .trim()
}

/**
 * Ambil seluruh testimoni dari penyimpanan lokal.
 * Mengembalikan seed data jika belum ada testimoni tersimpan.
 */
export function getTestimonials() {
  try {
    const raw = localStorage.getItem(KEY)
    if (!raw) {
      localStorage.setItem(KEY, JSON.stringify(SEED_TESTIMONIALS))
      return SEED_TESTIMONIALS
    }
    const list = JSON.parse(raw)
    if (!Array.isArray(list) || list.length === 0) {
      localStorage.setItem(KEY, JSON.stringify(SEED_TESTIMONIALS))
      return SEED_TESTIMONIALS
    }
    return list
  } catch (err) {
    console.error('Gagal membaca testimoni:', err)
    return SEED_TESTIMONIALS
  }
}

/**
 * Tambahkan testimoni baru ke penyimpanan.
 * Validasi ketat dilakukan di sini sebelum disimpan.
 */
export function addTestimonial({ nama, rating, isi, menu }) {
  const cleanNama = sanitizeInput(nama)
  const cleanIsi = sanitizeInput(isi)
  const cleanMenu = sanitizeInput(menu || '')
  const numRating = Number(rating)

  if (!cleanNama || cleanNama.length > 50) {
    throw new Error('Nama wajib diisi dan maksimal 50 karakter.')
  }
  if (!numRating || numRating < 1 || numRating > 5) {
    throw new Error('Rating harus antara 1 sampai 5 bintang.')
  }
  if (!cleanIsi || cleanIsi.length < 10 || cleanIsi.length > 300) {
    throw new Error('Isi ulasan minimal 10 karakter dan maksimal 300 karakter.')
  }

  const newTestimonial = {
    id: 't-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 6),
    nama: cleanNama,
    rating: numRating,
    isi: cleanIsi,
    menu: cleanMenu || null,
    tanggal: new Date().toISOString(),
  }

  const current = getTestimonials()
  const updated = [newTestimonial, ...current]

  try {
    localStorage.setItem(KEY, JSON.stringify(updated))
    window.dispatchEvent(new Event(EVT))
  } catch (err) {
    console.error('Gagal menyimpan testimoni:', err)
    throw new Error('Gagal menyimpan ke penyimpanan lokal.', { cause: err })
  }

  return newTestimonial
}

/**
 * Hook React: Mendapatkan daftar testimoni yang selalu reaktif dan sinkron.
 */
export function useTestimonials() {
  const [testimonials, setTestimonials] = useState(getTestimonials)

  useEffect(() => {
    const refresh = () => setTestimonials(getTestimonials())
    window.addEventListener(EVT, refresh)
    window.addEventListener('storage', refresh)
    return () => {
      window.removeEventListener(EVT, refresh)
      window.removeEventListener('storage', refresh)
    }
  }, [])

  return testimonials
}

/**
 * Hitung rata-rata rating dan total ulasan.
 */
export function calcRatingSummary(list = []) {
  if (!list.length) return { avg: 5.0, count: 0 }
  const total = list.reduce((sum, item) => sum + (Number(item.rating) || 0), 0)
  const avg = (total / list.length).toFixed(1)
  return { avg, count: list.length }
}

/** Format tanggal ramah pengguna untuk testimoni */
export function fmtTestiDate(iso) {
  if (!iso) return ''
  try {
    return new Date(iso).toLocaleDateString('id-ID', {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
    })
  } catch {
    return ''
  }
}
