# Nuedu frente a otras aplicaciones de apuntes

Estado a 1 de enero de 2027. Complementa a `PARIDAD.md` (Notion y Obsidian, enlaces, paleta, plantillas, callouts, vista dividida, diagramas): aquí no se repite.

Marcas: **sí**, **no**, **~** (parcial, plugin o de pago), **?** (no verificado). Los números remiten a las fuentes. **?** no significa que falte la función. No se ha probado ninguna aplicación: todo sale de documentación, repositorios y resultados de búsqueda. No se han usado artículos ni preprints.

## Tabla

| App | Licencia | Linux | Offline | Semántica / autoetiquetas | Mano / reconoc. | LaTeX | PDF | Repaso |
|---|---|---|---|---|---|---|---|---|
| Nuedu | GPL-3.0 | sí | sí | no / no | no / no (OCR de captura) | sí (KaTeX, sin mhchem) | visor, importar | sí (SM-2, exámenes) |
| Obsidian | propietaria, gratis [1] | sí [2] | sí | ~ plugin [3][4] | ~ plugins [5][6] | sí (MathJax) [?] | visor [?] | ~ plugin [8] |
| ↳ Smart Connections | source-available propia [4] | sí [?] | sí, modelo local [4] | relacionadas y búsqueda [4] | – | – | – | – |
| ↳ Excalidraw | AGPL-3.0 [5] | sí [?] | sí; OCR en nube opcional [5] | – | dibujo / ~ OCR [5] | fórmulas [5] | exporta [5] | – |
| ↳ Ink | CC BY-NC-ND 4.0, no libre [6] | sí [?] | sí [?] | – | sí / ? [6] | no reconoce [?] | – | – |
| Notion | propietaria [?] | sin app oficial [10] | ~ solo apps [9] | ~ IA en nube [11][12] | ? | KaTeX [13] | visor [?] | no nativo, plantillas [14] |
| Logseq 2.0 (beta) | AGPL-3.0 [15] | sí [15] | sí | local, desactivada por defecto [16][17] | pizarra dudosa en DB [?] | sí [?] | anotación [15][18] | FSRS [16][18] |
| Joplin 3.7 | AGPL-3.0+ (salvo subcarpetas) [19] | sí | sí | local (~140 MB) [20] / ? | dibujo [22] / ? | KaTeX, mhchem [21] | visor [?] | ? |
| Anytype | Any Source Available 1.0 [23] | sí [?] | sí [?] | ? | ? | sí [24] | ? | ? |
| OneNote | propietaria [?] | no [?] | ~ [?] | búsqueda en tinta, imagen y audio [25] | sí / texto y mates [25][26] | editor propio [?] | impresión [?] | ? |
| Goodnotes | propietaria | no [?] (Windows, web, Android) [28] | ? | preguntar a las notas, IA [27] | sí / sí [27][28] | ? | anotación [?] | sí, repetición espaciada [29] |
| Notability | propietaria | no, solo Apple [30] | ? | chat con notas [30] | sí / sí, conversión de mates [30] | salida LaTeX [?] | anotación [30] | sí, IA y repaso [30] |
| Xournal++ | GPL-2.0 [31] | sí | sí [?] | no [?] | sí / no [32] | sí, con LaTeX instalado [32] | anotación [32] | no [?] |
| Rnote | GPL-3.0 [33] | sí | sí [?] | no [?] | sí / no [?] | no [?] | importa y exporta [34] | no [?] |
| Saber | GPL-3.0 [35] | sí [?] | sí [?] | no [?] | sí / no [?] | no [?] | ~ [36] | no [?] |
| Zettlr | GPL-3.0 [37] | sí | sí [?] | no, texto completo [38] | no | sí, vía Pandoc [38] | visor [?] | no [?] |
| Typora | de pago, unos 15 USD [39] | sí [39] | sí [?] | no [?] | no | MathJax, mhchem [39] | exporta [?] | no [?] |
| Mem | **cierra el 15-01-2027**, solo lectura desde el 18-12-2026 [40] | – | – | autoorganización en nube [?] | – | – | – | – |
| Reflect Open | MIT [41][42] | no (Mac, iPhone) [42] | sí | semántica local en Mac [42] | ? | ? | adjuntos [42] | ? |
| Capacities | propietaria [?] | sí [43] | ~ [44] | autoetiquetas en nube [43] / semántica ? | ? | fórmulas en línea [45] | ? | no [46] |

