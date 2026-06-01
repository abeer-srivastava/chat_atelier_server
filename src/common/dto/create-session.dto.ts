import { IsUUID, IsOptional, IsString, MaxLength, IsObject } from 'class-validator';

export class CreateSessionDto {
  @IsUUID()
  tenantId!: string;

  @IsOptional()
  @IsString()
  @MaxLength(128)
  userRef?: string;

  @IsOptional()
  @IsObject()
  metadata?: Record<string, unknown>;

  @IsOptional()
  @IsString()
  locale?: string;
}
