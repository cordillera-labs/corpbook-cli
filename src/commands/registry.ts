/**
 * The individuals section of People (`people individuals`, with its `addresses`
 * group) and the member register (`people members`, with its `classes` group).
 */

import { Command } from 'commander';
import { action, COMPANY_OPTION_FLAGS, requireCompany } from '../context.js';
import { CliError, EXIT } from '../errors.js';
import { emit, type ColumnSpec } from '../output.js';
import type { RowOf } from '../row-types.js';
import { COMPANY_ADDRESS_PURPOSES } from '@corpbook/contracts/address';
import { buildBody, buildPatchBody, parseBoolean, parseInteger, parseList } from '../input.js';
import {
  addressCreateSchema,
  addressUpdateSchema,
  companyAddressAssignmentsSchema,
  memberCreateSchema,
  memberUpdateSchema,
  membershipClassCreateSchema,
  membershipClassUpdateSchema,
  personAddressAssignmentsSchema,
  personUpdateSchema,
} from '../schemas.js';
import { READ_CONTRACTS } from '@corpbook/contracts/read-routes';
import { WRITE_CONTRACTS } from '@corpbook/contracts/write-routes';

const ADDRESS_COLUMNS: ColumnSpec<RowOf<typeof READ_CONTRACTS.addressList>>[] = [
  { key: 'id', header: 'ID' },
  { key: 'label', header: 'LABEL' },
  { key: 'line1', header: 'LINE 1' },
  { key: 'city', header: 'CITY' },
  { key: 'province', header: 'PROV' },
  { key: 'postal_code', header: 'POSTAL' },
];

const PERSON_COLUMNS: ColumnSpec<RowOf<typeof READ_CONTRACTS.personList>>[] = [
  { key: 'id', header: 'ID' },
  { key: 'full_name', header: 'NAME' },
  { key: 'email', header: 'EMAIL' },
];

type MemberSource = RowOf<typeof READ_CONTRACTS.memberList>;

/** A member-register entry as `people members list` prints it. */
interface MemberRow {
  id: string;
  full_name: string | null;
  admission_date: string;
  cessation_date: string | null;
}

function flattenMember(member: MemberSource): MemberRow {
  return {
    id: member.id,
    full_name: member.person?.full_name ?? null,
    admission_date: member.admission_date,
    cessation_date: member.cessation_date,
  };
}

const MEMBER_COLUMNS: ColumnSpec<MemberRow>[] = [
  { key: 'id', header: 'ID' },
  { key: 'full_name', header: 'NAME' },
  { key: 'admission_date', header: 'ADMITTED' },
  { key: 'cessation_date', header: 'CEASED' },
];

const MEMBERSHIP_CLASS_COLUMNS: ColumnSpec<RowOf<typeof READ_CONTRACTS.membershipClassList>>[] = [
  { key: 'id', header: 'ID' },
  { key: 'name', header: 'NAME' },
  { key: 'voting_rights', header: 'VOTING' },
  { key: 'is_active', header: 'ACTIVE' },
  { key: 'member_count', header: 'MEMBERS' },
];

/** The help text of the class name option of the member commands: the name must match a class the company defines. */
const MEMBERSHIP_CLASS_NAME_HELP =
  'Class name; must match an active class of the company (case and surrounding space ignored). See `people members classes list`';

