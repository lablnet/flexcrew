# Distributed Log Correlation & Root-Cause Playbook

Operational protocol for isolating incident causes from distributed microservice logs.

---

## 1. Correlation Sequence
1. **Identify the Outage Horizon**: Establish start and end timestamps from incident alerts.
2. **Trace ID Filtering**: Extract `x-trace-id` or `traceparent` header from incoming 500 error requests.
3. **Downstream Cascade Analysis**:
   - Follow the trace ID across microservice hops (API Gateway -> Auth -> Application -> Database).
   - Identify the earliest failing node in the dependency graph.
4. **Blast Radius Measurement**:
   - Quantify total impacted customer IDs, affected IP addresses, and HTTP error code breakdown (500, 502, 503, 504).
