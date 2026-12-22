import {
  defineCollections,
  defineConfig,
  defineDocs,
  frontmatterSchema,
  metaSchema,
} from 'fumadocs-mdx/config';
import { z } from 'zod';

export default defineConfig({
  mdxOptions: {
    // Remote images stay on COS. ImageWrapper supplies responsive dimensions,
    // so deployments must not depend on downloading every image for its size.
    // Keep local static-image imports and the other MDX plugins enabled.
    remarkImageOptions: { external: false },
  },
});

/**
 * https://fumadocs.dev/docs/mdx/collections#schema-1
 */
export const docs = defineDocs({
  dir: 'content/docs',
  docs: {
    schema: frontmatterSchema.extend({
      preview: z.string().optional(),
      index: z.boolean().default(false),
      heading: z.string().optional(),
    }),
  },
  meta: {
    schema: metaSchema.extend({
      description: z.string().optional(),
    }),
  },
});

/**
 * Changelog
 *
 * title is required, but description is optional in frontmatter
 */
export const changelog = defineCollections({
  type: 'doc',
  dir: 'content/changelog',
  schema: frontmatterSchema.extend({
    version: z.string(),
    date: z.string().date(),
    published: z.boolean().default(true),
  }),
});

/**
 * Pages, like privacy policy, terms of service, etc.
 *
 * title is required, but description is optional in frontmatter
 */
export const pages = defineCollections({
  type: 'doc',
  dir: 'content/pages',
  schema: frontmatterSchema.extend({
    date: z.string().date(),
    published: z.boolean().default(true),
  }),
});

/**
 * Blog authors
 *
 * description is optional in frontmatter, but we must add it to the schema
 */
export const author = defineCollections({
  type: 'doc',
  dir: 'content/author',
  schema: z.object({
    name: z.string(),
    avatar: z.string(),
    description: z.string().optional(),
  }),
});

/**
 * Blog posts
 *
 * dtitle is required, but description is optional in frontmatter
 */
export const blog = defineCollections({
  type: 'doc',
  dir: 'content/blog',
  schema: frontmatterSchema.extend({
    image: z.string(),
    images: z.array(z.string()).optional(),
    date: z.string().date(),
    published: z.boolean().default(true),
    author: z.string(),
    column: z
      .enum(['ai-practice', 'solo-company', 'independent-thinking'])
      .optional(),
    premium: z.boolean().default(false), // Premium/paid content flag
    preview: z.string().trim().max(800).optional(), // Public plain-text preview; never derived from the paid body.
    subcategory: z.string().optional(),
    whiteboard_prompt: z.string().optional(), // 安装到本地白板的生成指令
    whiteboard_category: z.string().optional(), // 白板课件分类，如 education
    tool_actions: z.any().optional(), // 文章工具动作：安装、下载、对话
    tools: z.array(z.string()).optional(),
  }),
});
