import {
  Injectable,
  NotFoundException,
  BadRequestException,
  Logger,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository, LessThan } from 'typeorm';
import { Session, SessionStatus } from '../entities/session.entity.js';
import { Message } from '../entities/message.entity.js';
import { RedisService } from '../redis/redis.service.js';
import { AuthService } from '../auth/auth.service.js';

@Injectable()
export class SessionService {
  private readonly logger = new Logger(SessionService.name);

  constructor(
    @InjectRepository(Session)
    private readonly sessionRepository: Repository<Session>,
    @InjectRepository(Message)
    private readonly messageRepository: Repository<Message>,
    private readonly redisService: RedisService,
    private readonly authService: AuthService,
  ) {}

  async create(
    tenantId: string,
    userRef?: string,
    metadata?: Record<string, unknown>,
  ): Promise<{ session: Session; token: string }> {
    const session = this.sessionRepository.create({
      tenantId,
      userRef: userRef ?? null,
      status: SessionStatus.ACTIVE,
      metadata: metadata ?? null,
      csatScore: null,
      closedAt: null,
    });

    const savedSession = await this.sessionRepository.save(session);

    // Initialize Redis session state
    await this.redisService.setSession(savedSession.id, {
      status: SessionStatus.ACTIVE,
      turnCount: 0,
      unresolvedCount: 0,
      agentId: '',
    });

    // Generate JWT token
    const token = this.authService.generateToken(tenantId, savedSession.id);

    this.logger.log(`Session created: ${savedSession.id}`);
    return { session: savedSession, token };
  }

  async findById(id: string): Promise<Session & { messageCount: number }> {
    const session = await this.sessionRepository.findOne({ where: { id } });
    if (!session) {
      throw new NotFoundException(`Session ${id} not found`);
    }

    const messageCount = await this.messageRepository.count({
      where: { sessionId: id },
    });

    return Object.assign(session, { messageCount });
  }

  async close(id: string): Promise<Session> {
    const session = await this.sessionRepository.findOne({ where: { id } });
    if (!session) {
      throw new NotFoundException(`Session ${id} not found`);
    }

    session.status = SessionStatus.RESOLVED;
    session.closedAt = new Date();

    const updated = await this.sessionRepository.save(session);
    await this.redisService.updateSessionField(id, 'status', SessionStatus.RESOLVED);

    this.logger.log(`Session closed: ${id}`);
    return updated;
  }

  async getMessages(
    sessionId: string,
    cursor?: string,
    limit = 50,
  ): Promise<{ messages: Message[]; nextCursor: string | null }> {
    // Verify session exists
    const session = await this.sessionRepository.findOne({
      where: { id: sessionId },
    });
    if (!session) {
      throw new NotFoundException(`Session ${sessionId} not found`);
    }

    const queryBuilder = this.messageRepository
      .createQueryBuilder('message')
      .where('message.session_id = :sessionId', { sessionId })
      .orderBy('message.created_at', 'ASC')
      .take(limit + 1);

    if (cursor) {
      const cursorDate = new Date(cursor);
      queryBuilder.andWhere('message.created_at > :cursor', {
        cursor: cursorDate,
      });
    }

    const messages = await queryBuilder.getMany();

    let nextCursor: string | null = null;
    if (messages.length > limit) {
      const last = messages.pop()!;
      nextCursor = last.createdAt.toISOString();
    }

    return { messages, nextCursor };
  }

  async submitCsat(sessionId: string, score: number): Promise<Session> {
    if (score < 1 || score > 5 || !Number.isInteger(score)) {
      throw new BadRequestException('CSAT score must be an integer between 1 and 5');
    }

    const session = await this.sessionRepository.findOne({
      where: { id: sessionId },
    });
    if (!session) {
      throw new NotFoundException(`Session ${sessionId} not found`);
    }

    session.csatScore = score;
    const updated = await this.sessionRepository.save(session);

    this.logger.log(`CSAT submitted for session ${sessionId}: ${score}`);
    return updated;
  }
}
