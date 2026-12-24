# Moduler documentation

## Guides

| Guide | Content |
| --- | --- |
| [Open a store](guides/open-a-store.md) | From the starter to a store of your brand that takes payments |
| [Change the settings](guides/settings.md) | Environment variables, languages, several stores with the same images |
| [Connect a supplier](guides/supplier-adapter.md) | Write, test and install a supplier adapter |
| [Add a payment provider](guides/payment-provider.md) | A provider other than Stripe and PayPal |
| [Emails and campaigns](guides/emails.md) | SMTP, Dittofeed or another service; texts and campaigns |
| [Analytics and advertising](guides/analytics.md) | Umami, replays, Meta, another tool, outgoing webhooks |
| [Run a store](guides/operations.md) | Server, updates, backups, monitoring, operators, how long data is kept |
| [Change and release Moduler](guides/release-moduler.md) | Checks, local trial, publication of the packages |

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