/** `corpbook people individuals addresses`: a group of the `people individuals` section, which holds the company option. */
export function registerAddresses(individuals: Command): void {
  const addresses = individuals
    .command('addresses')
    .description('Manage the company address pool');

  addresses
    .command('list')
    .description('List addresses')
    .action(
      action(async ({ client, output }, command) => {
        const company = requireCompany(command);
        const result = await client.call(READ_CONTRACTS.addressList, { id: company });
        emit(output, { data: result.data, columns: ADDRESS_COLUMNS, meta: result.meta });
      }),
    );

  addresses
    .command('create')
    .description('Create an address (the server checks the province and postal code against the country)')
    .requiredOption('--line1 <line1>')
    .requiredOption('--city <city>')
    .requiredOption('--province <province>')
    .requiredOption('--postal-code <postal>')
    .option('--country <code>', 'ISO 3166 alpha-2 country code (default: CA)')
    .option('--line2 <line2>')
    .option('--label <label>')
    .action(
      action(async ({ client, output }, command) => {
        const company = requireCompany(command);
        const options = command.opts();
        const body = buildBody(addressCreateSchema, {
          line1: options.line1,
          line2: options.line2,
          city: options.city,
          province: options.province,
          postal_code: options.postalCode,
          country: options.country,
          label: options.label,
        });
        const result = await client.call(WRITE_CONTRACTS.addressCreate, { id: company }, { body });
        emit(output, { data: result.data, successMessage: 'Address created.', meta: result.meta });
      }),
    );

  addresses
    .command('update <addressId>')
    .description(
      'Edit an address everywhere it is used. An address can be shared by several people and the company office, ' +
        "so this moves all of them. To change one person's address, create an address and use " +
        '`people individuals addresses assign`',
    )
    .option('--line1 <line1>')
    .option('--line2 <line2>')
    .option('--city <city>')
    .option('--province <province>')
    .option('--postal-code <postal>')
    .option('--country <code>')
    .option('--label <label>')
    .action(
      action(async ({ client, output }, command) => {
        const company = requireCompany(command);
        const [addressId] = command.args;
        const options = command.opts();
        const body = buildPatchBody(addressUpdateSchema, {
          line1: options.line1,
          line2: options.line2,
          city: options.city,
          province: options.province,
          postal_code: options.postalCode,
          country: options.country,
          label: options.label,
        });
        const result = await client.call(WRITE_CONTRACTS.addressUpdate, { id: company, addressId }, { body });
        emit(output, { data: result.data, successMessage: 'Address updated.', meta: result.meta });
      }),
    );

  addresses
    .command('assign <personId>')
    .description(
      'Point one person at a different mailing or delivery address; the address itself and anyone else using it are unchanged',
    )
    .option('--mailing-address <id>', 'Mailing address ID')
    .option('--delivery-address <id>', 'Delivery address ID')
    .action(
      action(async ({ client, output }, command) => {
        const company = requireCompany(command);
        const [personId] = command.args;
        const options = command.opts();
        const assignments = [
          { purpose: 'mailing', address_id: options.mailingAddress },
          { purpose: 'delivery', address_id: options.deliveryAddress },
        ].filter((assignment) => assignment.address_id !== undefined);
        if (assignments.length === 0) {
          throw new CliError(
            'Invalid input — (root): Give --mailing-address, --delivery-address, or both.',
            EXIT.VALIDATION,
            'VALIDATION_ERROR',
          );
        }
        const body = buildBody(personAddressAssignmentsSchema, assignments);
        const result = await client.call(WRITE_CONTRACTS.personAddressAssignments, { id: company, personId },
          { body },
        );
        emit(output, { data: result.data, successMessage: 'Address assignments updated.', meta: result.meta });
      }),
    );

  addresses
    .command('assign-office')
    .description(
      'Assign an address to the company office purposes (registered/records office) — satisfies the reg-office setup step',
    )
    .requiredOption('--address <id>', 'Address ID to assign to the office purposes')
    .option(
      '--purposes <list>',
      `Comma-separated purposes: ${COMPANY_ADDRESS_PURPOSES.join(', ')} (default: all four)`,
    )
    .action(
      action(async ({ client, output }, command) => {
        const company = requireCompany(command);
        const options = command.opts();
        const listed = parseList(options.purposes);
        const purposes = listed && listed.length > 0 ? listed : [...COMPANY_ADDRESS_PURPOSES];
        const body = buildBody(
          companyAddressAssignmentsSchema,
          purposes.map((purpose) => ({ purpose, address_id: options.address })),
        );
        const result = await client.call(WRITE_CONTRACTS.companyAddressAssignments, { id: company }, { body });
        emit(output, { data: result.data, successMessage: 'Office addresses assigned.', meta: result.meta });
      }),
    );
}

