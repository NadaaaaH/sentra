<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\DB;

class MapController extends Controller
{
    /**
     * Endpoint: GET /api/map/desa
     * Mengambil poligon desa yang berpotongan dengan batas peta saat ini
     */
    public function desaGeojson(Request $request)
    {
        $validated = $request->validate([
            'west' => ['required', 'numeric', 'between:-180,180'],
            'south' => ['required', 'numeric', 'between:-90,90'],
            'east' => ['required', 'numeric', 'between:-180,180'],
            'north' => ['required', 'numeric', 'between:-90,90'],
            'zoom' => ['required', 'integer', 'between:10,18'],
            'kab' => ['sometimes', 'string', 'max:4'],
            'kelas' => ['sometimes', 'integer', 'between:1,5'],
        ]);

        if ($validated['west'] >= $validated['east'] || $validated['south'] >= $validated['north']) {
            return response()->json([
                'status' => 'error',
                'message' => 'Batas peta tidak valid.',
            ], 422);
        }

        $toleransi = match (true) {
            $validated['zoom'] >= 14 => 0.00005,
            $validated['zoom'] >= 12 => 0.0002,
            default => 0.0008,
        };
        $batasPeta = 'ST_MakeEnvelope(?, ?, ?, ?, 4326)';

        $query = DB::table('desa_geom')
            ->join('desa', 'desa_geom.kode_desa', '=', 'desa.kode_desa')
            ->join('kecamatan', 'desa.kode_kec', '=', 'kecamatan.kode_kec')
            ->leftJoin('indeks_urgensi', 'desa.kode_desa', '=', 'indeks_urgensi.kode_desa')
            ->select(
                'desa.kode_desa',
                'desa.nama_desa',
                'indeks_urgensi.kelas_urgensi',
                'indeks_urgensi.label_urgensi',
                DB::raw("ST_AsGeoJSON(ST_SimplifyPreserveTopology(desa_geom.geom, {$toleransi}), 5) as geometry")
            )
            ->whereRaw("ST_Intersects(desa_geom.geom, {$batasPeta})", [
                $validated['west'],
                $validated['south'],
                $validated['east'],
                $validated['north'],
            ])
            ->limit(1501);

        if (isset($validated['kab'])) {
            $query->where('kecamatan.kode_kab', $validated['kab']);
        }

        if (isset($validated['kelas'])) {
            $query->where('indeks_urgensi.kelas_urgensi', $validated['kelas']);
        }

        $data = $query->get();
        $terpotong = $data->count() > 1500;

        $features = $data->take(1500)->map(function ($item) {
            return [
                'type' => 'Feature',
                'geometry' => json_decode($item->geometry),
                'properties' => [
                    'kode_desa' => $item->kode_desa,
                    'nama_desa' => $item->nama_desa,
                    'kelas' => $item->kelas_urgensi,
                    'label' => $item->label_urgensi ?? 'Belum Dinilai',
                ],
            ];
        });

        return response()->json([
            'type' => 'FeatureCollection',
            'features' => $features,
            'truncated' => $terpotong,
        ])->header('Cache-Control', 'public, max-age=120');
    }

    /**
     * Endpoint: GET /api/map/faskes
     * Mengambil semua titik koordinat Faskes
     */
    public function faskesGeojson()
    {
        $data = DB::table('faskes_point')->select(
            'id', 'nama', 'tipe_faskes',
            DB::raw('ST_AsGeoJSON(geom) as geometry')
        )->get();

        $features = $data->map(function ($item) {
            return [
                'type' => 'Feature',
                'geometry' => json_decode($item->geometry),
                'properties' => [
                    'id' => $item->id,
                    'nama' => $item->nama,
                    'tipe' => $item->tipe_faskes,
                ]
            ];
        });

        return response()->json([
            'type' => 'FeatureCollection',
            'features' => $features
        ]);
    }

    /**
     * Endpoint: GET /api/map/sekolah
     * Mengambil semua titik koordinat Sekolah
     */
    public function sekolahGeojson()
    {
        $data = DB::table('sekolah_point')->select(
            'id', 'nama', 'jenjang',
            DB::raw('ST_AsGeoJSON(geom) as geometry')
        )->get();

        $features = $data->map(function ($item) {
            return [
                'type' => 'Feature',
                'geometry' => json_decode($item->geometry),
                'properties' => [
                    'id' => $item->id,
                    'nama' => $item->nama,
                    'jenjang' => $item->jenjang,
                ]
            ];
        });

        return response()->json([
            'type' => 'FeatureCollection',
            'features' => $features
        ]);
    }

