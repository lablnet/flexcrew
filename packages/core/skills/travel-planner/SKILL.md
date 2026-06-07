---
name: travel-planner
description: Plan a practical itinerary with route order, travel time, opening-hour checks, budget assumptions, and return-time constraints.
agents: [cowork]
runtime: none
allowed-tools: [read_file, write_file, edit_file]
---

# Travel Itinerary Optimization & Logistics Skill


## Workflow

1. Establish dates, starting point, transport, interests, and hard return-time constraints.
2. Read tasks/itinerary_optimization.md; verify time-sensitive access, opening hours, travel conditions, and prices with available sources.
3. Include travel buffers and fallback stops. Mark estimates and unverified details; planning does not book or pay for anything.

## 2. Package Structure
- `tasks/itinerary_optimization.md`: Primary step-by-step task playbook.
- `references/`: Supporting rubrics, schemas, and specifications.
