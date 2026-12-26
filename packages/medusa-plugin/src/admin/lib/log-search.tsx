import { Button, Input, Label } from "@medusajs/ui";
import { type FormEvent, useId, useState } from "react";
import { useText } from "./text";
import { Choice, formValues } from "./ui";

export const LOG_PAGE = 50;
const ALL = "ALL";

/** What is searched in a log, and the page that is shown. */
export function useLogSearch() {
  const [filters, setFilters] = useState<Record<string, string>>({});
  const [offset, setOffset] = useState(0);
  const query = new URLSearchParams({ ...filters, limit: String(LOG_PAGE), offset: `${offset}` });
  return {
    query: query.toString(),
    offset,
    setOffset,
    search: (values: Record<string, string>) => {
      setFilters(values);
      setOffset(0);
    },
  };
}

/** The fields that search a log: a text, an outcome and two days. */
export function LogSearch(props: {
  label: string;
  /** What the choice is about; the status by default. */
  choice?: string;
  outcomes: readonly string[];
  /** Whether two days can be searched between; yes by default. */
  hasDays?: boolean;
  onSearch: (values: Record<string, string>) => void;
}) {
  const { label, outcomes, hasDays = true, onSearch } = props;
  const { t } = useText();
  const choice = props.choice ?? t("common.status");
  const id = useId();
  const [outcome, setOutcome] = useState(ALL);
  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    onSearch({
      ...formValues(event.currentTarget),
      ...(outcome !== ALL && { outcome }),
    });
  };
  return (
    <form onSubmit={submit} className="flex flex-wrap items-end gap-3 px-6 py-4" role="search">
      <div className="flex flex-col gap-1">
        <Label htmlFor={`${id}-text`} size="small">
          {label}
        </Label>
        <Input id={`${id}-text`} name="text" type="search" size="small" maxLength={200} />
      </div>
      <div className="flex flex-col gap-1">
        <Label size="small">{choice}</Label>
        <Choice label={choice} value={outcome} options={[ALL, ...outcomes]} onChange={setOutcome} />
      </div>
      {(hasDays ? (["from", "to"] as const) : []).map((name) => (
        <div key={name} className="flex flex-col gap-1">
          <Label htmlFor={`${id}-${name}`} size="small">
            {t(`common.${name}`)}
          </Label>
          <Input id={`${id}-${name}`} name={name} type="date" size="small" />
        </div>
      ))}
      <Button type="submit" size="small" variant="secondary">
        {t("common.search")}
      </Button>
    </form>
  );
}