    /**
     * Endpoint: GET /api/map/kabupaten
     * Mengambil batas wilayah 35 Kabupaten/Kota di Jawa Tengah
     */
    public function kabupatenGeojson()
    {
        $data = DB::table('kabupaten_geom')
            ->join('kabupaten', 'kabupaten_geom.kode_kab', '=', 'kabupaten.kode_kab')
            ->select(
                'kabupaten.kode_kab',
                'kabupaten.nama_kabupaten',
                DB::raw('ST_AsGeoJSON(kabupaten_geom.geom) as geometry')
            )->get();

        $features = $data->map(function ($item) {
            return [
                'type' => 'Feature',
                'geometry' => json_decode($item->geometry),
                'properties' => [
                    'kode_kab' => $item->kode_kab,
                    'nama_kab' => $item->nama_kabupaten,
                ]
            ];
        });

        return response()->json([
            'type' => 'FeatureCollection',
            'features' => $features
        ]);
    }

    /**
     * Endpoint: POST /api/map/cek-desa
     * Mencari desa berdasarkan koordinat klik di peta (lat, lng)
     */
    public function cekDesaByKoordinat(Request $request)
    {
        // Validasi input dari Frontend
        $request->validate([
            'lat' => 'required|numeric',
            'lng' => 'required|numeric',
        ]);

        $lat = $request->lat;
        $lng = $request->lng;

        // Query menggunakan PostGIS ST_Contains
        // Membuat titik dari koordinat input, lalu mengecek titik mana yang masuk ke poligon desa
        $desa = DB::table('desa_geom')
            ->join('desa', 'desa_geom.kode_desa', '=', 'desa.kode_desa')
            ->join('kecamatan', 'desa.kode_kec', '=', 'kecamatan.kode_kec')
            ->join('kabupaten', 'kecamatan.kode_kab', '=', 'kabupaten.kode_kab')
            ->leftJoin('indeks_urgensi', 'desa.kode_desa', '=', 'indeks_urgensi.kode_desa')
            ->select(
                'desa.kode_desa',
                'desa.nama_desa',
                'kecamatan.nama_kecamatan',
                'kabupaten.nama_kabupaten',
                'indeks_urgensi.kelas_urgensi',
                'indeks_urgensi.label_urgensi',
                'indeks_urgensi.skor_komposit'
            )
            // ST_SetSRID(ST_MakePoint(lng, lat), 4326) -> Membuat titik dari input user
            // ST_Contains -> Mengecek apakah titik ada di dalam poligon desa_geom.geom
            ->whereRaw("ST_Contains(desa_geom.geom, ST_SetSRID(ST_MakePoint(?, ?), 4326))", [$lng, $lat])
            ->first(); // Ambil 1 desa (karena 1 titik cuma bisa masuk 1 desa)

        if (!$desa) {
            return response()->json([
                'status' => 'error',
                'message' => 'Titik tidak berada di dalam wilayah desa manapun (mungkin di laut atau luar Jateng).'
            ], 404);
        }

        return response()->json([
            'status' => 'success',
            'data' => $desa
        ]);
    }

