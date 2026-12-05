const { PermissionFlagsBits } = require('discord.js');
const embeds = require('../../utils/embeds');
const { resolveUser } = require('../../utils/resolve');
const { helpMenu } = require('../../utils/helpMenu');

class PurgeInputError extends Error {}

const filters = [
  {
    value: 'startswith', description: 'Purge messages that start with a given substring',
    syntax: 'purge startswith <text>', example: 'purge startswith !',
  },
  {
    value: 'after', description: 'Purge messages after a given message ID',
    syntax: 'purge after <message link or ID>', example: 'purge after https://discord.com/channels/123/456/789',
  },
  {
    value: 'between', description: 'Purge between two messages',
    syntax: 'purge between <older link or ID> <newer link or ID>',
    example: 'purge between https://discord.com/channels/123/456/789 https://discord.com/channels/123/456/987',
  },
  {
    value: 'links', description: 'Purge messages containing links',
    syntax: 'purge links', example: 'purge links',
  },
  {
    value: 'activity', description: 'Purge activity messages from chat',
    syntax: 'purge activity', example: 'purge activity',
  },
  {
    value: 'humans', description: 'Purge messages from humans in chat',
    syntax: 'purge humans', example: 'purge humans',
  },
  {
    value: 'endswith', description: 'Purge messages that end with a given substring',
    syntax: 'purge endswith <text>', example: 'purge endswith !',
  },
  {
    value: 'reactions', description: 'Purge reactions from messages in chat',
    syntax: 'purge reactions', example: 'purge reactions',
  },
  {
    value: 'stickers', description: 'Purge stickers from chat',
    syntax: 'purge stickers', example: 'purge stickers',
  },
  {
    value: 'mentions', description: 'Purge mentions for a member from chat',
    syntax: 'purge mentions <user>', example: 'purge mentions @member',
  },
  {
    value: 'emoji', description: 'Purge emojis from chat',
    syntax: 'purge emoji', example: 'purge emoji',
  },
  {
    value: 'emotes', description: 'Purge emotes from chat',
    syntax: 'purge emotes', example: 'purge emotes',
  },
  {
    value: 'upto', description: 'Purge messages up to a message link',
    syntax: 'purge upto <message link or ID>', example: 'purge upto https://discord.com/channels/123/456/789',
  },
  {
    value: 'embeds', description: 'Purge embeds from chat',
    syntax: 'purge embeds', example: 'purge embeds',
  },
  {
    value: 'files', description: 'Purge files/attachments from chat',
    syntax: 'purge files', example: 'purge files',
  },
  {
    value: 'images', description: 'Purge images (including links) from chat',
    syntax: 'purge images', example: 'purge images',
  },
  {
    value: 'contains', description: 'Purge messages containing a given substring',
    syntax: 'purge contains <text>', example: 'purge contains advertisement',
  },
  {
    value: 'before', description: 'Purge messages before a given message ID',
    syntax: 'purge before <message link or ID>', example: 'purge before https://discord.com/channels/123/456/789',
  },
  {
    value: 'bots', description: 'Purge messages from bots in chat',
    syntax: 'purge bots', example: 'purge bots',
  },
  {
    value: 'webhooks', description: 'Purge messages from webhooks in chat',
    syntax: 'purge webhooks', example: 'purge webhooks',
  },
];

const filterNames = new Set(filters.map(({ value }) => value));
const textFilters = new Set(['contains', 'startswith', 'endswith']);
const boundaryFilters = new Set(['after', 'before', 'between', 'upto']);
const emojiPattern = /[\p{Extended_Pictographic}\p{Regional_Indicator}]/u;
const customEmojiPattern = /<a?:[a-zA-Z0-9_]{2,32}:\d+>/;
const linkPattern = /https?:\/\/\S+/i;

function help(message, client) {
  const prefix = client.prefix;
  const pages = [
    {
      value: 'purge',
      label: 'purge',
      title: 'Group Command: purge',
      description: 'Delete messages by member, type, text or message link',
      permission: '⚠️ Manage Messages',
      aliases: 'prune, clear, c',
      syntax: `${prefix}purge [user] [amount]`,
      example: `${prefix}purge jonathan 30`,
    },
    ...filters.map(({ value, description, syntax, example }) => ({
      value,
      label: `purge ${value}`,
      title: `Command: purge ${value}`,
      description,
      permission: '⚠️ Manage Messages',
      syntax: `${prefix}${syntax}`,
      example: `${prefix}${example}`,
    })),
  ];
  return helpMenu(message, { id: 'purge_help', pages, initial: 'purge', module: 'moderation', usePageLabel: true });
}

