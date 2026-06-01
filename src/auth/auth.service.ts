import { Injectable } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { ConfigService } from '@nestjs/config';

export interface JwtPayload {
  tenantId: string;
  sessionId: string;
  role: string;
  iss: string;
  aud: string;
}

@Injectable()
export class AuthService {
  constructor(
    private readonly jwtService: JwtService,
    private readonly configService: ConfigService,
  ) {}

  generateToken(tenantId: string, sessionId: string, role = 'user'): string {
    const payload: JwtPayload = {
      tenantId,
      sessionId,
      role,
      iss: 'enterprise-chatbot',
      aud: 'chatbot-client',
    };

    return this.jwtService.sign(payload, {
      expiresIn: this.configService.get<number>('JWT_EXPIRATION', 1800),
    });
  }

  generateAdminToken(tenantId: string): string {
    const payload: JwtPayload = {
      tenantId,
      sessionId: '',
      role: 'admin',
      iss: 'enterprise-chatbot',
      aud: 'chatbot-admin',
    };

    return this.jwtService.sign(payload, {
      expiresIn: '24h',
    });
  }

  verifyToken(token: string): JwtPayload {
    return this.jwtService.verify<JwtPayload>(token);
  }
}
