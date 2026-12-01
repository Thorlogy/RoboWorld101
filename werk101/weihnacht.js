/* RoboWorld 101 – Weihnachts-Special. Lädt direkt nach kit.js, damit Räume und Meldungen fragen können.
   Gilt jedes Jahr vom 1. bis 26. Dezember (nur Monat und Tag zählen). Die Stufen schalten sich nach Datum frei:
   wnAb('12-06') ist ab dem 6. Dezember wahr. Plan: Stufe 0 Adventskalender (ab 1.12.), Stufe 1 Nikolaus (6.12.),
   Stufe 2 dritter Advent (13.12.), Stufe 3 vierter Advent (20.12.), Stufe 4 Heiligabend (24.12.).
   Testen: ?datum=2026-12-20 (beliebiges Datum JJJJ-MM-TT), abschalten: ?saison=aus */
'use strict';
const WN = (() => {
  const q = new URLSearchParams(location.search);
  const d = new Date();
  let heute = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  if (/^\d{4}-\d{2}-\d{2}$/.test(q.get('datum') || '')) heute = q.get('datum');
  const md = heute.slice(5), aus = q.get('saison') === 'aus';
  return { heute, md, tag: +heute.slice(8), aktiv: !aus && md >= '12-01' && md <= '12-26' };
})();
const istWeihnachtszeit = () => WN.aktiv;
const wnAb = md => WN.aktiv && WN.md >= md;
// Zahl der offenen Türchen im Adventskalender (0 außerhalb der Saison)
const wnTuerchen = () => (WN.aktiv ? Math.min(24, WN.tag) : 0);

// Im Dezember beginnt etwa jeder zweite Tag mit Schnee; der Wetter-Knopf funktioniert wie immer.
// Mit ?datum= lässt sich ein Schneetag (ungerader Tag) oder ein Tag ohne Schnee (gerader Tag) testen.
if (WN.aktiv && WN.tag % 2 === 1) {
  window.addEventListener('load', () => { if (typeof setWetter === 'function' && state.wetter === 'sonne') setWetter('schnee'); });
}
