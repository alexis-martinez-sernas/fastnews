# Fast News en Firebase GRATIS (plan Spark) — guía paso a paso

Sin servidor propio y sin tarjeta:

| Parte | Servicio gratuito | Límite gratis |
|---|---|---|
| Páginas (index, admin, descarga) | Firebase Hosting | 10 GB guardados · 360 MB de descarga al día |
| Base de datos | Cloud Firestore | 50 000 lecturas · 20 000 escrituras · 20 000 borrados **al día** · 1 GB |
| Cuentas, contraseñas y correos | Firebase Authentication | Sin límite práctico |
| Videos, fotos y audios | Cloudinary (opcional) | ~25 GB al mes |

Todo se escribe en **PowerShell**, dentro de la carpeta del proyecto:
```powershell
cd C:\xampp\htdocs\fast-news
```

---

## PASO 1 — Crear la "app web" y copiar su configuración
```powershell
firebase apps:create web "Fast News"
firebase apps:sdkconfig web
```
Sale un bloque con `apiKey`, `appId`, etc. Abre **public\js\fb\config.js** y reemplaza
`PEGA-AQUI-apiKey` y `PEGA-AQUI-appId` con esos valores. Los demás ya están puestos.
(O pégale ese bloque a Claude y él lo rellena.)

## PASO 2 — Activar las cuentas (Authentication)
En https://console.firebase.google.com → proyecto **Fast News**:
1. **Compilación → Authentication → Comenzar**.
2. Pestaña **Método de acceso** → **Correo electrónico/contraseña** → **Habilitar** → Guardar.
3. Pestaña **Plantillas** → arriba, el lápiz de **Idioma de la plantilla** → **Español**.

## PASO 3 — Crear la base de datos (Firestore)
1. **Compilación → Firestore Database → Crear base de datos**.
2. Edición **Standard**. Ubicación: **nam5 (United States)**. Modo: **producción**.

## PASO 4 — Publicar las reglas de seguridad y los índices
```powershell
firebase deploy --only firestore
```
Debe terminar con **✔ Deploy complete!**. Si muestra un error en `firestore.rules`, copia el mensaje completo.

## PASO 5 — Probar en tu computadora
```powershell
firebase serve --only hosting --port 3000
```
Abre http://localhost:3000, aprieta **Ctrl+Shift+R** y comprueba que en **Ajustes → Acerca de** aparezca la versión actual (**v4.33**).
Crea una cuenta nueva: las cuentas viejas de PostgreSQL no pasan solas, se empieza de cero.
Para detenerlo usa **Ctrl+C**.

## PASO 6 — (Opcional) Activar videos con Cloudinary
Sin esto, las fotos y los audios cortos funcionan (se guardan comprimidos en la base), pero los **videos no**.
1. Crea una cuenta gratis en https://cloudinary.com (no pide tarjeta).
2. En el **Dashboard** copia tu **Cloud name**.
3. **Settings (⚙) → Upload → Upload presets → Add upload preset**.
   - Signing mode: **Unsigned**
   - Folder: `fast-news`
   - Guarda y copia el **nombre del preset**.
4. Abre **public\js\fb\config.js** y rellena `cloudName` y `uploadPreset`.

## PASO 7 — Publicar en internet
```powershell
firebase deploy
```
Tu app queda en **https://fast-news-31617.web.app**.
Cada vez que cambies algo, repites `firebase deploy`.

## PASO 8 — Hacerte administrador (moderación y versión de la app)
1. Entra a la app y crea tu cuenta.
2. Consola → **Authentication → Usuarios** → copia tu **UID** (identificador de usuario).
3. **Firestore Database → + Iniciar colección** → ID de colección: `admins`
   → ID del documento: **tu UID** → agrega un campo `nombre` (string) con tu nombre → Guardar.
4. Ya puedes entrar a **/admin.html** y **/admin-descarga.html** con tu @usuario y tu contraseña.

---

## Qué cambió al pasar del servidor Node + PostgreSQL a Firebase
- **No hay servidor.** `public/js/fb/` hace lo que hacía `server.js` (las mismas 65 funciones),
  directamente contra Firestore. `puente.js` intercepta las llamadas `/api/...` de la app, así que la
  interfaz quedó igual.
- **Escuchas en vivo:** el Inicio, los clips, el chat y las notificaciones se actualizan solos. Las
  recargas automáticas cada 45 s ya no gastan lecturas (antes serían miles por hora).
- **Seguridad:** `firestore.rules` revisa cada escritura. Cada quien solo toca lo suyo, los contadores
  solo suben de 1 en 1 si el like o el seguimiento existe de verdad, y las palabras prohibidas se
  rechazan también en la base.
- **Moderación corregida:** antes "computadora", "disputa" o "reputación" se bloqueaban por contener
  "puta". Ahora se comparan palabras completas.
- **Verificación y recuperación de contraseña** por **enlace** que manda Firebase, en lugar de un código de 6 dígitos.
- **Quiz:** las 100 preguntas están en `public/data/quiz.json` (no gastan lecturas).
- **Stickers optimizados:** de 167 MB a 2,3 MB (los originales están en `respaldo-imagenes-originales\`).
  Antes, abrir el selector descargaba todos para contarlos; ahora lee `lista.json`.
- **Editar el perfil** ya no borra la edad ni el cumpleaños al cambiar solo la foto.
- **Limpieza colaborativa:** cada dispositivo borra, cada 6 horas, un poco de contenido ya vencido
  (publicaciones de 2 días, historias de 24 h). Las reglas solo permiten borrar lo vencido.

## Lo que el plan gratis no permite
- **Notificaciones con la app cerrada:** se muestran solo mientras la app está abierta (aunque esté minimizada).
- **Borrar cuentas inactivas** automáticamente: hay que hacerlo desde la consola.
- **Videos** sin Cloudinary.
- Si un día se pasan las **50 000 lecturas**, la app avisa *"Fast News alcanzó el límite gratuito de hoy"*
  y vuelve a funcionar al día siguiente.

## Si algo falla
- Pantalla con *"No tienes permiso"*: las reglas no se publicaron → repite el PASO 4.
- *"La base de datos aún se está preparando"*: los índices tardan unos minutos tras el PASO 4.
- En el navegador, **F12 → Consola**: los errores de Fast News empiezan con **[FN]** y dicen qué función falló.
- Escribir `FNBackend.diagnostico()` en la consola muestra el proyecto, la sesión y las escuchas activas.
