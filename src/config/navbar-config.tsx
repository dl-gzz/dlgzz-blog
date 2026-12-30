'use client';

import { Routes } from '@/routes';
import type { NestedMenuItem } from '@/types';
import { useTranslations } from 'next-intl';

/**
 * Get navbar config with translations
 *
 * NOTICE: used in client components only
 *
 * @returns The navbar config with translated titles for navigation
 */
export function getNavbarLinks(): NestedMenuItem[] {
  const t = useTranslations('Marketing.navbar');

  return [
    { title: '技能库', href: '/skills', external: false },
    {
      title: t('magazine.title'),
      href: Routes.Magazine,
      external: false,
    },
    {
      title: t('blog.title'),
      href: Routes.Blog,
      external: false,
    },
    {
      title: t('directory'),
      href: Routes.Directory,
      external: false,
    },
    {
      title: t('whiteboard.title'),
      href: Routes.Whiteboard,
      external: false,
    },
    {
      title: t('docs.title'),
      href: Routes.Docs,
      external: false,
    },
    {
      title: t('pages.items.about.title'),
      href: Routes.About,
      external: false,
    },
  ];
}
