const {
  ChannelType, escapeMarkdown, PermissionFlagsBits,
} = require('discord.js');
const embeds = require('../../utils/embeds');
const { commandHelp } = require('../../utils/presentation');

const VOICE_CHANNEL_TYPES = new Set([ChannelType.GuildVoice, ChannelType.GuildStageVoice]);
const MEMBER_ID_PATTERN = /^\d{15,22}$/;

class DragInputError extends Error {}

function help(message, client) {
  return message.reply(commandHelp({
    title: 'Command: drag',
    description: 'Drag members to a voice channel',
    permission: '⚠️ Move Members',
    aliases: 'd',
    information: '🗒️ Mention members or use ID',
    syntax: `${client.prefix}drag (members) (channel)`,
    example: `${client.prefix}drag jonathan jon#1337 Top Floor Lol`,
    module: 'moderation',
  }));
}

function isVoiceChannel(channel) {
  return channel && VOICE_CHANNEL_TYPES.has(channel.type);
}

function voiceChannels(guild) {
  return [...guild.channels.cache.values()].filter(isVoiceChannel);
}

function resolveChannelId(message, token) {
  const mention = /^<#(\d+)>$/.exec(token);
  const id = mention?.[1] || (MEMBER_ID_PATTERN.test(token) ? token : null);
  if (!id) return null;
  const channel = message.mentions.channels.get(id) || message.guild.channels.cache.get(id);
  if (!channel) throw new DragInputError('Voice channel not found. Use a voice channel mention or ID.');
  if (!isVoiceChannel(channel)) throw new DragInputError('The destination must be a voice channel.');
  return channel;
}

function parseDestination(message, args) {
  if (args.length < 2) throw new DragInputError('Mention at least one member and specify a voice channel.');

  const last = args.at(-1);
  const direct = resolveChannelId(message, last);
  if (direct) return { channel: direct, memberQueries: args.slice(0, -1) };

  for (let start = 1; start < args.length; start++) {
    const name = args.slice(start).join(' ').toLowerCase();
    const matches = voiceChannels(message.guild).filter((channel) => channel.name.toLowerCase() === name);
    if (matches.length > 1) {
      throw new DragInputError('More than one voice channel has that name. Use a channel mention or ID.');
    }
    if (matches.length === 1) return { channel: matches[0], memberQueries: args.slice(0, start) };
  }
  throw new DragInputError('Voice channel not found. Use a voice channel mention, ID, or exact name.');
}

function memberMatches(member, query) {
  const name = query.replace(/^@/, '').toLowerCase();
  return [
    member.displayName,
    member.nickname,
    member.user.username,
    member.user.globalName,
    member.user.tag,
  ].some((value) => typeof value === 'string' && value.toLowerCase() === name);
}

async function resolveMember(guild, query) {
  const mention = /^<@!?(\d+)>$/.exec(query);
  const id = mention?.[1] || (MEMBER_ID_PATTERN.test(query) ? query : null);
  if (id) {
    const cached = guild.members.cache.get(id);
    if (cached) return cached;
    try {
      return await guild.members.fetch(id);
    } catch (error) {
      if (error.code === 10007) return null;
      throw error;
    }
  }

  const cachedMatches = [...guild.members.cache.values()].filter((member) => memberMatches(member, query));
  if (cachedMatches.length > 1) throw new DragInputError(`Member name "${query}" is ambiguous. Use a mention or ID.`);
  if (cachedMatches.length === 1) return cachedMatches[0];

  const results = await guild.members.search({ query: query.replace(/^@/, ''), limit: 10 });
  const exactMatches = [...results.values()].filter((member) => memberMatches(member, query));
  if (exactMatches.length > 1) throw new DragInputError(`Member name "${query}" is ambiguous. Use a mention or ID.`);
  return exactMatches[0] || null;
}

function botCanMoveIn(channel, botMember) {
  return channel.permissionsFor(botMember)?.has(PermissionFlagsBits.MoveMembers) === true;
}

module.exports = {
  name: 'drag',
  aliases: ['d'],
  description: 'Drag members to a voice channel',
  usage: 'drag <members> <channel>',
  permissions: PermissionFlagsBits.MoveMembers,
  async execute(message, args, client) {
    if (!args.length || args[0].toLowerCase() === 'help') return help(message, client);

    let destination;
    try {
      destination = parseDestination(message, args);
    } catch (error) {
      if (error instanceof DragInputError) return message.reply({ embeds: [embeds.error(error.message)] });
      throw error;
    }
    if (!destination.memberQueries.length) {
      return message.reply({ embeds: [embeds.error('Mention at least one member to move.')] });
    }

    const members = [];
    try {
      for (const query of destination.memberQueries) {
        const member = await resolveMember(message.guild, query);
        if (!member) return message.reply({ embeds: [embeds.error(`Member not found: ${query}`)] });
        if (!members.some((item) => item.id === member.id)) members.push(member);
      }
    } catch (error) {
      if (error instanceof DragInputError) return message.reply({ embeds: [embeds.error(error.message)] });
      console.error('Could not resolve drag command members:', error);
      return message.reply({ embeds: [embeds.error('I could not look up the selected members.')] });
    }

    const notConnected = members.filter((member) => !member.voice?.channelId);
    if (notConnected.length) {
      return message.reply({
        embeds: [embeds.error(`These members are not connected to voice: ${notConnected.map((member) => escapeMarkdown(member.displayName)).join(', ')}.`)],
      });
    }

    const botMember = message.guild.members.me;
    if (!botMember?.permissions.has(PermissionFlagsBits.MoveMembers) ||
        !botCanMoveIn(destination.channel, botMember) ||
        members.some((member) => !botCanMoveIn(member.voice.channel, botMember))) {
      return message.reply({ embeds: [embeds.error('I need the Move Members permission in the source and destination voice channels.')] });
    }

    const toMove = members.filter((member) => member.voice.channelId !== destination.channel.id);
    if (!toMove.length) {
      return message.reply({ embeds: [embeds.info('All selected members are already in that voice channel.')] });
    }

    const moved = [];
    const failed = [];
    for (const member of toMove) {
      try {
        await member.voice.setChannel(destination.channel, `Moved by ${message.author.tag}`);
        moved.push(member);
      } catch (error) {
        console.error(`Could not move member ${member.id} to voice channel ${destination.channel.id}:`, error);
        failed.push(member);
      }
    }

    if (failed.length) {
      const details = failed.map((member) => escapeMarkdown(member.displayName)).join(', ');
      return message.reply({
        embeds: [embeds.warn(`Moved ${moved.length} member(s) to ${destination.channel}; could not move: ${details}.`)],
        allowedMentions: { parse: [] },
      });
    }
    return message.reply({
      embeds: [embeds.success(`Moved ${moved.length} member(s) to ${destination.channel}.`)],
      allowedMentions: { parse: [] },
    });
  },
};
