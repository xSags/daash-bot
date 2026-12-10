const embeds = require('../utils/embeds');
const db = require('../utils/db');
const { access } = require('../utils/restrictedCommands');
const { handleAfkMessage } = require('../utils/afk');
const { permissionDenied } = require('../utils/presentation');

const LINK_PATTERN = /(?:https?:\/\/|www\.)\S+|\b(?:[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.)+[a-z]{2,}(?:\/\S*)?/i;
const executedCommands = new Set();

async function executeCommand(client, message) {
  if (!message.content.startsWith(client.prefix)) return;
  if (message.id) {
    if (executedCommands.has(message.id)) return;
    executedCommands.add(message.id);
    setTimeout(() => executedCommands.delete(message.id), 60_000);
  }
  const cfg = db.guild(message.guild.id);
  const args = message.content.slice(client.prefix.length).trim().split(/\s+/);
  const name = args.shift().toLowerCase();
  const cmd = client.commands.get(name) || client.commands.get(client.aliases.get(name)) ||
    client.commands.get(cfg.aliases && Object.hasOwn(cfg.aliases, name) ? cfg.aliases[name] : undefined);
  if (!cmd) return;

  const commandMessage = new Proxy(message, {
    get(target, key) {
      if (key === 'reply') return (payload) => target.channel.send(payload);
      const value = Reflect.get(target, key, target);
      return typeof value === 'function' ? value.bind(target) : value;
    },
  });
  if (cmd.ownerOnly && message.author.id !== process.env.OWNER_ID) {
    return commandMessage.reply({ embeds: [embeds.error('Only the bot owner can use this command.')] });
  }
  const restriction = access(cfg, cmd, message.member, message.author.id, message.guild.ownerId);
  if (!restriction.allowed) {
    return commandMessage.reply({ embeds: [embeds.error(restriction.reason)], allowedMentions: { parse: [] } });
  }
  if (cmd.permissions && !restriction.delegated && !message.member.permissions.has(cmd.permissions)) {
    return commandMessage.reply(permissionDenied(message, cmd.permissions) ||
      { embeds: [embeds.error('You do not have permission to use this command.')] });
  }
  try {
    await cmd.execute(commandMessage, args, client);
  } catch (error) {
    console.error(error);
    await commandMessage.reply({ embeds: [embeds.error('An error occurred while executing the command.')] })
      .catch((replyError) => console.error('Could not send command error:', replyError));
  }
}

module.exports = {
  name: 'messageCreate',
  async execute(client, message) {
    if (message.author.bot || !message.guild) return;
    const cfg = db.guild(message.guild.id);
    const commandName = message.content.startsWith(client.prefix)
      ? message.content.slice(client.prefix.length).trim().split(/\s+/, 1)[0].toLowerCase()
      : '';
    const isMusicPlayCommand = commandName === 'play' || commandName === 'p';
    const filterWhitelisted = cfg.antiping.whitelist.includes(message.author.id);
    if (cfg.antilink.enabled && !filterWhitelisted && !isMusicPlayCommand &&
        LINK_PATTERN.test(message.content)) {
      try {
        await message.delete();
      } catch (error) {
        console.error(`Could not remove a link in guild ${message.guild.id}:`, error);
      }
      return;
    }
    if (cfg.antiping.enabled && message.mentions.everyone &&
        !filterWhitelisted) {
      try {
        await message.delete();
      } catch (error) {
        console.error(`Could not remove an unauthorized everyone/here ping in guild ${message.guild.id}:`, error);
        return;
      }
      const member = message.member;
      try {
        if (cfg.antiping.action === 'kick') {
          if (!member) throw new Error('Message member is unavailable.');
          await member.kick('Antiping: unauthorized @everyone/@here ping');
        } else if (cfg.antiping.action === 'timeout') {
          if (!member) throw new Error('Message member is unavailable.');
          await member.timeout(cfg.antiping.timeoutMinutes * 60_000, 'Antiping: unauthorized @everyone/@here ping');
        } else if (!member) {
          throw new Error('Message member is unavailable.');
        } else if (member.nickname !== cfg.antiping.nickname) {
          await member.setNickname(cfg.antiping.nickname, 'Antiping: unauthorized @everyone/@here ping');
        }
      } catch (error) {
        console.error(`Could not apply antiping ${cfg.antiping.action} punishment to ${message.author.id} in guild ${message.guild.id}:`, error);
      }
      return;
    }
    try {
      await handleAfkMessage(message, client, cfg);
    } catch (error) {
      console.error('AFK message handling failed:', error);
      await message.channel.send({ embeds: [embeds.error('Could not update AFK status or send an AFK notice.')], allowedMentions: { parse: [] } });
    }
    if (!message.content.startsWith(client.prefix)) {
      const trigger = message.content.trim().toLowerCase();
      if (cfg.autoResponses && Object.hasOwn(cfg.autoResponses, trigger)) {
        const response = cfg.autoResponses[trigger];
        const mentionsUser = response.includes('{user.mention}');
        await message.channel.send({
          content: response.replaceAll('{user.mention}', `<@${message.author.id}>`),
          allowedMentions: mentionsUser ? { parse: [], users: [message.author.id] } : { parse: [] },
        })
          .catch((error) => console.error('Could not send auto response:', error));
      }
      return;
    }
    return executeCommand(client, message);
  },
  executeCommand,
};