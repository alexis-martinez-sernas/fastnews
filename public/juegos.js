/* ============================================================
   FAST NEWS - JUEGOS INTERACTIVOS (v5)
   8 juegos sobre noticias y El Salvador (+ el Quiz), con:
   - v5: ¿Real o Falsa?, Serpiente Informativa y Sopa de Letras nuevos;
     sonidos sintetizados (con botón para silenciar), vibración, teclado en
     la computadora, panel "Mis récords", y arreglos en todos los juegos
   - Selector de dificultad (Fácil / Intermedio / Difícil) que cambia
     de verdad cómo se juega cada juego
   - Escenas 3D (Aventurero, Atrapa Noticias, Memoria) con fondos que
     reaccionan al dedo o a la inclinación del teléfono, y escenas 2D
     con vida propia (Trivia, Palabra Oculta)
   - Efectos especiales: partículas, confeti, sacudidas, paralaje,
     ciclo de día y noche, túnel en perspectiva
   - Récords guardados en el dispositivo por juego y dificultad
   - El Aventurero usa el AVE que elijas en Perfil → Diseño → Mascota
   Todo con Canvas 2D y CSS 3D: sin motores pesados, para que corra
   fluido en cualquier celular.
   ============================================================ */

// Orden pensado: primero lo más rápido de entender, al final lo más retador.
// c1/c2 = los dos colores de la portada y del brillo del fondo.
const JUEGOS = [
  {id:"quiz",      nombre:"Quiz de Noticias",      emoji:"🧠", desc:"Pon a prueba lo que has leído",             c1:"#A78BFA", c2:"#6D28D9"},
  {id:"fake",      nombre:"¿Real o Falsa?",        emoji:"🕵️", desc:"Desliza: ¿noticia real o fake news?",       c1:"#38BDF8", c2:"#0E7490", nuevo:true},
  {id:"trivia",    nombre:"Trivia Veloz",          emoji:"⚡", desc:"Responde contra el reloj",                  c1:"#FBBF54", c2:"#C2410C"},
  {id:"memoria",   nombre:"Memoria de Noticias",   emoji:"🃏", desc:"Encuentra todos los pares",                 c1:"#7BBDE8", c2:"#1D4ED8"},
  {id:"atrapa",    nombre:"Atrapa Noticias",       emoji:"📰", desc:"Atrapa buenas, esquiva falsas",             c1:"#F9A8D4", c2:"#BE185D"},
  {id:"serpiente", nombre:"Serpiente Informativa", emoji:"🐍", desc:"Come titulares y crece sin chocar",         c1:"#A3E635", c2:"#3F6212", nuevo:true},
  {id:"torogoz",   nombre:"El Aventurero",         emoji:"🐦", desc:"Salta, vuela y recolecta noticias",         c1:"#4ADE80", c2:"#047857"},
  {id:"sopa",      nombre:"Sopa de Letras",        emoji:"🔎", desc:"Encuentra palabras de El Salvador",         c1:"#FDBA74", c2:"#9A3412", nuevo:true},
  {id:"palabra",   nombre:"Palabra Oculta",        emoji:"🔤", desc:"Adivina la palabra escondida",              c1:"#C4B5FD", c2:"#5B21B6"}
];
const DIFS = {
  facil:   {n:"Fácil",      e:"😌"},
  medio:   {n:"Intermedio", e:"🙂"},
  dificil: {n:"Difícil",    e:"😈"}
};

/* ===== Récords (guardados en el dispositivo, por juego y dificultad) ===== */
function _recKey(id, dif){ return "fn_rec_" + id + "_" + dif; }
function getRecord(id, dif){ return parseInt(localStorage.getItem(_recKey(id, dif)) || "0"); }
function setRecordMax(id, dif, v){          // mejor = más puntos
  if(v > getRecord(id, dif)){ localStorage.setItem(_recKey(id, dif), v); return true; }
  return false;
}
function setRecordMin(id, dif, v){          // mejor = menos intentos
  const a = getRecord(id, dif);
  if(!a || v < a){ localStorage.setItem(_recKey(id, dif), v); return true; }
  return false;
}

/* ===== Confeti (efecto de victoria, reutilizado por todos los juegos) ===== */
function confetiJuego(){
  const cont = document.createElement("div");
  cont.className = "j-confeti";
  const colores = ["#3DDC97","#8B9AFF","#F0A56F","#FF6B8A","#7BBDE8","#F4C531"];
  for(let i = 0; i < 40; i++){
    const p = document.createElement("i");
    p.style.left = Math.random()*100 + "vw";
    p.style.background = colores[i % colores.length];
    p.style.animationDuration = (1.6 + Math.random()*1.6) + "s";
    p.style.animationDelay = (Math.random()*0.5) + "s";
    cont.appendChild(p);
  }
  document.body.appendChild(cont);
  setTimeout(() => cont.remove(), 3800);
}


/* ===== Sonidos sintetizados (sin archivos que descargar) y vibración ===== */
let _jAC = null;
function jSonidoOn(){ try{ return localStorage.getItem("fn_juegos_sonido") !== "0"; }catch(e){ return true; } }
function jSonido(tipo){
  if(!jSonidoOn()) return;
  try{
    _jAC = _jAC || new (window.AudioContext || window.webkitAudioContext)();
    if(_jAC.state === "suspended") _jAC.resume();
    const notas = {
      bien:[[660,.07],[990,.11]], mal:[[220,.13],[150,.18]], salto:[[520,.05],[740,.06]],
      moneda:[[988,.05],[1319,.1]], fin:[[523,.12],[392,.12],[262,.24]],
      record:[[523,.1],[659,.1],[784,.1],[1047,.28]], tic:[[880,.03]], click:[[520,.03]]
    }[tipo] || [[440,.05]];
    let t = _jAC.currentTime;
    notas.forEach(([f, d]) => {
      const o = _jAC.createOscillator(), g = _jAC.createGain();
      o.type = tipo === "mal" ? "sawtooth" : "triangle"; o.frequency.value = f;
      g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.16, t + 0.01); g.gain.exponentialRampToValueAtTime(0.0001, t + d);
      o.connect(g); g.connect(_jAC.destination); o.start(t); o.stop(t + d + 0.03); t += d * 0.9;
    });
  }catch(e){}
}
function jVibrar(ms){ try{ if(localStorage.getItem("fn_aj_vibrar") !== "0" && navigator.vibrate) navigator.vibrate(ms); }catch(e){} }
function jFinSonido(esRec){ jSonido(esRec ? "record" : "fin"); if(esRec) jVibrar([40, 60, 40]); }
// Teclado (computadora): cada juego registra sus teclas y se sueltan al cerrar
function jTeclas(abajo, arriba){
  if(window._jTecAbajo) document.removeEventListener("keydown", window._jTecAbajo);
  if(window._jTecArriba) document.removeEventListener("keyup", window._jTecArriba);
  const activo = () => { const m = document.getElementById("modalJuego"); return m && m.style.display === "flex"; };
  window._jTecAbajo = abajo ? (e => { if(activo() && !/INPUT|TEXTAREA/.test(e.target.tagName)) abajo(e); }) : null;
  window._jTecArriba = arriba ? (e => { if(activo()) arriba(e); }) : null;
  if(window._jTecAbajo) document.addEventListener("keydown", window._jTecAbajo);
  if(window._jTecArriba) document.addEventListener("keyup", window._jTecArriba);
}
// Botón de sonido en la cabecera del juego (junto a la ✕)
function jBotonSonido(){
  const box = document.querySelector("#modalJuego .juego-box > div");
  if(!box || document.getElementById("jSonidoBtn")) return;
  const b = document.createElement("button");
  b.id = "jSonidoBtn"; b.className = "icon-btn"; b.style.cssText = "width:38px;height:38px;margin-right:8px";
  const pinta = () => { b.textContent = jSonidoOn() ? "🔊" : "🔇"; b.setAttribute("aria-label", jSonidoOn() ? "Silenciar" : "Activar sonido"); };
  b.onclick = () => { try{ localStorage.setItem("fn_juegos_sonido", jSonidoOn() ? "0" : "1"); }catch(e){} pinta(); jSonido("click"); };
  pinta(); box.prepend(b);
}
// Estilos de los juegos nuevos (v5): viven aquí para no tocar index.html
function jEstilos(){
  if(document.getElementById("jEstilosV5")) return;
  const st = document.createElement("style"); st.id = "jEstilosV5";
  st.textContent = `
  .jc-nuevo{position:absolute;top:10px;right:10px;background:#fff;color:#111;font-size:10.5px;font-weight:900;padding:3px 8px;border-radius:99px;letter-spacing:.4px}
  .jc-recs{display:block;margin:12px auto 0;background:rgba(255,255,255,.08);border:1px solid rgba(255,255,255,.16);color:var(--text);
    border-radius:99px;padding:9px 16px;font-weight:700;font-size:13px;cursor:pointer}
  .jr-lista{display:flex;flex-direction:column;gap:8px}
  .jr-fila{display:flex;align-items:center;gap:12px;padding:12px 14px;border-radius:16px;background:var(--card);border:1px solid var(--line)}
  .jr-fila .jr-e{width:42px;height:42px;border-radius:12px;display:grid;place-items:center;font-size:22px;flex:none}
  .jr-fila b{display:block;font-size:14px}.jr-fila small{color:var(--muted);font-size:12px}
  .jr-vals{margin-left:auto;display:flex;gap:6px;flex:none}
  .jr-vals span{font-size:11px;font-weight:800;padding:4px 7px;border-radius:8px;background:var(--card-2);color:var(--muted)}
  .jr-vals span.si{color:#FFD86B}
  /* ¿Real o Falsa? */
  .fk-zona{position:relative;height:min(58vh,460px);margin:6px 0 12px;perspective:900px}
  .fk-carta{position:absolute;inset:0;border-radius:24px;padding:22px 20px;display:flex;flex-direction:column;justify-content:center;gap:12px;
    background:linear-gradient(160deg,#16253F,#0B1426);border:1px solid rgba(255,255,255,.14);box-shadow:0 24px 50px rgba(0,0,0,.55);
    touch-action:none;user-select:none;cursor:grab;transition:transform .35s cubic-bezier(.2,.8,.25,1),opacity .35s}
  .fk-carta.atras{transform:scale(.93) translateY(18px);opacity:.55;pointer-events:none}
  .fk-medio{font-size:12px;font-weight:800;letter-spacing:.6px;color:#7DD3FC;text-transform:uppercase}
  .fk-tit{font-size:21px;font-weight:800;line-height:1.3}
  .fk-sello{position:absolute;top:22px;font-size:22px;font-weight:900;padding:6px 12px;border:3px solid;border-radius:12px;opacity:0;transform:rotate(-12deg)}
  .fk-sello.real{right:20px;color:#3DDC97}.fk-sello.falsa{left:20px;color:#FF5C7A;transform:rotate(12deg)}
  .fk-expl{font-size:13.5px;color:#C9D4E8;line-height:1.45;background:rgba(255,255,255,.06);border-radius:12px;padding:10px 12px}
  .fk-botones{display:flex;gap:12px}
  .fk-botones button{flex:1;padding:15px;border-radius:16px;font-size:16px;font-weight:800;border:none;color:#fff;cursor:pointer}
  .fk-botones .no{background:linear-gradient(135deg,#BE123C,#FF5C7A)}.fk-botones .si{background:linear-gradient(135deg,#047857,#3DDC97)}
  .fk-barra{height:6px;border-radius:6px;background:rgba(255,255,255,.1);overflow:hidden;margin-bottom:10px}
  .fk-barra i{display:block;height:100%;background:linear-gradient(90deg,#38BDF8,#A78BFA);transition:width .1s linear}
  /* Sopa de letras */
  .sp-tablero{display:grid;gap:3px;touch-action:none;user-select:none;margin:4px auto 12px;width:min(100%,560px);aspect-ratio:1;align-self:center}
  .sp-celda{display:grid;place-items:center;border-radius:7px;background:var(--card);border:1px solid var(--line);font-weight:800;
    font-size:clamp(11px,3.4vw,19px);color:var(--text);transition:background .12s,transform .12s}
  .sp-celda.sel{background:#FDBA74;color:#3B1405;transform:scale(1.06)}
  .sp-celda.hecha{color:#fff}
  .sp-lista{display:flex;flex-wrap:wrap;gap:6px;justify-content:center}
  .sp-lista span{font-size:12.5px;font-weight:800;padding:6px 10px;border-radius:99px;background:var(--card-2);border:1px solid var(--line);color:var(--muted)}
  .sp-lista span.ok{text-decoration:line-through;color:#fff}
  /* Serpiente: cruceta táctil */
  .sn-cruz{display:grid;grid-template-columns:repeat(3,64px);grid-template-rows:repeat(2,52px);gap:8px;justify-content:center;margin-top:12px}
  .sn-cruz button{border-radius:14px;font-size:22px;background:var(--card);border:1px solid var(--line);color:var(--text);cursor:pointer}
  .sn-cruz button:active{transform:scale(.92);background:var(--card-2)}
  .j-pista-btn{background:rgba(255,255,255,.08);border:1px solid rgba(255,255,255,.18);color:var(--text);border-radius:99px;padding:7px 14px;font-weight:700;font-size:13px;cursor:pointer}
  .mem3-info{display:flex;gap:10px;align-items:center}
  `;
  document.head.appendChild(st);
}

/* ===== Ave elegida en Perfil → Diseño → Mascota (para el Aventurero) ===== */
function aveElegida(){
  const id = localStorage.getItem("fn_mascota_ave") || "torogoz";
  const nombre = (typeof AVES !== "undefined" && AVES[id]) ? AVES[id].n : "Torogoz";
  return {id, nombre};
}

