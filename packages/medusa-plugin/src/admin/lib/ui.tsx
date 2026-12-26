import {
  Badge,
  Button,
  Container,
  Drawer,
  Heading,
  Input,
  Label,
  Select,
  Table,
  Text,
  Textarea,
  usePrompt,
} from "@medusajs/ui";
import { type FormEvent, type ReactNode, useId, useState } from "react";
import type { Loaded } from "./api";
import { useText } from "./text";

/** A titled block of an admin page. */
export function Panel(props: { title: string; actions?: ReactNode; children: ReactNode }) {
  return (
    <Container className="divide-y p-0">
      <div className="flex flex-wrap items-center justify-between gap-2 px-6 py-4">
        <Heading level="h2">{props.title}</Heading>
        <div className="flex flex-wrap items-center gap-2">{props.actions}</div>
      </div>
      {props.children}
    </Container>
  );
}

/** Shows what was loaded, or why it is not there yet. */
export function Ready<T>(props: { of: Loaded<T>; children: (data: T) => ReactNode }) {
  const { data, error } = props.of;
  const { t } = useText();
  if (data) return <>{props.children(data)}</>;
  return (
    <Text className="px-6 py-4" role={error ? "alert" : "status"}>
      {error ?? t("common.loading")}
    </Text>
  );
}

export interface Column<T> {
  label: string;
  cell: (row: T) => ReactNode;
}

/** A table that scrolls sideways on small screens. */
export function DataTable<T extends object>(props: {
  columns: Column<T>[];
  rows: T[];
  empty: string;
  /** What identifies a row; its `id` by default. */
  rowKey?: (row: T) => string;
}) {
  const { columns, rows, empty, rowKey = (row) => (row as { id: string }).id } = props;
  if (rows.length === 0) return <Text className="px-6 py-4 text-ui-fg-subtle">{empty}</Text>;
  return (
    <div className="overflow-x-auto">
      <Table>
        <Table.Header>
          <Table.Row>
            {columns.map((column) => (
              <Table.HeaderCell key={column.label}>{column.label}</Table.HeaderCell>
            ))}
          </Table.Row>
        </Table.Header>
        <Table.Body>
          {rows.map((row) => (
            <Table.Row key={rowKey(row)}>
              {columns.map((column) => (
                <Table.Cell key={column.label} className="py-2 pr-4 align-top">
                  {column.cell(row)}
                </Table.Cell>
              ))}
            </Table.Row>
          ))}
        </Table.Body>
      </Table>
    </div>
  );
}

const TONES: Record<string, "green" | "orange" | "red" | "grey" | "blue"> = {
  ACTIVE: "green",
  PUBLISHED: "green",
  PAID: "green",
  SENT: "green",
  DELIVERED: "green",
  APPROVED: "blue",
  SUBMITTED: "blue",
  PENDING: "orange",
  IN_MANUAL_QUEUE: "orange",
  POSTPONED: "orange",
  PAUSED: "orange",
  FAILED: "red",
  DEAD: "red",
  REJECTED: "red",
  DONE: "green",
  SUCCEEDED: "green",
  INVITED: "orange",
  DELAYED: "orange",
  REFUSED: "red",
  CREDIT_NOTE: "orange",
  OPEN: "red",
  UNDER_REVIEW: "orange",
  WON: "green",
  LOST: "red",
  DRAFT: "orange",
};

/** A status, with a colour that repeats what the word says. */
export function Status(props: { code: string }) {
  const { words } = useText();
  return (
    <Badge size="2xsmall" color={TONES[props.code] ?? "grey"}>
      {words(props.code)}
    </Badge>
  );
}

/** Buttons to the previous and next page of a list. */
export function Pager(props: {
  offset: number;
  limit: number;
  count: number;
  onChange: (offset: number) => void;
}) {
  const { offset, limit, count, onChange } = props;
  const { t } = useText();
  if (count <= limit) return null;
  return (
    <div className="flex items-center justify-between px-6 py-3">
      <Text size="small">
        {t("common.range", { from: offset + 1, to: Math.min(offset + limit, count), count })}
      </Text>
      <div className="flex gap-2">
        <Button
          size="small"
          variant="secondary"
          disabled={offset === 0}
          onClick={() => onChange(Math.max(0, offset - limit))}
        >
          {t("common.previous")}
        </Button>
        <Button
          size="small"
          variant="secondary"
          disabled={offset + limit >= count}
          onClick={() => onChange(offset + limit)}
        >
          {t("common.next")}
        </Button>
      </div>
    </div>
  );
}

