import { useCallback, useEffect, useRef, useState } from 'react'
import L from 'leaflet'
import { GeoJSON, Pane, useMap, useMapEvents } from 'react-leaflet'
import indonesia from '../../data/indonesia.json'
import jateng from '../../data/jateng.json'
import { WARNA_URGENSI, NAMA_URGENSI, TEKS_URGENSI } from '../../data/urgensi'
import { apiFetch } from '../../lib/api'

const GAYA_INDONESIA = { color: '#FFFFFF', weight: 0.8, fillColor: '#CFD2CC', fillOpacity: 1 }

// ---------- Bersihkan lubang kecil (sliver) di poligon kabupaten ----------
function luasRing(ring) {
  let a = 0
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    a += ring[j][0] * ring[i][1] - ring[i][0] * ring[j][1]
  }
  return Math.abs(a / 2)
}

function buangLubangKecil(geojson, batas = 0.0002) {
  const bersih = (poly) => poly.filter((ring, i) => i === 0 || luasRing(ring) >= batas)
  return {
    ...geojson,
    features: geojson.features.map((f) => {
      const g = f.geometry
      if (!g) return f
      if (g.type === 'Polygon') return { ...f, geometry: { ...g, coordinates: bersih(g.coordinates) } }
      if (g.type === 'MultiPolygon')
        return { ...f, geometry: { ...g, coordinates: g.coordinates.map(bersih) } }
      return f
    }),
  }
}

const JATENG = buangLubangKecil(jateng)
const STYLE_HOVER = { weight: 0, fillOpacity: 0.95 }
const STYLE_TERPILIH = { weight: 0, fillOpacity: 1 }

// Semua file desa yang ada di folder data/desa (dicek dulu sebelum di-load)
const FILE_DESA = import.meta.glob('../../data/desa/desa_*.json')

// Warna & nama urgensi diimpor dari data/urgensi.js (sumber tunggal)
const teksKelas = (k) => TEKS_URGENSI[k] ?? '#1f2937'

// PALET WARNA KABUPATEN
const PALET_KAB = [
  '#F94144', '#F3722C', '#F8961E', '#F9C74F', '#90BE6D', '#43AA8B',
  '#4D908E', '#577590', '#277DA1', '#9B5DE5', '#F15BB5', '#00BBF9',
]

const KODE_BY_NAMA = {
  cilacap: '3301', banyumas: '3302', purbalingga: '3303', banjarnegara: '3304',
  kebumen: '3305', purworejo: '3306', wonosobo: '3307', magelang: '3308',
  boyolali: '3309', klaten: '3310', sukoharjo: '3311', wonogiri: '3312',
  karanganyar: '3313', sragen: '3314', grobogan: '3315', blora: '3316',
  rembang: '3317', pati: '3318', kudus: '3319', jepara: '3320',
  demak: '3321', semarang: '3322', temanggung: '3323', kendal: '3324',
  batang: '3325', pekalongan: '3326', pemalang: '3327', tegal: '3328',
  brebes: '3329',
  'kota magelang': '3371', 'kota surakarta': '3372', 'kota solo': '3372',
  'kota salatiga': '3373', 'kota semarang': '3374',
  'kota pekalongan': '3375', 'kota tegal': '3376',
}

function bersihkanKode(v) {
  return String(v).replace('.0', '').trim()
}

function getKodeBPS(feature) {
  const p = feature.properties
  if (p.kode_kab) return bersihkanKode(p.kode_kab)
  if (p.kode) return bersihkanKode(p.kode)
  if (p.id && /^\d{4}$/.test(p.id)) return p.id
  const nama = (p.label || '').toLowerCase().replace('kabupaten ', '').trim()
  return KODE_BY_NAMA[nama] ?? null
}

