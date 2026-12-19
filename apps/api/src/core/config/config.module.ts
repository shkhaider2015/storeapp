import { Global, Module } from '@nestjs/common';
import { ConfigModule as NestConfigModule } from '@nestjs/config';
import { AppConfig } from './app-config.service';
import { parseEnv } from './env.schema';

@Global()
@Module({
  imports: [
    NestConfigModule.forRoot({
      // Env files are loaded by Node (--env-file-if-exists), not by Nest.
      ignoreEnvFile: true,
      cache: true,
      validate: (raw) => parseEnv(raw as NodeJS.ProcessEnv),
    }),
  ],
  providers: [AppConfig],
  exports: [AppConfig],
})
export class ConfigModule {}
