import test from 'node:test';
import assert from 'node:assert/strict';
import { decimal, leerEvento, opcionesEspn, resultado, mismoPartido, actualizarEspn } from './espn.mjs';

const ev = (o = {}) => ({
  id: '1', date: '2026-12-26T15:00Z', status: { type: { name: 'STATUS_SCHEDULED', state: 'pre', completed: false, ...o.st } },
  competitions: [{
    competitors: [{ homeAway: 'home', score: o.gl ?? '0', team: { displayName: 'Arsenal' } }, { homeAway: 'away', score: o.gv ?? '0', team: { displayName: 'Hull City' } }],
    odds: [{ moneyline: { home: { close: { odds: '-400' } }, away: { close: { odds: '+900' } }, draw: { close: { odds: '+500' } } },
      total: { over: { close: { line: 'o2.5', odds: '-120' } }, under: { close: { line: 'u2.5', odds: 'EVEN' } } } }],
  }],
});
const F = 'soccer/eng.1', N = 'basketball/nba', ahora = new Date('2026-12-25T10:00Z');

test('cuotas americanas', () => {
  assert.equal(decimal('-200'), 1.5); assert.equal(decimal('+150'), 2.5); assert.equal(decimal('EVEN'), 2);
  assert.equal(decimal('OFF'), null); assert.equal(decimal(undefined), null);
});
test('sin cuota de empate en fútbol no hay pronóstico de ganador', () => {
  const e = ev(); delete e.competitions[0].odds[0].moneyline.draw;
  assert.ok(!opcionesEspn(leerEvento(e, F)).some(o => o.tipo === '1'));
  assert.ok(opcionesEspn(leerEvento(e, N)).some(o => o.tipo === '1'));
});
test('en fútbol cuentan los 90 minutos', () => {
  const p = (name, gl, gv, r = F) => leerEvento(ev({ gl, gv, st: { name, completed: true, state: 'post' } }), r);
  assert.equal(resultado('1', p('STATUS_FULL_TIME', '2', '1')), true);
  assert.equal(resultado('1', p('STATUS_FINAL_AET', '2', '1')), false);
  assert.equal(resultado('+2.5', p('STATUS_FINAL_AET', '2', '1')), null);
  assert.equal(resultado('-2.5', p('STATUS_FINAL_PEN', '1', '1')), true);
  assert.equal(resultado('2', p('STATUS_FINAL', '99', '101', N)), true);
});
test('publica, no repite y liquida', () => {
  const a = actualizarEspn([], [leerEvento(ev(), F)], ahora);
  assert.equal(a.pronosticos.length, 1); assert.equal(a.pronosticos[0].cuota, 1.25);
  assert.equal(actualizarEspn(a.pronosticos, [leerEvento(ev(), F)], ahora).pronosticos.length, 1);
  const fin = leerEvento(ev({ gl: '3', st: { name: 'STATUS_FULL_TIME', completed: true, state: 'post' } }), F);
  assert.equal(actualizarEspn(a.pronosticos, [fin], ahora).pronosticos[0].estado, 'ganada');
  const fd = { id: 'E0|Arsenal|Hull|2026-12-26', div: 'E0', local: 'Arsenal', visitante: 'Hull', inicio: '2026-12-26T15:00:00.000Z', estado: 'pendiente' };
  assert.equal(actualizarEspn([fd], [leerEvento(ev(), F)], ahora).pronosticos.length, 1);
});
test('no confunde partidos distintos a la misma hora', () => {
  const x = { id: 'a', div: 'E0', inicio: '2026-12-26T15:00:00Z', local: "Nott'm Forest", visitante: 'Fulham' };
  assert.ok(mismoPartido(x, { ...x, id: 'b', local: 'Nottingham Forest', visitante: 'Fulham' }));
  assert.ok(!mismoPartido(x, { ...x, id: 'b', local: 'Everton', visitante: 'Chelsea' }));
});
