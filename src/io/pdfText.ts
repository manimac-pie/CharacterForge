/** Helvetica in PDF forms only supports WinAnsi; map common typographic characters and drop the rest. */
export function pdfSafe(s: string): string {
  return String(s ?? '')
    .replace(/[‘’]/g, "'")
    .replace(/[“”]/g, '"')
    .replace(/[–—−]/g, '-')
    .replace(/×/g, 'x')
    .replace(/…/g, '...')
    .replace(/•/g, '*')
    .replace(/[^\n\x20-\x7E\xA0-\xFF]/g, '');
}