/* ===== Carrusel 3D de juegos (portadas tipo "cover flow") ===== */
let _jcIdx = 0;
function nombreJuego(j){
  return j.id === "torogoz" ? "El " + aveElegida().nombre + " Aventurero" : j.nombre;
}
function abrirJuegos(){
  const cont = document.getElementById("juegosGrid");
  if(!cont) return;
  jEstilos();
  _jcIdx = 0;
  cont.innerHTML = `
    <div class="jc-escena">
      <div class="jc-luz" id="jcLuz"></div>
      <button class="jc-flecha izq" onclick="jcMover(-1)" aria-label="Anterior">‹</button>
      <button class="jc-flecha der" onclick="jcMover(1)" aria-label="Siguiente">›</button>
      <div class="jc-pista" id="jcPista">
        ${JUEGOS.map((j, i) => `
          <div class="jc-item" data-i="${i}" onclick="jcTocar(${i})">
            <div class="jc-portada" style="background:linear-gradient(150deg,${j.c1},${j.c2});position:relative">
              <span class="jc-emoji">${j.emoji}</span>${j.nuevo ? `<span class="jc-nuevo">NUEVO</span>` : ""}
            </div>
            <div class="jc-texto"><b>${nombreJuego(j)}</b><small>${j.desc}</small></div>
          </div>`).join("")}
      </div>
      <button class="jc-jugar" id="jcJugar" onclick="jcJugarActual()">▶ Jugar</button>
      <div class="jc-puntos" id="jcPuntos">
        ${JUEGOS.map((_, i) => `<span class="jc-punto ${i === 0 ? "on" : ""}"></span>`).join("")}
      </div>
      <button class="jc-recs" onclick="verRecords()">🏆 Mis récords</button>
    </div>`;
  jcPintar();
  jcGestos();
}
// Coloca cada portada en su lugar 3D según qué tan lejos está de la seleccionada
function jcPintar(){
  const pista = document.getElementById("jcPista");
  if(!pista) return;
  const items = [...pista.querySelectorAll(".jc-item")];
  items.forEach((el, i) => {
    const d = i - _jcIdx;                       // distancia a la portada activa
    const abs = Math.abs(d);
    const x = d * 128;                          // separación horizontal
    const z = -abs * 190;                       // las lejanas se van "al fondo"
    const rot = d === 0 ? 0 : (d > 0 ? -34 : 34);
    const esc = d === 0 ? 1 : 0.86 - Math.min(abs, 3)*0.04;
    el.style.transform = `translateX(${x}px) translateZ(${z}px) rotateY(${rot}deg) scale(${esc})`;
    el.style.opacity = abs > 2 ? 0 : (d === 0 ? 1 : 0.68);
    el.style.filter = d === 0 ? "none" : "brightness(.62)";
    el.style.zIndex = 50 - abs;
    el.style.pointerEvents = abs > 2 ? "none" : "auto";
    el.classList.toggle("activo", d === 0);
  });
  // El fondo y el botón toman los colores del juego seleccionado
  const j = JUEGOS[_jcIdx];
  const escena = document.querySelector(".jc-escena");
  if(escena){ escena.style.setProperty("--jc", j.c1); escena.style.setProperty("--jc2", j.c2); }
  document.querySelectorAll("#jcPuntos .jc-punto").forEach((p, i) => p.classList.toggle("on", i === _jcIdx));
}
function jcMover(d){
  _jcIdx = Math.max(0, Math.min(JUEGOS.length-1, _jcIdx + d));
  jcPintar();
}
// Tocar una portada de al lado la trae al centro; tocar la del centro, juega.
// Si se acaba de deslizar, se ignora el toque (si no, deslizar abriría un juego sin querer).
function jcTocar(i){
  if(Date.now() - (window._jcDeslizo || 0) < 350) return;
  if(i === _jcIdx) return jcJugarActual();
  _jcIdx = i; jcPintar();
}
function jcJugarActual(){ jugar(JUEGOS[_jcIdx].id); }
// Deslizar con el dedo (celular) y con la rueda del mouse (computadora)
function jcGestos(){
  const pista = document.getElementById("jcPista");
  if(!pista) return;
  let x0 = null;
  pista.addEventListener("pointerdown", e => { x0 = e.clientX; });
  pista.addEventListener("pointerup", e => {
    if(x0 === null) return;
    const dx = e.clientX - x0; x0 = null;
    if(Math.abs(dx) > 45){ window._jcDeslizo = Date.now(); jcMover(dx < 0 ? 1 : -1); }
  });
  pista.addEventListener("pointercancel", () => { x0 = null; });
  pista.tabIndex = 0;
  pista.addEventListener("keydown", e => {
    if(e.key === "ArrowRight"){ jcMover(1); e.preventDefault(); }
    if(e.key === "ArrowLeft"){ jcMover(-1); e.preventDefault(); }
    if(e.key === "Enter") jcJugarActual();
  });
  let rueda = 0;
  pista.addEventListener("wheel", e => {
    if(Date.now() - rueda < 420) return;
    rueda = Date.now();
    jcMover(e.deltaY > 0 || e.deltaX > 0 ? 1 : -1);
  }, {passive:true});
}

function jugar(id, dif){
  const modal = document.getElementById("modalJuego");
  const cont = document.getElementById("juegoCanvas");
  jEstilos();
  modal.style.display = "flex";
  modal.scrollTop = 0;
  cont.innerHTML = "";
  jTeclas(null);
  jBotonSonido();
  // Registro para el logro "Jugador" (probar los 5 minijuegos)
  try{
    const jg = JSON.parse(localStorage.getItem("fn_jugados") || "[]");
    if(id !== "quiz" && !jg.includes(id)){ jg.push(id); localStorage.setItem("fn_jugados", JSON.stringify(jg)); }
  }catch(e){}
  if(window._juegoLoop){ cancelAnimationFrame(window._juegoLoop); window._juegoLoop = null; }
  if(window._juegoTimer){ clearInterval(window._juegoTimer); window._juegoTimer = null; }
  if(id === "quiz") return juegoQuiz(cont);
  if(!dif) return elegirDificultad(cont, id);
  if(id === "torogoz")  juegoTorogoz(cont, dif);
  if(id === "memoria")  juegoMemoria(cont, dif);
  if(id === "trivia")   juegoTrivia(cont, dif);
  if(id === "atrapa")   juegoAtrapa(cont, dif);
  if(id === "palabra")  juegoPalabra(cont, dif);
  if(id === "fake")     juegoFake(cont, dif);
  if(id === "serpiente") juegoSerpiente(cont, dif);
  if(id === "sopa")     juegoSopa(cont, dif);
}
// Panel "Mis récords": todos los juegos y dificultades de un vistazo
function verRecords(){
  const modal = document.getElementById("modalJuego"), cont = document.getElementById("juegoCanvas");
  jEstilos(); modal.style.display = "flex"; jTeclas(null); jBotonSonido();
  const menos = ["memoria", "sopa"];   // en estos, mejor = menos intentos / segundos
  const unidad = id => id === "memoria" ? " int." : id === "sopa" ? " s" : "";
  cont.innerHTML = `<div class="juego-head"><b>🏆 Mis récords</b><span></span></div>
    <div class="jr-lista">${JUEGOS.filter(j => j.id !== "quiz").map(j => `
      <div class="jr-fila"><span class="jr-e" style="background:linear-gradient(150deg,${j.c1},${j.c2})">${j.emoji}</span>
        <div style="min-width:0"><b>${nombreJuego(j)}</b><small>${menos.includes(j.id) ? "Mejor = menos" : "Mejor = más"}</small></div>
        <div class="jr-vals">${Object.keys(DIFS).map(d => { const r = getRecord(j.id, d);
          return `<span class="${r ? "si" : ""}" title="${DIFS[d].n}">${DIFS[d].e} ${r ? r + unidad(j.id) : "—"}</span>`; }).join("")}</div>
      </div>`).join("")}</div>
    <p style="text-align:center;color:var(--muted);font-size:12px;margin-top:12px">Los récords se guardan en este dispositivo.</p>`;
}

/* Pantalla previa: elegir dificultad (con la portada del juego y sus récords) */
function elegirDificultad(cont, id){
  const j = JUEGOS.find(x => x.id === id);
  const rec = d => { const r = getRecord(id, d); return r ? (id === "memoria" ? "Récord: " + r + " intentos" : id === "sopa" ? "Récord: " + r + " s" : "Récord: " + r) : "Sin récord aún"; };
  cont.innerHTML = `
    <div class="dif-portada" style="background:linear-gradient(150deg,${j.c1},${j.c2})">
      <span class="jc-emoji" style="font-size:64px">${j.emoji}</span>
      <b>${nombreJuego(j)}</b>
      <small>${j.desc}</small>
    </div>
    <div class="dif-sel">
      <p>Elige la dificultad</p>
      <button class="dif-btn facil" onclick="jugar('${id}','facil')">${DIFS.facil.e} Fácil <small>· ${rec("facil")}</small></button>
      <button class="dif-btn medio" onclick="jugar('${id}','medio')">${DIFS.medio.e} Intermedio <small>· ${rec("medio")}</small></button>
      <button class="dif-btn dificil" onclick="jugar('${id}','dificil')">${DIFS.dificil.e} Difícil <small>· ${rec("dificil")}</small></button>
    </div>`;
}

/* ============ QUIZ DE NOTICIAS (embebido en el modal de juegos) ============ */
function juegoQuiz(cont){
  cont.innerHTML = `
    <div class="juego-head"><b>🧠 Quiz de Noticias</b></div>
    <div id="quizMenu" class="quiz-list"></div>
    <div id="quizPlay" style="display:none"></div>`;
  if(typeof cargarQuizMenu === "function") cargarQuizMenu();
}
function cerrarJuego(){
  const modal = document.getElementById("modalJuego");
  modal.style.display = "none";
  document.getElementById("juegoCanvas").innerHTML = "";  // detiene loops
  if(window._juegoLoop){ cancelAnimationFrame(window._juegoLoop); window._juegoLoop = null; }
  if(window._juegoTimer){ clearInterval(window._juegoTimer); window._juegoTimer = null; }
  if(window._juegoTilt && window._juegoTilt.parar){ window._juegoTilt.parar(); window._juegoTilt = null; }
  jTeclas(null);
}

/* ============================================================
   AYUDAS COMPARTIDAS POR LOS JUEGOS
   ============================================================ */

// Inclinación interactiva: el fondo del juego reacciona a dónde tocas la
// pantalla (o a cómo inclinas el teléfono, si el navegador lo permite sin
// pedir permiso, como en Android). Devuelve un objeto {x, y} entre -1 y 1
// que se va suavizando solo, para que el movimiento sea de cámara y no brusco.
function jTilt(el){
  const t = {x:0, y:0, _tx:0, _ty:0};
  const mover = (cx, cy) => {
    const r = el.getBoundingClientRect();
    t._tx = Math.max(-1, Math.min(1, ((cx - r.left)/r.width - 0.5)*2));
    t._ty = Math.max(-1, Math.min(1, ((cy - r.top)/r.height - 0.5)*2));
  };
  el.addEventListener("pointermove", e => mover(e.clientX, e.clientY), {passive:true});
  el.addEventListener("touchmove", e => { if(e.touches[0]) mover(e.touches[0].clientX, e.touches[0].clientY); }, {passive:true});
  // Giroscopio: solo donde no hace falta permiso explícito (Android). En iPhone
  // se necesita un permiso que solo se puede pedir con un toque, y no queremos
  // molestar con avisos: ahí el fondo reacciona al dedo, que es suficiente.
  if(window.DeviceOrientationEvent && typeof DeviceOrientationEvent.requestPermission !== "function"){
    const gyro = e => { if(e.gamma !== null && e.gamma !== undefined) t._tx = Math.max(-1, Math.min(1, e.gamma/28)); };
    window.addEventListener("deviceorientation", gyro, {passive:true});
    t.parar = () => window.removeEventListener("deviceorientation", gyro);
  }
  t.paso = () => { t.x += (t._tx - t.x)*0.06; t.y += (t._ty - t.y)*0.06; };
  // Al cerrar el juego se suelta el giroscopio (cerrarJuego lo llama)
  if(window._juegoTilt && window._juegoTilt.parar) window._juegoTilt.parar();
  window._juegoTilt = t;
  return t;
}

// Mezcla dos colores hex según k (0 = a, 1 = b). Para el ciclo día/noche.
function jMezcla(a, b, k){
  const n = h => [parseInt(h.slice(1,3),16), parseInt(h.slice(3,5),16), parseInt(h.slice(5,7),16)];
  const A = n(a), B = n(b), k2 = Math.max(0, Math.min(1, k));
  return `rgb(${Math.round(A[0]+(B[0]-A[0])*k2)},${Math.round(A[1]+(B[1]-A[1])*k2)},${Math.round(A[2]+(B[2]-A[2])*k2)})`;
}

// Rectángulo redondeado en canvas (algunos WebView viejos no traen roundRect)
function jRR(x, X, Y, w, h, r){
  x.beginPath();
  x.moveTo(X+r, Y); x.lineTo(X+w-r, Y); x.quadraticCurveTo(X+w, Y, X+w, Y+r);
  x.lineTo(X+w, Y+h-r); x.quadraticCurveTo(X+w, Y+h, X+w-r, Y+h);
  x.lineTo(X+r, Y+h); x.quadraticCurveTo(X, Y+h, X, Y+h-r);
  x.lineTo(X, Y+r); x.quadraticCurveTo(X, Y, X+r, Y); x.closePath();
}

// Pantalla de "fin del juego" dibujada en el lienzo: panel oscuro con el
// resultado, el récord y la invitación a reintentar. Igual en todos los juegos.
function jFinCanvas(x, W, H, titulo, lineas, esRec){
  x.save();
  x.setTransform(1, 0, 0, 1, 0, 0);
  x.fillStyle = "rgba(4,6,14,.72)"; x.fillRect(0, 0, W, H);
  const pw = 520, ph = 300 + lineas.length*44, px = (W-pw)/2, py = (H-ph)/2 - 40;
  x.fillStyle = "rgba(20,22,34,.96)"; jRR(x, px, py, pw, ph, 28); x.fill();
  x.strokeStyle = esRec ? "#FFD86B" : "rgba(255,255,255,.14)"; x.lineWidth = esRec ? 4 : 2; x.stroke();
  x.textAlign = "center";
  x.fillStyle = "#fff"; x.font = "bold 44px sans-serif"; x.fillText(titulo, W/2, py+82);
  let yy = py + 150;
  lineas.forEach(l => { x.fillStyle = l.c || "#D7DAE5"; x.font = (l.b ? "bold " : "") + (l.s || 30) + "px sans-serif"; x.fillText(l.t, W/2, yy); yy += 44; });
  if(esRec){ x.fillStyle = "#FFD86B"; x.font = "bold 34px sans-serif"; x.fillText("🏆 ¡Nuevo récord!", W/2, yy+8); }
  x.fillStyle = "rgba(255,255,255,.75)"; x.font = "24px sans-serif"; x.fillText("Toca para volver a jugar", W/2, py+ph-46);
  x.restore();
}

