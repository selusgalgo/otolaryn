import { MiddlewareConsumer, Module, NestModule } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { JwtModule } from '@nestjs/jwt';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Tenant } from '../iam/entities/tenant.entity';
import { IamModule } from '../iam/iam.module';
import {
  MaintenanceStatusController,
  PlatformMaintenanceController,
} from './maintenance.controller';
import { MaintenanceMiddleware } from './maintenance.middleware';
import { MaintenanceHealthService } from './maintenance-health.service';
import { MaintenanceService } from './maintenance.service';

@Module({
  imports: [
    IamModule,
    TypeOrmModule.forFeature([Tenant]),
    // Solo para verificar firmas en el middleware (ver su comentario).
    JwtModule.registerAsync({
      imports: [ConfigModule],
      inject: [ConfigService],
      useFactory: (config: ConfigService) => ({
        secret: config.getOrThrow<string>('JWT_SECRET'),
        verifyOptions: { algorithms: ['HS256'] },
      }),
    }),
  ],
  controllers: [MaintenanceStatusController, PlatformMaintenanceController],
  providers: [MaintenanceService, MaintenanceHealthService],
  exports: [MaintenanceService],
})
export class MaintenanceModule implements NestModule {
  configure(consumer: MiddlewareConsumer): void {
    consumer.apply(MaintenanceMiddleware).forRoutes('*');
  }
}
