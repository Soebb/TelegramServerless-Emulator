import { api } from 'sdk';
export default async function (input, ctx) {
  await api.sendMessage({ chat_id: input.chatId, text: input.text });
}
