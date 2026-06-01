import {
  WebSocketGateway,
  WebSocketServer,
  SubscribeMessage,
  OnGatewayInit,
  OnGatewayConnection,
  OnGatewayDisconnect,
  MessageBody,
  ConnectedSocket,
} from '@nestjs/websockets';
import { Logger, UseFilters } from '@nestjs/common';
import { Server, Socket } from 'socket.io';
import { ChatService } from './chat.service.js';
import { RedisService } from '../redis/redis.service.js';
import { AuthService } from '../auth/auth.service.js';
import { SessionService } from '../session/session.service.js';

interface JoinPayload {
  token: string;
  sessionId: string;
}

interface MessagePayload {
  token: string;
  sessionId: string;
  text: string;
}

interface TypingPayload {
  sessionId: string;
  isTyping: boolean;
}

interface ClosePayload {
  token: string;
  sessionId: string;
  csatScore?: number;
}

@WebSocketGateway({
  cors: {
    origin: process.env['CORS_ORIGINS']?.split(',') || '*',
  },
  namespace: '/chat',
})
export class ChatGateway
  implements OnGatewayInit, OnGatewayConnection, OnGatewayDisconnect
{
  @WebSocketServer()
  server!: Server;

  private readonly logger = new Logger(ChatGateway.name);

  constructor(
    private readonly chatService: ChatService,
    private readonly redisService: RedisService,
    private readonly authService: AuthService,
    private readonly sessionService: SessionService,
  ) {}

  afterInit(): void {
    this.logger.log('Chat WebSocket Gateway initialized');
  }

  handleConnection(client: Socket): void {
    this.logger.debug(`Client connected: ${client.id}`);
  }

  handleDisconnect(client: Socket): void {
    this.logger.debug(`Client disconnected: ${client.id}`);
  }

  @SubscribeMessage('chat:join')
  async handleJoin(
    @ConnectedSocket() client: Socket,
    @MessageBody() payload: JoinPayload,
  ): Promise<void> {
    try {
      // Validate token
      const decoded = this.authService.verifyToken(payload.token);

      if (decoded.sessionId !== payload.sessionId) {
        client.emit('chat:error', {
          message: 'Session ID mismatch',
        });
        return;
      }

      // Join the Socket.IO room for this session
      await client.join(`session:${payload.sessionId}`);

      // Get session state from Redis
      const sessionState = await this.redisService.getSession(
        payload.sessionId,
      );

      client.emit('chat:joined', {
        sessionId: payload.sessionId,
        status: sessionState?.status || 'ACTIVE',
        turnCount: parseInt(sessionState?.turnCount || '0', 10),
      });

      this.logger.log(
        `Client ${client.id} joined session ${payload.sessionId}`,
      );
    } catch (error) {
      client.emit('chat:error', {
        message: 'Failed to join session',
        details:
          error instanceof Error ? error.message : 'Authentication failed',
      });
    }
  }

  @SubscribeMessage('chat:message')
  async handleMessage(
    @ConnectedSocket() client: Socket,
    @MessageBody() payload: MessagePayload,
  ): Promise<void> {
    try {
      // Validate token
      const decoded = this.authService.verifyToken(payload.token);

      if (decoded.sessionId !== payload.sessionId) {
        client.emit('chat:error', { message: 'Session ID mismatch' });
        return;
      }

      // Rate limit check
      const allowed = await this.redisService.checkRateLimit(
        `chat:${payload.sessionId}`,
        30,
        60,
      );
      if (!allowed) {
        client.emit('chat:error', {
          message: 'Rate limit exceeded. Please slow down.',
        });
        return;
      }

      // Emit typing indicator
      this.server
        .to(`session:${payload.sessionId}`)
        .emit('chat:typing', { isTyping: true });

      // Process the message through ChatService
      const response = await this.chatService.processMessage(
        payload.sessionId,
        decoded.tenantId,
        payload.text,
      );

      // Stop typing
      this.server
        .to(`session:${payload.sessionId}`)
        .emit('chat:typing', { isTyping: false });

      // Emit bot response to the room
      this.server
        .to(`session:${payload.sessionId}`)
        .emit('chat:response', response);

      // If escalated, notify about queue position
      if (response.escalated) {
        this.server
          .to(`session:${payload.sessionId}`)
          .emit('chat:escalated', {
            queuePosition: response.queuePosition,
            message:
              'You have been connected to our support queue. A human agent will be with you shortly.',
          });
      }
    } catch (error) {
      client.emit('chat:error', {
        message: 'Failed to process message',
        details: error instanceof Error ? error.message : 'Unknown error',
      });

      // Stop typing indicator on error
      this.server
        .to(`session:${payload.sessionId}`)
        .emit('chat:typing', { isTyping: false });
    }
  }

  @SubscribeMessage('chat:typing')
  async handleTyping(
    @ConnectedSocket() client: Socket,
    @MessageBody() payload: TypingPayload,
  ): Promise<void> {
    // Broadcast typing indicator to the session room (excluding sender)
    client
      .to(`session:${payload.sessionId}`)
      .emit('chat:typing', { isTyping: payload.isTyping });
  }

  @SubscribeMessage('chat:close')
  async handleClose(
    @ConnectedSocket() client: Socket,
    @MessageBody() payload: ClosePayload,
  ): Promise<void> {
    try {
      // Validate token
      const decoded = this.authService.verifyToken(payload.token);

      if (decoded.sessionId !== payload.sessionId) {
        client.emit('chat:error', { message: 'Session ID mismatch' });
        return;
      }

      // Submit CSAT if provided
      if (
        payload.csatScore !== undefined &&
        payload.csatScore >= 1 &&
        payload.csatScore <= 5
      ) {
        await this.sessionService.submitCsat(
          payload.sessionId,
          payload.csatScore,
        );
      }

      // Close the session
      await this.sessionService.close(payload.sessionId);

      // Notify everyone in the room
      this.server
        .to(`session:${payload.sessionId}`)
        .emit('chat:closed', {
          sessionId: payload.sessionId,
          csatScore: payload.csatScore,
        });

      // Leave the room
      await client.leave(`session:${payload.sessionId}`);

      this.logger.log(`Session ${payload.sessionId} closed by client`);
    } catch (error) {
      client.emit('chat:error', {
        message: 'Failed to close session',
        details: error instanceof Error ? error.message : 'Unknown error',
      });
    }
  }
}
