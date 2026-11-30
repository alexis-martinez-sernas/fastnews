/* ============================================================
   FAST NEWS · Música propia, 100% libre de derechos
   ------------------------------------------------------------
   Las pistas NO son archivos de audio de nadie: se GENERAN en el
   dispositivo con la API de audio del navegador (Web Audio), a
   partir de las partituras escritas aquí para Fast News. Por eso:
   - No hay copyright de terceros (las composiciones son de la app).
   - No se descarga ningún MP3: no gasta datos ni el límite de
     Firebase/Cloudinary, y suena igual en todos los celulares.
   Uso:
     FNMusica.lista                 → [{id, nombre, estilo, bpm}]
     FNMusica.reproducir(id)        → empieza a sonar (en bucle)
     FNMusica.detener()             → silencio
     FNMusica.pausar() / reanudar() → congela y continúa donde iba
     FNMusica.reproducir(id, {desde, hasta}) → empieza en ese segundo (y repite esa zona)
     FNMusica.duracion(id) / energia(id) / posicion() → para el selector de inicio
     FNMusica.sonando()             → id que suena o null
     FNMusica.alCambiar(fn)         → avisa cuando empieza/para
   ============================================================ */
(function () {
  "use strict";

  /* ---------------- Teoría musical mínima ---------------- */
  const NOTAS = { C: 0, "C#": 1, D: 2, "D#": 3, E: 4, F: 5, "F#": 6, G: 7, "G#": 8, A: 9, "A#": 10, B: 11 };
  const frec = midi => 440 * Math.pow(2, (midi - 69) / 12);
  // "A3" → número MIDI
  const midiDe = n => { const m = /^([A-G]#?)(-?\d)$/.exec(n); return 12 * (Number(m[2]) + 1) + NOTAS[m[1]]; };
  // Acorde a partir de la raíz: "m" menor, "M" mayor, "m7", "M7", "sus"
  const FORMAS = { M: [0, 4, 7], m: [0, 3, 7], M7: [0, 4, 7, 11], m7: [0, 3, 7, 10], sus: [0, 5, 7], 7: [0, 4, 7, 10],
                  5: [0, 7, 12], m9: [0, 3, 7, 10, 14], M9: [0, 4, 7, 11, 14] };
  const acorde = (raiz, forma) => FORMAS[forma].map(i => midiDe(raiz) + i);

  /* ---------------- Las pistas (partituras) ----------------
     prog: acordes, uno por compás (16 pasos de semicorchea)
     bajo / bombo / caja / plato: patrones de 16 pasos ("x" suena)
     melodia: grados del acorde por paso (índice en el acorde, "." silencio)
  -------------------------------------------------------------- */
  const PISTAS = [
    { id: "lofi", nombre: "Amanecer en San Salvador", estilo: "Lo-fi tranquilo", bpm: 76, swing: .18,
      timbre: { pad: "triangle", lead: "sine", filtro: 1400 },
      prog: [["D3", "m7"], ["G3", "7"], ["C3", "M7"], ["A2", "m7"]],
      bombo: "x......x..x.....", caja: "....x.......x...", plato: "x.x.x.x.x.x.x.xx",
      bajo: "x.....x...x.....", melodia: "2...1.....3...0." },
    { id: "neon", nombre: "Ciudad Neón", estilo: "Synthwave", bpm: 100, swing: 0,
      timbre: { pad: "sawtooth", lead: "square", filtro: 2200 },
      prog: [["A2", "m"], ["F2", "M"], ["C3", "M"], ["G2", "M"]],
      bombo: "x...x...x...x...", caja: "....x.......x...", plato: "..x...x...x...x.",
      bajo: "x.x.x.x.x.x.x.x.", melodia: "0.1.2.1.0...2.3." },
    { id: "brisa", nombre: "Brisa del Pacífico", estilo: "Chill", bpm: 88, swing: .1,
      timbre: { pad: "sine", lead: "triangle", filtro: 1800 },
      prog: [["F3", "M7"], ["E3", "m7"], ["D3", "m7"], ["C3", "M7"]],
      bombo: "x.......x.......", caja: "....x.......x...", plato: "..x...x...x...x.",
      bajo: "x.......x...x...", melodia: "..2...1...3.2..." },
    { id: "urgente", nombre: "Última Hora", estilo: "Noticiero enérgico", bpm: 124, swing: 0,
      timbre: { pad: "sawtooth", lead: "sawtooth", filtro: 3000 },
      prog: [["E3", "m"], ["C3", "M"], ["D3", "M"], ["B2", "m"]],
      bombo: "x...x...x...x...", caja: "....x.......x..x", plato: "xxxxxxxxxxxxxxxx",
      bajo: "x.xx..x.x.xx..x.", melodia: "0.2.0.3.0.2.1..." },
    { id: "volcan", nombre: "Volcán de Izalco", estilo: "Épico", bpm: 70, swing: 0,
      timbre: { pad: "sawtooth", lead: "triangle", filtro: 1200 },
      prog: [["C3", "m"], ["G#2", "M"], ["D#3", "M"], ["A#2", "M"]],
      bombo: "x.....x.x.......", caja: "........x.......", plato: "x...x...x...x...",
      bajo: "x...............", melodia: "0.......2...1..." },
    { id: "cafe", nombre: "Café de la Montaña", estilo: "Tropical", bpm: 104, swing: .08,
      timbre: { pad: "triangle", lead: "square", filtro: 2600 },
      prog: [["G3", "M"], ["C3", "M"], ["D3", "7"], ["G3", "M"]],
      bombo: "x...x...x...x...", caja: "..x..x....x..x..", plato: "x.xxx.xxx.xxx.xx",
      bajo: "x..x..x.x..x..x.", melodia: "1.2.0...2.1.3..." },
    { id: "piano", nombre: "Piano de Medianoche", estilo: "Piano suave", bpm: 72, swing: .12,
      timbre: { pad: "sine", lead: "triangle", filtro: 1600 },
      prog: [["A2", "m7"], ["F2", "M7"], ["C3", "M9"], ["G2", "sus"]],
      bombo: "................", caja: "................", plato: "........x.......",
      bajo: "x.......x.......", melodia: "0.2.4.2.1.3.2..." },
    { id: "dembow", nombre: "Ritmo de Playa", estilo: "Urbano", bpm: 96, swing: 0,
      timbre: { pad: "triangle", lead: "square", filtro: 2400 },
      prog: [["A2", "m"], ["D3", "m"], ["G2", "M"], ["C3", "M"]],
      bombo: "x...x...x...x...", caja: "...x..x....x..x.", plato: "x.x.x.x.x.x.x.x.",
      bajo: "x..x..x.x..x..x.", melodia: "2..1..0.2..1..3." },
    { id: "cumbia", nombre: "Cumbia del Puerto", estilo: "Cumbia", bpm: 98, swing: 0,
      timbre: { pad: "triangle", lead: "triangle", filtro: 2800 },
      prog: [["C3", "M"], ["G2", "7"], ["G2", "7"], ["C3", "M"]],
      bombo: "x.......x.......", caja: "....x.......x...", plato: "xxx.xxx.xxx.xxx.",
      bajo: "x...x...x...x...", melodia: "0.1.2...2.1.0..." },
    { id: "pixel", nombre: "Pixel Aventura", estilo: "8 bits retro", bpm: 132, swing: 0,
      timbre: { pad: "square", lead: "square", filtro: 3400 },
      prog: [["C3", "M"], ["A2", "m"], ["F2", "M"], ["G2", "M"]],
      bombo: "x...x...x...x...", caja: "....x.......x...", plato: "x.x.x.x.x.x.x.x.",
      bajo: "x.x.x.x.x.x.x.x.", melodia: "0123210302132310" },
    { id: "jazz", nombre: "Jazz en el Centro", estilo: "Jazz", bpm: 84, swing: .3,
      timbre: { pad: "sine", lead: "triangle", filtro: 1900 },
      prog: [["D3", "m7"], ["G2", "7"], ["C3", "M7"], ["A2", "7"]],
      bombo: "x.........x.....", caja: "....x.......x...", plato: "x..xx..xx..xx..x",
      bajo: "x...x...x...x...", melodia: "3..2.1....0.2..." },
    { id: "nubes", nombre: "Entre Nubes", estilo: "Ambiente relajante", bpm: 60, swing: 0,
      timbre: { pad: "sine", lead: "sine", filtro: 900 },
      prog: [["E3", "M9"], ["C#3", "m9"], ["A2", "M9"], ["B2", "sus"]],
      bombo: "................", caja: "................", plato: "................",
      bajo: "x...............", melodia: "4.......2......." },
    { id: "trap", nombre: "Noche Urbana", estilo: "Trap", bpm: 70, swing: 0,
      timbre: { pad: "sawtooth", lead: "sine", filtro: 1300 },
      prog: [["C3", "m"], ["G#2", "M"], ["D#3", "M"], ["A#2", "M"]],
      bombo: "x......x..x.....", caja: "........x.......", plato: "xxxxxxxxxxxxxxxx",
      bajo: "x......x..x.....", melodia: "0...2...1...0..." },
    { id: "fiesta", nombre: "Fiesta Patronal", estilo: "Alegre", bpm: 118, swing: .06,
      timbre: { pad: "triangle", lead: "square", filtro: 3000 },
      prog: [["F2", "M"], ["C3", "M"], ["A#2", "M"], ["C3", "7"]],
      bombo: "x...x...x...x...", caja: "..x...x...x...x.", plato: "x.xxx.xxx.xxx.xx",
      bajo: "x.x...x.x.x...x.", melodia: "2.1.0.1.2.2.2..." },
    { id: "rock", nombre: "Carretera Libre", estilo: "Rock", bpm: 120, swing: 0,
      timbre: { pad: "sawtooth", lead: "sawtooth", filtro: 2600 },
      prog: [["E2", "5"], ["C3", "5"], ["G2", "5"], ["D3", "5"]],
      bombo: "x.x...x.x.x...x.", caja: "....x.......x...", plato: "x.x.x.x.x.x.x.x.",
      bajo: "xxxxxxxxxxxxxxxx", melodia: "0...1...2...1..." }
  ];

  /* ---------------- Estructura de cada canción ----------------
     Cada pista ya no es un bucle plano: tiene 32 compases con partes,
     como una canción real, para que elegir "desde dónde empieza" (estilo
     Instagram) suene distinto según el momento.
       0-3   intro   (acordes y bajo)
       4-11  verso   (todo)
       12-15 puente  (sin bombo ni caja)
       16-23 coro    (todo + melodía una octava arriba, doblada)
       24-27 verso 2
       28-31 final   (sin melodía)                                  */
  const COMPASES = 32;
  function seccion(compas) {
    const c = compas % COMPASES;
    if (c < 4) return "intro";
    if (c < 12) return "verso";
    if (c < 16) return "puente";
    if (c < 24) return "coro";
    if (c < 28) return "verso";
    return "final";
  }
  const ENERGIA = { intro: .35, verso: .68, puente: .45, coro: 1, final: .6 };
  const semiDe = p => 60 / p.bpm / 4;
  const duracionDe = p => COMPASES * 16 * semiDe(p);
  // "Forma de onda" para dibujar la canción (una barra por cada medio compás)
  function energia(id) {
    const p = PISTAS.find(x => x.id === id); if (!p) return [];
    const barras = [];
    for (let i = 0; i < COMPASES * 2; i++) {
      const e = ENERGIA[seccion(i >> 1)];
      const ruido = (Math.sin(i * 12.9898 + p.bpm) * 43758.5453) % 1;
      barras.push(Math.max(.12, Math.min(1, e * (.78 + Math.abs(ruido) * .35))));
    }
    return barras;
  }

  /* ---------------- Motor de audio ---------------- */
  let ctx = null, salida = null, ruido = null;
  let actual = null, temporizador = null, paso = 0, proximo = 0;
  const oyentes = new Set();
  const avisar = () => oyentes.forEach(fn => { try { fn(actual && actual.id); } catch (e) {} });

  function preparar() {
    if (ctx) return true;
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return false;
    ctx = new AC();
    // Compresor suave al final: volumen parejo y sin saturar el parlante del celular
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -16; comp.ratio.value = 4;
    salida = ctx.createGain(); salida.gain.value = 0;
    salida.connect(comp); comp.connect(ctx.destination);
    // Ruido blanco reutilizable (caja y platillo)
    ruido = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
    const d = ruido.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    return true;
  }

  // Una nota con envolvente (ataque/caída) y filtro
  function nota(t, f, dur, { tipo = "sine", vol = .2, ataque = .01, filtro = 4000 } = {}) {
    const o = ctx.createOscillator(), g = ctx.createGain(), lp = ctx.createBiquadFilter();
    o.type = tipo; o.frequency.value = f;
    lp.type = "lowpass"; lp.frequency.value = filtro;
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(vol, t + ataque);
    g.gain.exponentialRampToValueAtTime(.0008, t + dur);
    o.connect(lp); lp.connect(g); g.connect(salida);
    o.start(t); o.stop(t + dur + .05);
  }
  function bombo(t) {
    const o = ctx.createOscillator(), g = ctx.createGain();
    o.frequency.setValueAtTime(140, t); o.frequency.exponentialRampToValueAtTime(42, t + .14);
    g.gain.setValueAtTime(.55, t); g.gain.exponentialRampToValueAtTime(.001, t + .3);
    o.connect(g); g.connect(salida); o.start(t); o.stop(t + .32);
  }
  function golpeRuido(t, { dur, vol, desde }) {
    const s = ctx.createBufferSource(), hp = ctx.createBiquadFilter(), g = ctx.createGain();
    s.buffer = ruido; hp.type = "highpass"; hp.frequency.value = desde;
    g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(.001, t + dur);
    s.connect(hp); hp.connect(g); g.connect(salida); s.start(t); s.stop(t + dur + .02);
  }

  // Programa los sonidos de un paso (semicorchea) de la pista
  function tocarPaso(p, t, i) {
    const nCompas = Math.floor(i / 16), compas = nCompas % p.prog.length, k = i % 16;
    const parte = seccion(nCompas);
    const ac = acorde(...p.prog[compas]);
    const semi = semiDe(p);
    const conBateria = parte !== "intro" && parte !== "puente";
    if (k === 0) ac.forEach(m => nota(t, frec(m), semi * 15, { tipo: p.timbre.pad, vol: parte === "coro" ? .055 : .045, ataque: .25, filtro: p.timbre.filtro }));
    if (conBateria && p.bombo[k] === "x") bombo(t);
    if (conBateria && p.caja[k] === "x") golpeRuido(t, { dur: .16, vol: .22, desde: 1500 });
    if (parte !== "intro" && p.plato[k] === "x") golpeRuido(t, { dur: .04, vol: parte === "puente" ? .045 : .07, desde: 7000 });
    // Golpe de platillo al empezar el coro
    if (parte === "coro" && nCompas % COMPASES === 16 && k === 0) golpeRuido(t, { dur: .9, vol: .12, desde: 5000 });
    if (p.bajo[k] === "x" && (parte !== "puente" || k % 8 === 0)) nota(t, frec(ac[0] - 12), semi * 2.5, { tipo: "triangle", vol: .26, filtro: 600 });
    const g = p.melodia[k];
    if (parte !== "intro" && parte !== "final" && g !== "." && g !== undefined) {
      const m = ac[Number(g) % ac.length] + 12 + (Number(g) >= ac.length ? 12 : 0);
      nota(t, frec(m), semi * 3, { tipo: p.timbre.lead, vol: .09, filtro: p.timbre.filtro + 800 });
      if (parte === "coro") nota(t, frec(m + 12), semi * 3, { tipo: "sine", vol: .045, filtro: p.timbre.filtro + 1200 });
    }
  }

  // Programador con anticipación: siempre deja ~0,2 s de música agendada
  let pasoInicio = 0, pasoFin = Infinity, inicioReal = 0;
  function programar() {
    const p = actual;
    if (!p) return;
    const semi = semiDe(p);
    while (proximo < ctx.currentTime + .2) {
      if (paso >= pasoFin) paso = pasoInicio;            // zona elegida: vuelve a empezar
      const swing = (paso % 2) ? semi * p.swing : 0;
      tocarPaso(p, proximo + swing, paso);
      proximo += semi; paso++;
    }
  }

  // opciones: { desde: segundos, hasta: segundos } → suena desde ese punto (y repite esa zona)
  function reproducir(id, opciones = {}) {
    const p = PISTAS.find(x => x.id === id);
    if (!p || !preparar()) return false;
    if (ctx.state === "suspended") ctx.resume();
    detener(true);
    pausada = false;
    const semi = semiDe(p), total = COMPASES * 16;
    pasoInicio = Math.max(0, Math.min(total - 1, Math.round((Number(opciones.desde) || 0) / semi)));
    pasoFin = opciones.hasta ? Math.max(pasoInicio + 4, Math.round(Number(opciones.hasta) / semi)) : Infinity;
    actual = p; paso = pasoInicio; proximo = ctx.currentTime + .06; inicioReal = proximo;
    salida.gain.cancelScheduledValues(ctx.currentTime);
    salida.gain.setValueAtTime(0, ctx.currentTime);
    salida.gain.linearRampToValueAtTime(.9, ctx.currentTime + .4);   // entra suave
    temporizador = setInterval(programar, 50);
    programar();
    avisar();
    return true;
  }

  function detener(silencioso) {
    if (temporizador) { clearInterval(temporizador); temporizador = null; }
    if (ctx && salida) {
      salida.gain.cancelScheduledValues(ctx.currentTime);
      salida.gain.setValueAtTime(salida.gain.value, ctx.currentTime);
      salida.gain.linearRampToValueAtTime(0, ctx.currentTime + .25);   // sale suave
    }
    const habia = !!actual;
    actual = null;
    if (habia && !silencioso) avisar();
  }

  // Congela la música donde va (al mantener presionada una historia) y la sigue igual
  let pausada = false;
  function pausar() {
    if (!actual || !ctx || pausada) return;
    pausada = true;
    ctx.suspend().catch(() => {});
  }
  function reanudar() {
    if (!pausada || !ctx) return;
    pausada = false;
    if (actual) ctx.resume().catch(() => {});
  }

  // Si la app pasa a segundo plano, la música se detiene (no suena "fantasma")
  document.addEventListener("visibilitychange", () => { if (document.hidden) detener(); });

  window.FNMusica = {
    lista: PISTAS.map(({ id, nombre, estilo, bpm }) => ({ id, nombre, estilo, bpm })),
    nombre: id => (PISTAS.find(p => p.id === id) || {}).nombre || "",
    existe: id => PISTAS.some(p => p.id === id),
    reproducir, detener: () => { detener(false); if (pausada) { pausada = false; ctx && ctx.resume().catch(() => {}); } },
    pausar, reanudar, pausada: () => pausada,
    alternar: id => (actual && actual.id === id) ? (detener(false), false) : reproducir(id),
    sonando: () => actual && actual.id,
    alCambiar: fn => { oyentes.add(fn); return () => oyentes.delete(fn); },
    // Para elegir desde dónde empieza (estilo Instagram)
    duracion: id => { const p = PISTAS.find(x => x.id === id); return p ? duracionDe(p) : 0; },
    energia,
    posicion: () => actual && ctx ? (paso * semiDe(actual)) - Math.max(0, proximo - ctx.currentTime) : 0,
    seccion: (id, seg) => { const p = PISTAS.find(x => x.id === id); return p ? seccion(Math.floor(seg / (semiDe(p) * 16))) : "" }
  };
})();
