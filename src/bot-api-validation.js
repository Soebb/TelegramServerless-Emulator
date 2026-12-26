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
// Additional method schemas; unknown fields and methods pass through.
const userTarget = { ...chatTarget, user_id: positive };
const target = { chat_id: chat, message_id: positive, inline_message_id: string };
const required = fields => ({ required: fields });
const number = v => typeof v === 'number' && Number.isFinite(v);
const nonnegative = v => integer(v) && v >= 0;
const anyString = v => typeof v === 'string';
Object.assign(schemas, {
  sendmessagedraft: { required: { chat_id: chat, draft_id: v => integer(v) && v !== 0 }, optional: { text: anyString } },
  sendlivephoto: required({ ...chatTarget, live_photo: file, photo: file }),
  sendlocation: required({ ...chatTarget, latitude: number, longitude: number }),
  sendvenue: required({ ...chatTarget, latitude: number, longitude: number, title: string, address: string }),
  sendcontact: required({ ...chatTarget, phone_number: string, first_name: string }),
  sendpoll: required({ ...chatTarget, question: string, options: array }),
  senddice: required(chatTarget),
  sendsticker: required({ ...chatTarget, sticker: file }),
  sendchataction: required({ ...chatTarget, action: string }),
  sendgame: required({ ...chatTarget, game_short_name: string }),
  sendinvoice: required({ ...chatTarget, title: string, description: string, payload: string, currency: string, prices: array }),
  sendpaidmedia: required({ ...chatTarget, star_count: positive, media: array }),
  sendchecklist: required({ ...chatTarget, checklist: object }),
  sendmessage: { required: { ...chatTarget, text: string }, optional: { link_preview_options: object } },
  sendphoto: { ...media('photo'), optional: { has_spoiler: boolean } },
  sendvideo: { ...media('video'), optional: { duration: nonnegative, width: positive, height: positive, has_spoiler: boolean, supports_streaming: boolean } },
  sendaudio: { ...media('audio'), optional: { duration: nonnegative, performer: anyString, title: anyString } },
  senddocument: { ...media('document'), optional: { disable_content_type_detection: boolean } },
  sendvoice: { ...media('voice'), optional: { duration: nonnegative } },
  sendanimation: { ...media('animation'), optional: { duration: nonnegative, width: positive, height: positive, has_spoiler: boolean } },
  sendvideonote: { ...media('video_note'), optional: { duration: nonnegative, length: positive } },
  copymessages: required({ ...chatTarget, from_chat_id: chat, message_ids: array }),
  forwardmessages: required({ ...chatTarget, from_chat_id: chat, message_ids: array }),
  deletemessages: required({ ...chatTarget, message_ids: array }),
  pinchatmessage: required(messageTarget),
  unpinchatmessage: { required: chatTarget, optional: { message_id: positive } },
  unpinallchatmessages: required(chatTarget),
  getchatadministrators: required(chatTarget),
  getchatmembercount: required(chatTarget),
  leavechat: required(chatTarget),
  banchatmember: required(userTarget),
  unbanchatmember: required(userTarget),
  restrictchatmember: required({ ...userTarget, permissions: object }),
  promotechatmember: required(userTarget),
  setchatadministratorcustomtitle: required({ ...userTarget, custom_title: anyString }),
  banchatsenderchat: required({ ...chatTarget, sender_chat_id: chat }),
  unbanchatsenderchat: required({ ...chatTarget, sender_chat_id: chat }),
  setchatpermissions: required({ ...chatTarget, permissions: object }),
  setchattitle: required({ ...chatTarget, title: string }),
  setchatdescription: { required: chatTarget, optional: { description: anyString } },
  setchatphoto: required({ ...chatTarget, photo: file }),
  deletechatphoto: required(chatTarget),
  setchatstickerset: required({ ...chatTarget, sticker_set_name: string }),
  deletechatstickerset: required(chatTarget),
  exportchatinvitelink: required(chatTarget),
  createchatinvitelink: required(chatTarget),
  editchatinvitelink: required({ ...chatTarget, invite_link: string }),
  revokechatinvitelink: required({ ...chatTarget, invite_link: string }),
  approvechatjoinrequest: required(userTarget),
  declinechatjoinrequest: required(userTarget),
  setmessagereaction: required(messageTarget),
  stoppoll: required(messageTarget),
  editmessagemedia: { required: { media: object }, optional: target },
  editmessagelivelocation: { required: { latitude: number, longitude: number }, optional: target },
  stopmessagelivelocation: { optional: target },
  editmessagecaption: { optional: { ...target, caption: anyString, show_caption_above_media: boolean } },
  editmessagetext: { required: { text: string }, optional: { ...target, link_preview_options: object } },
  editmessagereplymarkup: { optional: target },
  answercallbackquery: { required: { callback_query_id: string }, optional: { text: anyString, show_alert: boolean, url: string, cache_time: nonnegative } },
  answerinlinequery: { required: { inline_query_id: string, results: array }, optional: { cache_time: nonnegative, is_personal: boolean, next_offset: anyString } },
  answerprecheckoutquery: required({ pre_checkout_query_id: string, ok: boolean }),
  answershippingquery: required({ shipping_query_id: string, ok: boolean }),
  getupdates: { optional: { offset: integer, limit: positive, timeout: nonnegative, allowed_updates: array } },
  setwebhook: { required: { url: anyString }, optional: { max_connections: positive, allowed_updates: array, drop_pending_updates: boolean, secret_token: string } },
  deletewebhook: { optional: { drop_pending_updates: boolean } },
  getwebhookinfo: {},
  setmycommands: required({ commands: array }),
  deletemycommands: {}, getmycommands: {},
  setmyname: { optional: { name: anyString } }, getmyname: {},
  setmydescription: { optional: { description: anyString } }, getmydescription: {},
  setmyshortdescription: { optional: { short_description: anyString } }, getmyshortdescription: {},
  setchatmenubutton: {}, getchatmenubutton: {},
  setmydefaultadministratorrights: {}, getmydefaultadministratorrights: {},
  getuserprofilephotos: required({ user_id: positive }),
  getuserchatboosts: required(userTarget),
  getforumtopiciconstickers: {},
  createforumtopic: required({ ...chatTarget, name: string }),
  editforumtopic: required({ ...chatTarget, message_thread_id: positive }),
  closeforumtopic: required({ ...chatTarget, message_thread_id: positive }),
  reopenforumtopic: required({ ...chatTarget, message_thread_id: positive }),
  deleteforumtopic: required({ ...chatTarget, message_thread_id: positive }),
  unpinallforumtopicmessages: required({ ...chatTarget, message_thread_id: positive }),
  editgeneralforumtopic: required({ ...chatTarget, name: string }),
  closegeneralforumtopic: required(chatTarget),
  reopengeneralforumtopic: required(chatTarget),
  hidegeneralforumtopic: required(chatTarget),
  unhidegeneralforumtopic: required(chatTarget),
});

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
    if (field === 'chat_id' && params.ephemeral_message_parameters?.callback_query_id &&
        ['sendmessage','sendrichmessage','sendanimation','sendaudio','sendcontact','senddocument','sendlivephoto','sendlocation','sendphoto','sendsticker','sendvenue','sendvideo','sendvideonote','sendvoice'].includes(name)) continue;
    if (params[field] === undefined || params[field] === null) fail(field, 'is required');
    if (!check(params[field])) fail(field, 'has invalid type or value');
  }
  for (const [field, check] of Object.entries({ ...common, ...schema.optional })) {
    if (params[field] !== undefined && !check(params[field])) fail(field, 'has invalid type or value');
  }
  // Telegram also permits inline or ephemeral targets for edits.
  if ((name.startsWith('editmessage') || name === 'stopmessagelivelocation') && params.ephemeral_message_id === undefined &&
      params.ephemeral_message_parameters === undefined && params.inline_message_id === undefined &&
      (params.chat_id === undefined || params.message_id === undefined)) {
    fail('target', 'requires chat_id and message_id, or an inline/ephemeral target');
  }
  if (name === 'sendmediagroup') {
    if (params.media.length < 2 || params.media.length > 10)
      fail('media', 'must contain 2 to 10 items');
    const types = new Set();
    for (const [i, item] of params.media.entries()) {
      if (!object(item) || !['photo', 'video', 'audio', 'document', 'live_photo'].includes(item.type) || !file(item.media))
        fail('media[' + i + ']', 'must be a supported media object with a file');
      types.add(item.type);
    }
    if ((types.has('audio') && types.size > 1) || (types.has('document') && types.size > 1))
      fail('media', 'audio and document albums must contain only one media type');
  }
  if (['copymessages', 'forwardmessages', 'deletemessages'].includes(name)) {
    if (params.message_ids.length < 1 || params.message_ids.length > 100 ||
        !params.message_ids.every(positive))
      fail('message_ids', 'must contain 1 to 100 positive integer IDs');
  }
  if (name === 'sendpoll' && (params.options.length < 1 || params.options.length > 12))
    fail('options', 'must contain 1 to 12 items');
  validateNested(name, params, fail);
  if (['sendlocation', 'sendvenue', 'editmessagelivelocation'].includes(name)) {
    if (Math.abs(params.latitude) > 90) fail('latitude', 'must be between -90 and 90');
    if (Math.abs(params.longitude) > 180) fail('longitude', 'must be between -180 and 180');
  }
}

