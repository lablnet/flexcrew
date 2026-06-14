# Secure Coding Standards Reference

- **Authentication**: Store passwords using Argon2id or bcrypt (cost factor >= 12).
- **Session Tokens**: Issue cryptographically secure random session tokens (32 bytes minimum).
- **Cookies**: Set `HttpOnly; Secure; SameSite=Lax` on all session cookies.
- **CORS**: Never set `Access-Control-Allow-Origin: *` when credentials are permitted.

## Secure Coding Standards Checklist
- Authentication: Argon2id or bcrypt (cost factor >= 12).
- Session Tokens: Cryptographically secure random tokens (32 bytes).
- Cookies: `HttpOnly; Secure; SameSite=Lax`.
- CSP: Disallow `unsafe-inline` and `unsafe-eval`.
