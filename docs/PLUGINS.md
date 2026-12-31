# Plugins de Nuedu (API 1)

Un plugin es una carpeta con una página web (JavaScript o WASM, luego cualquier lenguaje que compile a WASM). Ejemplo completo en `examples/plugins/contador/`.

Se instala en **Ajustes > Plugins > Instalar desde carpeta…**. Nuedu copia la carpeta a sus datos de aplicación (`<datos de la app>/plugins/<id>`). Nunca se cargan plugins desde la bóveda: abrir una carpeta compartida no ejecuta código.

Si un plugin cuelga la app, ciérrala y arranca con `nuedu --sin-plugins`.

## `plugin.json`

```json
{ "id": "contador", "nombre": "Contador de palabras", "version": "1.0.0", "api": 1,
  "entrada": "index.html", "permisos": ["nota.leer", "nota.escribir"] }
```

- `id`: `[a-z0-9-]`, de 1 a 40 caracteres. Instalar otro con el mismo `id` lo actualiza y conserva sus datos.
- `entrada`: un `.html` dentro de la carpeta.
- Sin enlaces simbólicos, hasta 20 MB y 1000 archivos.

## Permisos

Se aceptan al activar el plugin. Tras instalarlo, actualizarlo o cambiar sus permisos queda desactivado hasta aceptarlos otra vez.

| Permiso | Da acceso a |
|---|---|
| `nota.leer` | `nota.leer()` y los eventos |
| `nota.escribir` | `nota.insertar(texto)`, `nota.reemplazar(texto)` |
| `boveda.leer` | `boveda.listar()`, `boveda.leer(ruta)` |
| `boveda.escribir` | `boveda.crear(nombre, contenido, carpeta?)` |

## API

La página carga `<script src="nuedu-sdk.js"></script>` (lo sirve la app) y usa `window.nuedu`. Todo devuelve promesas; las rutas son relativas a la bóveda.

- `nota.leer()`: `{ ruta, contenido }` de la nota activa o de la última, o `null`.
- `nota.insertar(texto)` en el cursor (sustituye la selección); `nota.reemplazar(texto)` cambia la nota entera. Se pueden deshacer en el editor.
- `boveda.listar()`, `boveda.leer(ruta)`, `boveda.crear(nombre, contenido, carpeta)`. Crear nunca sobrescribe.
- `ui.comando(id, titulo, fn)`: añade una entrada al menú contextual del editor (hasta 20). `ui.panel()`: abre la pestaña del plugin. `ui.aviso(texto)`: barra de estado.
- `datos.leer()`, `datos.guardar(valor)`: JSON propio del plugin, hasta 1 MB.
- `on("nota-abierta" | "nota-guardada", ({ ruta }) => …)`.

## Aislamiento

Cada plugin es un `<iframe sandbox="allow-scripts">` servido por `nuedu-plugin://` con su propia CSP: origen opaco, sin red, sin `localStorage`, sin acceso a la app ni a sus comandos. Solo habla con ella por `postMessage`, y la app comprueba el permiso en cada mensaje.

Por la CSP, el JavaScript y los estilos van en ficheros del plugin (los estilos en línea se admiten, los `<script>` en línea no). El WASM se carga con `fetch` de un fichero propio. Si el plugin intenta navegar a otra página, se descarga.

Para comprobar el aislamiento, instala `examples/plugins/hostil/`, actívalo y ábrelo desde el menú del editor: todas las líneas deben decir «bloqueado», y su botón de navegación debe cerrar el plugin sin cargar ninguna web.

### Límites conocidos

- Un bucle infinito puede congelar la app: el iframe comparte proceso.
- WebRTC: en WebKitGTK está desactivado por defecto; en Windows y macOS la CSP no garantiza bloquearlo, así que un plugin podría sacar lo que se le permita leer. Instala solo plugins de confianza.
- Windows: WebView2 inyecta el script de Tauri en todos los marcos. La barrera es que el iframe no puede conectar con el IPC. **Sin comprobar en Windows**: antes de publicar, el plugin hostil debe decir «IPC de Tauri: bloqueado».

Lo que un plugin escribe (`nota.insertar`, `nota.reemplazar`, `boveda.crear`) no puede añadir direcciones web que no estuvieran ya en la nota: el editor carga las imágenes remotas fuera de la CSP del plugin.
