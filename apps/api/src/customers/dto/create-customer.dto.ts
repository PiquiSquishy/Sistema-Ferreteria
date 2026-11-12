import { Transform } from "class-transformer";
import { ApiProperty, ApiPropertyOptional } from "@nestjs/swagger";
import { IsOptional, IsString, MaxLength, MinLength } from "class-validator";

export class CreateCustomerDto {
  @ApiProperty({ example: "Ferretería Central", maxLength: 160 })
  @Transform(({ value }) => typeof value === "string" ? value.trim() : value)
  @IsString()
  @MinLength(2)
  @MaxLength(160)
  name!: string;

  @ApiProperty({ example: "71234567", maxLength: 40 })
  @Transform(({ value }) => typeof value === "string" ? value.trim() : value)
  @IsString()
  @MinLength(3)
  @MaxLength(40)
  phone!: string;

  @ApiProperty({ example: "Av. Principal 123", maxLength: 240 })
  @Transform(({ value }) => typeof value === "string" ? value.trim() : value)
  @IsString()
  @MinLength(3)
  @MaxLength(240)
  address!: string;

  @ApiPropertyOptional({ example: "1020304012", maxLength: 40 })
  @Transform(({ value }) => typeof value === "string" ? value.trim() : value)
  @IsOptional()
  @IsString()
  @MaxLength(40)
  taxId?: string;
}