/** A choice in a short list. */
export function Choice(props: {
  label: string;
  value: string;
  options: readonly string[];
  onChange: (value: string) => void;
}) {
  const { words } = useText();
  return (
    <Select size="small" value={props.value} onValueChange={props.onChange}>
      <Select.Trigger aria-label={props.label} className="w-44">
        <Select.Value />
      </Select.Trigger>
      <Select.Content>
        {props.options.map((option) => (
          <Select.Item key={option} value={option}>
            {words(option)}
          </Select.Item>
        ))}
      </Select.Content>
    </Select>
  );
}

export interface Field {
  name: string;
  label: string;
  type?: "text" | "email" | "url" | "number" | "date" | "textarea" | "select" | "file";
  value?: string | number | null;
  options?: readonly string[];
  required?: boolean;
  hint?: string;
  min?: number;
  max?: number;
  step?: number | "any";
}

/** One labelled input of a form. */
export function FormField({ field }: { field: Field }) {
  const id = useId();
  const { t, words } = useText();
  const { name, label, type = "text", value, options, required = true, hint, ...limits } = field;
  const shared = {
    id,
    name,
    required,
    defaultValue: value ?? undefined,
    "aria-describedby": hint ? `${id}-hint` : undefined,
  };
  return (
    <div className="flex flex-col gap-1">
      <Label htmlFor={id} size="small">
        {label}
        {!required && ` ${t("common.optional")}`}
      </Label>
      {type === "textarea" ? (
        <Textarea {...shared} rows={4} />
      ) : type === "select" ? (
        <select {...shared} className="rounded-md border bg-ui-bg-field px-2 py-1.5 text-sm">
          {options!.map((option) => (
            <option key={option} value={option}>
              {words(option)}
            </option>
          ))}
        </select>
      ) : type === "file" ? (
        <input id={id} name={name} type="file" accept=".csv,text/csv" required={required} />
      ) : (
        <Input {...shared} {...limits} type={type} />
      )}
      {hint && (
        <Text id={`${id}-hint`} size="xsmall" className="text-ui-fg-subtle">
          {hint}
        </Text>
      )}
    </div>
  );
}

/** Reads the text fields of a form; an empty optional field is left out. */
export function formValues(form: HTMLFormElement): Record<string, string> {
  return Object.fromEntries(
    [...new FormData(form)].flatMap(([name, value]) =>
      typeof value === "string" && value.trim() ? [[name, value.trim()]] : [],
    ),
  );
}

/** A button that opens a form in a drawer. */
export function FormDrawer(props: {
  button: string;
  title: string;
  description?: string;
  fields?: Field[];
  children?: ReactNode;
  submit?: string;
  primary?: boolean;
  /** Return false to keep the form open, for example when the change was refused. */
  onSubmit: (values: Record<string, string>, form: HTMLFormElement) => Promise<boolean>;
}) {
  const [isOpen, setOpen] = useState(false);
  const [isSending, setSending] = useState(false);
  const formId = useId();
  const { t } = useText();
  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = event.currentTarget;
    setSending(true);
    const isDone = await props.onSubmit(formValues(form), form);
    setSending(false);
    if (isDone) setOpen(false);
  };
  return (
    <Drawer open={isOpen} onOpenChange={setOpen}>
      <Drawer.Trigger asChild>
        <Button size="small" variant={props.primary ? "primary" : "secondary"}>
          {props.button}
        </Button>
      </Drawer.Trigger>
      <Drawer.Content>
        <Drawer.Header>
          <Drawer.Title>{props.title}</Drawer.Title>
          {props.description && <Drawer.Description>{props.description}</Drawer.Description>}
        </Drawer.Header>
        <Drawer.Body className="overflow-y-auto">
          <form id={formId} onSubmit={submit} className="flex flex-col gap-4">
            {props.fields?.map((field) => (
              <FormField key={field.name} field={field} />
            ))}
            {props.children}
          </form>
        </Drawer.Body>
        <Drawer.Footer>
          <Drawer.Close asChild>
            <Button size="small" variant="secondary">
              {t("common.cancel")}
            </Button>
          </Drawer.Close>
          <Button size="small" type="submit" form={formId} isLoading={isSending}>
            {props.submit ?? t("common.save")}
          </Button>
        </Drawer.Footer>
      </Drawer.Content>
    </Drawer>
  );
}

/** A button that asks before it does something that cannot be undone. */
export function ConfirmButton(props: {
  button: string;
  title: string;
  description: string;
  disabled?: boolean;
  onConfirm: () => Promise<unknown>;
}) {
  const prompt = usePrompt();
  return (
    <Button
      size="small"
      variant="secondary"
      disabled={props.disabled}
      onClick={async () => {
        const { title, description, button, onConfirm } = props;
        if (await prompt({ title, description, confirmText: button })) await onConfirm();
      }}
    >
      {props.button}
    </Button>
  );
}
