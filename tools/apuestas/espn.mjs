// Partidos, cuotas (DraftKings) y resultados del marcador público de ESPN. Fuente no oficial.
import { sinMargen } from './motor.mjs';

const BASE = 'https://site.api.espn.com/apis/site/v2/sports/';
export const REGLAS_ESPN = { probMin: 0.7, cuotaMin: 1.15, valorMin: -0.07, maxPorDia: 6 };
const COMBI = { ...REGLAS_ESPN, probMin: 0.6 };
const DIAS = 4; // más allá las cuotas aún bailan mucho

// div: código equivalente en football-data, para no repetir partidos.
export const COMPETICIONES = {
  'soccer/esp.1': ['Fútbol', 'LaLiga', 'SP1'], 'soccer/eng.1': ['Fútbol', 'Premier League', 'E0'],
  'soccer/ita.1': ['Fútbol', 'Serie A', 'I1'], 'soccer/ger.1': ['Fútbol', 'Bundesliga', 'D1'],
  'soccer/fra.1': ['Fútbol', 'Ligue 1', 'F1'], 'soccer/por.1': ['Fútbol', 'Liga Portugal', 'P1'],
  'soccer/ned.1': ['Fútbol', 'Eredivisie', 'N1'], 'soccer/bel.1': ['Fútbol', 'Pro League (Bélgica)', 'B1'],
  'soccer/tur.1': ['Fútbol', 'Süper Lig', 'T1'], 'soccer/sco.1': ['Fútbol', 'Premiership (Escocia)', 'SC0'],
  'soccer/esp.2': ['Fútbol', 'LaLiga 2', 'SP2'], 'soccer/eng.2': ['Fútbol', 'Championship', 'E1'],
  'soccer/uefa.champions': ['Fútbol', 'Champions League'], 'soccer/uefa.europa': ['Fútbol', 'Europa League'],
  'soccer/uefa.europa.conf': ['Fútbol', 'Conference League'],
  'soccer/esp.copa_del_rey': ['Fútbol', 'Copa del Rey'], 'soccer/eng.fa': ['Fútbol', 'FA Cup'],
  'basketball/nba': ['Baloncesto', 'NBA'], 'football/nfl': ['Fútbol americano', 'NFL'],
  'football/college-football': ['Fútbol americano', 'NCAA'],
  'hockey/nhl': ['Hockey', 'NHL'], 'baseball/mlb': ['Béisbol', 'MLB'],
};

export const decimal = a => {
  const n = String(a ?? '').toUpperCase() === 'EVEN' ? 100 : Number(a);
  return Math.abs(n) >= 100 ? (n > 0 ? 1 + n / 100 : 1 + 100 / -n) : null;
};
const r3 = x => Math.round(x * 1000) / 1000;

export function leerEvento(e, ruta) {
  const [deporte, liga, div] = COMPETICIONES[ruta];
  const c = e.competitions[0];
  const lado = q => c.competitors.find(x => x.homeAway === q);
  const [h, a] = [lado('home'), lado('away')];
  if (!h || !a) return null;
  return {
    base: {
      id: `espn|${e.id}`, div: div ?? ruta, deporte, liga, local: h.team.displayName, visitante: a.team.displayName,
      inicio: new Date(e.date).toISOString(), casa: 'DraftKings',
    },
    ruta, estado: e.status.type.name, previo: e.status.type.state === 'pre' && !/POSTPONED|CANCELED|TBD/.test(e.status.type.name),
    final: e.status.type.completed === true, goles: [Number(h.score), Number(a.score)],
    odds: c.odds?.find(Boolean) ?? null,
  };
}

export function opcionesEspn(p) {
  const m = p.odds?.moneyline, out = [];
  const precio = x => decimal(x?.close?.odds);
  const futbol = p.base.deporte === 'Fútbol';
  const v = [precio(m?.home), precio(m?.away), ...(futbol ? [precio(m?.draw)] : [])];
  if (v.every(Boolean)) {
    const q = sinMargen(v);
    out.push({ tipo: '1', prob: q[0], cuota: v[0] }, { tipo: '2', prob: q[1], cuota: v[1] });
  }
  const t = p.odds?.total, linea = String(t?.over?.close?.line ?? '').replace(/^o/, '');
  if (futbol && /^\d\.5$/.test(linea) && t.under?.close?.line === `u${linea}`) {
    const g = [precio(t.over), precio(t.under)];
    if (g.every(Boolean)) {
      const q = sinMargen(g);
      out.push({ tipo: `+${linea}`, prob: q[0], cuota: g[0] }, { tipo: `-${linea}`, prob: q[1], cuota: g[1] });
    }
  }
  return out.map(o => ({ ...o, valor: o.prob * o.cuota - 1 }));
}

