import { useEffect, useRef, useState } from 'react';
import './SymbolPalette.css';

interface Snippet {
  label: string;
  latex: string;
  offset?: number;
}

interface Group {
  title: string;
  snippets: Snippet[];
}

const GROUPS: Group[] = [
  {
    title: 'Basic',
    snippets: [
      { label: '×', latex: '\\times ' },
      { label: '÷', latex: '\\div ' },
      { label: '±', latex: '\\pm ' },
      { label: '√', latex: '\\sqrt{}', offset: 6 },
      { label: '∞', latex: '\\infty ' },
      { label: '≤', latex: '\\le ' },
      { label: '≥', latex: '\\ge ' },
      { label: '≠', latex: '\\ne ' },
    ],
  },
  {
    title: 'Greek',
    snippets: [
      { label: 'α', latex: '\\alpha ' },
      { label: 'β', latex: '\\beta ' },
      { label: 'γ', latex: '\\gamma ' },
      { label: 'δ', latex: '\\delta ' },
      { label: 'θ', latex: '\\theta ' },
      { label: 'λ', latex: '\\lambda ' },
      { label: 'μ', latex: '\\mu ' },
      { label: 'π', latex: '\\pi ' },
      { label: 'σ', latex: '\\sigma ' },
      { label: 'ω', latex: '\\omega ' },
      { label: 'Δ', latex: '\\Delta ' },
      { label: 'Ω', latex: '\\Omega ' },
    ],
  },
  {
    title: 'Powers',
    snippets: [
      { label: 'x²', latex: '^{2}' },
      { label: 'xⁿ', latex: '^{}', offset: 2 },
      { label: 'x₁', latex: '_{1}' },
      { label: 'xₙ', latex: '_{}', offset: 2 },
      { label: 'a/b', latex: '\\frac{}{}', offset: 6 },
      { label: '∫', latex: '\\int ' },
      { label: '∑', latex: '\\sum ' },
      { label: '∂', latex: '\\partial ' },
      { label: '∇', latex: '\\nabla ' },
    ],
  },
  {
    title: 'Physics',
    snippets: [
      { label: 'm/s²', latex: '\\,\\text{m/s}^2' },
      { label: 'm/s³', latex: '\\,\\text{m/s}^3' },
      { label: 'm²', latex: '\\,\\text{m}^2' },
      { label: 'kg', latex: '\\,\\text{kg}' },
      { label: 'N', latex: '\\,\\text{N}' },
      { label: 'J', latex: '\\,\\text{J}' },
      { label: '°', latex: '^\\circ' },
      { label: '℃', latex: '\\,{}^{\\circ}\\text{C}' },
    ],
  },
];

function insertAtFocusedInput(latex: string, offset?: number) {
  const el = document.activeElement;
  if (!el) return;
  const isTA = el instanceof HTMLTextAreaElement;
  const isIN = el instanceof HTMLInputElement;
  if (!isTA && !isIN) return;

  const input = el as HTMLInputElement | HTMLTextAreaElement;
  const start = input.selectionStart ?? input.value.length;
  const end = input.selectionEnd ?? input.value.length;
  const next = input.value.slice(0, start) + latex + input.value.slice(end);

  const proto = isTA ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
  const setter = Object.getOwnPropertyDescriptor(proto, 'value')?.set;
  setter?.call(input, next);
  input.dispatchEvent(new Event('input', { bubbles: true }));

  const cursor = start + (offset ?? latex.length);
  requestAnimationFrame(() => {
    input.focus();
    input.setSelectionRange(cursor, cursor);
  });
}

export function SymbolPalette() {
  const [open, setOpen] = useState(false);
  const [activeGroup, setActiveGroup] = useState(0);
  const wrapRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    function onDown(e: MouseEvent) {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    }
    function onKey(e: KeyboardEvent) {
      if (e.key === 'Escape') setOpen(false);
    }
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  return (
    <div className="sym-palette-wrap" ref={wrapRef}>
      <button
        type="button"
        className="sym-palette-trigger"
        onMouseDown={(e) => e.preventDefault()}
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        aria-haspopup="menu"
      >
        <span aria-hidden="true">Σ</span>
        <span>Insert symbol</span>
        <span aria-hidden="true">▾</span>
      </button>

      {open && (
        <div className="sym-palette-pop" role="menu">
          <div className="sym-palette-tabs" role="tablist">
            {GROUPS.map((g, i) => (
              <button
                key={g.title}
                type="button"
                role="tab"
                aria-selected={i === activeGroup}
                className={`sym-palette-tab ${
                  i === activeGroup ? 'is-active' : ''
                }`}
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => setActiveGroup(i)}
              >
                {g.title}
              </button>
            ))}
          </div>
          <div className="sym-palette-grid">
            {GROUPS[activeGroup].snippets.map((s) => (
              <button
                key={s.label}
                type="button"
                className="sym-palette__btn"
                title={`Insert ${s.latex.trim()}`}
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => insertAtFocusedInput(s.latex, s.offset)}
              >
                {s.label}
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
