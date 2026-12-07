import { ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsIn,
  IsOptional,
  IsString,
  MaxLength,
  MinLength,
  ValidateIf,
} from 'class-validator';
import {
  digitsOnly,
  normalizePhone,
  resolveDocumentType,
} from '../../users/utils/brazilian-documents';
import {
  IsBrazilianDocument,
  IsE164Phone,
} from '../../users/validators/is-brazilian-document.decorator';
import { MECHANIC_PROFILE_LIMITS } from '../mechanic-profiles.constants';

const nullableTrim = ({ value }: { value: unknown }) => {
  if (value === null || value === undefined) return value;
  return typeof value === 'string' ? value.trim() : value;
};

const trimSpecialtyList = ({ value }: { value: unknown }) => {
  if (value === null || value === undefined) return value;
  if (!Array.isArray(value)) return value;
  return value.map((item) =>
    typeof item === 'string' ? item.trim() : item,
  );
};

/** Shared optional fields for create/patch (displayName required only on create). */
export class MechanicProfileFieldsDto {
  @ApiPropertyOptional({ example: 'Oficina Centro', nullable: true })
  @IsOptional()
  @ValidateIf((_, value) => value !== null)
  @Transform(nullableTrim)
  @IsString()
  @MinLength(MECHANIC_PROFILE_LIMITS.DISPLAY_NAME_MIN)
  @MaxLength(MECHANIC_PROFILE_LIMITS.DISPLAY_NAME_MAX)
  displayName?: string | null;

  @ApiPropertyOptional({ example: '11222333000181', nullable: true })
  @IsOptional()
  @ValidateIf((_, value) => value !== null)
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? digitsOnly(value) : value,
  )
  @IsString()
  @IsBrazilianDocument()
  document?: string | null;

  @ApiPropertyOptional({
    example: 'CNPJ',
    enum: ['CPF', 'CNPJ'],
    nullable: true,
  })
  @IsOptional()
  @ValidateIf((_, value) => value !== null)
  @Transform(({
    value,
    obj,
  }: {
    value: unknown;
    obj: MechanicProfileFieldsDto;
  }) => {
    if (value === null || value === undefined) {
      if (typeof obj.document === 'string' && obj.document.length > 0) {
        return resolveDocumentType(obj.document, null);
      }
      return value;
    }
    return typeof value === 'string' ? value.trim().toUpperCase() : value;
  })
  @IsIn(['CPF', 'CNPJ'])
  documentType?: string | null;

  @ApiPropertyOptional({ example: '+5511999999999', nullable: true })
  @IsOptional()
  @ValidateIf((_, value) => value !== null)
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? normalizePhone(value) : value,
  )
  @IsString()
  @IsE164Phone()
  phone?: string | null;

  @ApiPropertyOptional({ example: 'São Paulo', nullable: true })
  @IsOptional()
  @ValidateIf((_, value) => value !== null)
  @Transform(nullableTrim)
  @IsString()
  @MaxLength(MECHANIC_PROFILE_LIMITS.CITY_MAX)
  city?: string | null;

  @ApiPropertyOptional({
    example: 'Rua das Oficinas, 100',
    nullable: true,
  })
  @IsOptional()
  @ValidateIf((_, value) => value !== null)
  @Transform(nullableTrim)
  @IsString()
  @MaxLength(MECHANIC_PROFILE_LIMITS.SERVICE_ADDRESS_MAX)
  serviceAddress?: string | null;

  @ApiPropertyOptional({
    type: [String],
    example: ['motor', 'freios'],
    nullable: true,
  })
  @IsOptional()
  @ValidateIf((_, value) => value !== null)
  @Transform(trimSpecialtyList)
  @IsArray()
  @ArrayMaxSize(MECHANIC_PROFILE_LIMITS.SPECIALTIES_MAX)
  @IsString({ each: true })
  @MinLength(MECHANIC_PROFILE_LIMITS.SPECIALTY_MIN, { each: true })
  @MaxLength(MECHANIC_PROFILE_LIMITS.SPECIALTY_MAX, { each: true })
  specialties?: string[] | null;

  @ApiPropertyOptional({
    example: 'Atendimento em geral e diagnóstico eletrônico.',
    nullable: true,
  })
  @IsOptional()
  @ValidateIf((_, value) => value !== null)
  @Transform(nullableTrim)
  @IsString()
  @MaxLength(MECHANIC_PROFILE_LIMITS.DESCRIPTION_MAX)
  description?: string | null;
}
