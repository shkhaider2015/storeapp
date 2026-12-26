import { Global, Module } from '@nestjs/common';
import { ConfigModule as NestConfigModule } from '@nestjs/config';
import { AppConfig } from './app-config.service';
import { CONFIG_OPTIONS } from './config-options';

@Global()
@Module({
  imports: [NestConfigModule.forRoot(CONFIG_OPTIONS)],
  providers: [AppConfig],
  exports: [AppConfig],
})
export class ConfigModule {}
