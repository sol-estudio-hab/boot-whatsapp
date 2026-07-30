const { sendMessage, sendTemplate,
        sendButtons, sendList }                = require('../services/whatsapp');
const { getRooms, getPrices, mapPrices,
        buildRoomCard }                       = require('../services/sheets');
const { getState, setState, resetState,
        updateTimestamp,
        getLeadsToReactivate,
        markWelcomeSent }                     = require('../services/estado');
const { sendEmail }                            = require('../services/email');

const ADMIN_NUMBER           = process.env.NUMERO_ENRIQUE;
const ADMIN_EMAIL            = process.env.EMAIL_ENRIQUE;
const MESSAGE_DELAY          = 300;
const RESEND_WELCOME_MS      = 4 * 60 * 60 * 1000; // 4 hours
const ROOMS_PER_BATCH        = 2; // How many rooms are shown per batch

/**
 * Delays execution for a given number of milliseconds.
 * @param {number} ms - Milliseconds to delay
 * @returns {Promise<void>}
 */
function delay(ms) {
  return new Promise(resolve => setTimeout(resolve, ms));
}

/**
 * Validates an email address format.
 * @param {string} email - Email to validate
 * @returns {boolean}
 */
function validateEmail(email) {
  const regex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  return regex.test(email);
}

/**
 * Validates that a budget response is numeric (allows $, ., , and spaces as formatting).
 * @param {string} text - Raw budget text
 * @returns {boolean}
 */
function validateBudget(text) {
  const cleaned = text.replace(/[\s$.,]/g, '');
  return /^\d+$/.test(cleaned) && cleaned.length >= 4;
}

// ─── MAIN MENU ─────────────────────────────────────────────────────────────────

/**
 * Sends the main welcome menu to a user.
 * @param {string} to - WhatsApp number to send to
 */
async function sendMainMenu(to) {
  await sendMessage(to,
`🌻 Bienvenido a *Sol Estudio HAB*

Sabemos lo que significa enviar a un hijo a estudiar lejos de casa.
Las dudas, el silencio de la casa, la necesidad de saber que está bien.

Respira tranquilo: aquí no encuentras una habitación en arriendo, encuentras *un segundo hogar*. 🏡`);
  await delay(MESSAGE_DELAY);

  await sendMessage(to,
`*Para el estudiante:* un lugar seguro y tranquilo para estudiar y vivir bien.

*Para los padres:* la tranquilidad de saber que su hijo vive en una casa con reglas claras y normas de sana convivencia. Aquí todos son estudiantes, lo que crea un ambiente entre pares que se convierte en su segundo hogar. Cada residente es responsable de su estadía y del respeto mutuo, ayudando a mantener un ambiente seguro, armonioso y agradable para todos.`);
  await delay(MESSAGE_DELAY);

  await sendMessage(to,
`Esto es lo que vas a encontrar:

🔐 Seguridad y reglas claras → todos descansan tranquilos
🛏️ Habitación privada con baño privado → tu espacio íntimo, sin compartir
📶 WiFi de fibra óptica → conexión estable para clases, trabajos y entregas sin interrupciones
🏡 Servicios incluidos (agua, luz, gas) → ya cubiertos
🍳 Cocina equipada y áreas comunes → todo listo desde el primer día
📍 A pasos de la UCC, la Santo Tomás y la ruta de la Unillanos en Villavicencio`);
  await delay(MESSAGE_DELAY);

  await sendMessage(to,
`*No arrendamos habitaciones.*
Creamos el ambiente donde el estudiante prospera y los padres descansan tranquilos. 🌻`);
  await delay(MESSAGE_DELAY);

  await sendMenuOptions(to);
}

/**
 * Sends the menu options to a user as a native interactive list.
 * @param {string} to - WhatsApp number to send to
 */
async function sendMenuOptions(to) {
  await sendList(to, '¿Qué te gustaría saber hoy? 👇', 'Ver opciones', 'Menú principal', [
    { id: '1', title: '🛏️ Habitaciones', description: 'Ve las habitaciones disponibles ahora mismo' },
    { id: '2', title: '💰 Precios', description: 'Precios y beneficios de vivir aquí' },
    { id: '3', title: '🏡 Qué incluye', description: 'Servicios, comodidades y áreas comunes' },
    { id: '4', title: '📍 Ubicación', description: 'Dónde estamos ubicados en Villavicencio' },
    { id: '5', title: '📜 Normas', description: 'Normas de convivencia de la casa' },
    { id: '6', title: '📝 Proceso', description: 'Cómo tomar una habitación, paso a paso' },
    { id: '7', title: '🙋 Admin', description: 'Habla directo con el administrador' },
  ]);
}