// Mock jumlah desa (sementara). Kalau file desa sudah terbuka, angka asli dipakai.
function getJumlahDesa(kode) {
  const data = {
    '3301': 269, '3302': 331, '3303': 239, '3304': 278, '3305': 460, '3306': 494,
    '3307': 265, '3308': 372, '3309': 267, '3310': 401, '3311': 167, '3312': 294,
    '3313': 208, '3314': 208, '3315': 280, '3316': 295, '3317': 294, '3318': 406,
    '3319': 132, '3320': 195, '3321': 281, '3322': 235, '3323': 287, '3324': 286,
    '3325': 248, '3326': 285, '3327': 222, '3328': 287, '3329': 292,
  }
  return data[kode] ?? null
}

function warnaKab(f) {
  const kode = getKodeBPS(f) ?? f.properties.id ?? ''
  const n = Number(String(kode).slice(-2)) || 0
  return PALET_KAB[n % PALET_KAB.length]
}

function ruangSidebar() {
  const desktop = window.innerWidth >= 768
  return {
    paddingTopLeft: [40, 80],
    paddingBottomRight: desktop ? [380, 40] : [20, window.innerHeight * 0.5],
  }
}

// ---------- Pill info di atas peta ----------
function InfoHover({ fitur, tipe, jumlahDesaMuat, kelasDesaAktif, kelasKabAktif, namaIndikator }) {
  if (!fitur) return null

  const kotak =
    'pointer-events-none absolute left-1/2 top-20 z-[1000] flex -translate-x-1/2 items-center gap-3 rounded-2xl bg-white/95 px-4 py-2.5 text-sm shadow-xl ring-1 ring-black/5 backdrop-blur md:top-6'

  if (tipe === 'desa') {
    const kelas = kelasDesaAktif ?? (fitur.properties.kelas || 0)
    const teksUrgensi = namaIndikator ? `Urgensi ${namaIndikator}` : 'Urgensi'
    const labelBadge = NAMA_URGENSI[kelas] || fitur.properties.label || 'Belum dinilai'
    return (
      <div className={kotak}>
        <span
          className="h-3 w-3 rounded-full ring-2 ring-white"
          style={{ background: WARNA_URGENSI[kelas] ?? WARNA_URGENSI[0] }}
        />
        <span className="font-semibold text-gray-900">{fitur.properties.nama_desa}</span>
        <span className="h-4 w-px bg-gray-200" />
        <span className="flex items-center gap-1.5 text-xs text-gray-500">
          {teksUrgensi}
          <span
            className="rounded-full px-2.5 py-0.5 text-xs font-bold"
            style={{ background: WARNA_URGENSI[kelas] ?? WARNA_URGENSI[0], color: teksKelas(kelas) }}
          >
            {labelBadge}
          </span>
        </span>
      </div>
    )
  }

  const kode = getKodeBPS(fitur)
  const jumlahDesa = jumlahDesaMuat?.[kode] ?? getJumlahDesa(kode)
  const warnaTitikKab = WARNA_URGENSI[kelasKabAktif ?? 0] ?? WARNA_URGENSI[0]

  return (
    <div className={kotak}>
      <span className="h-3 w-3 rounded-full ring-2 ring-white" style={{ background: warnaTitikKab }} />
      <span className="font-semibold text-gray-900">{fitur.properties.label}</span>
      <span className="h-4 w-px bg-gray-200" />
      <span className="text-xs text-gray-500">
        {jumlahDesa != null ? (
          <>
            <b className="text-gray-800">{jumlahDesa}</b> Desa/Kelurahan
          </>
        ) : (
          'Jumlah desa belum tersedia'
        )}
      </span>
    </div>
  )
}

