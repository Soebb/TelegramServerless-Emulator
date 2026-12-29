import { InputFile, FormData } from './http.js';
// Tagged values are used only on the private worker channel.
export function pack(value) {
  if (value instanceof FormData) return { __emuFormData: true, parts: pack(value.parts) };
  if (value instanceof InputFile) return { __emuInputFile: true, bytes: value.bytes, filename: value.filename, type: value.type };
  if (Array.isArray(value)) return value.map(pack);
  if (value && Object.prototype.toString.call(value) === '[object Object]') return Object.fromEntries(Object.entries(value).map(([k,v])=>[k,pack(v)]));
  return value;
}
export function unpack(value) {
  if (value?.__emuFormData === true) { const f = new FormData(); for (const [k,v] of unpack(value.parts)) f.append(k,v); return f; }
  if (value?.__emuInputFile === true) return new InputFile(value.bytes, value.filename, {type:value.type});
  if (Array.isArray(value)) return value.map(unpack);
  if (value && Object.prototype.toString.call(value) === '[object Object]') return Object.fromEntries(Object.entries(value).map(([k,v])=>[k,unpack(v)]));
  return value;
}
export function errorData(e) {
  return {name:e.name, message:e.message, code:e.code, type:e.type, description:e.description, parameters:e.parameters, method:e.method};
}
export function restoreError(data) {
  return Object.assign(new Error(data.message), data);
}
