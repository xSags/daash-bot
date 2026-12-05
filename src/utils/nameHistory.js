const db = require('./db');

function record(guildId, userId, kind, before, after) {
  if (before === after) return;
  const cfg = db.guild(guildId);
  cfg.nameHistory ||= {};
  const history = cfg.nameHistory[userId] ||= { usernames: [], nicknames: [] };
  const entries = history[kind];
  for (const value of [before, after]) {
    if (value && entries.at(-1) !== value) entries.push(value);
  }
  if (entries.length > 50) entries.splice(0, entries.length - 50);
  db.save();
}

module.exports = { record };
