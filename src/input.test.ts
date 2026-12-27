import { describe, it, expect } from 'vitest';
import { z } from 'zod';
import { ADDRESS_COUNTRY_CODES } from '@corpbook/contracts/vocabularies/address-countries';
import {
  parseBoolean,
  parseInteger,
  parseNumber,
  parseList,
  parseKeyValues,
  parseJson,
  buildBody,
  buildPatchBody,
} from './input.js';
import { CliError, EXIT } from './errors.js';
import { issueShareSchema } from './schemas.js';
import { parseSources } from './commands/equity.js';

describe('input parsers', () => {
  it('parses booleans flexibly', () => {
    expect(parseBoolean('true')).toBe(true);
    expect(parseBoolean('no')).toBe(false);
    expect(parseBoolean(undefined)).toBeUndefined();
    expect(() => parseBoolean('maybe')).toThrow(CliError);
  });

  it('parses integers and rejects non-integers', () => {
    expect(parseInteger('12')).toBe(12);
    expect(() => parseInteger('1.5')).toThrow(CliError);
  });

  it('parses numbers including decimals', () => {
    expect(parseNumber('1.25')).toBe(1.25);
    expect(() => parseNumber('abc')).toThrow(CliError);
  });

  it('parses comma lists, trimming empties', () => {
    expect(parseList('CA, US , ,FR')).toEqual(['CA', 'US', 'FR']);
    expect(parseList(undefined)).toBeUndefined();
  });

  it('parses key=value pairs', () => {
    expect(parseKeyValues(['a=1', 'b=two'])).toEqual({ a: '1', b: 'two' });
    expect(() => parseKeyValues(['bad'])).toThrow(CliError);
  });

  it('parses JSON and rejects malformed input', () => {
    expect(parseJson('{"a":1}')).toEqual({ a: 1 });
    expect(() => parseJson('{bad}')).toThrow(CliError);
  });
});

const PERSON_ID = '33333333-3333-4333-8333-333333333333';
const SHARE_CLASS_ID = '44444444-4444-4444-8444-444444444444';

describe('buildBody', () => {
  it('drops undefined fields and validates against the schema', () => {
    const body = buildBody(issueShareSchema, {
      person_id: PERSON_ID,
      share_class_id: SHARE_CLASS_ID,
      num_shares: 100,
      acquired_date: '2026-01-01',
      certificate_number: undefined,
    });
    expect(body).toEqual({
      person_id: PERSON_ID,
      share_class_id: SHARE_CLASS_ID,
      num_shares: 100,
      acquired_date: '2026-01-01',
    });
  });

  it('throws a VALIDATION CliError on bad input', () => {
    const error = (() => {
      try {
        buildBody(issueShareSchema, { person_id: PERSON_ID });
        return null;
      } catch (caught) {
        return caught as CliError;
      }
    })();
    expect(error).toBeInstanceOf(CliError);
    expect(error?.exit_code).toBe(EXIT.VALIDATION);
  });
});

describe('buildBody with a long list of allowed values', () => {
  const countries = z.object({ country: z.enum(ADDRESS_COUNTRY_CODES) });

  it('names the count and a few values, in place of every value', () => {
    const error = (() => {
      try {
        buildBody(countries, { country: 'ZZ' });
        return null;
      } catch (caught) {
        return caught as CliError;
      }
    })();
    expect(error, 'precondition: the body is denied').toBeInstanceOf(CliError);
    expect(error?.message).toBe(
      'Invalid input — country: Invalid option: expected one of 248 values, e.g. "AD", "AE", "AF", "AG", "AI"',
    );
  });

  it('keeps the full list of a short set', () => {
    const error = (() => {
      try {
        buildBody(z.object({ kind: z.enum(['a', 'b']) }), { kind: 'c' });
        return null;
      } catch (caught) {
        return caught as CliError;
      }
    })();
    expect(error?.message).toContain('expected one of "a"|"b"');
  });
});

describe('buildPatchBody', () => {
  const patch = z.object({ city: z.string().optional() }).strict();

  it('denies a patch with no field set, once, and validates otherwise', () => {
    expect(() => buildPatchBody(patch, { city: undefined })).toThrow('Provide at least one field to update.');
    expect(buildPatchBody(patch, { city: 'Victoria' })).toEqual({ city: 'Victoria' });
  });
});

describe('parseSources', () => {
  it('parses sourceId:amount pairs', () => {
    expect(parseSources(['t1:50', 't2:25'])).toEqual([
      { source_transaction_id: 't1', amount: 50 },
      { source_transaction_id: 't2', amount: 25 },
    ]);
  });

  it('throws on malformed source', () => {
    expect(() => parseSources(['t1'])).toThrow();
  });
});
