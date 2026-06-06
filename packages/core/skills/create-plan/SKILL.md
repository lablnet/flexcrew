---
name: create-plan
description: Break down complex user objectives into structured, verifiable task execution roadmaps with milestones, failure risks, and testing checkpoints.
agents: [coding, cowork]
---

# Task Planning & Execution Roadmap Skill

Break down ambiguous, complex user tasks into crisp, sequential execution phases before touching code or creating deliverables.

## 5-Phase Planning Architecture

```markdown
# TASK PLAN: [Feature / Objective Name]

## 1. Intent & Scope Definition
- What is the explicit target deliverable?
- What are the success criteria and constraints?

## 2. Technical Dependencies & Pre-Flight Checks
- Required packages, database migrations, or environment variables.
- Verification of existing baseline behavior via tests.

## 3. Step-by-Step Implementation Sequence
- **Step 1: Core Domain Models & Schemas**: Define types, interfaces, and database entities.
- **Step 2: Service Logic & Adapters**: Implement business invariants and external connectors.
- **Step 3: Tool / API / UI Binding**: Wire services into agent tools or renderer views.
- **Step 4: Verification & Automated Tests**: Author unit and integration tests.

## 4. Failure Modes & Rollback Strategy
- What could break in edge cases?
- How do we recover if tests fail or dependencies are unavailable?

## 5. Verification Checklist
- [ ] TypeScript compilation (`tsc --noEmit`).
- [ ] Unit test pass rate.
- [ ] User review and deliverable inspection.
```