    /**
     * Endpoint: GET /api/map/fasilitas-desa/{kode_desa}
     * Menghitung & menampilkan fasilitas (faskes & sekolah) di dalam 1 desa
     */
    public function fasilitasDesa($kode_desa)
    {
        $data = Cache::remember(
            "desa-fasilitas:v1:{$kode_desa}",
            now()->addMinutes(30),
            function () use ($kode_desa): ?array {
                $desa = DB::table('desa_geom')
                    ->join('desa', 'desa_geom.kode_desa', '=', 'desa.kode_desa')
                    ->where('desa.kode_desa', $kode_desa)
                    ->select('desa.nama_desa', 'desa_geom.geom')
                    ->first();

                if (! $desa) {
                    return null;
                }

                $faskes = DB::table('faskes_point')
                    ->whereRaw('ST_Contains(?, faskes_point.geom)', [$desa->geom])
                    ->select('id', 'nama', 'tipe_faskes', 'lat', 'lon')
                    ->get();

                $sekolah = DB::table('sekolah_point')
                    ->whereRaw('ST_Contains(?, sekolah_point.geom)', [$desa->geom])
                    ->select('id', 'nama', 'jenjang', 'lat', 'lon')
                    ->get();
                $detailFaskes = $faskes
                    ->map(static fn (object $item): array => (array) $item)
                    ->values()
                    ->all();
                $detailSekolah = $sekolah
                    ->map(static fn (object $item): array => (array) $item)
                    ->values()
                    ->all();

                return [
                    'desa' => $desa->nama_desa,
                    'total_faskes' => count($detailFaskes),
                    'total_sekolah' => count($detailSekolah),
                    'detail_faskes' => $detailFaskes,
                    'detail_sekolah' => $detailSekolah,
                ];
            },
        );

        if ($data === null) {
            return response()->json(['message' => 'Desa tidak ditemukan'], 404);
        }

        return response()->json([
            'status' => 'success',
            'data' => $data,
        ]);
    }

    /**
     * Endpoint: GET /api/map/search?q=keyword
     * Mencari Kabupaten atau Desa berdasarkan nama
     */
    public function searchWilayah(Request $request)
    {
        $keyword = trim((string) $request->query('q', ''));

        if (mb_strlen($keyword, 'UTF-8') < 3) {
            return response()->json([
                'status' => 'error',
                'message' => 'Keyword minimal 3 karakter.'
            ], 400);
        }

        $escaped = str_replace(['!', '%', '_'], ['!!', '!%', '!_'], mb_strtolower($keyword, 'UTF-8'));
        $like = "%{$escaped}%";
        $isPgsql = DB::connection()->getDriverName() === 'pgsql';

        // 1. Cari di tabel Kabupaten
        $kabQuery = DB::table('kabupaten')
            ->whereRaw("LOWER(kabupaten.nama_kabupaten) LIKE ? ESCAPE '!'", [$like])
            ->orderBy('kabupaten.nama_kabupaten')
            ->limit(5);

        if ($isPgsql) {
            $kabupaten = $kabQuery
                ->leftJoin('kabupaten_geom', 'kabupaten.kode_kab', '=', 'kabupaten_geom.kode_kab')
                ->select(
                    'kabupaten.kode_kab as kode',
                    'kabupaten.nama_kabupaten as nama',
                    DB::raw("'Kabupaten/Kota' as tipe"),
                    DB::raw('ST_Y(ST_Centroid(kabupaten_geom.geom)) as lat'),
                    DB::raw('ST_X(ST_Centroid(kabupaten_geom.geom)) as lng')
                )
                ->get();
        } else {
            $kabupaten = $kabQuery
                ->select(
                    'kabupaten.kode_kab as kode',
                    'kabupaten.nama_kabupaten as nama',
                    DB::raw("'Kabupaten/Kota' as tipe"),
                    DB::raw('NULL as lat'),
                    DB::raw('NULL as lng')
                )
                ->get();
        }

        // 2. Cari di tabel Desa
        $desaQuery = DB::table('desa')
            ->join('kecamatan', 'desa.kode_kec', '=', 'kecamatan.kode_kec')
            ->join('kabupaten', 'kecamatan.kode_kab', '=', 'kabupaten.kode_kab')
            ->where('desa.kode_temporary', false)
            ->whereRaw("LOWER(desa.nama_desa) LIKE ? ESCAPE '!'", [$like])
            ->orderBy('desa.nama_desa')
            ->limit(10);

        if ($isPgsql) {
            $desa = $desaQuery
                ->leftJoin('desa_geom', 'desa.kode_desa', '=', 'desa_geom.kode_desa')
                ->select(
                    'desa.kode_desa as kode',
                    DB::raw("desa.nama_desa || ', ' || kecamatan.nama_kecamatan || ', ' || kabupaten.nama_kabupaten as nama"),
                    DB::raw("'Desa/Kelurahan' as tipe"),
                    DB::raw('ST_Y(ST_Centroid(desa_geom.geom)) as lat'),
                    DB::raw('ST_X(ST_Centroid(desa_geom.geom)) as lng')
                )
                ->get();
        } else {
            $desa = $desaQuery
                ->select(
                    'desa.kode_desa as kode',
                    DB::raw("desa.nama_desa || ', ' || kecamatan.nama_kecamatan || ', ' || kabupaten.nama_kabupaten as nama"),
                    DB::raw("'Desa/Kelurahan' as tipe"),
                    DB::raw('NULL as lat'),
                    DB::raw('NULL as lng')
                )
                ->get();
        }

        // Gabungkan hasil
        $hasil = $kabupaten->concat($desa);

        if ($hasil->isEmpty()) {
            return response()->json([
                'status' => 'success',
                'message' => 'Wilayah tidak ditemukan.',
                'data' => []
            ]);
        }

        return response()->json([
            'status' => 'success',
            'data' => $hasil
        ]);
    }

