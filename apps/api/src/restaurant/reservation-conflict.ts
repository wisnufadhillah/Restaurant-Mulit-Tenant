import { ConflictException } from "@nestjs/common";

const conflicts: Record<string, [string, string]> = {
  hours_unconfigured: ["HOURS_UNCONFIGURED", "Jam operasional restoran belum dikonfigurasi. Silakan hubungi restoran untuk memilih waktu."],
  tenant_not_ready: ["TENANT_NOT_READY", "Restoran belum dikonfigurasi untuk hari ini."],
  closed: ["OUTSIDE_OPERATING_HOURS", "Restoran tutup pada tanggal tersebut. Pilih tanggal lain."],
  outside_hours: ["OUTSIDE_OPERATING_HOURS", "Waktu kunjungan berada di luar jam operasional. Pilih jam yang tercantum pada halaman restoran."],
  insufficient_capacity: ["INSUFFICIENT_TABLE_CAPACITY", "Restoran belum memiliki meja dengan kapasitas yang cukup untuk jumlah tamu tersebut."],
  slot_conflict: ["SLOT_OCCUPIED", "Semua meja dengan kapasitas yang cukup sedang terisi pada waktu tersebut. Silakan pilih jam lain."],
  minimum_notice: ["MINIMUM_NOTICE_REQUIRED", "Reservasi harus dibuat paling lambat 60 menit sebelum waktu kunjungan."],
  stale_proposal: ["STALE_PROPOSAL", "Ringkasan reservasi sudah kedaluwarsa atau berubah. Periksa detail dan konfirmasi ulang."],
  nonce_mismatch: ["NONCE_MISMATCH", "Konfirmasi reservasi tidak cocok. Periksa ringkasan terbaru dan coba lagi."],
  idempotency_key_reused: ["IDEMPOTENCY_KEY_REUSED", "Kunci percobaan sudah digunakan untuk detail berbeda. Pulihkan status reservasi sebelum mencoba lagi."],
  outlet_configuration: ["RESERVATION_CONFIGURATION", "Konfigurasi reservasi restoran belum lengkap. Silakan hubungi restoran."],
  management_session_limit: ["MANAGEMENT_SESSION_LIMIT", "Batas akses privat reservasi tercapai. Tutup sesi lama lalu coba lagi."],
  stale_receipt: ["STALE_RECEIPT", "Reservasi berubah sejak receipt dibuka. Muat status terbaru."],
  invalid_state: ["RESERVATION_STATE_CONFLICT", "Status reservasi sudah berubah. Muat status terbaru."],
  cancellation_window_closed: ["CANCELLATION_WINDOW_CLOSED", "Batas waktu pembatalan sudah lewat. Hubungi restoran untuk bantuan."],
};

export function reservationConflict(reason: string) {
  const [code, message] = conflicts[reason] ?? ["RESERVATION_CONFLICT", "Reservasi tidak dapat dilanjutkan karena statusnya berubah. Periksa status terbaru."];
  return new ConflictException({ code, message });
}
