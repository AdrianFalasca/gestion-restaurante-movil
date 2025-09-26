export interface DniData {
  dni: string;
  nombre: string;
  apellido: string;
  raw?: string;
}

const SEX = new Set(['M', 'F', 'X']);
const EJ = new Set(['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'I', 'J', 'K']);
const STOP = new Set(['ID', 'IDARG', 'ARG', 'DOC', 'DNI', 'DOCUMENTO', 'EJEMPLAR', 'NRO', 'NUM']);
const LOWER = new Set(['de', 'del', 'la', 'las', 'los', 'san', 'santa', 'da', 'das', 'do', 'dos']);

const isDni = (t: string) => /^\d{7,9}$/.test(t);
const isCaps = (t: string) => t === t.toUpperCase() && /[A-ZÁÉÍÓÚÑÜ]/.test(t);
const title = (s: string) => s.trim().toLowerCase().split(/\s+/)
  .map(w => LOWER.has(w) ? w : w[0]?.toUpperCase() + w.slice(1)).join(' ');
const purge1 = (s: string) => s.trim().split(/\s+/)
  .filter(w => !(w.length === 1 && (SEX.has(w.toUpperCase()) || EJ.has(w.toUpperCase())))).join(' ');
const tighten = (s: string) => s.trim().split(/\s+/)
  .filter(w => w.length > 1 || LOWER.has(w.toLowerCase())).join(' ');


export function parsearDniDesdePDF417(raw: string): DniData | null {
  if (!raw) return null;


  const fields = raw.replace(/[\r\n;,_|]+/g, '@').split(/@+/).map(s => s.trim()).filter(Boolean);
  const U = fields.map(f => f.toUpperCase());
  let dni = U.find(isDni) || (raw.match(/\b(\d{7,9})\b/)?.[1] ?? '');
  if (!dni) return null;


  let ap = '', nom = '';
  const take = (s: string) => s.split(/\s+/).map(x => x.toUpperCase())
    .filter(x => isCaps(x) || LOWER.has(x.toLowerCase()))
    .filter(x => !SEX.has(x) && !EJ.has(x) && !STOP.has(x)).join(' ');
  const i = U.indexOf(dni);
  if (i >= 2) { ap = take(U[i - 2]); nom = take(U[i - 1]); }
  if ((!ap || !nom) && i + 2 < U.length) { ap = take(U[i + 1]); nom = take(U[i + 2]); }
  if ((!ap || !nom) && i >= 3 && (SEX.has(U[i - 1]) || EJ.has(U[i - 1]))) { ap = take(U[i - 3]); nom = take(U[i - 2]); }


  if (!ap || !nom) {
    const toks = raw.replace(/[@;,_|\r\n]+/g, ' ').split(/\s+/).filter(Boolean).map(t => t.toUpperCase())
      .filter(t => {
        if (STOP.has(t)) return false;
        if (t.length === 1 && (SEX.has(t) || EJ.has(t))) return false;
        return !!t.replace(/[^\p{L}\p{N}\-\.]/gu, '');
      });
    const j = toks.findIndex(isDni);
    if (j >= 0) {

      let k = j - 1, back: string[] = []; while (k >= 0 && isCaps(toks[k]) && !SEX.has(toks[k]) && !EJ.has(toks[k]) && !STOP.has(toks[k])) { back.unshift(toks[k--]); }

      k = j + 1; let fwd: string[] = []; while (k < toks.length && isCaps(toks[k]) && !SEX.has(toks[k]) && !EJ.has(toks[k]) && !STOP.has(toks[k])) { fwd.push(toks[k++]); }
      if (!ap && back.length) ap = back.join(' ');
      if (!nom && fwd.length) nom = fwd.join(' ');
    }
    
    //--------------------DEBUG START ---------------------------
    // Fernando: Le agrego esto por que mi dni tenia otro formato.
    //-----------------------------------------------------------
  } if (!ap || !nom) {
    const str = raw;

    // 1️⃣ Separar por '@'
    const partes = str.split('@');
    // partes = ["", "12345678", "C", "1", "apellido", "nombre"]

    // 2️⃣ Tomar los valores que queremos
    const numero = partes[1].trim();;    // "12345678"
    const nombre = partes[5];    // "nombre"
    const apellido = partes[4];  // "apellido"

    dni = numero;
    nom = nombre;
    ap = apellido;
  }
  //--------------------DEBUG END   ---------------------------
  // Fernando: Le agrego esto por que mi dni tenia otro formato.
  //-----------------------------------------------------------


  ap = tighten(purge1(title(ap)));
  nom = tighten(purge1(title(nom)));
  return { dni, nombre: nom, apellido: ap, raw };
}


export const parsearDniApellidoNombre = parsearDniDesdePDF417;
