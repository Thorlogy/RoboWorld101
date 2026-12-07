/* RoboWorld 101 – Teststrecke: Modellauto (1:10, Vorbild MuSHR) fährt mit modellprädiktiver Regelung (MPC).
   Präfix ts/TS_. Die Regelung wird hier wirklich gerechnet (tsRechnen), einmal beim ersten Zeichnen für 40 Sekunden
   (480 Schritte = eine lange Runde, drei Runden auf dem Oval) und dann abgespielt.
   Modell: kinematisches Einspurmodell (x, y, Kurs, Tempo; Eingänge Beschleunigung und Lenkwinkel).
   Optimierung: statt CVXPY (wie im Vorbild mpc_python) ein einfaches Gradientenverfahren mit Warmstart. */
'use strict';

const TS = {
  N: 12, DT: 0.2,            // Vorhersage: 12 Schritte zu 0,2 s = 2,4 s in die Zukunft
  H: 1 / 12,                 // ein Bild (state.g) = 1/12 s
  L: 0.29,                   // Radstand in m (MuSHR etwa 0,29 m)
  DMAX: 0.34, AMAX: 2,       // Lenkwinkel in rad (etwa 20°), Beschleunigung in m/s²
  RUNDEN: 3, SCHRITTE: 480,
  // Oval: Mitte, halbe Geradenlänge, Kurvenradius (Meter)
  CX: 3.1, CY: 1.35, A: 1.6, R: 0.95,
  HIND: [{ x: 3.0, y: 0.5, r: 0.22 }, { x: 2.3, y: 2.22, r: 0.22 }],   // weiche Bälle, knapp innen neben der Linie
  ABST: 0.24,                // Sicherheitsabstand zum Ball zusätzlich zum Radius
};
TS.P = 4 * TS.A + 2 * Math.PI * TS.R;
TS.VREF = TS.P * TS.RUNDEN / (TS.SCHRITTE * TS.H);

