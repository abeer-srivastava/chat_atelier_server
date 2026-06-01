import { Injectable, Logger } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Message, MessageRole } from '../entities/message.entity.js';
import { FaqService } from '../faq/faq.service.js';
import { GeminiService } from '../faq/gemini.service.js';
import { EscalationService } from '../escalation/escalation.service.js';
import { RedisService } from '../redis/redis.service.js';
import { TenantService } from '../tenant/tenant.service.js';

export interface ChatResponse {
  messageId: string;
  content: string;
  role: MessageRole;
  faqId: string | null;
  confidence: number | null;
  escalated: boolean;
  queuePosition: number | null;
  timestamp: string;
}

@Injectable()
export class ChatService {
  private readonly logger = new Logger(ChatService.name);

  constructor(
    @InjectRepository(Message)
    private readonly messageRepository: Repository<Message>,
    private readonly faqService: FaqService,
    private readonly geminiService: GeminiService,
    private readonly escalationService: EscalationService,
    private readonly redisService: RedisService,
    private readonly tenantService: TenantService,
  ) {}

  async processMessage(
    sessionId: string,
    tenantId: string,
    text: string,
  ): Promise<ChatResponse> {
    // 1. Persist user message
    const userMessage = this.messageRepository.create({
      sessionId,
      role: MessageRole.USER,
      content: text,
      faqId: null,
      confidence: null,
    });
    await this.messageRepository.save(userMessage);

    // 2. Get session state and increment turn count
    const turnCount = await this.redisService.incrementSessionField(
      sessionId,
      'turnCount',
    );

    // 3. Get tenant for threshold
    const tenant = await this.tenantService.findById(tenantId);

    // 4. Try FAQ matching
    const faqMatch = await this.faqService.matchFaq(tenantId, text, tenant);

    let botContent: string;
    let faqId: string | null = null;
    let confidence: number | null = null;
    let escalated = false;
    let queuePosition: number | null = null;

    if (faqMatch) {
      // FAQ match found with sufficient confidence
      botContent = faqMatch.faq.answer;
      faqId = faqMatch.faq.id;
      confidence = faqMatch.confidence;

      // Reset unresolved counter
      await this.redisService.updateSessionField(
        sessionId,
        'unresolvedCount',
        0,
      );

      this.logger.debug(
        `FAQ matched (${faqMatch.matchStage}): ${faqId} with confidence ${confidence}`,
      );
    } else {
      // No FAQ match — use Gemini AI
      botContent = await this.geminiService.generateResponse(text);

      // Increment unresolved counter
      const unresolvedCount = await this.redisService.incrementSessionField(
        sessionId,
        'unresolvedCount',
      );

      // Check escalation triggers
      const escalationCheck = this.escalationService.checkEscalationTriggers(
        unresolvedCount,
        confidence,
        text,
        tenant.faqThreshold,
      );

      if (
        escalationCheck.shouldEscalate &&
        tenant.config.features?.escalationEnabled !== false
      ) {
        await this.escalationService.escalate(sessionId, tenantId);
        escalated = true;
        queuePosition =
          (await this.escalationService.getQueuePosition(
            sessionId,
            tenantId,
          )) ?? null;

        this.logger.log(
          `Escalation triggered for session ${sessionId}: ${escalationCheck.reason}`,
        );
      }
    }

    // 5. Persist bot response
    const botMessage = this.messageRepository.create({
      sessionId,
      role: MessageRole.BOT,
      content: botContent,
      faqId,
      confidence,
    });
    const savedBot = await this.messageRepository.save(botMessage);

    return {
      messageId: savedBot.id,
      content: savedBot.content,
      role: savedBot.role,
      faqId,
      confidence,
      escalated,
      queuePosition,
      timestamp: savedBot.createdAt.toISOString(),
    };
  }
}
