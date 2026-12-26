'use client';

import { ErrorCode, MessageChannel } from '@storeapp/shared';
import { Alert, App, Button, Drawer, Input, Space, Switch, Tag } from 'antd';
import { useFormik } from 'formik';
import { useTranslations } from 'next-intl';
import { useMemo } from 'react';
import { ApiErrorAlert } from '@/components/admin/api-error-alert';
import { FormField, FormikForm } from '@/components/admin/formik-form';
import {
  type MessageTemplate,
  type MessageTemplatePreview,
  usePreviewMessageTemplateMutation,
  useUpdateMessageTemplateMutation,
} from '@/features/messaging/message-templates-api';
import { messageTemplateSchema, type MessageTemplateValues } from '@/forms/message-template';
import { serverFieldErrors } from '@/forms/server-errors';
import { isApiError } from '@/lib/api/api-error';
import styles from './templates.module.scss';

const FIELDS = ['subject', 'body', 'providerTemplateRef', 'isActive'] as const;

export function TemplateDrawer({
  template,
  onClose,
}: {
  template: MessageTemplate | null;
  onClose: () => void;
}) {
  const t = useTranslations('admin.messageTemplates');
  const tLocale = useTranslations('common.locale.name');
  return (
    <Drawer
      open={template !== null}
      onClose={onClose}
      destroyOnHidden
      size={640}
      title={
        template
          ? t('form.title', {
              event: t(`event.${template.event}`),
              channel: t(`channel.${template.channel}`),
              language: tLocale(template.locale),
            })
          : null
      }
    >
      {template ? <TemplateForm key={template.id} template={template} onDone={onClose} /> : null}
    </Drawer>
  );
}

function TemplateForm({ template, onDone }: { template: MessageTemplate; onDone: () => void }) {
  const t = useTranslations('admin.messageTemplates');
  const tv = useTranslations('validation');
  const { message } = App.useApp();
  const [update, { error }] = useUpdateMessageTemplateMutation();
  const [loadPreview, preview] = usePreviewMessageTemplateMutation();
  const { event, channel, locale } = template;
  const email = channel === MessageChannel.EMAIL;
  const whatsapp = channel === MessageChannel.WHATSAPP;
  const schema = useMemo(() => messageTemplateSchema(tv, { event, channel }), [tv, event, channel]);
  const textDir = locale === 'ur' ? 'rtl' : 'ltr';

  const formik = useFormik<MessageTemplateValues>({
    initialValues: {
      subject: template.subject ?? '',
      body: template.body,
      providerTemplateRef: template.providerTemplateRef ?? '',
      isActive: template.isActive,
    },
    validationSchema: schema,
    onSubmit: async (raw, helpers) => {
      const values = schema.cast(raw);
      try {
        await update({
          id: template.id,
          version: template.version,
          subject: email ? values.subject : null,
          body: values.body,
          providerTemplateRef: whatsapp ? (values.providerTemplateRef ?? null) : null,
          isActive: values.isActive,
        }).unwrap();
        void message.success(t('form.saved'));
        onDone();
      } catch (err) {
        const mapped = isApiError(err) && serverFieldErrors<MessageTemplateValues>(err, tv, FIELDS);
        if (mapped) {
          helpers.setErrors(mapped.errors);
          helpers.setTouched(mapped.touched, false);
        }
      }
    },
  });

  const showPreview = async () => {
    await formik.setTouched({ subject: true, body: true });
    if (!schema.isValidSync(formik.values)) return;
    const { subject, body } = schema.cast(formik.values);
    await loadPreview({ id: template.id, subject: email ? subject : null, body });
  };

  return (
    <FormikForm formik={formik}>
      <ApiErrorAlert error={error ?? preview.error} className={styles.alert} />
      {isApiError(error) && error.code === ErrorCode.VERSION_CONFLICT ? (
        <Alert type="info" showIcon title={t('form.reloadHint')} className={styles.alert} />
      ) : null}
      {whatsapp ? (
        <Alert type="info" showIcon title={t('form.whatsappHint')} className={styles.alert} />
      ) : null}
      {email ? (
        <FormField formik={formik} name="subject" label={t('form.subject')} required>
          {(control) => (
            <Input
              {...control}
              {...formik.getFieldProps('subject')}
              dir={textDir}
              lang={locale}
              autoComplete="off"
            />
          )}
        </FormField>
      ) : null}
      <FormField
        formik={formik}
        name="body"
        label={t('form.body')}
        extra={email ? t('form.emailBodyHint') : undefined}
        required
      >
        {(control) => (
          <Input.TextArea
            {...control}
            {...formik.getFieldProps('body')}
            dir={textDir}
            lang={locale}
            autoSize={{ minRows: 4, maxRows: 16 }}
          />
        )}
      </FormField>
      <div className={styles.variables}>
        <p>{t('form.variables')}</p>
        <ul>
          {template.variables.map((name) => (
            <li key={name}>
              <Tag>
                <bdi dir="ltr">{`{{${name}}}`}</bdi>
              </Tag>
              {t(`variable.${name}`)}
            </li>
          ))}
        </ul>
      </div>
      {whatsapp ? (
        <FormField
          formik={formik}
          name="providerTemplateRef"
          label={t('form.providerRef')}
          extra={t('form.providerRefHint')}
        >
          {(control) => (
            <Input
              {...control}
              {...formik.getFieldProps('providerTemplateRef')}
              dir="ltr"
              autoComplete="off"
            />
          )}
        </FormField>
      ) : null}
      <FormField
        formik={formik}
        name="isActive"
        label={t('active')}
        extra={template.isRequired ? t('form.alwaysActive') : undefined}
      >
        {({ id }) => (
          <Switch
            id={id}
            checked={formik.values.isActive}
            disabled={template.isRequired}
            onChange={(checked) => void formik.setFieldValue('isActive', checked)}
          />
        )}
      </FormField>
      <Space wrap>
        <Button type="primary" htmlType="submit" loading={formik.isSubmitting}>
          {t('form.save')}
        </Button>
        <Button onClick={() => void showPreview()} loading={preview.isLoading}>
          {t('form.preview')}
        </Button>
        <Button onClick={onDone}>{t('form.cancel')}</Button>
      </Space>
      {preview.data ? <Preview preview={preview.data} dir={textDir} lang={locale} /> : null}
    </FormikForm>
  );
}

function Preview({
  preview: { subject, text, html, sms },
  dir,
  lang,
}: {
  preview: MessageTemplatePreview;
  dir: 'rtl' | 'ltr';
  lang: string;
}) {
  const t = useTranslations('admin.messageTemplates.preview');
  return (
    <section aria-label={t('title')} className={styles.preview}>
      <h3>{t('title')}</h3>
      <p className={styles.hint}>{t('hint')}</p>
      {subject ? (
        <p dir={dir} lang={lang} className={styles.subject}>
          {subject}
        </p>
      ) : null}
      {html ? (
        // No permissions at all: the email can't run scripts, open links or read this page.
        <iframe sandbox="" srcDoc={html} title={t('email')} className={styles.email} />
      ) : (
        <p dir={dir} lang={lang} className={styles.text}>
          {text}
        </p>
      )}
      {sms ? (
        <p className={styles.hint}>{t('sms', { segments: sms.segments, length: sms.length })}</p>
      ) : null}
    </section>
  );
}
