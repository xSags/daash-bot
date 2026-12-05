const { add } = require('../utils/deletedMessages');

module.exports = {
  name: 'messageDeleteBulk',
  async execute(client, messages) {
    for (const message of messages.values()) add(message);
  },
};
