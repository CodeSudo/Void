// Original, decorative covers keep the mood grid available without image requests.
export function MoodArt({ id }: { id: string }) {
  let shape;
  switch (id) {
    case 'm1':
      shape = (
        <>
          {Array.from({ length: 12 }, (_, i) => (
            <path
              key={i}
              d="M56 56 48 3h16z"
              transform={'rotate(' + 30 * i + ' 56 56)'}
              fill={i % 2 ? 'var(--c)' : 'currentColor'}
            />
          ))}
          <circle cx="56" cy="56" r="15" fill="#ffde66" />
        </>
      );
      break;
    case 'm2':
      shape = (
        <>
          {[1, 0.74, 0.48, 0.22].map((scale, i) => (
            <path
              key={i}
              transform={'translate(56 56) scale(' + scale + ') translate(-56 -56)'}
              fill={['currentColor', 'var(--c)', '#ffefc4', 'currentColor'][i]}
              d="M56 102 16 61C-15 24 31 -4 56 25 83 -4 127 24 96 61Z"
            />
          ))}
        </>
      );
      break;
    case 'm3':
      shape = (
        <>
          {Array.from({ length: 7 }, (_, i) => (
            <path
              key={i}
              d={'M1 ' + (23 + i * 11) + 'q14 -24 28 0t28 0t28 0t28 0'}
              fill="none"
              stroke={i % 2 ? 'var(--c)' : 'currentColor'}
              strokeWidth="6"
            />
          ))}
        </>
      );
      break;
    case 'm4':
      shape = (
        <>
          {[22, 0].map((x, i) => (
            <path
              key={i}
              transform={'translate(' + x + ' 0)'}
              d="M44 3h37L55 39h27L13 109l19-49H10z"
              fill={i ? 'currentColor' : 'var(--c)'}
            />
          ))}
        </>
      );
      break;
    case 'm5':
      shape = (
        <>
          <circle cx="56" cy="50" r="41" fill="#ffdb74" />
          {[0, 1, 2, 3, 4].map((i) => (
            <path key={i} d={'M1 ' + (57 + i * 10) + 'h110'} stroke="currentColor" strokeWidth={8 - i} />
          ))}
        </>
      );
      break;
    default:
      shape = (
        <>
          <circle cx="56" cy="56" r="53" fill="currentColor" />
          {[28, 35, 42, 49].map((r) => (
            <circle key={r} cx="56" cy="56" r={r} stroke="var(--c)" fill="none" />
          ))}
          <circle cx="56" cy="56" r="21" fill="#fb856c" />
          <circle cx="56" cy="56" r="5" fill="currentColor" />
        </>
      );
  }
  return (
    <svg viewBox="0 0 112 112" aria-hidden="true">
      {shape}
    </svg>
  );
}
