const axios = require('axios');

const SHEET_ID       = process.env.SHEET_ID;
const PRICE_SHEET_ID = process.env.PRICE_SHEET_ID;
const SHEET_NAME     = 'Habitaciones';
const PRICE_SHEET_NAME = 'Precios';

/**
 * Maps a gviz row cells into a column-named object.
 * @param {Object} row - Gviz row object with `c` array
 * @param {string[]} cols - Column label array
 * @returns {Object} Mapped row object
 */
function parseRowValues(row, cols) {
  const obj = {};
  row.c.forEach((cell, i) => {
    obj[cols[i]] = cell ? cell.v : '';
  });
  return obj;
}

/**
 * Normalizes a string key to lowercase with trimmed whitespace.
 * @param {*} value - Value to normalize
 * @returns {string} Normalized key
 */
function normalizeKey(value) {
  return String(value || '').toLowerCase().trim();
}

/**
 * Extracts a numeric value from a money string.
 * @param {*} value - Raw value (number or string with currency symbols)
 * @returns {number|null} Parsed number or null if invalid
 */
function formatMoney(value) {
  const number = Number(String(value).replace(/[^0-9.-]+/g, ''));
  return Number.isFinite(number) ? number : null;
}

/**
 * Reads a public Google Sheet via the gviz JSON endpoint.
 * @param {string} sheetId - Google Sheet ID
 * @param {string} sheetName - Sheet tab name
 * @returns {Promise<Object[]>} Array of row objects
 */
async function readSheet(sheetId, sheetName) {
  if (!sheetId) {
    console.warn(`Sheet ID not configured for ${sheetName}.`);
    return [];
  }

  try {
    const url = `https://docs.google.com/spreadsheets/d/${sheetId}/gviz/tq?tqx=out:json&sheet=${sheetName}`;
    const response = await axios.get(url);

    const raw = response.data;
    const json = JSON.parse(raw.substring(raw.indexOf('{'), raw.lastIndexOf('}') + 1));
    const rows = json.table.rows || [];
    const cols = json.table.cols.map(c => c.label.toLowerCase().trim());

    return rows.map(row => parseRowValues(row, cols));
  } catch (error) {
    console.error(`Error reading Google Sheets (${sheetName}):`, error.message);
    return [];
  }
}

/**
 * Gets available rooms from the Google Sheet.
 * @returns {Promise<Object[]>} Available rooms
 */
async function getAvailable() {
  const all = await readSheet(SHEET_ID, SHEET_NAME);
  return all.filter(h => String(h.estado).toLowerCase() === 'disponible');
}

/**
 * Gets in-process rooms from the Google Sheet.
 * @returns {Promise<Object[]>} Rooms in process
 */
async function getInProcess() {
  const all = await readSheet(SHEET_ID, SHEET_NAME);
  return all.filter(h => String(h.estado).toLowerCase() === 'en_proceso');
}

/**
 * Reads rooms once and splits by status.
 * @returns {Promise<{disponibles: Object[], enProceso: Object[]}>} Split rooms
 */
async function getRooms() {
  const all = await readSheet(SHEET_ID, SHEET_NAME);
  return {
    disponibles: all.filter(h => String(h.estado).toLowerCase() === 'disponible'),
    enProceso:   all.filter(h => String(h.estado).toLowerCase() === 'en_proceso')
  };
}

/**
 * Reads the price sheet.
 * @returns {Promise<Object[]>} Price rows
 */
async function getPrices() {
  return await readSheet(PRICE_SHEET_ID, PRICE_SHEET_NAME);
}

/**
 * Creates a normalized key-value map from price rows.
 * @param {Object[]} precios - Array of price row objects
 * @returns {Object} Map keyed by normalized room identifier
 */
function mapPrices(precios) {
  return Object.fromEntries(precios.map(precio => [
    normalizeKey(precio.id || precio.nomenclatura || precio.habitacion || precio.nombre),
    {
      price_5_months: formatMoney(precio['5 meses'] || precio['valor de 5 meses'] || precio.price_5_months || precio.price_5),
      price_6_11_months: formatMoney(precio['6 a 11 meses'] || precio['valor de 6 a 11 meses'] || precio.price_6_11_months || precio.price_6_11),
      price_12_months: formatMoney(precio['12+ meses'] || precio['valor de 12 meses o más'] || precio.price_12_months || precio.price_12)
    }
  ]));
}

/**
 * Builds a formatted room card message.
 * @param {Object} h - Room object from sheet
 * @param {Object|null} precio - Price object with tiers or null
 * @returns {string} Formatted room card text
 */
function buildRoomCard(h, precio) {
  const defaultPrice = Number(h.precio);
  const hasPrices = precio && (precio.price_5_months || precio.price_6_11_months || precio.price_12_months);
  const priceLines = hasPrices
    ? `💰 *Tu inversión, según el compromiso:*
• 5 meses: *$${precio.price_5_months?.toLocaleString('es-CO')}/mes*
• 6 a 11 meses: *$${precio.price_6_11_months?.toLocaleString('es-CO')}/mes* (tarifa preferencial)
• 12 meses o más: *$${precio.price_12_months?.toLocaleString('es-CO')}/mes* (mejor tarifa)`
    : `💰 Inversión: $${Number.isFinite(defaultPrice) ? defaultPrice.toLocaleString('es-CO') : h.precio}/mes
⏱️ Estadía mínima: *5 meses*`;

  return `🌻 *${h.nombre}* – ${h.descripcion_corta}

${h.descripcion_completa}

${priceLines}

✅ Servicios incluidos (agua, luz y gas), WiFi de fibra y áreas comunes — sin costos ocultos.

📎 Video tour:
${h.video_url}`;
}

module.exports = {
  getAvailable,
  getInProcess,
  getRooms,
  getPrices,
  mapPrices,
  buildRoomCard
};