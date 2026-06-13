# Database Schema Normalization (1NF through 3NF) Playbook

Standard guide for designing normalized, anomaly-free relational database structures.

---

## 1. First Normal Form (1NF): Atomic Values & No Repeating Groups
- Every attribute contains only atomic (indivisible) values. No CSV strings stored in text columns (`"tag1,tag2,tag3"` violates 1NF).
- Every record has a unique primary key identifier.
- No repeating groups or column arrays (`phone_1`, `phone_2`, `phone_3` violates 1NF; use a separate `user_phones` table).

---

## 2. Second Normal Form (2NF): Full Functional Dependency
- Must be in 1NF.
- All non-key attributes must depend on the *entire* primary key, not a subset of a composite primary key.
- Eliminates partial key dependencies.

---

## 3. Third Normal Form (3NF): No Transitive Dependencies
- Must be in 2NF.
- No non-key attribute can depend on another non-key attribute ($A 	o B 	o C$).
- Example: Storing `zip_code`, `city`, and `state` in an `orders` table. Since `city` and `state` depend on `zip_code`, they should be decoupled into a normalized `postal_codes` reference table.

---

## 4. Intentional Denormalization Gates
Denormalization is permitted **only** when guided by verifiable query profiling metrics:
- Pre-computing expensive aggregate metrics (e.g. `cached_balance_cents`) maintained via atomic triggers.
- Read-heavy reporting datamarts where join overhead exceeds disk storage costs.
