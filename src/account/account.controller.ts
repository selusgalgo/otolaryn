import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Patch,
  UseGuards,
} from '@nestjs/common';
import { CurrentUser } from '../iam/current-user.decorator';
import type { CurrentUserPayload } from '../iam/current-user.decorator';
import { JwtAuthGuard } from '../iam/jwt-auth.guard';
import { AuthService } from '../iam/auth.service';
import { AccountService } from './account.service';
import { UpdatePasswordDto } from './dto/update-password.dto';
import { UpdateProfileDto } from './dto/update-profile.dto';
import { UpdateAgendaViewDto } from './dto/update-agenda-view.dto';

// No RolesGuard, no TenantContextInterceptor — every authenticated role,
// including superadmin (no tenant), manages their own account here.
@Controller('account')
@UseGuards(JwtAuthGuard)
export class AccountController {
  constructor(
    private readonly account: AccountService,
    private readonly auth: AuthService,
  ) {}

  @Get()
  getProfile(@CurrentUser() user: CurrentUserPayload) {
    return this.account.getProfile(user.userId);
  }

  @Patch('profile')
  updateProfile(
    @CurrentUser() user: CurrentUserPayload,
    @Body() dto: UpdateProfileDto,
  ) {
    return this.account.updateProfile(user.userId, dto);
  }

  // Cambiar la contraseña cierra todas las sesiones abiertas (token_version),
  // incluida esta: se devuelve un token nuevo para que quien la cambia siga
  // dentro sin volver a entrar.
  @Patch('password')
  @HttpCode(HttpStatus.OK)
  async updatePassword(
    @CurrentUser() user: CurrentUserPayload,
    @Body() dto: UpdatePasswordDto,
  ): Promise<{ accessToken: string }> {
    const tokenVersion = await this.account.updatePassword(user.userId, dto);
    return this.auth.refresh({ ...user, tokenVersion });
  }

  @Patch('agenda-view')
  @HttpCode(HttpStatus.NO_CONTENT)
  async updateAgendaView(
    @CurrentUser() user: CurrentUserPayload,
    @Body() dto: UpdateAgendaViewDto,
  ): Promise<void> {
    await this.account.updateAgendaView(user.userId, dto.agendaView);
  }
}
