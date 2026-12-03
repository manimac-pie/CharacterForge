import { readFileSync } from 'node:fs';
import { PDFDocument } from 'pdf-lib';
const doc = await PDFDocument.load(readFileSync(process.argv[2]), { ignoreEncryption: true });
console.log('pages', doc.getPageCount(), doc.getPages().map(p => p.getSize()));
const info = doc.getTitle?.(); console.log('title', info, 'producer', doc.getProducer());
const fields = doc.getForm().getFields();
console.log('fields', fields.length);
for (const f of fields) {
  const w = f.acroField.getWidgets();
  const r = w.map(x => { const b = x.getRectangle(); const pg = doc.getPages().findIndex(p => p.ref === x.P()); return `p${pg}@${Math.round(b.x)},${Math.round(b.y)} ${Math.round(b.width)}x${Math.round(b.height)}`; });
  console.log(f.constructor.name.replace('PDF',''), JSON.stringify(f.getName()), r.join(' | '));
}