/* ============ JUEGO 1: EL AVENTURERO (3D con paralaje y fondo vivo) ============
   Capas de profundidad que se mueven a distinta velocidad, un suelo en
   perspectiva que viene hacia ti, ciclo de día y noche con sol, luna y
   estrellas, y la cámara se ladea según dónde tengas el dedo (o inclines el
   teléfono). El ave es la que elegiste en Diseño → Mascota, con su sombra.  */
function juegoTorogoz(cont, dif){
  dif = dif || "medio";
  const CFG = {
    facil:   {vel:4,   cactusCada:115, grav:0.72, doble:false},
    medio:   {vel:5,   cactusCada:85,  grav:0.8,  doble:false},
    dificil: {vel:6.4, cactusCada:62,  grav:0.86, doble:true}
  }[dif];
  const ave = aveElegida();
  const W = 720, H = 1080, suelo = 900, HOR = 660;    // HOR = línea del horizonte
  cont.innerHTML = `
    <div class="juego-head"><b>🐦 El ${ave.nombre} Aventurero · ${DIFS[dif].e}</b><span id="torPunt">📰 0</span></div>
    <canvas id="torCanvas" width="${W}" height="${H}" style="border-radius:18px;touch-action:none"></canvas>
    <div class="game-controls">
      <button class="gc-btn" id="torBtn" ontouchstart="event.preventDefault()" style="width:100%">⬆️ SALTAR</button>
    </div>
    <p style="text-align:center;color:var(--muted);font-size:12px;margin-top:8px">Toca SALTAR o la pantalla (o Espacio) · doble salto en el aire · el fondo sigue tu dedo</p>`;
  const cv = document.getElementById("torCanvas"), x = cv.getContext("2d");
  const tilt = jTilt(cv);
  let py = suelo - 140, vy = 0, salto = 0, punt = 0, vivo = true;
  let obst = [], items = [], parts = [], frame = 0, vel = CFG.vel, shake = 0, dist = 0;
  const bird = {x:150, w:64, h:52};
  const estrellas = []; for(let i = 0; i < 70; i++) estrellas.push({x:Math.random()*W, y:Math.random()*HOR*0.9, r:Math.random()*1.8+0.6, tw:Math.random()*100});
  // Capas de fondo, de la más lejana a la más cercana. s = qué tan rápido se
  // mueve respecto al suelo (lejos = lento). Cada una es una lista de siluetas.
  const capas = [
    {s:0.08, dia:"#9DBFD8", noche:"#1A2A4A", f:[{x:0,w:520,h:150},{x:420,w:600,h:190},{x:900,w:480,h:140}], pico:true},
    {s:0.16, dia:"#7FA88F", noche:"#16283A", f:[{x:80,w:340,h:210},{x:430,w:420,h:280},{x:820,w:300,h:180},{x:1180,w:380,h:230}], pico:true},
    {s:0.30, dia:"#5F8A72", noche:"#122234", f:[{x:0,w:300,h:90},{x:260,w:380,h:120},{x:620,w:300,h:80},{x:900,w:360,h:110}], redondo:true},
    {s:0.55, dia:"#3F7A57", noche:"#0E1C2A", f:[{x:40,w:120,h:48},{x:230,w:90,h:36},{x:400,w:140,h:54},{x:640,w:100,h:40},{x:820,w:130,h:50},{x:1040,w:110,h:42}], arbusto:true}
  ];
  const nubes = []; for(let i = 0; i < 5; i++) nubes.push({x:Math.random()*W, y:60+Math.random()*260, s:0.5+Math.random()*0.7, e:0.7+Math.random()*0.8});

  let aveImg = null, aveLista = false;
  try{
    if(typeof svgAve === "function"){
      const s = svgAve(ave.id).replace("<svg ", '<svg xmlns="http://www.w3.org/2000/svg" width="120" height="130" ');
      aveImg = new Image(); aveImg.onload = () => { aveLista = true; };
      aveImg.src = "data:image/svg+xml;charset=utf-8," + encodeURIComponent(s);
    }
  }catch(e){}

  function particulas(px, pyy, color, n, fuerza){
    for(let i = 0; i < n; i++) parts.push({x:px, y:pyy, vx:(Math.random()-0.5)*(fuerza||7), vy:-Math.random()*6-1, vida:28, c:color});
  }
  let terminado = false;
  function saltar(){
    // Arreglo: antes, en celular, tocar para reintentar no funcionaba (el toque
    // se cancelaba para que no hiciera zoom y el "click" nunca llegaba).
    if(terminado){ juegoTorogoz(cont, dif); return; }
    if(!vivo) return;
    if(salto < 2){ vy = salto === 0 ? -16 : -13; salto++; particulas(bird.x+20, py+40, "rgba(255,255,255,.9)", 6); jSonido("salto"); }
  }
  cv.addEventListener("touchstart", e => { e.preventDefault(); saltar(); });
  cv.addEventListener("mousedown", saltar);
  const btn = document.getElementById("torBtn");
  btn.addEventListener("touchstart", e => { e.preventDefault(); saltar(); });
  btn.addEventListener("mousedown", saltar);
  jTeclas(e => { if([" ", "ArrowUp", "w", "W", "Enter"].includes(e.key)){ e.preventDefault(); if(!e.repeat) saltar(); } });

  // Ciclo de día: 0 = amanecer, .25 = mediodía, .5 = atardecer, .75 = noche
  function cielo(t){
    const fases = [
      {k:0.00, top:"#F6A46B", bot:"#FFD9A8"},   // amanecer
      {k:0.25, top:"#3E8FD6", bot:"#BDE3F5"},   // día
      {k:0.50, top:"#8C3F86", bot:"#FF9A5C"},   // atardecer
      {k:0.75, top:"#070E28", bot:"#1B2A5A"},   // noche
      {k:1.00, top:"#F6A46B", bot:"#FFD9A8"}
    ];
    let i = 0; while(i < fases.length-2 && t > fases[i+1].k) i++;
    const a = fases[i], b = fases[i+1], k = (t - a.k)/(b.k - a.k);
    return {top:jMezcla(a.top, b.top, k), bot:jMezcla(a.bot, b.bot, k),
            noche: t > 0.6 ? Math.min(1, (t-0.6)/0.15) * (t < 0.92 ? 1 : (1-(t-0.92)/0.08)) : 0};
  }

  function loop(){
    if(!document.getElementById("torCanvas")) return;
    frame++; tilt.paso();
    const t = (frame % 4200) / 4200;              // un día completo cada ~70 s
    const c = cielo(t), noche = c.noche;
    const camX = tilt.x * 26, camY = tilt.y * 10;  // la cámara se ladea con el dedo
    x.save();
    if(shake > 0){ x.translate((Math.random()-0.5)*shake, (Math.random()-0.5)*shake); shake *= 0.85; }
    // Cielo
    const g = x.createLinearGradient(0, 0, 0, HOR); g.addColorStop(0, c.top); g.addColorStop(1, c.bot);
    x.fillStyle = g; x.fillRect(-30, -30, W+60, HOR+40);
    // Estrellas de noche
    if(noche > 0){
      estrellas.forEach(s => { x.globalAlpha = noche * (0.35 + 0.65*Math.abs(Math.sin((frame+s.tw)*0.04)));
        x.fillStyle = "#fff"; x.beginPath(); x.arc(s.x - camX*0.2, s.y - camY*0.2, s.r, 0, 7); x.fill(); });
      x.globalAlpha = 1;
    }
    // Sol y luna recorren un arco
    const ang = t * Math.PI * 2 - Math.PI/2;
    const sx = W/2 + Math.cos(ang)*330 - camX*0.3, sy = HOR - 60 + Math.sin(ang)*420;
    const mx = W/2 - Math.cos(ang)*330 - camX*0.3, my = HOR - 60 - Math.sin(ang)*420;
    if(sy < HOR+60){ const h = x.createRadialGradient(sx, sy, 8, sx, sy, 120); h.addColorStop(0, "rgba(255,236,150,.95)"); h.addColorStop(1, "rgba(255,236,150,0)");
      x.fillStyle = h; x.fillRect(sx-130, sy-130, 260, 260); x.fillStyle = "#FFE066"; x.beginPath(); x.arc(sx, sy, 40, 0, 7); x.fill(); }
    if(my < HOR+60){ x.fillStyle = "rgba(235,238,255,.92)"; x.beginPath(); x.arc(mx, my, 30, 0, 7); x.fill();
      x.fillStyle = c.top; x.beginPath(); x.arc(mx+12, my-8, 26, 0, 7); x.fill(); }
    // Nubes
    x.fillStyle = `rgba(255,255,255,${0.8 - noche*0.55})`;
    nubes.forEach(n => { n.x -= n.s*(vel/5); if(n.x < -120) n.x = W + 60;
      const nx = n.x - camX*0.35; x.beginPath(); x.ellipse(nx, n.y, 46*n.e, 20*n.e, 0, 0, 7); x.ellipse(nx+34*n.e, n.y+6, 32*n.e, 16*n.e, 0, 0, 7); x.ellipse(nx-28*n.e, n.y+8, 28*n.e, 14*n.e, 0, 0, 7); x.fill(); });
    // Capas de paralaje
    capas.forEach((cp, ci) => {
      const off = (dist * cp.s) % 1600, desplX = camX * (0.4 + ci*0.35);
      const color = jMezcla(cp.dia, cp.noche, noche);
      x.fillStyle = color;
      cp.f.forEach(f => {
        for(let rep = -1; rep <= 1; rep++){
          const bx = f.x - off + rep*1600 - desplX, base = HOR + 4 + ci*10;
          if(bx + f.w < -50 || bx > W+50) continue;
          x.beginPath();
          if(cp.redondo){ x.moveTo(bx, base); x.quadraticCurveTo(bx+f.w/2, base-f.h*2, bx+f.w, base); }
          else if(cp.arbusto){ x.ellipse(bx+f.w/2, base, f.w/2, f.h, 0, Math.PI, 0); }
          else { x.moveTo(bx, base); x.lineTo(bx+f.w/2, base-f.h); x.lineTo(bx+f.w, base); }
          x.closePath(); x.fill();
          if(cp.pico){ x.fillStyle = `rgba(255,255,255,${0.55 - noche*0.3})`; x.beginPath();
            x.moveTo(bx+f.w/2-20, base-f.h+30); x.lineTo(bx+f.w/2, base-f.h); x.lineTo(bx+f.w/2+20, base-f.h+30); x.closePath(); x.fill();
            x.fillStyle = color; }
        }
      });
    });
    // Suelo en perspectiva: franjas que vienen hacia ti + líneas que convergen
    const gs = x.createLinearGradient(0, HOR, 0, H); gs.addColorStop(0, jMezcla("#6FB86A", "#14311F", noche)); gs.addColorStop(1, jMezcla("#3F8A3F", "#0A1C12", noche));
    x.fillStyle = gs; x.fillRect(-30, HOR, W+60, H-HOR+30);
    // (Aquí había líneas de perspectiva y franjas moviéndose por el suelo.
    //  Se quitaron a pedido del usuario: mareaban. El suelo queda liso, con
    //  un borde de pasto para que siga notándose dónde pisa el ave.)
    x.fillStyle = jMezcla("#5CB85C", "#173A24", noche);
    for(let i = 0; i < W; i += 24){ x.beginPath(); x.moveTo(i, HOR+2); x.lineTo(i+8, HOR-10); x.lineTo(i+16, HOR+2); x.fill(); }
    // Física
    vy += CFG.grav; py += vy;
    if(py >= suelo){ py = suelo; vy = 0; salto = 0; }
    // Generación. Las noticias se reparten a tres alturas ALCANZABLES: bajas
    // (se agarran corriendo), medias (un salto) y altas (doble salto). Antes
    // se generaban hasta 420 px por encima del suelo y el salto máximo llega a
    // unos 265: muchas eran imposibles de agarrar.
    if(frame % CFG.cactusCada === 0){ obst.push({x:W+40, w:44}); if(CFG.doble && Math.random() < 0.35) obst.push({x:W+104, w:44}); }
    if(frame % 55 === 0){
      const nivel = Math.random();
      const alto = nivel < 0.4 ? 20 + Math.random()*40 : nivel < 0.8 ? 120 + Math.random()*70 : 220 + Math.random()*50;
      items.push({x:W+40, y:suelo-alto, f:Math.random()*6});
    }
    vel = CFG.vel + Math.floor(punt/5)*0.5;
    if(vivo) dist += vel;
    // (Las líneas de velocidad que cruzaban la pantalla al ir rápido se
    //  quitaron: mareaban al usuario.)
    // Cactus (vectoriales, con sombra)
    obst.forEach(o => { o.x -= vel;
      x.fillStyle = "rgba(0,0,0,.28)"; x.beginPath(); x.ellipse(o.x+22, suelo+56, 34, 9, 0, 0, 7); x.fill();
      x.fillStyle = jMezcla("#2E9B4F", "#1A4A2A", noche);
      jRR(x, o.x+12, suelo-30, 22, 86, 10); x.fill();
      jRR(x, o.x-4, suelo+4, 16, 34, 8); x.fill(); jRR(x, o.x-4, suelo+4, 30, 12, 6); x.fill();
      jRR(x, o.x+32, suelo-8, 16, 40, 8); x.fill(); jRR(x, o.x+22, suelo+12, 26, 12, 6); x.fill();
      x.fillStyle = "rgba(255,255,255,.25)"; jRR(x, o.x+16, suelo-24, 5, 70, 3); x.fill();
      // Choque: caja del ave (cuerpo, sin las puntas de las alas) contra la caja
      // del cactus tal como se dibuja (de suelo-30 a suelo+56). Un poco más
      // pequeñas que el dibujo, para que un roce mínimo no cuente.
      if(vivo && o.x+4 < bird.x+54 && o.x+40 > bird.x+10 && py+46 > suelo-22){
        vivo = false; shake = 24; particulas(bird.x+30, py, "#FF6B6B", 18, 12); jSonido("mal"); jVibrar(180); }
    });
    obst = obst.filter(o => o.x > -60);
    // Noticias flotando, con brillo
    items.forEach(o => { o.x -= vel; o.f += 0.08; const oy = o.y + Math.sin(o.f)*8;
      const gl = x.createRadialGradient(o.x+20, oy-14, 4, o.x+20, oy-14, 46); gl.addColorStop(0, "rgba(255,230,120,.55)"); gl.addColorStop(1, "rgba(255,230,120,0)");
      x.fillStyle = gl; x.fillRect(o.x-30, oy-64, 100, 100);
      x.font = "40px serif"; x.fillText("📰", o.x, oy);
      // Agarre: el emoji ocupa de (o.x, oy-36) a (o.x+40, oy+4). Se compara con
      // la caja del ave, y con 10 px de margen para que se sienta generoso.
      const ix1 = o.x - 10, ix2 = o.x + 50, iy1 = oy - 46, iy2 = oy + 14;
      const bx1 = bird.x + 6, bx2 = bird.x + 58, by1 = py - 52, by2 = py + 48;
      if(vivo && ix1 < bx2 && ix2 > bx1 && iy1 < by2 && iy2 > by1){ o.got = true; punt++;
        document.getElementById("torPunt").textContent = "📰 " + punt; particulas(o.x+20, oy-16, "#FFE066", 12); jSonido("moneda"); }
    });
    items = items.filter(o => o.x > -60 && !o.got);
    // Partículas
    parts.forEach(p => { p.x += p.vx; p.y += p.vy; p.vy += 0.25; p.vida--;
      x.globalAlpha = Math.max(0, p.vida/28); x.fillStyle = p.c; x.beginPath(); x.arc(p.x, p.y, 4, 0, 7); x.fill(); x.globalAlpha = 1; });
    parts = parts.filter(p => p.vida > 0);
    // Sombra del ave en el suelo (más pequeña y tenue cuanto más alto vuela)
    const alt = Math.min(1, (suelo - py) / 420);
    x.fillStyle = `rgba(0,0,0,${0.32*(1-alt)})`;
    x.beginPath(); x.ellipse(bird.x+32, suelo+58, 40*(1-alt*0.5), 10*(1-alt*0.5), 0, 0, 7); x.fill();
    // El ave. Se dibuja de modo que sus patas queden justo en la línea del
    // suelo (suelo+52) cuando py = suelo: el sprite va de py-56 a py+52.
    // Antes quedaba 24 px hundida en el pasto y las cajas de choque no
    // coincidían con lo que se veía.
    x.save(); x.translate(bird.x+30, py-2); x.rotate(Math.max(-0.3, Math.min(0.35, vy*0.03)));
    if(aveLista) x.drawImage(aveImg, -52, -54, 104, 108);
    else { x.font = "64px serif"; x.textAlign = "center"; x.fillText("🐦", 0, 26); x.textAlign = "left"; }
    x.restore();
    // Viñeta suave para dar profundidad
    const vg = x.createRadialGradient(W/2, H/2, H*0.35, W/2, H/2, H*0.85); vg.addColorStop(0, "rgba(0,0,0,0)"); vg.addColorStop(1, "rgba(0,0,0,.35)");
    x.fillStyle = vg; x.fillRect(-30, -30, W+60, H+60);
    x.restore();
    if(!vivo && shake < 1){
      const esRec = setRecordMax("torogoz", dif, punt);
      jFinCanvas(x, W, H, "¡Juego terminado!", [{t:"Noticias recogidas: " + punt, b:true, c:"#fff"}, {t:"Récord: " + getRecord("torogoz", dif), s:26}], esRec);
      if(esRec) confetiJuego();
      jFinSonido(esRec);
      setTimeout(() => { terminado = true; }, 350);   // pequeña pausa para no reiniciar sin querer
      return;
    }
    window._juegoLoop = requestAnimationFrame(loop);
  }
  loop();
}

