# Diagram Playbook: Mermaid & Architecture Schematics

Guides authoring clear, readable Mermaid and Graphviz diagrams for documentation and slide decks.

## Best Practices
1. **Flowcharts**:
   - Use `flowchart TD` or `flowchart LR`.
   - Always quote labels containing special characters: `id["Step (Details)"]`.
   - Use semantic styling classes: `.success`, `.critical`, `.storage`.
2. **Sequence Diagrams**:
   - Keep interactions under 10 messages per diagram.
   - Use `autonumber` and `par` / `alt` blocks cleanly.
3. **Entity Relationship**:
   - Express exact cardinalities (`||--o{`, `}|..|{`).
