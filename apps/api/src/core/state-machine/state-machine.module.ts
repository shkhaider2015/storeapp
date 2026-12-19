import { Global, Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { StateMachineService } from './state-machine.service';
import { StatusHistory } from './status-history.entity';
import { TransactionService } from './transaction.service';

@Global()
@Module({
  imports: [TypeOrmModule.forFeature([StatusHistory])],
  providers: [StateMachineService, TransactionService],
  exports: [StateMachineService, TransactionService],
})
export class StateMachineModule {}
