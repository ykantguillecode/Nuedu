# Nuedu frente a Notion y Obsidian

Referencia: estado conocido de ambos productos en 2026. Quedan fuera, por decisión de proyecto, todas las funciones en la nube (sincronización, publicación web, colaboración en tiempo real, IA en servidor, API remota, cuentas).

## Comparativa

Leyenda: ✅ completo · ◐ parcial o mediante plugin · ❌ no tiene

| Área | Nuedu (rama de desarrollo) | Obsidian | Notion |
|---|---|---|---|
| Datos locales en Markdown | ✅ | ✅ | ❌ (exporta) |
| Funciona sin conexión | ✅ | ✅ | ◐ |
| Código abierto | ✅ | ❌ | ❌ |
| Live preview | ✅ | ✅ | ✅ (editor de bloques) |
| Tablas editables en la celda | ✅ | ✅ | ✅ |
| LaTeX | ✅ | ✅ | ✅ |
| Gráficas desde texto | ◐ barras, líneas, puntos; también desde un boceto a mano | ◐ Mermaid y plugins | ◐ sobre bases de datos |
| Diagramas (Mermaid) | ❌ | ✅ | ✅ |
| Imágenes pegadas o arrastradas | ✅ | ✅ | ✅ |
| Asignaturas y parciales | ✅ nativo | ◐ a mano o plugins | ◐ plantillas y bases de datos |
| Fechas de examen y cuenta atrás | ✅ | ◐ plugins | ◐ |
| Importar PDF a texto | ✅ | ◐ plugins | ◐ |
| Visor y anotación de PDF | ◐ visor, sin anotar | ◐ visor, sin anotar | ◐ visor |
| Exportar a PDF | ✅ nota o carpeta | ✅ nota | ✅ |
| Esquema / mapa mental de la nota | ✅ | ◐ esquema; mapa con plugin | ◐ índice |
| Enlaces `[[ ]]` y retroenlaces | ❌ | ✅ | ✅ |
| Grafo | ❌ | ✅ | ❌ |
| Apertura rápida y paleta de órdenes | ❌ | ✅ | ✅ |
| Repaso espaciado y simulacros de examen | ✅ a partir de la nota | ◐ plugins | ◐ plantillas |
| OCR de una zona de la pantalla | ✅ | ◐ plugins | ❌ |
| Buscar notas desde el sistema | ◐ KRunner y GNOME (deb/rpm) | ❌ | ❌ |
| Plantillas | ❌ | ✅ | ✅ |
| Callouts | ❌ | ✅ | ✅ |
| Vista dividida | ❌ | ✅ | ◐ panel lateral |
| Lienzo infinito de tarjetas | ❌ | ✅ Canvas | ❌ |
| Notas a mano (SVG) | ◐ lápiz con presión, sin probar en hardware | ◐ plugins | ❌ |
| Búsqueda por significado y etiquetas sugeridas | ✅ local, con modelo opcional | ◐ plugins | ◐ IA en servidor |
| Vídeo, audio y PDF dentro de la nota | ✅ | ✅ | ✅ |
| Documentos `.tex` completos | ✅ con Tectonic o latexmk | ❌ | ❌ |
| Bases de datos y vistas | ❌ | ◐ Bases | ✅ |
| Plugins y temas | ◐ plugins aislados, sin temas | ✅ | ❌ |
| Apps móviles | ❌ | ✅ | ✅ |
| Windows y macOS | ❌ (solo Linux probado) | ✅ | ✅ |

**Dónde gana Nuedu:** organización académica sin configurar plugins, importación de PDF del profesorado, exportación de apuntes y una app pequeña.

**Dónde pierde:** enlaces entre notas, navegación por teclado, plantillas y plataformas.

## Plan de paridad

Orden por valor para estudiar dividido por coste. Cada fase se cierra con su criterio antes de empezar la siguiente.

| Fase | Función | Criterio de cierre | Esfuerzo |
|---|---|---|---|
| 1 | Enlaces `[[nota]]`, autocompletado y retroenlaces | Renombrar una nota actualiza sus enlaces | Medio |
| 1 | Apertura rápida y paleta de órdenes (Ctrl+P) | Toda acción y nota accesible sin ratón | Bajo |
| 2 | Plantillas (clase, práctica, resumen) | Nota nueva desde plantilla con fecha y asignatura | Bajo |
| 2 | Callouts (definición, teorema, ojo, examen) | Se ven en editor, PDF y HTML | Bajo |
| 2 | Calendario de exámenes de todas las asignaturas | Vista única ordenada por fecha | Bajo |
| 3 | Vista dividida (dos notas, o nota y esquema) | Cada panel conserva cursor e historial | Medio |
| 3 | Visor de PDF junto a la nota (ya hay visor en pestaña) | Abrir la diapositiva de origen al lado | Medio |
| 4 | Diagramas sencillos (flujo) | Bloque de texto, sin cargar Mermaid completo | Medio |
| 4 | Menú superior Archivo/Editar/Ver y marco de ventana propio | Mismas acciones y atajos que el resto | Medio |
| 4 | Windows y macOS | Probar en equipos reales (ya hay build y CI) | Medio |

## Descartado

- **Bases de datos tipo Notion:** complejidad muy alta y poco uso al tomar apuntes.
- **Tienda de plugins:** los plugins se instalan desde una carpeta (ver `docs/PLUGINS.md`).
- **Grafo global:** vistoso, casi sin uso para estudiar.
- **Editor de bloques:** rompe el Markdown portable; arrastrar secciones desde el esquema cubre el caso.
- **Todo lo que dependa de la nube.**
