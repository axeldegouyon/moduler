# Moduler documentation

## Guides

| Guide | Content |
| --- | --- |
| [Open a store](guides/open-a-store.md) | Create a new store from the starter: config, catalog, pages, views |
| [Add a supplier adapter](guides/add-a-supplier-adapter.md) | Connect a store's supplier through the supplier port |

## References

| Reference | Content |
| --- | --- |
| [Backlog](references/backlog.md) | Technical user stories with acceptance criteria, security notes, priority, dependencies and the design decisions they carry |
| [Architecture](references/architecture.md) | Layers, patterns, how the storefront talks to Moduler, trust boundaries, supplier-neutral shipping and order status, story-to-class traceability, platform facts |
| [Database](references/database.md) | Logical data model: entities by area, associations, personal data, protection and retention |

## Diagrams

| Diagram | Image | Source |
| --- | --- | --- |
| Class diagram | [images/class-diagram.png](images/class-diagram.png) | [diagrams/class-diagram.puml](diagrams/class-diagram.puml) |
| Logical data model | [images/logical-data-model.png](images/logical-data-model.png) | [diagrams/logical-data-model.puml](diagrams/logical-data-model.puml) |
| Storefront communication | [images/storefront-communication.png](images/storefront-communication.png) | [diagrams/storefront-communication.puml](diagrams/storefront-communication.puml) |

To render diagrams:

```sh
make diagrams
```

Or:

```sh
plantuml -tpng -DPLANTUML_LIMIT_SIZE=16384 -o docs/images/ docs/diagrams/*.puml
```

The size limit is needed because the class diagram is larger than PlantUML's default 4096-pixel cap.
