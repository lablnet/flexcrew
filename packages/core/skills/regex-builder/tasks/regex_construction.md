# Regular Expression Construction & Optimization Playbook

Guidelines for building secure, readable, ReDoS-safe regular expressions.

---

## 1. Step-by-Step Construction
1. **Define Positive & Negative Boundaries**: Clearly specify valid inputs and representative invalid inputs that must be rejected.
2. **Anchor Inputs**: Always start with `^` and end with `$` when validating tokens or data formats.
3. **Eliminate Catastrophic Backtracking**:
   - Never nest quantifiers: reject `(a+)+`, `(x*)*`.
   - Ensure overlapping alternatives cannot match the same token: prefer `(a|b)+` over `(a+|b+)+`.
4. **Document Intent with Verbose / Extended Mode (`/x`)**:
   - Break complex patterns into commented lines:
     ```python
     pattern = re.compile(r"""
         ^
         [a-zA-Z0-9._%+-]+   # local part
         @
         [a-zA-Z0-9.-]+      # domain
         \.
         [a-zA-Z]{2,}        # top-level domain
         $
     """, re.VERBOSE)
     ```
