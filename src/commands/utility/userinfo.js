const { escapeMarkdown } = require('discord.js');
const embeds = require('../../utils/embeds');
const { resolveUser } = require('../../utils/resolve');

const PUBLIC_BADGES = [
  ['Staff', '🛡️'],
  ['Partner', '🤝'],
  ['Hypesquad', '🎉'],
  ['BugHunterLevel1', '🐛'],
  ['HypeSquadOnlineHouse1', '🟥'],
  ['HypeSquadOnlineHouse2', '🟪'],
  ['HypeSquadOnlineHouse3', '🟩'],
  ['PremiumEarlySupporter', '💎'],
  ['BugHunterLevel2', '🐛'],
  ['VerifiedBot', '✅'],
  ['VerifiedDeveloper', '🧑‍💻'],
  ['CertifiedModerator', '🛡️'],
  ['ActiveDeveloper', '⚡'],
  ['BotHTTPInteractions', '🤖'],
];
const BOOST_BADGES = [
  { months: 24, name: '24+ meses' },
  { months: 18, name: '18 meses' },
  { months: 15, name: '15 meses' },
  { months: 12, name: '12 meses' },
  { months: 9, name: '9 meses' },
  { months: 6, name: '6 meses' },
  { months: 3, name: '3 meses' },
  { months: 2, name: '2 meses' },
  { months: 1, name: '1 mes' },
];

function dateDetails(timestamp) {
  if (!Number.isFinite(timestamp)) return 'No disponible';
  const seconds = Math.floor(timestamp / 1000);
  return `<t:${seconds}:F>\n<t:${seconds}:R>`;
}

function addCalendarMonths(date, months) {
  const result = new Date(date);
  const day = result.getUTCDate();
  result.setUTCDate(1);
  result.setUTCMonth(result.getUTCMonth() + months);
  const lastDay = new Date(Date.UTC(result.getUTCFullYear(), result.getUTCMonth() + 1, 0)).getUTCDate();
  result.setUTCDate(Math.min(day, lastDay));
  return result;
}

function completeMonthsSince(timestamp, now = Date.now()) {
  const start = new Date(timestamp);
  const current = new Date(now);
  let months = (current.getUTCFullYear() - start.getUTCFullYear()) * 12 +
    current.getUTCMonth() - start.getUTCMonth();
  if (addCalendarMonths(start, months).getTime() > now) months--;
  return Math.max(0, months);
}

function boostTier(timestamp, now = Date.now()) {
  const months = completeMonthsSince(timestamp, now);
  return BOOST_BADGES.find((tier) => months >= tier.months);
}

function detailedDuration(startTimestamp, endTimestamp) {
  let months = (new Date(endTimestamp).getUTCFullYear() - new Date(startTimestamp).getUTCFullYear()) * 12 +
    new Date(endTimestamp).getUTCMonth() - new Date(startTimestamp).getUTCMonth();
  if (addCalendarMonths(new Date(startTimestamp), months).getTime() > endTimestamp) months--;
  const afterMonths = addCalendarMonths(new Date(startTimestamp), months).getTime();
  const elapsed = Math.max(0, endTimestamp - afterMonths);
  const days = Math.floor(elapsed / 86_400_000);
  const hours = Math.floor((elapsed % 86_400_000) / 3_600_000);
  const monthLabel = `${months} ${months === 1 ? 'mes' : 'meses'}`;
  const dayLabel = `${days} ${days === 1 ? 'día' : 'días'}`;
  const hourLabel = `${hours} ${hours === 1 ? 'hora' : 'horas'}`;
  return `${monthLabel}, ${dayLabel} y ${hourLabel}`;
}

function boostTenure(timestamp) {
  const now = Date.now();
  const months = completeMonthsSince(timestamp, now);
  const badge = boostTier(timestamp, now);
  const nextBadge = [...BOOST_BADGES].reverse().find((tier) => tier.months > months);
  const currentBadgeName = badge ? badge.name : 'impulso activo';
  const current = `✨ **${currentBadgeName}** · hace ${detailedDuration(timestamp, now)}`;
  if (!nextBadge) return `${current}\nInsignia de boost de nivel máximo`;

  const nextTimestamp = addCalendarMonths(new Date(timestamp), nextBadge.months).getTime();
  return `${current}\n🔒 **${nextBadge.name}** · faltan ${detailedDuration(now, nextTimestamp)}\n<t:${Math.floor(nextTimestamp / 1000)}:F>`;
}

