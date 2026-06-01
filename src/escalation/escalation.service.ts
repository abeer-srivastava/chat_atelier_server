import { Injectable, Logger } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { RedisService } from '../redis/redis.service.js';
import { Session, SessionStatus } from '../entities/session.entity.js';
import { Message, MessageRole } from '../entities/message.entity.js';

export interface EscalationTriggerResult {
  shouldEscalate: boolean;
  reason: string;
}

@Injectable()
export class EscalationService {
  private readonly logger = new Logger(EscalationService.name);

  private readonly humanRequestKeywords = [
    'talk to agent',
    'talk to a human',
    'human agent',
    'speak to someone',
    'real person',
    'talk to someone',
    'human please',
    'agent please',
    'live agent',
    'live chat',
    'operator',
    'representative',
    'speak to a person',
    'connect me to a human',
    'transfer to agent',
  ];

  private readonly frustrationKeywords = [
    'frustrated',
    'angry',
    'terrible',
    'worst',
    'ridiculous',
    'unacceptable',
    'disgusted',
    'furious',
    'outraged',
    'pathetic',
    'useless',
    'incompetent',
    'horrible',
    'awful',
    'fed up',
  ];

  constructor(
    @InjectRepository(Session)
    private readonly sessionRepository: Repository<Session>,
    @InjectRepository(Message)
    private readonly messageRepository: Repository<Message>,
    private readonly redisService: RedisService,
  ) {}

  private queueKey(tenantId: string): string {
    return `escalation:queue:${tenantId}`;
  }

  async escalate(sessionId: string, tenantId: string): Promise<void> {
    // Add to Redis sorted set (score = timestamp for FIFO ordering)
    const score = Date.now();
    await this.redisService.zadd(this.queueKey(tenantId), score, sessionId);

    // Update session status in DB
    await this.sessionRepository.update(sessionId, {
      status: SessionStatus.ESCALATED,
    });

    // Update Redis session state
    await this.redisService.updateSessionField(
      sessionId,
      'status',
      SessionStatus.ESCALATED,
    );

    // Add a system message
    const systemMessage = this.messageRepository.create({
      sessionId,
      role: MessageRole.SYSTEM,
      content:
        'This conversation has been escalated to a human agent. Please wait while we connect you.',
      faqId: null,
      confidence: null,
    });
    await this.messageRepository.save(systemMessage);

    this.logger.log(`Session ${sessionId} escalated for tenant ${tenantId}`);
  }

  async assignAgent(
    sessionId: string,
    agentId: string,
    agentName: string,
  ): Promise<void> {
    await this.redisService.updateSessionField(sessionId, 'status', 'AGENT_ASSIGNED');
    await this.redisService.updateSessionField(sessionId, 'agentId', agentId);

    // Add a system message
    const systemMessage = this.messageRepository.create({
      sessionId,
      role: MessageRole.SYSTEM,
      content: `You are now connected with ${agentName}. How can they help you?`,
      faqId: null,
      confidence: null,
    });
    await this.messageRepository.save(systemMessage);

    this.logger.log(`Agent ${agentId} (${agentName}) assigned to session ${sessionId}`);
  }

  async resolveSession(sessionId: string, tenantId: string): Promise<void> {
    // Update DB
    await this.sessionRepository.update(sessionId, {
      status: SessionStatus.RESOLVED,
      closedAt: new Date(),
    });

    // Update Redis
    await this.redisService.updateSessionField(
      sessionId,
      'status',
      SessionStatus.RESOLVED,
    );

    // Remove from escalation queue
    await this.redisService.zrem(this.queueKey(tenantId), sessionId);

    this.logger.log(`Session ${sessionId} resolved`);
  }

  async getQueuePosition(
    sessionId: string,
    tenantId: string,
  ): Promise<number | null> {
    const rank = await this.redisService.zrank(
      this.queueKey(tenantId),
      sessionId,
    );
    return rank !== null ? rank + 1 : null; // 1-indexed position
  }

  async getQueueDepth(tenantId: string): Promise<number> {
    return this.redisService.zcard(this.queueKey(tenantId));
  }

  checkEscalationTriggers(
    unresolvedCount: number,
    confidence: number | null,
    userMessage: string,
    faqThreshold: number,
  ): EscalationTriggerResult {
    const normalizedMessage = userMessage.toLowerCase();

    // Trigger 1: Explicit human request keywords
    for (const keyword of this.humanRequestKeywords) {
      if (normalizedMessage.includes(keyword)) {
        return {
          shouldEscalate: true,
          reason: `User explicitly requested human agent: "${keyword}"`,
        };
      }
    }

    // Trigger 2: Frustration keywords
    for (const keyword of this.frustrationKeywords) {
      if (normalizedMessage.includes(keyword)) {
        return {
          shouldEscalate: true,
          reason: `Frustration detected: "${keyword}"`,
        };
      }
    }

    // Trigger 3: Confidence below threshold
    if (confidence !== null && confidence < faqThreshold * 0.5) {
      return {
        shouldEscalate: true,
        reason: `Very low confidence: ${confidence.toFixed(2)} (threshold: ${faqThreshold})`,
      };
    }

    // Trigger 4: 3+ consecutive unresolved turns
    if (unresolvedCount >= 3) {
      return {
        shouldEscalate: true,
        reason: `${unresolvedCount} consecutive unresolved turns`,
      };
    }

    return { shouldEscalate: false, reason: '' };
  }
}
