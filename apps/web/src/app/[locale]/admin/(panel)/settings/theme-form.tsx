'use client';

import {
  ACCENT_CHOICES,
  ACCENT_PRESETS,
  type AccentChoice,
  type ContrastWarning,
  PRIMARY_CHOICES,
  PRIMARY_PRESETS,
  type PrimaryChoice,
  type Theme,
  themeContrastWarnings,
  themeSchema,
  type ThemeTokens,
  themeTokensSchema,
} from '@storeapp/shared';
import { Alert, App, Button, Card, Collapse, ColorPicker, Radio, Typography } from 'antd';
import { type FormikErrors, setIn, useFormik } from 'formik';
import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { ApiErrorAlert } from '@/components/admin/api-error-alert';
import { FormikForm } from '@/components/admin/formik-form';
import { refreshPublicSettings } from '@/features/settings/refresh-public-settings';
import {
  type AdminSettings,
  useUpdateStoreSettingsMutation,
} from '@/features/settings/settings-api';
import styles from './settings.module.scss';

const MODES = ['light', 'dark'] as const;
type Mode = (typeof MODES)[number];
const TOKEN_KEYS = Object.keys(themeTokensSchema.shape) as (keyof ThemeTokens)[];

/** Validated with the shared zod schema, the same one the API uses. */
function validate(theme: Theme): FormikErrors<Theme> {
  const result = themeSchema.safeParse(theme);
  if (result.success) return {};
  let errors: FormikErrors<Theme> = {};
  for (const issue of result.error.issues) {
    errors = setIn(errors, issue.path.join('.'), issue.message) as FormikErrors<Theme>;
  }
  return errors;
}

/** Primary and accent presets or custom colours, with live WCAG AA warnings (SUPER_ADMIN). */
export function ThemeForm({ settings }: { settings: AdminSettings }) {
  const t = useTranslations('admin.settings.theme');
  const { message } = App.useApp();
  const router = useRouter();
  const [update, { error }] = useUpdateStoreSettingsMutation();

  const formik = useFormik<Theme>({
    initialValues: settings.theme as Theme,
    validate,
    onSubmit: async (theme, helpers) => {
      try {
        const result = await update({ version: settings.version, theme }).unwrap();
        helpers.resetForm({ values: result.settings.theme as Theme });
        void message.success(t('saved'));
        if (await refreshPublicSettings()) router.refresh();
      } catch {
        // Shown by ApiErrorAlert.
      }
    },
  });
  const theme = formik.values;
  const warnings = themeContrastWarnings(theme);

  const choosePrimary = (choice: PrimaryChoice) => {
    const next: Theme = { ...theme, primaryChoice: choice };
    if (choice !== 'custom') {
      for (const mode of MODES) next[mode] = { ...next[mode], ...PRIMARY_PRESETS[choice][mode] };
    }
    void formik.setValues(next);
  };
  const chooseAccent = (choice: AccentChoice) => {
    const next: Theme = { ...theme, accentChoice: choice };
    if (choice !== 'custom') {
      for (const mode of MODES) next[mode] = { ...next[mode], ...ACCENT_PRESETS[choice][mode] };
    }
    void formik.setValues(next);
  };
  const setToken = (mode: Mode, key: keyof ThemeTokens, hex: string) => {
    const next: Theme = { ...theme, [mode]: { ...theme[mode], [key]: hex } };
    // Editing a preset colour by hand makes that choice custom.
    if (['primary', 'primaryStrong', 'onPrimary'].includes(key)) next.primaryChoice = 'custom';
    if (['accent', 'accentStrong', 'onAccent'].includes(key)) next.accentChoice = 'custom';
    void formik.setValues(next);
  };

  return (
    <FormikForm formik={formik} className={styles.form}>
      <ApiErrorAlert error={error} className={styles.alert} />
      <Card title={t('presets')}>
        <fieldset className={styles.fieldset}>
          <legend className={styles.legend}>{t('primary')}</legend>
          <Radio.Group
            value={theme.primaryChoice}
            onChange={(event) => choosePrimary(event.target.value as PrimaryChoice)}
            options={PRIMARY_CHOICES.map((choice) => ({
              value: choice,
              label: t(`choices.${choice}`),
            }))}
          />
        </fieldset>
        <fieldset className={styles.fieldset}>
          <legend className={styles.legend}>{t('accent')}</legend>
          <Radio.Group
            value={theme.accentChoice}
            onChange={(event) => chooseAccent(event.target.value as AccentChoice)}
            options={ACCENT_CHOICES.map((choice) => ({
              value: choice,
              label: t(`choices.${choice}`),
            }))}
          />
        </fieldset>
      </Card>
      <Card title={t('preview')}>
        {MODES.map((mode) => (
          <Preview key={mode} mode={mode} tokens={theme[mode]} />
        ))}
      </Card>
      <Warnings warnings={warnings} />
      <Collapse
        items={MODES.map((mode) => ({
          key: mode,
          label: t('allColours', { mode: t(`modes.${mode}`) }),
          children: (
            <div className={styles.tokenGrid}>
              {TOKEN_KEYS.map((key) => (
                <div key={key} className={styles.tokenRow}>
                  <span id={`token-${mode}-${key}`}>{t(`tokens.${key}`)}</span>
                  <ColorPicker
                    aria-labelledby={`token-${mode}-${key}`}
                    value={theme[mode][key]}
                    format="hex"
                    disabledAlpha
                    showText
                    onChangeComplete={(color) => setToken(mode, key, color.toHexString())}
                  />
                </div>
              ))}
            </div>
          ),
        }))}
      />
      <div className={styles.actions}>
        <Button
          type="primary"
          htmlType="submit"
          loading={formik.isSubmitting}
          disabled={!formik.dirty}
        >
          {t('save')}
        </Button>
      </div>
    </FormikForm>
  );
}

