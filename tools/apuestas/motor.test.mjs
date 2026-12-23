import test from 'node:test';
import assert from 'node:assert/strict';
import { leerCSV, aInstante, sinMargen, elegir, acierta, actualizar, backtest } from './motor.mjs';

const CAB = 'Div,Date,Time,HomeTeam,AwayTeam,FTHG,FTAG,B365H,B365D,B365A,AvgH,AvgD,AvgA,B365>2.5,B365<2.5,Avg>2.5,Avg<2.5';
const csv = (...l) => leerCSV('\uFEFF' + [CAB, ...l].join('\r\n') + '\r\n,,,,\r\n');
const FAV = g => `SP1,26/12/2026,20:00,Madrid,Getafe,${g},1.36,5,9,1.33,5,9,1.9,1.9,1.9,1.9`;

test('hora de Londres a UTC en invierno y verano', () => {
  assert.equal(aInstante('26/12/2026', '20:00').toISOString(), '2026-12-26T20:00:00.000Z');
  assert.equal(aInstante('15/08/2026', '20:00').toISOString(), '2026-08-15T19:00:00.000Z');
  assert.equal(aInstante('15/08/2026', '00:30').toISOString(), '2026-08-14T23:30:00.000Z');
});
test('sin margen las probabilidades suman 1', () => {
  assert.ok(Math.abs(sinMargen([1.33, 5, 9]).reduce((a, b) => a + b) - 1) < 1e-9);
});
test('descarta partidos igualados y sin cuotas', () => {
  assert.equal(elegir(csv('SP1,26/12/2026,20:00,A,B,,,2.7,3.2,2.7,2.7,3.2,2.7,1.9,1.9,1.9,1.9')[0]), null);
  assert.equal(elegir(csv('SP1,26/12/2026,20:00,A,B,,,,,,,,,,,,')[0]), null);
});
test('acierto por mercado', () => {
  assert.ok(acierta('1', 1, 0) && acierta('2', 0, 1) && acierta('+2.5', 2, 1) && acierta('-2.5', 1, 1));
  assert.ok(!acierta('1', 1, 1) && !acierta('2', 1, 1));
});
test('publica una vez, no retoca y liquida', () => {
  const t0 = new Date('2026-12-24T08:00:00Z');
  const a = actualizar(null, csv(FAV(',')), [], t0);
  assert.equal(a.length, 1);
  assert.equal(a[0].tipo, '1');
  const b = actualizar({ pronosticos: a }, csv(FAV(',').replace('1.36', '1.40')), [], new Date('2026-12-25T08:00:00Z'));
  assert.deepEqual(b, a);
  const c = actualizar({ pronosticos: b }, [], csv(FAV('2,0')), new Date('2026-12-27T08:00:00Z'));
  assert.equal(c[0].estado, 'ganada');
  assert.equal(c[0].marcador, '2-0');
});
test('no publica partidos empezados y anula los que no se juegan', () => {
  assert.equal(actualizar(null, csv(FAV(',')), [], new Date('2026-12-26T20:01:00Z')).length, 0);
  const a = actualizar(null, csv(FAV(',')), [], new Date('2026-12-24T08:00:00Z'));
  assert.equal(actualizar({ pronosticos: a }, [], [], new Date('2027-01-15T08:00:00Z'))[0].estado, 'anulada');
});
test('backtest calcula la rentabilidad', () => {
  const r = backtest(csv(FAV('2,0'), FAV('0,1').replace('Madrid', 'Betis')));
  assert.equal(r.acierto, 0.5);
  assert.equal(r.rentabilidad, -0.32);
});
