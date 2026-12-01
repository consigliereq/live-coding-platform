import {
  IsDateString,
  IsEmail,
  IsEnum,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  MaxLength,
  Min,
  MinLength,
} from 'class-validator';
import { Decision, Language, SessionStatus } from '@prisma/client';

export class CreateSessionDto {
  @IsUUID()
  problemId: string;

  @IsEnum(Language)
  language: Language;

  @IsOptional()
  @IsString()
  @MaxLength(100)
  candidateName?: string;

  @IsOptional()
  @IsEmail()
  candidateEmail?: string;

  @IsOptional()
  @IsDateString()
  startsAt?: string;

  @IsOptional()
  @IsInt()
  @Min(15)
  @Max(240)
  durationMin?: number;
}

export class ListSessionsQuery {
  @IsOptional()
  @IsEnum(SessionStatus)
  status?: SessionStatus;
}

export class JoinSessionDto {
  @IsOptional()
  @IsString()
  @MinLength(1)
  @MaxLength(100)
  name?: string;
}

export class FinishSessionDto {
  @IsOptional()
  @IsString()
  @MaxLength(64 * 1024)
  finalCode?: string;
}

export class FeedbackDto {
  @IsOptional()
  @IsString()
  @MaxLength(20_000)
  notes?: string;

  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(5)
  score?: number;

  @IsOptional()
  @IsIn(Object.values(Decision))
  decision?: Decision;
}
