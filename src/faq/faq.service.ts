import { Injectable, NotFoundException, Logger } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Faq } from '../entities/faq.entity.js';
import { Tenant } from '../entities/tenant.entity.js';
import { RedisService } from '../redis/redis.service.js';
import { GeminiService } from './gemini.service.js';
import { CreateFaqDto } from '../common/dto/create-faq.dto.js';
import { UpdateFaqDto } from '../common/dto/update-faq.dto.js';

export interface FaqMatchResult {
  faq: Faq;
  confidence: number;
  matchStage: 'keyword' | 'tfidf' | 'semantic';
}

@Injectable()
export class FaqService {
  private readonly logger = new Logger(FaqService.name);

  constructor(
    @InjectRepository(Faq)
    private readonly faqRepository: Repository<Faq>,
    private readonly redisService: RedisService,
    private readonly geminiService: GeminiService,
  ) {}

  // ─── CRUD ─────────────────────────────────────────────────────────

  async create(tenantId: string, dto: CreateFaqDto): Promise<Faq> {
    const faq = this.faqRepository.create({
      tenantId,
      question: dto.question,
      answer: dto.answer,
      keywords: dto.keywords || [],
      category: dto.category || 'general',
      confidenceThreshold: dto.confidenceThreshold ?? null,
      active: dto.active ?? true,
    });

    const savedFaq = await this.faqRepository.save(faq);
    await this.redisService.invalidateFaqCache(tenantId);
    return savedFaq;
  }

  async findAll(
    tenantId: string,
    page = 1,
    limit = 20,
  ): Promise<{ faqs: Faq[]; total: number }> {
    const [faqs, total] = await this.faqRepository.findAndCount({
      where: { tenantId, active: true },
      order: { createdAt: 'DESC' },
      skip: (page - 1) * limit,
      take: limit,
    });

    return { faqs, total };
  }

  async findById(id: string): Promise<Faq> {
    const faq = await this.faqRepository.findOne({ where: { id } });
    if (!faq) {
      throw new NotFoundException(`FAQ ${id} not found`);
    }
    return faq;
  }

  async update(id: string, dto: UpdateFaqDto): Promise<Faq> {
    const faq = await this.findById(id);
    Object.assign(faq, dto);
    const updated = await this.faqRepository.save(faq);
    await this.redisService.invalidateFaqCache(faq.tenantId);
    return updated;
  }

  async softDelete(id: string): Promise<Faq> {
    const faq = await this.findById(id);
    faq.active = false;
    const updated = await this.faqRepository.save(faq);
    await this.redisService.invalidateFaqCache(faq.tenantId);
    return updated;
  }

  // ─── Matching Pipeline ────────────────────────────────────────────

  async matchFaq(
    tenantId: string,
    userMessage: string,
    tenant: Tenant,
  ): Promise<FaqMatchResult | null> {
    const faqs = await this.getActiveFaqs(tenantId);
    if (faqs.length === 0) {
      return null;
    }

    const normalizedInput = this.normalize(userMessage);
    const threshold = tenant.faqThreshold;

    // Stage 1: Exact keyword match
    const keywordMatch = this.keywordMatch(faqs, normalizedInput);
    if (keywordMatch && keywordMatch.confidence >= threshold) {
      this.logger.debug(`Keyword match: ${keywordMatch.faq.id} (${keywordMatch.confidence})`);
      return keywordMatch;
    }

    // Stage 2: TF-IDF cosine similarity
    const tfidfMatch = this.tfidfMatch(faqs, normalizedInput);
    if (tfidfMatch && tfidfMatch.confidence >= threshold) {
      this.logger.debug(`TF-IDF match: ${tfidfMatch.faq.id} (${tfidfMatch.confidence})`);
      return tfidfMatch;
    }

    // Stage 3: Gemini semantic matching
    const semanticMatch = await this.semanticMatch(faqs, userMessage, threshold);
    if (semanticMatch && semanticMatch.confidence >= threshold) {
      this.logger.debug(`Semantic match: ${semanticMatch.faq.id} (${semanticMatch.confidence})`);
      return semanticMatch;
    }

    return null;
  }

  // ─── Private Helpers ──────────────────────────────────────────────

  private async getActiveFaqs(tenantId: string): Promise<Faq[]> {
    // Try cache first
    const cached = await this.redisService.getFaqCache(tenantId);
    if (cached) {
      return JSON.parse(cached) as Faq[];
    }

    const faqs = await this.faqRepository.find({
      where: { tenantId, active: true },
    });

    await this.redisService.setFaqCache(tenantId, JSON.stringify(faqs));
    return faqs;
  }

  private normalize(text: string): string {
    return text
      .toLowerCase()
      .replace(/[^\w\s]/g, '')
      .replace(/\s+/g, ' ')
      .trim();
  }

