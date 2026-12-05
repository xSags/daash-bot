const db = require('./db');
const { getPublicProfile, TikTokError } = require('./tiktok');

async function sendToChannel(guild, channelId, payload) {
  try {
    const channel = guild.channels.cache.get(channelId) || await guild.channels.fetch(channelId);
    if (!channel?.isTextBased() || typeof channel.send !== 'function') {
      console.error(`TikTok feed channel ${channelId} is unavailable or not text-based in ${guild.id}.`);
      return false;
    }
    await channel.send(payload);
    return true;
  } catch (error) {
    console.error(`Could not send TikTok notification to ${guild.id}/${channelId}:`, error);
    return false;
  }
}

function feedMessage(feed, profile) {
  const template = feed.message || 'New TikTok from {user}: {url}';
  return template
    .replaceAll('{user}', `@${profile.username}`)
    .replaceAll('{username}', profile.username)
    .replaceAll('{url}', profile.latestVideo?.url || `https://www.tiktok.com/@${encodeURIComponent(profile.username)}`);
}

async function pollTikTokFeeds(client) {
  const grouped = new Map();
  for (const guild of client.guilds.cache.values()) {
    const cfg = db.guild(guild.id);
    for (const [key, feed] of Object.entries(cfg.tiktokFeeds || {})) {
      if (!feed.channels?.length) continue;
      const username = feed.username || key;
      const groupKey = username.toLowerCase();
      const entries = grouped.get(groupKey) || [];
      entries.push({ guild, key, username });
      grouped.set(groupKey, entries);
    }
  }

  for (const entries of grouped.values()) {
    let profile;
    try {
      profile = await getPublicProfile(entries[0].username);
    } catch (error) {
      if (error instanceof TikTokError) {
        console.warn(`TikTok feed lookup failed for @${entries[0].username}:`, error.message);
      } else {
        console.error(`TikTok feed lookup failed for @${entries[0].username}:`, error);
      }
      continue;
    }

    for (const { guild, key } of entries) {
      const cfg = db.guild(guild.id);
      const feed = cfg.tiktokFeeds?.[key];
      if (!feed) continue;
      let changed = false;
      for (const subscription of feed.channels) {
        if (profile.latestVideo?.id) {
          if (!subscription.lastVideoId) {
            subscription.lastVideoId = profile.latestVideo.id;
            changed = true;
          } else if (subscription.lastVideoId !== profile.latestVideo.id) {
            const sent = await sendToChannel(guild, subscription.id, {
              content: feedMessage(feed, profile),
              allowedMentions: feed.pingable ? { parse: ['users', 'roles'] } : { parse: [] },
            });
            if (sent) {
              subscription.lastVideoId = profile.latestVideo.id;
              changed = true;
            }
          }
        }

        const isLive = Boolean(profile.isLive);
        if (feed.live && subscription.lastLiveState !== isLive) {
          if (!subscription.lastLiveState && isLive) {
            const sent = await sendToChannel(guild, subscription.id, {
              content: `@${profile.username} is live on TikTok: https://www.tiktok.com/@${encodeURIComponent(profile.username)}/live`,
              allowedMentions: { parse: [] },
            });
            if (sent) {
              subscription.lastLiveState = isLive;
              changed = true;
            }
          } else {
            subscription.lastLiveState = isLive;
            changed = true;
          }
        }
      }
      if (changed) db.save();
    }
  }
}

function startTikTokPoller(client) {
  const run = () => pollTikTokFeeds(client).catch((error) => console.error('TikTok feed polling failed:', error));
  run();
  const timer = setInterval(run, 120_000);
  timer.unref();
  return timer;
}

module.exports = { pollTikTokFeeds, startTikTokPoller };
