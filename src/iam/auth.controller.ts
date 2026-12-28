import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Post,
  Req,
  UseGuards,
} from '@nestjs/common';
import type { Request } from 'express';
import { clientContext } from '../shared/client-context';
import { CurrentUser } from './current-user.decorator';
import type { CurrentUserPayload } from './current-user.decorator';
import { AuthService } from './auth.service';
import { LoginDto } from './dto/login.dto';
import { VerifyTwoFactorDto } from './dto/verify-two-factor.dto';
import { JwtAuthGuard } from './jwt-auth.guard';

@Controller('auth')
export class AuthController {
  constructor(private readonly auth: AuthService) {}

  @Post('login')
  @HttpCode(HttpStatus.OK)
  login(@Body() dto: LoginDto, @Req() req: Request) {
    return this.auth.login(
      dto.identifier,
      dto.password,
      dto.deviceToken,
      clientContext(req).ip,
      dto.trustedDeviceToken,
    );
  }

  @Post('two-factor')
  @HttpCode(HttpStatus.OK)
  verifyTwoFactor(@Body() dto: VerifyTwoFactorDto) {
    return this.auth.verifyTwoFactor(
      dto.challenge,
      dto.code,
      dto.rememberDevice,
    );
  }

  // Renueva el JWT de una sesión en curso — ver AuthService.refresh.
  @Post('refresh')
  @HttpCode(HttpStatus.OK)
  @UseGuards(JwtAuthGuard)
  refresh(@CurrentUser() user: CurrentUserPayload) {
    return this.auth.refresh(user);
  }

  // Just echoes fields already attached to the request by JwtStrategy —
  // no extra DB lookup here, agendaAccess included since that strategy
  // already re-fetches the user row on every request anyway.
  @Get('me')
  @UseGuards(JwtAuthGuard)
  me(@CurrentUser() user: CurrentUserPayload) {
    return {
      firstName: user.firstName,
      lastName: user.lastName,
      role: user.role,
      agendaAccess: user.agendaAccess,
      honorific: user.honorific,
      staffFunction: user.staffFunction,
    };
  }
}
