function escapeIcs(valore) {
  return String(valore ?? '').replace(/\\/g, '\\\\').replace(/\r?\n/g, '\\n').replace(/([,;])/g, '\\$1');
}

export function creaICS(eventi) {
  const righe = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//SchoolCalendar//IT', 'CALSCALE:GREGORIAN'];
  for (const evento of eventi) {
    const data = evento.data.replaceAll('-', '');
    const timestamp = new Date().toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
    righe.push(
      'BEGIN:VEVENT',
      `UID:${evento.id}@schoolcalendar`,
      `DTSTAMP:${timestamp}`,
      evento.ora_inizio ? `DTSTART:${data}T${evento.ora_inizio.replace(':', '')}00` : `DTSTART;VALUE=DATE:${data}`,
      `SUMMARY:${escapeIcs(evento.titolo)}`,
      'END:VEVENT',
    );
  }
  righe.push('END:VCALENDAR');
  return `${righe.join('\r\n')}\r\n`;
}
