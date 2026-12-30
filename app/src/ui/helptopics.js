// Los temas de la Ayuda: uno por función, con los pasos y una captura de la app con notas de ejemplo.
// Cada tema es [icono, título, pasos (texto o lista), imagen (URL, opcional), en la bienvenida]. La web añade los suyos en window.jnHelpTopics.
import { es } from './helptext.js';

const SHOTS = ['de', 'en', 'es', 'fr', 'it', 'ja', 'ko', 'pt-BR', 'zh-Hans'];
const picture = name => new URL(`help/${SHOTS.includes(document.documentElement.lang) ? document.documentElement.lang : 'en'}/${name}.jpg`, import.meta.url).href;

export const helpTopics = () => [
  ['📚', es('Cuadernos, secciones y páginas', 'Notebooks, Sections and Pages'), [
    es('Pulsa «Nuevo» y «Nuevo cuaderno».', 'Click “New”, then “New Notebook”.'),
    es('Con el botón derecho sobre el cuaderno: «Nueva sección», renombrar, color, portada, mover, combinar o eliminar.', 'Right-click the notebook for “New Section”, rename, color, cover, move, combine or delete.'),
    es('Con el botón derecho sobre una página: favorita, etiqueta, duplicar, subpágina, mover de sección o eliminar.', 'Right-click a page for favorite, label, duplicate, subpage, move to another section or delete.'),
    es('Arrastra una tarjeta sobre otra de la misma sección para cambiar el orden.', 'Drag a card onto another in the same section to reorder.'),
  ], picture('biblioteca')],
  ['➕', es('Crear una nota', 'Create a Note'), [
    es('«Nota rápida» o doble clic en «Nuevo».', '“Quick Note”, or double-click “New”.'),
    es('Un clic en «Nuevo» ofrece cuaderno, pizarra, importar, plantillas, planificadores y carpeta.', 'One click on “New” offers notebook, whiteboard, import, templates, planners and folder.'),
    es('Para ordenar cuadernos en carpetas: «Nueva carpeta», y en el cuaderno «Mover a carpeta…».', 'To file notebooks: “New Folder”, then “Move to Folder…” on the notebook.'),
  ], picture('nuevo')],
  ['📥', es('Organizar: favoritos, etiquetas, subpáginas y combinar', 'Organize: Favorites, Labels, Subpages and Merge'), [
    es('Con el botón derecho sobre una página: «Marcar como favorita», «Etiqueta de color», «Nueva subpágina», «Mover a una sección» o «Combinar en».', 'Right-click a page: “Favorite”, “Color Label”, “New Subpage”, “Move to Section” or “Combine Into”.'),
    es('Las favoritas y las últimas abiertas están en «Favoritos» y «Recientes».', 'Favorites and recently changed pages are under “Favorites” and “Recent”.'),
    es('«Entrada» es la bandeja para lo que aún no tiene sitio.', '“Inbox” is the tray for what has no place yet.'),
  ], picture('menu-tarjeta')],
  ['⬜️', es('Pizarras, plantillas y planificadores', 'Whiteboards, Templates and Planners'), [
    es('En «Nuevo»: «Pizarra» abre una hoja sin límites; las pizarras se reúnen en «Pizarras».', 'In “New”: “Whiteboard” opens an endless sheet; they are listed under “Whiteboards”.'),
    es('«Desde una plantilla» parte de un modelo; en una nota, ⋯ y «Guardar como plantilla» crea el tuyo.', '“From a Template” starts from a model; in a note, ⋯ then “Save as Template” makes your own.'),
    es('«Planner» crea días sueltos y «Planificador anual (PDF)» un año entero enlazado.', '“Planner” creates single days and “Year planner” a whole linked year.'),
  ], picture('pizarra')],
  ['📤', es('Importar desde otras apps', 'Import from Other Apps'), [
    es('En «Nuevo», «Importar notas» trae PDF, imágenes, texto, Markdown, HTML y exportaciones de otras apps de notas.', 'In “New”, “Import Notes” brings PDFs, images, text, Markdown, HTML and exports from other note apps.'),
  ], picture('nuevo')],
  ['⌨️', es('Escribir con teclado', 'Typing'), [
    es('En la nota, elige «Teclado». La barra tiene letra, tamaño, negrita, listas, casillas, alineación, estilos y tablas.', 'In the note choose “Type”. The bar has font, size, bold, lists, checkboxes, alignment, styles and tables.'),
    es('Escribe / al empezar un renglón para insertar títulos, listas, citas, código, divisores o ecuaciones.', 'Type / at the start of a line to insert headings, lists, quotes, code, dividers or equations.'),
    es('Las tablas se crean con ⊞. Pulsa una celda para editarla; con el botón derecho puedes unirla o darle color.', 'Create tables with ⊞. Click a cell to edit it; right-click to merge or color it.'),
  ], picture('teclear'), true],
  ['✏️', es('Escribir a mano', 'Handwriting'), [
    es('Elige «Escribir». En la barra están deshacer, rehacer, los lápices, el resaltador, el borrador, el lazo e insertar espacio.', 'Choose “Write”. The bar has undo, redo, the pens, highlighter, eraser, lasso and insert space.'),
    es('Elige grosor y color en la barra. Con el botón derecho sobre la hoja salen las herramientas y los deslizadores de grosor y presión.', 'Pick width and color in the bar. Right-click the page for the tools and the thickness and pressure sliders.'),
    es('Mantén quieto al final de un trazo para convertirlo en figura. El engranaje cambia la posición de la barra y las herramientas visibles.', 'Hold still at the end of a stroke to make a shape. The gear changes the bar position and visible tools.'),
    es('📏 pone una regla. Con dos dedos en un panel táctil o pantalla pasas de página.', '📏 shows a ruler. Swipe with two fingers on a touchpad or screen to turn pages.'),
  ], picture('escribir'), true],
  ['➰', es('Seleccionar lo escrito', 'Selecting Handwriting'), [
    es('Elige el lazo y rodea trazos u objetos.', 'Choose the lasso and circle strokes or objects.'),
    es('Con lo elegido puedes cortar, copiar, pegar y duplicar; las esquinas cambian el tamaño y el tirador lo gira. Para pegar en otra página, mantén pulsado donde lo quieras o usa Insertar.', 'With a selection you can cut, copy, paste and duplicate; the corners resize it and the round grip turns it. To paste on another page, press and hold where you want it, or use Insert.'),
    es('En «Más»: crear un sticker, copiar o guardar como imagen, traer al frente, enviar atrás e igualar tu letra. Con el teclado: Ctrl+C, X, V, D y Supr.', 'Under “More”: create a sticker, copy or save as a picture, bring to front, send to back and even out your writing. On the keyboard: Ctrl+C, X, V, D and Delete.'),
    es('Al ordenar objetos, cada conector tiene puntos para mover sus extremos y uno en medio para doblarlo, curvarlo o borrarlo.', 'While arranging objects, each connector has points to move its ends and one in the middle to bend, curve or delete it.'),
    es('En cuadros de texto y notas, «- » hace una viñeta y ==texto== se resalta. Una dirección web escrita sola se vuelve enlace.', 'In text boxes and notes, “- ” makes a bullet and ==text== is highlighted. A web address typed on its own becomes a link.'),
    es('Aparecen «Duplicar», color, alinear y «Eliminar»; arrastra la selección para moverla.', 'You get “Duplicate”, color, align and “Delete”; drag the selection to move it.'),
    es('En el engranaje eliges lazo libre o rectángulo, y qué selecciona.', 'The gear switches between free and rectangle lasso, and what it selects.'),
  ], picture('seleccionar')],
  ['◻️', es('Figuras, imágenes y objetos', 'Shapes, Pictures and Objects'), [
    es('Pulsa «Añadir a la página»: cuadro de texto, nota adhesiva, cinta para tapar, foto, stickers, figuras, enlace, comentario o índice.', 'Click “Add to Page”: text box, sticky note, tape, photo, stickers, shapes, link, comment or table of contents.'),
    es('Con «Mover objetos» los arrastras y cambias de tamaño.', 'With “Arrange Objects” you drag and resize them.'),
    es('Con el botón derecho sobre una figura puedes añadir otra conectada o conectarla con una existente.', 'Right-click a shape to add a connected one or connect it to another.'),
  ], picture('agregar')],
  ['❏', es('Capas', 'Layers'), [
    es('En «Escribir», pulsa ❏ y «Nueva capa».', 'In “Write”, click ❏, then “New Layer”.'),
    es('En el mismo menú eliges en cuál escribes y cuáles se ven.', 'The same menu picks the layer you write on and which ones show.'),
  ], picture('capas')],
  ['⭐️', es('Stickers y fuentes propios', 'Your Own Stickers and Fonts'), [
    es('«Añadir a la página» y «Biblioteca de stickers»: busca, ordena en colecciones y añade los tuyos en «Mías».', '“Add to Page”, then “Sticker Library”: search, group in collections and add your own under “Mine”.'),
    es('En el menú de letra o en un cuadro de texto, «Importar fuente» añade un archivo TTF u OTF.', 'In the font menu or in a text box, “Import Font” adds a TTF or OTF file.'),
  ], picture('stickers')],
  ['🔗', es('Enlaces y comentarios', 'Links and Comments'), [
    es('«Añadir a la página» y «Enlace» lleva a una dirección o a otra página.', '“Add to Page”, then “Link”, goes to an address or another page.'),
    es('«Comentario» deja una nota al margen de la hoja.', '“Comment” leaves a remark on the page.'),
  ], picture('agregar')],
  ['📎', es('Documentos y archivos', 'Documents and Files'), [
    es('Usa «Importar archivo», suelta el archivo en la biblioteca o, en una nota, ⋯ y «Adjuntar archivo».', 'Use “Import File”, drop the file on the library, or in a note choose ⋯, then “Attach File”.'),
    es('Con PDF, Word, Excel, PowerPoint o RTF se pregunta cómo agregarlo: texto editable, páginas para escribir encima (solo PDF) o adjunto.', 'For PDF, Word, Excel, PowerPoint or RTF you are asked how: editable text, pages to write on (PDF only) or attachment.'),
  ], picture('documento'), true],
  ['📑', 'PDF', [
    es('Abre el PDF y escribe encima con los mismos lápices.', 'Open the PDF and write on it with the same pens.'),
    es('▦ organiza las páginas, ▥ muestra miniaturas y «T↔» permite seleccionar texto.', '▦ organizes pages, ▥ shows thumbnails and “T↔” lets you select text.'),
    es('«Exportar» guarda el PDF con tu escritura o con anotaciones editables.', '“Export” saves the PDF with your handwriting or with editable annotations.'),
  ], picture('pdf')],
  ['📄', es('Papel, tamaño y páginas', 'Paper, Size and Pages'), [
    es('En ⋯ elige «Papel», «Color del papel», «Tamaño de página» y el interlineado.', 'In ⋯ choose “Paper”, “Paper Color”, “Page Size” and line spacing.'),
    es('Allí también añades una página antes, después o al final, la copias o abres «Todas las páginas».', 'There you can also add a page before, after or at the end, copy it, or open “All Pages”.'),
  ], picture('menu-pagina')],
  ['▦', es('Panel de páginas', 'Pages Panel'), [
    es('Pulsa ▦ sobre la nota: miniaturas, esquema, marcadores y grabaciones.', 'Click ▦ above the note: thumbnails, outline, bookmarks and recordings.'),
    es('«Añadir o copiar…» crea, copia o pega páginas.', '“Add or copy…” creates, copies or pastes pages.'),
  ], picture('paginas')],
  ['🎙', es('Grabar audio', 'Record Audio'), [
    es('Pulsa «Grabar» sobre la nota y vuelve a pulsar para detener.', 'Click “Record” above the note and click again to stop.'),
    es('Cada grabación se puede reproducir, limpiar de ruido (✨), renombrar o quitar.', 'Each recording can be played, cleaned of noise (✨), renamed or removed.'),
    es('Mientras suena, elige «Mientras suena» para destacar lo escrito, verlo escribirse o mostrar todo.', 'While it plays, “While Playing” highlights what was written, writes it as it was written or shows everything.'),
    es('Aquí no se transcribe: solo se ven las transcripciones que llegan del iPhone o iPad.', 'There is no transcription here: you only see transcripts that arrive from iPhone or iPad.'),
  ], picture('teclear')],
  ['🔎', es('Buscar, temas y carpetas inteligentes', 'Search, Tags and Smart Folders'), [
    es('Escribe en «Buscar» para encontrar texto en notas y PDF.', 'Type in “Search” to find text in notes and PDFs.'),
    es('Escribe #tema en una nota y aparecerá en «Temas».', 'Write #tag in a note and it appears under “Tags”.'),
    es('«Nueva carpeta inteligente» reúne sola las notas por texto, tema o fecha.', '“New Smart Folder” gathers notes by text, tag or date.'),
  ], picture('buscar')],
  ['✅', es('Tareas, calendario y líneas marcadas', 'Tasks, Calendar and Marked Lines'), [
    es('Una casilla (☐ en la barra) es una tarea. Ponle fecha en el mismo renglón: @2026-12-31 15:00.', 'A checkbox (☐ in the bar) is a task. Date it on the same line: @2026-12-31 15:00.'),
    es('«Calendario de tareas» las muestra por día y permite añadir otras. Los avisos salen mientras la app está abierta.', '“Task Calendar” shows them by day and adds new ones. Reminders appear while the app is open.'),
  ], picture('calendario')],
  ['❓', es('Marcar renglones', 'Mark Lines'), [
    es('Empieza un renglón con ☐, ☑, ❗ o ❓ (puedes copiarlos de aquí).', 'Start a line with ☐, ☑, ❗ or ❓ (you can copy them from here).'),
    es('Todos aparecen juntos en «Líneas marcadas».', 'They all show up together in “Marked Lines”.'),
  ], picture('marcadas')],
  ['🗂', es('Informe, repetidas y preguntar a las notas', 'Report, Repeated and Ask My Notes'), [
    es('En «Organizar»: «Informe» resume la actividad, «Repetidas» junta notas iguales o parecidas y «Preguntar a mis notas» busca respuestas.', 'Under “Organize”: “Report” sums up activity, “Repeated” merges equal or similar notes and “Ask My Notes” looks for answers.'),
  ], picture('informe')],
  ['🎓', es('Tarjetas de estudio y temporizador', 'Study Cards and Timer'), [
    es('En una nota: ⋯ y «Tarjetas de estudio».', 'In a note: ⋯, then “Study Cards”.'),
    es('Añade tarjetas o importa un CSV y repasa las que toquen. Puedes poner un recordatorio diario.', 'Add cards or import a CSV and review the ones due. You can set a daily reminder.'),
  ], picture('tarjetas')],
  ['📖', es('Leer, presentar y dos notas a la vez', 'Read, Present and Two Notes at Once'), [
    es('⋯ «Lector inmersivo» para leer con letra grande y en voz alta; «Presentar» y «Solo la página» para mostrar.', '⋯ “Immersive Reader” for large text and read aloud; “Present” and “Page Only” to show a page.'),
    es('◫ parte la pantalla en dos.', '◫ splits the screen.'),
    es('En ⋯, «Abrir en ventana nueva» abre una segunda ventana.', '⋯ “Open in New Window” opens a second window.'),
  ], picture('lector')],
  ['📈', es('Gráficas, diagramas y matemáticas', 'Graphs, Diagrams and Math'), [
    es('⋯ «Gráfica» dibuja funciones y «Diagrama» crea diagramas de flujo, mapas mentales y esquemas.', '⋯ “Graph” plots functions and “Diagram” builds flow charts, mind maps and outlines.'),
    es('Al teclear «12×3=» o «x+2=0» aparece la respuesta en tenue: pulsa para añadirla. No lee cuentas escritas a mano.', 'Type “12×3=” or “x+2=0” and a faint answer appears: click to add it. Handwritten sums are not read.'),
  ], picture('grafica')],
  ['✨', es('Asistente y traducción', 'Assistant and Translation'), [
    es('✨ sobre la nota resume, busca tareas y más, con Ollama instalado en tu equipo, que además debe permitir jnotes.jglapps.com (variable OLLAMA_ORIGINS). Puede equivocarse.', '✨ above the note summarizes, finds tasks and more, with Ollama on your computer, which must also allow jnotes.jglapps.com (OLLAMA_ORIGINS variable). It can be wrong.'),
    es('⋯ «Traducir» abre Google Translate en el navegador con el texto de la nota.', '⋯ “Translate” opens Google Translate in your browser with the note’s text.'),
  ], picture('asistente')],
  ['🕘', es('Versiones y papelera', 'Versions and Trash'), [
    es('⋯ «Historial de versiones» muestra cómo era la página y permite volver.', '⋯ “Version History” shows earlier versions of the page and brings them back.'),
    es('«Comparar» marca qué renglones cambiaron desde esa versión.', '“Compare” marks which lines changed since that version.'),
    es('Lo eliminado queda en «Eliminadas recientemente»: pulsa una página y «Restaurar».', 'Deleted pages stay in “Recently Deleted”: click one, then “Restore”.'),
  ], picture('versiones')],
  ['⇪', es('Exportar e imprimir', 'Export and Print'), [
    es('Pulsa «Exportar»: PDF, Markdown, texto, HTML, imagen, imprimir o guardar en una carpeta de la nube.', 'Click “Export”: PDF, Markdown, text, HTML, image, print, or save to a cloud folder.'),
    es('El PDF, la impresión y la imagen incluyen la escritura a mano de la nota.', 'The PDF, printout and image include the note’s handwriting.'),
  ], picture('exportar')],
  ['🔄', es('Sincronización y copias', 'Sync and Backup'), [
    es('En ⚙ «Sincronización» pulsa «Elegir carpeta…»: iCloud Drive, OneDrive, Dropbox o Google Drive.', 'In ⚙ under “Sync” click “Choose folder…”: iCloud Drive, OneDrive, Dropbox or Google Drive.'),
    es('Elige la misma carpeta en todos tus dispositivos. Los archivos de la carpeta no van cifrados de extremo a extremo.', 'Pick the same folder on every device. Folder files are not end-to-end encrypted.'),
    es('En «Copia de seguridad» puedes crear, restaurar, hacer una copia diaria o exportar todo.', 'Under “Backup” you can back up, restore, set a daily copy or export everything.'),
  ], picture('ajustes'), true],
  ['🎨', es('Apariencia, accesibilidad e idioma', 'Appearance, Accessibility and Language'), [
    es('En ⚙ cambia el tema, el color, el tamaño de las tarjetas, el texto grande y el idioma.', 'In ⚙ change the theme, color, card size, larger text and language.'),
    es('Allí también están la predicción de escritura, tu diccionario personal y los nombres de las etiquetas de color.', 'Writing prediction, your personal dictionary and color label names are there too.'),
  ], picture('ajustes')],
  ['🔒', es('Candado y cifrado', 'Lock and Encryption'), [
    es('Botón derecho en un cuaderno: «Bloquear» lo oculta tras un PIN.', 'Right-click a notebook: “Lock” hides it behind a PIN.'),
    es('«Cifrar con contraseña» protege el texto y la escritura. Guarda la clave de recuperación cuando aparezca: solo se muestra una vez.', '“Encrypt with Password” protects text and handwriting. Save the recovery key when it appears: it is shown only once.'),
  ], picture('menu-cuaderno')],
];
