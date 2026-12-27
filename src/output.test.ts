import { describe, it, expect } from 'vitest';
import { renderTable, renderKeyValue, emit, makeContext, type ColumnSpec } from './output.js';

describe('renderTable', () => {
  it('aligns columns and renders a header rule', () => {
    const rows = [
      { id: '1', name: 'Acme' },
      { id: '22', name: 'Globex Corporation' },
    ];
    const table = renderTable(rows, [
      { key: 'id', header: 'ID' },
      { key: 'name', header: 'NAME' },
    ]);
    const lines = table.split('\n');
    expect(lines[0]).toContain('ID');
    expect(lines[0]).toContain('NAME');
    expect(lines[1]).toMatch(/^-+ {2}-+$/);
    expect(lines[2]).toContain('Acme');
  });

  it('formats booleans and nulls', () => {
    const table = renderTable([{ a: true, b: null }], [
      { key: 'a', header: 'A' },
      { key: 'b', header: 'B' },
    ]);
    expect(table).toContain('yes');
  });

  it('renders null as a dash, so a null value and a missing column look different', () => {
    const lines = renderTable(
      [{ name: 'Acme', resigned_date: null as string | null, note: undefined as string | undefined }],
      [
        { key: 'name', header: 'NAME' },
        { key: 'resigned_date', header: 'RESIGNED' },
        { key: 'note', header: 'NOTE' },
      ],
    ).split('\n');
    const cells = (lines[2] ?? '').trimEnd().split(/ {2,}/);
    expect(cells, 'precondition: the row printed').toContain('Acme');
    expect(cells[1], 'null prints a dash').toBe('-');
    expect(cells, 'an undefined value prints an empty cell, not a dash').toHaveLength(2);
  });

  it('renders a null key-value as a dash', () => {
    expect(renderKeyValue({ resigned_date: null })).toMatch(/resigned_date {2}-$/);
  });

  it('types a column key as a key of its row', () => {
    type Row = { id: string; name: string | null };
    const columns: ColumnSpec<Row>[] = [
      { key: 'id', header: 'ID' },
      { key: 'name', header: 'NAME' },
      // @ts-expect-error `bogus` is not a key of Row.
      { key: 'bogus', header: 'BOGUS' },
    ];
    expect(columns).toHaveLength(3);
  });

  it('returns a placeholder for empty input', () => {
    expect(renderTable([], [{ key: 'a', header: 'A' }])).toBe('(no rows)');
  });
});

describe('renderKeyValue', () => {
  it('renders aligned key/value pairs', () => {
    const block = renderKeyValue({ id: 'c1', name: 'Acme' });
    expect(block).toContain('id');
    expect(block).toContain('Acme');
  });
});

describe('emit', () => {
  it('emits the data with its meta beside it in json mode', () => {
    const lines: string[] = [];
    const context = makeContext('json', (line) => lines.push(line));
    emit(context, { data: [{ id: 'c1' }], meta: { total: 7, page: 1 } });
    expect(JSON.parse(lines.join('\n'))).toEqual({ data: [{ id: 'c1' }], meta: { total: 7, page: 1 } });
  });

  it('emits an empty meta object in json mode when there is none', () => {
    const lines: string[] = [];
    const context = makeContext('json', (line) => lines.push(line));
    emit(context, { data: { id: 'c1' } });
    expect(JSON.parse(lines.join('\n'))).toEqual({ data: { id: 'c1' }, meta: {} });
  });

  it('renders a table in human mode when columns are given', () => {
    const lines: string[] = [];
    const context = makeContext('human', (line) => lines.push(line));
    emit(context, { data: [{ id: 'c1' }], columns: [{ key: 'id', header: 'ID' }] });
    expect(lines.join('\n')).toContain('ID');
  });

  it('shows a success message for scalar/empty payloads', () => {
    const lines: string[] = [];
    const context = makeContext('human', (line) => lines.push(line));
    emit(context, { data: null, successMessage: 'Done.' });
    expect(lines).toContain('Done.');
  });
});
