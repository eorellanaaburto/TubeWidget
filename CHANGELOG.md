# Cambios

## 1.0.1 — 2026-12-02
### Corregido
- **Inicio de sesión con Google bloqueado** (“No se ha podido iniciar sesión · el navegador o la aplicación pueden no ser seguros”).
  La 1.0.0 cambiaba el identificador del navegador para toda la sesión, y Google detectaba que no coincidía con los
  datos de navegador (“client hints”) que se envían junto con él. Ahora la ventana de inicio de sesión usa el
  identificador propio de Chromium; solo la página oculta que reproduce se presenta como Chrome.

### Agregado
- Si Google rechaza el inicio de sesión, la app reintenta sola con el método alternativo y, si tampoco funciona,
  abre el **Plan B** (importar la sesión desde tu navegador) mostrando el motivo.
- El registro de diagnóstico anota qué método de inicio de sesión se usó y qué respondió Google
  (solo nombres de encabezados, nunca cookies).

## 1.0.0 — 2026-12-02
Primera versión.
- Widget flotante, transparente y siempre encima, con arrastre manual; anclado arriba o flotante.
- Temas Glass, YouTube, YouTube Music y Claro; tamaños Grande, Tarjeta mini, Normal, Pequeño, Extra pequeño, Gota y Redondo.
- Reproducción con music.youtube.com / www.youtube.com en una vista oculta con sesión persistente.
- Cola de reproducción desplegable con salto a cualquier tema.
- Buscador de canciones, videos, artistas, álbumes, playlists y podcasts, con vista de detalle y tus playlists.
- “Me gusta”, agregar a una playlist y crear una playlist privada con lo que suena.
- Video dentro del widget: panel y pantalla completa (la propia vista de YouTube, no una captura).
- Letras sincronizadas en pantalla (LRCLIB) configurables, 0,5 s antes por defecto con ajuste fino.
- Acordes de guitarra de Cifra Club alineados con la letra, con panel y diagrama.
- Bandeja del sistema, atajos globales, inicio con Windows, recordar posición/tamaño/tema y registro de diagnóstico.
- Una versión nueva reemplaza sola a una más antigua que esté abierta.
