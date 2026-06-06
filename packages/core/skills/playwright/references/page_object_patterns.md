# Playwright Page Object Model (POM) Standards

Encapsulate DOM structure and page operations into dedicated TypeScript or Python classes:

```python
class LoginPage:
    def __init__(self, page):
        self.page = page
        self.username_input = page.get_by_label("Email address")
        self.password_input = page.get_by_label("Password")
        self.login_button = page.get_by_role("button", name="Sign in")
        self.error_message = page.get_by_role("alert")

    def navigate(self):
        self.page.goto("/login")

    def login(self, username, password):
        self.username_input.fill(username)
        self.password_input.fill(password)
        self.login_button.click()
```
