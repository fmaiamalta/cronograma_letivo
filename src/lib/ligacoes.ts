/** Links para documentos guardados na drive da escola. */

/** Aceita o link tal como se copia (com ou sem https://). Devolve null se não for um endereço web. */
export function normalizarUrl(txt: string): string | null {
  const t = txt.trim();
  if (!t) return null;
  const comEsquema = /^[a-z][a-z0-9+.-]*:/i.test(t) ? t : `https://${t}`;
  try {
    const u = new URL(comEsquema);
    if (u.protocol !== 'https:' && u.protocol !== 'http:') return null;
    if (!u.hostname.includes('.')) return null;
    return u.toString();
  } catch {
    return null;
  }
}

/** Onde está o documento, para mostrar ao lado do nome. */
export function origemUrl(url: string): string {
  let h = '';
  try { h = new URL(url).hostname.toLowerCase(); } catch { return ''; }
  if (h.endsWith('sharepoint.com')) return h.includes('-my.') ? 'OneDrive' : 'SharePoint';
  if (h === 'onedrive.live.com' || h === '1drv.ms') return 'OneDrive';
  if (h.endsWith('teams.microsoft.com') || h === 'teams.live.com') return 'Teams';
  if (h === 'drive.google.com') return 'Google Drive';
  if (h === 'docs.google.com') return 'Google Docs';
  if (h.endsWith('dropbox.com')) return 'Dropbox';
  return h.replace(/^www\./, '');
}

export const NOMES_SUGERIDOS = [
  'Pasta da turma', 'Plano de turma', 'Atas', 'Convocatórias', 'Grelhas de avaliação', 'Critérios de avaliação',
  'Medidas de suporte', 'Contactos dos EE', 'Registo de faltas', 'Modelos', 'Legislação', 'Documentos do DT',
];
