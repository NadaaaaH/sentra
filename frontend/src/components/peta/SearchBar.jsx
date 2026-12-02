import WilayahSearch from '../WilayahSearch'

function SearchBar({ onSelect }) {
  return (
    <WilayahSearch
      onSelect={onSelect}
      placeholder="Cari desa atau kabupaten..."
      className="absolute left-4 right-4 top-4 z-[1000] rounded-full bg-white px-4 py-3 shadow-md md:left-8 md:right-auto md:top-6 md:w-80"
      inputClassName="text-sm"
    />
  )
}

export default SearchBar