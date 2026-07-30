# 📱 Guía Completa: Bot de WhatsApp para Habitaciones
> Documento de referencia para reconfiguración desde cero

---

## ✅ RESUMEN DE LO QUE TIENES FUNCIONANDO

| Componente | Estado | Detalle |
|---|---|---|
| Cuenta Meta Developer | ✅ Listo | developers.facebook.com |
| App "Bot Habitaciones" | ✅ Listo | Portfolio: kike |
| WhatsApp Business API | ✅ Listo | Conectada a la app |
| Webhook configurado | ✅ Listo | Con Cloudflared (temporal) |
| Mensajes suscritos | ✅ Listo | Campo "messages" activo |
| Servidor Node.js | ✅ Listo | Puerto 3000 |
| Cloudflared | ✅ Listo | Túnel temporal para pruebas |
| Bot respondiendo | ✅ Listo | Menú automático funcional |

---

## 🗂️ ESTRUCTURA DEL PROYECTO

```
bot-habitaciones/
├── index.js          ← Servidor principal y webhook
├── .env              ← Credenciales privadas (NUNCA compartir)
├── handlers/
│   └── menu.js       ← Lógica del menú y respuestas
└── package.json      ← Dependencias del proyecto
```

---

## 🔐 CREDENCIALES IMPORTANTES

### Dónde encontrarlas en Meta Developer

**Ruta:** developers.facebook.com → Tu App → Configuración de la API

| Dato | Dónde está | Para qué sirve |
|---|---|---|
| Phone Number ID | Configuración de la API → sección "De" | Identificar tu número en la API |
| WABA ID | Configuración de la API → junto al Phone Number ID | ID de tu cuenta WhatsApp Business |
| Access Token | Botón "Generar token de acceso" | Autenticar peticiones a Meta |
| Verify Token | Lo inventas tú | Verificar que el webhook es tuyo |

### Archivo .env (ubicación: raíz del proyecto)
```
PHONE_NUMBER_ID=1147940461734148
WHATSAPP_TOKEN=tu_token_aquí
VERIFY_TOKEN=bothabitaciones2024
PORT=3000
```

> ⚠️ El VERIFY_TOKEN lo inventas tú. Puede ser cualquier palabra sin espacios.
> Debe coincidir EXACTAMENTE con el que escribes en Meta Developer al configurar el webhook.

---

## 📋 PASOS DE CONFIGURACIÓN COMPLETOS

---

### PASO 1: Crear App en Meta Developer

1. Ve a **developers.facebook.com**
2. Inicia sesión con tu cuenta de Facebook
3. Clic en **"My Apps"** → **"Create App"**
4. Tipo de app: **"Other"** → **"Business"** → Next
5. Llena los datos:
   - App name: `Bot Habitaciones`
   - Email de contacto: tu correo
   - Business Account: selecciona tu cuenta
6. Clic en **"Create App"**

---

### PASO 2: Agregar WhatsApp a la App

1. En el Dashboard busca la sección **"Agregar casos de uso"**
2. Filtra por **"Mensajes comerciales"** o busca WhatsApp
3. Selecciona **"Conectarte con los clientes a través de WhatsApp"** ✅
4. Clic en **"Siguiente"**
5. Selecciona tu portfolio comercial **(kike)** → **"Siguiente"**
6. Se crea la app con WhatsApp configurado

---

### PASO 3: Obtener credenciales

**Ruta:** Tu App → Menú izquierdo → **"Inicio rápido"** → **"Empezar a usar la API"**

1. En el campo **"De"** verás el número de prueba de Meta
2. Anota el **Phone Number ID** (número largo debajo del campo)
3. Anota el **WABA ID** (a la derecha del Phone Number ID)
4. Clic en **"Generar token de acceso"** → copia y guarda el token
5. En el campo **"Para"** agrega tu número personal como tester
6. Meta te envía un código por WhatsApp para verificarlo

---

### PASO 4: Preparar el computador

```bash
# Verificar Node.js (debe ser v20 o superior)
node --version
npm --version

# Instalar Cloudflared globalmente
npm install -g cloudflared

# Verificar Cloudflared
cloudflared --version
```

---

### PASO 5: Crear el proyecto

```bash
mkdir bot-habitaciones
cd bot-habitaciones
npm init -y
npm install express axios dotenv
```

