# Internationalization Standards

- Never concatenate translated string fragments.
- Support localized date, number, and currency formatting via `Intl` APIs.

## Internationalization Best Practices
- Never concatenate translated string fragments.
- Support localized date, number, and currency formatting via `Intl` APIs.
- Use logical CSS properties (`margin-inline-start`) for RTL language support.

### Cultural Adaptation Rules
- Verify text expansion allowances: German and French copy typically expands 20-30% compared to English.
- Use ICU MessageFormat for pluralization and gender-aware formatting.
- Respect locale-specific conventions for date formatting and currency symbols.