/**
 * Sends a welcome back message to a returning user.
 * @param {string} to - WhatsApp number to send to
 * @param {object} state - Current user state
 */
async function sendWelcomeBack(to, state) {
  const name    = state.data?.name;
  const message = name
    ? `🌻 ¡Bienvenido de nuevo, *${name}*! Es un placer tenerte de vuelta en Sol Estudio HAB.`
    : `🌻 ¡Bienvenido de nuevo a *Sol Estudio HAB*! Es un placer tenerte de vuelta.`;

  await sendMessage(to, message);
  await delay(MESSAGE_DELAY);
}

// ─── MAIN HANDLER ──────────────────────────────────────────────────────────────

/**
 * Main entry point for processing an incoming WhatsApp message.
 * Routes messages based on the current conversation state step.
 * @param {string} from - Sender's WhatsApp number
 * @param {string} text - Message text content
 */
async function handleMessage(from, text) {
  const state  = getState(from);
  const input  = text.toLowerCase().trim();
  const now    = Date.now();
  const last   = new Date(state.lastMessage).getTime();
  const diffMs = now - last;

  // Saludos explícitos: el usuario pide volver al menú a propósito, en cualquier
  // momento de una conversación activa (excepto captura de lead / decisión).
  const greetingWords = [
    'hola', 'menu', 'menú', 'inicio', 'empezar', 'hi', 'hey', 'good'
  ];
  // Frases de intención genérica: solo deben interpretarse como "quiere ver el
  // menú" en el primer contacto (step 'start'). Si se tratan igual que los
  // saludos en cualquier estado, una respuesta normal del usuario durante
  // viewing_rooms/secondary_menu (p. ej. "busco algo con lavadero" o "y el
  // precio incluye internet?") reinicia el flujo por accidente y pierde el
  // contexto (habitaciones pendientes, submenú actual, etc.).
  const intentWords = [
    'buenas', 'buenos', 'buen día', 'buen dia',
    'información', 'informacion', 'info', 'más información',
    'mas información', 'más info', 'quisiera información',
    'habitacion', 'habitación', 'habitaciones',
    'disponible', 'disponibles', 'precio', 'precios',
    'quiero', 'necesito', 'busco', 'me interesa',
    'buenas tardes', 'buenas noches', 'buenos días',
    'que tal', 'qué tal'
  ];
  const welcomeSent         = !!state.welcomeSent;
  const canResendWelcome    = welcomeSent && diffMs >= RESEND_WELCOME_MS;

  // ── Reset words ──
  const canReset       = !state.step.startsWith('lead_') && state.step !== 'decision_process';
  const isGreeting     = greetingWords.some(p => input.includes(p));
  const isIntentPhrase = intentWords.some(p => input.includes(p));
  const shouldReset    = canReset && (isGreeting || (isIntentPhrase && state.step === 'start'));

  if (shouldReset) {

    if (!welcomeSent) {
      resetState(from);
      await sendMainMenu(from);
      markWelcomeSent(from);
      return;
    }

    if (canResendWelcome) {
      await sendWelcomeBack(from, state);
      resetState(from);
      await sendMainMenu(from);
      markWelcomeSent(from);
      return;
    }

    await sendMessage(from,
`🌻 Bienvenido de nuevo a *Sol Estudio HAB*.
Aquí está el menú de opciones:`);
    await delay(MESSAGE_DELAY);
    resetState(from);
    await sendMenuOptions(from);
    return;
  }

  updateTimestamp(from);

  // ── Post-process decision ──
  if (state.step === 'decision_process') {
    if (input === '1') {
      await sendMessage(from, `📝 ¿Cuál es tu *nombre completo*?`);
      setState(from, 'lead_name');
      return;
    } else if (input === '0') {
      resetState(from);
      return sendMainMenu(from);
    } else {
      await sendButtons(from, 'Por favor elige una opción:', [
        { id: '1', title: '✅ Sí, iniciar' },
        { id: '0', title: '↩️ Menú' },
      ]);
      return;
    }
  }

  // ── Lead data collection ──
  if (state.step.startsWith('lead_')) {
    return handleDataCollection(from, text, state);
  }

  // ── Room navigation ──
  if (state.step === 'viewing_rooms') {
    // \b evita falsos positivos con palabras que solo contienen "mas" como
    // subcadena (además, jamás, demás, atrás) — antes cualquiera de esas
    // disparaba "ver más habitaciones" por accidente.
    if (input === '8' || /\b(mas|m[aá]s)\b/.test(input)) {
      return showMoreRooms(from, state);
    }
    if (input === '0') {
      resetState(from);
      return sendMainMenu(from);
    }
  }

  // ── Secondary menu ──
  if (state.step === 'secondary_menu') {
    if (input === '0') {
      resetState(from);
      return sendMainMenu(from);
    }
  }

  // ── Main menu ──
  switch (input) {
    case '1': return showRooms(from);
    case '2': return showPrices(from);
    case '3': return showWhatIsIncluded(from);
    case '4': return showLocation(from);
    case '5': return showRules(from);
    case '6': return showProcess(from);
    case '7': return startAdminContact(from);
    default: {
      if (input.includes('trabaj')) return showWorkerMessage(from);
      // If it's the first message or initial state, show welcome
      if (state.step === 'start') {
        resetState(from);
        await sendMainMenu(from);
        markWelcomeSent(from);
        return;
      }
      await sendMessage(from,
`No entendí tu mensaje 😊

Escribe un número del *1* al *7* o escribe *hola* para ver el menú.`);
      return;
    }
  }
}

