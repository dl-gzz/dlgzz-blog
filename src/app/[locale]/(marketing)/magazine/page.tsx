import { MagazineBoard } from '@/components/magazine/magazine-board';
import type { Metadata } from 'next';

export const metadata: Metadata = {
  title: 'AI 刊',
  description: '独立工作者的 AI 买手杂志，纯白画板陈列，点击翻阅。',
};

export default function MagazinePage() {
  return <MagazineBoard />;
}
