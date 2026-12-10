const { executeCommand } = require('./messageCreate');

module.exports = {
  name: 'messageUpdate',
  async execute(client, _oldMessage, message) {
    if (message.partial) {
      try {
        message = await message.fetch();
      } catch (error) {
        console.error('Could not fetch an edited message:', error);
        return;
      }
    }
    if (message.author?.bot || !message.guild || !message.content) return;
    // Embed/link-preview updates fire messageUpdate without an edit and would rerun the command.
    if (_oldMessage.content == null || _oldMessage.content === message.content) return;
    await executeCommand(client, message);
  },
};
