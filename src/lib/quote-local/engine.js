// Shared by WeChat, the whiteboard and Node. Prices are integer fen.
function quoteEngine() {
  function check(ok, message) {
    if (!ok) throw new Error(message);
  }
  function label(v, max) {
    return (
      typeof v === 'string' &&
      v.trim().length > 0 &&
      v.length <= max &&
      !/[\x00-\x1f\x7f]/.test(v)
    );
  }
  function keys(obj, allowed) {
    check(
      obj &&
        typeof obj === 'object' &&
        !Array.isArray(obj) &&
        Object.keys(obj).every((k) => allowed.includes(k)),
      '配置包含未知字段，请对照样例'
    );
  }
  function config(c) {
    keys(c, ['title', 'mode', 'items', 'fields', 'sample', 'brand']);
    if (c.brand !== undefined) check(label(c.brand, 18), '店名须为 1–18 字');
    check(
      label(c.title, 24) && ['fixed', 'daily', 'inquiry'].includes(c.mode),
      '请核对标题或计价方式'
    );
    check(
      Array.isArray(c.items) && c.items.length && c.items.length <= 100,
      '需要 1–100 个项目'
    );
    const names = new Set();
    for (const item of c.items) {
      keys(
        item,
        c.mode === 'fixed' ? ['name','unit','cents','kg','description','intro','photo'] :
          c.mode === 'inquiry' ? ['name', 'unit'] : ['name', 'unit', 'cents']
      );
      check(
        label(item.name, 40) &&
          label(item.unit, 6) &&
          !names.has(item.name.trim()),
        '项目名须唯一且必须有单位'
      );
      if (item.kg !== undefined) check(Number.isFinite(item.kg) && item.kg>0 && item.kg<=100000,'请按公斤填写每个包装的重量');
      for(const [key,max] of [['description',32],['intro',260],['photo',128]]) {
        if(item[key] !== undefined) check(label(item[key],max),'商品说明或文件名无效');
      }
      names.add(item.name.trim());
      if (c.mode !== 'inquiry')
        check(
          Number.isSafeInteger(item.cents) &&
            item.cents > 0 &&
            item.cents <= 1e9,
          '单价请用正整数分'
        );
    }
    check(
      Array.isArray(c.fields) &&
        c.fields.length <= 10 &&
        c.fields.every((f) => label(f, 24)) &&
        new Set(c.fields).size === c.fields.length,
      '请检查需求字段，最多 10 项且不能重名'
    );
    return c;
  }
  function money(fen) {
    return '¥' + Math.floor(fen / 100) + '.' + ('0' + (fen % 100)).slice(-2);
  }
  function price(c, item) {
    return c.mode === 'inquiry'
      ? '按' + item.unit + '询价'
      : money(item.cents) + '/' + item.unit + (c.mode === 'daily' ? '/天' : '');
  }
  function quote(c, order) {
    config(c);
    keys(
      order,
      c.mode === 'daily'
        ? ['quantities', 'answers', 'days']
        : ['quantities', 'answers']
    );
    const days = c.mode === 'daily' ? order.days : 1;
    check(
      Number.isInteger(days) && days >= 1 && days <= 365,
      '租期请输入 1–365 天'
    );
    const qty = order.quantities;
    check(
      Array.isArray(qty) && qty.length === c.items.length,
      '数量列表与项目数不匹配'
    );
    const pending = c.mode === 'inquiry';
    let total = pending ? null : 0;
    const lines = [];
    c.items.forEach((item, i) => {
      const n = qty[i];
      check(
        Number.isInteger(n) && n >= 0 && n <= 999999,
        '数量须为 0–999999 的整数'
      );
      if (!n) return;
      let row = item.name + '  ' + n + item.unit;
      if (!pending) {
        const amount = n * item.cents * days;
        check(Number.isSafeInteger(total + amount), '金额过大，请拆单');
        total += amount;
        row +=
          ' × ' +
          money(item.cents) +
          (c.mode === 'daily' ? ' × ' + days + '天' : '') +
          ' = ' +
          money(amount);
      }
      lines.push(row);
    });
    check(lines.length, '请至少选择一项');
    check(
      Array.isArray(order.answers) && order.answers.length === c.fields.length,
      '需求和字段数不匹配'
    );
    const missing = [];
    const notes = c.fields
      .map((f, i) => {
        const value = order.answers[i];
        check(
          typeof value === 'string' && (value === '' || label(value, 100)),
          '请核对需求内容，每项最多 100 字'
        );
        if (!value && pending) missing.push(f);
        return value ? f + ' · ' + value : '';
      })
      .filter(Boolean);
    const summary = pending
      ? missing.length
        ? '待补充 · ' + missing.join('、')
        : '待人工报价'
      : money(total);
    const text = [
      c.title + (pending ? ' · 需求单' : ' · 预估报价单'),
      ...lines,
      ...notes,
      summary,
      '仅供参考，最终以商家确认为准',
    ].join('\n');
    return { totalCents: total, lines, summary, text, missing };
  }
  return { config, quote, price };
}
if (typeof module !== 'undefined') module.exports = quoteEngine();
