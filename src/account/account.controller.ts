import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Patch,
  Post,
  UseGuards,
} from '@nestjs/common';
import { CurrentUser } from '../iam/current-user.decorator';
import type { CurrentUserPayload } from '../iam/current-user.decorator';
import { JwtAuthGuard } from '../iam/jwt-auth.guard';
import { AuthService } from '../iam/auth.service';
import { TwoFactorService } from '../iam/two-factor/two-factor.service';
import { AccountService } from './account.service';
import {
  DisableTwoFactorDto,
  StartTwoFactorDto,
  TwoFactorCodeDto,
} from './dto/two-factor.dto';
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
    private readonly twoFactor: TwoFactorService,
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

  @Get('two-factor')
  twoFactorStatus(@CurrentUser() user: CurrentUserPayload) {
    return this.twoFactor.status(user.userId);
  }

  // El secreto para el QR. No protege nada hasta confirmarlo con un código.
  @Post('two-factor/setup')
  @HttpCode(HttpStatus.OK)
  startTwoFactor(
    @CurrentUser() user: CurrentUserPayload,
    @Body() dto: StartTwoFactorDto,
  ) {
    return this.twoFactor.startSetup(user.userId, dto.password);
  }

  // Cierra las demás sesiones, como cambiar la contraseña.
  @Post('two-factor/enable')
  @HttpCode(HttpStatus.OK)
  async enableTwoFactor(
    @CurrentUser() user: CurrentUserPayload,
    @Body() dto: TwoFactorCodeDto,
  ): Promise<{ accessToken: string; recoveryCodes: string[] }> {
    const { tokenVersion, recoveryCodes } = await this.twoFactor.enable(
      user.userId,
      dto.code,
    );
    const { accessToken } = await this.auth.refresh({ ...user, tokenVersion });
    return { accessToken, recoveryCodes };
  }

  @Post('two-factor/recovery-codes')
  @HttpCode(HttpStatus.OK)
  async renewRecoveryCodes(
    @CurrentUser() user: CurrentUserPayload,
    @Body() dto: TwoFactorCodeDto,
  ): Promise<{ recoveryCodes: string[] }> {
    return {
      recoveryCodes: await this.twoFactor.renewRecoveryCodes(
        user.userId,
        dto.code,
      ),
    };
  }

  @Post('two-factor/disable')
  @HttpCode(HttpStatus.NO_CONTENT)
  async disableTwoFactor(
    @CurrentUser() user: CurrentUserPayload,
    @Body() dto: DisableTwoFactorDto,
  ): Promise<void> {
    await this.twoFactor.disable(user.userId, dto.password, dto.code);
  }

  @Delete('two-factor/trusted-devices')
  @HttpCode(HttpStatus.NO_CONTENT)
  async forgetTrustedDevices(
    @CurrentUser() user: CurrentUserPayload,
  ): Promise<void> {
    await this.twoFactor.forgetDevices(user.userId);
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
