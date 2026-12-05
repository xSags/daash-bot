const pending = new Map();

async function serializeBan(guildId, userId, action) {
  const key = `${guildId}:${userId}`;
  const previous = pending.get(key);
  const operation = previous ? previous.then(action, action) : Promise.resolve().then(action);
  pending.set(key, operation);
  try {
    return await operation;
  } finally {
    if (pending.get(key) === operation) pending.delete(key);
  }
}

module.exports = { serializeBan };
