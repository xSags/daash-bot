const {
  ActionRowBuilder, ButtonBuilder, ButtonStyle, escapeMarkdown,
} = require('discord.js');
const embeds = require('../../utils/embeds');
const { helpMenu } = require('../../utils/helpMenu');
const {
  LastFmError,
  authorizationUrl,
  getAccount,
  getNowPlaying,
  removeAccount,
  removePendingAuthorization,
  requestAuthorizationToken,
  savePendingAuthorization,
} = require('../../utils/lastfm');

function help(message, client, initial = 'nowplaying') {
  const prefix = client.prefix;
  const pages = [
    { value: 'nowplaying', label: 'fm', title: 'Group Command: fm',
      description: 'Show the connected Last.fm account and its current or most recently played track.',
      permission: 'Everyone', aliases: 'fm',
      syntax: `${prefix}fm`, example: `${prefix}fm` },
    { value: 'login', label: 'fm login', title: 'Command: fm login',
      description: 'Connect your Last.fm account. The authorization button is sent to your direct messages.',
      permission: 'Everyone', syntax: `${prefix}fm login`, example: `${prefix}fm login` },
    { value: 'logout', label: 'fm logout', title: 'Command: fm logout',
      description: 'Disconnect the Last.fm account linked to your Discord account.',
      permission: 'Everyone', syntax: `${prefix}fm logout`, example: `${prefix}fm logout` },
  ];
  return helpMenu(message, { id: 'lastfm_help', pages, initial, module: 'lastfm', usePageLabel: true });
}

function httpsUrl(value) {
  try {
    const url = new URL(value);
    return url.protocol === 'https:' ? url.href : null;
  } catch {
    return null;
  }
}

async function beginAuthorization(message, client) {
  const token = await requestAuthorizationToken();
  const url = authorizationUrl(token);
  savePendingAuthorization(message.author.id, token);
  const payload = {
    embeds: [embeds.custom()
      .setTitle('Connect your Last.fm account')
      .setDescription('Authorize the bot with Last.fm using the button below. This link is private to your Discord account and expires in one hour.')
      .setURL(url)],
    components: [new ActionRowBuilder().addComponents(
      new ButtonBuilder().setStyle(ButtonStyle.Link).setLabel('Authorize on Last.fm').setURL(url),
    )],
  };
  try {
    await message.author.send(payload);
  } catch (error) {
    removePendingAuthorization(message.author.id, token);
    throw error;
  }
  return message.reply({
    embeds: [embeds.info(`I sent you a private Last.fm authorization link. Check your DMs and approve access to connect your account. If it is not there, enable server-member DMs and run \`${client.prefix}fm login\` again.`)],
    allowedMentions: { parse: [] },
  });
}

async function showNowPlaying(message, client) {
  const account = getAccount(message.author.id);
  if (!account) {
    try {
      return await beginAuthorization(message, client);
    } catch (error) {
      if (error instanceof LastFmError) {
        return message.reply({ embeds: [embeds.error(error.message)], allowedMentions: { parse: [] } });
      }
      if (error.code === 50007) {
        return message.reply({ embeds: [embeds.error(`I could not DM you. Enable direct messages from server members and use \`${client.prefix}fm login\` again.`)] });
      }
      throw error;
    }
  }

  let nowPlaying;
  try {
    nowPlaying = await getNowPlaying(account.username);
  } catch (error) {
    if (!(error instanceof LastFmError)) throw error;
    return message.reply({ embeds: [embeds.error(error.message)], allowedMentions: { parse: [] } });
  }

  const title = escapeMarkdown(nowPlaying.track).slice(0, 256);
  const artist = escapeMarkdown(nowPlaying.artist).slice(0, 1000);
  const album = escapeMarkdown(nowPlaying.album).slice(0, 1024);
  const username = escapeMarkdown(nowPlaying.username).slice(0, 256);
  const trackUrl = httpsUrl(nowPlaying.trackUrl);
  const artistUrl = httpsUrl(nowPlaying.artistUrl);
  const embed = embeds.custom()
    .setTitle('Track')
    .setDescription(
      `${trackUrl ? `[${title}](${trackUrl})` : title}\n\n` +
      `**Artist**\n${artistUrl ? `[${artist}](${artistUrl})` : artist}\n\n` +
      `**Playcount:** ${nowPlaying.playcount?.toLocaleString('en-US') ?? 'Unavailable'} · ` +
      `**Total Scrobbles:** ${nowPlaying.totalScrobbles?.toLocaleString('en-US') ?? 'Unavailable'} · ` +
      `**Album:** ${album}`,
    );
  const userUrl = httpsUrl(nowPlaying.userUrl);
  const author = { name: `Last.fm: ${username}` };
  if (userUrl) author.url = userUrl;
  const userImage = httpsUrl(nowPlaying.userImage);
  if (userImage) author.iconURL = userImage;
  embed.setAuthor(author);
  if (httpsUrl(nowPlaying.cover)) embed.setThumbnail(nowPlaying.cover);
  return message.reply({ embeds: [embed], allowedMentions: { parse: [] } });
}

module.exports = {
  name: 'lastfm',
  aliases: ['fm'],
  description: 'Connect a Last.fm account and show listening activity',
  usage: 'fm [login|logout]',
  async execute(message, args, client) {
    const action = args[0]?.toLowerCase();
    if (!action || action === 'nowplaying') return showNowPlaying(message, client);
    if (action === 'help') return help(message, client, args[1] || 'nowplaying');
    if (args.length !== 1) return help(message, client, action);

    if (action === 'login') {
      try {
        return await beginAuthorization(message, client);
      } catch (error) {
        if (error instanceof LastFmError) {
          return message.reply({ embeds: [embeds.error(error.message)], allowedMentions: { parse: [] } });
        }
        if (error.code === 50007) {
          return message.reply({ embeds: [embeds.error(`I could not DM you. Enable direct messages from server members and use \`${client.prefix}fm login\` again.`)] });
        }
        throw error;
      }
    }
    if (action === 'logout') {
      if (!removeAccount(message.author.id)) {
        return message.reply({ embeds: [embeds.warn('No Last.fm account is connected to your Discord account.')] });
      }
      return message.reply({ embeds: [embeds.success('Your Last.fm account has been disconnected.')] });
    }
    return help(message, client);
  },
};
