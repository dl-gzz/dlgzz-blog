/** Only public, published bodies belong in an index available without membership.
 * Omitted flags have the same defaults as the MDX frontmatter schema. */
export function isPublicBlogBody(data: {
  premium?: unknown;
  published?: unknown;
}) {
  return (
    (data.premium === undefined || data.premium === false) &&
    (data.published === undefined || data.published === true)
  );
}

/** Use the exact locale-specific embedding id, not just the shared article slug. */
export function publicBlogEmbeddingIds(
  posts: {
    data: { _file: { path: string }; premium?: boolean; published?: boolean };
  }[]
) {
  return posts
    .filter(({ data }) => isPublicBlogBody(data))
    .map(({ data }) => data._file.path.replace(/\.mdx?$/, ''));
}
