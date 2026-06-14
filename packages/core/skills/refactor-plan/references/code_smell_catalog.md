# Code Smell Catalog & Remediation

- **God Class**: Class with too many responsibilities -> Extract into single-responsibility services.
- **Feature Envy**: Method accessing data of another object more than its own -> Move method to that object.
- **Long Parameter List**: Method accepting > 4 arguments -> Introduce parameter object or DTO.
- **Shotgun Surgery**: Small change requires edits across many files -> Consolidate related logic.

## Code Smell Identification & Refactoring Strategies
- **Long Method (> 30 lines)**: Extract Method with descriptive intention-revealing names.
- **Large Class**: Extract Class separating distinct responsibilities.
- **Primitive Obsession**: Introduce Value Objects with internal domain validation.

### Additional Smells
- **Speculative Generality**: Unused abstract layers -> Inline and simplify (YAGNI).
- **Data Clumps**: Variables always passed together -> Group into cohesive value objects.
