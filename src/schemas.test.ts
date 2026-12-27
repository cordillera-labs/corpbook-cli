import { describe, expect, it } from 'vitest';
import type { z } from 'zod';
import * as contractPeople from '@corpbook/contracts/people';
import {
  PERSON_EMAIL_MAX_LENGTH,
  PERSON_FULL_NAME_MAX_LENGTH,
  RESERVED_PICKER_PERSON_PREFIX,
  personEmailSchema,
  personFullNameSchema,
  addDirectorSchema,
  createShareholderSchema,
  jurisdictionCodeSchema,
  officerNewSchema,
  personUpdateSchema,
} from './schemas';

const ADDRESS_ID = '11111111-1111-4111-8111-111111111111';

describe('the person rules are the contract rules', () => {
  it('re-exports the constants and the schemas of @corpbook/contracts/people, not copies', () => {
    expect([PERSON_FULL_NAME_MAX_LENGTH, PERSON_EMAIL_MAX_LENGTH, RESERVED_PICKER_PERSON_PREFIX]).toEqual([
      contractPeople.PERSON_FULL_NAME_MAX_LENGTH,
      contractPeople.PERSON_EMAIL_MAX_LENGTH,
      contractPeople.RESERVED_PICKER_PERSON_PREFIX,
    ]);
    expect(personFullNameSchema).toBe(contractPeople.personFullNameSchema);
    expect(personEmailSchema).toBe(contractPeople.personEmailSchema);
  });
});

/** Each CLI schema that sends a person's name, with a valid body around the person fields. */
const PERSON_WRITERS: { name: string; schema: z.ZodType; body: (personFields: Record<string, unknown>) => Record<string, unknown> }[] = [
  {
    name: 'addDirectorSchema',
    schema: addDirectorSchema,
    body: (personFields) => ({
      mode: 'new',
      full_name: 'Jane Doe',
      mailing_address_id: ADDRESS_ID,
      delivery_address_id: ADDRESS_ID,
      appointed_date: '2026-01-01',
      ...personFields,
    }),
  },
  {
    name: 'officerNewSchema',
    schema: officerNewSchema,
    body: (personFields) => ({
      mode: 'new',
      full_name: 'Jane Doe',
      mailing_address_id: ADDRESS_ID,
      delivery_address_id: ADDRESS_ID,
      title: 'president',
      appointed_date: '2026-01-01',
      ...personFields,
    }),
  },
  {
    name: 'createShareholderSchema',
    schema: createShareholderSchema,
    body: (personFields) => ({
      full_name: 'Jane Doe',
      mailing_address_id: ADDRESS_ID,
      delivery_address_id: ADDRESS_ID,
      ...personFields,
    }),
  },
  {
    name: 'personUpdateSchema',
    schema: personUpdateSchema,
    body: (personFields) => ({ full_name: 'Jane Doe', ...personFields }),
  },
];

function emailOfLength(length: number): string {
  const domain = '@example.com';
  return `${'e'.repeat(length - domain.length)}${domain}`;
}

describe.each(PERSON_WRITERS)('$name applies the server person rules', ({ schema, body }) => {
  it('precondition: the base body parses', () => {
    expect(schema.safeParse(body({})).success).toBe(true);
  });

  it('trims the name and the email', () => {
    const result = schema.safeParse(body({ full_name: '  Jane Doe\t', email: ' jane@example.com ' }));
    expect(result.data).toMatchObject({ full_name: 'Jane Doe', email: 'jane@example.com' });
  });

  it.each(['', '   ', '\t'])('denies the blank name %j', (fullName) => {
    expect(schema.safeParse(body({ full_name: fullName })).success).toBe(false);
  });

  it('denies the reserved picker prefix', () => {
    expect(schema.safeParse(body({ full_name: ` ${RESERVED_PICKER_PERSON_PREFIX}abc` })).success).toBe(false);
  });

  it('bounds the name and the email', () => {
    expect(schema.safeParse(body({ full_name: 'n'.repeat(PERSON_FULL_NAME_MAX_LENGTH) })).success).toBe(true);
    expect(schema.safeParse(body({ full_name: 'n'.repeat(PERSON_FULL_NAME_MAX_LENGTH + 1) })).success).toBe(false);
    expect(schema.safeParse(body({ email: emailOfLength(PERSON_EMAIL_MAX_LENGTH) })).success).toBe(true);
    expect(schema.safeParse(body({ email: emailOfLength(PERSON_EMAIL_MAX_LENGTH + 1) })).success).toBe(false);
  });
});

describe('jurisdictionCodeSchema', () => {
  it('admits the jurisdiction codes the reference route serves', () => {
    for (const code of ['BCBCA', 'OBCA', 'CBCA', 'generic']) {
      expect(jurisdictionCodeSchema.safeParse(code).success, `${code} is a jurisdiction code`).toBe(true);
    }
  });

  it('denies a code that would leave its path segment', () => {
    for (const code of ['', '../companies', 'BCBCA/../x', 'BCBCA?x=1', 'BCBCA#x', '%2e%2e', 'B C', '.', 'x'.repeat(33)]) {
      expect(jurisdictionCodeSchema.safeParse(code).success, `${code} leaves the path segment`).toBe(false);
    }
  });
});
