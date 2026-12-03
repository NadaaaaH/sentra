import { useEffect, useState, useMemo } from 'react'
import { motion } from 'motion/react'
import { MapPin } from 'lucide-react'
import { apiFetch } from '../lib/api'
import jateng from '../data/jateng.json'
import { WARNA_URGENSI, NAMA_URGENSI } from '../data/urgensi'

const KODE_KLATEN = '3310'

const muncul = (delay) => ({
  initial: { opacity: 0, y: 30, scale: 0.95 },
  animate: { opacity: 1, y: 0, scale: 1 },
  transition: { duration: 0.6, delay, ease: 'easeOut' },
})

// ---------- Proyeksi GeoJSON → SVG ----------
function semuaPoligon(geom) {
  return geom.type === 'Polygon' ? [geom.coordinates] : geom.coordinates
}

function buatPathSvg(feature, minX, maxX, minY, maxY, W, H) {
  const k = Math.cos((((minY + maxY) / 2) * Math.PI) / 180)
  const skala = W / ((maxX - minX) * k)
  const proyeksi = ([x, y]) =>
    `${((x - minX) * k * skala).toFixed(2)},${((maxY - y) * skala).toFixed(2)}`
  return semuaPoligon(feature.geometry)
    .map((poli) =>
      poli.map((ring) => 'M' + ring.map(proyeksi).join('L') + 'Z').join(''),
    )
    .join('')
}

// Hitung bounding box seluruh Jawa Tengah (agar projeksi konsisten)
let gMinX = Infinity, gMaxX = -Infinity, gMinY = Infinity, gMaxY = -Infinity
jateng.features.forEach((f) =>
  semuaPoligon(f.geometry).forEach((poli) =>
    poli.forEach((ring) =>
      ring.forEach(([x, y]) => {
        if (x < gMinX) gMinX = x
        if (x > gMaxX) gMaxX = x
        if (y < gMinY) gMinY = y
        if (y > gMaxY) gMaxY = y
      }),
    ),
  ),
)

const SVG_W = 400
const SVG_H = (() => {
  const k = Math.cos((((gMinY + gMaxY) / 2) * Math.PI) / 180)
  return (gMaxY - gMinY) * (SVG_W / ((gMaxX - gMinX) * k))
})()

// Bounding box khusus Klaten (sedikit zoom-in)
function bboxKlaten(feature) {
  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity
  semuaPoligon(feature.geometry).forEach((poli) =>
    poli.forEach((ring) =>
      ring.forEach(([x, y]) => {
        if (x < minX) minX = x
        if (x > maxX) maxX = x
        if (y < minY) minY = y
        if (y > maxY) maxY = y
      }),
    ),
  )
  return { minX, maxX, minY, maxY }
}

// Konversi indeks urgensi skala 1–5 ke persentase bar 0–100
function indeksToPersen(indeks) {
  if (indeks === null || indeks === undefined) return 0
  return Math.min(100, Math.round(((indeks - 1) / 4) * 100))
}

// Warna bar urgensi berdasarkan nilai kontinu 1-5
function warnaIndeks(indeks) {
  if (indeks === null) return { bar: '#CCCCCC', label: '—' }
  const kelas = Math.min(5, Math.max(1, Math.round(indeks)))
  return { bar: WARNA_URGENSI[kelas], label: NAMA_URGENSI[kelas] }
}

