import katex from 'katex';

interface MathTextProps {
  text: string;
  className?: string;
}

const MATH_RE = /(\$\$[\s\S]+?\$\$|\$[^$\n]+\$)/g;

export function MathText({ text, className }: MathTextProps) {
  if (!text) return null;
  const parts = text.split(MATH_RE);
  return (
    <span className={className}>
      {parts.map((part, i) => {
        if (part.startsWith('$$') && part.endsWith('$$') && part.length >= 4) {
          const latex = part.slice(2, -2);
          return (
            <span
              key={i}
              className="math-display"
              dangerouslySetInnerHTML={{
                __html: katex.renderToString(latex, {
                  displayMode: true,
                  throwOnError: false,
                  strict: false,
                }),
              }}
            />
          );
        }
        if (part.startsWith('$') && part.endsWith('$') && part.length >= 2) {
          const latex = part.slice(1, -1);
          return (
            <span
              key={i}
              dangerouslySetInnerHTML={{
                __html: katex.renderToString(latex, {
                  displayMode: false,
                  throwOnError: false,
                  strict: false,
                }),
              }}
            />
          );
        }
        return <span key={i}>{part}</span>;
      })}
    </span>
  );
}
