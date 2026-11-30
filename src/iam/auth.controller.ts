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
import { isIP } from 'node:net';
import { CurrentUser } from './current-user.decorator';
import type { CurrentUserPayload } from './current-user.decorator';
import { AuthService } from './auth.service';
import { LoginDto } from './dto/login.dto';
import { JwtAuthGuard } from './jwt-auth.guard';

// The visitor's address as forwarded by the web app (X-Client-IP), for the
// per-client login limit in AuthService.login. Deliberately no fallback to
// the socket address: every login arrives from the Next server, so falling
// back would put all users of all clinics under one shared counter.
function forwardedClientIp(req: Request): string | null {
  const header = req.headers['x-client-ip'];
  const value = (Array.isArray(header) ? header[0] : header)
    ?.split(',')[0]
    ?.trim();
  return value && isIP(value) ? value : null;
}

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
      forwardedClientIp(req),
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