function replyError(message, text) {
  return message.reply({ embeds: [embeds.error(text)] });
}

function validateFilterArguments(name, args) {
  if (textFilters.has(name) && !args.length) return 'Provide text to match.';
  if (['after', 'before', 'upto'].includes(name) && args.length !== 1) {
    return `Use \`${name} <message link or ID>\`.`;
  }
  if (name === 'between' && args.length !== 2) {
    return 'Use `between <older message link or ID> <newer message link or ID>`.';
  }
  if (name === 'mentions' && !args.length) return 'Use `mentions <user>`.';
  if (!textFilters.has(name) && !boundaryFilters.has(name) && name !== 'mentions' && args.length) {
    return `The \`${name}\` filter does not take arguments.`;
  }
  return null;
}

function messageIdFromReference(message, reference) {
  const link = /^https?:\/\/(?:(?:canary|ptb)\.)?discord(?:app)?\.com\/channels\/(\d+|@me)\/(\d+)\/(\d+)\/?$/i.exec(reference);
  if (link) {
    const [, guildId, channelId, messageId] = link;
    if (guildId !== message.guild.id || channelId !== message.channel.id) {
      throw new PurgeInputError('Message links must point to this server and channel.');
    }
    return messageId;
  }
  if (/^\d{15,22}$/.test(reference)) return reference;
  throw new PurgeInputError('Provide a valid message link or ID from this channel.');
}

async function boundaryTimestamp(message, reference) {
  const id = messageIdFromReference(message, reference);
  let target;
  try {
    target = await message.channel.messages.fetch(id);
  } catch (error) {
    if (error.code === 10008) throw new PurgeInputError('That message could not be found in this channel.');
    throw error;
  }
  return target.createdTimestamp;
}

