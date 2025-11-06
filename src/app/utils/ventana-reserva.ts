
export function dentroDeVentana(fechaISO: string, graceMin = 45): boolean {
  const target = new Date(fechaISO).getTime(); 
  const now = Date.now();
  const ini = target - graceMin * 60_000;
  const fin = target + graceMin * 60_000;
  return now >= ini && now <= fin;
}