    /**
     * Endpoint: GET /api/map/indikator-kabupaten?indikator=kemiskinan
     * Mengembalikan kelas urgensi (1-5) untuk seluruh kabupaten/kota.
     * Jika parameter indikator kosong, mengembalikan rata-rata kelas urgensi umum.
     */
    public function indikatorKabupaten(Request $request)
    {
        $indikator = $request->query('indikator');
        $allowed = ['kemiskinan', 'pendidikan', 'kesehatan', 'internet', 'infrastruktur'];

        if ($indikator !== null && $indikator !== '' && ! in_array($indikator, $allowed, true)) {
            return response()->json(['status' => 'error', 'message' => 'Indikator tidak valid.'], 422);
        }

        $keyIndikator = $indikator ?: 'umum';
        $cacheKey = "indikator-kabupaten:v1:{$keyIndikator}";

        $data = Cache::remember($cacheKey, now()->addMinutes(15), function () use ($indikator) {
            if (! $indikator) {
                $rows = DB::table('kabupaten')
                    ->leftJoin('kecamatan', 'kabupaten.kode_kab', '=', 'kecamatan.kode_kab')
                    ->leftJoin('desa', function ($join): void {
                        $join->on('kecamatan.kode_kec', '=', 'desa.kode_kec')
                            ->where('desa.kode_temporary', false);
                    })
                    ->leftJoin('indeks_urgensi', 'desa.kode_desa', '=', 'indeks_urgensi.kode_desa')
                    ->groupBy('kabupaten.kode_kab')
                    ->select(
                        'kabupaten.kode_kab',
                        DB::raw('AVG(indeks_urgensi.kelas_urgensi) as rata_kelas'),
                    )
                    ->get();

                $result = [];
                foreach ($rows as $row) {
                    $result[$row->kode_kab] = $row->rata_kelas !== null
                        ? min(5, max(1, (int) round((float) $row->rata_kelas)))
                        : 0;
                }

                return $result;
            }

            $rows = DB::table('kabupaten')
                ->leftJoin('kecamatan', 'kabupaten.kode_kab', '=', 'kecamatan.kode_kab')
                ->leftJoin('desa', function ($join): void {
                    $join->on('kecamatan.kode_kec', '=', 'desa.kode_kec')
                        ->where('desa.kode_temporary', false);
                })
                ->select(
                    'kabupaten.kode_kab',
                    'kabupaten.akses_internet_layak_persen',
                    'kabupaten.akses_air_minum_persen',
                    'desa.ike_2024',
                    'desa.iks_2024',
                    'desa.ikl_2024',
                    'desa.jarak_sekolah_resmi_km',
                    'desa.jarak_faskes_fix_km',
                )
                ->get();

            $buckets = [];
            foreach ($rows as $row) {
                $kelas = $this->hitungKelasIndikator($indikator, $row);
                if ($kelas > 0) {
                    $buckets[$row->kode_kab][] = $kelas;
                } elseif (! isset($buckets[$row->kode_kab])) {
                    $buckets[$row->kode_kab] = [];
                }
            }

            $result = [];
            foreach ($buckets as $kodeKab => $list) {
                $result[$kodeKab] = $list === []
                    ? 0
                    : min(5, max(1, (int) round(array_sum($list) / count($list))));
            }

            return $result;
        });

        return response()->json([
            'status' => 'success',
            'data' => $data === [] ? new \stdClass() : $data,
        ])->header('Cache-Control', 'public, max-age=900');
    }
}
