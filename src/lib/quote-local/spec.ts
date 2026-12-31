export const version = '3.0.0';
export const quoteCode = 'D001';
export const quoteTitle = '独立工作者·报价小程序';
export const quoteTask = `独立工作者·报价小程序（${quoteCode}）。只下载时调用 onework_local_skill（operation=D001） 的 download 保存 ZIP 后停止。安装时先用 install 显示名称并等用户确认。仅在明确要求定制时按我的行业生成可导入微信开发者工具的本地项目、离线预览和试算清单。先查本地 onework-quote。简单换商品使用配置，改业务先读脱敏源码与说明，复制工程后修改并重建预览。缺少技能时先询问是否安装。需要商户名称、单价和单位、需求字段及计价方式（按数量、按天或只询价）。没有资料就用示例试算，标注示例价格。原版样单为开心果 3 箱（每箱 168 元）、腰果 5 箱（每箱 126.50 元）、葡萄干 4 袋（每袋 35 元），合计 1276.50 元。核对金额后交付。不要上传价格表，不接入真实后台，不发布。`;
export const instructions = [
  '只安装已确认的独立工作者·报价小程序技能。若本机已安装且能使用，报告已有版本并停止，不覆盖用户文件。',
  '需要 Node.js 18+ 与本机写入和运行权限。将 url 保存到新临时目录 quote.mjs，核对 SHA-256 与 sha256 完全一致后才可执行。不展示签名地址。',
  '执行 node quote.mjs skill "<技能父目录>"。仅 WorkBuddy 使用 ~/.workbuddy/skills。Codex 和其他客户端须核实各自技能目录，无法确认时停止。核验 SKILL.md、quote.mjs、examples.json、source/ 与文档。不要创建业务项目、修改源码或打开预览。',
  '仅核实安装成功后告知「已帮你安装『独立工作者·报价小程序』技能（onework-quote）。下次说『用报价小程序调整商品和价格』即可。」',
].join('\n');
