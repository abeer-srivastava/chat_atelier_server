import {
  Controller,
  Get,
  Post,
  Put,
  Delete,
  Body,
  Param,
  Query,
  UseGuards,
  ParseUUIDPipe,
  Req,
} from '@nestjs/common';
import { FaqService } from './faq.service.js';
import { JwtAuthGuard } from '../auth/jwt-auth.guard.js';
import { AdminGuard } from '../auth/admin.guard.js';
import { CreateFaqDto } from '../common/dto/create-faq.dto.js';
import { UpdateFaqDto } from '../common/dto/update-faq.dto.js';
import type { Request } from 'express';

interface AuthenticatedRequest extends Request {
  user: { tenantId: string; role: string };
}

@Controller('faqs')
@UseGuards(JwtAuthGuard, AdminGuard)
export class FaqController {
  constructor(private readonly faqService: FaqService) {}

  @Get()
  async findAll(
    @Req() req: AuthenticatedRequest,
    @Query('page') page?: string,
    @Query('limit') limit?: string,
  ) {
    const tenantId = req.user.tenantId;
    const pageNum = page ? parseInt(page, 10) : 1;
    const limitNum = limit ? parseInt(limit, 10) : 20;

    const { faqs, total } = await this.faqService.findAll(
      tenantId,
      pageNum,
      limitNum,
    );

    return {
      items: faqs,
      total,
      page: pageNum,
      limit: limitNum,
      totalPages: Math.ceil(total / limitNum),
    };
  }

  @Post()
  async create(
    @Req() req: AuthenticatedRequest,
    @Body() dto: CreateFaqDto,
  ) {
    const tenantId = req.user.tenantId;
    return this.faqService.create(tenantId, dto);
  }

  @Put(':id')
  async update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateFaqDto,
  ) {
    return this.faqService.update(id, dto);
  }

  @Delete(':id')
  async remove(@Param('id', ParseUUIDPipe) id: string) {
    return this.faqService.softDelete(id);
  }
}
