import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { User } from '../iam/entities/user.entity';
import { IamModule } from '../iam/iam.module';
import { AccountController } from './account.controller';
import { AccountService } from './account.service';

@Module({
  imports: [TypeOrmModule.forFeature([User]), IamModule],
  controllers: [AccountController],
  providers: [AccountService],
})
export class AccountModule {}
