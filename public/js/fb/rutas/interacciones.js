/* ============================================================
   FAST NEWS · Rutas de INTERACCIONES
   me gusta · comentarios · guardados · denuncias
   ------------------------------------------------------------
   Los totales (likes_n, comentarios_n) viven dentro de cada
   publicación y se actualizan en la MISMA operación que el like
   o el comentario: nunca quedan desfasados, y las reglas de
   seguridad comprueban que cada +1 corresponda a un like real.
   ============================================================ */
import {
  F, db, col, ref, ErrorApi, sesion, moderar, texto, datosDe, aNumero, nuevoId, trozos,
  firmaDe, vigente, porFechaAsc
} from "../nucleo.js";
import { COLECCION_DE_TIPO, adornar, misGuardados, recordarMeGusta, avisoPara } from "../comun.js";

const QUE_COSA = { post: "tu publicación", reel: "tu clip", historia: "tu historia" };

/* ---------------- Me gusta (alternar) ---------------- */
async function like({ body }) {
  const yo = await sesion();
  const tipo = body.tipo;
  if (!COLECCION_DE_TIPO[tipo]) throw new ErrorApi("Tipo inválido");
  const itemId = aNumero(body.item_id);
  const refItem = ref(COLECCION_DE_TIPO[tipo], itemId);
  const refLike = ref("likes", `${tipo}_${itemId}_${yo.uid}`);
  const res = await F.runTransaction(db, async tx => {
    const [item, ya] = [await tx.get(refItem), await tx.get(refLike)];
    if (!item.exists()) throw new ErrorApi("Ese contenido ya no existe", 404);
    const d = item.data();
    // "estado" = lo que la persona QUIERE (true con like / false sin like). Si ya
    // está así, no se cambia nada: un toque repetido nunca quita un like por error.
    // Sin "estado" se comporta como antes (alternar).
    if (typeof body.estado === "boolean" && body.estado === ya.exists())
      return { liked: ya.exists(), total: Math.max(0, d.likes_n || 0) };
    const total = Math.max(0, (d.likes_n || 0) + (ya.exists() ? -1 : 1));
    if (ya.exists()) {
      tx.delete(refLike);
    } else {
      tx.set(refLike, {
        uid: yo.uid, tipo, item_id: itemId, dueno_uid: d.autor_uid,
        creado_en: F.serverTimestamp(), ...(d.expira_en && tipo !== "reel" ? { expira_en: d.expira_en } : {})
      });
      avisoPara(tx, d.autor_uid, yo, "like", `@${yo.usuario} le dio me gusta a ${QUE_COSA[tipo]} ❤️`);
    }
    tx.update(refItem, { likes_n: F.increment(ya.exists() ? -1 : 1) });
    return { liked: !ya.exists(), total };
  });
  recordarMeGusta(tipo, itemId, res.liked);
  return res;
}

/* ---------------- Comentarios ---------------- */
async function verComentarios({ params }) {
  await sesion();
  const q = await F.getDocs(F.query(col("comentarios"),
    F.where("item", "==", `${params.tipo}_${aNumero(params.id)}`), F.limit(300)));
  return q.docs.map(d => datosDe(d)).sort(porFechaAsc).map(c => ({
    id: c.id, usuario_id: c.usuario_id, tipo: c.tipo, item_id: c.item_id, texto: c.texto,
    creado_en: c.creado_en, nombre: c.nombre, usuario: c.usuario, avatar_url: c.avatar_url || "", marco: c.marco || "",
    sticker: c.sticker || null
  }));
}

async function comentar({ body }) {
  const yo = await sesion();
  const txt = texto(body.texto, 300);
  // Sticker opcional (los de la app: img/stickers/N.png)
  const sticker = Number.isInteger(Number(body.sticker)) && Number(body.sticker) >= 1 && Number(body.sticker) <= 200
    ? Number(body.sticker) : null;
  if (!txt && !sticker) throw new ErrorApi("Escribe un comentario o elige un sticker");
  const tipo = body.tipo;
  if (!["post", "reel"].includes(tipo)) throw new ErrorApi("Tipo inválido");
  if (txt) await moderar(txt);
  const itemId = aNumero(body.item_id);
  const refItem = ref(COLECCION_DE_TIPO[tipo], itemId);
  const item = await F.getDoc(refItem);
  if (!item.exists()) throw new ErrorApi("Ese contenido ya no existe", 404);
  const d = item.data();
  const id = nuevoId();
  const comentario = {
    id, item: `${tipo}_${itemId}`, tipo, item_id: itemId, texto: txt, ...(sticker ? { sticker } : {}),
    uid: yo.uid, usuario_id: yo.id, ...firmaDe(yo), dueno_uid: d.autor_uid,
    creado_en: F.serverTimestamp(), ...(d.expira_en && tipo !== "reel" ? { expira_en: d.expira_en } : {})
  };
  const lote = F.writeBatch(db);
  lote.set(ref("comentarios", id), comentario);
  lote.update(refItem, { comentarios_n: F.increment(1) });
  avisoPara(lote, d.autor_uid, yo, "comentario",
    `@${yo.usuario} comentó en tu ${tipo === "post" ? "publicación" : "clip"} 💬`);
  await lote.commit();
  const { uid, dueno_uid, item: _i, expira_en, ...resto } = comentario;
  return { ...resto, creado_en: new Date().toISOString() };
}

