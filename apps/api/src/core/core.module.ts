import { Module } from '@nestjs/common';
import { EventEmitterModule } from '@nestjs/event-emitter';
import { AuditModule } from './audit/audit.module';
import { AuthCoreModule } from './auth/auth-core.module';
import { ConfigModule } from './config/config.module';
import { ContextModule } from './context/context.module';
import { DatabaseModule } from './database/database.module';
import { HttpModule } from './http/http.module';
import { LoggingModule } from './logging/logging.module';
import { QueuesModule } from './queues/queues.module';
import { RedisModule } from './redis/redis.module';
import { StateMachineModule } from './state-machine/state-machine.module';

/** Infrastructure shared by the api and worker processes. */
@Module({})
export class CoreModule {
  static forRoot(processName: 'api' | 'worker') {
    return {
      module: CoreModule,
      imports: [
        ConfigModule,
        ContextModule,
        LoggingModule,
        DatabaseModule.forRoot(`storeapp-${processName}`),
        RedisModule,
        EventEmitterModule.forRoot(),
        AuditModule,
        AuthCoreModule,
        StateMachineModule,
        QueuesModule,
        HttpModule,
      ],
      exports: [QueuesModule],
    };
  }
}
