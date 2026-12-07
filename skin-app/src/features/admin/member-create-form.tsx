'use client';

import { useActionState, useState } from 'react';
import { createMember } from './actions';
import { initialFormState } from '@/lib/form-state';
import { SelectField, TextField } from '@/components/ui/field';
import { SubmitButton } from '@/components/ui/submit-button';
import { Button } from '@/components/ui/button';
import { Notice } from '@/components/ui/notice';

/** スタッフのアカウントを作り、最初のパスワードを1回だけ表示する */
export function MemberCreateForm({ loginUrl }: { loginUrl: string }) {
  const [state, action] = useActionState(createMember, initialFormState);
  const [copied, setCopied] = useState(false);
  const created = state.ok && state.values?.password ? state.values : null;
  const handout = created
    ? `ログインのページ：${loginUrl}\nメールアドレス：${created.email}\n最初のパスワード：${created.password}\n（ログインしたら、右上の「パスワード変更」で自分のパスワードに変えてください）`
    : '';

  return (
    <form action={action} className="space-y-4" noValidate onSubmit={() => setCopied(false)}>
      {created ? (
        <Notice tone="success" title="アカウントを作りました" live>
          <p>次の内容を、スタッフご本人に伝えてください。</p>
          <dl className="mt-2 grid gap-x-3 gap-y-1 sm:grid-cols-[9rem_1fr]">
            <dt>ログインのページ</dt>
            <dd className="break-all">{loginUrl}</dd>
            <dt>メールアドレス</dt>
            <dd className="break-all">{created.email}</dd>
            <dt>最初のパスワード</dt>
            <dd className="font-mono text-lg font-bold tracking-wider">{created.password}</dd>
          </dl>
          <p className="mt-2 font-medium">このパスワードは、この画面を閉じると二度と表示されません。</p>
          <Button
            variant="secondary"
            className="mt-3 min-h-11 px-4 text-sm"
            onClick={() => {
              void navigator.clipboard.writeText(handout).then(() => setCopied(true));
            }}
          >
            {copied ? 'コピーしました' : '伝える内容をまとめてコピー'}
          </Button>
        </Notice>
      ) : state.message ? (
        <Notice tone="danger" live>
          {state.message}
        </Notice>
      ) : null}
      <div className="grid gap-4 md:grid-cols-3">
        <TextField
          label="メールアドレス"
          name="email"
          type="email"
          required
          autoComplete="off"
          defaultValue={created ? '' : state.values?.email}
          error={state.fieldErrors?.email}
        />
        <TextField
          label="表示名"
          name="displayName"
          required
          maxLength={50}
          autoComplete="off"
          defaultValue={created ? '' : state.values?.displayName}
          error={state.fieldErrors?.displayName}
        />
        <SelectField
          label="役割"
          name="role"
          required
          defaultValue={created ? 'staff' : (state.values?.role ?? 'staff')}
          error={state.fieldErrors?.role}
        >
          <option value="staff">サロンスタッフ</option>
          <option value="admin">管理者</option>
        </SelectField>
      </div>
      <SubmitButton pendingLabel="作成中…">アカウントを作る</SubmitButton>
    </form>
  );
}