/** `corpbook people individuals`: registered under the `people` domain. Returns the group. */
export function registerIndividuals(people: Command): Command {
  const individuals = people
    .command('individuals')
    .description('Browse and update the shared person registry')
    .option(COMPANY_OPTION_FLAGS, 'Company ID');

  individuals
    .command('list')
    .description('List or search people (paginated, 50 per page by default)')
    .option('--query <text>', 'Free-text search (returns up to 10, not paginated)')
    .option('--include-roles', 'Include director/officer/shareholder status')
    .option('--page <n>', 'Page number, from 1')
    .option('--per-page <n>', 'Rows per page, 1-100')
    .action(
      action(async ({ client, output }, command) => {
        const company = requireCompany(command);
        const options = command.opts();
        const result = await client.call(READ_CONTRACTS.personList, { id: company }, {
          query: {
            q: options.query,
            include_roles: options.includeRoles ? 'true' : undefined,
            page: parseInteger(options.page),
            per_page: parseInteger(options.perPage),
          },
        });
        emit(output, { data: result.data, columns: PERSON_COLUMNS, meta: result.meta });
      }),
    );

  individuals
    .command('show <personId>')
    .description('Show a person with roles and address assignments')
    .action(
      action(async ({ client, output }, command) => {
        const company = requireCompany(command);
        const [personId] = command.args;
        const result = await client.call(READ_CONTRACTS.personGet, { id: company, personId });
        emit(output, { data: result.data, meta: result.meta });
      }),
    );

  individuals
    .command('update <personId>')
    .description(
      'Update a person: name, email, and residency facts. --citizen-or-pr true needs Canada in --citizenships; ' +
        'false needs at least one other citizenship.',
    )
    .option('--name <name>', 'Full legal name')
    .option('--email <email>')
    .option('--canadian-resident <bool>', 'true/false')
    .option('--citizen-or-pr <bool>', 'true/false')
    .option('--citizenships <list>', 'Comma-separated citizenships')
    .action(
      action(async ({ client, output }, command) => {
        const company = requireCompany(command);
        const [personId] = command.args;
        const options = command.opts();
        const body = buildPatchBody(personUpdateSchema, {
          full_name: options.name,
          email: options.email,
          canadian_resident: parseBoolean(options.canadianResident),
          is_canadian_citizen_or_pr: parseBoolean(options.citizenOrPr),
          citizenships: parseList(options.citizenships),
        });
        const result = await client.call(WRITE_CONTRACTS.personUpdate, { id: company, personId }, { body });
        emit(output, { data: result.data, successMessage: 'Person updated.', meta: result.meta });
      }),
    );

  return individuals;
}

