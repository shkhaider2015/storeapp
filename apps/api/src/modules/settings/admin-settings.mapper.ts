import { editableOperationalSettings, Permission } from '@storeapp/shared';
import { type AdminSettingsDto } from './admin-settings.dto';
import { STORE_FIELDS } from './settings.service';
import { type StoreSettings } from './store-settings.entity';

/** Read-only store values shown with the store fields. */
const STORE_READ_ONLY = ['currencyCode', 'currencyMinorUnits'] as const;

/** Settings filtered to what the holder of `permissions` may see (docs/05-api.md). */
export function toAdminSettings(
  s: StoreSettings,
  permissions: readonly string[],
): AdminSettingsDto {
  const operationalFields = editableOperationalSettings(permissions);
  const canEditStore = permissions.includes(Permission.SETTINGS_STORE);
  const dto: AdminSettingsDto = {
    version: s.version,
    operationalFields,
    canEditStore,
    updatedAt: s.updatedAt,
  };
  const record = dto as unknown as Record<string, unknown>;
  for (const field of operationalFields) record[field] = s[field];
  if (canEditStore) {
    for (const field of [...STORE_FIELDS, ...STORE_READ_ONLY]) record[field] = s[field];
  }
  return dto;
}
