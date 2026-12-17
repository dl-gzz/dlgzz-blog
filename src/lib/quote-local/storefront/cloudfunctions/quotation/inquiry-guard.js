const crypto = require('crypto')
const cloud = require('wx-server-sdk')

const COLLECTION = process.env.INQUIRY_GUARD_COLLECTION || 'inquiry_guard'
const COOLDOWN_MS = Number(process.env.INQUIRY_COOLDOWN_SECONDS || 30) * 1000
const WINDOW_MS = Number(process.env.INQUIRY_RATE_WINDOW_MINUTES || 10) * 60 * 1000
const WINDOW_LIMIT = Number(process.env.INQUIRY_RATE_LIMIT || 3)
const DAILY_LIMIT = Number(process.env.INQUIRY_DAILY_LIMIT || 20)
const DUPLICATE_MS = Number(process.env.INQUIRY_DUPLICATE_WINDOW_HOURS || 24) * 60 * 60 * 1000

let collectionReady

function userKey(openid) {
  return crypto.createHash('sha256').update(String(openid)).digest('hex').slice(0, 32)
}

function normalizeCustomerName(value) {
  return String(value || '')
    .trim()
    .replace(/[\u0000-\u001f\u007f]/g, '')
    .replace(/\s+/g, ' ')
    .slice(0, 40)
}

function validateCustomerName(value) {
  const name = normalizeCustomerName(value)
  if (!name) throw new Error('请填写微信名字')
  if (name.length > 40) throw new Error('微信名字不能超过 40 个字符')
  if (!/[\u4e00-\u9fffA-Za-z0-9]/u.test(name)) throw new Error('微信名字格式异常，请填写真实微信昵称')
  if (/https?:\/\/|www\.|[<>$;]/i.test(name)) throw new Error('微信名字格式异常，请不要填写链接或特殊代码')
  if (/^(.)\1{4,}$/u.test(name)) throw new Error('微信名字格式异常，请填写真实微信昵称')
  if (/1\d{10}/.test(name)) throw new Error('请填写微信名字，不要填写电话号码')
  return name
}

function quoteFingerprint(quoteItems) {
  const normalized = (Array.isArray(quoteItems) ? quoteItems : [])
    .map(item => ({
      product_id: String(item.product_id || item.productId || item.product_name || item.productName || ''),
      quantity: Number(item.quantity)
    }))
    .sort((left, right) => left.product_id.localeCompare(right.product_id))
  return crypto.createHash('sha256').update(JSON.stringify(normalized)).digest('hex')
}

function todayKey(now) {
  return new Date(now).toISOString().slice(0, 10)
}

function notFoundError(error) {
  const text = [
    error && error.errCode,
    error && error.errMsg,
    error && error.message,
    error && error.error,
    error
  ].filter(value => value !== undefined && value !== null).map(String).join(' ')
  return /not[\s_-]?exist|not[\s_-]?found|document[\s._-]+(?:with[\s._-]+_id[\s._-]+[^ ]+[\s._-]+)?does[\s._-]+not[\s._-]+exist|document_not_exist|database_document_not_exist|-?502005/i.test(text)
}

async function ensureCollection() {
  if (!collectionReady) {
    const db = cloud.database()
    collectionReady = db.createCollection(COLLECTION).catch(error => {
      // 云开发会在集合已存在时返回错误；这种情况可以继续使用。
      if (notFoundError(error) || /exist|already/i.test(String(error && (error.message || error.errMsg) || ''))) return null
      throw error
    })
  }
  await collectionReady
}

function guardError(message, code) {
  const error = new Error(message)
  error.code = code
  return error
}

async function checkAndRecord({ openid, quoteItems }) {
  if (!openid) throw guardError('无法识别当前微信用户，请重新打开小程序后提交', 'MISSING_OPENID')
  await ensureCollection()

  const now = Date.now()
  const fingerprint = quoteFingerprint(quoteItems)
  const db = cloud.database()

  // 用事务把“读取次数 + 判断 + 写入次数”绑定在一起，避免并发请求同时通过风控。
  return db.runTransaction(async transaction => {
    const ref = transaction.collection(COLLECTION).doc(userKey(openid))
    let previous = {}

    try {
      // 查询不存在的记录会返回空数组，避免首次提交时 doc.get() 抛出异常。
      const result = await transaction.collection(COLLECTION)
        .where({ _id: userKey(openid) })
        .limit(1)
        .get()
      previous = result.data && result.data[0] ? result.data[0] : {}
    } catch (error) {
      // 兼容部分旧版云开发 SDK 不支持事务查询的情况。
      try {
        const result = await ref.get()
        previous = result.data || {}
      } catch (fallbackError) {
        if (!notFoundError(fallbackError)) throw fallbackError
      }
    }

    const recent = Array.isArray(previous.recent_submissions)
      ? previous.recent_submissions.map(Number).filter(value => Number.isFinite(value) && value > now - WINDOW_MS)
      : []
    const previousDay = previous.day_key === todayKey(now)
    const dailyCount = previousDay ? Number(previous.daily_count || 0) : 0
    const lastSubmissionAt = Number(previous.last_submission_at || 0)
    const lastFingerprintAt = Number(previous.last_fingerprint_at || 0)

    if (lastFingerprintAt && previous.last_fingerprint === fingerprint && now - lastFingerprintAt < DUPLICATE_MS) {
      throw guardError('这份报价已经提交过，请勿重复提交。', 'DUPLICATE_INQUIRY')
    }
    if (lastSubmissionAt && now - lastSubmissionAt < COOLDOWN_MS) {
      const seconds = Math.max(1, Math.ceil((COOLDOWN_MS - (now - lastSubmissionAt)) / 1000))
      throw guardError(`提交过于频繁，请 ${seconds} 秒后再试。`, 'INQUIRY_COOLDOWN')
    }
    if (recent.length >= WINDOW_LIMIT) {
      throw guardError('提交过于频繁，请稍后再试。', 'INQUIRY_RATE_LIMIT')
    }
    if (dailyCount >= DAILY_LIMIT) {
      throw guardError('今日提交次数已达到上限，请明天再试。', 'INQUIRY_DAILY_LIMIT')
    }

    await ref.set({
      data: {
        day_key: todayKey(now),
        daily_count: dailyCount + 1,
        recent_submissions: [...recent, now].slice(-WINDOW_LIMIT),
        last_submission_at: now,
        last_fingerprint: fingerprint,
        last_fingerprint_at: now,
        updated_at: now
      }
    })

    return { dailyCount: dailyCount + 1 }
  })
}

module.exports = {
  normalizeCustomerName,
  validateCustomerName,
  checkAndRecord,
  quoteFingerprint
}
