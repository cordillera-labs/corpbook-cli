/** `corpbook beneficial-ownership` — significant individuals / ISC register. */

import { Command, Option } from 'commander';
import { action, COMPANY_OPTION_FLAGS, requireCompany } from '../context.js';
import { emit } from '../output.js';
import { buildBody, buildPatchBody, parseBoolean } from '../input.js';
import {
  SIGNIFICANCE_REASONS,
  noBodySchema,
  questionnaireSendSchema,
  transparencyCreateSchema,
  transparencyUpdateSchema,
} from '../schemas.js';
import { BODYLESS_WRITES, WRITE_CONTRACTS } from '@corpbook/contracts/write-routes';
import { READ_CONTRACTS } from '@corpbook/contracts/read-routes';
import { QUESTIONNAIRE_WINDOWS } from '@corpbook/contracts/transparency';

export function registerBeneficialOwnership(program: Command): void {
  const transparency = program
    .command('beneficial-ownership')
    .description('Transparency / beneficial-ownership (ISC) register')
    .option(COMPANY_OPTION_FLAGS, 'Company ID');

  transparency
    .command('list')
    .description(
      'Read the register: the entries with their persons, the intermediaries, the questionnaires sent inside the ' +
        'window, and the significance candidates measured on voting rights. The candidates read "withheld" when the ' +
        'key holds no share-register read. No answer carries a SIN, an ITN, or whether one is on file.',
    )
    .addOption(
      new Option('--qwindow <window>', 'Questionnaires sent inside this window (default 2y)').choices(QUESTIONNAIRE_WINDOWS),
    )
    .action(
      action(async ({ client, output }, command) => {
        const company = requireCompany(command);
        const { qwindow } = command.opts<{ qwindow?: (typeof QUESTIONNAIRE_WINDOWS)[number] }>();
        const result = await client.call(READ_CONTRACTS.transparencyRegisterGet, { id: company }, { query: { qwindow } });
        emit(output, { data: result.data, meta: result.meta });
      }),
    );

  transparency
    .command('add')
    .description('Record a significant individual')
    .requiredOption('--person <personId>')
    .requiredOption('--date-significant <date>', 'Date the person became significant (ISO)')
    .requiredOption(
      '--reason <reason>',
      SIGNIFICANCE_REASONS.join(' | '),
    )
    .option('--missing-info <text>')
    .option('--capacity-to-manage <bool>', 'true/false — capacity to manage own affairs')
    .option('--address-for-service <text>', 'ISC field')
    .option('--update-steps <text>', 'ISC field — steps taken to keep info current')
    .action(
      action(async ({ client, output }, command) => {
        const company = requireCompany(command);
        const options = command.opts();
        const body = buildBody(transparencyCreateSchema, {
          person_id: options.person,
          date_became_significant: options.dateSignificant,
          significance_reason: options.reason,
          missing_info_description: options.missingInfo,
          capacity_to_manage_affairs: parseBoolean(options.capacityToManage),
          address_for_service: options.addressForService,
          update_steps_taken: options.updateSteps,
        });
        const result = await client.call(WRITE_CONTRACTS.transparencyEntryCreate, { id: company }, { body });
        emit(output, { data: result.data, successMessage: 'Transparency entry created.', meta: result.meta });
      }),
    );

  transparency
    .command('update <entryId>')
    .description(
      'Correct an entry, or record the date the individual ceased to be significant (--date-ceased; the entry ' +
        'becomes inactive, and a second cessation answers 409). Give at least one option. The subject person, ' +
        'date of birth and SIN/ITN are not correctable: date of birth comes only from the secure questionnaire.',
    )
    .option('--date-significant <date>', 'Date the person became significant, YYYY-MM-DD')
    .option('--date-ceased <date>', 'YYYY-MM-DD, on or after the date they became significant')
    .option('--reason <reason>', SIGNIFICANCE_REASONS.join(' | '))
    .option('--missing-info <text>', 'At most 1000 characters')
    .option('--capacity-to-manage <bool>', 'true/false — capacity to manage own affairs')
    .option('--address-for-service <text>', 'ISC field, at most 1000 characters')
    .option('--update-steps <text>', 'ISC field, at most 2000 characters')
    .option('--last-verified <date>', 'Date the entry was last verified, YYYY-MM-DD')
    .action(
      action(async ({ client, output }, command) => {
        const company = requireCompany(command);
        const [entryId] = command.args;
        const options = command.opts();
        const body = buildPatchBody(transparencyUpdateSchema, {
          date_became_significant: options.dateSignificant,
          date_ceased_significant: options.dateCeased,
          significance_reason: options.reason,
          missing_info_description: options.missingInfo,
          capacity_to_manage_affairs: parseBoolean(options.capacityToManage),
          address_for_service: options.addressForService,
          update_steps_taken: options.updateSteps,
          last_verified_date: options.lastVerified,
        });
        const result = await client.call(WRITE_CONTRACTS.transparencyEntryUpdate, { id: company, entryId }, { body });
        emit(output, { data: result.data, successMessage: 'Transparency entry updated.', meta: result.meta });
      }),
    );

  transparency
    .command('send-questionnaire')
    .description(
      'Email the secure transparency questionnaire to a person on the register. An API key sends only with the `send` grant, which its owner grants at issuance; `write` does not imply it, and the delegation cap of its owner must also set the send opt-in.',
    )
    .requiredOption('--person <personId>', 'The person the questionnaire is about')
    .requiredOption('--email <email>', 'Address the questionnaire is sent to')
    .option(
      '--attach-invitation',
      'Also invite the recipient to the company, with read access to its registers and documents, when they complete the survey. Without it, the questionnaire invites no one. Only a signed-in session attaches an invitation; an API key that sets it receives 403. A company with no shareholder role denies an attached invitation with 422 INVITATION_UNAVAILABLE.',
    )
    .action(
      action(async ({ client, output }, command) => {
        const company = requireCompany(command);
        const options = command.opts();
        const body = buildBody(questionnaireSendSchema, {
          person_id: options.person,
          sent_to_email: options.email,
          attach_invitation: options.attachInvitation,
        });
        const result = await client.call(WRITE_CONTRACTS.transparencyQuestionnaireSend, { id: company }, { body });
        emit(output, { data: result.data, successMessage: 'Questionnaire sent.', meta: result.meta });
      }),
    );

  transparency
    .command('resend-questionnaire <questionnaireId>')
    .description(
      'Resend a failed or expired questionnaire to its original address. An API key sends only with the `send` grant, which its owner grants at issuance; `write` does not imply it, and the delegation cap of its owner must also set the send opt-in. A questionnaire that carries an invitation is resent in a signed-in session.',
    )
    .action(
      action(async ({ client, output }, command) => {
        const company = requireCompany(command);
        const [questionnaireId] = command.args;
        const body = buildBody(noBodySchema, {});
        const result = await client.call(BODYLESS_WRITES.transparencyQuestionnaireResend, { id: company, questionnaireId },
          { body },
        );
        emit(output, { data: result.data, successMessage: 'Questionnaire resent.', meta: result.meta });
      }),
    );
}
