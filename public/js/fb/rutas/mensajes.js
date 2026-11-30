/* ============================================================
   FAST NEWS · Rutas de MENSAJES DIRECTOS
   ------------------------------------------------------------
   Estructura en Firestore:
     conversaciones/{uidA_uidB}            ← resumen (último mensaje,
        · participantes, perfiles,            no leídos de cada uno)
        · no_leidos { uid: n }
     conversaciones/{uidA_uidB}/mensajes/{id}
   La lista de chats, el contador de no leídos y la conversación
   abierta son escuchas en vivo: los mensajes nuevos llegan solos
   y las recargas de la app no gastan lecturas.

   CHATS PRINCIPALES y SOLICITUDES (como Instagram):
   · Principales: personas que sigo o que me siguen, o a quienes ya
     les respondí / acepté.
   · Solicitudes: el resto. Pasan por un filtro de spam (enlaces,
     dinero fácil, mayúsculas, muchos mensajes sin respuesta…).
   · Al responder (o tocar "Aceptar"), el chat pasa solo a principales.
   · "Quién puede escribirme: solo conexiones" y los bloqueos los
     hacen cumplir también las REGLAS de Firestore.
   ============================================================ */
import {
  F, db, col, ref, ErrorApi, sesion, moderar, texto, nuevoId, parDe,
  usuarioPorNombre, firmaDe, porFechaDesc, mensajesDeValido, normTxt
} from "../nucleo.js";
import { enVivo } from "../vivo.js";
import { avisoPara, misSeguidos, misSeguidores, misBloqueados } from "../comun.js";

/* ---------------- Filtro de spam (solo para solicitudes) ---------------- */
const SPAM_PALABRAS = ["gana dinero", "dinero facil", "dinero rapido", "gratis", "premio", "ganaste", "sorteo",
  "bitcoin", "cripto", "inversion", "invierte", "prestamo", "credito", "oferta", "descuento", "promocion",
  "haz clic", "click aqui", "clic aqui", "link en", "whatsapp", "telegram", "onlyfans", "seguidores gratis",
  "likes gratis", "trabajo desde casa", "deposita", "transferencia", "tarjeta", "contrasena", "codigo de verificacion"];
const RE_ENLACE = /(https?:\/\/|www\.|\b[a-z0-9-]+\.(com|net|org|xyz|top|click|link|ly|me|io|site|online|shop)\b)/i;
// Devuelve el motivo si parece spam, o "" si se ve normal
export function motivoSpam(textoMsj, sinResponder = 0) {
  const t = String(textoMsj || "");
  const n = normTxt(t);
  if (RE_ENLACE.test(t)) return "Contiene un enlace";
  if (SPAM_PALABRAS.some(p => n.includes(p))) return "Parece publicidad o estafa";
  const letras = t.replace(/[^A-Za-zÁÉÍÓÚÑáéíóúñ]/g, "");
  if (letras.length >= 12 && letras === letras.toUpperCase()) return "Todo en mayúsculas";
  if (/(.)\1{7,}/.test(t)) return "Caracteres repetidos";
  if ((t.match(/[\u{1F300}-\u{1FAFF}]/gu) || []).length >= 10) return "Demasiados emojis";
  if (sinResponder >= 6) return "Muchos mensajes sin respuesta";
  return "";
}

const ETIQUETA_MEDIA = { imagen: "Foto", video: "Video", audio: "Audio" };
const firmaChat = u => ({ id: u.id, ...firmaDe(u) });

// Mis conversaciones (en vivo)
async function misConversaciones() {
  const yo = await sesion();
  return enVivo("convs:" + yo.uid, () =>
    F.query(col("conversaciones"), F.where("participantes", "array-contains", yo.uid)));
}
// Mis relaciones (amistad, pareja, familia) para mostrarlas en la lista de chats
async function misRelaciones() {
  const yo = await sesion();
  return enVivo("rels:" + yo.uid, () =>
    F.query(col("relaciones"), F.where("participantes", "array-contains", yo.uid)));
}