/* Validate known nested structures without rejecting future fields or enum values. */
function validateNested(name, p, fail) {
  const field = (v, path, check) => {
    if (!check(v)) fail(path, 'has invalid type or value');
  };
  const optional = (v, path, check) => {
    if (v !== undefined) field(v, path, check);
  };
  const entityList = (v, path) => {
    field(v, path, array);
    v.forEach((e, i) => {
      const at = path + '[' + i + ']';
      field(e, at, object);
      field(e.type, at + '.type', string);
      field(e.offset, at + '.offset', nonnegative);
      field(e.length, at + '.length', positive);
    });
  };
  for (const key of ['entities', 'caption_entities', 'question_entities', 'explanation_entities', 'description_entities'])
    if (p[key] !== undefined) entityList(p[key], key);
  const mediaObject = (m, path, allowed) => {
    field(m, path, object);
    field(m.type, path + '.type', v => allowed.includes(v));
    field(m.media, path + '.media', file);
    optional(m.thumbnail, path + '.thumbnail', file);
    optional(m.caption, path + '.caption', anyString);
    optional(m.parse_mode, path + '.parse_mode', string);
    if (m.caption_entities !== undefined) entityList(m.caption_entities, path + '.caption_entities');
    for (const k of ['has_spoiler', 'show_caption_above_media', 'supports_streaming', 'disable_content_type_detection'])
      optional(m[k], path + '.' + k, boolean);
    for (const k of ['duration', 'width', 'height'])
      optional(m[k], path + '.' + k, nonnegative);
    if (m.type === 'live_photo') field(m.photo, path + '.photo', file);
  };
  if (name === 'sendmediagroup')
    p.media.forEach((m, i) => mediaObject(m, 'media[' + i + ']', ['photo','video','audio','document','live_photo']));
  if (name === 'editmessagemedia')
    mediaObject(p.media, 'media', ['photo','video','audio','document','animation','live_photo']);
  if (['setmycommands','getmycommands','deletemycommands'].includes(name) && p.scope !== undefined) {
    field(p.scope, 'scope', object);
    const types = ['default','all_private_chats','all_group_chats','all_chat_administrators','chat','chat_administrators','chat_member'];
    field(p.scope.type, 'scope.type', v => types.includes(v));
    if (['chat','chat_administrators','chat_member'].includes(p.scope.type))
      field(p.scope.chat_id, 'scope.chat_id', chat);
    if (p.scope.type === 'chat_member') field(p.scope.user_id, 'scope.user_id', positive);
  }
  if (['restrictchatmember','setchatpermissions'].includes(name)) {
    for (const k of ['can_send_messages','can_send_audios','can_send_documents','can_send_photos','can_send_videos','can_send_video_notes','can_send_voice_notes','can_send_polls','can_send_other_messages','can_add_web_page_previews','can_change_info','can_invite_users','can_pin_messages','can_manage_topics'])
      optional(p.permissions[k], 'permissions.' + k, boolean);
  }
  // Enforce raw text limits only when no formatting needs to be parsed.
  const chars = v => [...v].length;
  const bytes = v => new TextEncoder().encode(v).length;
  const plain = (key, entities) => p.parse_mode === undefined && p[entities] === undefined;
  if (['sendmessage','editmessagetext','sendmessagedraft'].includes(name) &&
      p.text !== undefined && plain('text', 'entities') && chars(p.text) > 4096)
    fail('text', 'must contain at most 4096 characters');
  if (p.caption !== undefined && plain('caption', 'caption_entities') &&
      chars(p.caption) > 1024) fail('caption', 'must contain at most 1024 characters');
  if (name === 'sendpaidmedia') {
    if (p.star_count > 25000) fail('star_count', 'must be between 1 and 25000');
    if (p.media.length < 1 || p.media.length > 10) fail('media', 'must contain 1 to 10 items');
    p.media.forEach((m, i) => {
      const at = 'media[' + i + ']';
      field(m, at, object);
      field(m.type, at + '.type', v => ['photo','video','live_photo'].includes(v));
      field(m.media, at + '.media', file);
      if (m.type === 'live_photo') field(m.photo, at + '.photo', file);
    });
    optional(p.payload, 'payload', v => anyString(v) && bytes(v) <= 128);
  }
  if (name === 'sendinvoice') {
    field(p.title, 'title', v => string(v) && chars(v) <= 32);
    field(p.description, 'description', v => string(v) && chars(v) <= 255);
    field(p.payload, 'payload', v => string(v) && bytes(v) <= 128);
    field(p.currency, 'currency', v => typeof v === 'string' && /^[A-Z]{3}$/.test(v));
    if (!p.prices.length || (p.currency === 'XTR' && p.prices.length !== 1))
      fail('prices', 'must be nonempty and contain one item for XTR');
    p.prices.forEach((price, i) => {
      const at = 'prices[' + i + ']';
      field(price, at, object);
      field(price.label, at + '.label', string);
      field(price.amount, at + '.amount', integer);
    });
    optional(p.max_tip_amount, 'max_tip_amount', nonnegative);
    if (p.suggested_tip_amounts !== undefined) {
      field(p.suggested_tip_amounts, 'suggested_tip_amounts', array);
      let prev = 0;
      if (p.suggested_tip_amounts.length > 4) fail('suggested_tip_amounts', 'must contain at most 4 items');
      for (const tip of p.suggested_tip_amounts) {
        if (!positive(tip) || tip <= prev || (p.max_tip_amount !== undefined && tip > p.max_tip_amount))
          fail('suggested_tip_amounts', 'must be increasing positive amounts within max_tip_amount');
        prev = tip;
      }
    }
  }
  if (name === 'answerprecheckoutquery' && p.ok === false)
    field(p.error_message, 'error_message', string);
  if (name === 'sendgift' && p.user_id === undefined && p.chat_id === undefined)
    fail('target', 'requires user_id or chat_id');
  if (name === 'giftpremiumsubscription' && ({3:1000,6:1500,12:2500})[p.month_count] !== p.star_count)
    fail('star_count', 'must match month_count');
  if (name === 'answerwidgetquery' && p.data !== undefined && bytes(p.data) > 1024)
    fail('data', 'must be at most 1024 bytes');
  if (name === 'setmanagedbotaccesssettings' && p.added_user_ids !== undefined &&
      (p.added_user_ids.length > 10 || !p.added_user_ids.every(positive)))
    fail('added_user_ids', 'must contain at most 10 positive IDs');
  if (name === 'getstartransactions' && p.limit !== undefined && p.limit > 100)
    fail('limit', 'must be between 1 and 100');
  if (name === 'sendpoll') {
    p.options.forEach((o, i) => {
      const at = 'options[' + i + ']';
      field(o, at, object);
      field(o.text, at + '.text', v => string(v) && [...v].length <= 100);
      optional(o.text_parse_mode, at + '.text_parse_mode', string);
      if (o.text_entities !== undefined) entityList(o.text_entities, at + '.text_entities');
    });
    field(p.question, 'question', v => string(v) && [...v].length <= 300);
    if (p.open_period !== undefined && p.close_date !== undefined)
      fail('open_period', 'cannot be combined with close_date');
    optional(p.open_period, 'open_period', v => integer(v) && v >= 5 && v <= 2628000);
    if (p.correct_option_ids !== undefined) {
      field(p.correct_option_ids, 'correct_option_ids', array);
      let prev = -1;
      for (const id of p.correct_option_ids) {
        if (!nonnegative(id) || id >= p.options.length || id <= prev)
          fail('correct_option_ids', 'must contain increasing valid option indexes');
        prev = id;
      }
    }
  }
  if (name === 'setmycommands') {
    if (p.commands.length > 100) fail('commands', 'must contain at most 100 items');
    p.commands.forEach((c, i) => {
      const at = 'commands[' + i + ']';
      field(c, at, object);
      field(c.command, at + '.command', v => typeof v === 'string' && /^[a-z0-9_]{1,32}$/.test(v));
      field(c.description, at + '.description', v => string(v) && [...v].length <= 256);
      optional(c.is_ephemeral, at + '.is_ephemeral', boolean);
    });
  }
  if (p.reply_markup !== undefined && object(p.reply_markup)) {
    const m = p.reply_markup;
    for (const key of ['inline_keyboard', 'keyboard']) {
      if (m[key] === undefined) continue;
      field(m[key], 'reply_markup.' + key, array);
      m[key].forEach((row, i) => {
        const at = 'reply_markup.' + key + '[' + i + ']';
        field(row, at, array);
        row.forEach((button, j) => {
          const b = at + '[' + j + ']';
          if (key === 'keyboard' && typeof button === 'string') return;
          field(button, b, object);
          field(button.text, b + '.text', string);
          if (key === 'inline_keyboard') {
            optional(button.callback_data, b + '.callback_data', v =>
              typeof v === 'string' && new TextEncoder().encode(v).length >= 1 && new TextEncoder().encode(v).length <= 64);
            optional(button.url, b + '.url', string);
            const actions = ['url','callback_data','web_app','login_url','switch_inline_query',
              'switch_inline_query_current_chat','switch_inline_query_chosen_chat','copy_text','callback_game','pay','disabled'];
            const present = actions.filter(k => button[k] !== undefined);
            if (present.length > 1) fail(b, 'must not specify multiple button actions');
            for (const k of ['switch_inline_query','switch_inline_query_current_chat'])
              optional(button[k], b + '.' + k, anyString);
            for (const k of ['web_app','login_url','switch_inline_query_chosen_chat','copy_text','callback_game','disabled'])
              optional(button[k], b + '.' + k, object);
            if (button.copy_text !== undefined)
              field(button.copy_text.text, b + '.copy_text.text', v => string(v) && [...v].length <= 256);
            if (button.web_app !== undefined)
              field(button.web_app.url, b + '.web_app.url', string);
            if (button.login_url !== undefined)
              field(button.login_url.url, b + '.login_url.url', string);
            optional(button.pay, b + '.pay', v => v === true);
            if (button.pay && (i !== 0 || j !== 0)) fail(b + '.pay', 'must be the first button');
          }
        });
      });
    }
  }
  if (p.ephemeral_message_parameters !== undefined) {
    const e = p.ephemeral_message_parameters;
    field(e, 'ephemeral_message_parameters', object);
    optional(e.receiver_user_id, 'ephemeral_message_parameters.receiver_user_id', positive);
    optional(e.callback_query_id, 'ephemeral_message_parameters.callback_query_id', string);
    optional(e.replace_callback_query_message, 'ephemeral_message_parameters.replace_callback_query_message', boolean);
    if (e.receiver_user_id === undefined && e.callback_query_id === undefined)
      fail('ephemeral_message_parameters', 'requires receiver_user_id or callback_query_id');
  }
  if (p.reply_parameters !== undefined && object(p.reply_parameters)) {
    const r = p.reply_parameters;
    if (r.message_id === undefined && r.ephemeral_message_id === undefined)
      fail('reply_parameters', 'requires message_id or ephemeral_message_id');
    optional(r.message_id, 'reply_parameters.message_id', positive);
    optional(r.ephemeral_message_id, 'reply_parameters.ephemeral_message_id', positive);
    optional(r.chat_id, 'reply_parameters.chat_id', chat);
    optional(r.allow_sending_without_reply, 'reply_parameters.allow_sending_without_reply', boolean);
    optional(r.quote, 'reply_parameters.quote', anyString);
    optional(r.quote_parse_mode, 'reply_parameters.quote_parse_mode', string);
    optional(r.quote_position, 'reply_parameters.quote_position', nonnegative);
    optional(r.quote_rich_texts, 'reply_parameters.quote_rich_texts', array);
    if (r.quote_entities !== undefined) entityList(r.quote_entities, 'reply_parameters.quote_entities');
  }
}

