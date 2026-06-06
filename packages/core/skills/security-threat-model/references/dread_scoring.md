# DREAD Security Risk Quantification Framework

Calculates a numerical risk score (1.0 to 10.0) to prioritize vulnerability remediation:

$$\text{Risk Score} = \frac{\text{Damage} + \text{Reproducibility} + \text{Exploitability} + \text{Affected Users} + \text{Discoverability}}{5}$$

| Parameter | Low (1-3) | Medium (4-6) | High (7-10) |
|---|---|---|---|
| **Damage Potential** | Leaks non-sensitive metadata | Leaks customer PII or temporary service degradation | Full system takeover, database wipe, or private key loss |
| **Reproducibility** | Intermittent; requires complex timing / race condition | Reproducible under specific configurations | 100% reproducible with simple script |
| **Exploitability** | Requires high privilege, physical access, or advanced zero-day | Requires standard authenticated user account | Trivial; unauthenticated curl command |
| **Affected Users** | Individual isolated user | Specific tenant or feature group | All system users and tenants |
| **Discoverability** | Buried in compiled binary; obscure logic | Visible in public API schema | Obvious in client source code or URL parameter |