// Punkt auf dem Oval nach Weglänge s (gegen den Uhrzeigersinn, Start vorne links)
function tsBahn(s) {
  const { CX, CY, A, R, P } = TS; s = ((s % P) + P) % P;
  if (s < 2 * A) return { x: CX - A + s, y: CY - R, th: 0 };
  s -= 2 * A;
  if (s < Math.PI * R) { const f = -Math.PI / 2 + s / R; return { x: CX + A + R * Math.cos(f), y: CY + R * Math.sin(f), th: f + Math.PI / 2 }; }
  s -= Math.PI * R;
  if (s < 2 * A) return { x: CX + A - s, y: CY + R, th: Math.PI };
  s -= 2 * A;
  const f = Math.PI / 2 + s / R; return { x: CX - A + R * Math.cos(f), y: CY + R * Math.sin(f), th: f + Math.PI / 2 };
}
const tsWinkel = d => Math.atan2(Math.sin(d), Math.cos(d));
function tsSchritt(z, a, d, h) {
  return { x: z.x + z.v * Math.cos(z.th) * h, y: z.y + z.v * Math.sin(z.th) * h, th: z.th + z.v / TS.L * Math.tan(d) * h, v: z.v + a * h };
}
// Kosten einer Eingangsfolge u = [a0, d0, a1, d1, ...] ab Zustand z und Weglänge s0 der Sollposition
function tsKosten(z, s0, u, merke) {
  let J = 0, q = z, dAlt = u[1], hind = false;
  for (let k = 0; k < TS.N; k++) {
    const a = u[2 * k], d = u[2 * k + 1];
    for (let i = 0; i < 2; i++) q = tsSchritt(q, a, d, TS.DT / 2);
    const r = tsBahn(s0 + TS.VREF * TS.DT * (k + 1));
    J += 10 * ((q.x - r.x) ** 2 + (q.y - r.y) ** 2) + 0.6 * tsWinkel(q.th - r.th) ** 2 + 0.4 * (q.v - TS.VREF) ** 2;
    for (const o of TS.HIND) { const e = Math.hypot(q.x - o.x, q.y - o.y) - o.r - TS.ABST; if (e < 0) { J += 400 * e * e; hind = true; } }
    J += 0.05 * a * a + 1.5 * d * d + 6 * (d - dAlt) ** 2; dAlt = d;
    if (merke) merke.push({ x: q.x, y: q.y });
  }
  if (merke) merke.hind = hind;
  return J;
}
// ein MPC-Schritt: Gradientenverfahren mit Zahlen-Ableitung und Schrittweiten-Suche, Ergebnis begrenzt
function tsLoese(z, s0, u) {
  const n = u.length, eps = 1e-4, lim = i => (i % 2 ? TS.DMAX : TS.AMAX);
  let J = tsKosten(z, s0, u), step = 0.02, it = 0;
  for (; it < 12; it++) {
    const g = new Array(n);
    for (let i = 0; i < n; i++) { const v = u[i]; u[i] = v + eps; g[i] = (tsKosten(z, s0, u) - J) / eps; u[i] = v; }
    let ok = false;
    for (let t = 0; t < 8 && !ok; t++) {
      const w = u.map((v, i) => Math.max(-lim(i), Math.min(lim(i), v - step * g[i])));
      const Jw = tsKosten(z, s0, w);
      if (Jw < J) { u = w; J = Jw; ok = true; step *= 1.5; } else step *= 0.4;
    }
    if (!ok) break;
  }
  return { u, J, it };
}
// ganze Fahrt rechnen: eine Runde einschwingen, dann 480 Schritte aufzeichnen.
// Läuft nach dem Laden in kleinen Stücken im Hintergrund (etwa eine halbe Sekunde), damit die Seite nicht hakt.
let TS_FAHRT = null;
function tsRechner() {
  const rec = [], vor = TS.SCHRITTE / TS.RUNDEN;
  let z = { x: TS.CX - TS.A, y: TS.CY - TS.R, th: 0, v: TS.VREF }, u = new Array(2 * TS.N).fill(0), sumQ = 0, k = 0, msSumme = 0;
  return function stueck(n) {
    for (const ende = Math.min(vor + TS.SCHRITTE, k + n); k < ende; k++) {
      const s0 = TS.VREF * TS.H * k, tA = performance.now();
      u = tsLoese(z, s0, u).u;
      const pred = []; tsKosten(z, s0, u, pred);
      if (k >= vor) {
        const ms = performance.now() - tA; msSumme += ms;
        // Abweichung zur Linie: nächster Punkt auf dem Oval (grob suchen, dann fein)
        let best = 1e9, bs = 0;
        for (let s = 0; s < TS.P; s += 0.05) { const b = tsBahn(s), e = (b.x - z.x) ** 2 + (b.y - z.y) ** 2; if (e < best) { best = e; bs = s; } }
        for (let s = bs - 0.05; s < bs + 0.05; s += 0.005) { const b = tsBahn(s), e = (b.x - z.x) ** 2 + (b.y - z.y) ** 2; if (e < best) { best = e; bs = s; } }
        const cte = Math.sqrt(best); sumQ += cte * cte;
        rec.push({ x: z.x, y: z.y, th: z.th, v: z.v, a: u[0], d: u[1], pred, hind: pred.hind, cte, kurs: tsWinkel(z.th - tsBahn(bs).th),
          rmse: Math.sqrt(sumQ / (rec.length + 1)), ms });
      }
      for (let i = 0; i < 12; i++) z = tsSchritt(z, u[0], u[1], TS.H / 12);
      u = u.slice(2).concat([u[2 * TS.N - 2], u[2 * TS.N - 1]]);   // Warmstart: Folge um einen Schritt verschieben
    }
    if (k >= vor + TS.SCHRITTE) return { rec, msSchnitt: msSumme / TS.SCHRITTE, naht: Math.hypot(rec[0].x - z.x, rec[0].y - z.y) };
    return null;
  };
}
function tsStart() {
  const st = tsRechner();
  const weiter = () => { const f = st(24); if (f) TS_FAHRT = f; else setTimeout(weiter, 0); };
  setTimeout(weiter, 0);
}
if (typeof module !== 'undefined') module.exports = { TS, tsBahn, tsRechner };

