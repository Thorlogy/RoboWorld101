/* RoboWorld 101 – Weihnachtsmarkt (nur in der Adventszeit, siehe ADVENT in kit.js) und Lichterketten an allen Häusern.
   Präfix mk/MK_. Glühwein-Roboter nach dem Vorbild des Oberlab (Gmund/Holzkirchen), Crêpe-Roboter nach Morirobo (Japan).
   Lichterketten: Dämmerungsschalter und Zeitschaltuhr – an, wenn es dunkel ist (morgens bis 8 Uhr, abends), nachts ab 22 Uhr aus. */
'use strict';

// gilt auch für die Lichterketten an den Häusern (Läufer unten)
function mkLichterAn() {
  if (!ADVENT.lichter || typeof WELT === 'undefined') return false;
  if (WELT.phase === 'abend') return true;
  if (WELT.phase === 'morgen') return WELT.modus !== 'auto' || WELT.stunde < 8;
  return false;
}
const MK_FARBEN = ['#ffe7a3', '#ffe7a3', '#e8453c', '#ffe7a3', '#f0b429', '#ffe7a3', '#6fcf7f', '#7fc4ff'];
// eine Birne: an = farbig mit hellem Kern, aus = grau; funkeln über die Raumuhr
function mkBirne(x, y, i, an, bunt = true, r = 4) {
  const farbe = bunt ? MK_FARBEN[i % MK_FARBEN.length] : '#ffe7a3';
  const hell = an && (i + Math.floor(state.f / 4)) % 7 !== 0;
  circle(x, y, r, an ? (hell ? farbe : '#b39a5e') : '#6f7276', INK, 0.8);
  if (hell) circle(x - r * 0.3, y - r * 0.3, r * 0.4, '#fffbea', null);
}
// Lichterkette als durchhängendes Kabel zwischen zwei Punkten, Birnen in festen Abständen
function mkKette(x1, y1, x2, y2, durchhang, abstand, an, start = 0, bunt = true) {
  const n = Math.max(2, Math.round(Math.hypot(x2 - x1, y2 - y1) / abstand)), pts = [];
  ctx.strokeStyle = '#2f3a2c'; ctx.lineWidth = 1.2; ctx.beginPath();
  for (let k = 0; k <= n * 2; k++) {
    const t = k / (n * 2), x = lerp(x1, x2, t), y = lerp(y1, y2, t) + durchhang * 4 * t * (1 - t);
    k ? ctx.lineTo(x, y) : ctx.moveTo(x, y);
    if (k % 2 === 1) pts.push([x, y]);
  }
  ctx.stroke();
  pts.forEach(([x, y], i) => mkBirne(x, y + 2, start + i, an, bunt));
  return pts;
}

/* ---------- Lichterketten an allen Häusern und Bäumen in den Lücken ---------- */
const MK_DACH = [126, 106, 46, 56, 46];   // wie die Schneekappe in welt.js
function mkHausKetten(an, halo) {
  HOUSES.forEach((h, i) => {
    const y = h.y + (MK_DACH[i] ?? 46) + 14, x0 = h.x + 10, x1 = h.x + h.w - 10, stueck = 160;
    const n = Math.max(1, Math.round((x1 - x0) / stueck)), w = (x1 - x0) / n;
    for (let k = 0; k < n; k++) {
      if (halo) {
        for (let b = 1; b < 8; b += 2) { const t = b / 8, x = x0 + (k + t) * w, yy = y + 14 * 4 * t * (1 - t) + 2; glow(x, yy, 22, 'rgba(255,226,150,0.55)'); }
      } else mkKette(x0 + k * w, y, x0 + (k + 1) * w, y, 14, 20, an, i * 3 + k);
    }
  });
  if (typeof UG_LUECKEN === 'undefined' || !UG_LUECKEN) return;
  for (const [a, b] of UG_LUECKEN) {
    if (b - a <= 260) continue;
    const x = a + (b - a) * 0.25, cy = GROUND - 81;   // Krone von baum(x, 0.9) in uebergang.js
    for (let k = 0; k < 9; k++) {
      const wi = -2.4 + k * 0.6, bx = x + Math.cos(wi) * 22, by = cy + 14 - k * 3.4 + Math.sin(wi) * 6;
      if (halo) { if (k % 2 === 0) glow(bx, by, 14, 'rgba(255,226,150,0.45)'); }
      else mkBirne(bx, by, k, an, false, 2.6);
    }
  }
}
if (ADVENT.lichter) registerRunner({
  room: ADVENT.markt ? 'markt' : 'strasse',
  draw() { mkHausKetten(mkLichterAn(), false); },
  glow() { if (mkLichterAn()) mkHausKetten(true, true); },
  robot: { id: 'hauslichter', name: 'Lichterketten an den Häusern', bereich: 'Energie', aera: 'Advent', typ: 'Lichterkette mit Dämmerungsschalter und Zeitschaltuhr', color: '#ffe7a3',
    fakt: 'Ein Dämmerungsschalter misst mit einem Lichtsensor, wie hell es ist. Wird es dunkel, schaltet er den Strom ein. Eine Zeitschaltuhr schaltet zu einer festen Uhrzeit wieder aus. Das ist kein Roboter, aber dasselbe Prinzip im Kleinen: fühlen, entscheiden, handeln.',
    echt: 'Echt. Hier gehen die Ketten an, wenn es dunkel ist: morgens bis 8 Uhr und abends. Um 22 Uhr schaltet die Uhr sie aus.',
    note: 'Leuchten vom 1. Advent bis zum 6. Januar.',
    quelle: 'https://de.wikipedia.org/wiki/D%C3%A4mmerungsschalter',
    box: () => [-99999, -99999, 1, 1] },
});

