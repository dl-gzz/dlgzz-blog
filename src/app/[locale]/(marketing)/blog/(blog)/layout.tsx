import type { PropsWithChildren } from 'react';
export default function BlogListLayout({children}:PropsWithChildren){
 return <div className="mx-auto max-w-6xl px-5 pt-9 pb-20 sm:px-8 sm:pt-14">{children}</div>
}