/* ---------- Zeichnen ---------- */
if (typeof registerRoom === 'function') {
  const TSX = rx(roomOf('teststrecke').c), TSY = ry(roomOf('teststrecke').r);
  const TS_ZU = () => typeof istZu === 'function' && istZu('teststrecke');
  const SCHIRM = { x: 250, y: 46, w: 360, h: 180 };
  // Testfläche schräg von vorn (Boden) und dieselbe Fläche auf dem Bildschirm
  const tsBoden = (x, y) => ({ u: 214 + x * 62 + (y + 0.4) * 10, v: 378 - (y + 0.4) * 14 });
  const tsSchirm = (x, y) => ({ u: 270 + x * 44 + y * 16, v: 202 - y * 34 });
  const zahl = (v, n = 2) => v.toFixed(n).replace('.', ',').replace(/^-0,(0+)$/, '0,$1');
  const START = { x: TS.CX - TS.A, y: TS.CY - TS.R, th: 0, v: 0, a: 0, d: 0 };

  function tsFlaeche(proj, x0, y0, x1, y1) {
    const p = [proj(x0, y0), proj(x1, y0), proj(x1, y1), proj(x0, y1)];
    ctx.beginPath(); p.forEach((q, i) => i ? ctx.lineTo(q.u, q.v) : ctx.moveTo(q.u, q.v)); ctx.closePath();
  }
  function tsAuto(proj, z, hoehe, rad) {
    const L = 0.44, W = 0.28, c = Math.cos(z.th), s = Math.sin(z.th);
    const ecke = (lx, ly) => proj(z.x + lx * c - ly * s, z.y + lx * s + ly * c);
    for (const [lx, ly] of [[L * 0.32, W * 0.5], [-L * 0.32, W * 0.5], [L * 0.32, -W * 0.5], [-L * 0.32, -W * 0.5]]) { const p = ecke(lx, ly); circle(p.u, p.v - rad * 0.6, rad, '#2a2723', INK, 1); }
    const unten = [ecke(L / 2, W / 2), ecke(-L / 2, W / 2), ecke(-L / 2, -W / 2), ecke(L / 2, -W / 2)];
    ctx.beginPath(); unten.forEach((q, i) => i ? ctx.lineTo(q.u, q.v - hoehe * 0.4) : ctx.moveTo(q.u, q.v - hoehe * 0.4)); ctx.closePath(); paint('#3b3d40', INK, 1);
    ctx.beginPath(); unten.forEach((q, i) => i ? ctx.lineTo(q.u, q.v - hoehe) : ctx.moveTo(q.u, q.v - hoehe)); ctx.closePath(); paint('#2f5d8a', INK, 1);
    const m = proj(z.x, z.y), vorn = ecke(L * 0.42, 0);
    circle(m.u, m.v - hoehe - rad * 0.7, rad * 0.9, '#2a2723', INK, 0.8);            // Laserscanner oben
    circle(vorn.u, vorn.v - hoehe * 0.7, rad * 0.45, '#ffe7a3', null);               // Kamera vorn
  }
  function tsBall(proj, o, pxProM, farbe) {
    const p = proj(o.x, o.y), r = o.r * pxProM;
    ctx.beginPath(); ctx.ellipse(p.u, p.v, r, r * 0.3, 0, 0, TAU); ctx.fillStyle = 'rgba(42,39,35,0.25)'; ctx.fill();
    circle(p.u, p.v - r, r, farbe, INK, 1.2); circle(p.u - r * 0.35, p.v - r * 1.35, r * 0.25, 'rgba(255,255,255,0.55)', null);
  }

  function tsBildschirm(z, an, rechnet) {
    box(SCHIRM.x + 40, SCHIRM.y + SCHIRM.h, 8, 104, '#5d6064', 0, 1.5); box(SCHIRM.x + SCHIRM.w - 48, SCHIRM.y + SCHIRM.h, 8, 104, '#5d6064', 0, 1.5);
    box(SCHIRM.x - 6, SCHIRM.y - 6, SCHIRM.w + 12, SCHIRM.h + 12, '#2a2723', 4, 2);
    ctx.save(); ctx.beginPath(); ctx.rect(SCHIRM.x, SCHIRM.y, SCHIRM.w, SCHIRM.h); ctx.clip();
    ctx.fillStyle = an ? '#24193a' : '#1c1d20'; ctx.fillRect(SCHIRM.x, SCHIRM.y, SCHIRM.w, SCHIRM.h);
    if (!an) { ctx.restore(); return; }
    // Boden der Simulation mit Schachbrett (0,5 m)
    for (let i = 0; i < 14; i++) for (let j = 0; j < 7; j++) {
      tsFlaeche(tsSchirm, -0.4 + i * 0.5, -0.3 + j * 0.5, 0.1 + i * 0.5, 0.2 + j * 0.5);
      ctx.fillStyle = (i + j) % 2 ? '#3b2a5c' : '#33244f'; ctx.fill();
    }
    tsFlaeche(tsSchirm, 0, -0.3, 6.2, 2.8); ctx.strokeStyle = '#b8932f'; ctx.lineWidth = 1; ctx.stroke();
    // Sollpfad blau
    ctx.strokeStyle = '#4aa3ff'; ctx.lineWidth = 2; ctx.beginPath();
    for (let s = 0; s <= TS.P + 0.01; s += 0.1) { const b = tsBahn(s), p = tsSchirm(b.x, b.y); s ? ctx.lineTo(p.u, p.v) : ctx.moveTo(p.u, p.v); }
    ctx.stroke();
    if (z.pred) z.pred.forEach((q, i) => { const p = tsSchirm(q.x, q.y); circle(p.u, p.v, 2.6 - i * 0.08, '#5be35b', null); });
    const teile = TS.HIND.map(o => ({ y: o.y, mal: () => tsBall(tsSchirm, o, 44, 'rgba(216,51,58,0.85)') }));
    teile.push({ y: z.y, mal: () => tsAuto(tsSchirm, z, 7, 2.2) });
    teile.sort((a, b) => b.y - a.y).forEach(t => t.mal());
    // Messwerte oben links
    ctx.fillStyle = 'rgba(0,0,0,0.5)'; ctx.fillRect(SCHIRM.x + 2, SCHIRM.y + 2, 178, 66);
    const zeilen = rechnet ? ['MPC Demo', 'MPC rechnet die Fahrt …'] : [
      'MPC Demo',
      `Zustand: v ${zahl(z.v)} m/s | Lenkung ${zahl(z.d * 180 / Math.PI, 1)}°`,
      `MPC: a ${zahl(z.a)} m/s² | ${zahl(z.ms, 1)} ms`,
      `Fehler: Abstand ${zahl(z.cte, 3)} m | Kurs ${zahl(z.kurs * 180 / Math.PI, 1)}°`,
      `RMSE: Abstand ${zahl(z.rmse, 3)} m`,
      `Ausweichen: ${z.hind ? 'JA' : 'NEIN'}`];
    zeilen.forEach((t, i) => text(t, SCHIRM.x + 6, SCHIRM.y + 13 + i * 10, i ? 7.5 : 8, { family: '"IBM Plex Mono", monospace', weight: i ? 400 : 500, color: i === 5 && z.hind ? '#ffd23f' : '#ece9f4' }));
    text('blau: Sollweg · grün: Vorhersage 2,4 s · rot: Hindernis', SCHIRM.x + SCHIRM.w - 6, SCHIRM.y + SCHIRM.h - 3, 7, { family: '"IBM Plex Mono", monospace', align: 'right', color: '#b9b2cc' });
    ctx.restore();
  }

  function drawTeststrecke(f) {
    const zu = TS_ZU(), F = TS_FAHRT, z = !zu && F ? F.rec[state.g % TS.SCHRITTE] : START;
    text('TESTSTRECKE', RW / 2, 30, 22, { family: '"Saira Condensed", sans-serif', weight: 700, align: 'center', color: 'rgba(42,39,35,0.15)' });
    // Testfläche mit Klebeband-Rand
    tsFlaeche(tsBoden, 0, -0.4, 6.2, 2.8); paint('#b7b3aa', INK, 1.5);
    ctx.strokeStyle = 'rgba(42,39,35,0.12)'; ctx.lineWidth = 1;
    for (let x = 0.5; x < 6.2; x += 0.5) { const a = tsBoden(x, -0.4), b = tsBoden(x, 2.8); ctx.beginPath(); ctx.moveTo(a.u, a.v); ctx.lineTo(b.u, b.v); ctx.stroke(); }
    tsFlaeche(tsBoden, 0.12, -0.3, 6.08, 2.7); ctx.strokeStyle = '#e0b52a'; ctx.lineWidth = 2; ctx.stroke();
    withAlpha('mpcschirm', () => tsBildschirm(z, !zu, !zu && !F));
    // Leitstand: Tisch, Laptop, Not-Aus, Ingenieurin
    person({ x: 72, foot: 384, face: 1, shirt: '#3e6f9e', pants: '#3b3d40', hand: zu ? undefined : { x: 112, y: 296 } });
    box(14, 300, 182, 8, '#8a8f94', 1, 1.5); line(24, 308, 24, 384, INK, 2.5); line(186, 308, 186, 384, INK, 2.5);
    box(100, 282, 46, 4, '#3b3d40', 1, 1.2); ctx.save(); ctx.translate(140, 284); ctx.rotate(-1.25); box(0, -2, 30, 3, '#3b3d40', 1, 1.2); ctx.restore();
    box(160, 288, 18, 12, '#f0b429', 2, 1.2); circle(169, 286, 6, '#d8333a', INK, 1.2);
    text('NOT-AUS', 169, 298, 4.5, { family: '"IBM Plex Mono", monospace', align: 'center', color: INK });
    // Hindernisse und Auto auf der echten Fläche: hinten zuerst zeichnen
    const teile = TS.HIND.map(o => ({ y: o.y, mal: () => tsBall(tsBoden, o, 62, '#d8333a') }));
    teile.push({ y: z.y, mal: () => withAlpha('mpcauto', () => tsAuto(tsBoden, z, 10, 3.2)) });
    teile.sort((a, b) => b.y - a.y).forEach(t => t.mal());
  }
  function glowTeststrecke() { if (!TS_ZU()) glow(SCHIRM.x + SCHIRM.w / 2, SCHIRM.y + SCHIRM.h / 2, 220, 'rgba(120,100,200,0.35)'); }

  registerRoom({
    key: 'teststrecke', name: 'Teststrecke: Modellauto mit MPC', level: 'Außengelände', hitOrder: ['mpcauto', 'mpcschirm'], draw: drawTeststrecke, glow: glowTeststrecke,
    robots: [
      { id: 'mpcauto', name: 'Modellauto mit MPC', bereich: 'Mobilität', aera: 'seit 2019', typ: 'Roboterauto im Maßstab 1:10', color: '#2f5d8a',
        fakt: 'Vorbild ist das MuSHR-Auto der University of Washington: ein Roboterauto im Maßstab 1:10, das man nach offener Anleitung selbst bauen kann, mit Laserscanner, Kamera und Lagesensor für etwa 900 Dollar. Hier fährt es mit modellprädiktiver Regelung (MPC): Es rechnet mit einem Modell aus, wie es in den nächsten 2,4 Sekunden lenken und Gas geben muss, damit es nah an der Linie bleibt und nicht gegen einen Ball fährt. Davon führt es nur den ersten Schritt aus und rechnet dann neu, zwölfmal pro Sekunde.',
        echt: 'Echt als Verfahren und als Auto. Die Rechnung läuft hier wirklich im Browser, aber vereinfacht: ein kleines Fahrzeugmodell und ein einfaches Rechenverfahren statt CVXPY wie im Vorbild-Programm mpc_python. Die Fahrt wird beim Laden einmal für 40 Sekunden ausgerechnet und dann abgespielt.',
        note: 'Weicht den roten Bällen aus und findet danach zurück auf den Sollweg.',
        quelle: 'https://mushr.io',
        box: () => { const z = TS_FAHRT && !TS_ZU() ? TS_FAHRT.rec[state.g % TS.SCHRITTE] : START, p = tsBoden(z.x, z.y); return [TSX + p.u - 24, TSY + p.v - 28, 48, 34]; } },
      { id: 'mpcschirm', name: 'MPC-Anzeige', bereich: 'Software', aera: 'heute', typ: 'Visualisierung der Regelung', color: '#24193a',
        fakt: 'Der Bildschirm zeigt, was im Rechner passiert: Blau ist der Sollweg, die grünen Punkte sind die Vorhersage, wohin das Auto in den nächsten 2,4 Sekunden fährt, rot sind die Hindernisse. Oben stehen Tempo, Lenkwinkel, der Abstand zur Linie und wie lange eine Rechnung gedauert hat. Steht dort „Ausweichen: JA“, plant das Auto gerade um einen Ball herum.',
        echt: 'Echt. Die Darstellung ist an das offene Lernprojekt mpc_python angelehnt, das solche Fahrten mit dem MuSHR-Auto in der Simulation MuJoCo zeigt. Die Werte hier sind die wirklich gerechneten, auch die Rechenzeit in Millisekunden.',
        note: 'Wenn „Ausweichen: JA“ steht, biegen die grünen Punkte um den Ball.',
        quelle: 'https://github.com/mcarfagno/mpc_python',
        box: () => [TSX + SCHIRM.x - 6, TSY + SCHIRM.y - 6, SCHIRM.w + 12, SCHIRM.h + 12] },
    ],
  });
  tsStart();
  document.addEventListener('DOMContentLoaded', () => typeof KINDER !== 'undefined' && Object.assign(KINDER, {
    mpcauto: 'Dieses kleine Roboterauto schaut ein Stück in die Zukunft. Es rechnet aus, wie es fahren muss, damit es keinen Ball umfährt. Dann fährt es ein kleines Stück und rechnet gleich neu.',
    mpcschirm: 'Auf dem Bildschirm sieht man, was das Auto denkt: Die grünen Punkte zeigen, wo es gleich hinfahren will.',
  }));
}
