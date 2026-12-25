import { Limits, Patterns } from '@storeapp/shared';
import * as yup from 'yup';
import { optionalText, requiredText, type ValidationT } from './validation';

/** Create and edit roles (`CreateRoleDto` / `UpdateRoleDto`). */
export function roleSchema(t: ValidationT, { create }: { create: boolean }) {
  return yup.object({
    code: create
      ? yup.string().trim().required(t('required')).matches(Patterns.ROLE_CODE, t('roleCode'))
      : yup.string(),
    name: requiredText(t, Limits.ROLE_NAME_MAX),
    description: optionalText(t, Limits.ROLE_DESCRIPTION_MAX),
    permissions: yup.array(yup.string().required()).required(),
  });
}

export type RoleFormValues = yup.InferType<ReturnType<typeof roleSchema>>;
