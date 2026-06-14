# Comprehensive Test Generation Playbook

Standard guidelines for writing robust, deterministic, maintainable test suites.

---

## 1. The Arrange-Act-Assert (AAA) Discipline

Every unit and integration test must follow three explicit visual blocks:

```typescript
test("calculates discounted enterprise invoice total with tax", () => {
  // 1. Arrange: Setup isolated inputs and dependencies
  const lineItems = [{ amountCents: 10000, quantity: 2 }];
  const discountRate = 0.10; // 10%
  const taxRate = 0.08;      // 8%

  // 2. Act: Invoke the pure domain calculation
  const totalCents = calculateInvoiceTotal(lineItems, discountRate, taxRate);

  // 3. Assert: Verify post-conditions and exact outputs
  expect(totalCents).toBe(19440); // (20,000 * 0.90) * 1.08 = 19,440
});
```

---

## 2. Test Quality Invariants
1. **Zero Flakiness**: Tests must not rely on real network calls, real wall-clock timeouts (`setTimeout`), or ambient environmental state.
2. **One Logical Concept per Test**: Each test should verify a single behavior or failure scenario.
3. **Descriptive Intent**: Test names should read like an executable specification: `"rejects payment when card expiration is in the past"`.
