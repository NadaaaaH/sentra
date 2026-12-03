import { useEffect, useRef, useState } from 'react'
import { MapPin, Search, X } from 'lucide-react'
import { apiFetch } from '../../lib/api'

function SearchBar({ onSelect }) {
  const [query, setQuery] = useState('')
  const [results, setResults] = useState([])
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState(null)
  const [open, setOpen] = useState(false)
  const [activeIndex, setActiveIndex] = useState(-1)

  const containerRef = useRef(null)
  const timerRef = useRef(null)
  const requestRef = useRef(null)

  useEffect(() => {
    const handleOutsideClick = (event) => {
      if (containerRef.current && !containerRef.current.contains(event.target)) {
        setOpen(false)
      }
    }
    document.addEventListener('mousedown', handleOutsideClick)
    return () => document.removeEventListener('mousedown', handleOutsideClick)
  }, [])

  useEffect(() => () => {
    clearTimeout(timerRef.current)
    requestRef.current?.abort()
  }, [])

  const handleInputChange = (event) => {
    const value = event.target.value
    setQuery(value)
    setError(null)
    setActiveIndex(-1)
    clearTimeout(timerRef.current)
    requestRef.current?.abort()

    const trimmed = value.trim()
    if (trimmed.length === 0) {
      setResults([])
      setLoading(false)
      setOpen(false)
      return
    }

    setOpen(true)
    if (trimmed.length < 2) {
      setResults([])
      setLoading(false)
      return
    }

    setLoading(true)
    timerRef.current = setTimeout(() => {
      const controller = new AbortController()
      requestRef.current = controller

      apiFetch(`/api/map/search?q=${encodeURIComponent(trimmed)}`, {
        signal: controller.signal,
      })
        .then(async (response) => {
          if (!response.ok) {
            throw new Error(`Gagal mencari wilayah (${response.status})`)
          }
          const result = await response.json()
          if (result.status !== 'success' || !Array.isArray(result.data)) {
            throw new Error(result.message ?? 'Format hasil pencarian tidak valid.')
          }
          setResults(result.data)
          setActiveIndex(result.data.length > 0 ? 0 : -1)
        })
        .catch((err) => {
          if (!controller.signal.aborted) {
            console.error('Gagal mencari wilayah:', err)
            setError('Gagal mencari wilayah.')
            setResults([])
          }
        })
        .finally(() => {
          if (!controller.signal.aborted) {
            setLoading(false)
          }
        })
    }, 250)
  }

  const handleSelectItem = (item) => {
    setQuery(item.label)
    setOpen(false)
    setActiveIndex(-1)
    onSelect?.(item)
  }

  const handleClear = () => {
    clearTimeout(timerRef.current)
    requestRef.current?.abort()
    setQuery('')
    setResults([])
    setLoading(false)
    setError(null)
    setOpen(false)
    setActiveIndex(-1)
  }

  const handleKeyDown = (event) => {
    if (!open) return

    if (event.key === 'Escape') {
      setOpen(false)
      return
    }

    if (results.length === 0) return

    if (event.key === 'ArrowDown') {
      event.preventDefault()
      setActiveIndex((prev) => (prev + 1) % results.length)
    } else if (event.key === 'ArrowUp') {
      event.preventDefault()
      setActiveIndex((prev) => (prev <= 0 ? results.length - 1 : prev - 1))
    } else if (event.key === 'Enter' && activeIndex >= 0 && results[activeIndex]) {
      event.preventDefault()
      handleSelectItem(results[activeIndex])
    }
  }

  const trimmed = query.trim()

  return (
    <div
      ref={containerRef}
      data-abaikan-klik
      className="absolute left-4 right-4 top-4 z-[1001] md:left-8 md:right-auto md:top-6 md:w-80"
    >
      <div className="flex items-center gap-2 rounded-full bg-white px-4 py-2 shadow-md ring-1 ring-black/5">
        <Search className="h-4 w-4 shrink-0 text-black" />
        <input
          type="text"
          value={query}
          onChange={handleInputChange}
          onFocus={() => {
            if (trimmed.length > 0) setOpen(true)
          }}
          onKeyDown={handleKeyDown}
          placeholder="Cari kabupaten atau desa..."
          aria-label="Cari kabupaten atau desa"
          role="combobox"
          aria-autocomplete="list"
          aria-expanded={open}
          aria-controls="hasil-pencarian-peta"
          className="w-full bg-transparent text-sm outline-none placeholder:text-gray-400"
        />
        {query && (
          <button
            type="button"
            onClick={handleClear}
            aria-label="Hapus pencarian"
            className="flex h-5 w-5 shrink-0 cursor-pointer items-center justify-center rounded-full text-gray-400 hover:bg-gray-100 hover:text-gray-700"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        )}
      </div>

      {open && trimmed.length > 0 && (
        <div
          id="hasil-pencarian-peta"
          role="listbox"
          className="mt-2 max-h-72 overflow-y-auto rounded-2xl bg-white py-1.5 shadow-xl ring-1 ring-black/10"
        >
          {trimmed.length < 2 ? (
            <p className="px-4 py-2.5 text-xs text-gray-500">Ketik minimal 2 karakter.</p>
          ) : loading ? (
            <div className="flex items-center gap-2 px-4 py-2.5 text-xs text-gray-500">
              <span className="h-3 w-3 animate-spin rounded-full border-2 border-gray-300 border-t-sentra-green" />
              Mencari wilayah…
            </div>
          ) : error ? (
            <p role="alert" className="px-4 py-2.5 text-xs text-red-600">
              {error}
            </p>
          ) : results.length === 0 ? (
            <p className="px-4 py-2.5 text-xs text-gray-500">Wilayah tidak ditemukan.</p>
          ) : (
            results.map((item, idx) => {
              const isSelected = idx === activeIndex
              return (
                <button
                  key={`${item.type}-${item.kode}`}
                  type="button"
                  role="option"
                  aria-selected={isSelected}
                  onClick={() => handleSelectItem(item)}
                  className={`flex w-full cursor-pointer items-start justify-between gap-3 px-4 py-2 text-left transition ${
                    isSelected ? 'bg-sentra-green/10' : 'hover:bg-gray-50'
                  }`}
                >
                  <div className="flex min-w-0 items-start gap-2.5">
                    <MapPin className="mt-0.5 h-3.5 w-3.5 shrink-0 text-sentra-green" />
                    <div className="min-w-0">
                      <p className="truncate text-sm font-medium text-gray-900">{item.label}</p>
                      {item.subtitle && (
                        <p className="truncate text-xs text-gray-500">{item.subtitle}</p>
                      )}
                    </div>
                  </div>
                  <span className="shrink-0 rounded-full bg-sentra-green/10 px-2 py-0.5 text-[10px] font-medium text-sentra-green">
                    {item.kindLabel}
                  </span>
                </button>
              )
            })
          )}
        </div>
      )}
    </div>
  )
}

export default SearchBar
