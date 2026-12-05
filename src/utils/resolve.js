const resolveUser = async (message, arg) => {
  if (!arg) return null;
  const id = arg.replace(/[<@!>]/g, '');
  if (!/^\d{15,22}$/.test(id)) {
    const members = await message.guild.members.search({ query: arg.replace(/^@/, ''), limit: 10 }).catch(() => null);
    const match = members?.find((member) =>
      member.user.username.toLowerCase() === arg.replace(/^@/, '').toLowerCase());
    return match?.user || members?.first()?.user || null;
  }
  return message.client.users.fetch(id).catch(() => null);
};
module.exports = { resolveUser };