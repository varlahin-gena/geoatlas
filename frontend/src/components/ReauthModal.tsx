import { FormEvent, useId } from 'react';
import { useDialogDismiss } from '@/components/useDialogDismiss';

type Props = {
  open: boolean;
  title: string;
  message?: string;
  confirmLabel?: string;
  /** Destructive confirm (delete) uses `btn danger` instead of primary. */
  danger?: boolean;
  busy?: boolean;
  password: string;
  error?: string;
  onPasswordChange: (value: string) => void;
  onCancel: () => void;
  onConfirm: () => void;
};

export function ReauthField({
  id = 'reauthPassword',
  value,
  onChange,
  label = 'Ваш пароль',
  hint = 'Подтвердите действие повторным вводом пароля',
  error,
  autoFocus = false,
}: {
  id?: string;
  value: string;
  onChange: (value: string) => void;
  label?: string;
  hint?: string;
  error?: string;
  autoFocus?: boolean;
}) {
  const errorId = `${id}-error`;
  const hintId = `${id}-hint`;
  return (
    <div className="field reauth-field">
      <label htmlFor={id}>{label}</label>
      <input
        id={id}
        type="password"
        required
        autoComplete="current-password"
        value={value}
        autoFocus={autoFocus}
        data-autofocus={autoFocus ? '' : undefined}
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? errorId : hintId}
        onChange={(e) => onChange(e.target.value)}
      />
      {error ? (
        <span id={errorId} className="field-error" role="alert">
          {error}
        </span>
      ) : null}
      <span id={hintId} className="field-hint">
        {hint}
      </span>
    </div>
  );
}

export function ReauthModal({
  open,
  title,
  message,
  confirmLabel = 'Подтвердить',
  danger = false,
  busy = false,
  password,
  error,
  onPasswordChange,
  onCancel,
  onConfirm,
}: Props) {
  const titleId = useId();
  const messageId = useId();

  function requestCancel() {
    if (busy) return;
    onPasswordChange('');
    onCancel();
  }

  const dialogRef = useDialogDismiss<HTMLFormElement>(open, busy, requestCancel);
  if (!open) return null;

  function onSubmit(e: FormEvent) {
    e.preventDefault();
    onConfirm();
  }

  return (
    <div
      className="modal-backdrop show"
      onClick={(e) => {
        if (e.target === e.currentTarget) requestCancel();
      }}
    >
      <form
        ref={dialogRef}
        className="modal reauth-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={message ? messageId : undefined}
        onSubmit={onSubmit}
        onClick={(e) => e.stopPropagation()}
      >
        <h3 id={titleId}>{title}</h3>
        {message ? (
          <p id={messageId} className="hint" style={{ marginTop: 0 }}>
            {message}
          </p>
        ) : null}
        <ReauthField
          id="reauthModalPassword"
          value={password}
          onChange={onPasswordChange}
          label="Ваш пароль"
          error={error}
          autoFocus
        />
        <div className="modal-actions">
          <button type="button" className="btn" disabled={busy} onClick={requestCancel}>
            Отмена
          </button>
          <button
            type="submit"
            className={danger ? 'btn danger' : 'btn primary'}
            disabled={busy || !password.trim()}
          >
            {busy ? 'Проверка…' : confirmLabel}
          </button>
        </div>
      </form>
    </div>
  );
}
