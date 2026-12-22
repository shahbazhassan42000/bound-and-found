import { createParamDecorator, type ExecutionContext } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { Request } from 'express';
import type { Role } from '../contract.js';

/** The signed-in person, as loaded from the database for this request. */
export interface SessionUser {
  id: string;
  name: string;
  email: string;
  emailVerified: boolean;
  role: Role;
  locationId: number | null;
  notificationsSeenAt: Date;
  haltedAt?: Date | null;
}

export type SignedInRequest = Request & { user?: SessionUser };

export const PublicRoute = Reflector.createDecorator<boolean>();
export const Roles = Reflector.createDecorator<Role[]>();

/** Anyone may call this, signed in or not. */
export const Public = () => PublicRoute(true);
/** Librarians and admins. They can borrow too, so nothing is for readers only. */
export const StaffOnly = () => Roles(['admin', 'librarian']);
export const AdminOnly = () => Roles(['admin']);

export const CurrentUser = createParamDecorator(
  (_: unknown, context: ExecutionContext): SessionUser => {
    const { user } = context.switchToHttp().getRequest<SignedInRequest>();
    if (!user) throw new Error('CurrentUser used on a public route');
    return user;
  },
);
