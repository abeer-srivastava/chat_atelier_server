import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Session } from '../entities/session.entity.js';
import { Message } from '../entities/message.entity.js';
import { EscalationService } from './escalation.service.js';

@Module({
  imports: [TypeOrmModule.forFeature([Session, Message])],
  providers: [EscalationService],
  exports: [EscalationService],
})
export class EscalationModule {}
