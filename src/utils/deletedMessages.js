const TTL = 2 * 60 * 60 * 1000;
const channels = new Map();

function prune(key) {
  const state = channels.get(key);
  if (!state) return;
  const cutoff = Date.now() - TTL;
  state.entries = state.entries.filter((entry) => entry.deletedAt > cutoff);
  if (!state.entries.length) {
    channels.delete(key);
    return;
  }
  state.timer = setTimeout(() => prune(key), Math.max(1, state.entries[0].deletedAt + TTL - Date.now()));
  state.timer.unref();
}

function add(message) {
  if (!message.guildId || !message.author || message.author.bot || !message.content) return;
  const key = `${message.guildId}:${message.channelId}`;
  let state = channels.get(key);
  if (!state) {
    state = { entries: [], timer: null };
    channels.set(key, state);
  }
  state.entries.push({ author: message.author.username, content: message.content.slice(0, 1900), deletedAt: Date.now() });
  if (state.entries.length > 100) state.entries.shift();
  if (!state.timer) {
    state.timer = setTimeout(() => prune(key), TTL);
    state.timer.unref();
  }
}

function list(guildId, channelId) {
  const state = channels.get(`${guildId}:${channelId}`);
  return state ? state.entries.filter((entry) => entry.deletedAt > Date.now() - TTL).slice().reverse() : [];
}

function clear(guildId, channelId) {
  const key = `${guildId}:${channelId}`;
  const state = channels.get(key);
  if (!state) return 0;
  clearTimeout(state.timer);
  channels.delete(key);
  return state.entries.length;
}

module.exports = { add, clear, list };
