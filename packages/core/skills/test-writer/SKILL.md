---
name: test-writer
description: Author comprehensive, resilient unit, integration, and property-based test suites covering edge cases, failure modes, and boundary conditions.
agents: [coding, test-runner]
---

# Test Writer Skill

Author robust, deterministic tests adhering strictly to the **Arrange-Act-Assert (AAA)** pattern.

## Core Testing Principles
1. **Determinism**: Never use real network calls, random unsourced numbers, or arbitrary `sleep()` calls. Mock boundaries with explicit fixtures.
2. **Behavior Over Implementation**: Test what the component *does* (observable contracts, returned outputs, state transitions), not private internal implementation details.
3. **Edge Case Coverage Checklist**:
   - Zero, single, and multiple item collections.
   - Boundaries: min integer, max integer, empty strings, extremely long inputs.
   - Fault injection: rejected promises, simulated network dropouts, disk write failures.
   - Idempotency: verify repeating a mutating operation produces identical valid state without duplicating records.

## Vitest / Jest TypeScript Pattern
```typescript
import { describe, it, expect, beforeEach, vi } from 'vitest';

describe('PaymentProcessor', () => {
  let processor: PaymentProcessor;
  let mockGateway: MockPaymentGateway;

  beforeEach(() => {
    mockGateway = new MockPaymentGateway();
    processor = new PaymentProcessor(mockGateway);
  });

  it('atomically credits account when payment succeeds', async () => {
    // Arrange
    const accountId = 'acc_123';
    const amountMinor = 5000;
    mockGateway.charge.mockResolvedValueOnce({ success: true, txnId: 'txn_999' });

    // Act
    const result = await processor.processCredit(accountId, amountMinor, 'USD');

    // Assert
    expect(result.status).toBe('completed');
    expect(result.transactionId).toBe('txn_999');
  });

  it('fails fast and does not alter ledger when gateway rejects card', async () => {
    // Arrange
    mockGateway.charge.mockRejectedValueOnce(new Error('Card declined'));

    // Act & Assert
    await expect(processor.processCredit('acc_123', 5000, 'USD')).rejects.toThrow('Card declined');
  });
});
```
