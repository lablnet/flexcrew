/** Inspect visible access gates without reading input values or attempting to solve a challenge. */
export function detectAccessGate(
  includeOffscreen = false
): { kind: 'login' | 'captcha'; message: string } | null {
  /** Limit gate detection to displayed elements; off-screen contact-form widgets do not gate extraction. */
  function visible(element: Element): boolean {
    const rect = element.getBoundingClientRect();
    const style = getComputedStyle(element);
    return (
      rect.width > 0 &&
      rect.height > 0 &&
      style.visibility !== 'hidden' &&
      style.display !== 'none' &&
      (includeOffscreen ||
        (rect.bottom > 0 && rect.right > 0 && rect.top < innerHeight && rect.left < innerWidth))
    );
  }
  const title = document.title.toLowerCase();
  const text = (document.body?.innerText ?? '').slice(0, 6000).toLowerCase();
  const challenge =
    /verify (?:that )?you(?:'re| are) human|checking your browser|complete the (?:captcha|security check)|security verification/.test(
      text
    ) || /just a moment|security check|verify.*human|attention required/.test(title);
  const captchaFrame = [...document.querySelectorAll('iframe')].some(
    (frame) => visible(frame) && /recaptcha|hcaptcha|challenges\.cloudflare\.com/.test(frame.src)
  );
  if (challenge && (captchaFrame || text.length < 2500))
    return {
      kind: 'captcha',
      message:
        'Please complete the verification in the browser, then choose Continue. The agent will not solve the challenge or read your credentials.',
    };
  for (const form of document.querySelectorAll('form')) {
    if (!visible(form)) continue;
    const content = (form.innerText + ' ' + form.getAttribute('action')).toLowerCase();
    if (
      [...form.querySelectorAll('input[autocomplete="one-time-code"],input[name*="otp" i]')].some(
        visible
      ) &&
      /verification|code|two.factor|authenticate/.test(content + ' ' + title)
    )
      return {
        kind: 'login',
        message:
          'Please finish the two-factor sign-in step directly in the browser, then choose Continue.',
      };
    const password = [...form.querySelectorAll('input[type="password"]')].some(visible);
    const identity = [
      ...form.querySelectorAll(
        'input[type="email"],input[autocomplete="username"],input[name="username"],input[name="email"]'
      ),
    ].some(visible);
    const signIn = /sign[ -]?in|log[ -]?in|authenticate/.test(content + ' ' + title);
    const registration =
      /sign[ -]?up|create (?:an? )?account|register|reset password|forgot password/.test(content) &&
      !signIn;
    if (
      !registration &&
      ((password && (signIn || identity)) ||
        (identity && signIn && /continue|next|sign[ -]?in|log[ -]?in/.test(content)))
    )
      return {
        kind: 'login',
        message:
          'Please sign in directly in the browser, including any two-factor step, then choose Continue. Your login details stay out of chat and recorded templates.',
      };
  }
  return null;
}
