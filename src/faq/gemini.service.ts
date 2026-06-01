import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { GoogleGenerativeAI } from '@google/generative-ai';

@Injectable()
export class GeminiService {
  private readonly logger = new Logger(GeminiService.name);
  private readonly genAI: GoogleGenerativeAI;
  private readonly modelName = 'gemini-2.0-flash';

  constructor(private readonly configService: ConfigService) {
    const apiKey = this.configService.get<string>('GEMINI_API_KEY', '');
    this.genAI = new GoogleGenerativeAI(apiKey);
  }

  async generateResponse(
    userMessage: string,
    context?: string,
  ): Promise<string> {
    try {
      const model = this.genAI.getGenerativeModel({ model: this.modelName });

      const systemPrompt = [
        'You are a helpful enterprise support assistant.',
        'Respond concisely and professionally.',
        'If you cannot answer a question, politely suggest the user contact a human agent.',
        context ? `Context: ${context}` : '',
      ]
        .filter(Boolean)
        .join(' ');

      const result = await model.generateContent({
        contents: [
          {
            role: 'user',
            parts: [{ text: `${systemPrompt}\n\nUser question: ${userMessage}` }],
          },
        ],
        generationConfig: {
          maxOutputTokens: 500,
          temperature: 0.7,
        },
      });

      const response = result.response;
      const text = response.text();
      return text || 'I apologize, but I was unable to generate a response. Please try again or contact a human agent.';
    } catch (error) {
      this.logger.error(
        'Gemini API error',
        error instanceof Error ? error.message : String(error),
      );
      return 'I apologize, but I am experiencing technical difficulties. Please try again later or contact our support team for assistance.';
    }
  }

  async computeSimilarity(
    query: string,
    candidates: string[],
  ): Promise<{ index: number; score: number }> {
    try {
      if (candidates.length === 0) {
        return { index: -1, score: 0 };
      }

      const model = this.genAI.getGenerativeModel({ model: this.modelName });

      const candidateList = candidates
        .map((c, i) => `${i}: "${c}"`)
        .join('\n');

      const prompt = `You are a semantic similarity scorer. Rate how relevant each candidate question is to the user's query on a scale from 0.0 to 1.0.

User query: "${query}"

Candidate questions:
${candidateList}

Respond ONLY with a valid JSON object in this exact format (no markdown, no extra text):
{"results": [{"index": 0, "score": 0.85}, {"index": 1, "score": 0.3}]}

Rules:
- Score 1.0 means the candidate is semantically identical to the query
- Score 0.0 means completely unrelated
- Include scores for ALL candidates
- Respond ONLY with the JSON object`;

      const result = await model.generateContent({
        contents: [
          {
            role: 'user',
            parts: [{ text: prompt }],
          },
        ],
        generationConfig: {
          maxOutputTokens: 500,
          temperature: 0.1,
        },
      });

      const responseText = result.response.text().trim();

      // Extract JSON from potential markdown code blocks
      let jsonText = responseText;
      const jsonMatch = responseText.match(/```(?:json)?\s*([\s\S]*?)```/);
      if (jsonMatch) {
        jsonText = jsonMatch[1].trim();
      }

      const parsed = JSON.parse(jsonText) as {
        results: Array<{ index: number; score: number }>;
      };

      if (!parsed.results || !Array.isArray(parsed.results)) {
        this.logger.warn('Invalid Gemini similarity response format');
        return { index: -1, score: 0 };
      }

      // Find the best match
      let bestIndex = -1;
      let bestScore = 0;

      for (const r of parsed.results) {
        if (typeof r.score === 'number' && r.score > bestScore) {
          bestScore = r.score;
          bestIndex = r.index;
        }
      }

      return { index: bestIndex, score: bestScore };
    } catch (error) {
      this.logger.error(
        'Gemini similarity error',
        error instanceof Error ? error.message : String(error),
      );
      return { index: -1, score: 0 };
    }
  }
}