  private tokenize(text: string): string[] {
    const stopWords = new Set([
      'i', 'me', 'my', 'we', 'our', 'you', 'your', 'he', 'she', 'it',
      'they', 'the', 'a', 'an', 'and', 'or', 'but', 'in', 'on', 'at',
      'to', 'for', 'of', 'is', 'am', 'are', 'was', 'were', 'be', 'been',
      'do', 'does', 'did', 'has', 'have', 'had', 'will', 'would', 'can',
      'could', 'should', 'may', 'might', 'this', 'that', 'what', 'which',
      'who', 'how', 'when', 'where', 'why', 'not', 'no', 'so', 'if',
      'with', 'from', 'by', 'about', 'into',
    ]);

    return text
      .split(/\s+/)
      .filter((word) => word.length > 1 && !stopWords.has(word));
  }

  // Stage 1: Keyword matching
  private keywordMatch(
    faqs: Faq[],
    normalizedInput: string,
  ): FaqMatchResult | null {
    const inputTokens = new Set(this.tokenize(normalizedInput));
    let bestMatch: FaqMatchResult | null = null;

    for (const faq of faqs) {
      if (!faq.keywords || faq.keywords.length === 0) continue;

      const faqKeywords = faq.keywords.map((k) => k.toLowerCase().trim());
      let matchCount = 0;

      for (const keyword of faqKeywords) {
        if (
          inputTokens.has(keyword) ||
          normalizedInput.includes(keyword)
        ) {
          matchCount++;
        }
      }

      if (matchCount > 0) {
        const confidence = matchCount / faqKeywords.length;
        if (!bestMatch || confidence > bestMatch.confidence) {
          bestMatch = { faq, confidence, matchStage: 'keyword' };
        }
      }
    }

    return bestMatch;
  }

  // Stage 2: TF-IDF cosine similarity
  private tfidfMatch(
    faqs: Faq[],
    normalizedInput: string,
  ): FaqMatchResult | null {
    const inputTokens = this.tokenize(normalizedInput);
    if (inputTokens.length === 0) return null;

    // Build document corpus
    const documents: string[][] = faqs.map((faq) => {
      const faqText = this.normalize(
        `${faq.question} ${(faq.keywords || []).join(' ')}`,
      );
      return this.tokenize(faqText);
    });

    // Build vocabulary & document frequency
    const vocabulary = new Set<string>();
    const docFreq = new Map<string, number>();

    for (const doc of documents) {
      const uniqueTerms = new Set(doc);
      for (const term of uniqueTerms) {
        vocabulary.add(term);
        docFreq.set(term, (docFreq.get(term) || 0) + 1);
      }
    }
    for (const term of inputTokens) {
      vocabulary.add(term);
    }

    const totalDocs = documents.length + 1; // +1 for query document

    // Compute TF-IDF vector for a token list
    const computeTfIdf = (tokens: string[]): Map<string, number> => {
      const tf = new Map<string, number>();
      for (const token of tokens) {
        tf.set(token, (tf.get(token) || 0) + 1);
      }

      const tfidf = new Map<string, number>();
      for (const [term, count] of tf) {
        const termFreq = count / tokens.length;
        const idf = Math.log(totalDocs / (1 + (docFreq.get(term) || 0)));
        tfidf.set(term, termFreq * idf);
      }
      return tfidf;
    };

    // Cosine similarity
    const cosineSimilarity = (
      a: Map<string, number>,
      b: Map<string, number>,
    ): number => {
      let dotProduct = 0;
      let normA = 0;
      let normB = 0;

      for (const [term, val] of a) {
        dotProduct += val * (b.get(term) || 0);
        normA += val * val;
      }
      for (const [, val] of b) {
        normB += val * val;
      }

      const denominator = Math.sqrt(normA) * Math.sqrt(normB);
      return denominator === 0 ? 0 : dotProduct / denominator;
    };

    const queryVector = computeTfIdf(inputTokens);

    let bestMatch: FaqMatchResult | null = null;

    for (let i = 0; i < faqs.length; i++) {
      const docVector = computeTfIdf(documents[i]);
      const similarity = cosineSimilarity(queryVector, docVector);

      if (!bestMatch || similarity > bestMatch.confidence) {
        bestMatch = {
          faq: faqs[i],
          confidence: similarity,
          matchStage: 'tfidf',
        };
      }
    }

    return bestMatch;
  }

  // Stage 3: Gemini semantic matching
  private async semanticMatch(
    faqs: Faq[],
    userMessage: string,
    threshold: number,
  ): Promise<FaqMatchResult | null> {
    try {
      const candidates = faqs.map((f) => f.question);
      const result = await this.geminiService.computeSimilarity(
        userMessage,
        candidates,
      );

      if (result.index >= 0 && result.score >= threshold) {
        return {
          faq: faqs[result.index],
          confidence: result.score,
          matchStage: 'semantic',
        };
      }

      return null;
    } catch (error) {
      this.logger.error(
        'Semantic matching failed',
        error instanceof Error ? error.message : String(error),
      );
      return null;
    }
  }
}
