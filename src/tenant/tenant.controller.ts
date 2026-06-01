import {
  Controller,
  Post,
  Get,
  Param,
  Body,
  ParseUUIDPipe,
} from '@nestjs/common';
import { TenantService } from './tenant.service.js';
import { CreateTenantDto } from '../common/dto/create-tenant.dto.js';

@Controller('tenants')
export class TenantController {
  constructor(private readonly tenantService: TenantService) {}

  @Post()
  async create(@Body() dto: CreateTenantDto) {
    const { tenant, apiKey } = await this.tenantService.create(dto.name);
    return {
      id: tenant.id,
      name: tenant.name,
      apiKey, // Returned ONCE — client must store securely
      config: tenant.config,
      createdAt: tenant.createdAt,
    };
  }

  @Get(':id')
  async findById(@Param('id', ParseUUIDPipe) id: string) {
    const tenant = await this.tenantService.findById(id);
    return {
      id: tenant.id,
      name: tenant.name,
      config: tenant.config,
      faqThreshold: tenant.faqThreshold,
      createdAt: tenant.createdAt,
      updatedAt: tenant.updatedAt,
    };
  }
}