function HeroVisual() {
  const [data, setData] = useState(null)
  const [memuat, setMemuat] = useState(true)

  // Ambil data Klaten dari API
  useEffect(() => {
    let aktif = true
    setMemuat(true)
    apiFetch(`v1/regions/kabupaten/${KODE_KLATEN}`)
      .then((r) => r.json())
      .then((json) => {
        if (!aktif) return
        setData(json?.data ?? json)
      })
      .catch(() => { if (aktif) setData(null) })
      .finally(() => { if (aktif) setMemuat(false) })
    return () => { aktif = false }
  }, [])

  // Hitung path SVG polygon Klaten (dengan bounding box khusus Klaten, sedikit padding)
  const { pathLain, pathKlaten } = useMemo(() => {
    const fiturKlaten = jateng.features.find(
      (f) =>
        String(f.properties.kode_kab ?? '').replace('.0', '') === KODE_KLATEN ||
        (f.properties.label ?? '').toLowerCase().includes('klaten'),
    )
    if (!fiturKlaten) return { pathLain: [], pathKlaten: null }

    const bbox = bboxKlaten(fiturKlaten)
    const PAD = 0.08
    const minX = bbox.minX - PAD
    const maxX = bbox.maxX + PAD
    const minY = bbox.minY - PAD
    const maxY = bbox.maxY + PAD
    const W = 400
    const k = Math.cos((((minY + maxY) / 2) * Math.PI) / 180)
    const skala = W / ((maxX - minX) * k)
    const H = (maxY - minY) * skala
    const proyeksi = ([x, y]) =>
      `${((x - minX) * k * skala).toFixed(2)},${((maxY - y) * skala).toFixed(2)}`

    // Semua fitur kab lain sebagai latar
    const lain = jateng.features
      .filter((f) => f !== fiturKlaten)
      .map((f) => ({
        id: f.properties.id,
        d: semuaPoligon(f.geometry)
          .map((poli) =>
            poli.map((ring) => 'M' + ring.map(proyeksi).join('L') + 'Z').join(''),
          )
          .join(''),
      }))

    const klatenD = semuaPoligon(fiturKlaten.geometry)
      .map((poli) =>
        poli.map((ring) => 'M' + ring.map(proyeksi).join('L') + 'Z').join(''),
      )
      .join('')

    return { pathLain: lain, pathKlaten: { d: klatenD, viewH: H } }
  }, [])

  const indeks = data?.indeksUrgensi ?? null
  const persen = indeksToPersen(indeks)
  const urgensiInfo = warnaIndeks(indeks)

  // Bidang dengan kesenjangan tertinggi
  const kesenjangan = data?.kesenjangan ?? []
  const topKesen = kesenjangan.length > 0
    ? [...kesenjangan].sort((a, b) => b.nilai - a.nilai)[0]
    : null

  const skorGap = topKesen ? Math.min(99, Math.round(topKesen.nilai)) : null
  const labelBidang = topKesen?.label ?? 'Analisis Wilayah'
  const judulRek = topKesen ? `Peningkatan ${topKesen.label}` : 'Program Wilayah Prioritas'

  const viewH = pathKlaten?.viewH ?? 300

  return (
    <div
      className="relative mx-auto hidden aspect-[100/85] w-full min-w-0 max-w-[34rem] md:block"
      style={{ containerType: 'inline-size' }}
    >
      {/* KARTU PETA — polygon Klaten dari data GeoJSON */}
      <motion.div
        {...muncul(0.2)}
        className="absolute left-[6cqw] right-[3cqw] top-[5cqw] h-[63cqw] overflow-hidden rounded-[4cqw] border border-white/60 bg-[#E8F3EE] shadow-2xl"
      >
        <svg
          viewBox={`0 0 400 ${viewH}`}
          className="h-full w-full"
          preserveAspectRatio="xMidYMid meet"
          aria-hidden="true"
        >
          {/* Latar: kabupaten lain (abu-abu muda) */}
          {pathLain.map((p) => (
            <path
              key={p.id}
              d={p.d}
              fill="#C8D8CE"
              stroke="#fff"
              strokeWidth="0.8"
            />
          ))}

          {/* Klaten: disorot dengan warna urgensi */}
          {pathKlaten && (
            <motion.path
              d={pathKlaten.d}
              fill={urgensiInfo.bar}
              fillOpacity={0.85}
              stroke="#fff"
              strokeWidth="1.5"
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              transition={{ delay: 0.5, duration: 0.5, ease: 'easeOut' }}
              style={{ transformOrigin: 'center' }}
            />
          )}
        </svg>
      </motion.div>

      {/* CHIP LOKASI */}
      <motion.div
        {...muncul(0.9)}
        className="absolute left-0 top-0 z-20 flex items-center gap-[1.2cqw] rounded-full bg-white px-[3cqw] py-[1.4cqw] text-[2.6cqw] font-medium shadow-lg"
      >
        <MapPin className="h-[3cqw] w-[3cqw] text-sentra-green" />
        <span>
          {memuat
            ? 'Memuat data…'
            : `${data?.jenis ?? 'Kabupaten'} ${data?.nama ?? 'Klaten'}, Jawa Tengah`}
        </span>
      </motion.div>

      {/* KARTU INDEKS URGENSI */}
      <motion.div
        {...muncul(1.2)}
        className="absolute bottom-0 left-0 z-10 w-[40cqw] rounded-[3cqw] bg-sentra-green p-[3cqw] text-sentra-cream shadow-xl"
      >
        <p className="text-[2.2cqw] text-sentra-cream/80">Indeks Urgensi</p>

        {memuat ? (
          <p className="mt-[0.5cqw] text-[4.5cqw] font-bold leading-none opacity-60">—</p>
        ) : (
          <>
            <p className="mt-[0.5cqw] text-[7cqw] font-bold leading-none">
              {indeks !== null ? indeks.toFixed(1) : '—'}
            </p>
            <div className="mt-[2cqw] h-[1.4cqw] overflow-hidden rounded-full bg-white/30">
              <div
                className="h-full rounded-full transition-all duration-700"
                style={{ width: `${persen}%`, background: urgensiInfo.bar }}
              />
            </div>
            <p className="mt-[1.5cqw] text-[2cqw] text-sentra-cream/80">
              Kategori: {urgensiInfo.label}
            </p>
          </>
        )}
      </motion.div>

      {/* KARTU REKOMENDASI */}
      <motion.div
        {...muncul(1.5)}
        className="absolute right-0 top-[59cqw] z-10 w-[49cqw] rounded-[3cqw] bg-white p-[3cqw] shadow-xl"
      >
        {memuat ? (
          <p className="text-[2.4cqw] text-gray-400">Memuat…</p>
        ) : (
          <>
            <div className="flex items-start justify-between gap-[1.5cqw]">
              <div className="min-w-0">
                <p className="text-[2.5cqw] font-semibold leading-tight">{judulRek}</p>
                <p className="mt-[0.6cqw] text-[2cqw] text-gray-500">{labelBidang}</p>
              </div>
              {skorGap !== null && (
                <span className="shrink-0 rounded-full bg-sentra-lightgreen/40 px-[1.6cqw] py-[0.5cqw] text-[1.9cqw] font-medium">
                  {skorGap}% gap
                </span>
              )}
            </div>
            {skorGap !== null && (
              <div className="mt-[2cqw] h-[1.4cqw] rounded-full bg-sentra-lightgreen/50">
                <div
                  className="h-full rounded-full transition-all duration-700"
                  style={{ width: `${skorGap}%`, background: urgensiInfo.bar }}
                />
              </div>
            )}
          </>
        )}
      </motion.div>
    </div>
  )
}

export default HeroVisual
