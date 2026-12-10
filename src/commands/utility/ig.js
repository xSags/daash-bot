const {
  AttachmentBuilder, ContainerBuilder, MessageFlags, SectionBuilder, SeparatorBuilder, TextDisplayBuilder, ThumbnailBuilder, escapeMarkdown,
} = require('discord.js');
const { createCanvas } = require('@napi-rs/canvas');
const embeds = require('../../utils/embeds');
const { helpMenu } = require('../../utils/helpMenu');
const { getInstagramEmoji } = require('../../utils/instagramEmoji');
const { getProfile, getPublicProfile, InstagramError, normalizeUsername } = require('../../utils/instagram');

function count(value) {
  if (Number.isSafeInteger(value) && value >= 0) return value.toLocaleString('en-US');
  return typeof value === 'string' && /^(?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d+)?[KMB]?$/i.test(value) ? value : 'N/A';
}

function imageUrl(value) {
  try {
    const url = new URL(value);
    return url.protocol === 'https:' && !url.username && !url.password ? url.href : null;
  } catch {
    return null;
  }
}

function placeholderImage() {
  const canvas = createCanvas(128, 128);
  const context = canvas.getContext('2d');
  context.fillStyle = '#f1f3f5';
  context.fillRect(0, 0, 128, 128);
  context.fillStyle = '#858d98';
  context.beginPath();
  context.arc(64, 50, 25, 0, Math.PI * 2);
  context.fill();
  context.beginPath();
  context.arc(64, 135, 54, 0, Math.PI * 2);
  context.fill();
  return canvas.toBuffer('image/png');
}

const placeholder = placeholderImage();

function profileCard(username, profile) {
  const link = `https://www.instagram.com/${encodeURIComponent(username)}/`;
  const name = profile?.name ? `${escapeMarkdown(profile.name).replace(/[\[\]]/g, '\\$&')} ` : '';
  const title = name ? `${name}(@${username})` : `@${username}`;
  const stats = `**Posts:** ${count(profile?.media_count)}\n**Following:** ${count(profile?.follows_count)}\n` +
    `**Followers:** ${count(profile?.followers_count)}`;
  const avatar = imageUrl(profile?.profile_picture_url);
  const box = new ContainerBuilder()
    .addTextDisplayComponents(new TextDisplayBuilder().setContent(`### [${title}](${link})`))
    .addSeparatorComponents(new SeparatorBuilder())
    .addSectionComponents(new SectionBuilder()
      .addTextDisplayComponents(new TextDisplayBuilder().setContent(stats))
      .setThumbnailAccessory(new ThumbnailBuilder().setURL(avatar || 'attachment://instagram-placeholder.png')))
    .addTextDisplayComponents(new TextDisplayBuilder().setContent(`-# ${getInstagramEmoji()} Instagram`));
  return {
    flags: MessageFlags.IsComponentsV2,
    components: [box],
    ...(avatar ? {} : { files: [new AttachmentBuilder(placeholder, { name: 'instagram-placeholder.png' })] }),
    allowedMentions: { parse: [] },
  };
}

module.exports = {
  name: 'ig',
  aliases: ['instagram', 'insta'],
  description: 'Show an Instagram profile link and available details',
  usage: 'ig <username>',
  async execute(message, args, client) {
    if (!args.length) {
      const prefix = client.prefix;
      return helpMenu(message, {
        id: 'instagram_help',
        initial: 'instagram',
        module: 'instagram',
        pages: [{
          value: 'instagram', label: 'instagram', title: 'Group Command: instagram',
          description: 'Get profile information on an Instagram user',
          permission: 'Everyone', aliases: 'ig, insta',
          syntax: `${prefix}instagram (username)`, example: `${prefix}instagram jon`,
        }],
      });
    }
    if (args.length !== 1) return message.reply({ embeds: [embeds.error(`Use \`${client.prefix}ig <username>\`.`)] });
    let username;
    try {
      username = normalizeUsername(args[0]);
    } catch (error) {
      if (!(error instanceof InstagramError)) throw error;
      return message.reply({ embeds: [embeds.error(error.message)], allowedMentions: { parse: [] } });
    }
    let publicProfile;
    let publicError;
    try {
      publicProfile = await getPublicProfile(username);
    } catch (error) {
      if (!(error instanceof InstagramError)) throw error;
      publicError = error;
      console.warn('Instagram public lookup failed:', error.message);
    }
    let metaProfile;
    if (process.env.INSTAGRAM_ACCESS_TOKEN || process.env.INSTAGRAM_BUSINESS_ACCOUNT_ID) {
      try {
        metaProfile = await getProfile(username);
      } catch (error) {
        if (!(error instanceof InstagramError)) throw error;
        console.warn('Instagram Business Discovery lookup failed:', error.message);
      }
    }
    if (!publicProfile && !metaProfile) {
      return message.reply({ embeds: [embeds.error(publicError.message)], allowedMentions: { parse: [] } });
    }
    const profile = {
      ...publicProfile,
      ...metaProfile,
      profile_picture_url: imageUrl(metaProfile?.profile_picture_url) || imageUrl(publicProfile?.profile_picture_url),
    };
    return message.reply(profileCard(profile.username, profile));
  },
};
