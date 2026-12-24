"use client";

import {
  type FormEvent,
  type InputHTMLAttributes,
  type ReactNode,
  useCallback,
  useId,
  useState,
} from "react";
import { TRAP_FIELD } from "./trap.js";
import { StoreApiError } from "./api.js";
import { useStore } from "./store.js";

/** @returns A function that words an error for the visitor. */
export function useErrorText(): (error: unknown) => string {
  const { t } = useStore();
  return useCallback(
    (error) =>
      t(error instanceof StoreApiError && error.status === 429 ? "common.tooMany" : "common.error"),
    [t],
  );
}

export interface Task<A extends unknown[]> {
  isRunning: boolean;
  /** What went wrong, in the visitor's language. */
  error: string | null;
  setError: (error: string | null) => void;
  /** Run the action, unless it already runs. Returns whether it worked. */
  run: (...args: A) => Promise<boolean>;
}

/**
 * Run an action of the visitor once at a time.
 *
 * @param action The action.
 * @param wordError Words a refusal; the general message is used when it returns nothing.
 * @returns Its state and the function that runs it.
 */
export function useTask<A extends unknown[]>(
  action: (...args: A) => Promise<unknown>,
  wordError?: (error: StoreApiError) => string | undefined,
): Task<A> {
  const [isRunning, setRunning] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const toText = useErrorText();
  const run = async (...args: A) => {
    if (isRunning) return false;
    setRunning(true);
    setError(null);
    try {
      await action(...args);
      return true;
    } catch (cause) {
      const known = cause instanceof StoreApiError ? wordError?.(cause) : undefined;
      setError(known ?? toText(cause));
      return false;
    } finally {
      setRunning(false);
    }
  };
  return { isRunning, error, setError, run };
}

/** Says what went wrong, aloud for screen readers. */
export function ErrorMessage({ children }: { children: ReactNode }) {
  return children ? (
    <p role="alert" className="mk-error">
      {children}
    </p>
  ) : null;
}

/** A form that sends its values once at a time and shows what went wrong. */
export function Form(props: {
  onSubmit: (values: Record<string, string>, data: FormData) => Promise<unknown>;
  wordError?: (error: StoreApiError) => string | undefined;
  submit: ReactNode;
  className?: string;
  /** Add the hidden field that only robots fill. */
  isPublic?: boolean;
  children?: ReactNode;
}) {
  const { onSubmit, wordError, submit, className = "", isPublic, children } = props;
  const task = useTask(onSubmit, wordError);
  const send = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const values = Object.fromEntries(
      [...data].flatMap(([name, value]) => (typeof value === "string" ? [[name, value]] : [])),
    );
    void task.run(values, data);
  };
  return (
    <form onSubmit={send} className={`mk-form ${className}`} aria-busy={task.isRunning}>
      {children}
      {isPublic && (
        <div className="mk-trap" aria-hidden="true" style={HIDDEN}>
          <input name={TRAP_FIELD} tabIndex={-1} autoComplete="off" />
        </div>
      )}
      <ErrorMessage>{task.error}</ErrorMessage>
      <button type="submit" className="mk-button" disabled={task.isRunning}>
        {submit}
      </button>
    </form>
  );
}

/** Out of sight for people, still there for robots. */
const HIDDEN = { position: "absolute", insetInlineStart: "-9999px" } as const;

/** A labelled input. */
export function Field(
  props: InputHTMLAttributes<HTMLInputElement> & { label: string; name: string },
) {
  const { label, required = true, className = "", ...input } = props;
  const { t } = useStore();
  const id = useId();
  return (
    <div className={`mk-field ${className}`}>
      <label htmlFor={id}>
        {label} {!required && <span className="mk-optional">{t("common.optional")}</span>}
      </label>
      <input id={id} required={required} maxLength={200} {...input} />
    </div>
  );
}

/** A labelled text of several lines. */
export function TextField(props: { label: string; name: string; maxLength?: number }) {
  const { label, name, maxLength = 2000 } = props;
  const id = useId();
  return (
    <div className="mk-field">
      <label htmlFor={id}>{label}</label>
      <textarea id={id} name={name} rows={5} required maxLength={maxLength} />
    </div>
  );
}

/** A box to tick, never ticked in advance. */
export function CheckField(props: {
  label: ReactNode;
  name: string;
  required?: boolean;
  checked?: boolean;
  onChange?: (isChecked: boolean) => void;
}) {
  const { label, name, required, checked, onChange } = props;
  const id = useId();
  return (
    <div className="mk-check">
      <input
        id={id}
        type="checkbox"
        name={name}
        value="yes"
        required={required}
        {...(onChange && {
          checked: checked ?? false,
          onChange: (event) => onChange(event.target.checked),
        })}
      />
      <label htmlFor={id}>{label}</label>
    </div>
  );
}

/** A labelled choice. */
export function SelectField(props: {
  label: string;
  name: string;
  options: { value: string; label: string }[];
  value?: string;
  onChange?: (value: string) => void;
}) {
  const { label, name, options, value, onChange } = props;
  const id = useId();
  return (
    <div className="mk-field">
      <label htmlFor={id}>{label}</label>
      <select
        id={id}
        name={name}
        {...(onChange
          ? { value, onChange: (event) => onChange(event.target.value) }
          : { defaultValue: value })}
      >
        {options.map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </select>
    </div>
  );
}

/** Reads a message aloud when it appears. */
export function Status({ children }: { children: ReactNode }) {
  return (
    <p role="status" className="mk-status">
      {children}
    </p>
  );
}
