import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { StaffModule } from '../staff/staff.module';
import { AdminPhoneRiskController } from './controllers/admin-phone-risk.controller';
import { PhoneRiskProfile } from './entities/phone-risk-profile.entity';
import { PhoneRiskService } from './services/phone-risk.service';

/** Cash on delivery: its rules and phone risk profiles; later settlements. */
@Module({
  imports: [TypeOrmModule.forFeature([PhoneRiskProfile]), StaffModule],
  providers: [PhoneRiskService],
  exports: [PhoneRiskService],
})
export class CodModule {}

/** `/admin/risk` (api only). */
@Module({ imports: [CodModule], controllers: [AdminPhoneRiskController] })
export class CodAdminModule {}