function publicBadges(user) {
  if (!user.flags) return [];
  return PUBLIC_BADGES.filter(([flag]) => user.flags.has(flag)).map(([, icon]) => icon);
}

module.exports = {
  name: 'userinfo',
  aliases: ['ui', 'whois', 'uid', 'user'],
  description: 'Show public account and current-server profile information',
  usage: 'userinfo [user ID|mention]',
  async execute(message, args) {
    const resolved = args[0] ? await resolveUser(message, args[0]) : message.author;
    if (!resolved) {
      return message.reply({ embeds: [embeds.error('I could not find that Discord user. Provide a user ID or mention.')] });
    }
    let user;
    try {
      user = await message.client.users.fetch(resolved.id, { force: true });
    } catch (error) {
      if (error.code === 10013) {
        return message.reply({ embeds: [embeds.error('I could not find that Discord user.')] });
      }
      console.error(`Could not fetch user profile ${resolved.id}:`, error);
      return message.reply({ embeds: [embeds.error('I could not load that Discord profile.')] });
    }

    let member = null;
    try {
      member = await message.guild.members.fetch(user.id);
    } catch (error) {
      if (error.code !== 10007) throw error;
    }

    const avatar = user.displayAvatarURL({ size: 1024 });
    const userBanner = user.bannerURL({ size: 4096 });
    const discriminator = user.discriminator && user.discriminator !== '0' ? `#${user.discriminator}` : '';
    const primaryGuild = member && user.primaryGuild?.identityEnabled && user.primaryGuild.tag
      ? user.primaryGuild
      : null;
    const badgeIcons = member ? publicBadges(user) : [];
    const profile = embeds.custom()
      .setAuthor({
        name: `${user.displayName}${primaryGuild ? ` · ${escapeMarkdown(primaryGuild.tag)}` : ''}`,
        iconURL: avatar,
      })
      .setThumbnail(avatar)
      .setDescription(
        `@${escapeMarkdown(user.username)}${discriminator}${user.bot ? ' · 🤖 Bot' : ''}` +
        `${badgeIcons.length ? ` · ${badgeIcons.join(' ')}` : ''}`,
      )
      .addFields(
        { name: 'Usuario', value: `\`${escapeMarkdown(user.username)}\``, inline: true },
        { name: 'ID', value: `\`${user.id}\``, inline: true },
        { name: 'Creado', value: dateDetails(user.createdTimestamp), inline: true },
        {
          name: 'Unido',
          value: member ? dateDetails(member.joinedTimestamp) : 'No pertenece a este servidor.',
        },
      );

    if (member) {
      if (user.flags?.has('PremiumEarlySupporter')) {
        profile.addFields({
          name: 'Insignia de Nitro',
          value: '💎 Early Supporter · insignia pública',
        });
      }
      profile.addFields(
        {
          name: 'Tenencia de Boost',
          value: member.premiumSinceTimestamp
            ? boostTenure(member.premiumSinceTimestamp)
            : 'No impulsa este servidor',
        },
      );
    }

    const links = [`[Avatar](${avatar})`];
    if (userBanner) links.push(`[Banner](${userBanner})`);
    const decoration = user.avatarDecorationURL();
    if (decoration) links.push(`[Decoración](${decoration})`);
    const guildBadge = primaryGuild ? user.guildTagBadgeURL() : null;
    if (guildBadge) links.push(`[Insignia del gremio](${guildBadge})`);
    const roleCount = member ? Math.max(0, member.roles.cache.size - 1) : 0;
    profile.addFields(
      ...(member ? [{
        name: `Top 1/${roleCount} roles`,
        value: escapeMarkdown(member.roles.highest.name),
        inline: true,
      }] : []),
      { name: 'Enlaces', value: links.join(' · '), inline: true },
    );
    if (primaryGuild) {
      profile.addFields({
        name: 'Guild Tag',
        value: `${escapeMarkdown(primaryGuild.tag)}${primaryGuild.identityGuildId ? ` · ${primaryGuild.identityGuildId}` : ''}`,
        inline: true,
      });
    }
    if (user.collectibles?.nameplate?.label) {
      profile.addFields({ name: 'Placa', value: escapeMarkdown(user.collectibles.nameplate.label), inline: true });
    }
    if (userBanner) profile.setImage(userBanner);
    profile.setFooter({
      text: `Servidor: ${message.guild.name} · ${message.guild.id}${member?.nickname ? ` · Apodo: ${member.nickname}` : ''}`,
    });

    return message.reply({ embeds: [profile], allowedMentions: { parse: [] } });
  },
};