/* ---------------- Guardados ---------------- */
async function guardar({ body }) {
  const yo = await sesion();
  if (!["post", "reel"].includes(body.tipo)) throw new ErrorApi("Tipo inválido");
  const itemId = aNumero(body.item_id);
  await F.setDoc(ref("usuarios", yo.uid, "guardados", `${body.tipo}_${itemId}`),
    { tipo: body.tipo, item_id: itemId, creado_en: F.serverTimestamp() });
  return { ok: true };
}

async function quitarGuardado({ body, query }) {
  const yo = await sesion();
  const datos = { ...query, ...body };
  await F.deleteDoc(ref("usuarios", yo.uid, "guardados", `${datos.tipo}_${aNumero(datos.item_id)}`));
  return { ok: true };
}

async function verGuardados() {
  const guardados = [...await misGuardados()].sort((a, b) => new Date(b.creado_en) - new Date(a.creado_en));
  const traer = async (tipo, coleccion) => {
    const ids = guardados.filter(g => g.tipo === tipo).map(g => String(g.item_id));
    const docs = [];
    for (const grupo of trozos(ids, 30)) {
      const q = await F.getDocs(F.query(col(coleccion), F.where(F.documentId(), "in", grupo)));
      q.docs.forEach(s => docs.push(datosDe(s)));
    }
    return (await adornar(tipo, docs.filter(vigente))).map(x => ({ ...x, lo_guarde: true, _tipo: tipo }));
  };
  const [posts, reels] = await Promise.all([traer("post", "publicaciones"), traer("reel", "reels")]);
  const porClave = new Map([...posts, ...reels].map(x => [x._tipo + "_" + x.id, x]));
  return guardados.map(g => porClave.get(g.tipo + "_" + g.item_id)).filter(Boolean);
}

/* ---------------- Tu actividad: lo que te encantó ---------------- */
// GET /actividad/me-encanta?tipo=reel|post → lo que le di "me gusta", lo más nuevo primero
async function meEncanta({ query }) {
  const yo = await sesion();
  const tipo = query.tipo === "post" ? "post" : "reel";
  const coleccion = tipo === "post" ? "publicaciones" : "reels";
  const q = await F.getDocs(F.query(col("likes"), F.where("uid", "==", yo.uid), F.where("tipo", "==", tipo), F.limit(90)));
  const likes = q.docs.map(d => datosDe(d)).sort((a, b) => new Date(b.creado_en || 0) - new Date(a.creado_en || 0));
  const ids = likes.map(l => String(l.item_id));
  const docs = [];
  for (const grupo of trozos(ids, 30)) {
    const r = await F.getDocs(F.query(col(coleccion), F.where(F.documentId(), "in", grupo)));
    r.docs.forEach(s => docs.push(datosDe(s)));
  }
  const porId = new Map((await adornar(tipo, docs.filter(vigente))).map(x => [String(x.id), x]));
  return ids.map(id => porId.get(id)).filter(Boolean);
}

/* ---------------- Denuncias ---------------- */
async function denunciar({ body }) {
  const yo = await sesion();
  if (!body.tipo || !body.item_id) throw new ErrorApi("Tipo e item_id son obligatorios");
  const id = nuevoId();
  await F.setDoc(ref("reportes", id), {
    id, uid: yo.uid, reporto: yo.usuario, tipo: texto(body.tipo, 20), item_id: aNumero(body.item_id),
    motivo: texto(body.motivo, 500), estado: "pendiente", creado_en: F.serverTimestamp()
  });
  return { ok: true };
}

export const rutasInteracciones = [
  ["POST",   "/like", like],
  ["GET",    "/actividad/me-encanta", meEncanta],
  ["GET",    "/comentarios/:tipo/:id", verComentarios],
  ["POST",   "/comentarios", comentar],
  ["POST",   "/guardados", guardar],
  ["DELETE", "/guardados", quitarGuardado],
  ["GET",    "/guardados", verGuardados],
  ["POST",   "/reportes", denunciar]
];
