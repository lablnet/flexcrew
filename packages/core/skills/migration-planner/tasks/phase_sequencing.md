# Zero-Downtime Migration Playbook

Sequencing schema and infrastructure transitions using expand-and-contract patterns.

## Detailed Migration Sequencing Playbook

### Step-by-Step Transition Plan
1. **Additive Phase (Week 1)**:
   - Add new table or column as nullable.
   - Run verification test ensuring old application instances continue to operate without syntax errors.
2. **Dual-Writing Phase (Week 2)**:
   - Deploy code that writes simultaneously to legacy and new targets inside a database transaction.
   - Any failure in dual-writing must be logged and monitored.
3. **Data Backfill Phase (Week 2-3)**:
   - Run asynchronous batch backfill jobs during off-peak hours.
   - Verify row count parity and checksum hashes between legacy and migrated datasets.
4. **Read Cutover (Week 3)**:
   - Toggle feature flag directing 100% of read queries to the new schema.
   - Monitor error rates and latency for 48 hours.
5. **Contract & Deprecation (Week 4)**:
   - Remove legacy write paths from application code.
   - Drop deprecated column or table.