### Multimedia y gráficas

- Nuedu: imágenes, audio y vídeo con marcas de tiempo, gráficas desde texto (barras, líneas, puntos).
- Obsidian: incrusta ficheros y notas con `![[ ]]` [7]; Mermaid [?]; Bases da vistas de tabla, tarjetas, kanban y mapa [47].
- Joplin: Mermaid [21].
- Xournal++ y Notability: audio grabado junto a lo escrito; en Notability, tocar una línea reproduce ese momento [30][32].
- OneNote: grabación de audio y vídeo, con búsqueda en el audio (desactivada por defecto) [25].
- Resto: sin revisar.

## Qué distingue a Nuedu

Dentro de lo revisado:

- Asignaturas, parciales con fecha y cuenta atrás sin configurar nada.
- Tarjetas sacadas de los apuntes sin IA ni red, más simulacros de examen con reloj y penalización. Goodnotes y Notability generan tarjetas con IA propietaria [29][30]; no se ha encontrado simulacro equivalente en las demás [?].
- Notas guardadas como Markdown en una carpeta, con licencia libre y Linux. Logseq DB ha pasado a SQLite [48]; Rnote usa formato propio, aún inestable [34].
- Artículos por DOI o PubMed convertidos en nota.

Donde queda por detrás, además de lo que recoge `PARIDAD.md`: escritura a mano, anotación de PDF, búsqueda por significado y móvil o tableta.

## Qué tomar de cada una (por prioridad)

Orden por utilidad para estudiar entre coste. El coste es una estimación, no medida.

| # | Idea | De quién | Coste | Notas |
|---|---|---|---|---|
| 1 | Activar `mhchem` de KaTeX (química) | Joplin, Typora [21][39] | Muy bajo | KaTeX ya es dependencia y no se importa `mhchem`. Cubrir también PDF, HTML y tablas. |
| 2 | FSRS en lugar de SM-2 | Logseq [16] | Bajo a medio | Hay que migrar `repaso.json` sin perder progreso. Comparar antes la ventaja real: aquí no verificada. |
| 3 | «Notas relacionadas» y sugerencia de `etiquetas` sin modelo | Smart Connections, Capacities [4][43] | Medio | Propuesta propia: TF-IDF en `nuedu-core`, sin dependencias ni descargas. Sugerir, no escribir solo. |
| 4 | Manuscrito por interoperabilidad: abrir y previsualizar `.xopp`, `.rnote` o PDF en la app externa desde la nota | Xournal++, Rnote [32][34] | Bajo a medio | Evita hacer un motor de tinta. La previsualización exige exportar a PDF o imagen. |
| 5 | Anotar el PDF (subrayado con enlace desde la nota) | Logseq, Xournal++ [18][32] | Medio a alto | Guardar anotaciones sin modificar el PDF del profesorado. |
| 6 | Grabar audio de clase con marcas al escribir | Notability, Xournal++ [30][32] | Medio | Reutiliza las marcas de tiempo del visor. Avisar del permiso para grabar. |
| 7 | Búsqueda semántica local opcional | Joplin, Logseq, Reflect [20][17][42] | Alto | Añade modelo (Joplin: unos 140 MB) y runtime. Solo si el punto 3 no basta; quizá como plugin. |
| 8 | Imagen de ecuación a LaTeX, en local | plugin LaTeX-OCR [49] | Alto | Encaja con el OCR de captura; `tesseract` no está pensado para fórmulas [?]. Requiere modelo aparte. |
| 9 | Exportar bibliografía (BibTeX) de los artículos guardados | Zettlr [38] | Bajo | Útil para trabajos; no tanto para estudiar. |
| 10 | Importar tarjetas existentes | Notability [30] | Bajo | Formato concreto (Anki, CSV) por decidir [?]. |

No conviene copiar: IA en servidor (Notion, Capacities, Goodnotes), formatos propios de tinta ni un motor de escritura a mano completo. Los reconocedores de Notability son de MyScript, un componente comercial [30].

Precaución de licencias: Smart Connections e Ink no son libres [4][6]; tomar ideas, no código. El código GPL-2.0 de Xournal++ solo es compatible con GPL-3.0 si es «o posterior»; no se ha comprobado [?].

