import { signedInGuard, signedOutGuard } from '@field-service/shared/util-auth';
import { appRoutes } from './app.routes';

describe('appRoutes', () => {
  it('opens the login page only for a signed-out user', () => {
    const login = appRoutes.find((route) => route.path === 'login');

    expect(login?.canActivate).toEqual([signedOutGuard]);
  });

  it('puts every screen behind the signed-in guard', () => {
    const screens = appRoutes.filter((route) => route.path !== 'login' && !route.redirectTo);

    expect(screens.length).toBeGreaterThan(0);
    for (const screen of screens) {
      expect(screen.canActivate).toContain(signedInGuard);
    }
  });
});
