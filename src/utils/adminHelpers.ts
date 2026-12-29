const AUDIT_ACTION_LABELS: Record<string, string> = {
  CREATE_REPORT: 'Buat Laporan',
  UPDATE_REPORT: 'Ubah Laporan',
  DELETE_REPORT: 'Hapus Laporan',
  UPDATE_USER: 'Ubah Pengguna',
  GRANT_ADMIN: 'Berikan Akses Admin',
  REVOKE_ADMIN: 'Cabut Akses Admin',
  BAN_USER: 'Ban Akun',
  UNBAN_USER: 'Aktifkan Akun',
  DELETE_USER: 'Hapus Pengguna',
};

/**
 * Checks whether an auth user's `banned_until` timestamp is still in the future.
 */
export function isUserBanned(bannedUntil?: string | null, nowMs = Date.now()): boolean {
  if (!bannedUntil) return false;
  const parsed = Date.parse(bannedUntil);
  return Number.isFinite(parsed) && parsed > nowMs;
}

/**
 * Converts an audit action code into a short Indonesian label.
 */
export function formatAuditActionLabel(action: string): string {
  return AUDIT_ACTION_LABELS[action] ?? action;
}

/**
 * Validates admin report create/edit inputs and returns an error message or null.
 */
export function validateAdminReportDraft(draft: {
  title: string;
  category: string;
  latitude: string;
  longitude: string;
}): string | null {
  if (draft.title.trim().length < 3) {
    return 'Judul laporan minimal 3 karakter.';
  }
  if (!draft.category.trim()) {
    return 'Pilih kategori laporan.';
  }
  const lat = Number(draft.latitude.replace(',', '.'));
  const lng = Number(draft.longitude.replace(',', '.'));
  if (!Number.isFinite(lat) || lat < -90 || lat > 90) {
    return 'Latitude harus di antara -90 dan 90.';
  }
  if (!Number.isFinite(lng) || lng < -180 || lng > 180) {
    return 'Longitude harus di antara -180 dan 180.';
  }
  return null;
}

/**
 * Validates admin edits to a user's display name and phone number.
 */
export function validateAdminUserEdit(draft: {
  displayName: string;
  phoneNumber: string;
}): string | null {
  if (draft.displayName.trim().length < 2) {
    return 'Nama pengguna minimal 2 karakter.';
  }
  const digits = draft.phoneNumber.replace(/\D/g, '');
  if (digits.length > 0 && digits.length < 8) {
    return 'Nomor telepon minimal 8 digit (atau kosongkan).';
  }
  return null;
}
