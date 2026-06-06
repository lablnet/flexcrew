# Authoring Playbook: Scientific A/B Test & Experimentation Analysis

This playbook details the step-by-step procedure for authoring an institutional-quality `Scientific A/B Test & Experimentation Analysis`.

## Execution Sequence

### Phase 1: Context Gathering & Scope Ingestion
- Extract key requirements, stakeholders, timelines, and quantitative targets from user prompts.
- Identify missing data points and ask concise clarifying questions before drafting.

### Phase 2: Structural Outline Creation
- Populate each section defined in `references/blueprint.md`.
- Ensure all required KPIs (Relative Lift %, p-value (< 0.05), Guardrail Metric Drift, Power (80%+)) are computed using concrete mathematical models.

### Phase 3: Engine Delegation (DOCX)
- Invoke the `docx` skill.
- Generate the file using python scripting within the VM (`run_skill_script`).
- Apply the professional design guidelines and color palette.

### Phase 4: Verification & Artifact Delivery
- Inspect generated preview images or text outlines using the `docx` tools.
- Deliver the final deliverable path to the user.
