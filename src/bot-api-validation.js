// Local, deliberately partial validation of Bot API request parameters.
// Unknown methods and fields pass through: Telegram remains authoritative.
import { InputFile } from './http.js';

const chat = v => (typeof v === 'string' && v.length > 0) || Number.isSafeInteger(v);
const integer = v => Number.isSafeInteger(v);
const positive = v => integer(v) && v > 0;
const string = v => typeof v === 'string' && v.length > 0;
const file = v => string(v) || v instanceof InputFile;
const array = v => Array.isArray(v);
const object = v => v !== null && typeof v === 'object' && !Array.isArray(v);
const boolean = v => typeof v === 'boolean';
const chatTarget = { chat_id: chat };
const messageTarget = { ...chatTarget, message_id: positive };
const media = field => ({ required: { ...chatTarget, [field]: file } });
const schemas = {
  getme: {},
  getfile: { required: { file_id: string } },
  sendmessage: { required: { ...chatTarget, text: string } },
  sendaudio: media('audio'), sendphoto: media('photo'),
  sendvideo: media('video'), senddocument: media('document'),
  sendanimation: media('animation'), sendvoice: media('voice'),
  sendmediagroup: { required: { ...chatTarget, media: array } },
  forwardmessage: { required: { ...chatTarget, from_chat_id: chat, message_id: positive } },
  copymessage: { required: { ...chatTarget, from_chat_id: chat, message_id: positive } },
  deletemessage: { required: messageTarget },
  getchat: { required: chatTarget },
  getchatmember: { required: { ...chatTarget, user_id: positive } },
  answercallbackquery: { required: { callback_query_id: string } },
  answerinlinequery: { required: { inline_query_id: string, results: array } },
  editmessagecaption: { optional: { chat_id: chat, message_id: positive, inline_message_id: string } },
  editmessagetext: { required: { text: string }, optional: { chat_id: chat, message_id: positive, inline_message_id: string } },
  editmessagereplymarkup: { optional: { chat_id: chat, message_id: positive, inline_message_id: string } },
};
const common = { parse_mode: string, caption: v => typeof v === 'string',
  caption_entities: array, entities: array, reply_markup: object,
  disable_notification: boolean, protect_content: boolean,
  message_thread_id: positive, reply_parameters: object };

export class BotApiValidationError extends Error {
  constructor(method, field, reason) {
    super(method + ': ' + field + ' ' + reason);
    this.name = 'BotApiValidationError';
    Object.assign(this, { method, field, code: 400, description: this.message });
  }
}

export function validateBotApi(method, params = {}) {
  if (!object(params)) throw new BotApiValidationError(method, 'params', 'must be an object');
  const name = method.toLowerCase();
  const schema = schemas[name];
  if (!schema) return;
  const fail = (field, reason) => { throw new BotApiValidationError(method, field, reason); };
  for (const [field, check] of Object.entries(schema.required || {})) {
    if (params[field] === undefined || params[field] === null) fail(field, 'is required');
    if (!check(params[field])) fail(field, 'has invalid type or value');
  }
  for (const [field, check] of Object.entries({ ...common, ...schema.optional })) {
    if (params[field] !== undefined && !check(params[field])) fail(field, 'has invalid type or value');
  }
  // Telegram also permits inline or ephemeral targets for edits.
  if (name.startsWith('editmessage') && params.ephemeral_message_id === undefined &&
      params.ephemeral_message_parameters === undefined && params.inline_message_id === undefined &&
      (params.chat_id === undefined || params.message_id === undefined)) {
    fail('target', 'requires chat_id and message_id, or an inline/ephemeral target');
  }
  if (name === 'sendmediagroup' && (params.media.length < 2 || params.media.length > 10))
    fail('media', 'must contain 2 to 10 items');
}
