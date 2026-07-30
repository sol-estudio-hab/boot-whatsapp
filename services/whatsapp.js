const axios = require('axios');

const PHONE_NUMBER_ID = process.env.PHONE_NUMBER_ID;
const WHATSAPP_TOKEN  = process.env.WHATSAPP_TOKEN;
const GRAPH_VERSION   = process.env.GRAPH_API_VERSION || 'v18.0';

const GRAPH_URL = `https://graph.facebook.com/${GRAPH_VERSION}/${PHONE_NUMBER_ID}/messages`;
const AUTH_HEADERS = {
  Authorization: `Bearer ${WHATSAPP_TOKEN}`,
  'Content-Type': 'application/json'
};

/**
 * Sends a text message via WhatsApp Graph API.
 * @param {string} to - Recipient phone number
 * @param {string} text - Message text
 * @returns {Promise<boolean>} True if sent successfully
 */
async function sendMessage(to, text) {
  try {
    await axios.post(
      GRAPH_URL,
      { messaging_product: 'whatsapp', to, type: 'text', text: { body: text } },
      { headers: AUTH_HEADERS }
    );
    console.log(`✅ Message sent to ${to}`);
    return true;
  } catch (error) {
    const apiError = error.response?.data?.error;
    const code   = apiError?.code;
    if (code === 131047 || code === 131026) {
      console.error(`⚠️ Text to ${to} rejected: 24h window closed (code ${code}). Use an approved template.`);
    } else {
      console.error(`❌ Error sending message to ${to}:`, apiError || error.message);
    }
    return false;
  }
}

/**
 * Sends an approved template message via WhatsApp Graph API.
 * Required for messages outside the 24h free-form window.
 * @param {string} to - Recipient phone number
 * @param {string} templateName - Approved Meta template name
 * @param {string} languageCode - Language code (default 'es')
 * @param {Array} components - Template components
 * @returns {Promise<boolean>} True if sent successfully
 */
async function sendTemplate(to, templateName, languageCode = 'es', components = []) {
  try {
    await axios.post(
      GRAPH_URL,
      {
        messaging_product: 'whatsapp',
        to,
        type: 'template',
        template: {
          name: templateName,
          language: { code: languageCode },
          ...(components.length ? { components } : {})
        }
      },
      { headers: AUTH_HEADERS }
    );
    console.log(`✅ Template "${templateName}" sent to ${to}`);
    return true;
  } catch (error) {
    console.error(`❌ Error sending template "${templateName}" to ${to}:`, error.response?.data?.error || error.message);
    return false;
  }
}

/**
 * Sends multiple text messages sequentially with a 500ms delay between them.
 * @param {string} to - Recipient phone number
 * @param {string[]} textos - Array of message texts
 */
async function sendMessages(to, textos) {
  for (const texto of textos) {
    await sendMessage(to, texto);
    await new Promise(r => setTimeout(r, 500));
  }
}

/**
 * Sends an interactive reply-buttons message (Meta allows at most 3 buttons).
 * @param {string} to - Recipient phone number
 * @param {string} bodyText - Message body text
 * @param {{id: string, title: string}[]} buttons - Up to 3 buttons (title max 20 chars)
 * @returns {Promise<boolean>} True if sent successfully
 */
async function sendButtons(to, bodyText, buttons) {
  try {
    await axios.post(
      GRAPH_URL,
      {
        messaging_product: 'whatsapp',
        to,
        type: 'interactive',
        interactive: {
          type: 'button',
          body: { text: bodyText },
          action: {
            buttons: buttons.map(b => ({ type: 'reply', reply: { id: b.id, title: b.title } }))
          }
        }
      },
      { headers: AUTH_HEADERS }
    );
    console.log(`✅ Buttons sent to ${to}`);
    return true;
  } catch (error) {
    console.error(`❌ Error sending buttons to ${to}:`, error.response?.data?.error || error.message);
    return false;
  }
}

/**
 * Sends an interactive list message (Meta allows at most 10 rows total).
 * @param {string} to - Recipient phone number
 * @param {string} bodyText - Message body text
 * @param {string} buttonLabel - Label of the button that opens the list (max 20 chars)
 * @param {string} sectionTitle - Title of the single section (max 24 chars)
 * @param {{id: string, title: string, description?: string}[]} rows - Up to 10 rows (title max 24, description max 72)
 * @returns {Promise<boolean>} True if sent successfully
 */
async function sendList(to, bodyText, buttonLabel, sectionTitle, rows) {
  try {
    await axios.post(
      GRAPH_URL,
      {
        messaging_product: 'whatsapp',
        to,
        type: 'interactive',
        interactive: {
          type: 'list',
          body: { text: bodyText },
          action: {
            button: buttonLabel,
            sections: [{ title: sectionTitle, rows }]
          }
        }
      },
      { headers: AUTH_HEADERS }
    );
    console.log(`✅ List sent to ${to}`);
    return true;
  } catch (error) {
    console.error(`❌ Error sending list to ${to}:`, error.response?.data?.error || error.message);
    return false;
  }
}

module.exports = { sendMessage, sendMessages, sendTemplate, sendButtons, sendList };