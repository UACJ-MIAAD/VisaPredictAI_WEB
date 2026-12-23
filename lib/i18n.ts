import type { Lang } from "@/lib/site-map";

// Single source for the BCP-47 locale (the ternary was copy-pasted ~15×,
// once with flipped operands — grep-proof it here instead).
export const localeOf = (l: Lang | string): string => (l === "en" ? "en-US" : "es-MX");

// Chrome / UI strings (the academic body stays in its source language, Spanish).
type Dict = Record<string, { es: string; en: string }>;

const S = {
  srcLoading: { es: "Cargando el registro de ingesta incluido en este corte.", en: "Loading the ingestion record included in this release." },
  srcAssistedGuide: { es: "Cómo se actualiza desde el PDF oficial", en: "How updates start from the official PDF" },
  // hero
  heroEyebrow: { es: "Tesis MIAAD · UACJ · Proyecto I en curso", en: "MIAAD Thesis · UACJ · Project I underway" },
  heroDataThrough: { es: "datos a", en: "data through" },
  heroTitlePre: { es: "Predicción de fechas de prioridad en el ", en: "Predicting priority dates in the U.S. " },
  heroTitlePost: { es: " de los Estados Unidos", en: "" },
  heroSub: {
    es: "Sistema predictivo aplicado para el panel multiserie indexado por país o área de cargabilidad × categoría migratoria × tipo de tabla × mes. Pronósticos a horizontes de 1, 3, 6 y 12 meses con intervalos de predicción al 95 %, bajo metodología CRISP-DM y validación walk-forward expansiva — sin privilegiar arquitecturas de antemano.",
    en: "Applied forecasting system for the multi-series panel indexed by country or chargeability area × immigration category × table type × month. Forecasts at 1-, 3-, 6- and 12-month horizons with 95% prediction intervals, under the CRISP-DM methodology and expanding walk-forward validation — with no architecture privileged in advance.",
  },
  heroCtaRead: { es: "Leer el resumen", en: "Read the abstract" },
  heroCtaExplore: { es: "Explorar datos históricos", en: "Explore historical data" },
  statBulletins: { es: "Boletines mensuales", en: "Monthly bulletins" },
  statCountries: { es: "Países / áreas piloto", en: "Pilot countries / areas" },
  statObs: { es: "Observaciones del panel", en: "Panel observations" },
  statSeries: { es: "Series país × categoría × tabla", en: "Country × category × table series" },
  statMethod: { es: "Metodología nominada", en: "Named methodology" },

  // explore
  exploreKicker: { es: "Explorar", en: "Explore" },
  // No route count in the title: a hand-typed count fossilized once when a route was added.
  exploreTitle: { es: "Explora el proyecto", en: "Explore the project" },
  exploreSub: {
    es: "El proyecto se divide para leerse con foco: el documento académico, la ingeniería de datos, los datos históricos interactivos, los recursos de consulta y el asistente.",
    en: "The project is split for focused reading: the academic document, the data engineering, the interactive historical data, the reference resources and the assistant.",
  },

  // route header

  // boletines (live feed)
  blnTag: { es: "Datos en vivo · U.S. Visa Bulletin", en: "Live data · U.S. Visa Bulletin" },
  blnTitle: { es: "Boletines", en: "Bulletins" },
  blnSub: {
    es: "Cada mes el Departamento de Estado de EE. UU. publica un nuevo Visa Bulletin. Cuando el pipeline logra ingerirlo, congela el boletín y reconstruye el panel; el estado de esa ingesta se informa arriba. Las fechas son datos oficiales publicados —no predicciones del modelo— con el movimiento respecto al mes anterior.",
    en: "Each month the U.S. Department of State publishes a new Visa Bulletin. When the pipeline manages to ingest it, it freezes the bulletin and rebuilds the panel; the state of that ingestion is reported above. The dates are official published data —not model predictions— with the movement relative to the previous month.",
  },
  srcHeading: { es: "Estado de la fuente registrado en el corte", en: "Source status recorded in this release" },
  srcOk: {
    es: "El registro del corte indica una ingesta correcta.",
    en: "The release record reports successful ingestion.",
  },
  srcBlocked: {
    es: "El registro del corte indica que la fuente rechazó la ingesta automática. Los datos que ves siguen siendo oficiales y verificados; no se promete que el próximo boletín entre solo.",
    en: "The release record reports that the source refused automatic ingestion. The data you see is still official and verified; automatic arrival of the next bulletin is not promised.",
  },
  srcPartial: {
    es: "El registro del corte indica una ingesta parcial; algunos enlaces fallaron.",
    en: "The release record reports partial ingestion; some links failed.",
  },
  srcOffline: {
    es: "El registro del corte indica que no se pudo alcanzar la fuente oficial.",
    en: "The release record reports that the official source could not be reached.",
  },
  srcSince: { es: "Estado registrado desde", en: "Status recorded since" },
  srcExpected: { es: "Mes esperado hoy (calendario UTC)", en: "Expected month today (UTC calendar)" },
  srcMissing: { es: "Meses esperados tras el panel registrado", en: "Calendar months expected after the recorded panel" },
  srcRecordedExpected: { es: "Mes esperado al registrar el estado", en: "Expected month in the record" },
  srcPanel: { es: "Panel según este registro", en: "Recorded panel vintage" },
  srcUnknown: { es: "no disponible", en: "unavailable" },
  srcFrozen: { es: "Es una copia congelada del registro, sin fecha del último intento. No comprueba la fuente en vivo. La expectativa usa la política del día 15; no confirma la publicación de esos boletines.", en: "This is a frozen record without a last-attempt date. It does not check the source live. Calendar expectations use the day-15 policy and do not confirm bulletin publication." },
  srcStale: { es: "El registro es anterior a la expectativa actual; su estado puede haber cambiado.", en: "The record predates the current expectation; its status may have changed." },
  srcAbsent: { es: "Este corte no ofrece un registro de ingesta verificable. El estado actual de la fuente se desconoce.", en: "This release has no verifiable ingestion record. The source's current status is unknown." },
  srcUnavailable: { es: "No se pudo descargar el registro de ingesta. El estado de la fuente se desconoce.", en: "The ingestion record could not be downloaded. The source status is unknown." },
  srcInvalid: {
    es: "El estado de la fuente no se pudo verificar: el registro publicado no es legible. No se muestra un diagnóstico inventado.",
    en: "The source status could not be verified: the published record is unreadable. No invented diagnosis is shown.",
  },
  blnBadge: { es: "Nuevo boletín", en: "New bulletin" },
  blnOf: { es: "Boletín de", en: "Bulletin for" },
  blnAdvanced: { es: "categorías avanzaron", en: "categories advanced" },
  blnRetreated: { es: "retrocedieron respecto al mes anterior.", en: "retreated from the previous month." },
  blnSeries: { es: "series", en: "series" },
  blnWindow: { es: "ventana", en: "window" },
  blnMonths: { es: "meses", en: "months" },
  blnUpdated: { es: "actualizado", en: "updated" },
  blnMonth: { es: "Mes del boletín", en: "Bulletin month" },
  blnFilter: { es: "Filtrar", en: "Filter" },
  blnFilterPh: { es: "país, categoría… (ej. México, EB2)", en: "country, category… (e.g. Mexico, EB2)" },
  blnEmpty: { es: "No hay series que coincidan con el filtro.", en: "No series match the filter." },
  blnFiltered: { es: "(filtradas)", en: "(filtered)" },
  blnIn: { es: "en", en: "in" },
  blnError: { es: "No se pudo cargar el feed de boletines en este momento. Intenta recargar la página.", en: "The bulletin feed could not be loaded right now. Try reloading the page." },
  colCountry: { es: "País / área", en: "Country / area" },
  colBlock: { es: "Bloque", en: "Block" },
  colCategory: { es: "Categoría", en: "Category" },
  colTable: { es: "Tabla", en: "Table" },
  colStatus: { es: "Estado", en: "Status" },
  colDate: { es: "Fecha", en: "Date" },
  colMovement: { es: "Movimiento", en: "Movement" },
  blockEmployment: { es: "Empleo", en: "Employment" },
  blockFamily: { es: "Familiar", en: "Family" },

  // historico shell
  histTag: { es: "Datos históricos · panel multiserie", en: "Historical data · multi-series panel" },
  // {lastYear} is interpolated from SITE_STATS.dateLast (derived, regla #0) —
  // never hand-code the panel end year here (finding 11).
  histSub: {
    es: "El corazón empírico del proyecto: el panel real del U.S. Visa Bulletin, desde dic-2001 hasta {lastYear}. Explore la evolución de las fechas de prioridad, compare países bajo el límite del 7 %, observe retrogresiones e inspeccione cada serie disponible. Todas las cifras provienen del CSV publicado; no hay valores inventados.",
    en: "The empirical heart of the project: the real U.S. Visa Bulletin panel, from Dec-2001 through {lastYear}. Explore how priority dates evolve, compare countries under the 7% limit, see retrogressions and inspect every available series. All figures come from the published CSV; no values are fabricated.",
  },
  histError: { es: "Datos no encontrados: no se pudo cargar visa_panel_long.csv.", en: "Data not found: could not load visa_panel_long.csv." },

  // explorer
  selCountry: { es: "País / área de cargabilidad", en: "Country / chargeability area" },
  selCategoryL: { es: "Categoría", en: "Category" },
  selTableL: { es: "Tabla", en: "Table" },
  selStatusL: { es: "Estado", en: "Status" },
  optAll: { es: "todos", en: "all" },
  optAllF: { es: "todas", en: "all" },
  chart1Title: { es: "Evolución de la fecha de prioridad", en: "Priority-date evolution" },
  chart1Desc: { es: "Días desde la fecha base (t₀ = 1975); las caídas son retrogresiones reales.", en: "Days since the base date (t₀ = 1975); drops are real retrogressions." },
  chart1Empty: { es: "Esta combinación no publicó fechas específicas (sólo C/U): sin serie numérica.", en: "This combination never published specific dates (only C/U): no numeric series." },
  chart2Title: { es: "Comparación entre países", en: "Country comparison" },
  chart2Desc: { es: "Disparidad de rezago por el límite del 7 % anual.", en: "Backlog disparity from the 7% annual limit." },
  chart2Empty: { es: "Sin datos para esta categoría/tabla.", en: "No data for this category/table." },
  chart3Title: { es: "Movimiento mes a mes", en: "Month-to-month movement" },
  seriesDays: { es: "días-base", en: "days-base" },
  seriesDelta: { es: "Δ días", en: "Δ days" },
  chart3Desc: { es: "Verde avanza, rojo retrocede.", en: "Green advances, red retreats." },
  chart3Empty: { es: "Sin movimientos calculables para esta serie.", en: "No computable movements for this series." },
  chart4Title: { es: "Distribución de estado administrativo C / F / U", en: "Administrative status distribution C / F / U" },
  chart4Desc: { es: "Calculado sobre las observaciones reales del panel. F (fecha específica) es el único objetivo predictivo.", en: "Computed over the real panel observations. F (specific date) is the only prediction target." },
  tableTitle: { es: "Tabla histórica completa", en: "Full historical table" },
  tableDescA: { es: "observaciones del panel, virtualizadas. Ordene por columna, filtre, ajuste columnas y exporte la vista filtrada a CSV.", en: "panel observations, virtualized. Sort by column, filter, toggle columns and export the filtered view to CSV." },
  tableEmpty: { es: "Sin filas para esta combinación de filtros.", en: "No rows for this filter combination." },
  rows: { es: "filas", en: "rows" },
  columns: { es: "Columnas", en: "Columns" },
  thPais: { es: "País / área", en: "Country / area" },
  thBloque: { es: "Bloque", en: "Block" },
  thCategoria: { es: "Categoría", en: "Category" },
  thTabla: { es: "Tabla", en: "Table" },
  thMes: { es: "Mes", en: "Month" },
  thEstado: { es: "Estado", en: "Status" },
  thFecha: { es: "Fecha prioridad", en: "Priority date" },
  thDias: { es: "Días-base", en: "Days-base" },
  thMov: { es: "Movimiento", en: "Movement" },

  // footer
  footerBlurb: {
    es: "Sitio del proyecto VisaPredict AI · Anteproyecto de la Maestría en Inteligencia Artificial y Analítica de Datos (MIAAD) de la Universidad Autónoma de Ciudad Juárez.",
    en: "VisaPredict AI project site · Thesis proposal for the Master's in Artificial Intelligence and Data Analytics (MIAAD) at the Autonomous University of Ciudad Juárez.",
  },
  footerExternal: { es: "Externos", en: "External" },
  // H3: provenance visible del corte servido (release-state.json es la versión máquina)
  footerRelease: { es: "Corte de datos:", en: "Data cut:" },

  // nav / menu
  menu: { es: "Navegación", en: "Navigation" },
  // J1 masthead + subnav: distinct landmark labels (global vs in-page)
  navPrimary: { es: "Navegación principal", en: "Primary navigation" },
  navOnPage: { es: "En esta página", en: "On this page" },
  openMenu: { es: "Abrir menú", en: "Open menu" },
  closeMenu: { es: "Cerrar menú", en: "Close menu" },
  readingProgress: { es: "Progreso de lectura", en: "Reading progress" },
  backToTop: { es: "Volver al inicio", en: "Back to top" },
  toLight: { es: "Activar modo claro", en: "Switch to light mode" },
  toDark: { es: "Activar modo oscuro", en: "Switch to dark mode" },
  toggleTheme: { es: "Cambiar tema", en: "Toggle theme" },
  tableScroll: { es: "Tabla histórica del panel, desplazable", en: "Historical panel table, scrollable" },

  // data explorer
  dataNotFound: { es: "Datos no encontrados.", en: "Data not found." },

  // ── VisaBot
  vbName: { es: "VisaBot", en: "VisaBot" },
  vbOpen: { es: "Abrir el asistente VisaBot", en: "Open the VisaBot assistant" },
  vbClose: { es: "Cerrar el asistente", en: "Close the assistant" },
  vbTagline: {
    es: "Asistente del proyecto · respuestas citadas desde la documentación",
    en: "Project assistant · answers cited from the documentation",
  },
  vbLauncher: { es: "Pregúntale a VisaBot", en: "Ask VisaBot" },
  vbWelcome: {
    es: "Hola. Soy **VisaBot**. Respondo sobre el Visa Bulletin, el panel de datos y la metodología del proyecto, **citando** las fuentes. Prueba una pregunta:",
    en: "Hi. I'm **VisaBot**. I answer about the Visa Bulletin, the data panel and the project's methodology, **citing** the sources. Try a question:",
  },
  vbPlaceholder: { es: "Escribe tu pregunta…", en: "Type your question…" },
  vbSend: { es: "Enviar", en: "Send" },
  vbStop: { es: "Detener", en: "Stop" },
  vbThinking: { es: "Consultando la documentación…", en: "Searching the documentation…" },
  vbReady: { es: "Respuesta lista", en: "Answer ready" },
  vbNewChat: { es: "Nueva conversación", en: "New chat" },
  vbCopy: { es: "Copiar", en: "Copy" },
  vbCopied: { es: "Copiado", en: "Copied" },
  vbSources: { es: "Fuentes", en: "Sources" },
  vbFollowUps: { es: "Preguntas de seguimiento sugeridas", en: "Suggested follow-up questions" },
  vbScrollDown: { es: "Ir al final", en: "Scroll to bottom" },
  vbLoadingEngine: { es: "Cargando el motor semántico…", en: "Loading the semantic engine…" },
  vbEngineReady: { es: "Motor semántico activo", en: "Semantic engine active" },
  vbLexicalOnly: { es: "Búsqueda léxica (el motor semántico sigue cargando)", en: "Lexical search (semantic engine still loading)" },
  // AZ1 — semantic-engine consent (the ~150 MB download never starts without a gesture)
  vbSemanticOff: { es: "Búsqueda léxica", en: "Lexical search" },
  vbSemanticEnable: { es: "Activar búsqueda semántica", en: "Enable semantic search" },
  vbSemanticHint: {
    es: "Opcional: descarga el motor semántico (~150 MB) en tu navegador para mejorar la búsqueda. La búsqueda léxica ya funciona sin él.",
    en: "Optional: download the semantic engine (~150 MB) in your browser to improve retrieval. Lexical search already works without it.",
  },
  vbSemanticSlowNet: {
    es: "Conexión limitada detectada: la descarga solo se inicia manualmente.",
    en: "Limited connection detected: the download only starts manually.",
  },
  vbError: {
    es: "Algo falló al responder. Intenta de nuevo.",
    en: "Something went wrong. Please try again.",
  },
  vbNoIndex: {
    es: "La base de conocimiento aún no está disponible. Vuelve a intentar en un momento.",
    en: "The knowledge base isn't available yet. Please try again shortly.",
  },
  vbExtractiveNote: {
    es: "Respuesta compuesta directamente desde las fuentes (sin el modelo generativo).",
    en: "Answer composed directly from the sources (without the generative model).",
  },
  vbIncomplete: {
    es: "Respuesta incompleta (generación interrumpida).",
    en: "Incomplete answer (generation interrupted).",
  },
  vbMic: { es: "Dictar por voz", en: "Dictate by voice" },
  vbMicStop: { es: "Detener dictado", en: "Stop dictation" },
  vbSpeak: { es: "Leer en voz alta", en: "Read aloud" },
  vbDisclaimer: {
    es: "VisaBot describe el proyecto; no es asesoría legal migratoria.",
    en: "VisaBot describes the project; it is not immigration legal advice.",
  },

  // ── Assistant console (dedicated /asistente section)
  acTag: { es: "Asistente del proyecto · RAG", en: "Project assistant · RAG" },
  acTitle: { es: "Conversa con VisaBot", en: "Chat with VisaBot" },
  acObservatoryEdition: {es:"OBSERVATORIO",en:"OBSERVATORY"},
  acAskNow:{es:"Haz tu pregunta",en:"Ask your question"},
  acObservatoryAssurance:{es:"Datos publicados. Fuentes a la vista.",en:"Published data. Sources in view."},
  acChoosePath:{es:"Tres formas de empezar",en:"Three ways to begin"},
  acHeroTitle: { es: "Entiende el corte.", en: "Understand the cutoff." },
  acHeroAccent: { es: "Explora lo que sigue.", en: "Explore what comes next." },
  acHeroLead: { es: "Fechas, cambios y pronósticos del Visa Bulletin, con el contexto y las fuentes a la vista.", en: "Visa Bulletin dates, changes and forecasts, with context and sources in view." },
  acStarterForecast: { es: "Explora un pronóstico", en: "Explore a forecast" },
  acStarterChanges: { es: "Descubre qué cambió", en: "See what changed" },
  acStarterEvidence: { es: "Mira la evidencia", en: "Explore the evidence" },
  acStarterEvidenceHint: { es: "Modelos, error y metodología", en: "Models, error and methodology" },
  acPresentation: { es: "Modo presentación", en: "Presentation mode" },
  acExitPresentation: { es: "Salir de presentación", en: "Exit presentation" },
  acPresentationLabel: { es: "VisaBot en modo presentación", en: "VisaBot in presentation mode" },
  acComposerHint: { es: "Enter para enviar · Mayús + Enter para otra línea", en: "Enter to send · Shift + Enter for a new line" },
  acPanelChart: { es: "Lectura del panel", en: "Panel view" },
  vbSemanticHintCompact: { es: "Búsqueda semántica opcional · descarga de ~150 MB.", en: "Optional semantic search · ~150 MB download." },
  acLead: {
    es: "Un asistente con recuperación aumentada (RAG) de verdad sobre toda la documentación del proyecto: glosario, referencias, diccionario de datos, esquema, metodología y el boletín en vivo. Cada respuesta se genera con un modelo de lenguaje y **cita** sus fuentes, que enlazan a la sección exacta.",
    en: "A real retrieval-augmented (RAG) assistant over the whole project documentation: glossary, references, data dictionary, schema, methodology and the live bulletin. Every answer is generated by a language model and **cites** its sources, which deep-link to the exact section.",
  },
  acTry: { es: "Prueba con:", en: "Try asking:" },
  acStartHint: {
    es: "Escribe una pregunta o elige una sugerencia para empezar.",
    en: "Type a question or pick a suggestion to start.",
  },
  acStatChunks: { es: "Fragmentos indexados", en: "Indexed chunks" },
  acStatSources: { es: "Fuentes distintas", en: "Distinct sources" },
  acStatLangs: { es: "Idiomas", en: "Languages" },
  acStatLatest: { es: "Último boletín", en: "Latest bulletin" },
  acStatRetrieval: { es: "Recuperación", en: "Retrieval" },
  acStatRetrievalVal: { es: "Híbrida (densa + BM25)", en: "Hybrid (dense + BM25)" },
  acHowTag: { es: "Bajo el capó", en: "Under the hood" },
  acHowTitle: { es: "Cómo funciona", en: "How it works" },
  acHowLead: {
    es: "RAG canónico: recuperación híbrida en el navegador y generación citada en el borde.",
    en: "Canonical RAG: hybrid retrieval in the browser and cited generation at the edge.",
  },
  acStep1T: { es: "1 · Base de conocimiento", en: "1 · Knowledge base" },
  acStep1B: {
    es: "En cada despliegue se reconstruye el índice desde el repositorio de datos y el contenido académico —sin hechos escritos a mano— troceando glosario y referencias de forma atómica y embebiendo cada fragmento con un modelo multilingüe local.",
    en: "On every deploy the index is rebuilt from the data repository and the academic content —no hand-written facts— chunking glossary and references atomically and embedding each chunk with a local multilingual model.",
  },
  acStep2T: { es: "2 · Recuperación híbrida", en: "2 · Hybrid retrieval" },
  acStep2B: {
    es: "Tu pregunta se embebe en el navegador y se buscan los fragmentos más relevantes combinando similitud densa (coseno) y léxica (BM25), fusionadas con RRF y diversificadas con MMR.",
    en: "Your question is embedded in the browser and the most relevant chunks are found by combining dense (cosine) and lexical (BM25) similarity, fused with RRF and diversified with MMR.",
  },
  acStep3T: { es: "3 · Generación citada", en: "3 · Cited generation" },
  acStep3B: {
    es: "Los fragmentos recuperados se envían a un modelo Claude que responde únicamente con base en ellos y cita cada afirmación. Si no hay clave o conexión, se compone una respuesta extractiva citada.",
    en: "The retrieved chunks are sent to a Claude model that answers only from them and cites each claim. Without a key or connection, a cited extractive answer is composed.",
  },
  acStep4T: { es: "4 · Trazabilidad", en: "4 · Traceability" },
  acStep4B: {
    es: "Cada cita [n] es un enlace profundo a la sección de origen del sitio, para que puedas verificar la respuesta en la fuente.",
    en: "Each [n] citation is a deep link to its source section on the site, so you can verify the answer against the source.",
  },

  // ── console command center
  acPanorama: { es: "Panorama en vivo", en: "Live panorama" },
  acContext: { es: "Contexto", en: "Context" },
  acTools: { es: "Herramientas", en: "Tools" },
  acQuick: { es: "Consultas rápidas", en: "Quick queries" },
  acConversation: { es: "Conversación", en: "Conversation" },
  acSelCountry: { es: "País / área", en: "Country / area" },
  acSelCategory: { es: "Categoría", en: "Category" },
  acSelTable: { es: "Tabla", en: "Table" },
  acLoadingData: { es: "Cargando el panel de datos…", en: "Loading the data panel…" },
  acDataError: { es: "No se pudo cargar el panel de datos.", en: "Could not load the data panel." },
  acNoData: { es: "No hay datos suficientes para esa combinación.", en: "Not enough data for that combination." },
  toolForecast: { es: "Pronóstico (zoom)", en: "Forecast (zoom)" },
  acHereForecast: { es: "Pronóstico de la fecha de prioridad para tu selección (proyección ilustrativa con bandas al 80 % / 95 %):", en: "Priority-date forecast for your selection (illustrative projection with 80 % / 95 % bands):" },
  toolEvol: { es: "Evolución de fechas", en: "Date evolution" },
  toolCompare: { es: "Comparar países", en: "Compare countries" },
  toolMove: { es: "Movimiento mensual", en: "Monthly movement" },
  toolStatus: { es: "Mezcla C/F/U", en: "C/F/U mix" },
  acHereEvol: { es: "Evolución de la fecha de prioridad para tu selección:", en: "Priority-date evolution for your selection:" },
  acHereCompare: { es: "Comparación de espera entre países o áreas:", en: "Wait-time comparison across countries / areas:" },
  acHereMove: { es: "Movimiento mes a mes (avances y retrocesos):", en: "Month-to-month movement (advances and retrogressions):" },
  acHereStatus: { es: "Cómo se reparten las observaciones por régimen:", en: "How observations split across regimes:" },
  toolRace: { es: "Carrera de países", en: "Country race" },
  toolHeat: { es: "Mapa de calor", en: "Heatmap" },
  toolRadar: { es: "Radar de espera", en: "Wait radar" },
  acHereRace: { es: "Carrera de fechas de prioridad entre países:", en: "Priority-date race across countries:" },
  acHereHeat: { es: "Mapa de calor de la espera por país y categoría:", en: "Heatmap of wait by country and category:" },
  acHereRadar: { es: "Huella de espera de cada país por categoría:", en: "Each country's wait fingerprint by category:" },
  toolTable: { es: "Tabla del mes", en: "Month table" },
  acViewTable: { es: "Ver tabla de este mes", en: "View this month's table" },
  acTableSwipe: { es: "Desliza horizontalmente para ver todos los países", en: "Swipe horizontally to see all countries" },
  acHereTable: { es: "Tabla del Visa Bulletin para el mes seleccionado:", en: "Visa Bulletin table for the selected month:" },
  acSelMonth: { es: "Mes", en: "Month" },
  acSelMonthB: { es: "Comparar con", en: "Compare with" },
  acCompareBulletins: { es: "Comparar boletines", en: "Compare bulletins" },
  acHereDiff: { es: "Comparación de dos boletines (qué avanzó, retrocedió o cambió de estado):", en: "Comparison of two bulletins (what advanced, retrogressed or changed status):" },
  acPanelToggle: { es: "Panel", en: "Panel" },
  // QW5 (WCAG 2.5.3 label-in-name): accessible name of the mobile toggle must
  // CONTAIN its visible text ("Panel") — it used to be aria-label "Herramientas".
  acPanelToggleLabel: { es: "Panel de herramientas", en: "Panel tools" },
  acCloseTools: { es: "Cerrar herramientas", en: "Close tools" },
  acExamples: { es: "Ejemplos", en: "Examples" },
  acExamplesTitle: { es: "¿Qué puedes preguntar?", en: "What can you ask?" },
  acExamplesLead: {
    es: "Una selección al azar por categoría — vuelve a abrir para ver otras. Toca una para enviarla; las de “Gráficos” y “Pronósticos” generan visualizaciones de datos reales.",
    en: "A random pick per category — reopen for more. Tap one to send it; “Charts” and “Forecasts” ones generate real-data visualizations.",
  },

  // ── hero primary CTA (AU3)
  heroCtaForecast: { es: "¿Cuándo me toca? Ver pronóstico", en: "When is my date? See the forecast" },

  // ── #pronostico section (/datos-historicos, AV1)
  pronTag: { es: "Pronóstico · modelo de producción", en: "Forecast · production model" },
  pronTitle: { es: "¿Cuándo me toca?", en: "When is my date?" },
  // {n} interpolated from SITE_STATS.horizonMonths (derived from forecasts_meta.json) — never hand-typed (regla #0)
  pronSub: {
    es: "Elige país o área, categoría y tabla para ver el pronóstico a {n} meses del modelo desplegado, con bandas de predicción al 80 % y 95 %. Si una serie no tiene pronóstico pre-generado, se muestra una proyección de deriva claramente etiquetada como ilustrativa.",
    en: "Pick a country or area, category and table to see the deployed model's {n}-month forecast, with 80% and 95% prediction bands. If a series has no pre-generated forecast, a drift projection clearly labelled as illustrative is shown instead.",
  },
  pronScope: {
    es: "El sistema pronostica fechas publicadas (estado F); no predice cambios de régimen (C/U).",
    en: "The system forecasts published dates (F status); it does not predict regime changes (C/U).",
  },
  pronEmpty: {
    es: "Esta combinación no tiene suficientes fechas publicadas (estado F) para anclar un pronóstico confiable.",
    en: "This combination does not have enough published dates (F status) to anchor a reliable forecast.",
  },

  // ── /resultados · pronósticos (instrumento + lista única; rediseño 19-nov-2026)
  resSeriesLabel: { es: "series", en: "series" },
  resFilterBlock: { es: "Bloque", en: "Block" },
  resSearch: { es: "Buscar", en: "Search" },
  resSearchPh: { es: "Ej: India EB2, F4…", en: "e.g. India EB2, F4…" },
  resEmpty: { es: "Ninguna serie coincide con los filtros.", en: "No series match the filters." },
  resViewFull: { es: "Histórico", en: "Full history" },
  resViewZoom: { es: "Zoom", en: "Zoom" },
  resViewCompare: { es: "Comparar países", en: "Compare countries" },
  // sort control
  resSort: { es: "Ordenar", en: "Sort" },
  resSortOrder: { es: "Boletín", en: "Bulletin" },
  resSortMase: { es: "Precisión", en: "Accuracy" },
  resSortBacklog: { es: "Espera", en: "Wait" },
  resSortMovement: { es: "Avance", en: "Movement" },
  // scorecard chip (out-of-sample accuracy; backfill frozen before the causal gap fill — A1, errata 7-nov-2026)
  resScoreTip: { es: "Pronósticos calificados contra boletines ya publicados (backfill congelado en jun-2026, antes del relleno causal de huecos; orientativo hasta regenerarlo).", en: "Forecasts graded against already-published bulletins (backfill frozen in Jun 2026, before the causal gap fill; indicative until regenerated)." },
  // card face signals
  // "reaches my priority date?" lightbox tool
  resReachTitle: { es: "¿Alcanza mi fecha de prioridad?", en: "Does it reach my priority date?" },
  resReachPastFAD: { es: "es anterior al corte publicado de Acción final: con este boletín puede asignarse un número de visa a esa fecha, si la persona cumple los demás requisitos. No es asesoría legal.", en: "is earlier than the published Final Action cutoff: with this bulletin a visa number may be allocated to that date if the applicant is otherwise eligible. Not legal advice." },
  resReachPastDFF: { es: "es anterior al corte publicado de Fechas de presentación. No significa que haya un número de visa: para el ajuste de estatus solo cuenta si USCIS designa esta tabla este mes; en trámite consular, el Centro Nacional de Visas la usa, con sus propias instrucciones, para pedir documentos. No es asesoría legal.", en: "is earlier than the published Dates for Filing cutoff. It does not mean a visa number is available: for adjustment of status it counts only if USCIS designates this chart this month; in consular processing the National Visa Center uses it, with its own instructions, to request documents. Not legal advice." },
  resReachBad: { es: "Fecha no válida.", en: "Invalid date." },
  // deep link
  resCopyLink: { es: "Copiar enlace", en: "Copy link" },
  resCopied: { es: "¡Copiado!", en: "Copied!" },
  // compare basket
  resPin: { es: "Fijar para comparar", en: "Pin to compare" },
  resUnpin: { es: "Quitar de comparación", en: "Unpin from compare" },
  resBasket: { es: "Comparación", en: "Compare" },
  resCompareN: { es: "Comparar", en: "Compare" }, // followed by a count
  resClearBasket: { es: "Limpiar", en: "Clear" },
  resBasketHint: { es: "Fija 2 a 4 series (📌) y compáralas superpuestas.", en: "Pin 2 to 4 series (📌) and compare them overlaid." },
  resBasketFull: { es: "Máximo 4 series.", en: "Up to 4 series." },
  // density toggle
  // freshness
  // export
  resExportCsvTip: { es: "Descargar los puntos del pronóstico (CSV)", en: "Download the forecast points (CSV)" },
  resExportPngTip: { es: "Descargar la gráfica (PNG)", en: "Download the chart (PNG)" },

  // ── #problema section (home, AU1)
  probTag: { es: "El problema", en: "The problem" },
  probTitle: { es: "El problema, en una figura", en: "The problem, in one figure" },
  probBody: {
    es: "Cada fila es una serie país × categoría × tabla y cada columna uno de los {n} boletines mensuales publicados desde diciembre de 2001: la fila avanza, se congela y a veces retrocede años en un solo boletín. Anticipar ese movimiento — con su incertidumbre — es el problema que este sistema ataca.",
    en: "Each row is one country × category × table series and each column one of the {n} monthly bulletins published since December 2001: the line advances, freezes, and sometimes retrogresses years in a single bulletin. Anticipating that movement — with its uncertainty — is the problem this system takes on.",
  },
  probAlt: {
    es: "Mapa de calor del panel completo: una fila por serie y una columna por boletín, coloreado por régimen (avanza, congelada, retrocede, Current).",
    en: "Heatmap of the full panel: one row per series and one column per bulletin, colored by regime (advancing, frozen, retrogressing, Current).",
  },
  probFullSize: { es: "Ver a tamaño completo", en: "View full size" },

  // ── next-part footer nav (AW7)

  // ── /anteproyecto temporal-context banner (AU4)
  anteBannerPre: {
    es: "Documento propuesto en mayo de 2026. Los resultados en ejecución viven en",
    en: "Document as proposed in May 2026. The results now in execution live in",
  },
  // minimal home (redesign 19-nov-2026)
  homeTitle: { es: "¿Cuándo avanza tu fecha?", en: "When does your date move?" },
  homeTitleAccent: { es: "El Visa Bulletin, con datos.", en: "The Visa Bulletin, in data." },
  homeLead: {
    es: "Recorre cada corte publicado desde {year} y pregunta a VisaBot por el pronóstico de tu país, categoría y tabla.",
    en: "Scrub through every published cutoff since {year} and ask VisaBot for the forecast of your country, category and table.",
  },
  homeAskTitle: { es: "Pregúntale a VisaBot", en: "Ask VisaBot" },
  homeAskLead: {
    es: "Responde con los datos verificados del boletín y, cuando ayuda, con un gráfico.",
    en: "It answers from the verified bulletin data and, when it helps, with a chart.",
  },
  homeAskPlaceholder: { es: "Ej. Soy de México, F2B, mi fecha es marzo 2010", en: "e.g. I'm from India, EB-2, my date is June 2013" },
  homeAskChip1: { es: "¿Qué cambió en el último boletín?", en: "What changed in the latest bulletin?" },
  homeAskChip2: { es: "Compara F4 entre México y Filipinas", en: "Compare F4 across India and China" },
  homeAskChip3: { es: "¿Qué tan preciso es el modelo?", en: "How accurate is the model?" },
  homeGoLabel: { es: "Explorar el proyecto", en: "Explore the project" },
  homeGoForecastsT: { es: "Pronósticos", en: "Forecasts" },
  homeGoForecastsB: { es: "Las series con pronóstico y sus bandas al 80 % y 95 %.", en: "Every forecast series with its 80% and 95% bands." },
  homeGoDataT: { es: "Datos históricos", en: "Historical data" },
  homeGoDataB: { es: "El boletín en vivo, el panel completo y el marcador del modelo.", en: "The live bulletin, the full panel and the model's scorecard." },
  homeGoProjectT: { es: "El proyecto", en: "The project" },
  homeGoProjectB: { es: "El anteproyecto académico, su metodología y referencias.", en: "The academic proposal, its methodology and references." },
  // minimal assistant
  acEmptyTitle: { es: "¿Qué quieres saber del Visa Bulletin?", en: "What do you want to know about the Visa Bulletin?" },
  acEmptyLead: {
    es: "Pregunta por cualquier fecha, categoría o país. VisaBot consulta el panel verificado y dibuja el gráfico cuando ayuda.",
    en: "Ask about any date, category or country. VisaBot reads the verified panel and draws the chart when it helps.",
  },
  acChip1: { es: "Pronóstico de México F2B", en: "Forecast for India EB-2" },
  acChip2: { es: "Soy de México, F4, mi fecha es enero 2002. ¿Cuándo me toca?", en: "I'm from China, EB-3, my date is March 2021. When is it my turn?" },
  acChip3: { es: "Compara F2A entre los cinco países", en: "Compare F2A across the five countries" },
  acChip4: { es: "¿Qué cambió en el último boletín?", en: "What changed in the latest bulletin?" },
  // forecasts redesign (19-nov-2026)
  resCategory: { es: "Categoría", en: "Category" },
  resNoneCurrentFAD: { es: "Al corriente: este mes no hay corte en Acción final; la fecha de quien ya califica está vigente. No hay corte que proyectar.", en: "Current: there is no Final Action cutoff this month; the priority date of an otherwise qualified applicant is current. There is no cutoff to project." },
  resNoneCurrentDFF: { es: "Al corriente: este mes no hay corte en Fechas de presentación; para el ajuste de estatus depende de que USCIS designe esta tabla, y en trámite consular el Centro Nacional de Visas pide documentos según sus propias instrucciones. No hay corte que proyectar.", en: "Current: there is no Dates for Filing cutoff this month; for adjustment of status it depends on USCIS designating this chart, and in consular cases the National Visa Center requests documents following its own instructions. There is no cutoff to project." },
  resNoneUnavailableFAD: { es: "No disponible: este mes no hay números de visa para esta categoría y área de cargabilidad; no se proyecta una fecha.", en: "Unavailable: no visa numbers for this category and chargeability area this month; no date is projected." },
  resNoneUnavailableDFF: { es: "No disponible: este mes esta tabla no da fecha de presentación para la categoría; no se proyecta una fecha.", en: "Unavailable: this chart gives no filing date for the category this month; no date is projected." },
  resTablesHint: {
    es: "Acción final (FAD): cuándo puede asignarse un número de visa. Presentación (DFF): casi siempre una fecha igual o posterior que el Centro Nacional de Visas usa, con sus propias instrucciones, para pedir documentos y que USCIS designa algunos meses para el ajuste de estatus; no asigna visas.",
    en: "Final action (FAD): when a visa number may be allocated. Filing (DFF): usually the same or a later date that the National Visa Center uses, with its own instructions, to request documents and that USCIS designates in some months for adjustment of status; it allocates no visas.",
  },
  resRetro: { es: "retrocede", en: "retrogresses" },
  resRowShort: { es: "Resto", en: "RoW" },
  resChartLegend: {
    es: "Eje vertical: fecha de corte. Línea continua: cortes publicados; discontinua: trayectoria central; sombras: rangos al 80 % y 95 %.",
    en: "Vertical axis: cutoff date. Solid line: published cutoffs; dashed: central path; shading: 80% and 95% ranges.",
  },
  resReachCentralOpen: {
    es: "la trayectoria central la alcanza hacia {c}; el extremo optimista del rango al 95 % desde {e}, y el pesimista no la alcanza antes de {m}.",
    en: "the central path reaches it around {c}; the optimistic edge of the 95% range from {e}, and the pessimistic edge does not reach it before {m}.",
  },
  resReachCrossedBack: {
    es: "la trayectoria central la pasa hacia {c}, pero retrocede y vuelve a quedar por detrás antes de {m}.",
    en: "the central path passes it around {c}, but retrogresses and is behind it again before {m}.",
  },
  resStaleNotice: { es: "Los pronósticos se generaron con datos hasta {f}; el panel ya llega a {p}. Las proyecciones se muestran solo donde siguen vigentes.", en: "Forecasts were generated with data through {f}; the panel now reaches {p}. Projections are shown only where still current." },
  resMaseBeats: { es: "le gana al pronóstico ingenuo", en: "beats the naive forecast" },
  resMaseLoses: { es: "no le gana al pronóstico ingenuo", en: "does not beat the naive forecast" },
  resTableFAD: { es: "Acción final", en: "Final action" },
  resTableDFF: { es: "Presentación", en: "Filing" },
  resPickCountry: { es: "País o área del pronóstico", en: "Forecast country or area" },
  resPickTable: { es: "Tabla del pronóstico", en: "Forecast table" },
  resFilterCountry: { es: "Filtrar la lista por país o área", en: "Filter the list by country or area" },
  resFilterTable: { es: "Filtrar la lista por tabla", en: "Filter the list by table" },
  resCompareNote: { es: "Comparando {c} · {t} entre todos los países y áreas.", en: "Comparing {c} · {t} across every country and area." },
  resCurrentC: { es: "Al corriente", en: "Current" },
  resCurrentU: { es: "No disponible", en: "Unavailable" },
  resNoneDiscontinued: { es: "Esta serie dejó de publicarse después de {m}; no se proyecta.", en: "This series stopped being published after {m}; nothing is projected." },
  resNoneStale: { es: "El pronóstico es anterior al último boletín; no se muestra.", en: "The forecast predates the latest bulletin; it is not shown." },
  resRowNoneCurrent: { es: "sin espera", en: "no queue" },
  resRowNoneUnavailable: { es: "no disponible", en: "unavailable" },
  resRowNoneStale: { es: "pronóstico anterior al boletín", en: "forecast predates the bulletin" },
  resRowNoneDiscontinued: { es: "ya no se publica", en: "no longer published" },
  resReachHintBand: { es: "Se compara con la trayectoria central y con el rango al 95 %.", en: "Compared with the central path and with the 95% range." },
  resReachNoForecast: { es: "no hay una proyección vigente para esta serie.", en: "there is no current projection for this series." },
  resReachCentral: { es: "la trayectoria central la alcanza hacia {c}; con el rango al 95 %, entre {e} y {l}.", en: "the central path reaches it around {c}; within the 95% range, between {e} and {l}." },
  resReachBandOnly: { es: "la trayectoria central no la alcanza antes de {m}; solo el extremo optimista del rango al 95 % la toca, desde {e}.", en: "the central path does not reach it before {m}; only the optimistic edge of the 95% range touches it, from {e}." },
  resReachBeyond: { es: "ni el extremo optimista del rango al 95 % la alcanza antes de {m}.", en: "not even the optimistic edge of the 95% range reaches it before {m}." },
  resColSeries: { es: "Serie", en: "Series" },
  resColNow: { es: "Corte publicado", en: "Published cutoff" },
  resColProj: { es: "En {h} meses (rango 95 %)", en: "In {h} months (95% range)" },
  resColWait: { es: "Espera", en: "Wait" },
  resColMove: { es: "Avance", en: "Movement" },
  resYears: { es: "años", en: "yr" },
  resDaysYear: { es: "d/año", en: "d/yr" },
  resClose: { es: "Cerrar", en: "Close" },
  resNow: { es: "Corte publicado", en: "Published cutoff" },
  resProjected: { es: "Proyección central · {m}", en: "Central projection · {m}" },
  resProjectedNone: { es: "Proyección", en: "Projection" },
  resBand95: { es: "Rango al 95 %", en: "95% range" },
  resMaseTip: {
    es: "MASE: error del modelo en la prueba retenida, escalado contra un pronóstico ingenuo. Menor es mejor; por debajo de 1 le gana al ingenuo (verde), en 1 o más no (rojo).",
    en: "MASE: the model's error on the held-out test, scaled against a naive forecast. Lower is better; below 1 it beats the naive forecast (green), at 1 or above it does not (red).",
  },
  resViewLabel: { es: "Vista de la gráfica", en: "Chart view" },
  resAskBot: { es: "Preguntar a VisaBot por esta serie", en: "Ask VisaBot about this series" },
  resAllTitle: { es: "Todas las series", en: "Every series" },
  resSummary: {
    es: "{n} series en {a} países o áreas, pronosticadas a {h} meses por el modelo de producción; el panel llega al boletín de {m}.",
    en: "{n} series across {a} countries or areas, forecast {h} months ahead by the production model; the panel runs to the {m} bulletin.",
  },
  resSummaryScore: {
    es: "A {h} meses, contra boletines ya publicados, el error típico fue de ±{e} días y el rango al 95 % contuvo el corte real en el {c} % de los casos (registro retrospectivo congelado en junio de 2026; orientativo).",
    en: "At {h} months, against bulletins already published, the typical error was ±{e} days and the 95% range held the real cutoff in {c}% of cases (retrospective record frozen in June 2026; indicative).",
  },
  resSummaryScoreLink: { es: "Ver el marcador", en: "See the scorecard" },
} satisfies Dict;

export type I18nKey = keyof typeof S;
export function tr(lang: Lang, key: I18nKey): string {
  // key is a compile-time literal union now (S uses `satisfies`, not a widening
  // annotation) — a typo no longer compiles, so no runtime miss handling needed.
  return S[key][lang];
}
