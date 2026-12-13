export function isWechatPlaceholder(email: string) {
  return email.endsWith('@wechat.invalid');
}

// A WeChat-only login has no deliverable address. Do not show internal placeholders.
export function loginLabel(email: string) {
  return isWechatPlaceholder(email) ? '公众号微信登录' : email;
}
