// Service worker de Fast News: instalación PWA + notificaciones push
// (el modo sin internet se quitó a pedido del usuario en v3.66; este worker
// también limpia el caché que esa versión hubiera alcanzado a guardar)
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", e => {
  e.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.map(k => caches.delete(k)));   // borra cachés viejos
    await self.clients.claim();
  })());
});
self.addEventListener("fetch", () => {}); // requerido para que sea instalable

// Mostrar notificaciones del sistema
self.addEventListener("message", e => {
  if (e.data && e.data.tipo === "noti") {
    self.registration.showNotification("Fast News", {
      body: e.data.texto,
      icon: "icon-192.png",
      badge: "icon-192.png",
      tag: e.data.tag || "fast-news"
    });
  }
});

// ===== NOTIFICACIONES QUE LLEGAN CON LA APP CERRADA =====
// El servidor manda el aviso y el sistema operativo lo muestra, aunque Fast News
// no esté abierta. Esto es lo que lo diferencia del aviso normal de arriba, que
// solo funciona si la app está abierta.
self.addEventListener("push", e => {
  let d = { titulo: "Fast News", cuerpo: "Tienes algo nuevo" };
  try { if (e.data) d = { ...d, ...e.data.json() }; }
  catch (err) { if (e.data) d.cuerpo = e.data.text(); }
  e.waitUntil(
    self.registration.showNotification(d.titulo || "Fast News", {
      body: d.cuerpo,
      icon: "icon-192.png",
      badge: "icon-192.png",
      tag: d.tipo ? "fn-" + d.tipo : "fast-news",
      renotify: true,
      vibrate: [80, 40, 80],
      data: { url: d.url || "/" }
    })
  );
});

// Al tocar la notificación: si la app ya está abierta la trae al frente,
// y si no, la abre. Antes siempre abría una pestaña nueva.
self.addEventListener("notificationclick", e => {
  e.notification.close();
  const destino = (e.notification.data && e.notification.data.url) || "/";
  e.waitUntil((async () => {
    const abiertas = await clients.matchAll({ type: "window", includeUncontrolled: true });
    for (const c of abiertas) {
      if ("focus" in c) { try { await c.navigate(destino); } catch (x) {} return c.focus(); }
    }
    return clients.openWindow(destino);
  })());
});
