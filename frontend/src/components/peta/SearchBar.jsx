import WilayahSearch from '../WilayahSearch'

function SearchBar({ onSelect }) {
  return (
    <div className="absolute left-4 right-4 top-4 z-[1000] md:left-8 md:right-auto md:top-6 md:w-80">
      <WilayahSearch
        onSelect={onSelect}
        placeholder="Cari desa atau kabupaten..."
        className="rounded-full bg-white px-4 py-3 shadow-md"
        inputClassName="text-sm"
      />
    </div>
  )
}

export default SearchBar