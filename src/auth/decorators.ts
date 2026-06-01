import { createParamDecorator, ExecutionContext, SetMetadata } from '@nestjs/common';
import type { Tenant } from '../entities/tenant.entity.js';

export const CurrentTenant = createParamDecorator(
  (_data: unknown, ctx: ExecutionContext): Tenant => {
    const request = ctx.switchToHttp().getRequest();
    return request.tenant as Tenant;
  },
);

export const IS_PUBLIC_KEY = 'isPublic';
export const Public = () => SetMetadata(IS_PUBLIC_KEY, true);
