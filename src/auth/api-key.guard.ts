import {
  Injectable,
  CanActivate,
  ExecutionContext,
  UnauthorizedException,
  Logger,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import * as crypto from 'crypto';
import { Tenant } from '../entities/tenant.entity.js';

@Injectable()
export class ApiKeyGuard implements CanActivate {
  private readonly logger = new Logger(ApiKeyGuard.name);

  constructor(
    @InjectRepository(Tenant)
    private readonly tenantRepository: Repository<Tenant>,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest();
    const apiKey = request.headers['x-api-key'] as string | undefined;

    if (!apiKey) {
      throw new UnauthorizedException('API key is required');
    }

    const hash = crypto.createHash('sha256').update(apiKey).digest('hex');

    const tenants = await this.tenantRepository.find();

    let matchedTenant: Tenant | null = null;

    for (const tenant of tenants) {
      const hashBuffer = Buffer.from(hash, 'hex');
      const storedBuffer = Buffer.from(tenant.apiKeyHash, 'hex');

      if (hashBuffer.length === storedBuffer.length) {
        try {
          if (crypto.timingSafeEqual(hashBuffer, storedBuffer)) {
            matchedTenant = tenant;
            break;
          }
        } catch {
          // Length mismatch or other error; continue
        }
      }
    }

    if (!matchedTenant) {
      this.logger.warn('Invalid API key attempt');
      throw new UnauthorizedException('Invalid API key');
    }

    request.tenant = matchedTenant;
    return true;
  }
}