function Preview({ mode, tokens }: { mode: Mode; tokens: ThemeTokens }) {
  const t = useTranslations('admin.settings.theme');
  // Colours here are the theme being edited (data), shown as-is on purpose.
  return (
    <div>
      <Typography.Text strong>{t(`modes.${mode}`)}</Typography.Text>
      <div className={styles.swatches} style={{ background: tokens.background }}>
        <span
          className={styles.swatch}
          style={{ background: tokens.primaryStrong, color: tokens.onPrimary }}
        >
          {t('sample.primaryButton')}
        </span>
        <span
          className={styles.swatch}
          style={{ background: tokens.accentStrong, color: tokens.onAccent }}
        >
          {t('sample.ctaButton')}
        </span>
        <span className={styles.swatch} style={{ background: tokens.surface, color: tokens.text }}>
          {t('sample.text')}
        </span>
        <span
          className={styles.swatch}
          style={{ background: tokens.background, color: tokens.link }}
        >
          {t('sample.link')}
        </span>
      </div>
    </div>
  );
}

function Warnings({ warnings }: { warnings: ContrastWarning[] }) {
  const t = useTranslations('admin.settings.theme');
  if (!warnings.length) {
    return <Alert type="success" showIcon title={t('contrastOk')} className={styles.alert} />;
  }
  return (
    <div className={styles.warnings} role="status">
      <Alert
        type="warning"
        showIcon
        title={t('contrastWarnings')}
        description={t('contrastWarningsHint')}
      />
      {warnings.map((w) => (
        <Alert
          key={`${w.mode}-${w.foreground}-${w.background}`}
          type="warning"
          title={t('contrastPair', {
            mode: t(`modes.${w.mode}`),
            foreground: t(`tokens.${w.foreground}`),
            background: t(`tokens.${w.background}`),
            ratio: w.ratio.toFixed(2),
            required: w.required,
          })}
        />
      ))}
    </div>
  );
}