/** `corpbook people members`: registered under the `people` domain. */
export function registerMembers(people: Command): void {
  const members = people
    .command('members')
    .description('Member register (member-based / non-share-capital entities)')
    .option(COMPANY_OPTION_FLAGS, 'Company ID');

  members
    .command('list')
    .description('List member-register entries')
    .option('--all', 'Include ceased memberships')
    .action(
      action(async ({ client, output, mode }, command) => {
        const company = requireCompany(command);
        const result = await client.call(READ_CONTRACTS.memberList, { id: company }, {
          query: { active_only: command.opts().all ? 'false' : undefined },
        });
        emit(output, {
          data: mode === 'json' ? result.data : result.data.map(flattenMember),
          columns: MEMBER_COLUMNS,
          meta: result.meta,
        });
      }),
    );

  members
    .command('add')
    .description('Admit a member')
    .requiredOption('--person <personId>')
    .requiredOption('--admission-date <date>', 'ISO date YYYY-MM-DD')
    .option('--class-id <id>', 'Membership class ID (from `people members classes list`)')
    .option('--membership-class <name>', MEMBERSHIP_CLASS_NAME_HELP)
    .option('--notes <text>')
    .action(
      action(async ({ client, output }, command) => {
        const company = requireCompany(command);
        const options = command.opts();
        const body = buildBody(memberCreateSchema, {
          person_id: options.person,
          admission_date: options.admissionDate,
          membership_class_id: options.classId,
          membership_class: options.membershipClass,
          notes: options.notes,
        });
        const result = await client.call(WRITE_CONTRACTS.memberCreate, { id: company }, { body });
        emit(output, { data: result.data, successMessage: 'Member admitted.', meta: result.meta });
      }),
    );

  members
    .command('cease <entryId>')
    .description('Record cessation / update a member-register entry')
    .option('--class-id <id>', 'Membership class ID (from `people members classes list`)')
    .option('--membership-class <name>', MEMBERSHIP_CLASS_NAME_HELP)
    .option('--cessation-date <date>', 'ISO date YYYY-MM-DD')
    .option('--cessation-reason <reason>')
    .option('--notes <text>')
    .action(
      action(async ({ client, output }, command) => {
        const company = requireCompany(command);
        const [entryId] = command.args;
        const options = command.opts();
        const body = buildPatchBody(memberUpdateSchema, {
          membership_class_id: options.classId,
          membership_class: options.membershipClass,
          cessation_date: options.cessationDate,
          cessation_reason: options.cessationReason,
          notes: options.notes,
        });
        const result = await client.call(WRITE_CONTRACTS.memberUpdate, { id: company, entryId }, { body });
        emit(output, { data: result.data, successMessage: 'Member entry updated.', meta: result.meta });
      }),
    );

  registerMembershipClasses(members);
}

/** `corpbook people members classes`: a group of the member register, which holds the company option. */
function registerMembershipClasses(members: Command): void {
  const classes = members
    .command('classes')
    .description('Manage the membership classes the company defines (no delete: retire with --active false)');

  classes
    .command('list')
    .description('List membership classes with their active member counts')
    .action(
      action(async ({ client, output }, command) => {
        const company = requireCompany(command);
        const result = await client.call(READ_CONTRACTS.membershipClassList, { id: company });
        emit(output, { data: result.data, columns: MEMBERSHIP_CLASS_COLUMNS, meta: result.meta });
      }),
    );

  classes
    .command('add')
    .description('Define a membership class')
    .requiredOption('--name <name>', 'Class name, unique in the company without regard to case')
    .option('--description <text>', 'Rights or conditions the bylaws attach to the class')
    .option('--voting <bool>', 'Voting rights true/false (default true)')
    .action(
      action(async ({ client, output }, command) => {
        const company = requireCompany(command);
        const options = command.opts();
        const body = buildBody(membershipClassCreateSchema, {
          name: options.name,
          description: options.description,
          voting_rights: parseBoolean(options.voting),
        });
        const result = await client.call(WRITE_CONTRACTS.membershipClassCreate, { id: company }, { body });
        emit(output, { data: result.data, successMessage: 'Membership class created.', meta: result.meta });
      }),
    );

  classes
    .command('update <classId>')
    .description('Rename, describe, or retire / restore a membership class')
    .option('--name <name>')
    .option('--description <text>')
    .option('--voting <bool>', 'true/false')
    .option('--active <bool>', 'false retires the class; true restores it')
    .action(
      action(async ({ client, output }, command) => {
        const company = requireCompany(command);
        const [classId] = command.args;
        const options = command.opts();
        const body = buildPatchBody(membershipClassUpdateSchema, {
          name: options.name,
          description: options.description,
          voting_rights: parseBoolean(options.voting),
          is_active: parseBoolean(options.active),
        });
        const result = await client.call(WRITE_CONTRACTS.membershipClassUpdate, { id: company, classId }, { body });
        emit(output, { data: result.data, successMessage: 'Membership class updated.', meta: result.meta });
      }),
    );
}