/* ============ JUEGO 2: MEMORIA (cartas que giran en 3D de verdad) ============
   Cada carta tiene dorso y frente y gira sobre su eje con CSS 3D. El tablero
   entero se inclina siguiendo tu dedo y una luz lo recorre, como si lo
   tuvieras en la mano. Las parejas encontradas se elevan y brillan.          */
function juegoMemoria(cont, dif){
  dif = dif || "medio";
  const CFG = {
    facil:   {pares:6,  cols:3, verMs:900},
    medio:   {pares:8,  cols:4, verMs:750},
    dificil: {pares:10, cols:4, verMs:480}
  }[dif];
  const pool = ["⚽","🔬","🎭","💰","🏥","🌍","📚","🎮","🎵","🚀"];
  const usadas = pool.slice(0, CFG.pares);
  let cartas = [...usadas, ...usadas].sort(() => Math.random()-0.5);
  let volteadas = [], encontradas = [], bloqueo = false, intentos = 0, inicio = 0, seg = 0;
  cont.innerHTML = `
    <div class="juego-head"><b>🃏 Memoria · ${DIFS[dif].e}</b><span class="mem3-info"><span id="memT">⏱ 0 s</span><span id="memInt">Intentos: 0</span></span></div>
    <div class="mem3-escena" id="memEscena">
      <div class="mem3-luz"></div>
      <div class="mem3-tablero" id="memGrid" style="grid-template-columns:repeat(${CFG.cols},1fr)"></div>
    </div>
    <p style="text-align:center;color:var(--muted);font-size:12px;margin-top:10px">Mueve el dedo por el tablero: se inclina contigo</p>`;
  const grid = document.getElementById("memGrid"), escena = document.getElementById("memEscena");
  grid.innerHTML = cartas.map((c, i) => `
    <button class="mem3-carta" data-i="${i}" style="animation-delay:${i*40}ms" onclick="memClick(${i})" aria-label="Carta ${i+1}">
      <div class="mem3-int">
        <div class="mem3-cara mem3-dorso"><span>FN</span></div>
        <div class="mem3-cara mem3-frente">${c}</div>
      </div>
    </button>`).join("");
  // Inclinación del tablero y luz que sigue al dedo
  const inclinar = (cx, cy) => {
    const r = escena.getBoundingClientRect();
    const px = (cx - r.left)/r.width, py = (cy - r.top)/r.height;
    escena.style.setProperty("--rx", ((0.5 - py) * 14).toFixed(2) + "deg");
    escena.style.setProperty("--ry", ((px - 0.5) * 16).toFixed(2) + "deg");
    escena.style.setProperty("--mx", (px*100).toFixed(1) + "%");
    escena.style.setProperty("--my", (py*100).toFixed(1) + "%");
  };
  escena.addEventListener("pointermove", e => inclinar(e.clientX, e.clientY), {passive:true});
  escena.addEventListener("pointerleave", () => { escena.style.setProperty("--rx", "0deg"); escena.style.setProperty("--ry", "0deg"); });
  // Reloj (empieza al tocar la primera carta)
  window._juegoTimer = setInterval(() => {
    if(!inicio) return;
    const el = document.getElementById("memT"); if(!el){ clearInterval(window._juegoTimer); return; }
    seg = Math.floor((Date.now() - inicio) / 1000); el.textContent = "⏱ " + seg + " s";
  }, 500);
  // En Fácil se muestran todas las cartas un momento al empezar, para memorizar
  if(dif === "facil"){
    bloqueo = true;
    setTimeout(() => grid.querySelectorAll(".mem3-carta").forEach(b => b.classList.add("volteada")), 500);
    setTimeout(() => { grid.querySelectorAll(".mem3-carta").forEach(b => b.classList.remove("volteada")); bloqueo = false; }, 2300);
  }
  window.memClick = (i) => {
    if(bloqueo || volteadas.includes(i) || encontradas.includes(i)) return;
    if(!inicio) inicio = Date.now();
    const b = grid.querySelector(`[data-i="${i}"]`);
    b.classList.add("volteada"); volteadas.push(i); jSonido("click");
    if(volteadas.length === 2){
      intentos++; document.getElementById("memInt").textContent = "Intentos: " + intentos; bloqueo = true;
      const [a, c] = volteadas;
      if(cartas[a] === cartas[c]){
        encontradas.push(a, c); volteadas = []; bloqueo = false; jSonido("bien"); jVibrar(25);
        setTimeout(() => { grid.querySelector(`[data-i="${a}"]`).classList.add("lograda"); grid.querySelector(`[data-i="${c}"]`).classList.add("lograda"); }, 320);
        if(encontradas.length === cartas.length){
          clearInterval(window._juegoTimer);
          const esRec = setRecordMin("memoria", dif, intentos);
          confetiJuego(); jFinSonido(esRec);
          // Estrellas: 3 si casi no fallaste, 2 si fallaste algo, 1 si te costó
          const extra = intentos - CFG.pares, estrellas = extra <= Math.ceil(CFG.pares*0.4) ? 3 : extra <= CFG.pares ? 2 : 1;
          setTimeout(() => {
            escena.insertAdjacentHTML("afterend",
              `<div class="j-final">
                <b>🎉 ¡Ganaste en ${intentos} intentos!</b>
                <span style="font-size:30px;letter-spacing:4px">${"⭐".repeat(estrellas)}${"☆".repeat(3 - estrellas)}</span>
                <small>⏱ ${seg} segundos</small>${esRec ? "<small>🏆 ¡Nuevo récord!</small>" : `<small>Récord: ${getRecord("memoria", dif)} intentos</small>`}
                <button class="btn" onclick="jugar('memoria','${dif}')">Jugar otra vez</button>
              </div>`);
          }, 700);
        }
      } else { jSonido("mal"); setTimeout(() => {
        [a, c].forEach(k => { const el = grid.querySelector(`[data-i="${k}"]`); if(el) el.classList.remove("volteada"); });
        volteadas = []; bloqueo = false;
      }, CFG.verMs); }
    }
  };
}

/* ============ JUEGO 3: TRIVIA VELOZ (2D vivo: el fondo late con el reloj) ============
   El fondo va cambiando de color a medida que se acaba el tiempo y late más
   rápido cuando quedan pocos segundos. Anillo de cuenta atrás, tarjetas que
   entran deslizando, letras A/B/C y una llama de racha que crece.           */
