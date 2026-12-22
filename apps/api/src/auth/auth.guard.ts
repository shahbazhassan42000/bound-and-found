import {
  type CanActivate,
  type ExecutionContext,
  ForbiddenException,
  Inject,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { fromNodeHeaders } from 'better-auth/node';
import {
  PublicRoute,
  Roles,
  type SessionUser,
  type SignedInRequest,
} from '../common/access.js';
import { env } from '../config/env.js';
import type { Auth } from './auth.js';
import { AUTH } from './auth.token.js';

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

/** Every route needs a signed-in person unless it says otherwise. */
@Injectable()
export class AuthGuard implements CanActivate {
  constructor(
    @Inject(AUTH) private readonly auth: Auth,
    private readonly reflector: Reflector,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest<SignedInRequest>();
    const targets = [context.getHandler(), context.getClass()];

    // Cookies travel with cross-site form posts in some browsers, so a change
    // must come from one of our own pages.
    const { origin } = request.headers;
    if (
      !SAFE_METHODS.has(request.method) &&
      origin &&
      !env.trustedOrigins.includes(origin)
    ) {
      throw new ForbiddenException('That request came from another site');
    }

    if (this.reflector.getAllAndOverride(PublicRoute, targets)) return true;

    // Read from the database each time, so a role change applies at once.
    const session = await this.auth.api.getSession({
      headers: fromNodeHeaders(request.headers),
    });
    const user = session?.user as SessionUser | undefined;
    if (!user?.emailVerified || user.haltedAt) {
      throw new UnauthorizedException('Sign in to continue');
    }
    request.user = user;

    const roles = this.reflector.getAllAndOverride(Roles, targets);
    if (roles && !roles.includes(user.role)) {
      throw new ForbiddenException('Your account cannot do that');
    }
    return true;
  }
}
