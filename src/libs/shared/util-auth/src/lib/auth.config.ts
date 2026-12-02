import { InjectionToken } from '@angular/core';
import type { UserRole } from '@field-service/shared/api-models';

/** The role an app is built for. A user with another role cannot enter it. */
export const APP_ROLE = new InjectionToken<UserRole>('APP_ROLE');

export const LOGIN_URL = '/login';
