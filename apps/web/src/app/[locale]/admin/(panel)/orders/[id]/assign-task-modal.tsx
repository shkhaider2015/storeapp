'use client';

import { App, Form, Modal, Select } from 'antd';
import { useTranslations } from 'next-intl';
import { useId, useState } from 'react';
import { ApiErrorAlert } from '@/components/admin/api-error-alert';
import {
  type TaskSummary,
  useAssignTaskMutation,
  useTaskAssigneesQuery,
} from '@/features/fulfillment/fulfillment-api';
import styles from '../orders.module.scss';

/** Gives a task to somebody who may do it. */
export function AssignTaskModal({ task, onClose }: { task: TaskSummary; onClose: () => void }) {
  const t = useTranslations('admin.fulfillment.order');
  const id = useId();
  const { message } = App.useApp();
  const people = useTaskAssigneesQuery(task.id);
  const [assign, { error, isLoading }] = useAssignTaskMutation();
  const [person, setPerson] = useState<string>();
  return (
    <Modal
      open
      title={t('assignTitle')}
      okText={t('assign')}
      okButtonProps={{ disabled: !person }}
      cancelText={t('cancel')}
      confirmLoading={isLoading}
      onOk={() =>
        void assign({ id: task.id, staffUserId: person! })
          .unwrap()
          .then(() => {
            void message.success(t('assigned'));
            onClose();
          })
          // Shown by ApiErrorAlert.
          .catch(() => undefined)
      }
      onCancel={onClose}
    >
      <ApiErrorAlert error={people.error ?? error} className={styles.alert} />
      <Form.Item label={t('person')} htmlFor={id} layout="vertical">
        <Select<string>
          id={id}
          showSearch={{ optionFilterProp: 'label' }}
          placeholder={t('choose')}
          loading={people.isFetching}
          value={person}
          onChange={setPerson}
          options={(people.data ?? [])
            .filter((p) => p.id !== task.assignee?.id)
            .map((p) => ({
              value: p.id,
              label: p.eligible ? p.fullName : t('notEligible', { name: p.fullName }),
              disabled: !p.eligible,
            }))}
        />
      </Form.Item>
    </Modal>
  );
}
