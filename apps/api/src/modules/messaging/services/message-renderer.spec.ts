import { emailHtml, redactedText } from './message-renderer';

describe('emailHtml', () => {
  it('makes paragraphs and a link, and escapes names', () => {
    const html = emailHtml('Hello {{name}},\nwelcome\n\n{{link}}', 'en', {
      name: '<b>"A"</b>',
      link: 'https://shop.example/en/verify-email#token=a&b',
    });
    expect(html).toContain('<p>Hello &lt;b&gt;&quot;A&quot;&lt;/b&gt;,<br>welcome</p>');
    expect(html).toContain(
      '<a href="https://shop.example/en/verify-email#token=a&amp;b" dir="ltr">',
    );
    expect(html).toContain('dir="ltr">');
  });

  it('escapes markup in the template itself', () => {
    expect(emailHtml('<script>x</script>', 'en', {})).not.toContain('<script>');
  });

  it('is right-to-left in Urdu', () => {
    expect(emailHtml('سلام', 'ur', {})).toContain('<html lang="ur" dir="rtl">');
  });
});

describe('redactedText', () => {
  it('keeps codes and links out of the log', () => {
    const text = redactedText('{{code}} {{link}} for {{brand}}', {
      code: '123456',
      link: 'https://x/#token=t',
      brand: 'Storeapp',
    });
    expect(text).not.toMatch(/123456|token/);
    expect(text).toContain('Storeapp');
  });
});
