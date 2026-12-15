<p align="center"><img src="docs/img/icon.png" width="96" alt="Ícono de TubeWidget"></p>

<h1 align="center">TubeWidget</h1>

<p align="center">
  Mini reproductor flotante y minimalista para <b>YouTube</b> y <b>YouTube Music</b> en Windows 10/11.<br>
  Cola de reproducción, buscador, “Me gusta”, playlists, letras en pantalla, acordes de guitarra y el video dentro del widget.<br>
  <i>Diseñado por Meinmundy</i>
</p>

<p align="center">
  <a href="../../releases/latest"><b>⬇ Descargar la última versión</b></a> ·
  <a href="LEEME.md">Guía de uso completa</a> ·
  <a href="CHANGELOG.md">Cambios por versión</a>
</p>

![TubeWidget](docs/img/hero.png)

## Descarga
En [**Releases**](../../releases) hay dos ejecutables por versión:

| Archivo | Para qué |
|---|---|
| `TubeWidget-Setup-x.y.z.exe` | Instalador por usuario (en `%LOCALAPPDATA%\Programs\TubeWidget`), con accesos directos y desinstalador. |
| `TubeWidget-Portable-x.y.z.exe` | Se ejecuta sin instalar. |

Los ejecutables no están firmados: Windows SmartScreen puede mostrar “Windows protegió su PC” → **Más información → Ejecutar de todas formas**.
Una versión nueva reemplaza sola a la anterior si estaba abierta.

## Funciones
- **Widget flotante** sin marco, transparente y siempre encima; se arrastra desde cualquier parte. Anclado arriba o flotante.
- **4 temas**: Glass (vidrio esmerilado con la carátula difuminada), YouTube, YouTube Music y Claro.
- **7 tamaños**: Grande, Tarjeta mini, Normal, Pequeño, Extra pequeño, Gota y Redondo.
- **Barra superior**: video, ♥ me gusta, + agregar a playlist, buscar, letras, menú y lista.
- **Cola / lista** desplegable: toca un tema para saltar a él.
- **Buscador** de canciones, videos, artistas, álbumes, playlists y podcasts, con vista de detalle y tus playlists.
- **Playlists**: agrega lo que suena a una de tus listas o crea una nueva lista privada.
- **Video dentro del widget**: panel bajo los controles y pantalla completa con los controles abajo (es la propia página de YouTube colocada dentro del widget, no una captura de pantalla).
- **Letras en pantalla** sincronizadas (LRCLIB): ventana transparente que deja pasar los clics, con tamaño, estilo, 1 o 2 líneas y posición ajustables; aparecen 0,5 s antes, con ajuste fino.
- **Acordes de guitarra** de Cifra Club alineados con la letra, sobre las palabras y en un panel con el diagrama.
- **Bandeja del sistema**, **atajos globales** (Ctrl+Alt+S / F / L / V / K), inicio con Windows y registro de diagnóstico.

### Temas
![Temas](docs/img/temas.png)

### Tamaños
![Tamaños](docs/img/tamanos.png)
![Grande y Tarjeta en otros temas](docs/img/mas-temas.png)

### Buscador y playlists
![Buscador](docs/img/buscador.png)

### Letras, acordes y cuenta
![Paneles](docs/img/paneles.png)

### Video dentro del widget
| Panel bajo los controles | Pantalla completa |
|---|---|
| ![Video en panel](docs/img/video-panel.png) | ![Video en pantalla completa](docs/img/video-pantalla-completa.png) |

*Las capturas usan datos de ejemplo y un video de prueba.*

## Cómo funciona
YouTube Music no tiene una API pública para controlar la reproducción, así que TubeWidget abre **music.youtube.com** (y **www.youtube.com** para los videos) en una vista oculta de Electron con su propia sesión guardada en el PC. Esa página es la que reproduce:

- el estado se lee de la **Media Session** y del elemento `<video>`;
- los controles pulsan los botones de la propia página mediante scripts en un **mundo aislado**;
- la búsqueda, las playlists y “Me gusta” usan la API interna de la página (la misma que usa el sitio), sin claves de API ni cuotas.

No bloquea anuncios ni se salta ninguna restricción de YouTube. La sesión de YouTube queda solo en tu PC (`%APPDATA%\TubeWidget`) y nunca se envía a otro sitio.

**Iniciar sesión**: desde el widget, con Google. Si Google bloquea el inicio de sesión dentro de la app, TubeWidget reintenta con un método alternativo y, si tampoco funciona, ofrece importar la sesión desde tu navegador. Detalles en [LEEME.md](LEEME.md).

## Compilar
Requiere Node.js 20 o superior.

```bash
npm install
npm start          # ejecutar en desarrollo
npm run dist       # portable + instalador en dist/
```

`npm run dist` genera el portable con electron-builder, aplica el ícono y los datos del `.exe` con [resedit](https://github.com/jet2jet/resedit-js) y arma el instalador NSIS con `build/installer.nsi`.

### Estructura
```
src/main.js            proceso principal: ventana, bandeja, atajos, ajustes, letras, acordes, video
src/engine.js          página oculta de YouTube / YouTube Music (reproducción, estado, video)
src/yt/page.js         scripts del mundo aislado (leer estado, pulsar botones, modo solo video)
src/yt/innertube.js    búsqueda, detalle, cola, playlists y “Me gusta”
src/yt/parse.js        lectura de las respuestas de YouTube
src/renderer/          interfaz del widget
src/overlay/           letras en pantalla
src/chords/, src/cifra acordes de guitarra (Cifra Club)
test/                  entorno simulado para capturas (Playwright) y página falsa de YouTube
```

## Aviso
TubeWidget es un proyecto personal sin relación con YouTube ni con Google. YouTube y YouTube Music son marcas de Google LLC. Letras de [LRCLIB](https://lrclib.net) y acordes de [Cifra Club](https://www.cifraclub.com).

## Licencia
[MIT](LICENSE) · Diseñado por Meinmundy
