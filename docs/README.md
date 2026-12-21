# Moduler documentation

## Guides

| Guide | Content |
| --- | --- |

## References

| Reference | Content |
| --- | --- |
| [Backlog](references/backlog.md) | Technical user stories with acceptance criteria, security notes, priority, dependencies and the design decisions they carry |
| [Architecture](references/architecture.md) | Layers, patterns, how the storefront talks to Moduler, trust boundaries, supplier-neutral shipping and order status, story-to-class traceability, platform facts |
| [Database](references/database.md) | Logical data model: entities by area, associations, personal data, protection and retention |

## Diagrams

| Diagram | Image | Source |
| --- | --- | --- |
| Architecture | [images/architecture.png](images/architecture.png) | [diagrams/architecture.puml](diagrams/architecture.puml) |
| Class diagram | [images/class-diagram.png](images/class-diagram.png) | [diagrams/class-diagram.puml](diagrams/class-diagram.puml) |
| Logical data model | [images/logical-data-model.png](images/logical-data-model.png) | [diagrams/logical-data-model.puml](diagrams/logical-data-model.puml) |

To render diagrams:

```sh
make diagrams
```

Or:

```sh
plantuml -tpng -DPLANTUML_LIMIT_SIZE=16384 -o ../images/ docs/diagrams/*.puml
```

The size limit is needed because the class diagram is larger than PlantUML's default 4096-pixel cap.
