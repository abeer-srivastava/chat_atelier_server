import {
  Controller,
  Post,
  Get,
  Delete,
  Param,
  Body,
  Query,
  UseGuards,
  ParseUUIDPipe,
  Req,
} from '@nestjs/common';
import { SessionService } from './session.service.js';
import { ApiKeyGuard } from '../auth/api-key.guard.js';
import { JwtAuthGuard } from '../auth/jwt-auth.guard.js';
import { CreateSessionDto } from '../common/dto/create-session.dto.js';
import { SubmitCsatDto } from '../common/dto/submit-csat.dto.js';
import type { Tenant } from '../entities/tenant.entity.js';
import type { Request } from 'express';

interface TenantRequest extends Request {
  tenant: Tenant;
}

@Controller('sessions')
export class SessionController {
  constructor(private readonly sessionService: SessionService) {}

  @Post()
  @UseGuards(ApiKeyGuard)
  async create(
    @Req() req: TenantRequest,
    @Body() dto: CreateSessionDto,
  ) {
    const tenant = req.tenant;
    const { session, token } = await this.sessionService.create(
      tenant.id,
      dto.userRef,
      dto.metadata,
    );

    return {
      sessionId: session.id,
      token,
      status: session.status,
      config: tenant.config,
    };
  }

  @Get(':id')
  @UseGuards(JwtAuthGuard)
  async findById(@Param('id', ParseUUIDPipe) id: string) {
    return this.sessionService.findById(id);
  }

  @Delete(':id')
  @UseGuards(JwtAuthGuard)
  async close(@Param('id', ParseUUIDPipe) id: string) {
    return this.sessionService.close(id);
  }

  @Get(':id/messages')
  @UseGuards(JwtAuthGuard)
  async getMessages(
    @Param('id', ParseUUIDPipe) id: string,
    @Query('cursor') cursor?: string,
    @Query('limit') limit?: string,
  ) {
    const limitNum = limit ? parseInt(limit, 10) : 50;
    return this.sessionService.getMessages(id, cursor, limitNum);
  }

  @Post(':id/csat')
  @UseGuards(JwtAuthGuard)
  async submitCsat(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: SubmitCsatDto,
  ) {
    return this.sessionService.submitCsat(id, dto.score);
  }
}