function pronostico(p, r) {
  const o = opcionesEspn(p).filter(o => o.prob >= r.probMin && o.cuota >= r.cuotaMin && o.valor >= r.valorMin)
    .sort((x, y) => y.valor - x.valor)[0];
  return o ? { ...p.base, tipo: o.tipo, prob: r3(o.prob), cuota: Math.round(o.cuota * 100) / 100, valor: r3(o.valor) } : null;
}

// true / false / null (no se puede saber: se anula). En fútbol cuentan los 90 minutos.
export function resultado(tipo, p) {
  const [l, v] = p.goles;
  if (!Number.isFinite(l) || !Number.isFinite(v)) return null;
  const prorroga = p.base.deporte === 'Fútbol' && p.estado !== 'STATUS_FULL_TIME';
  if (tipo === '1' || tipo === '2') {
    if (prorroga) return /AET|PEN|EXTRA/.test(p.estado) ? false : null;
    if (l === v) return p.base.deporte === 'Fútbol' ? false : null;
    return tipo === '1' ? l > v : v > l;
  }
  const linea = Number(tipo.slice(1)), bajo = l + v < linea;
  if (prorroga && !bajo) return null;
  return tipo[0] === '-' ? bajo : !bajo;
}

const palabras = s => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().split(/[^a-z]+/).filter(w => w.length > 3);
const parecido = (a, b) => palabras(a).some(x => palabras(b).some(y => x.startsWith(y.slice(0, 5)) || y.startsWith(x.slice(0, 5))));
// El mismo partido visto por las dos fuentes, aunque escriban distinto los equipos.
export const mismoPartido = (a, b) => a.id === b.id || (a.div === b.div
  && Math.abs(new Date(a.inicio) - new Date(b.inicio)) <= 30 * 60e3
  && (parecido(a.local, b.local) || parecido(a.visitante, b.visitante)));

const diaET = t => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/New_York' }).format(new Date(t)).replaceAll('-', '');

export async function descargar(pendientes, ahora) {
  const tareas = new Map();
  const pedir = (ruta, dia) => tareas.set(ruta + dia, [ruta, dia]);
  for (const ruta of Object.keys(COMPETICIONES)) for (let i = 0; i < DIAS; i++) pedir(ruta, diaET(+ahora + i * 864e5));
  for (const p of pendientes) if (p.ruta) pedir(p.ruta, diaET(p.inicio));
  const cola = [...tareas.values()], partidos = [];
  let fallos = 0;
  await Promise.all(Array.from({ length: 6 }, async () => {
    for (let t; (t = cola.shift());) {
      try {
        const r = await fetch(`${BASE}${t[0]}/scoreboard?dates=${t[1]}`, { signal: AbortSignal.timeout(15000) });
        if (!r.ok) throw new Error(`HTTP ${r.status}`);
        for (const e of (await r.json()).events ?? []) { const p = leerEvento(e, t[0]); if (p) partidos.push(p); }
      } catch (e) { if (!fallos++) console.warn(`Aviso ESPN ${t.join(' ')}: ${e.message}`); }
    }
  }));
  if (fallos) console.warn(`Aviso: ${fallos} de ${tareas.size} consultas a ESPN han fallado`);
  return [...new Map(partidos.map(p => [p.base.id, p])).values()];
}

// Liquida y añade los de ESPN sin tocar los publicados ni repetir los de football-data.
export function actualizarEspn(lista, partidos, ahora) {
  const porId = new Map(partidos.map(p => [p.base.id, p]));
  const out = lista.map(x => {
    const p = porId.get(x.id);
    if (x.estado !== 'pendiente' || !p?.final) return x;
    const r = resultado(x.tipo, p);
    return { ...x, marcador: p.goles.join('-'), estado: r === null ? 'anulada' : r ? 'ganada' : 'perdida' };
  });
  const limite = +ahora + DIAS * 864e5;
  const abiertos = partidos.filter(p => p.previo && new Date(p.base.inicio) > ahora && new Date(p.base.inicio) < limite);
  const elegir = r => abiertos.map(p => { const x = pronostico(p, r); return x && { ...x, ruta: p.ruta }; }).filter(Boolean)
    .sort((a, b) => b.valor - a.valor);
  const clave = p => p.inicio.slice(0, 10) + p.deporte, n = {};
  for (const p of out) if (p.casa) n[clave(p)] = (n[clave(p)] ?? 0) + 1;
  for (const p of elegir(REGLAS_ESPN)) {
    if (out.some(q => mismoPartido(p, q)) || (n[clave(p)] ?? 0) >= REGLAS_ESPN.maxPorDia) continue;
    n[clave(p)] = (n[clave(p)] ?? 0) + 1;
    out.push({ ...p, estado: 'pendiente', publicado: ahora.toISOString() });
  }
  return { pronosticos: out.sort((a, b) => a.inicio.localeCompare(b.inicio) || a.id.localeCompare(b.id)), candidatas: elegir(COMBI) };
}
