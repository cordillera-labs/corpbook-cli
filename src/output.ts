/**
 * Output rendering for the Corpbook CLI.
 *
 * Two modes:
 *   - human  → aligned ASCII tables / key-value blocks (default)
 *   - json   → `{ data, meta }`, pretty-printed (for agents / piping): the
 *              envelope's payload with its `meta` beside it, so a paginated
 *              list reports its total and page with the rows
 *
 * No third-party table dependency — a small, well-tested renderer keeps the
 * dependency surface minimal (only commander + zod ship at runtime).
 */

export type OutputMode = 'human' | 'json';

export interface RenderContext {
  mode: OutputMode;
  /** Sink for normal output; injectable for tests. */
  write: (line: string) => void;
}

export function makeContext(mode: OutputMode, write: (line: string) => void = console.log): RenderContext {
  return { mode, write };
}

/**
 * A column of a table over rows of type `Row`. The key is a key of the row, so a column
 * that names a field the row type does not hold fails to compile.
 */
export interface ColumnSpec<Row> {
  key: keyof Row & string;
  header: string;
}

/**
 * A null value renders `-`, so a null and a missing value look different: an undefined
 * value renders an empty cell.
 */
function formatCell(value: unknown): string {
  if (value === null) return '-';
  if (value === undefined) return '';
  if (typeof value === 'boolean') return value ? 'yes' : 'no';
  if (typeof value === 'object') return JSON.stringify(value);
  return String(value);
}

function displayWidth(text: string): number {
  // Tables hold plain ASCII data; length is an adequate width proxy.
  return text.length;
}

/** Render an array of objects as an aligned table over the given columns. */
export function renderTable<Row extends object>(
  rows: readonly Row[],
  columns: readonly ColumnSpec<Row>[],
): string {
  if (rows.length === 0) return '(no rows)';
  const headers = columns.map((column) => column.header);
  const matrix = rows.map((row) => columns.map((column) => formatCell(row[column.key])));

  const widths = columns.map((_, columnIndex) => {
    const headerWidth = displayWidth(headers[columnIndex] ?? '');
    const cellWidth = Math.max(
      0,
      ...matrix.map((cells) => displayWidth(cells[columnIndex] ?? '')),
    );
    return Math.max(headerWidth, cellWidth);
  });

  const pad = (text: string, width: number): string => text + ' '.repeat(Math.max(0, width - displayWidth(text)));

  const lines: string[] = [];
  lines.push(headers.map((header, index) => pad(header, widths[index] ?? 0)).join('  '));
  lines.push(widths.map((width) => '-'.repeat(width)).join('  '));
  for (const cells of matrix) {
    lines.push(cells.map((cell, index) => pad(cell, widths[index] ?? 0)).join('  '));
  }
  return lines.join('\n');
}

/** Render a single object as an aligned key: value block. */
export function renderKeyValue(record: Record<string, unknown>): string {
  const keys = Object.keys(record);
  if (keys.length === 0) return '(empty)';
  const labelWidth = Math.max(...keys.map((key) => key.length));
  return keys
    .map((key) => `${key.padEnd(labelWidth)}  ${formatCell(record[key])}`)
    .join('\n');
}

export function renderJson(value: unknown): string {
  return JSON.stringify(value, null, 2);
}

export interface OutputShape<Row extends object = Record<string, unknown>> {
  /** The data payload (already unwrapped from the envelope). */
  data: unknown;
  /** Optional meta block (pagination etc.) to surface in human mode. */
  meta?: Record<string, unknown> | null;
  /** Columns for table rendering when `data` is an array of objects. */
  columns?: readonly ColumnSpec<Row>[];
  /** A short success line for scalar/empty payloads in human mode. */
  successMessage?: string;
}

/**
 * Emit a result. In json mode prints `{ data, meta }`, with an empty `meta`
 * when the response carried none; in human mode picks a
 * table (arrays), key-value block (objects) or a plain message (scalars).
 */
export function emit<Row extends object = Record<string, unknown>>(context: RenderContext, shape: OutputShape<Row>): void {
  if (context.mode === 'json') {
    context.write(renderJson({ data: shape.data, meta: shape.meta ?? {} }));
    return;
  }

  const { data } = shape;

  if (Array.isArray(data)) {
    if (data.length === 0) {
      context.write(shape.successMessage ?? '(no results)');
    } else if (shape.columns && typeof data[0] === 'object' && data[0] !== null) {
      context.write(renderTable(data as Row[], shape.columns));
    } else {
      context.write(data.map((entry) => formatCell(entry)).join('\n'));
    }
    if (shape.meta && Object.keys(shape.meta).length > 0) {
      context.write('');
      context.write(renderKeyValue(shape.meta));
    }
    return;
  }

  if (data !== null && typeof data === 'object') {
    context.write(renderKeyValue(data as Record<string, unknown>));
    return;
  }

  context.write(shape.successMessage ?? formatCell(data));
}
