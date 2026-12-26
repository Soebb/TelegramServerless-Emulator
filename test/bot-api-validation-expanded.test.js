import test from 'node:test';
import assert from 'node:assert/strict';
import { validateBotApi } from '../src/bot-api-validation.js';
import { botApi, BotApiValidationError } from '../src/bot-api.js';

test('expanded method families reject missing required fields', () => {
  for (const [method, params, field] of [
    ['sendLocation', {chat_id: 1}, 'latitude'],
    ['sendContact', {chat_id: 1}, 'phone_number'],
    ['sendPoll', {chat_id: 1, question: 'Q'}, 'options'],
    ['banChatMember', {chat_id: 1}, 'user_id'],
    ['restrictChatMember', {chat_id: 1, user_id: 2}, 'permissions'],
    ['setWebhook', {}, 'url'],
    ['setMyCommands', {}, 'commands'],
    ['createForumTopic', {chat_id: 1}, 'name'],
    ['answerPreCheckoutQuery', {pre_checkout_query_id: 'x'}, 'ok'],
    ['editMessageMedia', {chat_id: 1, message_id: 2}, 'media'],
  ]) assert.throws(() => validateBotApi(method, params), e =>
    e instanceof BotApiValidationError && e.field === field && e.code === 400, method);
});

test('valid requests and optional empty strings pass', () => {
  for (const [method, params] of [
    ['sendLocation', {chat_id: '@channel', latitude: 0, longitude: 180}],
    ['sendPoll', {chat_id: 1, question: 'Q', options: [{text:'A'}, {text:'B'}]}],
    ['setWebhook', {url: ''}],
    ['setChatDescription', {chat_id: 1, description: ''}],
    ['editMessageMedia', {inline_message_id: 'abc', media: {type:'photo', media:'id'}}],
    ['sendMediaGroup', {chat_id: 1, media: [{type:'photo',media:'a'}, {type:'video',media:'b'}]}],
    ['unknownFutureMethod', {future: true}],
  ]) assert.doesNotThrow(() => validateBotApi(method, params), method);
});

test('rejects invalid nested albums, ID lists and coordinates', () => {
  assert.throws(() => validateBotApi('sendMediaGroup', {chat_id:1,media:[{type:'photo',media:'a'},{}]}), /media\[1\]/);
  assert.throws(() => validateBotApi('sendMediaGroup', {chat_id:1,media:[{type:'audio',media:'a'},{type:'photo',media:'b'}]}), /one media type/);
  assert.throws(() => validateBotApi('deleteMessages', {chat_id:1,message_ids:[0]}), /message_ids/);
  assert.throws(() => validateBotApi('sendLocation', {chat_id:1,latitude:91,longitude:0}), /latitude/);
  assert.throws(() => validateBotApi('sendPoll', {chat_id:1,question:'Q',options:[]}), /options/);
});

test('expanded validation runs before mock and live dispatch', async () => {
  let calls = 0;
  for (const token of [undefined, 'test']) {
    const api = botApi({token, mock: async () => {calls++;}, transport: async () => {calls++;}});
    await assert.rejects(() => api.banChatMember({chat_id:1}), BotApiValidationError);
  }
  assert.equal(calls, 0);
});

test('nested validation reports precise paths', () => {
  for (const [method, params, path] of [
    ['sendPoll', {chat_id:1,question:'Q',options:[{}]}, 'options[0].text'],
    ['sendPoll', {chat_id:1,question:'Q',options:[{text:'A'}],correct_option_ids:[1]}, 'correct_option_ids'],
    ['setMyCommands', {commands:[{command:'Bad',description:'x'}]}, 'commands[0].command'],
    ['sendMessage', {chat_id:1,text:'x',entities:[{type:'bold',offset:-1,length:1}]}, 'entities[0].offset'],
    ['sendMessage', {chat_id:1,text:'x',reply_markup:{inline_keyboard:[[{text:'x',callback_data:'a'.repeat(65)}]]}}, 'reply_markup.inline_keyboard[0][0].callback_data'],
    ['sendMessage', {chat_id:1,text:'x',reply_parameters:{}}, 'reply_parameters.message_id'],
  ]) assert.throws(() => validateBotApi(method, params), e => e instanceof BotApiValidationError && e.field === path, path);
});
test('valid nested structures and single-option polls pass', () => {
  assert.doesNotThrow(() => validateBotApi('sendPoll', {chat_id:1,question:'Q',options:[{text:'A'}]}));
  assert.doesNotThrow(() => validateBotApi('setMyCommands', {commands:[{command:'start',description:'Start'}]}));
  assert.doesNotThrow(() => validateBotApi('sendMessage', {chat_id:1,text:'Hi',entities:[{type:'bold',offset:0,length:2}],reply_markup:{inline_keyboard:[[{text:'Go',callback_data:'go'}]]}}));
});

