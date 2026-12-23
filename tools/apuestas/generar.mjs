// Descarga datos de football-data.co.uk y actualiza apuestas.json. Uso: node tools/apuestas/generar.mjs
import { readFile, writeFile } from 'node:fs/promises';
import { LIGAS, REGLAS, REGLAS_COMBI, leerCSV, actualizar, backtest, backtestCombinadas, candidatas, resumen } from './motor.mjs';
import { actualizarEspn, descargar, mismoPartido } from './espn.mjs';

const BASE = 'https://football-data.co.uk';
const SALIDA = new URL('../../apuestas.json', import.meta.url);
const ahora = new Date();

async function bajar(ruta) {
  for (let i = 0; ; i++) {
    try {
      const r = await fetch(`${BASE}/${ruta}`, { signal: AbortSignal.timeout(30000) });
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      return leerCSV(await r.text());
    } catch (e) {
      if (i === 2) throw new Error(`${ruta}: ${e.message}`);
      await new Promise(s => setTimeout(s, 2000 * (i + 1)));
    }
  }
}

const inicioTemp = ahora.getUTCFullYear() - (ahora.getUTCMonth() < 6 ? 1 : 0);
const codigo = a => `${String(a % 100).padStart(2, '0')}${String((a + 1) % 100).padStart(2, '0')}`;

// Cuatro descargas a la vez: rápido sin abusar del servidor.
async function temporada(a) {
  const divs = Object.keys(LIGAS);
  const filas = [];
  while (divs.length) {
    const lote = await Promise.allSettled(divs.splice(0, 4).map(d => bajar(`mmz4281/${codigo(a)}/${d}.csv`)));
    for (const r of lote) {
      if (r.status === 'fulfilled') filas.push(...r.value);
      else console.warn('Aviso:', r.reason.message);
    }
  }
  return filas;
}

let previo = null;
try { previo = JSON.parse(await readFile(SALIDA, 'utf8')); }
catch (e) { if (e.code !== 'ENOENT') throw e; } // un historial dañado no se machaca

const [proximos, actual] = await Promise.all([bajar('fixtures.csv'), temporada(inicioTemp)]);
if (!actual.length) throw new Error('Sin resultados de la temporada actual: no se toca apuestas.json');

// Las temporadas cerradas no cambian: solo se recalculan si cambian las reglas o el año.
const clave = JSON.stringify([REGLAS, REGLAS_COMBI, inicioTemp, Object.keys(LIGAS).length]);
let prueba = previo?.prueba;
if (prueba?.clave !== clave) {
  const cerradas = [];
  for (const a of [inicioTemp - 3, inicioTemp - 2, inicioTemp - 1]) cerradas.push(...await temporada(a));
  const r = backtest(cerradas);
  prueba = r ? { clave, desde: inicioTemp - 3, hasta: inicioTemp, ...r, combinadas: backtestCombinadas(cerradas) } : null;
}

const base = actualizar(previo, proximos, actual, ahora, mismoPartido);
const espn = actualizarEspn(base, await descargar(base.filter(p => p.estado === 'pendiente'), ahora), ahora);
const { pronosticos } = espn;
const conBet365 = candidatas(proximos, ahora);
const paraCombinar = [...conBet365, ...espn.candidatas.filter(p => !conBet365.some(q => mismoPartido(p, q)))]
  .sort((a, b) => a.inicio.localeCompare(b.inicio));
await writeFile(SALIDA, JSON.stringify({
  actualizado: ahora.toISOString(), reglas: REGLAS, prueba,
  historial: resumen(pronosticos.filter(p => !p.casa)), historialEspn: resumen(pronosticos.filter(p => p.casa)),
  pronosticos, candidatas: paraCombinar,
}, null, 1) + '\n');
console.log(`${proximos.length} partidos próximos, ${pronosticos.filter(p => p.estado === 'pendiente').length} pronósticos abiertos`, prueba);
