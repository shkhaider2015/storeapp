import { adminRedirect, loginPath, safeAdminNext } from './admin-paths';

const signedIn = { has: (name: string) => name === 'sa_csrf' };
const signedOut = { has: () => false };

describe('adminRedirect (proxy)', () => {
  it('sends signed-out visitors to sign in, keeping the page and query', () => {
    expect(adminRedirect('/en/admin/staff', '?page=2', signedOut)).toBe(
      '/en/admin/login?next=%2Fen%2Fadmin%2Fstaff%3Fpage%3D2',
    );
    expect(adminRedirect('/ur/admin', '', signedOut)).toBe('/ur/admin/login?next=%2Fur%2Fadmin');
  });

  it('lets the signed-out pages and signed-in visitors through', () => {
    for (const page of ['login', 'forgot-password', 'reset-password', 'accept-invite']) {
      expect(adminRedirect(`/en/admin/${page}`, '', signedOut)).toBeNull();
    }
    expect(adminRedirect('/en/admin/staff', '', signedIn)).toBeNull();
  });

  it('ignores paths outside the admin', () => {
    expect(adminRedirect('/en', '', signedOut)).toBeNull();
    expect(adminRedirect('/en/adminx', '', signedOut)).toBeNull();
    expect(adminRedirect('/fr/admin', '', signedOut)).toBeNull();
  });
});

describe('loginPath', () => {
  it('adds an encoded next only when given', () => {
    expect(loginPath('ur')).toBe('/ur/admin/login');
    expect(loginPath('en', '/en/admin?x=1')).toBe('/en/admin/login?next=%2Fen%2Fadmin%3Fx%3D1');
  });
});

describe('safeAdminNext (after sign-in)', () => {
  it('accepts same-locale admin paths', () => {
    expect(safeAdminNext('en', '/en/admin/staff?page=2')).toBe('/en/admin/staff?page=2');
    expect(safeAdminNext('ur', '/ur/admin')).toBe('/ur/admin');
    expect(safeAdminNext('en', '/en/admin#top')).toBe('/en/admin#top');
  });

  it.each([
    [null],
    [''],
    ['https://evil.example/en/admin'],
    ['//evil.example/en/admin'],
    ['/\\evil.example'],
    ['/en/admin/\\evil.example'],
    ['/en/adminx'],
    ['/en'],
    ['/ur/admin/staff'],
    ['/en/admin/login'],
    ['/en/admin/login?next=/en/admin'],
    ['/en/admin/ staff'],
    ['javascript:alert(1)'],
  ])('falls back to the admin home for %p', (next) => {
    expect(safeAdminNext('en', next)).toBe('/en/admin');
  });
});
