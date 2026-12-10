require('dotenv').config();

const { Client, GatewayIntentBits } = require('discord.js');

const token = process.env.DISCORD_TOKEN?.trim() || process.env.TOKEN?.trim();

if (!token) {
  console.error('Falta DISCORD_TOKEN o TOKEN en el archivo .env.');
  process.exit(1);
}

const client = new Client({
  intents: [GatewayIntentBits.Guilds],
});

let finished = false;

function stop(exitCode) {
  if (finished) return;
  finished = true;
  client.destroy();
  process.exitCode = exitCode;
}

const timeout = setTimeout(() => {
  console.error('Discord no respondió a tiempo.');
  stop(1);
}, 30_000);
timeout.unref();

client.once('clientReady', () => {
  clearTimeout(timeout);

  const guilds = [...client.guilds.cache.values()]
    .sort((left, right) => left.name.localeCompare(right.name));

  console.log(`\nServidores conectados: ${guilds.length}\n`);

  for (const [index, guild] of guilds.entries()) {
    console.log(`${index + 1}. ${guild.name}`);
    console.log(`   ID: ${guild.id}`);
    console.log(`   Miembros: ${guild.memberCount ?? 'Desconocido'}`);
  }

  console.log('');
  stop(0);
});

client.login(token).catch((error) => {
  clearTimeout(timeout);
  console.error(`No se pudo conectar a Discord: ${error.message}`);
  stop(1);
});
