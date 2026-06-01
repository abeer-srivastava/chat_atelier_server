import { Injectable, Logger } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository, Between, IsNull, Not } from 'typeorm';
import { Session, SessionStatus } from '../entities/session.entity.js';
import { Message } from '../entities/message.entity.js';

export interface AnalyticsSummary {
  totalSessions: number;
  activeSessions: number;
  escalatedSessions: number;
  resolvedSessions: number;
  totalMessages: number;
  averageCsatScore: number | null;
  faqDeflectionRate: number;
  escalationCount: number;
  dateRange: { from: string; to: string };
}

@Injectable()
export class AnalyticsService {
  private readonly logger = new Logger(AnalyticsService.name);

  constructor(
    @InjectRepository(Session)
    private readonly sessionRepository: Repository<Session>,
    @InjectRepository(Message)
    private readonly messageRepository: Repository<Message>,
  ) {}

  async getSummary(
    tenantId: string,
    from?: string,
    to?: string,
  ): Promise<AnalyticsSummary> {
    const dateFrom = from ? new Date(from) : new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);
    const dateTo = to ? new Date(to) : new Date();

    const baseWhere = {
      tenantId,
      createdAt: Between(dateFrom, dateTo),
    };

    // Total sessions
    const totalSessions = await this.sessionRepository.count({
      where: baseWhere,
    });

    // Active sessions
    const activeSessions = await this.sessionRepository.count({
      where: { ...baseWhere, status: SessionStatus.ACTIVE },
    });

    // Escalated sessions
    const escalatedSessions = await this.sessionRepository.count({
      where: { ...baseWhere, status: SessionStatus.ESCALATED },
    });

    // Resolved sessions
    const resolvedSessions = await this.sessionRepository.count({
      where: { ...baseWhere, status: SessionStatus.RESOLVED },
    });

    // Total messages across sessions for this tenant
    const totalMessages = await this.messageRepository
      .createQueryBuilder('message')
      .innerJoin('message.session', 'session')
      .where('session.tenant_id = :tenantId', { tenantId })
      .andWhere('message.created_at BETWEEN :from AND :to', {
        from: dateFrom,
        to: dateTo,
      })
      .getCount();

    // Average CSAT score
    const csatResult = await this.sessionRepository
      .createQueryBuilder('session')
      .select('AVG(session.csat_score)', 'avg')
      .where('session.tenant_id = :tenantId', { tenantId })
      .andWhere('session.created_at BETWEEN :from AND :to', {
        from: dateFrom,
        to: dateTo,
      })
      .andWhere('session.csat_score IS NOT NULL')
      .getRawOne<{ avg: string | null }>();

    const averageCsatScore = csatResult?.avg
      ? parseFloat(parseFloat(csatResult.avg).toFixed(2))
      : null;

    // FAQ deflection rate: sessions that had at least one FAQ-matched message
    const sessionsWithFaqMatch = await this.messageRepository
      .createQueryBuilder('message')
      .innerJoin('message.session', 'session')
      .where('session.tenant_id = :tenantId', { tenantId })
      .andWhere('message.created_at BETWEEN :from AND :to', {
        from: dateFrom,
        to: dateTo,
      })
      .andWhere('message.faq_id IS NOT NULL')
      .select('COUNT(DISTINCT message.session_id)', 'count')
      .getRawOne<{ count: string }>();

    const deflectedCount = parseInt(sessionsWithFaqMatch?.count || '0', 10);
    const faqDeflectionRate =
      totalSessions > 0 ? deflectedCount / totalSessions : 0;

    // Escalation count (total escalations = escalated sessions)
    const escalationCount = escalatedSessions;

    return {
      totalSessions,
      activeSessions,
      escalatedSessions,
      resolvedSessions,
      totalMessages,
      averageCsatScore,
      faqDeflectionRate: parseFloat(faqDeflectionRate.toFixed(4)),
      escalationCount,
      dateRange: {
        from: dateFrom.toISOString(),
        to: dateTo.toISOString(),
      },
    };
  }
}
