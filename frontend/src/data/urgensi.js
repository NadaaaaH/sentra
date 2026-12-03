// Konstanta warna tingkat urgensi — dipakai bersama oleh PetaWilayah, LayerPanel, dan HeroVisual
export const WARNA_URGENSI = {
  1: '#4CAF50', // Aman        – hijau
  2: '#FFC107', // Ringan      – kuning
  3: '#FF9800', // Sedang      – oranye
  4: '#F44336', // Urgent      – merah
  5: '#B71C1C', // Sangat Urgent – merah gelap
  0: '#CCCCCC', // Tidak diketahui – abu-abu
}

export const NAMA_URGENSI = {
  1: 'Aman',
  2: 'Ringan',
  3: 'Sedang',
  4: 'Urgent',
  5: 'Sangat Urgent',
}

// Warna teks agar kontras di atas background urgensi
export const TEKS_URGENSI = {
  1: '#1a3a1a',
  2: '#3a2a00',
  3: '#3a1a00',
  4: '#ffffff',
  5: '#ffffff',
  0: '#333333',
}