Luego crea el archivo `.env` con tus credenciales reales.

---

### PASO 6: Crear los archivos del bot

#### index.js (servidor principal)
```javascript
require('dotenv').config();
const express = require('express');
const app = express();
app.use(express.json());

// Header legacy de LocalTunnel (no-op con Cloudflared, se deja por si algún día
// se vuelve a usar LocalTunnel; Cloudflared no necesita este bypass).
app.use((req, res, next) => {
  res.setHeader('Bypass-Tunnel-Reminder', 'true');
  next();
});

const { handleMessage } = require('./handlers/menu');

// Verificación del webhook con Meta
app.get('/webhook', (req, res) => {
  const mode = req.query['hub.mode'];
  const token = req.query['hub.verify_token'];
  const challenge = req.query['hub.challenge'];

  if (mode === 'subscribe' && token === process.env.VERIFY_TOKEN) {
    console.log('✅ Webhook verificado correctamente');
    res.status(200).send(challenge);
  } else {
    res.sendStatus(403);
  }
});

// Recibe mensajes entrantes de WhatsApp
app.post('/webhook', async (req, res) => {
  const body = req.body;

  if (body.object === 'whatsapp_business_account') {
    const entry = body.entry?.[0];
    const changes = entry?.changes?.[0];
    const message = changes?.value?.messages?.[0];

    if (message) {
      const from = message.from;
      const text = message.text?.body?.toLowerCase().trim();
      console.log(`📩 Mensaje de ${from}: ${text}`);
      await handleMessage(from, text);
    }
  }

  res.sendStatus(200);
});

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => {
  console.log(`🚀 Servidor corriendo en puerto ${PORT}`);
});
```

#### handlers/menu.js (lógica del menú)
```javascript
const axios = require('axios');

const PHONE_NUMBER_ID = process.env.PHONE_NUMBER_ID;
const WHATSAPP_TOKEN = process.env.WHATSAPP_TOKEN;

async function sendMessage(to, text) {
  try {
    await axios.post(
      `https://graph.facebook.com/v18.0/${PHONE_NUMBER_ID}/messages`,
      {
        messaging_product: 'whatsapp',
        to,
        type: 'text',
        text: { body: text }
      },
      {
        headers: {
          Authorization: `Bearer ${WHATSAPP_TOKEN}`,
          'Content-Type': 'application/json'
        }
      }
    );
  } catch (error) {
    console.error('❌ Error enviando mensaje:', error.response?.data);
  }
}

async function sendMenuPrincipal(to) {
  const mensaje = `👋 ¡Hola! Bienvenido a *Habitaciones Kike*

Elige una opción:

1️⃣ Ver habitaciones disponibles
2️⃣ Consultar precios
3️⃣ Ubicación y servicios
4️⃣ Requisitos para alquilar
5️⃣ Agendar una visita
6️⃣ Hablar con el propietario

Responde con el número de tu elección 👇`;

  await sendMessage(to, mensaje);
}

async function handleMessage(from, text) {
  switch (text) {
    case '1':
      await sendMessage(from, '🏠 Habitaciones amobladas con:\n\n✅ Cama doble\n✅ Escritorio\n✅ Armario\n✅ WiFi incluido\n✅ Baño compartido\n\nEscribe *5* para agendar una visita.');
      break;
    case '2':
      await sendMessage(from, '💰 Precios:\n\n🏠 Habitación estándar: $X.XXX.XXX COP/mes\n🏠 Habitación premium: $X.XXX.XXX COP/mes\n\n✅ Servicios incluidos\n✅ WiFi incluido\n\nEscribe *5* para agendar.');
      break;
    case '3':
      await sendMessage(from, '📍 Ubicados en:\n\n[Tu dirección]\n\nCerca de:\n🏫 [Universidad]\n🚌 [Transporte]\n🛒 [Supermercado]');
      break;
    case '4':
      await sendMessage(from, '📋 Requisitos:\n\n✅ Ser estudiante universitario\n✅ Carta de matrícula\n✅ Codeudor o fiador\n✅ Depósito de 1 mes\n✅ Documento de identidad');
      break;
    case '5':
      await sendMessage(from, '📅 Para agendar necesito:\n\n1. Nombre completo\n2. Universidad\n3. Fecha preferida\n\nEscríbeme esos datos 🗓️');
      break;
    case '6':
      await sendMessage(from, '📞 El propietario se comunicará contigo pronto.\n\nHorario:\nLun-Vie: 8am - 6pm\nSáb: 9am - 1pm');
      break;
    default:
      await sendMenuPrincipal(from);
      break;
  }
}