/* ---------------- Clasificar un chat: principal o solicitud ---------------- */
async function contexto() {
  const yo = await sesion();
  const [convs, seguidos, seguidores, bloq] = await Promise.all([
    misConversaciones(), misSeguidos(), misSeguidores(), misBloqueados()]);
  return { yo, convs, seguidos, seguidores, bloq };
}
const otroDe = (c, yo) => c.participantes.find(u => u !== yo.uid) || yo.uid;
// Lo oculté ("Eliminar solicitud") y no ha escrito nada después
const oculto = (c, yo) => {
  const t = c.ocultos?.[yo.uid];
  return !!t && !(new Date(c.actualizado) > new Date(t));
};
function esPrincipal(c, ctx) {
  const otro = otroDe(c, ctx.yo);
  if (!c.enviaron) return true;                       // chats de antes de este cambio
  return !!(c.enviaron[ctx.yo.uid] || c.aceptados?.[ctx.yo.uid]
    || ctx.seguidos.has(otro) || ctx.seguidores.has(otro));
}

/* ---------------- Lista de chats ---------------- */
async function listaChats({ query } = {}) {
  const ctx = await contexto();
  const { yo } = ctx;
  const rels = await misRelaciones().catch(() => []);
  const relacionCon = new Map(rels.map(r => [r.de === yo.uid ? r.para : r.de, r.tipo]));
  const quiero = query?.bandeja === "solicitudes" ? "solicitudes" : "principal";
  return ctx.convs
    .filter(c => !ctx.bloq.has(otroDe(c, yo)) && !oculto(c, yo))
    .filter(c => (esPrincipal(c, ctx) ? "principal" : "solicitudes") === quiero)
    .map(c => {
      const otroUid = otroDe(c, yo);
      const otro = c.perfiles?.[otroUid] || {};
      const noLeidos = c.no_leidos?.[yo.uid] || 0;
      return {
        id: otro.id, usuario: otro.usuario, nombre: otro.nombre, avatar_url: otro.avatar_url || "", marco: otro.marco || "",
        ultimo: ETIQUETA_MEDIA[c.ultimo_tipo] || c.ultimo || "",
        creado_en: c.actualizado, ultimo_de: c.ultimo_de_id,
        no_leidos: noLeidos, relacion: relacionCon.get(otroUid) || null,
        ...(quiero === "solicitudes" ? { spam: motivoSpam(c.ultimo, noLeidos) } : {})
      };
    }).sort(porFechaDesc);
}

/* ---------------- Aceptar / eliminar una solicitud de mensaje ---------------- */
async function aceptarChat({ params }) {
  const yo = await sesion();
  const otro = await usuarioPorNombre(params.usuario);
  if (!otro) throw new ErrorApi("Usuario no encontrado", 404);
  await F.updateDoc(ref("conversaciones", parDe(yo.uid, otro.uid)), { [`aceptados.${yo.uid}`]: true });
  return { ok: true };
}
async function eliminarSolicitud({ params }) {
  const yo = await sesion();
  const otro = await usuarioPorNombre(params.usuario);
  if (!otro) throw new ErrorApi("Usuario no encontrado", 404);
  // Los mensajes no se pueden borrar (son de los dos): la solicitud se oculta
  // para mí hasta que la otra persona vuelva a escribir
  await F.updateDoc(ref("conversaciones", parDe(yo.uid, otro.uid)), {
    [`ocultos.${yo.uid}`]: new Date().toISOString(), [`no_leidos.${yo.uid}`]: 0 });
  return { ok: true };
}

/* ---------------- Conversación con alguien ---------------- */
async function conversacion({ params }) {
  const yo = await sesion();
  const otro = await usuarioPorNombre(params.usuario);
  if (!otro) throw new ErrorApi("Usuario no encontrado", 404);
  const cid = parDe(yo.uid, otro.uid);
  const mensajes = await enVivo("chat:" + cid, () => F.query(
    col("conversaciones", cid, "mensajes"), F.orderBy("creado_en", "asc"), F.limitToLast(200)));
  // Marca como leídos los que me mandó (1 escritura, y solo si hacía falta)
  const resumen = (await misConversaciones()).find(c => c._docId === cid);
  if (resumen && (resumen.no_leidos?.[yo.uid] || 0) > 0)
    F.updateDoc(ref("conversaciones", cid), { [`no_leidos.${yo.uid}`]: 0 }).catch(() => {});
  // ¿Es una solicitud (alguien que no sigo ni me sigue y a quien no he respondido)?
  const ctx = await contexto();
  const esSolicitud = !!resumen && !esPrincipal(resumen, ctx);
  return {
    otro: { id: otro.id, usuario: otro.usuario, nombre: otro.nombre, avatar_url: otro.avatar_url || "", marco: otro.marco || "" },
    solicitud: esSolicitud, spam: esSolicitud ? motivoSpam(resumen.ultimo, resumen.no_leidos?.[yo.uid] || 0) : "",
    mensajes: mensajes.map(m => ({
      id: m.id, de_id: m.de_id, para_id: m.para_id, texto: m.texto || "",
      tipo: m.tipo || "texto", media_url: m.media_url || null, creado_en: m.creado_en
    })),
    yo: yo.id
  };
}