function LegendaUrgensi({ panelTerbuka, namaIndikator }) {
  const judulLabel = namaIndikator
    ? `Tingkat ${namaIndikator} Wilayah`
    : 'Tingkat urgensi wilayah'
  // Saat panel lapisan terbuka, geser legenda ke sebelah kanan panel
  const leftClass = panelTerbuka ? 'md:left-[401px]' : 'md:left-28'
  return (
    <div className={`absolute bottom-5 left-4 z-[1000] hidden rounded-2xl bg-white/95 px-3.5 py-2.5 shadow-xl ring-1 ring-black/5 backdrop-blur md:block ${leftClass} transition-all duration-300`}>
      <p className="mb-1.5 text-[10px] font-semibold uppercase tracking-widest text-gray-500">
        {judulLabel}
      </p>
      <div className="flex flex-wrap items-center gap-2.5">
        {[1, 2, 3, 4, 5].map((k) => (
          <div key={k} className="flex items-center gap-1.5 text-[11px] text-gray-700">
            <span
              className="h-3.5 w-3.5 rounded ring-1 ring-black/10"
              style={{ background: WARNA_URGENSI[k] }}
            />
            {NAMA_URGENSI[k]}
          </div>
        ))}
      </div>
    </div>
  )
}

function PetaWilayah({
  terpilihId,
  onPilih,
  sinyal,
  onKembali,
  initialDesaId,
  initialKabupatenId,
  initialCoordinates,
  indikatorAktif,
  namaIndikator,
  panelTerbuka,
}) {
  const map = useMap()
  const initialKodeKab =
    initialKabupatenId ?? (initialDesaId ? bersihkanKode(initialDesaId).slice(0, 4) : null)
  const initialKabupaten = initialKodeKab
    ? JATENG.features.find((feature) => getKodeBPS(feature) === initialKodeKab)
    : null
  const [hover, setHover] = useState(null)
  const [kabupatenAktif, setKabupatenAktif] = useState(initialKabupaten ? initialKodeKab : null)
  const [namaKabAktif, setNamaKabAktif] = useState(initialKabupaten?.properties.label ?? null)
  const [desaData, setDesaData] = useState(null)
  const [memuatDesa, setMemuatDesa] = useState(false)
  const [tidakAdaData, setTidakAdaData] = useState(null)
  const [versiDesa, setVersiDesa] = useState(0)
  const [jumlahDesaMuat, setJumlahDesaMuat] = useState({})
  const [indikatorCache, setIndikatorCache] = useState({})
  const [indikatorErrorKey, setIndikatorErrorKey] = useState(null)
  const [kabIndikatorCache, setKabIndikatorCache] = useState({})
  const [kabUrgensiFallback, setKabUrgensiFallback] = useState({})

  const layerTerpilihRef = useRef(null)
  const desaGeoJsonRef = useRef(null)
  const jatengGeoJsonRef = useRef(null)
  const initialDesaLoadRef = useRef(false)
  const initialDesaFocusRef = useRef(false)
  const initialTerpilihIdRef = useRef(terpilihId)
  const initialCoordinatesRef = useRef(initialCoordinates)

  const onPilihRef = useRef(onPilih)
  const namaKabAktifRef = useRef(namaKabAktif)

  const cacheKey = kabupatenAktif && indikatorAktif ? `${kabupatenAktif}:${indikatorAktif}` : null
  const mapIndikatorAktif = cacheKey ? (indikatorCache[cacheKey] ?? null) : null
  const memuatIndikator = Boolean(cacheKey && !mapIndikatorAktif && indikatorErrorKey !== cacheKey)
  const gagalIndikator = Boolean(cacheKey && indikatorErrorKey === cacheKey)

  const getKelasDesa = useCallback(
    (feature) => {
      const kodeDesa = bersihkanKode(feature?.properties?.kode_desa ?? '')
      if (indikatorAktif && mapIndikatorAktif && kodeDesa in mapIndikatorAktif) {
        return mapIndikatorAktif[kodeDesa] ?? 0
      }
      return feature?.properties?.kelas || 0
    },
    [indikatorAktif, mapIndikatorAktif],
  )

  const gayaDesa = useCallback(
    (feature) => ({
      color: '#FFFFFF',
      weight: 0.6,
      lineJoin: 'round',
      fillColor: WARNA_URGENSI[getKelasDesa(feature)] ?? WARNA_URGENSI[0],
      fillOpacity: 0.85,
    }),
    [getKelasDesa],
  )

  const gayaDesaRef = useRef(gayaDesa)

  useEffect(() => {
    onPilihRef.current = onPilih
    namaKabAktifRef.current = namaKabAktif
    gayaDesaRef.current = gayaDesa
  })

  const tandaiZoom = useCallback(
    () => map.getContainer().classList.toggle('zoom-dekat', map.getZoom() >= 8.5),
    [map],
  )
  useMapEvents({ zoomend: tandaiZoom })

  // Posisi awal peta: ke desa (hasil pencarian), ke kabupaten terpilih, atau animasi pembuka
  useEffect(() => {
    tandaiZoom()

    const lat = parseFloat(initialCoordinatesRef.current?.lat)
    const lng = parseFloat(initialCoordinatesRef.current?.lng)
    if (initialDesaId && Number.isFinite(lat) && Number.isFinite(lng)) {
      map.flyTo([lat, lng], 14, { duration: 1.2 })
      return
    }

    if (initialTerpilihIdRef.current) {
      const fitur = JATENG.features.find((f) => f.properties.id === initialTerpilihIdRef.current)
      if (fitur) {
        map.fitBounds(L.geoJSON(fitur).getBounds(), { ...ruangSidebar(), maxZoom: 9, animate: false })
      }
      return
    }

    const t = setTimeout(() => {
      map.flyTo([-7.2, 110.2], 7.5, { duration: 2.4 })
    }, 500)
    return () => clearTimeout(t)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [map, tandaiZoom])

  // Tandai mode desa di container (opsional untuk CSS: sembunyikan label kabupaten)
  useEffect(() => {
    map.getContainer().classList.toggle('mode-desa', Boolean(kabupatenAktif))
  }, [kabupatenAktif, map])

  const kabCacheKey = indikatorAktif || 'umum'
  const mapKabIndikatorAktif = kabIndikatorCache[kabCacheKey] ?? null

  // Muat kelas urgensi/indikator seluruh kabupaten dari backend
  useEffect(() => {
    if (kabIndikatorCache[kabCacheKey]) return undefined

    const controller = new AbortController()
    const query = indikatorAktif ? `?indikator=${encodeURIComponent(indikatorAktif)}` : ''
    apiFetch(`/api/map/indikator-kabupaten${query}`, { signal: controller.signal })
      .then(async (response) => {
        if (!response.ok) throw new Error(`Gagal memuat indikator kabupaten (${response.status})`)
        const result = await response.json()
        if (controller.signal.aborted) return
        if (result.status !== 'success' || !result.data || typeof result.data !== 'object') {
          throw new Error(result.message ?? 'Format data indikator kabupaten tidak valid.')
        }
        const mapData = Array.isArray(result.data) ? {} : result.data
        if (Object.keys(mapData).length > 0) {
          setKabIndikatorCache((prev) => ({ ...prev, [kabCacheKey]: mapData }))
        }
      })
      .catch((error) => {
        if (!controller.signal.aborted) {
          console.error('Gagal memuat indikator kabupaten:', error)
        }
      })

    return () => controller.abort()
  }, [indikatorAktif, kabCacheKey, kabIndikatorCache])

  // Fallback: hitung rata-rata kelas urgensi umum tiap kabupaten dari file desa_*.json
  useEffect(() => {
    let aktif = true
    Promise.all(
      Object.entries(FILE_DESA).map(async ([path, loader]) => {
        const match = path.match(/desa_(\d{4})\.json$/)
        if (!match) return null
        const kodeKab = match[1]
        const mod = await loader()
        const features = mod.default?.features ?? []
        const valid = features.map((f) => Number(f.properties?.kelas) || 0).filter((k) => k > 0)
        if (valid.length === 0) return [kodeKab, 0]
        const avg = Math.min(5, Math.max(1, Math.round(valid.reduce((a, b) => a + b, 0) / valid.length)))
        return [kodeKab, avg]
      }),
    ).then((entries) => {
      if (!aktif) return
      const map = {}
      entries.forEach((e) => {
        if (e) map[e[0]] = e[1]
      })
      setKabUrgensiFallback(map)
    })
    return () => {
      aktif = false
    }
  }, [])

  // Muat kelas per-indikator dari backend saat kabupaten & layer indikator aktif
  useEffect(() => {
    if (!cacheKey || indikatorCache[cacheKey]) return undefined

    const controller = new AbortController()
    apiFetch(
      `/api/map/indikator-desa/${kabupatenAktif}?indikator=${encodeURIComponent(indikatorAktif)}`,
      { signal: controller.signal },
    )
      .then(async (response) => {
        if (!response.ok) {
          throw new Error(`Gagal memuat data layer (${response.status})`)
        }
        const result = await response.json()
        if (controller.signal.aborted) return
        if (result.status !== 'success' || !result.data || typeof result.data !== 'object') {
          throw new Error(result.message ?? 'Format data indikator tidak valid.')
        }
        const mapData = Array.isArray(result.data) ? {} : result.data
        setIndikatorErrorKey((prev) => (prev === cacheKey ? null : prev))
        setIndikatorCache((prev) => ({ ...prev, [cacheKey]: mapData }))
      })
      .catch((error) => {
        if (!controller.signal.aborted) {
          console.error('Gagal memuat indikator desa:', error)
          setIndikatorErrorKey(cacheKey)
        }
      })

    return () => controller.abort()
  }, [cacheKey, indikatorAktif, indikatorCache, kabupatenAktif])

  // Terapkan ulang warna poligon desa setiap kali indikator aktif berubah
  useEffect(() => {
    if (!desaGeoJsonRef.current) return
    desaGeoJsonRef.current.setStyle((feature) => gayaDesa(feature))
    if (layerTerpilihRef.current) {
      layerTerpilihRef.current.setStyle(STYLE_TERPILIH)
      layerTerpilihRef.current.bringToFront()
    }
  }, [desaData, gayaDesa])

  // GAYA KABUPATEN
  const gaya = useCallback(
    (f) => {
      const isAktif = getKodeBPS(f) === kabupatenAktif

      // Kabupaten aktif: hanya garis tepi, supaya desa di atasnya terlihat jelas
      if (isAktif) {
        return {
          color: '#065F46',
          weight: 3,
          lineJoin: 'round',
          fillColor: '#10B981',
          fillOpacity: desaData ? 0.06 : 0.35,
        }
      }

      // Kabupaten lain diredupkan
      if (kabupatenAktif) {
        return { color: '#E5E7EB', weight: 0.8, fillColor: '#D1D5DB', fillOpacity: 0.3 }
      }

      const kodeKab = getKodeBPS(f)
      const kelasKab = kodeKab
        ? (mapKabIndikatorAktif?.[kodeKab] || kabUrgensiFallback[kodeKab] || 0)
        : 0

      return {
        color: '#FFFFFF',
        weight: 1.2,
        lineJoin: 'round',
        fillColor: WARNA_URGENSI[kelasKab] ?? WARNA_URGENSI[0],
        fillOpacity: 0.9,
      }
    },
    [kabupatenAktif, desaData, mapKabIndikatorAktif, kabUrgensiFallback],
  )

  // Terapkan ulang warna poligon kabupaten setiap kali data indikator/urgensi kabupaten berubah
  useEffect(() => {
    if (!jatengGeoJsonRef.current) return
    jatengGeoJsonRef.current.setStyle((feature) => gaya(feature))
  }, [gaya])

  const ambilDesa = useCallback(async (kodeKab, preserveCurrent = false) => {
    if (!preserveCurrent) {
      setDesaData(null)
      setTidakAdaData(null)
      layerTerpilihRef.current = null
    }

    const loader = FILE_DESA[`../../data/desa/desa_${kodeKab}.json`]
    if (!loader) {
      setTidakAdaData(kodeKab)
      return
    }

    setMemuatDesa(true)
    try {
      const module = await loader()
      const data = module.default
      const jumlah = data.features.filter(
        (f) => bersihkanKode(f.properties.kode_kab) === kodeKab,
      ).length
      setJumlahDesaMuat((prev) => ({ ...prev, [kodeKab]: jumlah }))
      setDesaData(data)
      setVersiDesa((v) => v + 1)
    } catch (error) {
      console.error('Gagal memuat data desa:', error)
      setTidakAdaData(kodeKab)
    } finally {
      setMemuatDesa(false)
    }
  }, [])

  // Muat data desa untuk kabupaten awal (dari pencarian / Smart Matching)
  useEffect(() => {
    if (!initialKodeKab || !initialKabupaten || initialDesaLoadRef.current) return
    initialDesaLoadRef.current = true
    ambilDesa(initialKodeKab, true)
  }, [ambilDesa, initialKabupaten, initialKodeKab])

  // Fokuskan desa awal setelah data desa selesai dimuat
  useEffect(() => {
    if (!initialDesaId || !desaData || memuatDesa || initialDesaFocusRef.current) return

    const targetLayer = desaGeoJsonRef.current
      ?.getLayers()
      .find((layer) => bersihkanKode(layer.feature?.properties?.kode_desa) === initialDesaId)
    if (!targetLayer) return

    initialDesaFocusRef.current = true
    layerTerpilihRef.current = targetLayer
    targetLayer.setStyle(STYLE_TERPILIH)
    targetLayer.bringToFront()
    map.flyTo(targetLayer.getBounds().getCenter(), 14, { duration: 1.2 })
  }, [desaData, initialDesaId, map, memuatDesa, versiDesa])

  const lepasPilihanDesa = useCallback(() => {
    const layer = layerTerpilihRef.current
    if (layer?.feature) layer.setStyle(gayaDesaRef.current(layer.feature))
    layerTerpilihRef.current = null
  }, [])

  const eachFeature = (feature, layer) => {
    layer.bindTooltip(feature.properties.label.replace('Kabupaten ', ''), {
      permanent: true,
      direction: 'center',
      className: 'label-kab',
      interactive: false,
    })
    layer.on({
      mouseover: () => setHover({ data: feature, tipe: 'kabupaten' }),
      mouseout: () => setHover(null),
      click: () => {
        const kodeBPS = getKodeBPS(feature)
        map.flyToBounds(layer.getBounds(), { ...ruangSidebar(), maxZoom: 11, duration: 1.2 })

        onPilihRef.current(feature, 'kabupaten', null, kodeBPS)

        if (kodeBPS) {
          setKabupatenAktif(kodeBPS)
          setNamaKabAktif(feature.properties.label)
          ambilDesa(kodeBPS)
        }
      },
    })
  }

  const eachFeatureDesa = (feature, layer) => {
    layer.bindTooltip(feature.properties.nama_desa, { direction: 'top', sticky: true })
    layer.on({
      mouseover: () => {
        if (layerTerpilihRef.current !== layer) layer.setStyle(STYLE_HOVER)
        layer.bringToFront()
        setHover({ data: feature, tipe: 'desa' })
      },
      mouseout: () => {
        if (layerTerpilihRef.current !== layer) layer.setStyle(gayaDesaRef.current(feature))
        setHover(null)
      },
      click: () => {
        lepasPilihanDesa()
        layerTerpilihRef.current = layer
        layer.setStyle(STYLE_TERPILIH)
        layer.bringToFront()
        onPilihRef.current(feature, 'desa', namaKabAktifRef.current)
      },
    })
  }

  const resetDesa = useCallback(() => {
    layerTerpilihRef.current = null
    setDesaData(null)
    setTidakAdaData(null)
    setMemuatDesa(false)
    setKabupatenAktif(null)
    setNamaKabAktif(null)
    setHover(null)
    map.flyTo([-7.2, 110.2], 7.5, { duration: 1 })
  }, [map])

  // Sinyal dari parent (tombol X di panel profil)
  useEffect(() => {
    if (!sinyal || sinyal.n === 0) return
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (sinyal.jenis === 'reset') resetDesa()
    else if (sinyal.jenis === 'lepasDesa') lepasPilihanDesa()
  }, [lepasPilihanDesa, resetDesa, sinyal])

  const terpilih = JATENG.features.find((f) => f.properties.id === terpilihId)
  const fiturHover = hover?.data ?? (terpilih && !kabupatenAktif ? terpilih : null)
  const kelasDesaHover = hover?.tipe === 'desa' ? getKelasDesa(hover.data) : null
  const kodeKabHover = fiturHover && hover?.tipe !== 'desa' ? getKodeBPS(fiturHover) : null
  const kelasKabHover = kodeKabHover
    ? (mapKabIndikatorAktif?.[kodeKabHover] || kabUrgensiFallback[kodeKabHover] || 0)
    : 0

  return (
    <>
      {kabupatenAktif && (
        <div className="absolute left-4 top-20 z-[1000] flex flex-col gap-2 md:left-8 md:top-20">
          <button
            onClick={() => {
              resetDesa()
              onKembali?.()
            }}
            className="cursor-pointer rounded-full bg-white px-4 py-2 text-sm font-bold text-gray-700 shadow-lg ring-1 ring-black/5 hover:bg-gray-100"
          >
            ← Kembali ke Peta Kabupaten
          </button>
          {memuatDesa && (
            <div className="flex items-center gap-2 rounded-xl bg-white/95 px-4 py-2 text-sm text-gray-600 shadow-lg">
              <span className="h-3 w-3 animate-spin rounded-full border-2 border-gray-300 border-t-emerald-600" />
              Memuat data desa…
            </div>
          )}
          {memuatIndikator && (
            <div className="flex items-center gap-2 rounded-xl bg-white/95 px-4 py-2 text-sm text-gray-600 shadow-lg">
              <span className="h-3 w-3 animate-spin rounded-full border-2 border-gray-300 border-t-emerald-600" />
              Memuat lapisan {namaIndikator}…
            </div>
          )}
          {gagalIndikator && (
            <div className="rounded-xl bg-red-50 px-4 py-2 text-xs text-red-700 shadow-lg ring-1 ring-red-200">
              Gagal memuat lapisan {namaIndikator}. Menampilkan urgensi umum.
            </div>
          )}
          {tidakAdaData && (
            <div className="rounded-xl bg-white/95 px-4 py-2 text-sm text-gray-600 shadow-lg">
              Data desa untuk wilayah ini belum tersedia.
            </div>
          )}
        </div>
      )}

      <Pane name="indonesia">
        <GeoJSON data={indonesia} pane="indonesia" interactive={false} style={GAYA_INDONESIA} />
      </Pane>

      <Pane name="jateng">
        <GeoJSON ref={jatengGeoJsonRef} data={JATENG} pane="jateng" style={gaya} onEachFeature={eachFeature} />
      </Pane>

      {desaData && (
        <Pane name="desa" style={{ zIndex: 500 }}>
          <GeoJSON
            key={`desa-${kabupatenAktif}-${versiDesa}-${namaKabAktif}`}
            ref={desaGeoJsonRef}
            data={desaData}
            style={gayaDesa}
            onEachFeature={eachFeatureDesa}
            filter={(feature) =>
              bersihkanKode(feature.properties.kode_kab) === bersihkanKode(kabupatenAktif)
            }
          />
        </Pane>
      )}

      <Pane name="angkat">
        {terpilih && !kabupatenAktif && (
          <GeoJSON
            key={`t-${terpilih.properties.id}`}
            data={terpilih}
            pane="angkat"
            interactive={false}
            style={gaya}
          />
        )}
      </Pane>

      <LegendaUrgensi panelTerbuka={panelTerbuka} namaIndikator={namaIndikator} />

      <InfoHover
        fitur={fiturHover}
        tipe={hover?.tipe}
        jumlahDesaMuat={jumlahDesaMuat}
        kelasDesaAktif={kelasDesaHover}
        kelasKabAktif={kelasKabHover}
        namaIndikator={namaIndikator}
      />
    </>
  )
}

export default PetaWilayah