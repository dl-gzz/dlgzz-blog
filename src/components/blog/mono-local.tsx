import {
  coursewareWhiteboardHref,
  getCourseware,
} from '@/components/own-whiteboard/core/courseware';
import { renderWorkerMono } from '@/lib/worker-mono';

export function MonoLocal({ sample }: { sample: string }) {
  const tool = getCourseware('mono-local');
  return (
    <div className="not-prose my-8">
      <div className="mx-auto max-w-[510px] bg-white px-6 py-9 sm:px-10">
        <div
          aria-hidden="true"
          className="mb-8 flex items-center justify-between text-xs tracking-widest text-neutral-500"
        >
          <span>独立工作者</span>
          <span className="flex gap-1">
            {['#161616', '#353535', '#CCCCCC', '#FFFFFF'].map((color) => (
              <span
                key={color}
                className="size-4 border border-black/10"
                style={{ backgroundColor: color }}
              />
            ))}
          </span>
        </div>
        <div
          dangerouslySetInnerHTML={{
            __html: renderWorkerMono(sample.split('\n'), {}),
          }}
        />
      </div>
      <div className="mt-8 text-center">
        <a
          href={tool ? coursewareWhiteboardHref(tool) : undefined}
          target="_blank"
          rel="noopener"
          className="inline-flex rounded-full bg-neutral-900 px-5 py-2 text-sm text-white hover:bg-neutral-700"
        >
          在白板中排版 ↗
        </a>
      </div>
    </div>
  );
}
