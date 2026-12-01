import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsEnum,
  IsInt,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
  MinLength,
  ValidateNested,
} from 'class-validator';
import { Difficulty, Language } from '@prisma/client';

export class TemplateDto {
  @IsEnum(Language)
  language: Language;

  @IsString()
  @MaxLength(20_000)
  starterCode: string;
}

export class TestCaseDto {
  @IsString()
  @MaxLength(100_000)
  input: string;

  @IsString()
  @MaxLength(100_000)
  expectedOutput: string;

  @IsOptional()
  @IsBoolean()
  isHidden?: boolean;
}

export class ProblemDto {
  @IsString()
  @MinLength(3)
  @MaxLength(200)
  title: string;

  /** Условие задачи в Markdown */
  @IsString()
  @MaxLength(50_000)
  description: string;

  @IsOptional()
  @IsEnum(Difficulty)
  difficulty?: Difficulty;

  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  @ArrayMaxSize(10)
  tags?: string[];

  @IsOptional()
  @IsInt()
  @Min(100)
  @Max(10_000)
  timeLimitMs?: number;

  @IsOptional()
  @IsInt()
  @Min(32)
  @Max(256)
  memoryLimitMb?: number;

  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => TemplateDto)
  templates?: TemplateDto[];

  @IsArray()
  @ArrayMaxSize(50)
  @ValidateNested({ each: true })
  @Type(() => TestCaseDto)
  testCases: TestCaseDto[];
}
