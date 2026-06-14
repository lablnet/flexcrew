# Automated Rollback Runbook

Steps to immediately revert traffic to previous stable release upon error rate spike > 1%.

## Emergency Rollback Runbook (Zero-Downtime)

### Trigger Thresholds
- HTTP 5xx error rate exceeds 0.5% over a 3-minute window.
- P99 API response latency degrades by > 200ms compared to previous baseline.
- Unhandled database deadlock or critical connection pool exhaustion alerts fire.

### Rollback Execution Sequence
1. **Traffic Re-route**: Immediately switch DNS or load balancer target group back to previous green replica tag.
2. **Container Rollback**: Run `kubectl rollout undo deployment/<service>` or trigger one-click Vercel rollback.
3. **Database Health Verification**: Ensure additive columns or expand-phase tables do not break prior code versions.
4. **Post-Mortem Channel**: Open an immediate incident bridge in Slack `#incidents-sev1` and notify lead on-call.
