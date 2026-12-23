import { api } from 'sdk';
export default async function (message) {
  await api.sendMessage({ chat_id: message.chat.id, text: 'You said: ' + (message.text ?? '') });
}
