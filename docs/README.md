# Moduler documentation

## Guides

| Guide | Content |
| --- | --- |

## References

| Reference | Content |
| --- | --- |
| [Backlog](references/backlog.md) | Technical user stories with acceptance criteria, security notes, priority, dependencies and design rules |
| [Architecture](references/architecture.md) | Languages, users, actors and how they communicate, trust boundaries, modules, patterns, file structure |
| [Database](references/database.md) | Logical data model: entities by area, associations, personal data, protection and retention |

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
