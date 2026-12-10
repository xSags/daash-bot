const fs = require('fs');
const path = require('path');

const FILE = process.env.DATA_FILE || path.join(__dirname, '..', '..', 'data', 'data.json');
let data = {};
try {
  data = JSON.parse(fs.readFileSync(FILE, 'utf8'));
} catch (error) {
  if (error.code !== 'ENOENT') throw error;
}

const save = () => {
  fs.mkdirSync(path.dirname(FILE), { recursive: true });
  fs.writeFileSync(FILE, JSON.stringify(data, null, 2));
};

const DEFAULTS = {
  enabled: false,
  punishment: 'ban',
  logChannel: null,
  botLanguage: null,
  whitelist: [],
  admins: [],
  antiping: { enabled: false, whitelist: [], action: 'nickname', nickname: 'Me di a Valentino', timeoutMinutes: 10 },
  antilink: { enabled: false },
  autoTag: { channel: null },
  limits: { ban: 3, kick: 3, channelDelete: 2, channelCreate: 3, roleDelete: 2, roleCreate: 3, webhook: 2, botAdd: 1, perms: 1 },
};

function guild(id) {
  if (!data[id]) data[id] = JSON.parse(JSON.stringify(DEFAULTS));
  const g = data[id];
  g.limits = { ...DEFAULTS.limits, ...g.limits };
  if (!g.antiping || typeof g.antiping !== 'object' || Array.isArray(g.antiping)) {
    g.antiping = { enabled: false, whitelist: [] };
  }
  if (typeof g.antiping.enabled !== 'boolean') g.antiping.enabled = false;
  if (!Array.isArray(g.antiping.whitelist)) g.antiping.whitelist = [];
  if (!['nickname', 'kick', 'timeout'].includes(g.antiping.action)) g.antiping.action = 'nickname';
  if (typeof g.antiping.nickname !== 'string') g.antiping.nickname = 'Me di a Valentino';
  if (!Number.isInteger(g.antiping.timeoutMinutes) || g.antiping.timeoutMinutes < 1 || g.antiping.timeoutMinutes > 40320) {
    g.antiping.timeoutMinutes = 10;
  }
  if (!g.antilink || typeof g.antilink !== 'object' || Array.isArray(g.antilink)) g.antilink = { enabled: false };
  if (typeof g.antilink.enabled !== 'boolean') g.antilink.enabled = false;
  if (!g.autoTag || typeof g.autoTag !== 'object' || Array.isArray(g.autoTag)) g.autoTag = { channel: null };
  if (typeof g.autoTag.channel !== 'string') g.autoTag.channel = null;
  if (g.restrictedCommands && Object.hasOwn(g.restrictedCommands, 'hardban')) {
    delete g.restrictedCommands.hardban;
    save();
  }
  return g;
}

function global() {
  if (!data._global) data._global = { vc: {} };
  data._global.vc ||= {};
  data._global.lastfm ||= { accounts: {}, pending: {} };
  data._global.lastfm.accounts ||= {};
  data._global.lastfm.pending ||= {};
  for (const config of Object.values(data._global.vc)) {
    if (!config.temp || Array.isArray(config.temp)) config.temp = {};
  }
  if (Object.hasOwn(data._global, 'blacklist')) {
    delete data._global.blacklist;
    save();
  }
  return data._global;
}

module.exports = { guild, global, save };