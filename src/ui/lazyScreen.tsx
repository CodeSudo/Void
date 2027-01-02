import { lazy, Suspense, useState, type ComponentType } from 'react';

// Keep loading and failed imports inside the active page so transport controls
// remain usable. React.lazy caches failures, so retry with a fresh loader.
export function lazyScreen<P extends object>(load: () => Promise<ComponentType<P>>) {
  type ScreenProps = { data: P; retry(): void };
  function create() {
    return lazy(async () => {
      try {
        const Page = await load();
        return { default: ({ data }: ScreenProps) => <Page {...data} /> };
      } catch {
        return {
          default: ({ retry }: ScreenProps) => (
            <div className="empty" role="alert">
              <p>Couldn’t load this screen. Check your connection and try again.</p>
              <button className="btn" onClick={retry}>
                Try again
              </button>
            </div>
          ),
        };
      }
    });
  }
  let cached = create();
  return function Screen(props: P) {
    const [Page, setPage] = useState(() => cached);
    function retry() {
      cached = create();
      setPage(() => cached);
    }
    return (
      <Suspense
        fallback={
          <p className="empty" role="status" aria-busy="true">
            Loading…
          </p>
        }
      >
        <Page data={props} retry={retry} />
      </Suspense>
    );
  };
}