/* ---------- Weihnachtsmarkt ---------- */
if (ADVENT.markt) {
  const MK = roomOf('markt'), MKX = rx(MK.c), MKY = ry(MK.r);
  const MK_ZU = () => typeof istZu === 'function' && istZu('markt');
  const GL = 16, CR = 384, BREIT = 240, TRESEN = 304;   // linke Kante der Buden, Höhe der Theke

  function mkBude(x0, titel, dach) {
    // Rückwand aus Brettern
    ctx.fillStyle = '#9a6a44'; ctx.fillRect(x0, 200, BREIT, 184);
    ctx.strokeStyle = 'rgba(42,39,35,0.3)'; ctx.lineWidth = 1;
    for (let x = x0 + 20; x < x0 + BREIT; x += 20) { ctx.beginPath(); ctx.moveTo(x, 200); ctx.lineTo(x, 384); ctx.stroke(); }
    ctx.strokeStyle = INK; ctx.lineWidth = 2; ctx.strokeRect(x0, 200, BREIT, 184);
    box(x0, 200, 8, 184, '#7a5236', 0, 1.5); box(x0 + BREIT - 8, 200, 8, 184, '#7a5236', 0, 1.5);
    // Dach mit Giebel
    ctx.beginPath(); ctx.moveTo(x0 - 16, 208); ctx.lineTo(x0 + BREIT / 2, 150); ctx.lineTo(x0 + BREIT + 16, 208); ctx.closePath(); paint(dach, INK, 2);
    ctx.beginPath(); ctx.moveTo(x0 + 20, 200); ctx.lineTo(x0 + BREIT / 2, 168); ctx.lineTo(x0 + BREIT - 20, 200); ctx.closePath(); paint('#b98656', INK, 1.5);
    box(x0 + 20, 208, BREIT - 40, 24, '#2a2723', 0, 1.5);
    text(titel, x0 + BREIT / 2, 225, 12, { family: '"IBM Plex Mono", monospace', weight: 500, align: 'center', color: '#f3efe4' });
  }
  function mkTheke(x0) {
    box(x0, TRESEN, BREIT, 80, '#b07a4e', 0, 2);
    ctx.strokeStyle = 'rgba(42,39,35,0.3)'; ctx.lineWidth = 1;
    for (let y = TRESEN + 20; y < 384; y += 20) { ctx.beginPath(); ctx.moveTo(x0, y); ctx.lineTo(x0 + BREIT, y); ctx.stroke(); }
    box(x0 - 4, TRESEN - 4, BREIT + 8, 8, '#7a5236', 1, 1.5);
  }
  function mkLaden(x0) {   // nachts: Klappe zu
    box(x0 + 8, 232, BREIT - 16, 76, '#8a5a3a', 0, 2);
    ctx.strokeStyle = 'rgba(42,39,35,0.35)'; ctx.lineWidth = 1;
    for (let y = 246; y < 308; y += 14) { ctx.beginPath(); ctx.moveTo(x0 + 8, y); ctx.lineTo(x0 + BREIT - 8, y); ctx.stroke(); }
  }
  // Lichterkette an der Traufe beider Buden
  function mkBudenLichter(x0, an, start) {
    mkKette(x0 - 12, 210, x0 + BREIT / 2, 156, 6, 18, an, start, false);
    mkKette(x0 + BREIT / 2, 156, x0 + BREIT + 12, 210, 6, 18, an, start + 4, false);
  }

  /* --- Weihnachtsbaum in der Mitte --- */
  const BAUM_X = 320;
  const mkBaumLichter = () => {
    const p = [];
    for (let r = 0; r < 4; r++) for (let k = 0; k < 4 + r * 2; k++) {
      const y = 150 + r * 52 + k * 5, halb = 14 + r * 13 + k * 1.2, t = (k + 0.5) / (4 + r * 2);
      p.push([BAUM_X - halb + 2 * halb * t, y + 8]);
    }
    return p;
  };
  function mkBaum(an) {
    box(BAUM_X - 8, 340, 16, 44, '#6b5a48', 0, 1.5);
    box(BAUM_X - 26, 362, 52, 22, '#7a5236', 2, 1.5);   // Kübel
    for (const [y, w, h] of [[130, 30, 60], [165, 50, 70], [205, 68, 80], [250, 86, 96]]) {
      ctx.beginPath(); ctx.moveTo(BAUM_X, y); ctx.lineTo(BAUM_X + w, y + h); ctx.lineTo(BAUM_X - w, y + h); ctx.closePath(); paint('#2f6b44', INK, 1.5);
    }
    // Stern
    ctx.beginPath();
    for (let k = 0; k < 10; k++) { const r = k % 2 ? 6 : 14, a = -Math.PI / 2 + k * Math.PI / 5; ctx.lineTo(BAUM_X + r * Math.cos(a), 124 + r * Math.sin(a)); }
    ctx.closePath(); paint(an ? '#ffd23f' : '#c9a845', INK, 1.5);
    withAlpha('marktbaum', () => mkBaumLichter().forEach(([x, y], i) => mkBirne(x, y, i, an, true, 3.2)));
  }

  /* --- Glühwein-Stand: Ausschankstation mit Waage, Roboterarm reicht die Tasse über die Theke --- */
  const GL_PLATZ = [100, 114, 128, 142], GL_S = { x: 186, y: 282 }, GL_RUHE = { x: 206, y: 248 };
  const glFuell = f => seg(f, 10, 26);
  function glHand(f) {
    const platz = { x: GL_PLATZ[0], y: 285 }, hoch = { x: 122, y: 250 }, ab = { x: 222, y: 285 }, vorn = { x: 236, y: 285 };
    if (f < 26) return GL_RUHE;
    if (f < 32) return mix(GL_RUHE, platz, ease(seg(f, 26, 32)));
    if (f < 36) return mix(platz, hoch, ease(seg(f, 32, 36)));
    if (f < 44) { const a = TAU * seg(f, 36, 44); return { x: 150 - 28 * Math.cos(a), y: 250 - 14 * Math.sin(a) }; }   // kleine Schaubewegung
    if (f < 50) return mix(hoch, ab, ease(seg(f, 44, 50)));
    if (f < 54) return mix(ab, vorn, ease(seg(f, 50, 54)));
    return mix(vorn, GL_RUHE, ease(seg(f, 54, 59)));
  }
  // Tasse: Ort, Füllstand und Sichtbarkeit
  function glTasse(f) {
    const kunde = { x: 236 + 12 * seg(f, 54, 57), y: 300 - 26 * seg(f, 54, 57) };
    if (f < 4) return { x: 66, y: 300, a: 0 };
    if (f < 10) { const t = ease(seg(f, 4, 10)); return { x: lerp(66, GL_PLATZ[0], t), y: 300 - 18 * Math.sin(Math.PI * t), a: 1 }; }
    if (f < 32) return { x: GL_PLATZ[0], y: 300, a: 1 };
    if (f < 54) { const h = glHand(f); return { x: h.x, y: h.y + 15, a: 1 }; }
    return { x: kunde.x, y: kunde.y, a: 1 - seg(f, 55, 58) };
  }
  function mkTasse(x, y, voll, a = 1) {
    if (a <= 0) return;
    ctx.save(); ctx.globalAlpha *= a;
    box(x - 5, y - 12, 10, 12, '#f3efe4', 1, 1.2);
    ctx.strokeStyle = INK; ctx.lineWidth = 1.2; ctx.beginPath(); ctx.arc(x + 6, y - 6, 3, -Math.PI / 2, Math.PI / 2); ctx.stroke();
    if (voll > 0) { ctx.fillStyle = '#7a1f2b'; ctx.fillRect(x - 4, y - 1 - 9 * voll, 8, 9 * voll); }
    ctx.restore();
  }
  function drawGluehwein(f, zu) {
    mkBude(GL, 'GLÜHWEIN · KINDERPUNSCH', '#4f5b3e');
    if (zu) { mkTheke(GL); mkLaden(GL); return; }
    const t = glTasse(f);
    // Mitarbeiterin hinter der Theke stellt die leere Tasse auf die Waage
    const greift = f < 12, hand = greift ? (f < 4 ? { x: 66, y: 296 } : { x: t.x, y: t.y - 8 }) : null;
    person({ x: 52, foot: 384, face: 1, shirt: '#3e6f9e', hat: '#d9342b', hand: hand || undefined });
    // Ausschankstation: warmer Behälter, vier Ventile, vier Plätze mit Waage und LED-Kranz
    withAlpha('gluehweinrobo', () => {
      box(92, 236, 58, 40, '#c9ccc8', 3, 2);
      text('70 °C', 121, 254, 10, { family: '"IBM Plex Mono", monospace', weight: 500, align: 'center', color: INK });
      const voll = glFuell(f), fuellt = f >= 10 && f < 26;
      GL_PLATZ.forEach((x, i) => {
        line(x, 276, x, 284, '#5d6064', 3);
      });
      if (fuellt) line(GL_PLATZ[0], 285, GL_PLATZ[0], 299 - 9 * voll, '#7a1f2b', 2.5);
      // Roboterarm
      const h = glHand(f), E = ik2(GL_S, h, 46, 44);
      box(GL_S.x - 11, 292, 22, 12, '#3b3d40', 2, 1.5); box(GL_S.x - 6, 280, 12, 14, '#e6e3da', 2, 1.5);
      limb(GL_S.x, GL_S.y, E.x, E.y, 9, '#e6e3da'); limb(E.x, E.y, h.x, h.y, 7, '#e6e3da');
      circle(GL_S.x, GL_S.y, 5, '#3b3d40'); circle(E.x, E.y, 4, '#3b3d40');
      const zu2 = f >= 32 && f < 54;
      line(h.x - (zu2 ? 6 : 8), h.y, h.x - (zu2 ? 6 : 8), h.y + 8, INK, 2.5); line(h.x + (zu2 ? 6 : 8), h.y, h.x + (zu2 ? 6 : 8), h.y + 8, INK, 2.5);
      // kleine Lichtshow am Arm, solange er die Tasse zeigt
      if (f >= 36 && f < 44) for (let k = 0; k < 3; k++) circle(GL_S.x - 4 + k * 4, 287, 1.6, MK_FARBEN[(k + f) % 8], null);
    });
    mkTheke(GL);
    // Waage mit Leuchtring unter jedem Platz
    withAlpha('gluehweinrobo', () => GL_PLATZ.forEach((x, i) => {
      const voll = glFuell(f), fuellt = f >= 10 && f < 26;
      const led = i === 0 ? (fuellt ? (f % 4 < 2 ? '#f0b429' : '#b38218') : voll >= 1 && f < 32 ? '#7fe08a' : '#4a4d50') : '#4a4d50';
      ctx.beginPath(); ctx.ellipse(x, 300, 8, 2.5, 0, 0, TAU); paint(led, INK, 1);
    }));
    // Becherstapel
    for (let k = 0; k < 3; k++) mkTasse(66, 300 - k * 4, 0);
    mkTasse(t.x, t.y, f < 10 ? 0 : glFuell(f), t.a);
    // Gast vor der Theke
    const gh = f >= 52 && f < 58 ? (f < 54 ? mix({ x: 252, y: 316 }, { x: 240, y: 296 }, seg(f, 52, 54)) : { x: t.x + 2, y: t.y - 6 }) : f >= 58 ? mix({ x: 250, y: 268 }, { x: 252, y: 316 }, seg(f, 58, 59)) : { x: 252, y: 316 };
    person({ x: 262, foot: 384, face: -1, shirt: '#5b3a6e', pants: '#2f3a4a', hat: '#e6e3da', hand: gh });
  }

  /* --- Crêpe-Stand: Teig auf drehender Platte, Leiste verteilt, Schieber legt ihn ab; der Mensch füllt und faltet --- */
  const CP = { x: 440, y: 274 }, CP_R = 34, TELLER = { x: 518, y: 300 };
  function crZustand(g) {
    // r: Größe des Teigs auf der Platte, b: Bräune, pos: wo der Crêpe liegt
    if (g < 30) return { r: 6 + 6 * seg(g, 4, 30), b: 0, auf: 'platte', giesst: g >= 4 };
    if (g < 110) return { r: lerp(12, CP_R - 2, ease(seg(g, 30, 110))), b: 0, auf: 'platte', leiste: true };
    if (g < 330) return { r: CP_R - 2, b: seg(g, 110, 330), auf: 'platte' };
    if (g < 380) return { r: CP_R - 2, b: 1, auf: 'rutscht', t: ease(seg(g, 330, 380)) };
    if (g < 430) return { r: CP_R - 2, b: 1, auf: 'teller', falt: seg(g, 395, 430) };
    if (g < 466) return { r: CP_R - 2, b: 1, auf: 'reichen', t: ease(seg(g, 430, 452)) };
    return { r: CP_R - 2, b: 1, auf: 'kind', a: 1 - seg(g, 468, 479) };
  }
  const crFarbe = b => `rgb(${Math.round(lerp(243, 214, b))},${Math.round(lerp(226, 160, b))},${Math.round(lerp(170, 84, b))})`;
  function mkCrepeFlach(x, y, r, b) {
    ctx.beginPath(); ctx.ellipse(x, y, r, r * 0.2, 0, 0, TAU); paint(crFarbe(b), INK, 1);
    if (b > 0.5) { ctx.fillStyle = 'rgba(120,70,30,0.35)'; for (let k = 0; k < 5; k++) { ctx.beginPath(); ctx.ellipse(x - r * 0.6 + k * r * 0.3, y + ((k % 2) - 0.5) * 2, 2.5, 1, 0, 0, TAU); ctx.fill(); } }
  }
  function mkCrepeGefaltet(x, y, a = 1) {
    if (a <= 0) return;
    ctx.save(); ctx.globalAlpha *= a;
    ctx.beginPath(); ctx.moveTo(x - 10, y - 18); ctx.lineTo(x + 10, y - 18); ctx.lineTo(x, y + 4); ctx.closePath(); paint(crFarbe(1), INK, 1.2);
    ctx.beginPath(); ctx.ellipse(x, y - 18, 10, 3, 0, 0, TAU); paint('#5b3524', INK, 1);
    ctx.restore();
  }
  function drawCrepe(g, f, zu) {
    mkBude(CR, 'CRÊPES', '#7a2e26');
    if (zu) { mkTheke(CR); mkLaden(CR); return; }
    const z = crZustand(g), dreh = g * 0.35;
    // Verkäufer hinter der Theke
    let vh;
    if (z.auf === 'teller') vh = { x: TELLER.x + 10 * Math.sin(g * 0.5), y: 294 };
    else if (z.auf === 'reichen') vh = mix({ x: TELLER.x, y: 290 }, { x: 512, y: 286 }, z.t);
    person({ x: 548, foot: 384, face: -1, shirt: '#f3efe4', pants: '#3b3d40', hat: '#d9342b', hand: vh });
    withAlpha('crepeautomat', () => {
      // Gehäuse wie ein Plattenspieler, vorne Knöpfe wie an einer Stereoanlage
      box(398, 278, 84, 26, '#e6e3da', 3, 2);
      for (const x of [410, 424, 438]) { circle(x, 291, 4.5, '#c9a845', INK, 1.2); line(x, 291, x + 3 * Math.cos(x), 291 + 3 * Math.sin(x), INK, 1); }
      box(452, 286, 24, 10, '#23384d', 1, 1.2);
      text(String(Math.max(0, Math.round(45 - 45 * g / 466))).padStart(2, '0'), 464, 294, 8, { family: '"IBM Plex Mono", monospace', weight: 500, align: 'center', color: '#7fe08a' });
      // heiße Platte, dreht sich (Marke läuft rundherum)
      ctx.beginPath(); ctx.ellipse(CP.x, CP.y, CP_R + 2, 7.5, 0, 0, TAU); paint('#3b3d40', INK, 1.5);
      if (z.auf === 'platte') mkCrepeFlach(CP.x, CP.y - 1, z.r, z.b);
      const mx = CP.x + Math.cos(dreh) * (CP_R - 4), my = CP.y + Math.sin(dreh) * 5.5;
      if (Math.sin(dreh) > -0.2) circle(mx, my, 1.8, '#8a8f94', null);
      // Teigarm mit Düse und Behälter
      box(484, 248, 8, 30, '#c9ccc8', 0, 1.5); box(478, 236, 20, 16, '#f3efe4', 2, 1.5);
      box(CP.x - 4, 242, 46, 6, '#c9ccc8', 1, 1.2); box(CP.x - 4, 248, 8, 7, '#5d6064', 1, 1.2);
      if (z.giesst) line(CP.x, 255, CP.x, CP.y - 2, crFarbe(0), 3);
      // Verteilleiste: senkt sich zum Verteilen auf die Platte, sonst hochgeklappt
      const w = z.leiste ? 0.02 : 0.9, gelenk = { x: 482, y: 266 };
      ctx.save(); ctx.translate(gelenk.x, gelenk.y); ctx.rotate(w); box(-44, -2, 44, 4, '#8a8f94', 1, 1.2); ctx.restore();
      circle(gelenk.x, gelenk.y, 3, '#3b3d40', INK, 1);
      // Schieber legt den fertigen Crêpe auf den Teller
      if (z.auf === 'rutscht') { const x = lerp(CP.x, TELLER.x, z.t); box(x - CP_R - 6, CP.y - 6, 4, 10, '#8a8f94', 1, 1); }
    });
    mkTheke(CR);
    ctx.beginPath(); ctx.ellipse(TELLER.x, TELLER.y, 20, 4, 0, 0, TAU); paint('#f3efe4', INK, 1.2);
    if (z.auf === 'rutscht') mkCrepeFlach(lerp(CP.x, TELLER.x, z.t), lerp(CP.y - 1, TELLER.y - 2, z.t), lerp(z.r, 20, z.t), 1);
    if (z.auf === 'teller') {
      if (z.falt < 0.5) { mkCrepeFlach(TELLER.x, TELLER.y - 2, 20, 1); if (g > 382) { ctx.fillStyle = '#5b3524'; ctx.fillRect(TELLER.x - 12, TELLER.y - 4, 24 * seg(g, 382, 395), 2); } }
      else mkCrepeGefaltet(TELLER.x, TELLER.y - 2);
    }
    if (z.auf === 'reichen') mkCrepeGefaltet(lerp(TELLER.x, 508, z.t), lerp(TELLER.y - 2, 296, z.t));
    // Kind vor der Theke schaut zu und bekommt den Crêpe
    // Schokoglas und Tellerstapel rechts
    box(574, 288, 14, 16, '#5b3524', 2, 1.2); box(573, 284, 16, 5, '#e6e3da', 1, 1);
    for (let k = 0; k < 4; k++) { ctx.beginPath(); ctx.ellipse(604, 302 - k * 3, 14, 3, 0, 0, TAU); paint('#f3efe4', INK, 1); }
    const kh = z.auf === 'reichen' ? mix({ x: 494, y: 336 }, { x: 507, y: 300 }, z.t) : z.auf === 'kind' ? { x: 500, y: 306 } : { x: 494, y: 336 };
    person({ x: 490, foot: 384, face: 1, shirt: '#f0b429', pants: '#3e6f9e', s: 0.72, hand: kh });
    if (z.auf === 'kind') mkCrepeGefaltet(501, 304, z.a);
  }

  function drawMarkt(f) {
    const zu = MK_ZU(), an = mkLichterAn(), g = zu ? 0 : state.g;
    // Kopfsteinpflaster
    ctx.fillStyle = '#a49d90'; ctx.fillRect(0, 384, RW, 24); line(0, 384, RW, 384, INK, 2);
    ctx.fillStyle = 'rgba(42,39,35,0.18)'; for (let x = 6; x < RW; x += 18) ctx.fillRect(x, 390 + (x % 36 ? 0 : 6), 10, 2);
    text('WEIHNACHTSMARKT', RW / 2, 70, 30, { family: '"Saira Condensed", sans-serif', weight: 700, align: 'center', color: 'rgba(42,39,35,0.15)' });
    mkBaum(an);
    drawGluehwein(f, zu);
    drawCrepe(g, f, zu);
    withAlpha('marktbaum', () => { mkBudenLichter(GL, an, 0); mkBudenLichter(CR, an, 3); });
  }
  function glowMarkt() {
    if (!mkLichterAn()) return;
    mkBaumLichter().forEach(([x, y], i) => { if (i % 2 === 0) glow(x, y, 18, 'rgba(255,226,150,0.5)'); });
    glow(BAUM_X, 124, 40, 'rgba(255,220,120,0.6)');
    if (!MK_ZU()) for (const x of [GL + BREIT / 2, CR + BREIT / 2]) glow(x, 270, 110, 'rgba(255,214,150,0.35)');
  }

  registerRoom({
    key: 'markt', name: 'Weihnachtsmarkt', level: 'Außengelände', hitOrder: ['gluehweinrobo', 'crepeautomat', 'marktbaum'], draw: drawMarkt, glow: glowMarkt,
    robots: [
      { id: 'gluehweinrobo', name: 'Glühwein-Roboter', bereich: 'Service', aera: 'seit 2023', typ: 'Ausschankstation mit Roboterarm', color: '#e6e3da',
        fakt: 'Vorbild ist der Stand des Oberlab, einer offenen Werkstatt aus dem Landkreis Miesbach. Seit 2023 schenkt dort auf den Weihnachtsmärkten in Gmund und Holzkirchen ein Roboter aus. Die leere Tasse steht auf einer Waage. Ein Ventil öffnet sich, und der Glühwein fließt, bis die Tasse voll ist. Ein Leuchtring zeigt den Füllstand. Dann holt der Roboter die Tasse und schiebt sie nach vorn, mit kleiner Lichtshow. Der Glühwein ist etwa 70 Grad heiß und zäh, deshalb brauchen die Pumpen besondere, lebensmittelechte Teile.',
        echt: 'Echt. Wie der Roboter dort genau aussieht und wer die leeren Tassen hinstellt, ist hier frei gezeichnet. Auch Bosch hat auf dem Stuttgarter Weihnachtsmarkt schon einen Roboter mit Weihnachtsmütze Glühwein und Punsch ausschenken lassen.',
        note: 'Waage, Ventil, Leuchtring, dann holt der Arm die Tasse.',
        quelle: 'https://wiki.oberlab.de/books/verschiedene-projekte/page/weihnachtsmarkte-gmund-holzkirchen',
        box: () => [MKX + 86, MKY + 220, 170, 90] },
      { id: 'crepeautomat', name: 'Crêpe-Roboter', bereich: 'Küche', aera: 'seit 2017', typ: 'Automat mit drehender Backplatte', color: '#e6e3da',
        fakt: 'Vorbild ist der Crêpe-Roboter des japanischen Erfinders Hirofumi Mori (Morirobo). Er sieht aus wie ein Plattenspieler: Der Teig läuft auf eine heiße Platte, die sich dreht, und eine Leiste verteilt ihn ganz dünn. Nach etwa 45 Sekunden schiebt die Maschine den fertigen Crêpe auf einen Teller.',
        echt: 'Echt, 2017 in den USA vorgeführt. Füllen und Einrollen hat dort noch der Erfinder selbst gemacht, so wie hier der Verkäufer. Die Anzeige zählt die 45 Sekunden herunter.',
        note: 'Gießen, verteilen, backen, abschieben. Den Rest macht der Mensch.',
        quelle: 'https://thespoon.tech/watch-this-robot-make-a-delicious-crepe/',
        box: () => [MKX + 396, MKY + 216, 104, 92] },
      { id: 'marktbaum', name: 'Weihnachtsbaum mit Lichterkette', bereich: 'Energie', aera: 'Advent', typ: 'Lichterkette mit Dämmerungsschalter und Zeitschaltuhr', color: '#2f6b44',
        fakt: 'Die Lichter am Baum, an den Buden und an allen Häusern hängen an einem Dämmerungsschalter. Sein Lichtsensor merkt, wenn es dunkel wird, und schaltet ein. Eine Zeitschaltuhr schaltet um 22 Uhr aus. Das ist kein Roboter, aber dasselbe Prinzip im Kleinen: fühlen, entscheiden, handeln.',
        echt: 'Echt als Technik. Hier leuchten die Ketten morgens bis 8 Uhr und abends. Nachts ist der Markt zu und alles aus.',
        note: 'Oben bei „Zeit“ auf Abend stellen, dann leuchtet alles.',
        quelle: 'https://de.wikipedia.org/wiki/D%C3%A4mmerungsschalter',
        box: () => [MKX + 230, MKY + 108, 180, 276] },
    ],
  });
  document.addEventListener('DOMContentLoaded', () => typeof KINDER !== 'undefined' && Object.assign(KINDER, {
    gluehweinrobo: 'Die Tasse steht auf einer Waage. Wenn sie voll ist, holt der Roboterarm sie und reicht sie über die Theke. Für Kinder gibt es Kinderpunsch ohne Alkohol.',
    crepeautomat: 'Dieser Automat dreht sich wie ein Plattenspieler und backt dabei einen ganz dünnen Pfannkuchen. Füllen und falten muss noch ein Mensch.',
    marktbaum: 'Die Lichter gehen von allein an, wenn es dunkel wird. Ein kleiner Lichtsensor merkt das.',
  }));
}
document.addEventListener('DOMContentLoaded', () => typeof KINDER !== 'undefined' && ADVENT.lichter && Object.assign(KINDER, {
  hauslichter: 'Im Advent hängen an allen Häusern Lichterketten. Sie gehen an, wenn es dunkel wird, und spät am Abend wieder aus.',
}));

