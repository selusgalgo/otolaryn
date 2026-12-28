import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { CurrentUser } from '../iam/current-user.decorator';
import type { CurrentUserPayload } from '../iam/current-user.decorator';
import { JwtAuthGuard } from '../iam/jwt-auth.guard';
import { Roles } from '../iam/roles.decorator';
import { RolesGuard } from '../iam/roles.guard';
import { TwoFactorService } from '../iam/two-factor/two-factor.service';
import { TenantContextInterceptor } from '../tenancy/tenant-context.interceptor';
import { CreateUserDto } from './dto/create-user.dto';
import { ListUsersQueryDto } from './dto/list-users-query.dto';
import { ResetPasswordDto } from './dto/reset-password.dto';
import { SetUserActiveDto } from './dto/set-user-active.dto';
import { UpdateUserDto } from './dto/update-user.dto';
import { UsersService } from './users.service';

// Tenant-scoped: manages the users of the caller's own clinic. Creating/
// listing across clinics is PlatformController's job instead.
//
// Listing is also open to recepcion — it needs GET /users?bookable=true to
// populate the practitioner picker when booking an appointment. Creating
// users stays admin-only.
@Controller('users')
@UseGuards(JwtAuthGuard, RolesGuard)
@UseInterceptors(TenantContextInterceptor)
@Roles('admin')
export class UsersController {
  constructor(
    private readonly users: UsersService,
    private readonly twoFactor: TwoFactorService,
  ) {}

  @Get()
  @Roles('admin', 'recepcion')
  async findAll(
    @CurrentUser() user: CurrentUserPayload,
    @Query() query: ListUsersQueryDto,
  ) {
    const users = await this.users.findAll(
      query.role,
      query.bookable === 'true',
    );
    // Quién no tiene el doble factor solo le hace falta a quien administra.
    if (user.role !== 'admin') return users;
    const enabled = await this.twoFactor.enabledAmong(users.map((u) => u.id));
    return users.map((u) => ({ ...u, twoFactorEnabled: enabled.has(u.id) }));
  }

  // Quién ha activado, desactivado o restablecido el doble factor.
  @Get('two-factor-events')
  twoFactorEvents(@CurrentUser() user: CurrentUserPayload) {
    return this.twoFactor.listEvents(user.tenantId!);
  }

  @Post()
  create(@Body() dto: CreateUserDto) {
    return this.users.create(dto);
  }

  @Patch(':id')
  update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateUserDto,
    @CurrentUser() user: CurrentUserPayload,
  ) {
    return this.users.update(id, dto, user);
  }

  @Patch(':id/password')
  resetPassword(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ResetPasswordDto,
  ) {
    return this.users.resetPassword(id, dto);
  }

  // Para quien ha perdido el móvil y los códigos de recuperación.
  @Delete(':id/two-factor')
  @HttpCode(HttpStatus.NO_CONTENT)
  async resetTwoFactor(
    @CurrentUser() user: CurrentUserPayload,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<void> {
    await this.users.resetTwoFactor(id, user);
  }

  // Non-destructive alternative to DELETE below — see UsersService.setActive.
  @Patch(':id/active')
  setActive(
    @CurrentUser() user: CurrentUserPayload,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: SetUserActiveDto,
  ) {
    return this.users.setActive(id, dto.active, user);
  }

  // Lo que se perdería al eliminarlo: se enseña antes de confirmar.
  @Get(':id/deletion-impact')
  deletionImpact(@Param('id', ParseUUIDPipe) id: string) {
    return this.users.deletionImpact(id);
  }

  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  async remove(
    @CurrentUser() user: CurrentUserPayload,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<void> {
    await this.users.remove(id, user);
  }
}
