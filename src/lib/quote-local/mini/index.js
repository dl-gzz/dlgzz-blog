const engine = require('../../engine.js');
const c = require('../../catalog.js');
Page({
  data: {
    title: c.title,
    daily: c.mode === 'daily',
    required: c.mode === 'inquiry',
    fields: c.fields,
    answers: c.fields.map(() => ''),
    days: 1,
    rows: c.items.map((item) => ({
      name: item.name,
      price: engine.price(c, item),
    })),
    quantities: c.items.map(() => 0),
    image: '',
    drawing: false,
    canvasHeight: 420,
    ready: false,
    result: {},
    error: '请至少选择一项',
  },
  change(patch) {
    patch.image = '';
    const { quantities, answers, days } = Object.assign({}, this.data, patch);
    const input = { quantities, answers };
    if (this.data.daily) input.days = days;
    try {
      const result = engine.quote(c, input);
      this.setData(
        Object.assign(patch, {
          result,
          error: '',
          ready: !result.missing.length,
        })
      );
    } catch (e) {
      this.setData(
        Object.assign(patch, { result: {}, error: e.message, ready: false })
      );
    }
  },
  adjust(e) {
    const { i, step } = e.currentTarget.dataset;
    const quantities = this.data.quantities.slice();
    quantities[i] = Math.min(999999, Math.max(0, quantities[i] + Number(step)));
    this.change({ quantities });
  },
  quantity(e) {
    const quantities = this.data.quantities.slice();
    quantities[e.currentTarget.dataset.i] = Number(e.detail.value);
    this.change({ quantities });
  },
  duration(e) {
    this.change({ days: Number(e.detail.value) });
  },
  answer(e) {
    const answers = this.data.answers.slice();
    answers[e.currentTarget.dataset.i] = e.detail.value.trim();
    this.change({ answers });
  },
  // Use the same offline canvas flow as the original wholesale mini program.
  drawOrder() {
    if (!this.data.ready || this.data.drawing) return;
    const text = this.data.result.text;
    const lines = [];
    for (const row of text.split('\n')) {
      const chars = Array.from(row);
      for (let i = 0; i < chars.length; i += 22)
        lines.push(chars.slice(i, i + 22).join(''));
    }
    if (lines.length > 70) {
      wx.showToast({ title: '清单较长，请复制完整文字', icon: 'none' });
      return;
    }
    const height = 120 + 40 * lines.length;
    const fail = () => {
      this.setData({ drawing: false });
      wx.showToast({ title: '生成失败，请复制文字', icon: 'none' });
    };
    this.setData({ drawing: true, canvasHeight: height }, () => {
      const ctx = wx.createCanvasContext('quoteCanvas', this);
      ctx.setFillStyle('#ffffff');
      ctx.fillRect(0, 0, 720, height);
      ctx.setFillStyle('#184aca');
      ctx.fillRect(0, 0, 720, 10);
      ctx.setFillStyle('#161616');
      ctx.setFontSize(26);
      lines.forEach((line, i) => ctx.fillText(line, 38, 70 + i * 40));
      ctx.draw(false, () =>
        wx.canvasToTempFilePath(
          {
            canvasId: 'quoteCanvas',
            width: 720,
            height,
            destWidth: 720,
            destHeight: height,
            success: (res) =>
              this.setData({
                drawing: false,
                image: this.data.result.text === text ? res.tempFilePath : '',
              }),
            fail,
          },
          this
        )
      );
    });
  },
  previewOrder() {
    const path = this.data.image;
    if (path) wx.previewImage({ current: path, urls: [path] });
  },
  copyOrder() {
    if (this.data.ready) wx.setClipboardData({ data: this.data.result.text });
  },
});