function juegoTrivia(cont, dif){
  dif = dif || "medio";
  const CFG = {
    facil:   {tiempo:45, mult:1},
    medio:   {tiempo:30, mult:2},
    dificil: {tiempo:20, mult:3}
  }[dif];
  const preguntas = [
    {p:"¿Capital de El Salvador?", o:["San Salvador","San Miguel","Santa Ana"], c:0},
    {p:"¿Ave nacional de El Salvador?", o:["Águila","Torogoz","Colibrí"], c:1},
    {p:"¿Qué criptomoneda adoptó El Salvador como moneda legal en 2021?", o:["Ethereum","Bitcoin","Dogecoin"], c:1},
    {p:"¿Flor nacional?", o:["Rosa","Izote","Girasol"], c:1},
    {p:"¿Plato típico famoso?", o:["Pupusa","Taco","Arepa"], c:0},
    {p:"¿Volcán más alto del país?", o:["Izalco","Santa Ana","San Miguel"], c:1},
    {p:"¿En qué año fue la independencia de Centroamérica?", o:["1821","1900","1810"], c:0},
    {p:"¿Sitio maya Patrimonio de la Humanidad en El Salvador?", o:["Tikal","Joya de Cerén","Copán"], c:1},
    {p:"¿Cómo se le dice a El Salvador por ser pequeño?", o:["Pulgarcito de América","Gigante del Sur","Perla del Caribe"], c:0},
    {p:"¿Qué océano baña sus costas?", o:["Atlántico","Pacífico","Índico"], c:1},
    {p:"¿Árbol nacional?", o:["Bálsamo","Ceiba","Pino"], c:0},
    {p:"¿Nombre náhuat antiguo del territorio?", o:["Cuscatlán","Anáhuac","Tawantinsuyu"], c:0},
    {p:"¿Lago de origen volcánico muy turístico?", o:["Titicaca","Coatepeque","Atitlán"], c:1},
    {p:"¿Departamento más grande por extensión?", o:["Usulután","San Salvador","La Unión"], c:0},
    {p:"¿Cuántos departamentos tiene El Salvador?", o:["10","14","18"], c:1},
    {p:"¿Moneda oficial desde 2001?", o:["Colón","Dólar estadounidense","Quetzal"], c:1},
    {p:"¿Con qué países limita por tierra?", o:["Guatemala y Honduras","Nicaragua y Belice","México y Honduras"], c:0},
    {p:"¿Cuál es el río más largo del país?", o:["Río Lempa","Río Paz","Río Goascorán"], c:0},
    {p:"¿Bebida típica de maíz que se toma caliente?", o:["Atol de elote","Horchata","Kolashampan"], c:0},
    {p:"¿Ciudad conocida como 'la Perla de Oriente'?", o:["San Miguel","Santa Ana","Sonsonate"], c:0},
    {p:"¿Volcán que fue llamado 'Faro del Pacífico'?", o:["Izalco","Chaparrastique","Conchagua"], c:0},
    {p:"¿Playa famosa mundialmente por el surf?", o:["El Tunco","Copacabana","Cancún"], c:0},
    {p:"¿Ruta turística de pueblos del occidente?", o:["Ruta de las Flores","Ruta Maya Norte","Ruta del Sol"], c:0},
    {p:"¿Pueblo sepultado por ceniza volcánica, llamado 'Pompeya de América'?", o:["Joya de Cerén","Tazumal","San Andrés"], c:0},
    {p:"¿Qué significa 'fake news'?", o:["Noticias falsas","Noticias rápidas","Noticias viejas"], c:0},
    {p:"Antes de compartir una noticia, ¿qué conviene hacer?", o:["Verificar la fuente","Compartirla rápido","Cambiarle el título"], c:0},
    {p:"¿Qué es un 'titular'?", o:["El título de una noticia","El autor","La foto"], c:0},
    {p:"¿Quién escribe noticias de forma profesional?", o:["Periodista","Arquitecto","Bombero"], c:0},
    {p:"¿Qué es una 'fuente' en una noticia?", o:["De dónde sale la información","El tipo de letra","Una imagen"], c:0},
    {p:"¿Qué planeta es el más grande del sistema solar?", o:["Júpiter","Saturno","Tierra"], c:0},
    {p:"¿Cuántos continentes hay comúnmente?", o:["5","7","9"], c:1},
    {p:"¿Cuál es el océano más grande?", o:["Pacífico","Atlántico","Índico"], c:0},
    {p:"¿Gas que respiramos para vivir?", o:["Oxígeno","Helio","Nitrógeno"], c:0},
    {p:"¿Cada cuántos años hay Mundial de fútbol?", o:["2","4","5"], c:1},
    {p:"¿Cuántos jugadores tiene un equipo de fútbol en la cancha?", o:["9","11","12"], c:1},
    {p:"¿Qué instrumento mide la temperatura?", o:["Termómetro","Barómetro","Brújula"], c:0},
    {p:"¿Idioma oficial de El Salvador?", o:["Español","Náhuat","Inglés"], c:0},
    {p:"¿Lengua indígena que aún se habla en El Salvador?", o:["Náhuat","Quechua","Guaraní"], c:0},
    {p:"¿En qué continente está El Salvador?", o:["América","Europa","África"], c:0},
    {p:"¿Cuántos días tiene un año bisiesto?", o:["365","366","364"], c:1},
    {p:"¿Fruta que se usa en la horchata salvadoreña?", o:["Semilla de morro","Manzana","Uva"], c:0},
    {p:"¿Qué se celebra el 15 de septiembre?", o:["Independencia","Navidad","Día del Trabajo"], c:0},
    {p:"¿Departamento donde está el Puerto de La Libertad?", o:["La Libertad","La Paz","Ahuachapán"], c:0},
    {p:"¿Qué aparato usamos para leer noticias en Fast News?", o:["Celular o computadora","Radio de onda corta","Telégrafo"], c:0},
    {p:"¿Cuál de estos es un buen hábito digital?", o:["Usar contraseñas fuertes","Compartir tu contraseña","Usar '123456'"], c:0}
  ].sort(() => Math.random()-0.5);
  let idx = 0, punt = 0, tiempo = CFG.tiempo, racha = 0, aciertos = 0, respondidas = 0;
  const R = 44, CIRC = (2*Math.PI*R).toFixed(1);
  cont.innerHTML = `
    <div class="juego-head"><b>⚡ Trivia Veloz · ${DIFS[dif].e}</b><span id="trvPunt">0 pts</span></div>
    <div class="trv-escena" id="trvEscena" style="--urg:0;--lat:1.6s">
      <div class="trv-top">
        <div class="trv-anillo">
          <svg viewBox="0 0 100 100"><circle cx="50" cy="50" r="${R}" class="trv-pista"/><circle cx="50" cy="50" r="${R}" class="trv-avance" id="trvAvance" style="stroke-dasharray:${CIRC};stroke-dashoffset:0"/></svg>
          <b id="trvT">${CFG.tiempo}</b>
        </div>
        <div class="trv-racha" id="trvRacha"></div>
      </div>
      <div class="trv-tarjeta" id="trvTarjeta">
        <small id="trvNum">Pregunta 1</small>
        <div class="trv-preg" id="trvPreg"></div>
        <div class="trv-ops" id="trvOps"></div>
      </div>
    </div>`;
  let respondiendo = false;
  const escena = document.getElementById("trvEscena");
  function pinta(){
    if(idx >= preguntas.length){ idx = 0; preguntas.sort(() => Math.random()-0.5); }   // se acabaron: se vuelven a mezclar
    const q = preguntas[idx];
    const tj = document.getElementById("trvTarjeta");
    // Si ya se acabó el tiempo, la tarjeta muestra el resultado y no hay que repintar
    if(!tj || !document.getElementById("trvNum")) return;
    tj.classList.remove("entra"); void tj.offsetWidth; tj.classList.add("entra");
    document.getElementById("trvNum").textContent = "Pregunta " + (respondidas + 1);
    document.getElementById("trvPreg").textContent = q.p;
    document.getElementById("trvOps").innerHTML = q.o.map((o, i) =>
      `<button class="trv-op" data-i="${i}" style="animation-delay:${80+i*70}ms" onclick="trvResp(${i})"><span class="trv-letra">${"ABC"[i]}</span>${o}</button>`).join("");
    respondiendo = false;
  }
  window.trvResp = (i) => {
    if(respondiendo || tiempo <= 0) return;
    respondiendo = true; respondidas++;
    const q = preguntas[idx];
    document.querySelectorAll(".trv-op").forEach(b => {
      if(parseInt(b.dataset.i) === q.c) b.classList.add("good");
      else if(parseInt(b.dataset.i) === i) b.classList.add("bad");
      b.disabled = true;
    });
    if(q.c === i){
      racha++; aciertos++;
      const gan = 10*CFG.mult + (racha >= 3 ? 5*racha : 0);
      punt += gan;
      document.getElementById("trvPunt").textContent = punt + " pts";
      const tj = document.getElementById("trvTarjeta");
      tj.insertAdjacentHTML("beforeend", `<span class="trv-pop">+${gan}</span>`);
      setTimeout(() => { const p = tj.querySelector(".trv-pop"); if(p) p.remove(); }, 800);
      escena.classList.remove("acierto"); void escena.offsetWidth; escena.classList.add("acierto");
      jSonido("bien");
      // Cada 3 aciertos seguidos: +3 segundos de regalo
      if(racha % 3 === 0){ tiempo += 3; tj.insertAdjacentHTML("beforeend", `<span class="trv-pop" style="top:auto;bottom:14px">+3 s ⏱</span>`); const tt = document.getElementById("trvT"); if(tt) tt.textContent = tiempo; }
    } else { racha = 0; escena.classList.remove("fallo"); void escena.offsetWidth; escena.classList.add("fallo"); jSonido("mal"); jVibrar(90); }
    const rc = document.getElementById("trvRacha");
    rc.innerHTML = racha >= 2 ? `<span style="font-size:${18 + Math.min(racha,8)*3}px">🔥</span><b>x${racha}</b>` : "";
    setTimeout(() => { idx++; pinta(); }, 420);
  };
  window._juegoTimer = setInterval(() => {
    tiempo--;
    const t = document.getElementById("trvT");
    if(!t){ clearInterval(window._juegoTimer); return; }
    t.textContent = tiempo;
    const urg = Math.max(0, 1 - tiempo/CFG.tiempo);
    escena.style.setProperty("--urg", urg.toFixed(3));
    escena.style.setProperty("--lat", (1.6 - urg*1.2).toFixed(2) + "s");
    document.getElementById("trvAvance").style.strokeDashoffset = (CIRC * urg).toFixed(1);
    if(tiempo <= 5){ t.classList.add("critico"); if(tiempo > 0) jSonido("tic"); } else t.classList.remove("critico");
    if(tiempo <= 0){
      clearInterval(window._juegoTimer);
      const esRec = setRecordMax("trivia", dif, punt);
      if(esRec) confetiJuego();
      jFinSonido(esRec);
      document.getElementById("trvTarjeta").innerHTML = `
        <div class="j-final" style="margin:0">
          <b>⏱️ ¡Tiempo!</b>
          <span style="font-size:34px;font-weight:800;color:var(--accent)">${punt} pts</span>
          <small>${aciertos} de ${respondidas} correctas · ${esRec ? "🏆 ¡Nuevo récord!" : "Récord: " + getRecord("trivia", dif)}</small>
          <button class="btn" onclick="jugar('trivia','${dif}')">Jugar otra vez</button>
        </div>`;
    }
  }, 1000);
  // Teclado: 1/2/3 o A/B/C
  jTeclas(e => { const k = e.key.toLowerCase(); const i = {"1":0,"2":1,"3":2,"a":0,"b":1,"c":2}[k]; if(i !== undefined) trvResp(i); });
  pinta();
}

/* ============ JUEGO 4: ATRAPA NOTICIAS (túnel 3D en perspectiva) ============
   Las noticias salen desde el punto de fuga, al fondo, y van creciendo
   mientras se acercan a ti por una rejilla de neón en perspectiva. Las
   estrellas se estiran como en un salto a la velocidad de la luz y la cámara
   se ladea hacia donde muevas la canasta.                                    */
function juegoAtrapa(cont, dif){
  dif = dif || "medio";
  const CFG = {
    facil:   {vidas:5, velMin:3,   velMax:6,  malos:0.20, cada:46},
    medio:   {vidas:3, velMin:4,   velMax:8,  malos:0.30, cada:40},
    dificil: {vidas:2, velMin:5.5, velMax:11, malos:0.45, cada:30}
  }[dif];
  const W = 720, H = 1080, VPY = 300, FAR = 7, NEAR = 1;
  cont.innerHTML = `
    <div class="juego-head"><b>📰 Atrapa Noticias · ${DIFS[dif].e}</b><span id="atrPunt">0 ❤️${CFG.vidas}</span></div>
    <canvas id="atrCv" width="${W}" height="${H}" style="border-radius:18px;touch-action:none"></canvas>
    <div class="game-controls">
      <button class="gc-btn" id="atrIzq">⬅️</button>
      <button class="gc-btn" id="atrDer">➡️</button>
    </div>
    <p style="text-align:center;color:var(--muted);font-size:12px;margin-top:8px">Desliza o usa las flechas · atrapa 📰 y 💚 · esquiva 🚫 · racha = más puntos</p>`;
  const cv = document.getElementById("atrCv"), x = cv.getContext("2d");
  const tilt = jTilt(cv);
  let cesta = 0, punt = 0, vidas = CFG.vidas, cae = [], parts = [], frame = 0, mover = 0, combo = 0, flashRojo = 0, shake = 0, camX = 0;
  const estrellas = []; for(let i = 0; i < 90; i++) estrellas.push({wx:(Math.random()-0.5)*3, wy:(Math.random()-0.5)*3, d:Math.random()*FAR+0.5});
  // Proyección: wx en [-1,1] es el ancho del túnel; d = profundidad (FAR lejos, NEAR cerca)
  const proy = (wx, d) => ({x: W/2 + camX + wx*330/d, y: VPY + 640/d, s: 1/d});
  cv.addEventListener("touchmove", e => { e.preventDefault(); const r = cv.getBoundingClientRect(); cesta = (((e.touches[0].clientX - r.left)/r.width) - 0.5) * 2.2; }, {passive:false});
  cv.addEventListener("mousemove", e => { const r = cv.getBoundingClientRect(); cesta = (((e.clientX - r.left)/r.width) - 0.5) * 2.2; });
  // Arreglo: al tocar (sin deslizar) la canasta también va a ese lugar; y en celular se puede tocar para reintentar
  cv.addEventListener("touchstart", e => { e.preventDefault(); if(vidas <= 0){ if(listoReintento) juegoAtrapa(cont, dif); return; }
    const r = cv.getBoundingClientRect(); cesta = (((e.touches[0].clientX - r.left)/r.width) - 0.5) * 2.2; }, {passive:false});
  let listoReintento = false;
  const bI = document.getElementById("atrIzq"), bD = document.getElementById("atrDer");
  const release = () => mover = 0;
  bI.addEventListener("touchstart", e => { e.preventDefault(); mover = -1; }); bI.addEventListener("touchend", release);
  bD.addEventListener("touchstart", e => { e.preventDefault(); mover = 1; });  bD.addEventListener("touchend", release);
  bI.addEventListener("mousedown", () => mover = -1); bI.addEventListener("mouseup", release);
  bD.addEventListener("mousedown", () => mover = 1);  bD.addEventListener("mouseup", release);
  // Arreglo: si el dedo/mouse se sale del botón, la canasta ya no se queda moviéndose sola
  [bI, bD].forEach(b => { b.addEventListener("mouseleave", release); b.addEventListener("touchcancel", release); });
  jTeclas(e => { if(["ArrowLeft","a","A"].includes(e.key)){ mover = -1; e.preventDefault(); } if(["ArrowRight","d","D"].includes(e.key)){ mover = 1; e.preventDefault(); }
                 if(e.key === "Enter" && vidas <= 0 && listoReintento) juegoAtrapa(cont, dif); },
          e => { if(["ArrowLeft","ArrowRight","a","A","d","D"].includes(e.key)) mover = 0; });
  function chispas(px, pyy, color, n){ for(let i = 0; i < (n||10); i++) parts.push({x:px, y:pyy, vx:(Math.random()-0.5)*8, vy:-Math.random()*6-1, vida:26, c:color}); }
  function loop(){
    if(!document.getElementById("atrCv")) return;
    frame++; tilt.paso();
    cesta += mover*0.05; cesta = Math.max(-1, Math.min(1, cesta));
    camX += ((-cesta*36 + tilt.x*14) - camX) * 0.08;      // la cámara acompaña a la canasta
    x.save();
    if(shake > 0){ x.translate((Math.random()-0.5)*shake, (Math.random()-0.5)*shake); shake *= 0.85; }
    // Fondo del túnel
    const g = x.createRadialGradient(W/2 + camX, VPY, 20, W/2, VPY, H); g.addColorStop(0, "#2A1B5E"); g.addColorStop(0.45, "#0F1440"); g.addColorStop(1, "#05070F");
    x.fillStyle = g; x.fillRect(-30, -30, W+60, H+60);
    // Estrellas en salto hiperespacial: rayas que salen del punto de fuga
    estrellas.forEach(s => { const d0 = s.d; s.d -= 0.045 + combo*0.004; if(s.d < 0.4){ s.d = FAR; s.wx = (Math.random()-0.5)*3; s.wy = (Math.random()-0.5)*3; return; }
      const a = {x: W/2 + camX + s.wx*330/d0, y: VPY + s.wy*330/d0}, b = {x: W/2 + camX + s.wx*330/s.d, y: VPY + s.wy*330/s.d};
      x.strokeStyle = `rgba(200,220,255,${Math.min(1, (FAR-s.d)/FAR)*0.8})`; x.lineWidth = Math.max(1, 3/s.d); x.beginPath(); x.moveTo(a.x, a.y); x.lineTo(b.x, b.y); x.stroke(); });
    // Rejilla de neón en perspectiva
    const avance = (frame*0.03) % 1;
    x.lineWidth = 2;
    for(let k = 0; k < 10; k++){ const d = FAR - ((k + avance)/10)*(FAR-0.7); const p = proy(0, d);
      x.strokeStyle = `rgba(120,230,255,${0.08 + (1/d)*0.5})`; x.beginPath(); x.moveTo(-30, p.y); x.lineTo(W+30, p.y); x.stroke(); }
    for(let wx = -1.6; wx <= 1.61; wx += 0.4){ const a = proy(wx, FAR), b = proy(wx, 0.7);
      x.strokeStyle = "rgba(255,120,220,.22)"; x.beginPath(); x.moveTo(a.x, a.y); x.lineTo(b.x, b.y); x.stroke(); }
    // Bruma en el horizonte
    const hz = x.createRadialGradient(W/2 + camX, VPY, 4, W/2 + camX, VPY, 260); hz.addColorStop(0, "rgba(255,255,255,.35)"); hz.addColorStop(1, "rgba(255,255,255,0)");
    x.fillStyle = hz; x.fillRect(W/2 + camX - 270, VPY - 270, 540, 540);
    // Nuevos objetos al fondo del túnel
    // Cada vez más rápido según los puntos; a veces aparece un 💚 que da una vida
    if(frame % Math.max(16, CFG.cada - Math.floor(punt/60)*2) === 0){
      const r = Math.random(), vida = r < 0.035 && vidas < CFG.vidas + 2;
      cae.push({wx:(Math.random()-0.5)*1.9, d:FAR, malo:!vida && Math.random() < CFG.malos, vida, v:(CFG.velMin+Math.random()*(CFG.velMax-CFG.velMin))*0.017*(1 + Math.min(punt, 400)/800), giro:Math.random()*6});
    }
    cae.sort((a, b) => b.d - a.d);     // los lejanos se pintan primero
    cae.forEach(o => { o.d -= o.v; o.giro += 0.05;
      const p = proy(o.wx, o.d), tam = 130*p.s;
      x.fillStyle = `rgba(0,0,0,${0.35*p.s})`; x.beginPath(); x.ellipse(p.x, p.y+4, tam*0.42, tam*0.12, 0, 0, 7); x.fill();
      x.save(); x.translate(p.x, p.y - tam*0.45); x.rotate(Math.sin(o.giro)*0.12);
      const gl = x.createRadialGradient(0, 0, 2, 0, 0, tam*0.8);
      if(o.malo){ gl.addColorStop(0, "rgba(255,60,90,.45)"); gl.addColorStop(1, "rgba(255,60,90,0)"); }
      else { gl.addColorStop(0, "rgba(255,230,120,.45)"); gl.addColorStop(1, "rgba(255,230,120,0)"); }
      x.fillStyle = gl; x.fillRect(-tam, -tam, tam*2, tam*2);
      x.font = Math.max(10, Math.round(tam*0.7)) + "px serif"; x.textAlign = "center"; x.textBaseline = "middle"; x.fillText(o.vida ? "💚" : o.malo ? "🚫" : "📰", 0, 0);
      x.restore();
      if(!o.got && o.d <= 1.08 && o.d > 0.85 && Math.abs(o.wx - cesta) < 0.26){
        o.got = true;
        if(o.vida){ vidas++; chispas(p.x, p.y - 30, "#3DDC97", 16); jSonido("record"); }
        else if(o.malo){ vidas--; combo = 0; flashRojo = 14; shake = 18; jSonido("mal"); jVibrar(140); }
        else { combo++; punt += 5 + Math.min(combo, 10); chispas(p.x, p.y - 30, "#FFE066", 12); jSonido("moneda"); }
        document.getElementById("atrPunt").textContent = punt + (combo >= 3 ? " 🔥x" + combo : "") + " ❤️" + vidas;
      }
      if(o.d < 0.6 && !o.malo && !o.vida && !o.got){ o.got = true; combo = 0; }
    });
    cae = cae.filter(o => o.d > 0.5 && !o.got);
    x.textAlign = "left"; x.textBaseline = "alphabetic";
    // Canasta (vectorial, en el plano cercano, con brillo)
    const pc = proy(cesta, NEAR); const cw = 160, ch = 74;
    x.fillStyle = "rgba(0,0,0,.35)"; x.beginPath(); x.ellipse(pc.x, pc.y+20, cw*0.55, 14, 0, 0, 7); x.fill();
    const gc = x.createLinearGradient(pc.x-cw/2, pc.y-ch, pc.x+cw/2, pc.y); gc.addColorStop(0, "#F9A8D4"); gc.addColorStop(1, "#BE185D");
    x.fillStyle = gc; x.beginPath(); x.moveTo(pc.x-cw/2, pc.y-ch); x.lineTo(pc.x+cw/2, pc.y-ch); x.lineTo(pc.x+cw/2-22, pc.y); x.lineTo(pc.x-cw/2+22, pc.y); x.closePath(); x.fill();
    x.strokeStyle = "rgba(255,255,255,.55)"; x.lineWidth = 4; x.beginPath(); x.moveTo(pc.x-cw/2, pc.y-ch); x.lineTo(pc.x+cw/2, pc.y-ch); x.stroke();
    x.strokeStyle = "rgba(255,255,255,.18)"; x.lineWidth = 2; for(let i = 1; i < 5; i++){ x.beginPath(); x.moveTo(pc.x-cw/2 + i*cw/5, pc.y-ch); x.lineTo(pc.x-cw/2+22 + i*(cw-44)/5, pc.y); x.stroke(); }
    // Partículas
    parts.forEach(p => { p.x += p.vx; p.y += p.vy; p.vy += 0.3; p.vida--; x.globalAlpha = Math.max(0, p.vida/26); x.fillStyle = p.c; x.beginPath(); x.arc(p.x, p.y, 4, 0, 7); x.fill(); x.globalAlpha = 1; });
    parts = parts.filter(p => p.vida > 0);
    if(flashRojo > 0){ x.fillStyle = `rgba(255,60,80,${flashRojo/34})`; x.fillRect(-30, -30, W+60, H+60); flashRojo--; }
    x.restore();
    if(vidas <= 0){
      const esRec = setRecordMax("atrapa", dif, punt);
      jFinCanvas(x, W, H, "¡Fin del recorrido!", [{t:"Puntos: " + punt, b:true, c:"#fff"}, {t:"Récord: " + getRecord("atrapa", dif), s:26}], esRec);
      if(esRec) confetiJuego();
      jFinSonido(esRec);
      setTimeout(() => { listoReintento = true; }, 350);
      cv.onclick = () => { if(!listoReintento) return; cv.onclick = null; juegoAtrapa(cont, dif); };
      return;
    }
    window._juegoLoop = requestAnimationFrame(loop);
  }
  loop();
}