module.exports = { handleMessage };
```

---

### PASO 7: Ejecutar el servidor

Necesitas **dos terminales abiertas simultáneamente:**

**Terminal 1 - Servidor:**
```bash
cd bot-habitaciones
node index.js
```
Debe mostrar: `🚀 Servidor corriendo en puerto 3000`

**Terminal 2 - Túnel:**
```bash
cloudflared tunnel --url http://localhost:3000
```
Debe mostrar una línea como: `https://xxxx.trycloudflare.com`

> ⚠️ La URL de Cloudflared cambia cada vez que lo reinicias.
> Cada vez que reinicies debes actualizar el webhook en Meta.

---

### PASO 8: Configurar el Webhook en Meta

**Ruta:** Tu App → Menú izquierdo → **"Configuración"** (no "Configuración de la API")

1. En el campo **"URL de devolución de llamada"** escribe:
   ```
   https://xxxx.trycloudflare.com/webhook
   ```
   ⚠️ Reemplaza `xxxx` con tu URL real de Cloudflared
   ⚠️ No olvides agregar `/webhook` al final

2. En el campo **"Token de verificación"** escribe:
   ```
   bothabitaciones2024
   ```
   ⚠️ Debe ser EXACTAMENTE igual al VERIFY_TOKEN de tu archivo .env

3. Clic en **"Verificar y guardar"**

> Si falla: verifica que el servidor esté corriendo y que Cloudflared esté activo

---

### PASO 9: Suscribir el campo messages

**Ruta:** Tu App → Menú izquierdo → **"Configuración"** → bajar hasta ver la lista de campos

1. Busca el campo **"messages"** en la lista
2. Activa el toggle → debe quedar en azul con texto **"Suscritos"** ✅
3. Los demás campos déjalos en "No suscritos"

---

## 🔄 CÓMO REINICIAR TODO DESDE CERO

Si cierras el computador o reinicias, sigue estos pasos:

```
1. Abre terminal → cd bot-habitaciones
2. Terminal 1: node index.js (o npm start)
3. Terminal 2: cloudflared tunnel --url http://localhost:3000
4. Copia la nueva URL de Cloudflared (https://xxxx.trycloudflare.com)
5. Ve a Meta Developer → Configuración → Webhook
6. Actualiza la URL con la nueva de Cloudflared + /webhook
7. Clic en "Verificar y guardar"
8. Listo, el bot vuelve a funcionar ✅
```

---

## ⚠️ PROBLEMAS COMUNES Y SOLUCIONES

| Problema | Causa | Solución |
|---|---|---|
| Meta no verifica webhook | Cloudflared no está activo | Verifica Terminal 2 |
| Bot no responde | Servidor no está corriendo | Verifica Terminal 1 |
| URL de webhook inválida | Cloudflared reiniciado | Actualizar URL en Meta |
| Token error | Token expirado (24h) | Generar nuevo token en Meta |
| "No suscritos" en messages | Campo no activado | Activar toggle en Configuración |

---

## 🚀 PRÓXIMOS PASOS PENDIENTES

```
[ ] Agregar número real de producción (tu SIM del bot)
[ ] Crear token permanente (no expira en 24h)
[ ] Personalizar menú con precios y datos reales
[ ] Agregar lógica de recordatorios de pago
[ ] Deploy en Railway (URL fija, sin Cloudflared)
[ ] Agregar número real en Meta y verificar
```

---

## 💡 NOTAS IMPORTANTES

- **Cloudflared (túnel rápido) es temporal:** Solo para desarrollo. En producción usa Railway.
- **Token de acceso:** El temporal expira en 24 horas. Crear token permanente antes de producción.
- **Número de prueba:** Meta te da +1 555 155 7155 para pruebas. Tu número real va en producción.
- **VERIFY_TOKEN:** Es una palabra que tú inventas. No es un token de Meta.
- **Dos números:** Número 1 (SIM actual) para el bot. Número 2 (SIM nueva) para comunicación con residentes.

---

*Documento generado el 17/05/2026*
