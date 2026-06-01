import { Module } from '@nestjs/common';
import { JwtModule } from '@nestjs/jwt';
import { PassportModule } from '@nestjs/passport';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AuthService } from './auth.service.js';
import { JwtStrategy } from './jwt.strategy.js';
import { ApiKeyGuard } from './api-key.guard.js';
import { JwtAuthGuard } from './jwt-auth.guard.js';
import { AdminGuard } from './admin.guard.js';
import { Tenant } from '../entities/tenant.entity.js';

@Module({
  imports: [
    PassportModule.register({ defaultStrategy: 'jwt' }),
    JwtModule.registerAsync({
      imports: [ConfigModule],
      inject: [ConfigService],
      useFactory: (configService: ConfigService) => ({
        secret: configService.get<string>(
          'JWT_SECRET',
          'enterprise-chatbot-jwt-secret-change-in-production-2025',
        ),
        signOptions: {
          algorithm: 'HS256',
        },
      }),
    }),
    TypeOrmModule.forFeature([Tenant]),
  ],
  providers: [AuthService, JwtStrategy, ApiKeyGuard, JwtAuthGuard, AdminGuard],
  exports: [AuthService, JwtStrategy, ApiKeyGuard, JwtAuthGuard, AdminGuard, JwtModule],
})
export class AuthModule {}