/* ---------------- Enviar ---------------- */
async function enviar({ body }) {
  const yo = await sesion();
  const tipo = ["imagen", "video", "audio"].includes(body.tipo) ? body.tipo : "texto";
  const esMedia = tipo !== "texto" && body.media_url;
  const txt = texto(body.texto, 1000);
  if (!esMedia && !txt) throw new ErrorApi("Escribe un mensaje");
  if (txt) await moderar(txt);
  const otro = await usuarioPorNombre(body.para);
  if (!otro) throw new ErrorApi("Usuario no encontrado", 404);
  if (otro.uid === yo.uid) throw new ErrorApi("No puedes enviarte mensajes a ti mismo");
  const [seguidos, seguidores, bloq] = await Promise.all([misSeguidos(), misSeguidores(), misBloqueados()]);
  if (bloq.has(otro.uid)) throw new ErrorApi("Bloqueaste a esta cuenta. Desbloquéala para escribirle.");
  const conectados = seguidos.has(otro.uid) || seguidores.has(otro.uid);
  if (!conectados && mensajesDeValido(otro.mensajes_de) === "conexiones")
    throw new ErrorApi(`@${otro.usuario} solo recibe mensajes de personas que sigue o que la siguen`);
  const cid = parDe(yo.uid, otro.uid);
  const id = nuevoId();
  const mensaje = {
    id, de_uid: yo.uid, de_id: yo.id, para_id: otro.id, texto: txt, tipo,
    media_url: esMedia ? String(body.media_url) : null, creado_en: F.serverTimestamp()
  };
  const lote = F.writeBatch(db);
  lote.set(ref("conversaciones", cid, "mensajes", id), mensaje);
  lote.set(ref("conversaciones", cid), {
    participantes: [yo.uid, otro.uid].sort(),
    perfiles: { [yo.uid]: firmaChat(yo), [otro.uid]: firmaChat(otro) },
    ultimo: txt.slice(0, 120), ultimo_tipo: tipo, ultimo_de: yo.uid, ultimo_de_id: yo.id,
    actualizado: F.serverTimestamp(),
    no_leidos: { [otro.uid]: F.increment(1) },
    // Responder = el chat pasa a mis principales
    enviaron: { [yo.uid]: true }
  }, { merge: true });
  const que = tipo === "imagen" ? "una foto" : tipo === "video" ? "un video" : tipo === "audio" ? "un audio" : "un mensaje";
  avisoPara(lote, otro.uid, yo, "mensaje", conectados
    ? `@${yo.usuario} te envió ${que}`
    : `@${yo.usuario} quiere enviarte un mensaje (revisa tus solicitudes) ✉️`);
  try { await lote.commit(); }
  catch (e) {
    if (/permission/i.test(e.code || e.message)) throw new ErrorApi("No puedes enviarle mensajes a esta persona");
    throw e;
  }
  const { de_uid, ...resto } = mensaje;
  return { ...resto, leido: false, creado_en: new Date().toISOString() };
}

/* ---------------- Contador de no leídos (badge) ---------------- */
async function noLeidos() {
  const ctx = await contexto();
  const { yo } = ctx;
  let n = 0, solicitudes = 0;
  ctx.convs.filter(c => !ctx.bloq.has(otroDe(c, yo)) && !oculto(c, yo)).forEach(c => {
    const k = c.no_leidos?.[yo.uid] || 0;
    if (esPrincipal(c, ctx)) n += k; else if (k > 0) solicitudes++;
  });
  // n = mensajes sin leer en principales; solicitudes = chats nuevos por revisar
  return { n, solicitudes };
}

export const rutasMensajes = [
  ["GET",  "/mensajes", listaChats],
  ["GET",  "/mensajes-nuevos", noLeidos],
  ["GET",  "/mensajes/:usuario", conversacion],
  ["POST", "/mensajes", enviar],
  ["POST", "/mensajes/:usuario/aceptar", aceptarChat],
  ["POST", "/mensajes/:usuario/eliminar", eliminarSolicitud]
];

