import { renderStaffEmail, staffEmailLink, StaffEmailTemplate } from './staff-emails';

describe('staff emails', () => {
  const input = {
    brandName: 'Zaiqa <Store>',
    fullName: 'Ayesha "Ash" Khan',
    link: 'https://shop.example.pk/en/admin/accept-invite#token=abc',
  };

  it.each(Object.values(StaffEmailTemplate))('%s renders in both languages', (template) => {
    for (const locale of ['en', 'ur'] as const) {
      const email = renderStaffEmail(template, locale, input);
      expect(email.subject).toContain('Zaiqa <Store>');
      expect(email.text).toContain(input.link);
      expect(email.text).not.toMatch(/\{\w+\}/);
      expect(email.html).toContain(`dir="${locale === 'ur' ? 'rtl' : 'ltr'}"`);
    }
  });

  it('escapes names in the HTML', () => {
    const { html } = renderStaffEmail(StaffEmailTemplate.INVITE, 'en', input);
    expect(html).toContain('Ayesha &quot;Ash&quot; Khan');
    expect(html).toContain('Zaiqa &lt;Store&gt;');
    expect(html).not.toContain('<Store>');
  });

  it('uses Western digits in Urdu', () => {
    const { text } = renderStaffEmail(StaffEmailTemplate.INVITE, 'ur', input);
    expect(text).toContain('72');
    expect(text).not.toMatch(/[\u06F0-\u06F9\u0660-\u0669]/);
  });

  it('puts the token in the URL fragment so it stays out of server logs', () => {
    expect(
      staffEmailLink('https://shop.example.pk/', StaffEmailTemplate.PASSWORD_RESET, 'ur', 'tok_1'),
    ).toBe('https://shop.example.pk/ur/admin/reset-password#token=tok_1');
  });
});
