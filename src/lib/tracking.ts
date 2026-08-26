export const DIVISI_ORDER = ["TWISTING", "DYEING", "WINDING", "INSPEKSI", "GUDANG"] as const;

export const VALID_STATUS = ["MASUK", "KELUAR", "SELESAI", "REJECT", "RETURN", "HOLD"] as const;

export const BLOCKED_STATUSES = ["REJECT", "RETURN", "HOLD"] as const;

export function isBlockedStatus(status: string): boolean {
  return (BLOCKED_STATUSES as readonly string[]).includes(status);
}

export function getNextDivisi(currentDivisi: string): string | null {
  const index = DIVISI_ORDER.indexOf(currentDivisi as typeof DIVISI_ORDER[number]);
  if (index === -1 || index >= DIVISI_ORDER.length - 1) return null;
  return DIVISI_ORDER[index + 1];
}

export function validateDivisiSequence(
  lastDivisi: string | null,
  newDivisi: string
): { valid: boolean; warning: string | null } {
  // Null lastDivisi = material baru, harus mulai dari TWISTING
  if (!lastDivisi) {
    if (newDivisi !== "TWISTING") {
      return {
        valid: true,
        warning: "Material ini belum melewati divisi manapun. Divisi pertama seharusnya TWISTING.",
      };
    }
    return { valid: true, warning: null };
  }

  const lastIndex = DIVISI_ORDER.indexOf(lastDivisi as typeof DIVISI_ORDER[number]);
  const newIndex = DIVISI_ORDER.indexOf(newDivisi as typeof DIVISI_ORDER[number]);

  if (lastIndex === -1 || newIndex === -1) {
    return { valid: true, warning: null };
  }

  // Boleh scan di divisi yang sama (misal: masuk + keluar di divisi yang sama)
  if (newIndex === lastIndex) {
    return { valid: true, warning: null };
  }

  // Boleh scan di divisi berikutnya
  if (newIndex === lastIndex + 1) {
    return { valid: true, warning: null };
  }

  // Boleh scan di divisi sebelumnya? (untuk undo/rescan)
  if (newIndex < lastIndex) {
    return {
      valid: true,
      warning: `Attention: Divisi tidak berurutan. Material terakhir di ${lastDivisi}, bukan ${newDivisi}.`,
    };
  }

  // Skip divisi
  return {
    valid: true,
    warning: `Divisi tidak berurutan. Material terakhir di ${lastDivisi}. Divisi berikutnya seharusnya ${DIVISI_ORDER[lastIndex + 1]}, bukan ${newDivisi}.`,
  };
}

export function formatDate(dateStr: string): string {
  return new Date(dateStr).toLocaleDateString("id-ID", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}
