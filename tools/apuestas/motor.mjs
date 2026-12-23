// Lógica pura: leer CSV, probabilidades sin margen, selección, liquidación y backtest.

import { combinadas, TRAMOS } from '../../combinadas.js';

export const REGLAS = { probMin: 0.7, cuotaMin: 1.2, valorMin: -0.04, maxPorDia: 8 };
// Para combinar hacen falta más partidos: se admite algo menos de probabilidad.
export const REGLAS_COMBI = { probMin: 0.6, cuotaMin: 1.15, valorMin: -0.04 };

export const LIGAS = {
  SP1: 'LaLiga', SP2: 'LaLiga 2', E0: 'Premier League', E1: 'Championship',
  D1: 'Bundesliga', D2: '2. Bundesliga', I1: 'Serie A', I2: 'Serie B',
  F1: 'Ligue 1', F2: 'Ligue 2', P1: 'Liga Portugal', N1: 'Eredivisie',
  B1: 'Pro League (Bélgica)', T1: 'Süper Lig', G1: 'Superliga (Grecia)',
  E2: 'League One', E3: 'League Two', EC: 'National League',
  SC0: 'Premiership (Escocia)', SC1: 'Championship (Escocia)', SC2: 'League One (Escocia)', SC3: 'League Two (Escocia)',
};

export function leerCSV(texto) {
  const lineas = texto.replace(/^\uFEFF|^ï»¿/, '').split(/\r?\n/).filter(l => l.replace(/,/g, '').trim());
  if (!lineas.length) return [];
  const cab = lineas[0].split(',').map(s => s.trim());
  if (!cab.includes('HomeTeam')) throw new Error('CSV inesperado: falta HomeTeam');
  return lineas.slice(1).map(l => {
    const c = l.split(',');
    return Object.fromEntries(cab.map((k, i) => [k, (c[i] ?? '').trim()]));
  }).filter(f => f.HomeTeam && f.AwayTeam && f.Date);
}

// Fecha y hora de la fuente (hora de Londres) -> instante UTC.
export function aInstante(fecha, hora) {
  let [d, m, a] = fecha.split('/').map(Number);
  if (a < 100) a += 2000;
  const [h, min] = (hora || '12:00').split(':').map(Number);
  const t = Date.UTC(a, m - 1, d, h, min);
  const enLondres = Number(new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Europe/London', hour: '2-digit', hourCycle: 'h23',
  }).format(new Date(t)));
  const desfase = (enLondres - new Date(t).getUTCHours() + 24) % 24;
  return new Date(t - desfase * 3600e3);
}

// Quita el margen de la casa: busca k tal que sum((1/cuota)^k) = 1.
export function sinMargen(cuotas) {
  const q = cuotas.map(c => 1 / c);
  let a = 0.5, b = 3;
  for (let i = 0; i < 50; i++) {
    const k = (a + b) / 2;
    if (q.reduce((s, x) => s + x ** k, 0) > 1) a = k; else b = k;
  }
  return q.map(x => x ** ((a + b) / 2));
}

const cuotas = (f, claves) => {
  const v = claves.map(k => Number(f[k]));
  return v.every(x => x > 1) ? v : null;
};

// Probabilidad: media del mercado sin margen. Cuota: la de bet365.
export function opciones(f) {
  const out = [];
  const b = cuotas(f, ['B365H', 'B365D', 'B365A']);
  const m = cuotas(f, ['AvgH', 'AvgD', 'AvgA']);
  if (b && m) {
    const [h, , a] = sinMargen(m);
    out.push({ tipo: '1', prob: h, cuota: b[0] }, { tipo: '2', prob: a, cuota: b[2] });
  }
  const bg = cuotas(f, ['B365>2.5', 'B365<2.5']);
  const mg = cuotas(f, ['Avg>2.5', 'Avg<2.5']);
  if (bg && mg) {
    const [o, u] = sinMargen(mg);
    out.push({ tipo: '+2.5', prob: o, cuota: bg[0] }, { tipo: '-2.5', prob: u, cuota: bg[1] });
  }
  return out.map(o => ({ ...o, valor: o.prob * o.cuota - 1 }));
}

// Como mucho un pronóstico por partido: el de mejor valor entre los muy probables.
export function elegir(f, r = REGLAS) {
  return opciones(f)
    .filter(o => o.prob >= r.probMin && o.cuota >= r.cuotaMin && o.valor >= r.valorMin)
    .sort((x, y) => y.valor - x.valor)[0] ?? null;
}

export function acierta(tipo, gl, gv) {
  return {
    '1': gl > gv, '2': gv > gl,
    '+2.5': gl + gv > 2.5, '-2.5': gl + gv < 2.5,
  }[tipo];
}

const goles = f => (f.FTHG !== '' && f.FTAG !== '' && f.FTHG != null && f.FTAG != null
  ? [Number(f.FTHG), Number(f.FTAG)] : null);
const dia = d => d.toISOString().slice(0, 10);
const r3 = x => Math.round(x * 1000) / 1000;

