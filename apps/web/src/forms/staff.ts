import { Limits, type Locale, LOCALES, Patterns } from '@storeapp/shared';
import * as yup from 'yup';
import { requiredText, type ValidationT } from './validation';

/** Invite and edit staff (`InviteStaffDto` / `UpdateStaffDto`). */
export function staffSchema(t: ValidationT, { invite }: { invite: boolean }) {
  return yup.object({
    fullName: requiredText(t, Limits.PERSON_NAME_MAX),
    email: invite
      ? yup
          .string()
          .trim()
          .required(t('required'))
          .email(t('email'))
          .max(Limits.EMAIL_MAX, t('maxLength', { max: Limits.EMAIL_MAX }))
      : yup.string(),
    phoneE164: yup
      .string()
      .trim()
      .matches(Patterns.E164, { message: t('phone'), excludeEmptyString: true }),
    preferredLocale: yup
      .mixed<Locale>()
      .oneOf([...LOCALES], t('invalid'))
      .required(t('required')),
    roleIds: yup
      .array(yup.string().required())
      .min(1, t('chooseAtLeastOne'))
      .max(Limits.STAFF_ROLES_MAX, t('chooseAtMost', { max: Limits.STAFF_ROLES_MAX }))
      .required(t('chooseAtLeastOne')),
  });
}

export type StaffFormValues = yup.InferType<ReturnType<typeof staffSchema>>;
