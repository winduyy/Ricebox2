export const MENU = [
  /* ---- Paket Menu (dengan Minuman yang Bisa Dipilih) ---- */
  {
    id: 11,
    name: 'Paket Hemat',
    desc: '1 Ricebox Ayam Crispy + 1 Minuman Segar Pilihan. Pas dan hemat untuk makan siang harian.',
    price: 25000,
    cat: 'Paket',
    img: '/img/menu_crispy.png',
    sold: 524,
    rating: 4.9,
    tag: 'Paket Hemat',
    isPackage: true,
    drinkSlots: 1,
    boxesCount: 1,
    baseDrinkPrice: 4000,
    contents: [
      '1 Box Ricebox Ayam Goreng Crispy Gurih',
      '1 Minuman Segar Pilihan Bebas',
    ],
  },
  {
    id: 12,
    name: 'Paket Lengkap',
    desc: '1 Ricebox Ayam Katsu Saus Wijen + 1 Pelengkap Renyah/Buah + 1 Minuman Segar Pilihan. Kenyang maksimal!',
    price: 32000,
    cat: 'Paket',
    img: '/img/menu_katsu.png',
    sold: 468,
    rating: 4.9,
    tag: 'Paket Lengkap',
    isPackage: true,
    drinkSlots: 1,
    boxesCount: 1,
    baseDrinkPrice: 4000,
    contents: [
      '1 Box Ricebox Ayam Katsu Saus Wijen',
      '1 Pelengkap Renyah (Kerupuk) / Buah Potong',
      '1 Minuman Segar Pilihan Bebas',
    ],
  },
  {
    id: 13,
    name: 'Paket Rapat / Acara (5 Box)',
    desc: '5 Box Ricebox aneka rasa favorit + 5 Minuman Segar Pilihan. Pas untuk konsumsi meeting & kumpul divisi.',
    price: 120000,
    cat: 'Paket',
    img: '/img/menu_paket.png',
    sold: 215,
    rating: 4.9,
    tag: 'Paket 5 Box',
    isPackage: true,
    drinkSlots: 5,
    boxesCount: 5,
    baseDrinkPrice: 4000,
    contents: [
      '5 Box Ricebox Aneka Rasa (Katsu, Geprek, Crispy)',
      '5 Minuman Segar Pilihan (Bebas Kombinasi per Box)',
    ],
  },

  /* ---- Menu Ricebox Ala Carte ---- */
  { id: 1, name: 'Ricebox Ayam Katsu Saus Wijen', desc: 'Ayam katsu panko, saus dan wijen, tumis jagung wortel, sambal, nasi putih.', price: 25000, cat: 'Ayam', img: '/img/menu_katsu.png', sold: 412, rating: 4.9, tag: 'Terlaris', spicy: 1 },
  { id: 2, name: 'Rice Bowl Ayam Geprek Sambal Bawang', desc: 'Ayam crispy dengan sambal bawang segar, selada, timun, nasi putih.', price: 19000, cat: 'Ayam', img: '/img/menu_geprek.png', sold: 356, rating: 4.8, tag: 'Pedas', spicy: 3 },
  { id: 3, name: 'Rice Bowl Ayam Suwir Kemangi', desc: 'Nasi putih, ayam suwir pedas daun kemangi, selada, irisan timun.', price: 12000, cat: 'Ayam', img: '/img/menu_suwir.png', sold: 289, rating: 4.7, tag: 'Hemat', spicy: 2 },
  { id: 4, name: 'Ricebox Ayam Goreng Crispy', desc: 'Ayam goreng tepung renyah, lalapan, gorengan, sambal, nasi putih.', price: 22000, cat: 'Ayam', img: '/img/menu_crispy.png', sold: 330, rating: 4.8, tag: 'Favorit', spicy: 1 },
  { id: 5, name: 'Paket Acara Rendang Komplit', desc: 'Nasi, rendang sapi, telur balado, sayur, kerupuk. Cocok untuk rapat & syukuran.', price: 32000, cat: 'Paket', img: '/img/menu_paket.png', sold: 198, rating: 4.9, tag: 'Min. 20 box', spicy: 1 },
  { id: 6, name: 'Ricebox Telur Balado', desc: 'Dua telur rebus sambal balado merah, tumis buncis, kerupuk, nasi putih.', price: 15000, cat: 'Telur', img: '/img/menu_telur.png', sold: 301, rating: 4.7, tag: 'Paling Hemat', spicy: 2 },
  { id: 7, name: 'Ricebox Udang Balado', desc: 'Udang segar bumbu balado, tumis sayur, sambal, nasi putih.', price: 28000, cat: 'Seafood', img: '/img/menu_udang.png', sold: 187, rating: 4.8, tag: 'Baru', spicy: 2 },
  { id: 8, name: 'Ricebox Ikan Nila Bakar', desc: 'Ikan nila bakar kecap, sambal matah, lalapan timun & kemangi, nasi putih.', price: 26000, cat: 'Seafood', img: '/img/menu_ikan.png', sold: 164, rating: 4.8, tag: 'Sehat', spicy: 1 },
  { id: 9, name: 'Ricebox Cumi Cabai Hijau', desc: 'Cumi empuk tumis cabai hijau, tahu goreng, nasi putih.', price: 27000, cat: 'Seafood', img: '/img/menu_cumi.png', sold: 142, rating: 4.7, tag: 'Pedas', spicy: 3 },

  /* ---- Minuman & Pelengkap (tidak dihitung sebagai box) ---- */
  { id: 101, name: 'Air Mineral 600ml', desc: 'Air mineral botol dingin.', price: 4000, cat: 'Minuman', img: '/img/drink_air.png', sold: 520, rating: 4.9, tag: 'Dingin', extra: true },
  { id: 102, name: 'Es Teh Manis', desc: 'Teh melati manis dengan es batu, cup tertutup.', price: 5000, cat: 'Minuman', img: '/img/drink_esteh.png', sold: 610, rating: 4.9, tag: 'Terlaris', extra: true },
  { id: 103, name: 'Es Jeruk Peras', desc: 'Jeruk peras segar dengan es batu.', price: 7000, cat: 'Minuman', img: '/img/drink_esjeruk.png', sold: 344, rating: 4.8, tag: 'Segar', extra: true },
  { id: 104, name: 'Es Teh Tawar', desc: 'Teh tanpa gula untuk yang jaga asupan.', price: 4000, cat: 'Minuman', img: '/img/drink_tehtawar.jpg', sold: 120, rating: 4.7, tag: 'Tanpa Gula', extra: true },
  { id: 201, name: 'Kerupuk Udang', desc: 'Kerupuk udang renyah, kemasan per bungkus.', price: 2000, cat: 'Pelengkap', img: '/img/side_kerupuk.jpg', sold: 450, rating: 4.8, tag: 'Renyah', extra: true },
  { id: 202, name: 'Buah Potong', desc: 'Semangka, nanas, dan buah segar potong dalam cup.', price: 5000, cat: 'Pelengkap', img: '/img/side_buah.jpg', sold: 233, rating: 4.8, tag: 'Segar', extra: true },
  { id: 203, name: 'Sambal Extra', desc: 'Sambal bawang tambahan, cup kecil.', price: 2000, cat: 'Pelengkap', img: '/img/side_sambal.jpg', sold: 310, rating: 4.9, tag: 'Pedas', extra: true },
  { id: 204, name: 'Puding Cokelat', desc: 'Puding cokelat lembut sebagai pencuci mulut.', price: 6000, cat: 'Pelengkap', img: '/img/side_puding.jpg', sold: 175, rating: 4.7, tag: 'Dessert', extra: true },
]

