import { useEffect, useId, useState } from 'react'
import { useNavigate } from 'react-router'
import { Search } from 'lucide-react'
import { apiFetch } from '../lib/api'

function WilayahSearch({
  className = '',
  inputClassName = '',
  placeholder = 'Cari wilayah di Jawa Tengah',
  onSelect,
}) {
  const navigate = useNavigate()
  const listId = useId()
  const [query, setQuery] = useState('')
  const [results, setResults] = useState([])
  const [activeIndex, setActiveIndex] = useState(-1)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    const keyword = query.trim()
    if (keyword.length < 3) {
      return undefined
    }

    const controller = new AbortController()
    const timer = window.setTimeout(async () => {
      setLoading(true)
      setError('')

      try {
        const response = await apiFetch(
          `/api/map/search?q=${encodeURIComponent(keyword)}`,
          { signal: controller.signal, headers: { Accept: 'application/json' } },
        )
        const result = await response.json()

        if (!response.ok || result.status !== 'success' || !Array.isArray(result.data)) {
          throw new Error(result.message ?? `Pencarian gagal (${response.status})`)
        }

        setResults(result.data)
        setActiveIndex(-1)
      } catch (requestError) {
        if (!controller.signal.aborted) {
          setResults([])
          setError(requestError.message || 'Gagal mencari wilayah.')
        }
      } finally {
        if (!controller.signal.aborted) setLoading(false)
      }
    }, 250)

    return () => {
      window.clearTimeout(timer)
      controller.abort()
    }
  }, [query])

  const pilihWilayah = (wilayah) => {
    setQuery('')
    setResults([])
    setActiveIndex(-1)
    setLoading(false)
    setError('')

    if (onSelect) {
      if (onSelect(wilayah) === false) {
        setError('Wilayah ini belum tersedia pada peta.')
      }
      return
    }

    navigate('/peta', {
      state: {
        wilayahId: String(wilayah.kode),
        wilayahType: wilayah.tipe === 'Desa/Kelurahan' ? 'desa' : 'kabupaten',
        wilayahName: wilayah.nama,
        wilayahCoordinates: {
          lat: wilayah.lat,
          lng: wilayah.lng,
        },
      },
    })
  }

  const handleKeyDown = (event) => {
    if (event.key === 'ArrowDown' && results.length > 0) {
      event.preventDefault()
      setActiveIndex((index) => (index + 1) % results.length)
    } else if (event.key === 'ArrowUp' && results.length > 0) {
      event.preventDefault()
      setActiveIndex((index) => (index <= 0 ? results.length - 1 : index - 1))
    } else if (event.key === 'Enter' && results.length > 0) {
      event.preventDefault()
      pilihWilayah(results[activeIndex >= 0 ? activeIndex : 0])
    } else if (event.key === 'Escape') {
      setResults([])
      setActiveIndex(-1)
    }
  }

  return (
    <div className={`relative ${className}`}>
      <div className="flex items-center gap-2">
        <Search className="h-5 w-5 shrink-0 text-black" aria-hidden="true" />
        <input
          type="search"
          value={query}
          onChange={(event) => {
            const value = event.target.value
            setQuery(value)
            setResults([])
            setActiveIndex(-1)
            setLoading(value.trim().length >= 3)
            setError('')
          }}
          onKeyDown={handleKeyDown}
          placeholder={placeholder}
          autoComplete="off"
          role="combobox"
          aria-autocomplete="list"
          aria-expanded={results.length > 0 || loading}
          aria-controls={listId}
          aria-activedescendant={
            activeIndex >= 0 ? `${listId}-option-${activeIndex}` : undefined
          }
          className={`min-w-0 flex-1 bg-transparent outline-none placeholder:text-gray-400 ${inputClassName}`}
        />
      </div>

      {(loading || error || (query.trim().length > 0 && query.trim().length < 3)) && (
        <p className="mt-2 text-sm text-gray-600" role={error ? 'alert' : 'status'}>
          {loading
            ? 'Mencari wilayah...'
            : error || 'Ketik minimal 3 karakter untuk mencari.'}
        </p>
      )}

      {query.trim().length >= 3 && !loading && !error && results.length === 0 && (
        <p className="mt-2 text-sm text-gray-600" role="status">
          Wilayah tidak ditemukan.
        </p>
      )}

      {results.length > 0 && (
        <ul
          id={listId}
          role="listbox"
          className="absolute left-0 right-0 top-full z-[1100] mt-2 max-h-72 overflow-y-auto rounded-xl border border-sentra-stroke bg-white py-1 text-left shadow-xl"
        >
          {results.map((wilayah, index) => (
            <li key={`${wilayah.tipe}-${wilayah.kode}`}>
              <button
                id={`${listId}-option-${index}`}
                type="button"
                role="option"
                aria-selected={activeIndex === index}
                onMouseEnter={() => setActiveIndex(index)}
                onClick={() => pilihWilayah(wilayah)}
                className={`flex w-full items-start justify-between gap-3 px-4 py-3 text-left hover:bg-sentra-green/10 ${
                  activeIndex === index ? 'bg-sentra-green/10' : ''
                }`}
              >
                <span className="min-w-0 text-sm font-medium text-gray-900">
                  {wilayah.nama}
                </span>
                <span className="shrink-0 rounded-full bg-sentra-green/10 px-2 py-0.5 text-xs text-sentra-green">
                  {wilayah.tipe}
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

export default WilayahSearch
