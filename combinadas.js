// Combinadas y gestión del dinero. Lo usan la página y el generador.

export const TRAMOS = [
  { id: 'probable', nombre: 'La más probable', min: 1.4, max: 2 },
  { id: 'media', nombre: 'Intermedia', min: 2, max: 3.5 },
  { id: 'arriesgada', nombre: 'Arriesgada', min: 3.5, max: 8 },
];
const MAX_PATAS = 4, MAX_CANDIDATAS = 16;

// La mejor combinada de cada tramo de cuota: la que menos ventaja deja a la casa.
// Cada candidata es de un partido distinto, así que las probabilidades se multiplican.
export function combinadas(candidatas) {
  const c = [...candidatas].sort((a, b) => b.valor - a.valor).slice(0, MAX_CANDIDATAS);
  const mejor = {};
  const seguir = (desde, patas, prob, cuota) => {
    if (patas.length >= 2) {
      const t = TRAMOS.find(t => cuota >= t.min && cuota < t.max);
      const valor = prob * cuota - 1;
      if (t && !(mejor[t.id]?.valor >= valor)) mejor[t.id] = { ...t, patas, prob, cuota, valor };
    }
    if (patas.length === MAX_PATAS) return;
    for (let i = desde; i < c.length; i++) seguir(i + 1, [...patas, c[i]], prob * c[i].prob, cuota * c[i].cuota);
  };
  seguir(0, [], 1, 1);
  return TRAMOS.map(t => mejor[t.id]).filter(Boolean);
}

const centimos = x => Math.floor(x * 100 + 1e-6) / 100;

// Cuánto meter: un porcentaje fijo del dinero, sin pasarse de lo que hace falta para la meta.
export function importe(dinero, meta, cuota, fraccion) {
  const deUnaVez = Math.ceil((meta - dinero) / (cuota - 1) * 100 - 1e-6) / 100;
  return { deUnaVez, posible: deUnaVez <= dinero, maximo: centimos(Math.min(dinero * fraccion, deUnaVez)) };
}

// Simula repetir apuestas iguales, siempre con el mismo porcentaje del dinero que quede.
export function simular({ dinero, meta, prob, cuota, fraccion, apuestas = 200, veces = 3000 }) {
  let s = 12345; // semilla fija: mismas entradas, mismo resultado
  const azar = () => {
    s = (s + 0x6D2B79F5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  let llega = 0, pierde = 0;
  for (let v = 0; v < veces; v++) {
    let d = dinero;
    for (let i = 0; i < apuestas && d < meta - 0.005; i++) {
      const x = Math.min(d * fraccion, (meta - d) / (cuota - 1));
      d += azar() < prob ? x * (cuota - 1) : -x;
    }
    if (d >= meta - 0.005) llega++; else if (d < dinero) pierde++;
  }
  return { llega: llega / veces, pierde: pierde / veces };
}
