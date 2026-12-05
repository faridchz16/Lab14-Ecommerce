const dateTimeFormatter = new Intl.DateTimeFormat('es-PE', { dateStyle: 'long', timeStyle: 'short' });

/** "2026-12-05T02:51:00Z" -> "4 de diciembre de 2026, 9:51 p. m." (browser time zone). */
export function formatDateTime(value) {
  const date = new Date(value);
  return value == null || Number.isNaN(date.getTime()) ? '—' : dateTimeFormatter.format(date);
}
