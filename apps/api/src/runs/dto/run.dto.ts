import { IsEnum, IsIn, IsOptional, IsString, MaxLength } from 'class-validator';
import { Language } from '@prisma/client';

export class CreateRunDto {
  @IsIn(['run', 'test'])
  type: 'run' | 'test';

  @IsString()
  @MaxLength(64 * 1024)
  code: string;

  /** По умолчанию — язык сессии */
  @IsOptional()
  @IsEnum(Language)
  language?: Language;

  @IsOptional()
  @IsString()
  @MaxLength(64 * 1024)
  stdin?: string;
}
