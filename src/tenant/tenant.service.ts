import {
  Injectable,
  NotFoundException,
  Logger,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import * as crypto from 'crypto';
import { Tenant } from '../entities/tenant.entity.js';

@Injectable()
export class TenantService {
  private readonly logger = new Logger(TenantService.name);

  constructor(
    @InjectRepository(Tenant)
    private readonly tenantRepository: Repository<Tenant>,
  ) {}

  async create(name: string): Promise<{ tenant: Tenant; apiKey: string }> {
    const apiKey = crypto.randomBytes(32).toString('hex');
    const apiKeyHash = crypto.createHash('sha256').update(apiKey).digest('hex');

    const tenant = this.tenantRepository.create({
      name,
      apiKeyHash,
      config: {
        welcomeMessage: `Welcome to ${name} support! How can I help you today?`,
        features: {
          fileAttachments: false,
          csatEnabled: true,
          escalationEnabled: true,
        },
        theme: {
          primaryColor: '#2563eb',
          fontFamily: 'Inter, sans-serif',
          widgetPosition: 'bottom-right',
        },
        allowedOrigins: ['*'],
      },
    });

    const savedTenant = await this.tenantRepository.save(tenant);
    this.logger.log(`Tenant created: ${savedTenant.id} (${name})`);

    return { tenant: savedTenant, apiKey };
  }

  async findById(id: string): Promise<Tenant> {
    const tenant = await this.tenantRepository.findOne({ where: { id } });
    if (!tenant) {
      throw new NotFoundException(`Tenant ${id} not found`);
    }
    return tenant;
  }

  async findByApiKeyHash(hash: string): Promise<Tenant | null> {
    return this.tenantRepository.findOne({ where: { apiKeyHash: hash } });
  }

  async updateConfig(
    id: string,
    config: Partial<Tenant['config']>,
  ): Promise<Tenant> {
    const tenant = await this.findById(id);
    tenant.config = { ...tenant.config, ...config };
    return this.tenantRepository.save(tenant);
  }
}
