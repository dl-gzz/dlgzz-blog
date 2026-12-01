import assert from 'node:assert/strict';
import test from 'node:test';
import {
  isPublicBlogBody,
  publicBlogEmbeddingIds,
} from '../src/lib/public-blog-index';

test('the public search index uses only published free blog bodies', () => {
  assert.equal(isPublicBlogBody({}), true);
  assert.equal(isPublicBlogBody({ published: true, premium: false }), true);
  for (const data of [
    { premium: true },
    { published: false },
    { premium: 'true' },
    { published: null },
  ])
    assert.equal(isPublicBlogBody(data), false);
});

test('old, retired and paid locale-specific embedding IDs cannot be selected', () => {
  const available = publicBlogEmbeddingIds([
    {
      data: { _file: { path: 'guide.zh.mdx' }, premium: true, published: true },
    },
    {
      data: {
        _file: { path: 'guide.en.mdx' },
        premium: false,
        published: true,
      },
    },
    { data: { _file: { path: 'draft.zh.mdx' }, published: false } },
    { data: { _file: { path: 'free.zh.mdx' }, premium: false } },
  ]);
  assert.deepEqual(available, ['guide.en', 'free.zh']);
});