export function limitarPorDia(lista, max = REGLAS.maxPorDia) {
  const n = {};
  return [...lista].sort((a, b) => b.valor - a.valor)
    .filter(p => (n[p.inicio.slice(0, 10)] = (n[p.inicio.slice(0, 10)] ?? 0) + 1) <= max);
}

export function pronosticar(filas, reglas = REGLAS) {
  return filas.filter(f => LIGAS[f.Div]).flatMap(f => {
    const o = elegir(f, reglas);
    if (!o) return [];
    const inicio = aInstante(f.Date, f.Time).toISOString();
    return [{
      id: `${f.Div}|${f.HomeTeam}|${f.AwayTeam}|${inicio.slice(0, 10)}`,
      div: f.Div, liga: LIGAS[f.Div], local: f.HomeTeam, visitante: f.AwayTeam, inicio,
      tipo: o.tipo, prob: r3(o.prob), cuota: Math.round(o.cuota * 100) / 100,
      valor: r3(o.valor),
    }];
  });
}

export function resumen(lista) {
  const c = lista.filter(p => p.estado === 'ganada' || p.estado === 'perdida');
  if (!c.length) return null;
  const g = c.filter(p => p.estado === 'ganada');
  return {
    n: c.length, aciertos: g.length, acierto: r3(g.length / c.length),
    esperado: r3(c.reduce((s, p) => s + p.prob, 0) / c.length),
    rentabilidad: r3((g.reduce((s, p) => s + p.cuota, 0) - c.length) / c.length),
  };
}

const liquidar = (p, [gl, gv]) =>
  ({ ...p, marcador: `${gl}-${gv}`, estado: acierta(p.tipo, gl, gv) ? 'ganada' : 'perdida' });

export function backtest(filas) {
  const jugadas = filas.filter(goles);
  const res = new Map(jugadas.map(f => [`${f.Div}|${f.HomeTeam}|${f.AwayTeam}|${dia(aInstante(f.Date, f.Time))}`, goles(f)]));
  return resumen(limitarPorDia(pronosticar(jugadas)).map(p => liquidar(p, res.get(p.id))));
}

export const candidatas = (filas, ahora) => pronosticar(filas, REGLAS_COMBI)
  .filter(p => new Date(p.inicio) > ahora).sort((a, b) => a.inicio.localeCompare(b.inicio));

// Una combinada de cada tramo por día, con los partidos de ese día.
export function backtestCombinadas(filas) {
  const jugadas = filas.filter(goles);
  const res = new Map(jugadas.map(f => [`${f.Div}|${f.HomeTeam}|${f.AwayTeam}|${dia(aInstante(f.Date, f.Time))}`, goles(f)]));
  const dias = Map.groupBy(pronosticar(jugadas, REGLAS_COMBI), p => p.inicio.slice(0, 10));
  const todas = [...dias.values()].flatMap(combinadas)
    .map(c => ({ ...c, estado: c.patas.every(p => acierta(p.tipo, ...res.get(p.id))) ? 'ganada' : 'perdida' }));
  return Object.fromEntries(TRAMOS.map(t => [t.id, resumen(todas.filter(c => c.id === t.id))]));
}

// Un pronóstico publicado no se retoca: así el historial es fiel.
export function actualizar(previo, proximos, resultados, ahora = new Date(), repetido = () => false) {
  const todos = new Map((previo?.pronosticos ?? []).map(p => [p.id, p]));
  const mismo = (p, div, l, v) => p.div === div && p.local === l && p.visitante === v;
  const pendientes = () => [...todos.values()].filter(p => p.estado === 'pendiente');

  const jugados = resultados.filter(goles);
  for (const p of pendientes()) {
    const t = new Date(p.inicio).getTime();
    const f = jugados.find(x => mismo(p, x.Div, x.HomeTeam, x.AwayTeam)
      && Math.abs(aInstante(x.Date, x.Time) - t) < 4 * 864e5);
    if (f) todos.set(p.id, liquidar(p, goles(f)));
    else if (ahora - t > 14 * 864e5) todos.set(p.id, { ...p, estado: 'anulada' });
  }

  const porDia = {};
  for (const p of todos.values()) if (!p.casa) porDia[p.inicio.slice(0, 10)] = (porDia[p.inicio.slice(0, 10)] ?? 0) + 1;
  const abiertos = pendientes();
  const nuevos = pronosticar(proximos)
    .filter(p => new Date(p.inicio) > ahora && !todos.has(p.id)
      && !abiertos.some(q => mismo(q, p.div, p.local, p.visitante) || repetido(p, q)))
    .sort((a, b) => b.valor - a.valor);
  for (const p of nuevos) {
    const d = p.inicio.slice(0, 10);
    if ((porDia[d] ?? 0) >= REGLAS.maxPorDia) continue;
    porDia[d] = (porDia[d] ?? 0) + 1;
    todos.set(p.id, { ...p, estado: 'pendiente', publicado: ahora.toISOString() });
  }
  return [...todos.values()].sort((a, b) => a.inicio.localeCompare(b.inicio) || a.id.localeCompare(b.id));
}
