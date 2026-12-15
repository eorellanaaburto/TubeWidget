# TubeWidget 1.0.1

*Diseñado por Meinmundy*

Mini reproductor flotante y minimalista para **YouTube y YouTube Music** en Windows 10/11: cola de reproducción, buscador,
“Me gusta”, playlists, letras en pantalla, acordes de guitarra y el video dentro del mismo widget.

## Instalación
1. Ejecuta `TubeWidget-Setup-1.0.1.exe` (se instala solo para tu usuario en `%LOCALAPPDATA%\Programs\TubeWidget`,
   con accesos directos y desinstalador), o usa `TubeWidget-Portable-1.0.1.exe` sin instalar.
2. Windows SmartScreen puede avisar “Windows protegió su PC” porque el ejecutable no está firmado:
   **Más información → Ejecutar de todas formas**.
3. Una versión nueva reemplaza sola a la vieja: si TubeWidget ya estaba abierto, se cierra y se abre la versión nueva.

## Cómo funciona
TubeWidget abre **music.youtube.com** (y **www.youtube.com** para los videos) en una página oculta con su propia sesión
guardada en este PC. Esa página es la que reproduce; el widget lee lo que suena y pulsa sus botones (reproducir, siguiente,
anterior, adelantar, volumen, me gusta…). No se bloquean anuncios ni se salta ninguna restricción: si tu cuenta no es
Premium, verás y oirás los anuncios normales (el widget muestra la etiqueta **ANUNCIO**).

## Cuenta de YouTube (opcional, una sola vez)
Sin iniciar sesión puedes buscar y escuchar. Para **Me gusta**, **tus playlists** y tu cuenta Premium:
- Menú (⋯) → **Cuenta de YouTube → Iniciar sesión…** y entra con Google en la ventana que se abre.
- Si Google responde “No se ha podido iniciar sesión · el navegador o la aplicación pueden no ser seguros”, el widget
  reintenta solo con el **método alternativo**; si Google también lo rechaza, abre directamente el **Plan B**.
- **Plan B** si Google sigue bloqueando: **Importar sesión desde tu navegador**. En Chrome/Edge abre music.youtube.com,
  F12 → **Red** → recarga → clic en una petición a `music.youtube.com` → **Encabezados** → copia el valor de `cookie`
  y pégalo en el widget. Queda guardado solo en este PC (dentro de `%APPDATA%\TubeWidget`). Trátalo como una contraseña.
- **Cerrar sesión** borra toda la sesión guardada de la app.

## Uso
- **Arrastrar**: mantén presionado sobre el widget y muévelo. **Clic derecho** o ⋯: menú completo.
- Barra superior: **video**, **♥ me gusta**, **+ agregar a playlist**, **buscar**, **letras (cc)**, **menú**, **lista**.
- **Lista (⌄)**: la cola actual (o las sugerencias de YouTube); clic en un tema para saltar a él.
- **Rueda del mouse** sobre el widget: volumen. Clic en la barra de progreso: adelantar.
- **Temas**: Glass, YouTube, YouTube Music y Claro. **Tamaños**: Grande, Tarjeta mini, Normal, Pequeño, Extra pequeño,
  Gota y Redondo (en Gota/Redondo un clic abre el tamaño Normal). **Posición**: anclado arriba o flotante.
- Recuerda posición, tamaño, tema y lo último que sonó (botón **Continuar** cuando no suena nada).
- **Iniciar con Windows**: menú → *Iniciar con Windows*.

### Atajos globales
| Atajo | Acción |
|---|---|
| Ctrl+Alt+S | Mostrar / ocultar el widget |
| Ctrl+Alt+F | Buscar |
| Ctrl+Alt+L | Letras en pantalla |
| Ctrl+Alt+V | Video |
| Ctrl+Alt+K | Acordes de guitarra |
| Esc | Salir de la pantalla completa del video |

## Buscador
- Pestañas **Todo, Canciones, Videos, Artistas, Álbumes, Playlists, Podcasts**. Sin escribir nada ves **tus playlists**.
- Clic en un álbum, artista, playlist o podcast para ver su detalle; **Reproducir** o clic en un tema.
- *Videos* busca en YouTube normal y los reproduce desde youtube.com; el resto sale de YouTube Music.

## Me gusta y playlists
- **♥** marca o quita “Me gusta” en tu cuenta.
- **+** muestra tus playlists (marca ✓ donde ya está) o crea una **nueva playlist privada** con lo que suena.

## Video dentro del widget
- Botón de **video** (o Ctrl+Alt+V): el video aparece como panel bajo los controles (en tamaño Grande, en lugar de la
  carátula). Es la propia página de YouTube colocada dentro del widget, no una captura de pantalla.
- **Pantalla completa** (⛶): el widget ocupa la pantalla con los controles abajo. **Esc** o el botón para salir.
- En YouTube Music, si suena la versión *canción* (solo audio), el panel ofrece **Cambiar a video**; “Solo audio” vuelve.

## Letras en pantalla
- Botón **cc** (o Ctrl+Alt+L). **Clic derecho** en el botón para configurar: tamaño (XS–XXL), posición (abajo, centro,
  arriba o **Mover…** para arrastrarlas), estilo (sombra, caja, contorno), 1 o 2 líneas.
- Aparecen **0,5 s antes** por defecto; ajuste fino de ±0,1 s y ±0,5 s.
- Son de **LRCLIB**; en los videos de YouTube el widget deduce artista y canción del título (“Artista - Canción”).

## Acordes de guitarra (Cifra Club)
- Desde el panel de letras → *Acordes*, el menú o **Ctrl+Alt+K**.
- Se buscan por artista y canción en **cifraclub.com**, se leen de la página y se alinean con la letra sincronizada:
  los acordes aparecen **sobre las palabras** y en un **panel con el diagrama** (arrástralo donde quieras).
- **Ver en Cifra Club** abre la página que se usó; si encontró otra canción, navega ahí a la correcta y el widget la toma.
- El momento de cada cambio de acorde es una estimación según la posición en la línea.

## Registro de diagnóstico
`%APPDATA%\TubeWidget\tubewidget.log` (menú → *Abrir carpeta del registro*): errores, páginas cargadas, cada paso del video,
letras y acordes. Si algo falla, envíame ese archivo.

## Límites conocidos
- YouTube Music no tiene API pública para controlar la reproducción: el widget usa la página web y su API interna
  (la misma que usa el sitio). Si YouTube cambia su página, algún botón puede dejar de responder hasta una actualización.
- Google puede bloquear el inicio de sesión dentro de apps; por eso existen el método alternativo y el Plan B.
- No se usa la YouTube Data API v3: la búsqueda tiene un límite de 100 llamadas al día por proyecto y requiere OAuth.

## Cambios
- **1.0.1**: la ventana de inicio de sesión de Google ya no cambia el identificador del navegador (la 1.0.0 lo cambiaba
  para toda la sesión y Google detectaba la diferencia con sus “client hints”); si Google rechaza el intento, reintenta
  solo con el método alternativo y, si tampoco funciona, abre el Plan B. El registro anota qué método se usó.
- **1.0.0**: primera versión.

## Compilar desde el código
```
npm install
npm start            # desarrollo
npm run dist         # portable + instalador en dist/
```
