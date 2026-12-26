# Moduler documentation

## Guides

| Guide | Content |
| --- | --- |
| [Open a store](guides/open-a-store.md) | From the starter to a store of your brand that takes payments |
| [Change the settings](guides/settings.md) | The settings of the admin, of the config file and of `.env`, and where each one is |
| [Pages, blog and pictures](guides/pages.md) | The page editor, legal pages, the media library, search engines, old addresses |
| [Themes](guides/themes.md) | Choose, change and write a theme: what it receives and what it must provide |
| [Languages](guides/languages.md) | Choose, change and add languages |
| [Connect a supplier](guides/supplier-adapter.md) | Write, test and install a supplier adapter |
| [Invoices, VAT and disputes](guides/invoices-and-disputes.md) | Numbering, credit notes, export per country, contested payments |
| [Emails and campaigns](guides/emails.md) | SMTP, Dittofeed; texts and campaigns |
| [Analytics and advertising](guides/analytics.md) | Umami, replays, Meta, Google Ads, outgoing webhooks |
| [Connect another service](guides/integrations.md) | An integration of your own: email, marketing, analytics or payment |
| [Run a store](guides/operations.md) | Server, updates, backups, monitoring, accounts and roles, logs, how long data is kept |

## References

| Reference | Content |
| --- | --- |
| [Backlog](references/Backlog.md) | Technical user stories with acceptance criteria, security notes, priority, dependencies and design rules |
| [Architecture](references/Architecture.md) | Languages, users, actors and how they communicate, trust boundaries, modules, patterns, file structure |
| [Database](references/Database.md) | Logical data model: entities by area, personal data and its retention, access, conventions |

## Diagrams

| Diagram | Image | Source |
| --- | --- | --- |
| Architecture | [images/architecture.png](images/architecture.png) | [diagrams/architecture.puml](diagrams/architecture.puml) |
| Class diagram | [images/class-diagram.png](images/class-diagram.png) | [diagrams/class-diagram.puml](diagrams/class-diagram.puml) |
| Logical data model | [images/logical-data-model.png](images/logical-data-model.png) | [diagrams/logical-data-model.puml](diagrams/logical-data-model.puml) |

Render diagrams with:

```sh
plantuml -tpng -DPLANTUML_LIMIT_SIZE=16384 -o ../images/ docs/diagrams/*.puml
```

The size limit is needed because the class diagram is larger than PlantUML's default 4096-pixel cap.
