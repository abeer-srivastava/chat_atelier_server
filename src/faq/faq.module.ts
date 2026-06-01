import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Faq } from '../entities/faq.entity.js';
import { FaqService } from './faq.service.js';
import { FaqController } from './faq.controller.js';
import { GeminiService } from './gemini.service.js';
import { AuthModule } from '../auth/auth.module.js';

@Module({
  imports: [TypeOrmModule.forFeature([Faq]), AuthModule],
  providers: [FaqService, GeminiService],
  controllers: [FaqController],
  exports: [FaqService, GeminiService],
})
export class FaqModule {}