/* ============ JUEGO 5: PALABRA OCULTA (2D: pizarra de la redacción) ============
   Una pizarra verde con marco de madera y textura de tiza. Las letras que
   aciertas se escriben con tiza girando sobre su sitio; las que fallas
   levantan polvo y sacuden la pizarra. Las vidas son lápices que se van
   gastando.                                                                  */
function juegoPalabra(cont, dif){
  dif = dif || "medio";
  const POOLS = {
    facil: [
      {p:"IZOTE", pista:"Flor nacional"}, {p:"COLON", pista:"Antigua moneda salvadoreña"},
      {p:"PUPUSA", pista:"Plato típico salvadoreño"}, {p:"VOLCAN", pista:"El Salvador tiene muchos"},
      {p:"MAIZ", pista:"Grano base de la cocina"}, {p:"CAFE", pista:"Cultivo famoso del país"},
      {p:"PLAYA", pista:"El Tunco es una"}, {p:"NOTICIA", pista:"Lo que se publica en Fast News"},
      {p:"LAGO", pista:"Coatepeque es uno"}, {p:"ATOL", pista:"Bebida caliente de maíz"},
      {p:"RADIO", pista:"Medio que se escucha"}, {p:"FOTO", pista:"Imagen de una noticia"}
    ],
    medio: [
      {p:"TOROGOZ", pista:"Ave nacional de El Salvador"}, {p:"BALSAMO", pista:"Árbol nacional"},
      {p:"PACIFICO", pista:"Océano de sus costas"}, {p:"IZALCO", pista:"Volcán que fue 'faro' del Pacífico"},
      {p:"GUANACO", pista:"Apodo cariñoso del salvadoreño"}, {p:"MORAZAN", pista:"Departamento con nombre de prócer"},
      {p:"TITULAR", pista:"El título de una noticia"}, {p:"PERIODISTA", pista:"Profesional que investiga y escribe noticias"},
      {p:"HORCHATA", pista:"Bebida de semilla de morro"}, {p:"LEMPA", pista:"El río más largo del país"},
      {p:"FUENTE", pista:"De dónde viene la información"}, {p:"TAMALES", pista:"Se envuelven en hoja de plátano"}
    ],
    dificil: [
      {p:"CUSCATLAN", pista:"Nombre antiguo del territorio"}, {p:"COATEPEQUE", pista:"Lago en un cráter, muy turístico"},
      {p:"ILAMATEPEC", pista:"Nombre indígena del volcán de Santa Ana"}, {p:"SONSONATE", pista:"Departamento de la Ruta de las Flores"},
      {p:"CHALATENANGO", pista:"Departamento montañoso del norte"}, {p:"AHUACHAPAN", pista:"Departamento fronterizo con Guatemala"},
      {p:"DESINFORMACION", pista:"Lo contrario de estar bien informado"}, {p:"CHAPARRASTIQUE", pista:"Volcán de San Miguel"},
      {p:"VERIFICACION", pista:"Revisar que algo sea cierto"}, {p:"INDEPENDENCIA", pista:"Se celebra el 15 de septiembre"}
    ]
  };
  const VIDAS = {facil:8, medio:6, dificil:4}[dif];
  const pool = POOLS[dif];
  // No repetir la última palabra jugada
  let previa = ""; try{ previa = sessionStorage.getItem("fn_pal_ult") || ""; }catch(e){}
  const opciones = pool.filter(w => w.p !== previa);
  const sel = opciones[Math.floor(Math.random()*opciones.length)];
  try{ sessionStorage.setItem("fn_pal_ult", sel.p); }catch(e){}
  let rachaPal = 0; try{ rachaPal = parseInt(sessionStorage.getItem("fn_pal_racha_" + dif) || "0"); }catch(e){}
  let adivinadas = [], intentos = VIDAS, fin = false;
  if(dif === "facil") adivinadas.push(sel.p[0]);
  const letras = "ABCDEFGHIJKLMNÑOPQRSTUVWXYZ".split("");
  cont.innerHTML = `
    <div class="juego-head"><b>🔤 Palabra Oculta · ${DIFS[dif].e}</b><span id="palInt"></span></div>
    <div class="pal-pizarra" id="palPizarra">
      <div class="pal-pista">Pista: <em>${sel.pista}</em>${rachaPal ? ` · 🔥 Racha: ${rachaPal}` : ""}</div>
      <div class="pal-palabra" id="palPalabra"></div>
      <div class="pal-estado" id="palEstado"></div>
    </div>
    <div style="display:flex;justify-content:center;margin:-4px 0 10px"><button class="j-pista-btn" id="palAyuda" onclick="palAyuda()">💡 Revelar una letra (−1 ✏️)</button></div>
    <div class="pal-teclado" id="palTeclado"></div>`;
  const pizarra = document.getElementById("palPizarra");
  let ultima = null;
  function vidasHTML(){
    let s = "";
    for(let i = 0; i < VIDAS; i++) s += `<span class="pal-lapiz ${i < intentos ? "" : "gastado"}">✏️</span>`;
    return s;
  }
  function polvo(){
    for(let i = 0; i < 9; i++){
      const p = document.createElement("i"); p.className = "pal-polvo";
      p.style.left = (30 + Math.random()*40) + "%"; p.style.top = (40 + Math.random()*35) + "%";
      p.style.setProperty("--dx", ((Math.random()-0.5)*60) + "px"); p.style.animationDelay = (Math.random()*0.15) + "s";
      pizarra.appendChild(p); setTimeout(() => p.remove(), 900);
    }
  }
  function pinta(){
    document.getElementById("palPalabra").innerHTML = sel.p.split("").map((l, i) =>
      `<span class="pal-slot ${adivinadas.includes(l) ? "vista" : ""} ${l === ultima && adivinadas.includes(l) ? "nueva" : ""}" style="animation-delay:${i*60}ms"><b>${adivinadas.includes(l) ? l : ""}</b></span>`).join("");
    document.getElementById("palTeclado").innerHTML = letras.map(l => {
      const usada = adivinadas.includes(l), bien = usada && sel.p.includes(l);
      return `<button class="pal-k ${usada ? (bien ? "bien" : "mal") : ""}" ${usada || fin ? "disabled" : ""} onclick="palClick('${l}')">${l}</button>`; }).join("");
    document.getElementById("palInt").innerHTML = vidasHTML();
    const est = document.getElementById("palEstado");
    const ay = document.getElementById("palAyuda"); if(ay) ay.disabled = fin || intentos <= 1;
    if(sel.p.split("").every(l => adivinadas.includes(l))){
      fin = true; confetiJuego();
      rachaPal++; try{ sessionStorage.setItem("fn_pal_racha_" + dif, rachaPal); }catch(e){}
      const esRec = setRecordMax("palabra", dif, rachaPal); jFinSonido(esRec);
      est.innerHTML = `<span class="pal-ok">🎉 ¡Correcto! · 🔥 ${rachaPal} seguidas${esRec ? " · 🏆 récord" : ""}</span>`;
      setTimeout(() => { document.getElementById("palTeclado").innerHTML =
        `<div class="j-final"><b>¡Adivinaste ${sel.p}!</b><button class="btn" onclick="jugar('palabra','${dif}')">Otra palabra</button></div>`; }, 400);
    } else if(intentos <= 0){
      fin = true;
      document.getElementById("palPalabra").innerHTML = sel.p.split("").map((l, i) =>
        `<span class="pal-slot vista ${adivinadas.includes(l) ? "" : "faltaba"}" style="animation-delay:${i*50}ms"><b>${l}</b></span>`).join("");
      est.innerHTML = `<span class="pal-mal">Se acabaron los lápices</span>`;
      rachaPal = 0; try{ sessionStorage.setItem("fn_pal_racha_" + dif, 0); }catch(e){}
      jSonido("fin");
      setTimeout(() => { document.getElementById("palTeclado").innerHTML =
        `<div class="j-final"><b>Era: ${sel.p}</b><button class="btn" onclick="jugar('palabra','${dif}')">Reintentar</button></div>`; }, 500);
    }
  }
  window.palClick = (l) => {
    if(fin || adivinadas.includes(l)) return;
    adivinadas.push(l); ultima = l;
    if(!sel.p.includes(l)){
      intentos--; polvo(); jSonido("mal"); jVibrar(70);
      pizarra.classList.remove("j-shake"); void pizarra.offsetWidth; pizarra.classList.add("j-shake");
    } else jSonido("bien");
    pinta();
  };
  // Pista: revela una letra que falte, a cambio de un lápiz
  window.palAyuda = () => {
    if(fin || intentos <= 1) return;
    const faltan = sel.p.split("").filter(l => !adivinadas.includes(l));
    if(!faltan.length) return;
    const l = faltan[Math.floor(Math.random()*faltan.length)];
    intentos--; adivinadas.push(l); ultima = l; jSonido("moneda"); pinta();
  };
  // Teclado físico (computadora)
  jTeclas(e => { const k = e.key.toUpperCase(); if(/^[A-ZÑ]$/.test(k)) palClick(k); });
  pinta();
}

/* ============ JUEGO 6: ¿REAL O FALSA? (cartas que se deslizan) ============
   Aparece un titular con su "medio" de origen. Desliza a la derecha si es
   REAL o a la izquierda si es FALSO (o usa los botones / flechas). Después
   de cada respuesta se explica por qué: el juego enseña a detectar fake news. */
