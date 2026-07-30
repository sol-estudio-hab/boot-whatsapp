const fs = require('fs');
const path = require('path');
const STATE_FILE = path.join(__dirname, '..', 'data', 'estado.json');

/**
 * Loads all conversation states from disk.
 * @returns {Object} State object keyed by phone number
 */
function loadStates() {
  try {
    if (!fs.existsSync(STATE_FILE)) return {};
    const raw = fs.readFileSync(STATE_FILE, 'utf-8');
    const parsed = JSON.parse(raw);
    return Object.fromEntries(Object.entries(parsed).map(([number, state]) => [
      number,
      {
        ...state,
        lastMessage: state.lastMessage ? new Date(state.lastMessage) : new Date(),
        lastWelcome: state.lastWelcome ? new Date(state.lastWelcome) : null
      }
    ]));
  } catch (error) {
    console.error('Error loading states from disk:', error);
    return {};
  }
}

/**
 * Saves all conversation states to disk atomically.
 * Writes to a .tmp file first, then renames to prevent corruption.
 */
function saveStates() {
  try {
    const dir = path.dirname(STATE_FILE);
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }

    const serializable = Object.fromEntries(Object.entries(states).map(([number, state]) => [
      number,
      {
        ...state,
        lastMessage: state.lastMessage ? state.lastMessage.toISOString() : null,
        lastWelcome: state.lastWelcome ? state.lastWelcome.toISOString() : null
      }
    ]));

    const tmpFile = STATE_FILE + '.tmp';
    fs.writeFileSync(tmpFile, JSON.stringify(serializable, null, 2), 'utf-8');
    fs.renameSync(tmpFile, STATE_FILE);
  } catch (error) {
    console.error('Error saving states to disk:', error);
  }
}

const states = loadStates();

/**
 * Returns the state for a given phone number.
 * Auto-creates a default state if none exists.
 * @param {string} number - Phone number
 * @returns {Object} Conversation state object
 */
function getState(number) {
  if (!states[number]) {
    states[number] = {
      step: 'start',
      data: {},
      lastMessage: new Date(),
      welcomeSent: false,
      lastWelcome: null
    };
    saveStates();
  }
  return states[number];
}

/**
 * Updates the step and data for a phone number.
 * @param {string} number - Phone number
 * @param {string} step - New conversation step
 * @param {Object} data - Additional data to merge
 */
function setState(number, step, data = {}) {
  states[number] = {
    step,
    data: { ...(states[number]?.data || {}), ...data },
    lastMessage: new Date(),
    welcomeSent: states[number]?.welcomeSent || false,
    lastWelcome: states[number]?.lastWelcome || null
  };
  saveStates();
}

/**
 * Marks the welcome message as sent for a phone number.
 * @param {string} number - Phone number
 */
function markWelcomeSent(number) {
  states[number] = {
    ...(states[number] || getState(number)),
    welcomeSent: true,
    lastWelcome: new Date(),
    lastMessage: new Date()
  };
  saveStates();
}

/**
 * Resets a conversation to the start step.
 * Preserves the user's name, welcomeSent, and lastWelcome if they exist.
 * @param {string} number - Phone number
 */
function resetState(number) {
  const prev = states[number] || {};
  states[number] = {
    step: 'start',
    data: prev.data?.name ? { name: prev.data.name } : {},
    lastMessage: new Date(),
    welcomeSent: prev.welcomeSent || false,
    lastWelcome: prev.lastWelcome || null
  };
  saveStates();
}

/**
 * Updates only the lastMessage timestamp for a phone number.
 * @param {string} number - Phone number
 */
function updateTimestamp(number) {
  if (states[number]) {
    states[number].lastMessage = new Date();
  }
}

/**
 * Returns all conversation states keyed by phone number.
 * Exposed read-only for the admin API; do not mutate the returned object.
 * @returns {Object} State object keyed by phone number
 */
function getAllStates() {
  return states;
}

/**
 * Returns phone numbers of leads that haven't responded in >= 23 hours
 * and whose step is not 'completed' or 'reactivated'.
 * @returns {string[]} Array of phone numbers to reactivate
 */
function getLeadsToReactivate() {
  const now = new Date();
  const limit23h = 23 * 60 * 60 * 1000;

  return Object.entries(states)
    .filter(([number, state]) => {
      const diff = now - new Date(state.lastMessage);
      return diff >= limit23h &&
             state.step !== 'completed' &&
             state.step !== 'reactivated';
    })
    .map(([number]) => number);
}

module.exports = { getState, setState, resetState, updateTimestamp, getLeadsToReactivate, markWelcomeSent, getAllStates };