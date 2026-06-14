# Standard Invoice Data Model Schema

```json
{
  "vendor": { "name": "string", "tax_id": "string", "address": "string" },
  "customer": { "name": "string", "tax_id": "string", "address": "string" },
  "invoice_number": "string",
  "issue_date": "YYYY-MM-DD",
  "due_date": "YYYY-MM-DD",
  "currency": "USD",
  "line_items": [
    { "description": "string", "quantity": 1, "unit_price": 0.0, "total": 0.0 }
  ],
  "subtotal": 0.0,
  "tax_total": 0.0,
  "total_due": 0.0
}
```
