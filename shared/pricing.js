export const ONGKIR = 3000
export const FREE_ONGKIR_MIN = 300000
export const DISKON_MIN_BOX = 5
export const DISKON_PERSEN = 10
export const WA_NUMBER = '6283175825081'
export const BANK_INFO = 'BCA 1234567890 a.n. Nyam Box'

export const STATUSES = ['Pesanan Dibuat', 'Diantar', 'Selesai']
export const STATUS_INFO = {
  'Pesanan Dibuat': { icon: '🧾', desc: 'Pesanan diterima & sedang disiapkan dapur' },
  'Diantar': { icon: '🛵', desc: 'Kurir sedang menuju lokasi Anda' },
  'Selesai': { icon: '🎉', desc: 'Pesanan telah diterima. Selamat makan!' },
}
export const CANCELLED = 'Dibatalkan'

/**
 * Hitung ulang ringkasan biaya pesanan dari daftar item.
 * Dipakai bersama oleh klien (App.jsx) dan server (validasi checkout).
 */
export function calcTotals(cart = []) {
  const boxItems = cart.filter((i) => !i.extra)
  const boxes = boxItems.reduce((s, i) => s + (Number(i.boxesCount) || 1) * Number(i.qty || 0), 0)
  const items = cart.reduce((s, i) => s + Number(i.qty || 0), 0)
  const subtotal = cart.reduce((s, i) => s + Number(i.unit || 0) * Number(i.qty || 0), 0)
  const boxSubtotal = boxItems.reduce((s, i) => s + Number(i.unit || 0) * Number(i.qty || 0), 0)
  const diskon = boxes >= DISKON_MIN_BOX ? Math.round((boxSubtotal * DISKON_PERSEN) / 100) : 0
  const ongkir = items === 0 || subtotal - diskon >= FREE_ONGKIR_MIN ? 0 : ONGKIR
  return { boxes, items, subtotal, diskon, ongkir, total: subtotal - diskon + ongkir }
}