## Pendiente de verificar

- Soporte real en Linux, precios y modo offline de las apps propietarias.
- Pizarras en Logseq DB: no aparece código de pizarra en `src/` del repositorio, lo que no prueba que se hayan retirado.
- Búsqueda semántica en Anytype y Capacities; etiquetado automático en Joplin.
- Celdas marcadas con **?** y los datos que solo proceden de resultados de búsqueda (ver abajo).

## Fuentes

Consultadas el 1-1-2027. (r) página o fichero leído, o API de GitHub; (b) solo extracto de buscador, menos fiable.

1. (b) https://obsidian.md/blog/free-for-work/
2. (r) https://obsidian.md/download
3. (r) https://obsidian.md/help/plugins/search (búsqueda nativa por palabras)
4. (r) https://github.com/brianpetro/obsidian-smart-connections
5. (r) https://github.com/zsviczian/obsidian-excalidraw-plugin
6. (r) https://github.com/daledesilva/obsidian_ink
7. (r) https://github.com/obsidianmd/obsidian-help/blob/master/en/Linking%20notes%20and%20files/Embed%20files.md
8. (b) https://github.com/st3v3nmw/obsidian-spaced-repetition
9. (b) https://www.notion.com/help/use-pages-offline
10. (b) https://snapcraft.io/notion-desktop (cliente no oficial)
11. (b) https://www.notion.com/help/autofill
12. (b) https://www.notion.com/help/notion-ai-faqs
13. (b) https://www.notion.com/help/math-equations
14. (b) https://www.notion.com/templates/flashcards
15. (r) https://github.com/logseq/logseq
16. (b) https://discuss.logseq.com/t/logseq-db-changelog/30013
17. (r) https://github.com/logseq/logseq/blob/master/src/electron/electron/embedding_server.cljs
18. (r, listado de ficheros) https://github.com/logseq/logseq/tree/master/src/main/frontend/extensions
19. (r) https://github.com/laurent22/joplin
20. (r) https://github.com/laurent22/joplin/blob/dev/readme/apps/ai_semantic_search.md
21. (r) https://joplinapp.org/help/apps/markdown
22. (b) https://joplinapp.org/help/about/changelog/desktop/
23. (r) https://github.com/anyproto/anytype-ts
24. (b) https://doc.anytype.io/anytype/create/editor/inline-latex
25. (b) https://support.microsoft.com/en-us/office/search-notes-in-onenote-539c3b56-accb-4e16-834d-61a6252ad65b
26. (b) https://support.microsoft.com/en-us/education/onenote/create-math-equations-using-ink-or-text-with-math-assistant-in-onenote
27. (b) https://www.goodnotes.com/for-ai-assistants
28. (b) https://www.goodnotes.com/blog/2026-wrapped
29. (b) https://support.goodnotes.com/hc/en-us/articles/7353742985487-Study-with-Smart-Learn
30. (r) https://apps.apple.com/us/app/id360593530
31. (r) https://github.com/xournalpp/xournalpp/releases/tag/v1.3.8
32. (r) https://github.com/xournalpp/xournalpp
33. (r) https://github.com/flxzt/rnote/releases/tag/v0.14.2
34. (r) https://github.com/flxzt/rnote
35. (r) https://github.com/saber-notes/saber/releases/tag/v1.38.0
36. (r) https://github.com/saber-notes/saber
37. (r) https://github.com/Zettlr/Zettlr/releases/tag/v4.11.1
38. (r) https://github.com/Zettlr/Zettlr
39. (b, terceros) https://toolradar.com/tools/typora y https://typora.io/releases/stable
40. (r) https://get.mem.ai/pricing
41. (r) https://github.com/team-reflect/reflect-open
42. (r) https://reflect.app/blog/reflect-open
43. (b) https://capacities.io/product
44. (b) https://docs.capacities.io/reference/export
45. (b) https://developers.capacities.io/api/concepts/text-tokens
46. (b, comparativa del propio fabricante) https://capacities.io/compare/logseq
47. (r) https://github.com/obsidianmd/obsidian-help/blob/master/en/Bases/Introduction%20to%20Bases.md
48. (b, terceros) https://logseq.org/guide/logseq-db/
49. (b) https://community.obsidian.md/plugins/latexocr
