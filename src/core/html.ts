/**
 * Minimal HTML templating: an `html` tagged template that escapes every
 * interpolated value unless it is wrapped in `raw()` or produced by `html`.
 * Arrays are joined, `null`/`undefined`/`false` render as nothing.
 */
export class Raw {
  constructor(public readonly html: string) {}
  toString(): string {
    return this.html;
  }
}

export function raw(s: string): Raw {
  return new Raw(s);
}

const ESCAPES: Record<string, string> = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;',
};

export function escapeHtml(value: unknown): string {
  return String(value).replace(/[&<>"']/g, (ch) => ESCAPES[ch] ?? ch);
}

function render(value: unknown): string {
  if (value === null || value === undefined || value === false) return '';
  if (value instanceof Raw) return value.html;
  if (Array.isArray(value)) return value.map(render).join('');
  return escapeHtml(value);
}

export function html(strings: TemplateStringsArray, ...values: unknown[]): Raw {
  let out = '';
  for (let i = 0; i < strings.length; i++) {
    out += strings[i];
    if (i < values.length) out += render(values[i]);
  }
  return new Raw(out);
}

/** JSON for embedding inside an attribute or a Datastar expression (already escaped). */
export function jsonAttr(value: unknown): Raw {
  return raw(escapeHtml(JSON.stringify(value)));
}

/** A JS string literal (single quoted) safe to embed inside a Datastar expression attribute. */
export function jsString(value: string): Raw {
  return raw(escapeHtml(`'${value.replace(/\\/g, '\\\\').replace(/'/g, "\\'").replace(/\n/g, '\\n')}'`));
}
