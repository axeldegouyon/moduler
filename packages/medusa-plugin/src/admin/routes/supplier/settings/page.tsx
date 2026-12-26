import { defineRouteConfig } from "@medusajs/admin-sdk";
import { Button, Switch, Text, usePrompt } from "@medusajs/ui";
import type { SettingDefinition } from "@modulerjs/config";
import type { AdminTextKey } from "@modulerjs/languages/admin";
import { useId } from "react";
import { api, useAction, useApi } from "../../../lib/api";
import { readField, SchemaFormField, SchemaValue } from "../../../lib/schema-fields";
import { useText } from "../../../lib/text";
import { DataTable, FormDrawer, Panel, Ready } from "../../../lib/ui";

interface Setting extends SettingDefinition {
  value: unknown;
  locked: "NEEDS_STRIPE" | null;
  updated_at: string | null;
}

interface Settings {
  settings: Setting[];
  currencies: string[];
}

interface GroupProps {
  name: string;
  settings: Setting[];
  currencies: string[];
  isSaving: boolean;
  /** Save some values; false when they were refused. */
  save: (values: Record<string, unknown>) => Promise<boolean>;
}

const FLAGS = "flags";
/** Its defaults are samples: a store has nothing to go back to. */
const IDENTITY = "identity";
/** The features whose end changes something for people who already use them. */
const WARNINGS: Readonly<Record<string, readonly [AdminTextKey, AdminTextKey]>> = {
  "flags.subscriptions": ["settings.subscriptionsOffTitle", "settings.subscriptionsOff"],
  "flags.affiliates": ["settings.affiliatesOffTitle", "settings.affiliatesOff"],
};

const isSame = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
const labelOf = (key: string) => `setting.${key}` as AdminTextKey;

/** One feature, on or off. */
function Feature({ setting, isSaving, save }: { setting: Setting } & Omit<GroupProps, "settings">) {
  const { key, value, locked } = setting;
  const { t } = useText();
  const id = useId();
  const prompt = usePrompt();
  const toggle = async (isOn: boolean) => {
    const warning = WARNINGS[key];
    if (!isOn && warning) {
      const [title, description] = warning;
      const confirmText = t("settings.turnOff");
      const isSure = await prompt({ title: t(title), description: t(description), confirmText });
      if (!isSure) return;
    }
    await save({ [key]: isOn });
  };
  return (
    <div className="flex items-center justify-between gap-4 px-6 py-4">
      <div>
        <label htmlFor={id}>{t(labelOf(key))}</label>
        {locked && (
          <Text id={`${id}-locked`} size="small" className="text-ui-fg-subtle">
            {t("settings.needsStripe")}
          </Text>
        )}
      </div>
      <Switch
        id={id}
        checked={value === true && !locked}
        disabled={isSaving || locked !== null}
        aria-describedby={locked ? `${id}-locked` : undefined}
        onCheckedChange={toggle}
      />
    </div>
  );
}

/** The settings of one topic, and the form that changes them. */
function Group({ name, settings, currencies, isSaving, save }: GroupProps) {
  const { t, dateTime } = useText();
  const title = t(`settingGroup.${name}` as AdminTextKey);
  const submit = async (_values: unknown, form: HTMLFormElement) => {
    const data = new FormData(form);
    const changes = settings.flatMap((setting) => {
      const value = readField(data, setting, currencies);
      return isSame(value, setting.value) ? [] : [[setting.key, value]];
    });
    return changes.length === 0 || save(Object.fromEntries(changes));
  };
  return (
    <Panel
      title={title}
      actions={
        <FormDrawer button={t("common.edit")} title={title} onSubmit={submit}>
          {settings.map((setting) => (
            <SchemaFormField
              key={setting.key}
              field={setting}
              label={t(labelOf(setting.key))}
              value={setting.value}
              currencies={currencies}
            />
          ))}
        </FormDrawer>
      }
    >
      <DataTable
        rows={settings}
        empty=""
        rowKey={({ key }) => key}
        columns={[
          { label: t("settings.setting"), cell: ({ key }) => t(labelOf(key)) },
          {
            label: t("settings.value"),
            cell: (setting) => <SchemaValue field={setting} value={setting.value} />,
          },
          { label: t("common.updated"), cell: ({ updated_at }) => dateTime(updated_at) },
          {
            label: t("common.actions"),
            cell: ({ key, value, default: initial }) =>
              name !== IDENTITY &&
              !isSame(value, initial) && (
                <Button
                  size="small"
                  variant="secondary"
                  disabled={isSaving}
                  aria-label={t("settings.resetLabel", { setting: t(labelOf(key)) })}
                  onClick={() => save({ [key]: null })}
                >
                  {t("settings.reset")}
                </Button>
              ),
          },
        ]}
      />
    </Panel>
  );
}

/** What the operators choose about their store, by topic. */
export default function SettingsPage() {
  const { t } = useText();
  const loaded = useApi<Settings>("settings");
  const { isRunning, run } = useAction(loaded.reload);
  const save = (values: Record<string, unknown>) =>
    run(() => api("settings", { method: "POST", body: { values } }), t("settings.saved"));
  return (
    <div className="flex flex-col gap-3">
      <Text className="text-ui-fg-subtle">{t("settings.intro")}</Text>
      <Ready of={loaded}>
        {({ settings, currencies }) => {
          const names = [...new Set(settings.map(({ key }) => key.split(".")[0]!))];
          return names.map((name) => {
            const shared = { name, currencies, isSaving: isRunning, save };
            const group = settings.filter(({ key }) => key.startsWith(`${name}.`));
            if (name !== FLAGS) return <Group key={name} settings={group} {...shared} />;
            return (
              <Panel key={name} title={t("settingGroup.flags")}>
                {group.map((setting) => (
                  <Feature key={setting.key} setting={setting} {...shared} />
                ))}
              </Panel>
            );
          });
        }}
      </Ready>
    </div>
  );
}

export const config = defineRouteConfig({ label: "menu.settings", translationNs: "moduler" });
