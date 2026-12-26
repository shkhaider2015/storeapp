import { PhoneRiskStatus, RiskRules } from '@storeapp/shared';
import * as yup from 'yup';
import { mobile } from './customer';
import { optionalText, type ValidationT } from './validation';

/** `SetPhoneRiskDto`: flagging or blocking needs a reason. */
export function phoneRiskSchema(t: ValidationT) {
  return yup.object({
    phone: mobile(t),
    status: yup.string().oneOf(Object.values(PhoneRiskStatus)).required(t('required')),
    reason: optionalText(t, RiskRules.REASON_MAX).when('status', {
      is: PhoneRiskStatus.NORMAL,
      otherwise: (schema) =>
        schema.test('reason', t('required'), (value) => Boolean(value?.trim())),
    }),
  });
}
