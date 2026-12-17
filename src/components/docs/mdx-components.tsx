import { CoursewareLaunch } from '@/components/blog/courseware-launch';
import { ImageWrapper } from '@/components/docs/image-wrapper';
import { Wrapper } from '@/components/docs/wrapper';
import { YoutubeVideo } from '@/components/docs/youtube-video';
import { FileDownload, FileDownloads } from '@/components/blog/file-download';
import { Accordion, Accordions } from 'fumadocs-ui/components/accordion';
import { Callout } from 'fumadocs-ui/components/callout';
import { Card, Cards } from 'fumadocs-ui/components/card';
import { File, Files, Folder } from 'fumadocs-ui/components/files';
import { Step, Steps } from 'fumadocs-ui/components/steps';
import { Tab, Tabs } from 'fumadocs-ui/components/tabs';
import { TypeTable } from 'fumadocs-ui/components/type-table';
import defaultMdxComponents from 'fumadocs-ui/mdx';
import * as LucideIcons from 'lucide-react';
import type { MDXComponents } from 'mdx/types';
import type { ComponentProps, FC } from 'react';

/**
 * Enhanced MDX Content component that includes commonly used MDX components
 * It can be used for blog posts, documentation, and custom pages
 */
import { QuoteDownload } from '@/components/blog/quote-download';
import { MonoLocal } from '@/components/blog/mono-local';
export function getMDXComponents(components?: MDXComponents): MDXComponents {
  // Start with default components
  const baseComponents: Record<string, any> = {
    ...defaultMdxComponents,
    ...LucideIcons,
    // ...((await import('lucide-react')) as unknown as MDXComponents),
    YoutubeVideo,
    Tabs,
    Tab,
    TypeTable,
    Accordion,
    Accordions,
    Card,
    Cards,
    Steps,
    Step,
    Wrapper,
    File,
    Folder,
    Files,
    FileDownload,
    FileDownloads,
    CoursewareLaunch,
    blockquote: Callout as unknown as FC<ComponentProps<'blockquote'>>,
    img: ImageWrapper,
  };

  return {
    QuoteDownload,
    MonoLocal,
    ...baseComponents,
    ...components,
  };
}