// ─── HELPERS ───────────────────────────────────────────────────────────────────

/**
 * Shuffles an array using the Fisher-Yates algorithm.
 * @param {Array} array - Array to shuffle
 * @returns {Array} New shuffled array
 */
function shuffleArray(array) {
  const copy = [...array];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

/**
 * Sends the room navigation options as native buttons (3 options) or a list (4, when
 * there are more rooms to show — Meta caps reply buttons at 3).
 * @param {string} to - WhatsApp number to send to
 * @param {boolean} hasMore - Whether there are more rooms to show
 */
async function sendRoomOptions(to, hasMore) {
  if (hasMore) {
    await sendList(to, '¿Te gustó alguna? No esperes a que alguien más la tome 🌻', 'Ver opciones', '¿Qué quieres hacer?', [
      { id: '7', title: '🌻 Reservar', description: 'Inicia tu solicitud ahora' },
      { id: '6', title: '📝 Proceso', description: 'Cómo funciona, paso a paso' },
      { id: '8', title: '➕ Más habitaciones', description: 'Sigue viendo opciones disponibles' },
      { id: '0', title: '↩️ Menú', description: 'Volver al menú principal' },
    ]);
    return;
  }
  await sendButtons(to, '¿Te gustó alguna? Resérvala antes de que alguien más lo haga 🌻', [
    { id: '7', title: '🌻 Reservar' },
    { id: '6', title: '📝 Ver proceso' },
    { id: '0', title: '↩️ Menú' },
  ]);
}

/**
 * Sends the secondary menu options (shown after prices, what's included, location,
 * rules) as native reply buttons, and sets the state to 'secondary_menu'.
 * @param {string} to - WhatsApp number to send to
 */
async function sendSecondaryMenuOptions(to) {
  await sendButtons(to, '¿Qué te gustaría hacer ahora?', [
    { id: '1', title: '🛏️ Habitaciones' },
    { id: '7', title: '🙋 Admin' },
    { id: '0', title: '↩️ Menú' },
  ]);
  setState(to, 'secondary_menu');
}

// ─── OPTION 1: ROOMS ───────────────────────────────────────────────────────────

/**
 * Shows available rooms to the user, with pricing if available.
 * @param {string} to - WhatsApp number to send to
 */
async function showRooms(to) {
  await sendMessage(to, '🔍 Consultando habitaciones disponibles...');

  // getRooms() (services/sheets.js) returns { disponibles, enProceso } — aliased
  // here since this function's variables were named in English before this fix.
  const { disponibles: available, enProceso: inProcess } = await getRooms();

  if (available.length === 0 && inProcess.length === 0) {
    await sendMessage(to,
`😔 En este momento no tenemos habitaciones disponibles.

Pero la disponibilidad cambia con frecuencia. Déjame tus datos y serás el *primero* en enterarte apenas se desocupe una. 🌻

📝 ¿Cuál es tu *nombre completo*?`);
    setState(to, 'lead_name', { waitlist: true });
    return;
  }

  let roomsToShow       = available;
  let remainingRooms    = [];
  let pricesMap         = {};

  if (available.length > ROOMS_PER_BATCH) {
    const random      = shuffleArray(available).slice(0, ROOMS_PER_BATCH);
    const shownIds    = random.map(h => h.id);
    roomsToShow       = random;
    remainingRooms    = available.filter(h => !shownIds.includes(h.id));
  }

  if (roomsToShow.length > 0) {
    const prices   = await getPrices();
    pricesMap      = mapPrices(prices);
    const totalAvailable = available.length;
    const label    = totalAvailable === 1 ? 'habitación disponible' : 'habitaciones disponibles';
    await sendMessage(to, `🔥 *${totalAvailable} ${label}*\n\nLa disponibilidad cambia a diario y las habitaciones se asignan rápido. Mira estas y reserva la tuya antes de que alguien más lo haga 👇`);
    for (const h of roomsToShow) {
      const key   = String(h.id || h.nomenclatura || h.nombre || '').toLowerCase().trim();
      const price = pricesMap[key];
      await sendMessage(to, buildRoomCard(h, price));
      await delay(800);
    }
  }

  if (inProcess.length > 0) {
    const namesInProcess = inProcess.map(h => `• ${h.nombre}`).join('\n');
    await sendMessage(to,
`⏳ *Ya en proceso con otros interesados:*
${namesInProcess}

Estas tienen una solicitud activa. Puedes unirte a la *lista de espera* por si alguna se desocupa. 🌻`);
  }

  await sendRoomOptions(to, remainingRooms.length > 0);
  setState(to, 'viewing_rooms', { pendingRooms: remainingRooms, pricesMap });
}

/**
 * Shows the next batch of rooms when the user requests more.
 * @param {string} to - WhatsApp number to send to
 * @param {object} state - Current user state
 */
async function showMoreRooms(to, state) {
  const pending   = state.data.pendingRooms || [];
  const pricesMap = state.data.pricesMap || {};

  if (pending.length === 0) {
    await sendMessage(to, `Ya viste todas las habitaciones disponibles 🌻`);
    await sendRoomOptions(to, false);
    return;
  }

  const nextBatch = pending.slice(0, ROOMS_PER_BATCH);
  const remaining = pending.slice(ROOMS_PER_BATCH);

  await sendMessage(to, `✅ *${pending.length} opciones más* 👇\n\nRecuerda: las habitaciones se asignan rápido, no dejes escapar la que te gusta.`);
  for (const h of nextBatch) {
    const key   = String(h.id || h.nomenclatura || h.nombre || '').toLowerCase().trim();
    const price = pricesMap[key];
    await sendMessage(to, buildRoomCard(h, price));
    await delay(800);
  }

  await sendRoomOptions(to, remaining.length > 0);
  setState(to, 'viewing_rooms', { pendingRooms: remaining, pricesMap });
}

// ─── OPTION 2: PRICES ──────────────────────────────────────────────────────────

/**
 * Shows pricing information and included benefits.
 * @param {string} to - WhatsApp number to send to
 */
async function showPrices(to) {
  await sendMessage(to,
`💰 *Qué incluye tu cuota en Sol Estudio HAB*

Aquí no pagas "arriendo + sorpresas". Es *una sola cuota*, con todo incluido:
✅ Servicios (agua, luz, gas)
✅ Internet WiFi de fibra óptica
✅ Baño privado en tu habitación
✅ Cocina equipada y áreas comunes

En un arriendo tradicional, todo eso va aparte. Aquí ya está incluido. 🙌

*Tu inversión: $370.000 – $420.000 al mes* _(según la habitación)_
⏱️ Estadía mínima: *5 meses*

🤝 *Tarifa preferencial por compromiso:*
• 6 a 11 meses → tarifa preferencial
• 12 meses o más → la mejor tarifa, por tu permanencia

💬 Escribe *1* para ver cada habitación con su precio exacto.`);
  await delay(MESSAGE_DELAY);

  await sendSecondaryMenuOptions(to);
}

// ─── OPTION 3: WHAT'S INCLUDED ─────────────────────────────────────────────────

/**
 * Shows what's included when living at Sol Estudio HAB.
 * @param {string} to - WhatsApp number to send to
 */
async function showWhatIsIncluded(to) {
  await sendMessage(to,
`🏡 *¿Qué incluye vivir en Sol Estudio HAB?*

Un espacio diseñado para tu tranquilidad, estudio y bienestar.

✅ Habitación privada con cerradura
✅ Baño privado en la habitación
✅ Servicios incluidos (agua, luz y gas)
✅ Internet WiFi de fibra óptica de alta velocidad
✅ Acceso a cocina equipada compartida
✅ Acceso a dos neveras compartidas
✅ Zona de lavandería con lavadero y lavadora compartida
✅ Áreas bien iluminadas y ventiladas
✅ Espacios comunes organizados y tranquilos
✅ Ambiente de respeto, orden y privacidad

Algunas habitaciones también incluyen:
⭐ Lavadero privado
⭐ Clósets dobles
⭐ Cama con colchón incluido
⭐ Escritorio y sillas de oficina

*Nuestro objetivo es que vivas cómodo, estudies bien y te sientas seguro.*`);
  await delay(MESSAGE_DELAY);

  await sendSecondaryMenuOptions(to);
}

// ─── OPTION 4: LOCATION ────────────────────────────────────────────────────────

/**
 * Shows the location of Sol Estudio HAB.
 * @param {string} to - WhatsApp number to send to
 */
async function showLocation(to) {
  await sendMessage(to,
`📍 *Ubicación de Sol Estudio HAB*

Villavicencio – Meta, Colombia.

Revisa con calma toda la información de la ubicación:
📄 https://drive.google.com/file/d/1SDsX1CqE-BIl_gQxzgc1NBIM1h91SFNa/view?usp=sharing

📍 Ubicación exacta en Google Maps:
https://maps.app.goo.gl/JD6zBARLc43h8S5D9

Ábrela directamente desde tu celular o navegador.

¿La ubicación se ajusta a lo que necesitas? 😊`);
  await delay(MESSAGE_DELAY);

  await sendSecondaryMenuOptions(to);
}

// ─── OPTION 5: RULES ───────────────────────────────────────────────────────────

/**
 * Shows the coexistence rules of Sol Estudio HAB.
 * @param {string} to - WhatsApp number to send to
 */
async function showRules(to) {
  await sendMessage(to,
`🌟 *Bienvenido a Sol Estudio HAB* 🌟

Un hogar diseñado para estudiantes responsables que valoran el orden, la tranquilidad y el respeto.

1️⃣ *Respeto mutuo*
La comunicación cordial y las acciones conscientes son la base de este espacio.

2️⃣ *Silencio después de las 9:00 p.m.*
El descanso es prioridad.

3️⃣ *Visitas hasta las 9:00 p.m.*
Para preservar la tranquilidad y la seguridad del hogar.

4️⃣ *Espacio libre de humo*
No se permite fumar en ninguna área.

5️⃣ *Áreas comunes limpias y ordenadas*
Especialmente cocina, nevera, comedor y zona de lavandería.

6️⃣ *Cuidado de las pertenencias personales*
Se recomienda no dejar objetos de valor en espacios compartidos.

7️⃣ *Uso responsable de la zona de lavandería*
Cada residente es responsable de su ropa y utensilios.

8️⃣ *Aviso de retiro*
Avisar con al menos 30 días de anticipación.

🏡 *Sol Estudio HAB no es solo una casa.*
Es un ambiente para crecer, estudiar y vivir bien. 🌻`);
  await delay(MESSAGE_DELAY);

  await sendSecondaryMenuOptions(to);
}

// ─── OPTION 6: PROCESS ─────────────────────────────────────────────────────────

/**
 * Shows the process for taking a room.
 * @param {string} to - WhatsApp number to send to
 */
async function showProcess(to) {
  await sendMessage(to,
`📝 *Cómo obtener tu habitación (sin letra pequeña)*

Un proceso claro, 100% digital y con garantías para tu tranquilidad:

1️⃣ *Te enviamos la información*
Toda la documentación llega al correo que compartas con nosotros.

2️⃣ *Solicitud*
Llenas el formulario con los datos del estudiante y del acudiente (obligatorio), junto con los documentos solicitados.

3️⃣ *Confirmas tu intención*
Abono inicial de $50.000 que *hace parte de tu primer mes* (no es un costo adicional). El comprobante va con la solicitud.

4️⃣ *Acuerdo de Buena Fe*
Revisamos tu información y te enviamos el acuerdo para firma digital. Todo de forma remota.

5️⃣ *Entrega de la habitación*
En la fecha acordada: pago del primer mes + depósito de garantía *(reembolsable al final)*.

⏱️ *Tiempo estimado: 1 a 2 días hábiles*
_(Sábados hasta el mediodía. Domingos sin atención administrativa.)_`);
  await delay(MESSAGE_DELAY);

  await sendButtons(to, '¿Te gustaría continuar? 🌻', [
    { id: '1', title: '✅ Sí, iniciar' },
    { id: '0', title: '↩️ Menú' },
  ]);

  setState(to, 'decision_process');
}

// ─── OPTION 7: ADMIN CONTACT ────────────────────────────────────────────────────

/**
 * Starts the process of contacting the admin by collecting lead data.
 * @param {string} to - WhatsApp number to send to
 */
async function startAdminContact(to) {
  await sendMessage(to,
`🌻 ¡Con gusto! Te conecto con el administrador para resolver tus dudas o *reservar tu habitación*.

Para agilizar, cuéntame algunos datos.

📝 ¿Cuál es tu *nombre completo*?`);

  setState(to, 'lead_name');
}

/**
 * Exits the lead data collection process and returns to the main menu.
 * @param {string} to - WhatsApp number to send to
 */
async function exitLeadProcess(to) {
  resetState(to);
  await sendMessage(to, `Entendido 🌻 Volvemos al menú principal.`);
  await delay(MESSAGE_DELAY);
  await sendMainMenu(to);
}

// ─── LEAD DATA COLLECTION ──────────────────────────────────────────────────────

/**
 * Handles step-by-step lead data collection (name, email, university, budget, entry date).
 * @param {string} from - WhatsApp number of the sender
 * @param {string} text - Raw message text
 * @param {object} state - Current user state
 */
async function handleDataCollection(from, text, state) {
  const input = text.toLowerCase().trim();

  if (['cancelar', 'salir', 'no', 'volver'].includes(input)) {
    return exitLeadProcess(from);
  }

  switch (state.step) {

    case 'lead_name':
      setState(from, 'lead_email', { name: text });
      await sendMessage(from,
`Gracias, *${text}* 🌻

¿Cuál es tu *correo electrónico*?
_(Aquí te enviaremos toda la documentación del proceso)_`);
      break;

    case 'lead_email':
      if (!validateEmail(text)) {
        await sendMessage(from,
`El correo que ingresaste no parece válido 😊

Por favor escríbelo de nuevo, por ejemplo: nombre@correo.com`);
        return;
      }
      setState(from, 'lead_university', { email: text });
      await sendMessage(from,
`Perfecto 👍

¿En qué *universidad* estudias o vas a estudiar?`);
      break;

    case 'lead_university':
      setState(from, 'lead_budget', { university: text });
      await sendMessage(from,
`Excelente 😊

¿Cuál es tu *presupuesto mensual* para la habitación?
_(El rango disponible es $370.000 – $420.000 COP)_`);
      break;

    case 'lead_budget':
      if (!validateBudget(text)) {
        await sendMessage(from,
`El presupuesto debe ser un número 😊

Por favor escríbelo solo con dígitos, por ejemplo: 400000`);
        return;
      }
      setState(from, 'lead_date', { budget: text });
      await sendMessage(from,
`Listo 👌

¿Qué *fecha aproximada* tienes para mudarte o visitar?
_(Ejemplo: 1 de junio, segunda semana de julio, etc.)_`);
      break;

    case 'lead_date': {
      setState(from, 'completed', { entryDate: text });
      const data = getState(from).data;

      await sendMessage(from,
`¡Perfecto, *${data.name}*! 🌻

El administrador revisará tu información y se pondrá en contacto contigo muy pronto.

*Resumen de tu solicitud:*
📝 Nombre: ${data.name}
📧 Correo: ${data.email}
🏫 Universidad: ${data.university}
💰 Presupuesto: ${data.budget}
📅 Fecha estimada: ${data.entryDate}

Horario de atención:
Lunes a viernes: 8am – 6pm
Sábados: 9am – 1pm

¡Gracias por tu interés en Sol Estudio HAB! 🌻`);

      await notifyAdmin(data, from);
      break;
    }

    default:
      resetState(from);
      await sendMainMenu(from);
  }
}

// ─── NOTIFY ADMIN ───────────────────────────────────────────────────────────────

/**
 * Notifies the admin about a new validated lead or waitlist lead via WhatsApp and optionally email.
 * @param {object} data - Lead data object
 * @param {string} leadNumber - WhatsApp number of the lead
 */
async function notifyAdmin(data, leadNumber) {
  const header = data.waitlist
    ? '📋 *NUEVO LEAD EN LISTA DE ESPERA - Sol Estudio HAB*'
    : '📌 *NUEVO LEAD VALIDADO - Sol Estudio HAB*';
  const message =
`${header}

📝 Nombre: ${data.name}
📧 Correo: ${data.email}
🏫 Universidad: ${data.university}
💰 Presupuesto: ${data.budget}
📅 Fecha estimada: ${data.entryDate}
📱 WhatsApp: +${leadNumber}

✅ El lead completó todo el proceso del bot.
Escríbele directamente:
wa.me/${leadNumber}`;

  await sendMessage(ADMIN_NUMBER, message);

  // Email notification to admin (no-op if SMTP is not configured).
  if (ADMIN_EMAIL) {
    await sendEmail({
      to: ADMIN_EMAIL,
      subject: `Nuevo lead Sol Estudio HAB: ${data.name}`,
      text: message
    });
  }

  console.log(`📩 Lead notified: ${data.name} (${data.email})`);
}

// ─── WORKER MESSAGE ────────────────────────────────────────────────────────────

/**
 * Sends a message to workers that Sol Estudio HAB is currently only for university students.
 * @param {string} to - WhatsApp number to send to
 */
async function showWorkerMessage(to) {
  await sendMessage(to,
`Gracias por tu interés 🌻

En este momento, *Sol Estudio HAB* es exclusivamente para estudiantes universitarios, ya que la convivencia y la dinámica del hogar están diseñadas específicamente para ese perfil.

Actualmente no estamos recibiendo trabajadores para mantener el ambiente y el estándar que ofrecemos.

Agradecemos tu comprensión y te deseamos mucho éxito en tu búsqueda. 🙏`);
}

// ─── COLD LEAD REACTIVATION ────────────────────────────────────────────────────

/**
 * Reactivates cold leads (23-24h without activity) by sending a template or text message.
 */
async function reactivateColdLeads() {
  const leads = getLeadsToReactivate();
  if (leads.length === 0) return;

  console.log(`📤 Reactivating ${leads.length} cold leads...`);

  const template = process.env.TEMPLATE_REACTIVACION;
  const text =
`Hola 🌻

Ayer estabas viendo las habitaciones de *Sol Estudio HAB*.

¿Te surgió alguna duda? Con gusto te ayudo a encontrar la que mejor se ajuste a ti.

Las habitaciones se asignan rápido y no quisiera que se te escape la que te gustó.

Escribe *1* para ver disponibilidad o *7* para hablar con el administrador 😊`;

  for (const number of leads) {
    // Reactivation happens at 23-24h: the 24h window may be closed,
    // so an approved template is used if configured (TEMPLATE_REACTIVACION).
    if (template) {
      await sendTemplate(number, template, process.env.TEMPLATE_LANG || 'es');
    } else {
      await sendMessage(number, text);
    }

    setState(number, 'reactivated');
    await delay(1000);
  }
}

// Check cold leads every hour
setInterval(reactivateColdLeads, 60 * 60 * 1000);

module.exports = { handleMessage, sendMainMenu };