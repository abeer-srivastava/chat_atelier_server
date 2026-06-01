import {
  IsString,
  IsOptional,
  IsArray,
  IsNumber,
  MaxLength,
  IsBoolean,
} from 'class-validator';

export class CreateFaqDto {
  @IsString()
  @MaxLength(500)
  question!: string;

  @IsString()
  answer!: string;

  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  keywords?: string[];

  @IsOptional()
  @IsString()
  @MaxLength(100)
  category?: string;

  @IsOptional()
  @IsNumber()
  confidenceThreshold?: number;

  @IsOptional()
  @IsBoolean()
  active?: boolean;
}