export const CATEGORIES = ['Semua', 'Paket', 'Ayam', 'Telur', 'Seafood', 'Minuman', 'Pelengkap']

export const ADDONS = [
  { id: 'nasi', name: 'Tambah Nasi', price: 4000 },
  { id: 'kerupuk', name: 'Kerupuk', price: 2000 },
  { id: 'buah', name: 'Buah Potong', price: 5000 },
  { id: 'telur', name: 'Telur Ceplok', price: 4000 },
]

export const ONGKIR = 3000
export const FREE_ONGKIR_MIN = 300000
export const DISKON_MIN_BOX = 5
export const DISKON_PERSEN = 10
export const WA_NUMBER = '6283175825081' // nomor WhatsApp usaha
export const BANK_INFO = 'BCA 1234567890 a.n. Nyam Box'

export const rupiah = (n) => 'Rp' + Number(n || 0).toLocaleString('id-ID')

/**
 * Format daftar minuman yang dipilih, misal:
 * ['Es Teh Manis'] -> 'Es Teh Manis'
 * ['Es Teh Manis', 'Es Teh Manis', 'Es Jeruk Peras'] -> '2x Es Teh Manis, 1x Es Jeruk Peras'
 */
export function formatDrinks(drinks = []) {
  if (!drinks || !drinks.length) return ''
  const counts = {}
  drinks.forEach((d) => {
    if (d) counts[d] = (counts[d] || 0) + 1
  })
  const entries = Object.entries(counts)
  if (!entries.length) return ''
  return entries
    .map(([name, count]) => (count > 1 ? `${count}x ${name}` : name))
    .join(', ')
}

/**
 * Nama tampilan item untuk keranjang, checkout, nota, dan WhatsApp.
 * Contoh: "Paket Hemat — Es Teh Manis"
 */
export function itemDisplayName(item) {
  if (!item) return ''
  if (item.isPackage && item.drinks && item.drinks.length > 0) {
    const drinksStr = formatDrinks(item.drinks)
    if (drinksStr) return `${item.name} — ${drinksStr}`
  }
  return item.name
}

/**
 * Format label addons untuk item
 */
export function addonLabel(ids = []) {
  if (!ids || !ids.length) return 'Tanpa Tambahan'
  return ADDONS.filter((a) => ids.includes(a.id)).map((a) => a.name).join(', ')
}

/**
 * Format label kustomisasi minuman di bawah nama item di keranjang.
 * Contoh: "Es Teh Manis, Less Ice, Less Sugar"
 */
export function formatDrinkCustom(item) {
  if (!item) return ''
  const opts = [item.iceLevel, item.sugarLevel].filter(Boolean)
  if (!opts.length) return ''
  return `${item.name}, ${opts.join(', ')}`
}

/**
 * Format sublabel detail item untuk keranjang, checkout, dan nota
 */
export function itemSubLabel(i) {
  if (!i) return ''
  if (i.isPackage) {
    return i.addons && i.addons.length ? addonLabel(i.addons) : 'Paket Menu'
  }
  if (i.cat === 'Minuman') {
    const custom = formatDrinkCustom(i)
    if (custom) return custom
    return 'Minuman'
  }
  return i.extra ? 'Pelengkap' : addonLabel(i.addons)
}