/* ---------- Advent in anderen Räumen: Karten und Kindertexte (Zeichnung steckt in den Raumdateien) ----------
   Sendeturm: Mütze, Lichterketten · Kantine: Weihnachtsstrumpf · Wohnen: Socke mit Schleife ·
   Satelliten-Werkstatt: Mütze auf dem Würfelroboter · Abendhimmel: Weihnachten auf der Raumstation */
if (ADVENT.lichter) {
  const karte = (id, o) => { const r = ROBOTS.find(x => x.id === id); if (r) Object.assign(r, o); };
  karte('moderatorin', { note: 'Trägt im Advent eine Mütze. Die Meldungen bleiben trotzdem echt und geprüft.' });
  karte('kamerarobo', { note: 'Im Advent hängt eine Lichterkette am Stativ. Ins Bild kommt sie nicht, die Kamera schaut ja nach vorn.' });
  karte('saug', { note: 'Hat einen Weihnachtsstrumpf erwischt. Wo der herkommt, weiß in der Kantine niemand.' });
  karte('opa', { note: 'Weihnachtsgeschenk im Riesenkarton: eine einzelne rote Socke mit Schleife. Die zweite hat wohl der Saugroboter in der Kantine.' });
  const ab = ROBOTS.find(x => x.id === 'astrobee');
  if (ab) karte('astrobee', { note: 'Gleitet im Advent mit Mütze. Beim Abbremsen rutscht sie ein Stück weiter.',
    echt: ab.echt + ' Die Mütze ist ausgedacht. Dass sie beim Abbremsen weiterrutscht, ist aber echte Physik: Sie ist träge und will in Bewegung bleiben.' });
  // Karte der Raumstation (issflug): Advent-Satz steht direkt in himmel.js, das erst später lädt
  document.addEventListener('DOMContentLoaded', () => typeof KINDER !== 'undefined' && Object.assign(KINDER, {
    saug: 'Der Saugroboter hat einen Weihnachtsstrumpf erwischt. Socken und Kabel bleiben oft in seinen Bürsten hängen.',
    astrobee: 'Dieser Würfel fliegt auf der Raumstation herum. Hier übt er auf einem Luftkissen-Tisch, im Advent mit Mütze. Wenn er bremst, rutscht die Mütze weiter. Das nennt man Trägheit.',
    issflug: 'Der helle Punkt ist die Raumstation. Auch dort oben feiern die Astronautinnen und Astronauten Weihnachten und hängen Strümpfe auf.',
  }));
}