const FAKE_BANCO = [
  {t:"El Salvador adoptó el dólar estadounidense como moneda oficial en 2001", m:"Diario nacional", real:true, e:"Cierto: la Ley de Integración Monetaria entró en vigor en 2001."},
  {t:"En 2021 El Salvador fue el primer país en hacer del bitcoin una moneda de curso legal", m:"Agencia internacional", real:true, e:"Cierto: fue noticia en todo el mundo en septiembre de 2021."},
  {t:"Joya de Cerén es Patrimonio de la Humanidad de la UNESCO", m:"Ministerio de Cultura", real:true, e:"Cierto: la UNESCO la declaró Patrimonio en 1993. La llaman la 'Pompeya de América'."},
  {t:"El torogoz es el ave nacional de El Salvador", m:"Enciclopedia", real:true, e:"Cierto: es uno de los símbolos patrios."},
  {t:"El volcán de Santa Ana (Ilamatepec) es el más alto del país", m:"Servicio geológico", real:true, e:"Cierto: mide alrededor de 2,380 metros."},
  {t:"El río Lempa es el más largo de El Salvador", m:"Portal educativo", real:true, e:"Cierto: atraviesa el país y llega al Pacífico."},
  {t:"El Salvador está dividido en 14 departamentos", m:"Atlas escolar", real:true, e:"Cierto: desde San Salvador hasta La Unión, son 14."},
  {t:"La Luna no tiene luz propia: refleja la luz del Sol", m:"Revista de ciencia", real:true, e:"Cierto: lo que vemos es luz del Sol rebotando en su superficie."},
  {t:"Los pulpos tienen tres corazones", m:"Revista de ciencia", real:true, e:"Cierto: dos bombean sangre a las branquias y uno al resto del cuerpo."},
  {t:"Las abejas son clave para polinizar muchos cultivos que comemos", m:"Diario nacional", real:true, e:"Cierto: sin polinizadores bajarían muchas cosechas."},
  {t:"El agua hierve a menor temperatura en lo alto de una montaña", m:"Portal educativo", real:true, e:"Cierto: hay menos presión del aire, así que hierve antes de 100 °C."},
  {t:"Las vacunas pasan por pruebas clínicas antes de aprobarse", m:"Organización de salud", real:true, e:"Cierto: se prueban en varias fases antes de usarse en la población."},
  {t:"¡Comparte este mensaje y WhatsApp te regalará saldo gratis!", m:"Cadena de WhatsApp", real:false, e:"Falso: es una cadena engañosa. Las empresas no regalan saldo por reenviar mensajes."},
  {t:"Científicos confirman que comer pupusas a diario te hace crecer 10 cm", m:"Blog anónimo", real:false, e:"Falso: no existe tal estudio. Desconfía de 'científicos' sin nombre ni fuente."},
  {t:"La NASA anuncia que el Sol se apagará el próximo martes", m:"Página de memes", real:false, e:"Falso: al Sol le quedan miles de millones de años. Busca la fuente oficial."},
  {t:"Beber agua con limón cura todas las enfermedades", m:"Video viral", real:false, e:"Falso: ningún alimento cura 'todo'. Consulta fuentes de salud confiables."},
  {t:"La Gran Muralla China se ve a simple vista desde la Luna", m:"Cadena de Facebook", real:false, e:"Falso: es un mito. Desde la Luna no se distingue a simple vista."},
  {t:"Los humanos solo usamos el 10% del cerebro", m:"Video viral", real:false, e:"Falso: es un mito famoso. Usamos todo el cerebro, aunque no todo a la vez."},
  {t:"El internet se apagará en todo el mundo una semana para 'limpiarlo'", m:"Cadena de WhatsApp", real:false, e:"Falso: esto circula cada cierto tiempo y nunca pasa."},
  {t:"Los rayos nunca caen dos veces en el mismo lugar", m:"Dicho popular", real:false, e:"Falso: los edificios altos reciben rayos muchas veces al año."},
  {t:"Encuentran un torogoz que habla cinco idiomas", m:"Página de humor", real:false, e:"Falso: es una broma. Las páginas de humor no son medios de noticias."},
  {t:"Cargar el celular en el microondas lo carga 10 veces más rápido", m:"Video viral", real:false, e:"Falso y PELIGROSO: puede causar un incendio. Nunca lo intentes."},
  {t:"Un volcán salvadoreño fue declarado el más alto del mundo", m:"Sitio desconocido", real:false, e:"Falso: el volcán más alto de El Salvador mide unos 2,380 m; los más altos del mundo pasan de 6,000 m."},
  {t:"Dormir con el celular bajo la almohada da superpoderes", m:"Blog anónimo", real:false, e:"Falso: no da superpoderes, y es mejor dejarlo lejos para dormir bien."}
];
function juegoFake(cont, dif){
  dif = dif || "medio";
  const CFG = {facil:{seg:14, vidas:4, ver:2600, mult:1}, medio:{seg:9, vidas:3, ver:2000, mult:2}, dificil:{seg:5.5, vidas:2, ver:1600, mult:3}}[dif];
  const mazo = [...FAKE_BANCO].sort(() => Math.random()-0.5);
  let idx = 0, punt = 0, vidas = CFG.vidas, racha = 0, aciertos = 0, bloqueo = false, limite = 0, fin = false;
  cont.innerHTML = `
    <div class="juego-head"><b>🕵️ ¿Real o Falsa? · ${DIFS[dif].e}</b><span id="fkInfo"></span></div>
    <div class="fk-barra"><i id="fkBarra" style="width:100%"></i></div>
    <div class="fk-zona" id="fkZona"></div>
    <div class="fk-botones"><button class="no" onclick="fkResp(false)">👈 Falsa</button><button class="si" onclick="fkResp(true)">Real 👉</button></div>
    <p style="text-align:center;color:var(--muted);font-size:12px;margin-top:8px">Desliza la tarjeta o usa ← → · fíjate en el medio que la publica</p>`;
  const zona = document.getElementById("fkZona");
  const info = () => { const el = document.getElementById("fkInfo"); if(el) el.textContent = `${punt} pts · ${"❤️".repeat(Math.max(0, vidas))}${racha >= 2 ? " · 🔥" + racha : ""}`; };
  function carta(n, clase){
    const q = mazo[n]; if(!q) return "";
    return `<div class="fk-carta ${clase || ""}" data-n="${n}">
      <span class="fk-sello real">REAL</span><span class="fk-sello falsa">FALSA</span>
      <div class="fk-medio">📡 ${q.m}</div><div class="fk-tit">${q.t}</div><div class="fk-expl" style="display:none"></div></div>`;
  }
  function pinta(){
    if(!document.getElementById("fkZona")) return;
    if(idx >= mazo.length || vidas <= 0) return terminar();
    zona.innerHTML = carta(idx + 1, "atras") + carta(idx);
    const c = zona.querySelector(`.fk-carta[data-n="${idx}"]`);
    arrastre(c); limite = Date.now() + CFG.seg*1000; bloqueo = false; info();
  }
  function arrastre(c){
    let x0 = null, dx = 0;
    c.addEventListener("pointerdown", e => { if(bloqueo) return; x0 = e.clientX; c.setPointerCapture(e.pointerId); c.style.transition = "none"; });
    c.addEventListener("pointermove", e => { if(x0 === null) return; dx = e.clientX - x0;
      c.style.transform = `translateX(${dx}px) rotate(${dx/18}deg)`;
      c.querySelector(".fk-sello.real").style.opacity = Math.max(0, dx/120); c.querySelector(".fk-sello.falsa").style.opacity = Math.max(0, -dx/120); });
    const soltar = () => { if(x0 === null) return; x0 = null; c.style.transition = "";
      if(Math.abs(dx) > 90) fkResp(dx > 0); else { c.style.transform = ""; c.querySelectorAll(".fk-sello").forEach(s => s.style.opacity = 0); } dx = 0; };
    c.addEventListener("pointerup", soltar); c.addEventListener("pointercancel", soltar);
  }
  window.fkResp = (dijoReal) => {
    if(bloqueo || fin) return;
    bloqueo = true;
    const q = mazo[idx], c = zona.querySelector(`.fk-carta[data-n="${idx}"]`);
    const tiempoAgotado = dijoReal === null, ok = !tiempoAgotado && dijoReal === q.real;
    if(ok){ racha++; aciertos++; const g = 10*CFG.mult + (racha >= 3 ? 5*racha : 0); punt += g; jSonido("bien"); jVibrar(20); }
    else { racha = 0; vidas--; jSonido("mal"); jVibrar(120); }
    info();
    if(c){
      c.style.transform = ""; c.querySelectorAll(".fk-sello").forEach(s => s.style.opacity = 0);
      c.querySelector(q.real ? ".fk-sello.real" : ".fk-sello.falsa").style.opacity = 1;
      const ex = c.querySelector(".fk-expl"); ex.style.display = "";
      ex.innerHTML = `<b style="color:${ok ? "#3DDC97" : "#FF5C7A"}">${ok ? "✓ ¡Bien!" : tiempoAgotado ? "⏱ Se acabó el tiempo." : "✗ No era así."}</b> ${q.e}`;
    }
    setTimeout(() => {
      if(!c || !document.getElementById("fkZona")) return;
      c.style.transform = `translateX(${q.real ? 520 : -520}px) rotate(${q.real ? 24 : -24}deg)`; c.style.opacity = 0;
      setTimeout(() => { idx++; pinta(); }, 320);
    }, CFG.ver);
  };
  function terminar(){
    if(fin) return; fin = true; clearInterval(window._juegoTimer);
    const esRec = setRecordMax("fake", dif, punt);
    if(esRec) confetiJuego(); jFinSonido(esRec);
    zona.innerHTML = `<div class="j-final" style="margin:0;height:100%;justify-content:center">
      <b>${vidas > 0 ? "🎉 ¡Revisaste todo el mazo!" : "🕵️ Fin de la investigación"}</b>
      <span style="font-size:34px;font-weight:800;color:var(--accent)">${punt} pts</span>
      <small>${aciertos} de ${idx + (vidas > 0 ? 0 : 1)} correctas · ${esRec ? "🏆 ¡Nuevo récord!" : "Récord: " + getRecord("fake", dif)}</small>
      <small style="max-width:320px">Consejo: antes de compartir, revisa quién lo publica, la fecha y si otros medios serios lo dicen.</small>
      <button class="btn" onclick="jugar('fake','${dif}')">Jugar otra vez</button></div>`;
    document.querySelector(".fk-botones")?.remove();
  }
  window._juegoTimer = setInterval(() => {
    const b = document.getElementById("fkBarra"); if(!b){ clearInterval(window._juegoTimer); return; }
    if(bloqueo || fin) return;
    const resta = Math.max(0, limite - Date.now());
    b.style.width = (resta / (CFG.seg*1000) * 100) + "%";
    if(resta <= 0) fkResp(null);
  }, 100);
  jTeclas(e => { if(e.key === "ArrowRight"){ fkResp(true); e.preventDefault(); } if(e.key === "ArrowLeft"){ fkResp(false); e.preventDefault(); } });
  pinta();
}

/* ============ JUEGO 7: SERPIENTE INFORMATIVA (clásico renovado) ============
   Come 📰 para crecer. A veces aparece una ⭐ que vale más pero dura poco.
   Fácil: las paredes te pasan al otro lado. Difícil: más rápida y con
   obstáculos. Se controla deslizando, con la cruceta o con las flechas.     */
