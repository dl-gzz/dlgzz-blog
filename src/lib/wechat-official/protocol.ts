import 'server-only';

import {
  createCipheriv,
  createDecipheriv,
  createHash,
  randomBytes,
  timingSafeEqual,
} from 'node:crypto';

export function officialAccountConfig(
  scope: 'website' | 'callback' = 'website'
) {
  const mode = process.env.WECHAT_OA_LOGIN_ENABLED;
  const appId = process.env.WECHAT_OA_APP_ID?.trim() || '';
  const token = process.env.WECHAT_OA_TOKEN?.trim() || '';
  const key = process.env.WECHAT_OA_ENCODING_AES_KEY?.trim() || '';
  const secret = process.env.BETTER_AUTH_SECRET || '';
  if (
    (mode !== '1' &&
      mode !== 'bound' &&
      mode !== 'device' &&
      !(scope === 'callback' && mode === 'verify')) ||
    !/^wx[a-z0-9]{16}$/i.test(appId) ||
    !/^[A-Za-z0-9]{16,32}$/.test(token) ||
    !/^[a-zA-Z0-9+/]{43}$/.test(key) ||
    (mode !== 'verify' && secret.length < 32)
  )
    return null;
  const qr = process.env.WECHAT_OA_QR_PATH || '';
  return {
    verificationOnly: mode === 'verify',
    deviceOnly: mode === 'device',
    boundOnly: mode === 'bound',
    appId,
    token,
    secret,
    aesKey: Buffer.from(key + '=', 'base64'),
    qrPath: /^\/images\/[a-zA-Z0-9_-]+\.(png|jpe?g|webp)$/.test(qr) ? qr : null,
  };
}

export type OfficialConfig = NonNullable<
  ReturnType<typeof officialAccountConfig>
>;
export type Purpose = 'login' | 'bind';

function signature(...fields: string[]) {
  return createHash('sha1').update(fields.sort().join('')).digest('hex');
}

function checkSignature(
  params: URLSearchParams,
  cfg: OfficialConfig,
  encrypted?: string
) {
  const timestamp = params.get('timestamp') || '';
  const nonce = params.get('nonce') || '';
  const received = params.get(encrypted ? 'msg_signature' : 'signature') || '';
  if (
    !/^\d{10}$/.test(timestamp) ||
    Math.abs(Date.now() / 1000 - Number(timestamp)) > 300 ||
    !nonce ||
    nonce.length > 128 ||
    !/^[a-f\d]{40}$/.test(received)
  )
    return false;
  return timingSafeEqual(
    Buffer.from(received),
    Buffer.from(signature(cfg.token, timestamp, nonce, encrypted || ''))
  );
}

// WeChat official accounts verify a GET separately from encrypted message delivery.
export function verifyChallenge(params: URLSearchParams, cfg: OfficialConfig) {
  const echo = params.get('echostr');
  if (!echo || echo.length > 1024 || !checkSignature(params, cfg)) return null;
  return echo;
}

// Only flat XML with simple text or CDATA. Never parse entities, DTDs or nested tags.
function fields(xml: string) {
  const source = xml.trim();
  if (!source.startsWith('<xml>') || !source.endsWith('</xml>')) return null;
  const inner = source.slice(5, -6).trim();
  const result = new Map<string, string>();
  const tag =
    /<([A-Za-z]\w*)>(?:<!\[CDATA\[([\s\S]*?)\]\]>|([^<&]*))<\/\1>\s*/y;
  let pos = 0;
  while (pos < inner.length) {
    const part = tag.exec(inner);
    if (!part || result.has(part[1]) || result.size > 24) return null;
    result.set(part[1], part[2] ?? part[3]);
    pos = tag.lastIndex;
  }
  return result;
}

function decrypt(encrypted: string, { aesKey, appId }: OfficialConfig) {
  const decipher = createDecipheriv(
    'aes-256-cbc',
    aesKey,
    aesKey.subarray(0, 16)
  );
  decipher.setAutoPadding(false);
  const data = Buffer.concat([
    decipher.update(encrypted, 'base64'),
    decipher.final(),
  ]);
  const pad = data[data.length - 1];
  if (
    data.length < 32 ||
    data.length % 32 ||
    pad < 1 ||
    pad > 32 ||
    !data.subarray(-pad).equals(Buffer.alloc(pad, pad))
  )
    return null;
  const end = 20 + data.readUInt32BE(16);
  if (
    end + appId.length !== data.length - pad ||
    data.toString('utf8', end, data.length - pad) !== appId
  )
    return null;
  return data.toString('utf8', 20, end);
}

export function readMessage(
  xml: string,
  params: URLSearchParams,
  cfg: OfficialConfig
) {
  const cipher = fields(xml)?.get('Encrypt');
  if (
    !cipher ||
    params.get('encrypt_type') !== 'aes' ||
    !checkSignature(params, cfg, cipher)
  ) {
    throw new Error('Invalid envelope');
  }
  const plain = decrypt(cipher, cfg);
  if (!plain) throw new Error('Invalid message');
  const values = fields(plain);
  if (values?.get('MsgType') !== 'text') return null;
  const command = values.get('Content')?.trim();
  if (command !== '登录' && command !== '绑定') return null;
  const sender = values.get('FromUserName') || '';
  const receiver = values.get('ToUserName') || '';
  const messageId = values.get('MsgId') || '';
  const created = Number(values.get('CreateTime'));
  if (
    ![sender, receiver].every((s) => /^[\w-]{4,128}$/.test(s)) ||
    !/^\d{1,30}$/.test(messageId) ||
    !Number.isInteger(created) ||
    Math.abs(Date.now() / 1000 - created) > 300
  )
    return null;
  const purpose: Purpose = command === '登录' ? 'login' : 'bind';
  return { sender, receiver, messageId, purpose, created };
}

export function encryptedReply(
  message: NonNullable<ReturnType<typeof readMessage>>,
  text: string,
  { aesKey, appId, token }: OfficialConfig
) {
  const timestamp = String(Math.floor(Date.now() / 1000));
  const nonce = randomBytes(12).toString('hex');
  const body = Buffer.from(
    '<xml><ToUserName><![CDATA[' +
      message.sender +
      ']]></ToUserName>' +
      '<FromUserName><![CDATA[' +
      message.receiver +
      ']]></FromUserName>' +
      '<CreateTime>' +
      timestamp +
      '</CreateTime><MsgType><![CDATA[text]]></MsgType>' +
      '<Content><![CDATA[' +
      text +
      ']]></Content></xml>'
  );
  const header = randomBytes(20);
  header.writeUInt32BE(body.length, 16);
  const data = Buffer.concat([header, body, Buffer.from(appId)]);
  const pad = 32 - (data.length % 32);
  const cipher = createCipheriv('aes-256-cbc', aesKey, aesKey.subarray(0, 16));
  cipher.setAutoPadding(false);
  const encrypted = Buffer.concat([
    cipher.update(data),
    cipher.update(Buffer.alloc(pad, pad)),
    cipher.final(),
  ]).toString('base64');
  const sig = signature(token, timestamp, nonce, encrypted);
  return (
    '<xml><Encrypt><![CDATA[' +
    encrypted +
    ']]></Encrypt><MsgSignature><![CDATA[' +
    sig +
    ']]></MsgSignature><TimeStamp>' +
    timestamp +
    '</TimeStamp><Nonce><![CDATA[' +
    nonce +
    ']]></Nonce></xml>'
  );
}