Object.assign(schemas, {
  getavailablegifts: {}, getmystarbalance: {},
  getstartransactions: { optional: { offset: nonnegative, limit: positive } },
  sendgift: { required: { gift_id: string }, optional: { user_id: positive, chat_id: chat, pay_for_upgrade: boolean, text: anyString } },
  giftpremiumsubscription: required({ user_id: positive, month_count: positive, star_count: positive }),
  getuniquegift: required({ name: string }),
  getbusinessconnection: required({ business_connection_id: string }),
  getmanagedbotaccesssettings: required({ user_id: positive }),
  setmanagedbotaccesssettings: { required: { user_id: positive, is_access_restricted: boolean }, optional: { added_user_ids: array } },
  setmysettings: { optional: { supports_inline_queries: boolean, inline_query_placeholder: anyString,
    needs_inline_query_location: boolean, inline_feedback_share_denominator: v => [0,1,10,100,1000].includes(v),
    can_join_groups: boolean, can_read_all_group_messages: boolean, can_connect_to_business: boolean,
    can_manage_bots: boolean, supports_guest_queries: boolean, supports_join_request_queries: boolean,
    has_topics_enabled: boolean, allows_users_to_create_topics: boolean, has_topic_sidebar: boolean,
    can_communicate_with_bots: boolean, callback_query_mode: v => ['default','auto','inline'].includes(v) } },
  answerwidgetquery: { required: { widget_query_id: string }, optional: { data: anyString } },
  answerguestquery: required({ guest_query_id: string, result: object }),
  verifyuser: required({ user_id: positive }), verifychat: required(chatTarget),
  removeuserverification: required({ user_id: positive }), removechatverification: required(chatTarget),
  readbusinessmessage: required({ business_connection_id: string, ...messageTarget }),
  deletebusinessmessages: required({ business_connection_id: string, message_ids: array }),
  convertgifttostars: required({ business_connection_id: string, owned_gift_id: string }),
  deletebusinessaccountgift: required({ business_connection_id: string, owned_gift_id: string }),
  sendrichmessage: required({ ...chatTarget, rich_message: object }),
  sendrichmessagedraft: required({ chat_id: chat, draft_id: v => integer(v) && v !== 0, rich_message: object }),
  editgeneralforumtopic: required({ ...chatTarget, name: string }),
  unpinallgeneralforumtopicmessages: required(chatTarget),
});