function juegoSerpiente(cont, dif){
  dif = dif || "medio";
  const CFG = {facil:{n:16, ms:165, muros:false, pasa:true}, medio:{n:18, ms:125, muros:false, pasa:false}, dificil:{n:20, ms:95, muros:true, pasa:false}}[dif];
  const W = 600, N = CFG.n, C = W / N;
  cont.innerHTML = `
    <div class="juego-head"><b>🐍 Serpiente · ${DIFS[dif].e}</b><span id="snPunt">📰 0</span></div>
    <canvas id="snCv" width="${W}" height="${W}" style="border-radius:18px;touch-action:none;max-height:calc(100dvh - 330px)"></canvas>
    <div class="sn-cruz">
      <span></span><button data-d="arriba" aria-label="Arriba">⬆️</button><span></span>
      <button data-d="izq" aria-label="Izquierda">⬅️</button><button data-d="abajo" aria-label="Abajo">⬇️</button><button data-d="der" aria-label="Derecha">➡️</button>
    </div>
    <p style="text-align:center;color:var(--muted);font-size:12px;margin-top:8px">Desliza, usa la cruceta o las flechas · ${CFG.pasa ? "las paredes te pasan al otro lado" : "¡no choques con las paredes!"}</p>`;
  const cv = document.getElementById("snCv"), x = cv.getContext("2d");
  const DIRS = {arriba:[0,-1], abajo:[0,1], izq:[-1,0], der:[1,0]};
  let cuerpo = [[4, Math.floor(N/2)], [3, Math.floor(N/2)], [2, Math.floor(N/2)]];
  let dir = DIRS.der, cola = [], comida = null, estrella = null, punt = 0, vivo = true, listo = false, acum = 0, ult = 0, ms = CFG.ms, frame = 0, parts = [];
  const muros = [];
  if(CFG.muros){ for(let i = 0; i < 6; i++){ muros.push([5, i + 3], [N - 6, N - 4 - i]); } }
  const libre = (p) => !cuerpo.some(c => c[0] === p[0] && c[1] === p[1]) && !muros.some(m => m[0] === p[0] && m[1] === p[1]);
  function lugar(){ for(let k = 0; k < 400; k++){ const p = [Math.floor(Math.random()*N), Math.floor(Math.random()*N)]; if(libre(p) && !(comida && p[0] === comida[0] && p[1] === comida[1])) return p; } return [0, 0]; }
  comida = lugar();
  function girar(nombre){
    if(!vivo){ if(listo) juegoSerpiente(cont, dif); return; }
    const d = DIRS[nombre]; if(!d) return;
    const ref = cola.length ? cola[cola.length - 1] : dir;
    if(d[0] === -ref[0] && d[1] === -ref[1]) return;     // no se puede dar la vuelta en U
    if(cola.length < 3) cola.push(d);
  }
  cont.querySelectorAll(".sn-cruz button").forEach(b => {
    b.addEventListener("touchstart", e => { e.preventDefault(); girar(b.dataset.d); }, {passive:false});
    b.addEventListener("mousedown", () => girar(b.dataset.d));
  });
  let t0 = null;
  cv.addEventListener("touchstart", e => { e.preventDefault(); t0 = [e.touches[0].clientX, e.touches[0].clientY]; if(!vivo && listo) juegoSerpiente(cont, dif); }, {passive:false});
  cv.addEventListener("touchmove", e => { e.preventDefault(); if(!t0) return;
    const dx = e.touches[0].clientX - t0[0], dy = e.touches[0].clientY - t0[1];
    if(Math.max(Math.abs(dx), Math.abs(dy)) > 24){ girar(Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? "der" : "izq") : (dy > 0 ? "abajo" : "arriba")); t0 = [e.touches[0].clientX, e.touches[0].clientY]; } }, {passive:false});
  cv.addEventListener("mousedown", () => { if(!vivo && listo) juegoSerpiente(cont, dif); });
  jTeclas(e => { const m = {ArrowUp:"arriba", w:"arriba", W:"arriba", ArrowDown:"abajo", s:"abajo", S:"abajo", ArrowLeft:"izq", a:"izq", A:"izq", ArrowRight:"der", d:"der", D:"der"}[e.key];
    if(m){ e.preventDefault(); girar(m); } if(e.key === "Enter" && !vivo && listo) juegoSerpiente(cont, dif); });
  function paso(){
    if(cola.length) dir = cola.shift();
    let cab = [cuerpo[0][0] + dir[0], cuerpo[0][1] + dir[1]];
    if(CFG.pasa){ cab = [(cab[0] + N) % N, (cab[1] + N) % N]; }
    const choca = cab[0] < 0 || cab[1] < 0 || cab[0] >= N || cab[1] >= N || !libre(cab) && !(cab[0] === cuerpo[cuerpo.length-1][0] && cab[1] === cuerpo[cuerpo.length-1][1]);
    if(choca){ vivo = false; jSonido("mal"); jVibrar(200); return; }
    cuerpo.unshift(cab);
    if(cab[0] === comida[0] && cab[1] === comida[1]){
      punt++; jSonido("moneda"); chispas(cab, "#FFE066"); comida = lugar();
      if(punt % 5 === 0) ms = Math.max(55, ms - 8);           // cada 5, un poco más rápida
      if(!estrella && Math.random() < 0.28) estrella = {p: lugar(), hasta: Date.now() + 5500};
    } else if(estrella && cab[0] === estrella.p[0] && cab[1] === estrella.p[1]){
      punt += 5; jSonido("record"); chispas(cab, "#FDE68A"); estrella = null;
    } else cuerpo.pop();
    const el = document.getElementById("snPunt"); if(el) el.textContent = "📰 " + punt;
  }
  function chispas(c, color){ for(let i = 0; i < 12; i++) parts.push({x:(c[0]+.5)*C, y:(c[1]+.5)*C, vx:(Math.random()-.5)*6, vy:(Math.random()-.5)*6, v:22, c:color}); }
  function dibuja(){
    frame++;
    const g = x.createLinearGradient(0, 0, 0, W); g.addColorStop(0, "#0E1A12"); g.addColorStop(1, "#06100A"); x.fillStyle = g; x.fillRect(0, 0, W, W);
    x.fillStyle = "rgba(163,230,53,.05)"; for(let i = 0; i < N; i++) for(let j = 0; j < N; j++) if((i + j) % 2 === 0) x.fillRect(i*C, j*C, C, C);
    if(!CFG.pasa){ x.strokeStyle = "rgba(163,230,53,.5)"; x.lineWidth = 4; x.strokeRect(2, 2, W-4, W-4); }
    x.fillStyle = "#3F3F46"; muros.forEach(m => { jRR(x, m[0]*C+2, m[1]*C+2, C-4, C-4, 6); x.fill(); });
    // Comida con brillo que late
    const lat = 1 + Math.sin(frame*0.15)*0.08;
    const gl = x.createRadialGradient((comida[0]+.5)*C, (comida[1]+.5)*C, 2, (comida[0]+.5)*C, (comida[1]+.5)*C, C*1.2);
    gl.addColorStop(0, "rgba(255,230,120,.5)"); gl.addColorStop(1, "rgba(255,230,120,0)"); x.fillStyle = gl; x.fillRect((comida[0]-1)*C, (comida[1]-1)*C, C*3, C*3);
    x.font = Math.round(C*0.8*lat) + "px serif"; x.textAlign = "center"; x.textBaseline = "middle"; x.fillText("📰", (comida[0]+.5)*C, (comida[1]+.55)*C);
    if(estrella){ if(Date.now() > estrella.hasta) estrella = null; else { x.globalAlpha = 0.6 + 0.4*Math.abs(Math.sin(frame*0.2)); x.fillText("⭐", (estrella.p[0]+.5)*C, (estrella.p[1]+.55)*C); x.globalAlpha = 1; } }
    // Cuerpo: de la cola (oscura) a la cabeza (clara)
    cuerpo.slice().reverse().forEach((c, k, arr) => { const t = k / Math.max(1, arr.length - 1);
      x.fillStyle = jMezcla("#3F6212", "#A3E635", t); jRR(x, c[0]*C+2, c[1]*C+2, C-4, C-4, C*0.32); x.fill(); });
    const h = cuerpo[0], cx = (h[0]+.5)*C, cy = (h[1]+.5)*C;
    x.fillStyle = "#fff"; [[-1,1],[1,1]].forEach(([s]) => { const ox = dir[1] !== 0 ? s*C*0.2 : dir[0]*C*0.15, oy = dir[0] !== 0 ? s*C*0.2 : dir[1]*C*0.15;
      x.beginPath(); x.arc(cx + ox, cy + oy, C*0.13, 0, 7); x.fill(); x.fillStyle = "#111"; x.beginPath(); x.arc(cx + ox + dir[0]*2, cy + oy + dir[1]*2, C*0.06, 0, 7); x.fill(); x.fillStyle = "#fff"; });
    parts.forEach(p => { p.x += p.vx; p.y += p.vy; p.v--; x.globalAlpha = Math.max(0, p.v/22); x.fillStyle = p.c; x.beginPath(); x.arc(p.x, p.y, 3.5, 0, 7); x.fill(); x.globalAlpha = 1; });
    parts = parts.filter(p => p.v > 0);
    x.textAlign = "left"; x.textBaseline = "alphabetic";
  }
  function loop(ts){
    if(!document.getElementById("snCv")) return;
    if(!ult) ult = ts || performance.now();
    const ahora = ts || performance.now(); acum += Math.min(250, ahora - ult); ult = ahora;
    while(vivo && acum >= ms){ paso(); acum -= ms; }
    dibuja();
    if(!vivo){
      const esRec = setRecordMax("serpiente", dif, punt);
      jFinCanvas(x, W, W, "¡Chocaste!", [{t:"Titulares: " + punt, b:true, c:"#fff"}, {t:"Largo: " + cuerpo.length + " · Récord: " + getRecord("serpiente", dif), s:24}], esRec);
      if(esRec) confetiJuego(); jFinSonido(esRec);
      setTimeout(() => { listo = true; }, 400);
      return;
    }
    window._juegoLoop = requestAnimationFrame(loop);
  }
  window._juegoLoop = requestAnimationFrame(loop);
}

/* ============ JUEGO 8: SOPA DE LETRAS (palabras de El Salvador) ============
   Arrastra el dedo sobre las letras en línea recta para marcar una palabra.
   Fácil: horizontales y verticales. Intermedio: también diagonales.
   Difícil: además pueden estar al revés. Gana el que termine en menos tiempo. */
function juegoSopa(cont, dif){
  dif = dif || "medio";
  const CFG = {facil:{n:8, k:5, dirs:[[1,0],[0,1]]}, medio:{n:10, k:7, dirs:[[1,0],[0,1],[1,1],[1,-1]]},
               dificil:{n:12, k:9, dirs:[[1,0],[0,1],[1,1],[1,-1],[-1,0],[0,-1],[-1,-1],[-1,1]]}}[dif];
  const BANCO = ["PUPUSA","TOROGOZ","IZOTE","LEMPA","VOLCAN","COLON","NOTICIA","MAIZ","CAFE","PLAYA","LAGO","IZALCO","BALSAMO",
    "HORCHATA","TITULAR","FUENTE","TAMAL","ATOL","SURF","RADIO","DIARIO","CUSCATLAN","PERIODISTA","GUANACO","JOYA","CERRO"];
  const N = CFG.n;
  let tablero, puestas;
  // Coloca las palabras al azar (reintenta si no caben todas)
  for(let intento = 0; intento < 30; intento++){
    tablero = Array.from({length:N}, () => Array(N).fill(""));
    puestas = [];
    const cand = BANCO.filter(w => w.length <= N).sort(() => Math.random()-0.5);
    for(const w of cand){
      if(puestas.length >= CFG.k) break;
      for(let t = 0; t < 120; t++){
        const d = CFG.dirs[Math.floor(Math.random()*CFG.dirs.length)];
        const x0 = Math.floor(Math.random()*N), y0 = Math.floor(Math.random()*N);
        const x1 = x0 + d[0]*(w.length-1), y1 = y0 + d[1]*(w.length-1);
        if(x1 < 0 || y1 < 0 || x1 >= N || y1 >= N) continue;
        let ok = true;
        for(let i = 0; i < w.length; i++){ const c = tablero[y0+d[1]*i][x0+d[0]*i]; if(c && c !== w[i]){ ok = false; break; } }
        if(!ok) continue;
        const celdas = [];
        for(let i = 0; i < w.length; i++){ tablero[y0+d[1]*i][x0+d[0]*i] = w[i]; celdas.push((y0+d[1]*i)*N + (x0+d[0]*i)); }
        puestas.push({w, celdas, ok:false}); break;
      }
    }
    if(puestas.length >= CFG.k) break;
  }
  const ABC = "ABCDEFGHIJLMNOPRSTUVZ";
  for(let y = 0; y < N; y++) for(let x = 0; x < N; x++) if(!tablero[y][x]) tablero[y][x] = ABC[Math.floor(Math.random()*ABC.length)];
  const colores = ["#F97316","#22C55E","#3B82F6","#E11D48","#A855F7","#14B8A6","#EAB308","#EC4899","#6366F1"];
  let inicio = Date.now(), seg = 0, hechas = 0, sel = [], arr = null, fin = false;
  cont.innerHTML = `
    <div class="juego-head"><b>🔎 Sopa de Letras · ${DIFS[dif].e}</b><span id="spT">⏱ 0 s</span></div>
    <div class="sp-tablero" id="spTab" style="grid-template-columns:repeat(${N},1fr)">
      ${tablero.flat().map((l, i) => `<div class="sp-celda" data-i="${i}">${l}</div>`).join("")}
    </div>
    <div class="sp-lista" id="spLista">${puestas.map((p, k) => `<span data-k="${k}">${p.w}</span>`).join("")}</div>
    <p style="text-align:center;color:var(--muted);font-size:12px;margin-top:10px">Arrastra sobre las letras en línea recta${CFG.dirs.length > 2 ? " (también en diagonal" + (CFG.dirs.length > 4 ? " y al revés" : "") + ")" : ""}</p>`;
  const tab = document.getElementById("spTab"), celdas = [...tab.children];
  const pos = i => [i % N, Math.floor(i / N)];
  function linea(a, b){
    const [x0, y0] = pos(a), [x1, y1] = pos(b), dx = x1 - x0, dy = y1 - y0;
    if(!(dx === 0 || dy === 0 || Math.abs(dx) === Math.abs(dy))) return null;
    const n = Math.max(Math.abs(dx), Math.abs(dy)), sx = Math.sign(dx), sy = Math.sign(dy), out = [];
    for(let i = 0; i <= n; i++) out.push((y0 + sy*i)*N + (x0 + sx*i));
    return out;
  }
  const marcar = () => celdas.forEach((c, i) => c.classList.toggle("sel", sel.includes(i)));
  const celdaEn = (e) => { const el = document.elementFromPoint(e.clientX, e.clientY); return el && el.classList.contains("sp-celda") ? parseInt(el.dataset.i) : null; };
  tab.addEventListener("pointerdown", e => { if(fin) return; const i = celdaEn(e); if(i === null) return; arr = i; sel = [i]; marcar(); jSonido("click"); e.preventDefault(); });
  tab.addEventListener("pointermove", e => { if(arr === null) return; const i = celdaEn(e); if(i === null) return; const l = linea(arr, i); if(l){ sel = l; marcar(); } });
  const soltar = () => {
    if(arr === null) return; arr = null;
    const palabra = sel.map(i => celdas[i].textContent).join(""), reves = palabra.split("").reverse().join("");
    const p = puestas.find(q => !q.ok && (q.w === palabra || q.w === reves) && q.celdas.length === sel.length && q.celdas.every(c => sel.includes(c)));
    if(p){
      p.ok = true; hechas++;
      const col = colores[puestas.indexOf(p) % colores.length];
      p.celdas.forEach(c => { celdas[c].classList.add("hecha"); celdas[c].style.background = col; });
      const chip = document.querySelector(`#spLista span[data-k="${puestas.indexOf(p)}"]`); if(chip){ chip.classList.add("ok"); chip.style.background = col; chip.style.borderColor = col; }
      jSonido("bien"); jVibrar(25);
      if(hechas === puestas.length) ganar();
    } else if(sel.length > 1) jSonido("mal");
    sel = []; marcar();
  };
  if(window._spSoltar) document.removeEventListener("pointerup", window._spSoltar);
  window._spSoltar = soltar; document.addEventListener("pointerup", soltar);
  tab.addEventListener("pointercancel", soltar);
  function ganar(){
    fin = true; clearInterval(window._juegoTimer);
    seg = Math.max(1, Math.round((Date.now() - inicio)/1000));
    const esRec = setRecordMin("sopa", dif, seg);
    confetiJuego(); jFinSonido(esRec);
    tab.insertAdjacentHTML("afterend", `<div class="j-final"><b>🎉 ¡Encontraste las ${puestas.length} palabras!</b>
      <span style="font-size:30px;font-weight:800;color:var(--accent)">⏱ ${seg} s</span>
      <small>${esRec ? "🏆 ¡Nuevo récord!" : "Récord: " + getRecord("sopa", dif) + " s"}</small>
      <button class="btn" onclick="jugar('sopa','${dif}')">Otra sopa</button></div>`);
  }
  window._juegoTimer = setInterval(() => {
    const el = document.getElementById("spT"); if(!el){ clearInterval(window._juegoTimer); return; }
    if(!fin){ seg = Math.round((Date.now() - inicio)/1000); el.textContent = "⏱ " + seg + " s"; }
  }, 500);
}
