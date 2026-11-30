/* ============================================================
   FAST NEWS · Consultas "en vivo" con caché
   ------------------------------------------------------------
   Por qué existe: la app recarga el Inicio cada 45 segundos y
   pregunta por mensajes nuevos todo el tiempo. Con lecturas
   normales eso serían miles de lecturas por hora por persona
   (el plan gratis da 50 000 al DÍA para todos).

   Con una escucha en vivo (onSnapshot), la primera vez se cobran
   los documentos del resultado y después Firestore SOLO cobra los
   que cambian. Las recargas de la app leen de esta memoria: gratis
   e instantáneo. Si una consulta deja de usarse 10 minutos, se
   apaga sola para no gastar.
   ============================================================ */
import { F, datosDe, traducirError, MIN } from "./nucleo.js";

const _vivas = new Map();          // clave → estado de la escucha
const INACTIVIDAD = 10 * MIN;      // se apaga si nadie la usa en este tiempo
const ESPERA_SERVIDOR = 4000;      // cuánto esperar datos frescos si la caché local está vacía

/**
 * Devuelve los documentos actuales de una consulta mantenida en vivo.
 * @param {string} clave          nombre único de la consulta
 * @param {() => Query} crear     función que arma la consulta (solo se llama una vez)
 * @param {object} [op]
 * @param {(d:object)=>object} [op.mapear]  transforma cada documento
 * @returns {Promise<object[]>}
 */
export function enVivo(clave, crear, { mapear = d => d } = {}) {
  let v = _vivas.get(clave);
  if (!v) {
    v = { docs: [], ultimoUso: Date.now(), cambios: 0, oyentes: new Set() };
    v.listo = new Promise((resolver, rechazar) => {
      let resuelto = false;
      const terminar = () => { if (!resuelto) { resuelto = true; resolver(); } };
      // Con caché persistente, la PRIMERA respuesta puede venir del dispositivo
      // (vieja o vacía). Si viene vacía se espera un momento a la del servidor,
      // para no mostrar un Inicio vacío la primera vez que se abre la app.
      const temporizador = setTimeout(terminar, ESPERA_SERVIDOR);
      v.cancelar = F.onSnapshot(crear(), snap => {
        v.docs = snap.docs.map(s => mapear({ ...datosDe(s), _docId: s.id }));
        v.cambios++;
        v.oyentes.forEach(fn => { try { fn(v.docs); } catch (e) { console.error(e); } });
        if (!snap.metadata.fromCache || v.docs.length) { clearTimeout(temporizador); terminar(); }
      }, err => {
        clearTimeout(temporizador);
        _vivas.delete(clave);
        if (!resuelto) { resuelto = true; rechazar(traducirError(err, "en vivo: " + clave)); }
        else console.warn("[FN] escucha en vivo detenida:", clave, err.code || err.message);
      });
    });
    _vivas.set(clave, v);
  }
  v.ultimoUso = Date.now();
  return v.listo.then(() => v.docs);
}

// Avisar cada vez que una consulta en vivo cambie (lo usa el aviso de notificaciones)
export function alCambiar(clave, fn) {
  const v = _vivas.get(clave);
  if (!v) return () => {};
  v.oyentes.add(fn);
  return () => v.oyentes.delete(fn);
}

export function detenerVivo(clave) {
  const v = _vivas.get(clave);
  if (v) { try { v.cancelar && v.cancelar(); } catch (e) {} _vivas.delete(clave); }
}

// Al cerrar sesión se apagan todas (y no quedan datos de otra cuenta en memoria)
export function detenerTodo() {
  [..._vivas.keys()].forEach(detenerVivo);
}

// Limpieza periódica de escuchas que nadie usa
setInterval(() => {
  const ahora = Date.now();
  for (const [clave, v] of _vivas) {
    if (ahora - v.ultimoUso > INACTIVIDAD && !v.oyentes.size) detenerVivo(clave);
  }
}, MIN);

// Para pruebas y depuración desde la consola: FNBackend.vivas()
export const resumenVivas = () =>
  [..._vivas.entries()].map(([k, v]) => ({ clave: k, docs: v.docs.length, cambios: v.cambios }));