function hasImage(message) {
  const imageAttachment = [...message.attachments.values()].some((attachment) =>
    attachment.contentType?.startsWith('image/'));
  const imageEmbed = message.embeds.some((embed) => embed.image?.url || embed.thumbnail?.url);
  const imageLink = /\bhttps?:\/\/\S+\.(?:avif|gif|jpe?g|png|webp)(?:[?#]\S*)?/i.test(message.content);
  return imageAttachment || imageEmbed || imageLink;
}

async function prepareFilter(message, name, args) {
  const argumentError = validateFilterArguments(name, args);
  if (argumentError) throw new PurgeInputError(argumentError);

  let targetUser;
  if (name === 'mentions') {
    targetUser = await resolveUser(message, args.join(' '));
    if (!targetUser) throw new PurgeInputError('User not found.');
  }

  let boundaries;
  if (boundaryFilters.has(name)) {
    boundaries = await Promise.all(args.map((reference) => boundaryTimestamp(message, reference)));
    if (name === 'between' && boundaries[0] >= boundaries[1]) {
      throw new PurgeInputError('The first message must be older than the second.');
    }
  }

  return {
    boundaries,
    searchText: textFilters.has(name) ? args.join(' ').toLowerCase() : '',
    targetUser,
  };
}

async function selectMessages(message, name, options) {
  const history = await message.channel.messages.fetch({ limit: 100 });
  return history.filter((item) => {
    const content = item.content.toLowerCase();
    switch (name) {
      case 'startswith': return content.startsWith(options.searchText);
      case 'endswith': return content.endsWith(options.searchText);
      case 'contains': return content.includes(options.searchText);
      case 'after': return item.createdTimestamp > options.boundaries[0];
      case 'before': return item.createdTimestamp < options.boundaries[0];
      case 'between': return item.createdTimestamp > options.boundaries[0] && item.createdTimestamp < options.boundaries[1];
      case 'upto': return item.createdTimestamp <= options.boundaries[0];
      case 'links': return linkPattern.test(item.content);
      case 'activity': return Boolean(item.activity || item.activityType);
      case 'humans': return !item.author.bot && !item.webhookId;
      case 'reactions': return item.reactions.cache.size > 0;
      case 'stickers': return item.stickers.size > 0;
      case 'mentions': return item.mentions.users.has(options.targetUser.id);
      case 'emoji': return emojiPattern.test(item.content);
      case 'emotes': return customEmojiPattern.test(item.content);
      case 'embeds': return item.embeds.length > 0;
      case 'files': return item.attachments.size > 0;
      case 'images': return hasImage(item);
      case 'bots': return item.author.bot;
      case 'webhooks': return Boolean(item.webhookId);
      default: return false;
    }
  });
}

function parseCountArguments(args) {
  const amountFirst = /^\d+$/.test(args[0]);
  const amount = Number(amountFirst ? args[0] : args.at(-1));
  const userQuery = amountFirst ? args.slice(1).join(' ') : args.slice(0, -1).join(' ');
  if (!Number.isInteger(amount) || amount < 1 || amount > 100) return null;
  return { amount, userQuery };
}

module.exports = {
  name: 'purge',
  aliases: ['clear', 'c', 'prune'],
  description: 'Delete messages by member, type, text or message link',
  usage: 'purge [user] [amount]',
  permissions: PermissionFlagsBits.ManageMessages,
  async execute(message, args, client) {
    if (!args.length || args[0].toLowerCase() === 'help') return help(message, client);

    const name = args[0].toLowerCase();
    const isFilter = filterNames.has(name);
    const filterArgs = args.slice(1);
    let preparedFilter;
    let target;
    let amount;
    if (isFilter) {
      try {
        preparedFilter = await prepareFilter(message, name, filterArgs);
      } catch (error) {
        if (error instanceof PurgeInputError) return replyError(message, error.message);
        console.error('Could not validate purge filter:', error);
        return replyError(message, 'I could not validate that filter.');
      }
    } else {
      const parsed = parseCountArguments(args);
      if (!parsed) return replyError(message, 'Use `purge <1-100> [user]` or `purge [user] <1-100>`.');
      ({ amount, userQuery: target } = parsed);
      if (target) {
        target = await resolveUser(message, target);
        if (!target) return replyError(message, 'User not found.');
      }
    }

    if (!message.isSlash) await message.delete().catch(() => {});

    let selected;
    if (isFilter) {
      try {
        selected = await selectMessages(message, name, preparedFilter);
      } catch (error) {
        console.error('Could not inspect messages for purge:', error);
        return replyError(message, 'I could not inspect messages in this channel.');
      }
    } else if (target) {
      try {
        selected = (await message.channel.messages.fetch({ limit: 100 }))
          .filter((item) => item.author.id === target.id)
          .first(amount);
      } catch (error) {
        console.error('Could not fetch messages for purge:', error);
        return replyError(message, 'I could not inspect messages in this channel.');
      }
    } else {
      selected = amount;
    }

    if (isFilter && name === 'reactions') {
      try {
        for (const item of selected.values()) await item.reactions.removeAll();
      } catch (error) {
        console.error('Could not remove message reactions:', error);
        return replyError(message, 'I could not remove those reactions.');
      }
      amount = selected.size;
      selected = null;
    }

    let deleted;
    if (selected === null) {
      deleted = { size: amount };
    } else if (Array.isArray(selected) || typeof selected === 'number' || selected.size > 0) {
      try {
        deleted = await message.channel.bulkDelete(selected, true);
      } catch (error) {
        console.error('Purge failed:', error);
        const payload = { embeds: [embeds.error('I could not delete those messages.')] };
        return message.isSlash ? message.reply(payload) : message.channel.send(payload);
      }
    } else {
      deleted = { size: 0 };
    }

    if (message.isSlash) return message.reply({ embeds: [embeds.success(`Deleted ${deleted.size} message(s).`)] });
    const invoked = message.content?.slice(client.prefix.length).trim().split(/\s+/, 1)[0].toLowerCase();
    if (invoked === 'c' && deleted.size > 0) return;
    if (deleted.size === 0) return message.channel.send({ embeds: [embeds.warn('No messages could be deleted.')] });
    const response = await message.channel.send({ embeds: [embeds.success(`Deleted ${deleted.size} message(s).`)] });
    setTimeout(() => response.delete().catch(() => {}), 3000);
  },
};