test('media, command scopes and permissions validate nested fields', () => {
  for (const [method, params, path] of [
    ['editMessageMedia', {inline_message_id:'x',media:{type:'photo'}}, 'media.media'],
    ['sendMediaGroup', {chat_id:1,media:[{type:'photo',media:'a',caption_entities:[{}]},{type:'photo',media:'b'}]}, 'media[0].caption_entities[0].type'],
    ['setMyCommands', {commands:[],scope:{type:'chat_member',chat_id:1}}, 'scope.user_id'],
    ['setChatPermissions', {chat_id:1,permissions:{can_send_messages:'yes'}}, 'permissions.can_send_messages'],
  ]) assert.throws(() => validateBotApi(method, params), e => e instanceof BotApiValidationError && e.field === path, path);
  assert.doesNotThrow(() => validateBotApi('setMyCommands', {commands:[],scope:{type:'chat_member',chat_id:1,user_id:2}}));
  assert.doesNotThrow(() => validateBotApi('setChatPermissions', {chat_id:1,permissions:{can_send_messages:true}}));
  assert.doesNotThrow(() => validateBotApi('sendMediaGroup', {chat_id:1,media:[{type:'live_photo',media:'video',photo:'still'},{type:'photo',media:'other'}]}));
});

test('message limits and payment validation', () => {
  for (const [method, params, path] of [
    ['sendMessage', {chat_id:1,text:'a'.repeat(4097)}, 'text'],
    ['sendPhoto', {chat_id:1,photo:'id',caption:'a'.repeat(1025)}, 'caption'],
    ['sendInvoice', {chat_id:1,title:'T',description:'D',payload:'p',currency:'XTR',prices:[]}, 'prices'],
    ['sendInvoice', {chat_id:1,title:'T',description:'D',payload:'p',currency:'USD',prices:[{label:'x',amount:1.5}]}, 'prices[0].amount'],
    ['answerPreCheckoutQuery', {pre_checkout_query_id:'x',ok:false}, 'error_message'],
    ['sendPaidMedia', {chat_id:1,star_count:25001,media:[]}, 'star_count'],
    ['sendMessageDraft', {chat_id:1,draft_id:0}, 'draft_id'],
    ['sendMessage', {chat_id:1,text:'x',reply_markup:{inline_keyboard:[[{text:'x',url:'https://example.com',callback_data:'x'}]]}}, 'reply_markup.inline_keyboard[0][0]'],
  ]) assert.throws(() => validateBotApi(method, params), e => e instanceof BotApiValidationError && e.field === path, path);
  assert.doesNotThrow(() => validateBotApi('sendMessage', {chat_id:1,text:'a'.repeat(4096)}));
  assert.doesNotThrow(() => validateBotApi('sendMessageDraft', {chat_id:1,draft_id:1,text:''}));
  assert.doesNotThrow(() => validateBotApi('sendInvoice', {chat_id:1,title:'T',description:'D',payload:'p',currency:'XTR',prices:[{label:'x',amount:1}]}));
});

test('additional settings, gifts and business methods', () => {
  for (const [method, params, field] of [
    ['sendGift',{gift_id:'x'},'target'],
    ['giftPremiumSubscription',{user_id:1,month_count:3,star_count:1},'star_count'],
    ['setMySettings',{callback_query_mode:'bad'},'callback_query_mode'],
    ['answerWidgetQuery',{widget_query_id:'x',data:'a'.repeat(1025)},'data'],
    ['setManagedBotAccessSettings',{user_id:1,is_access_restricted:true,added_user_ids:[0]},'added_user_ids'],
    ['getStarTransactions',{limit:101},'limit'],
    ['readBusinessMessage',{business_connection_id:'x',chat_id:1},'message_id'],
  ]) assert.throws(() => validateBotApi(method, params), e => e instanceof BotApiValidationError && e.field === field, method);
  assert.doesNotThrow(() => validateBotApi('getMyStarBalance', {}));
  assert.doesNotThrow(() => validateBotApi('sendGift',{gift_id:'x',user_id:1}));
  assert.doesNotThrow(() => validateBotApi('setMySettings',{callback_query_mode:'auto'}));
  assert.doesNotThrow(() => validateBotApi('giftPremiumSubscription',{user_id:1,month_count:6,star_count:1500}));
});

test('ephemeral callback replies may omit chat_id', () => {
  assert.doesNotThrow(() => validateBotApi('sendMessage', {text:'hi',ephemeral_message_parameters:{callback_query_id:'q'}}));
  assert.throws(() => validateBotApi('sendMessage', {text:'hi'}), /chat_id/);
  assert.throws(() => validateBotApi('sendMessage', {chat_id:1,text:'hi',ephemeral_message_parameters:{}}), /ephemeral_message_parameters/);
});

test('ephemeral reply targets and disabled buttons', () => {
  const base = {chat_id:1,text:'hello'};
  assert.doesNotThrow(() => validateBotApi('sendMessage', {...base,reply_parameters:{ephemeral_message_id:7}}));
  assert.doesNotThrow(() => validateBotApi('sendMessage', {...base,reply_parameters:{message_id:7,quote:'hi',quote_entities:[{type:'bold',offset:0,length:2}]}}));
  assert.throws(() => validateBotApi('sendMessage', {...base,reply_parameters:{}}), /reply_parameters/);
  assert.throws(() => validateBotApi('sendMessage', {...base,reply_parameters:{ephemeral_message_id:0}}), /ephemeral_message_id/);
  assert.doesNotThrow(() => validateBotApi('sendMessage', {...base,reply_markup:{inline_keyboard:[[{text:'off',disabled:{}}]]}}));
  assert.throws(() => validateBotApi('sendMessage', {...base,reply_markup:{inline_keyboard:[[{text:'off',disabled:{},callback_data:'x'}]]}}), /multiple button actions/);
});
