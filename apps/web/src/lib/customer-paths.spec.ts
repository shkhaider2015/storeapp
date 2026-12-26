import { accountRedirect, customerLoginPath, safeStoreNext } from './customer-paths';

const signedIn = { has: (name: string) => name === 'sa_customer_csrf' };
const staffOnly = { has: (name: string) => name === 'sa_csrf' };

describe('accountRedirect (proxy)', () => {
  it('sends visitors without a customer session to sign in, keeping the page', () => {
    expect(accountRedirect('/en/account', '', staffOnly)).toBe('/en/login?next=%2Fen%2Faccount');
    expect(accountRedirect('/ur/account/addresses', '?a=1', staffOnly)).toBe(
      '/ur/login?next=%2Fur%2Faccount%2Faddresses%3Fa%3D1',
    );
  });

  it('lets customers and every other page through', () => {
    expect(accountRedirect('/en/account', '', signedIn)).toBeNull();
    for (const path of ['/en', '/en/accounts', '/en/login', '/en/admin', '/fr/account']) {
      expect(accountRedirect(path, '', staffOnly)).toBeNull();
    }
  });
});

describe('safeStoreNext (after sign-in)', () => {
  it.each([['/en/account/addresses'], ['/en/p/linen-kurta?size=m'], ['/en']])(
    'accepts %p',
    (next) => expect(safeStoreNext('en', next)).toBe(next),
  );

  it.each([
    [null],
    [''],
    ['https://evil.example/en'],
    ['//evil.example/en'],
    ['/\\evil.example'],
    ['/en\\@evil.example'],
    ['/en evil'],
    ['/english'],
    ['/ur/account'],
    ['/en/admin/staff'],
    ['/en/login?next=/en/login'],
    ['/en/verify-email'],
    ['javascript:alert(1)'],
  ])('falls back to the account for %p', (next) => {
    expect(safeStoreNext('en', next)).toBe('/en/account');
  });
});

it('customerLoginPath adds an encoded next only when given', () => {
  expect(customerLoginPath('ur')).toBe('/ur/login');
  expect(customerLoginPath('en', '/en/account?x=1')).toBe('/en/login?next=%2Fen%2Faccount%3Fx%3D1');
});
