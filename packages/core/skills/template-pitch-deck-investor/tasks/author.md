# Authoring Playbook: Institutional Seed/Series A Pitch Deck (10-Slide Standard)

This playbook details the step-by-step procedure for authoring an institutional-quality `Institutional Seed/Series A Pitch Deck (10-Slide Standard)`.

## Execution Sequence

### Phase 1: Context Gathering & Scope Ingestion
- Extract key requirements, stakeholders, timelines, and quantitative targets from user prompts.
- Identify missing data points and ask concise clarifying questions before drafting.

### Phase 2: Structural Outline Creation
- Populate each section defined in `references/blueprint.md`.
- Ensure all required KPIs (MoM Growth %, LTV/CAC, Burn Rate, Gross Margin %, Net Dollar Retention) are computed using concrete mathematical models.

### Phase 3: Engine Delegation (PPTX)
- Invoke the `pptx` skill.
- Generate the file using python scripting within the VM (`run_skill_script`).
- Apply the professional design guidelines and color palette.

### Phase 4: Verification & Artifact Delivery
- Inspect generated preview images or text outlines using the `pptx` tools.
- Deliver the final deliverable path to the user.
