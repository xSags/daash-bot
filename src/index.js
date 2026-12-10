require('dotenv').config();
const fs = require('fs');
const path = require('path');
const { Client, GatewayIntentBits, Partials, Collection } = require('discord.js');
const { setupMusic } = require('./utils/music');

const token = process.env.DISCORD_TOKEN?.trim() || process.env.TOKEN?.trim();
if (!token) {
  throw new Error('Falta DISCORD_TOKEN. Añádelo en las variables del servidor de Sparked Host o en .env.');
}

const client = new Client({
  intents: [
    GatewayIntentBits.Guilds,
    GatewayIntentBits.GuildMembers,
    GatewayIntentBits.GuildModeration,
    GatewayIntentBits.GuildWebhooks,
    GatewayIntentBits.GuildVoiceStates,
    GatewayIntentBits.GuildMessages,
    GatewayIntentBits.MessageContent,
  ],
  partials: [Partials.GuildMember, Partials.Message],
});

client.prefix = process.env.PREFIX || ',';
client.commands = new Collection();
client.aliases = new Collection();
setupMusic(client);

for (const dir of fs.readdirSync(path.join(__dirname, 'commands'))) {
  for (const file of fs.readdirSync(path.join(__dirname, 'commands', dir)).filter((f) => f.endsWith('.js'))) {
    if (process.env.DISABLE_LASTFM?.toLowerCase() === 'true' &&
      dir === 'utility' && file === 'lastfm.js') continue;
    const cmd = require(`./commands/${dir}/${file}`);
    cmd.category = dir;
    client.commands.set(cmd.name, cmd);
    (cmd.aliases || []).forEach((a) => client.aliases.set(a, cmd.name));
  }
}

for (const file of fs.readdirSync(path.join(__dirname, 'events')).filter((f) => f.endsWith('.js'))) {
  const ev = require(`./events/${file}`);
  client[ev.once ? 'once' : 'on'](ev.name, (...args) => ev.execute(client, ...args));
}

client.login(token);