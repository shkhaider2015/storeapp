import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AppConfig } from '../config/app-config.service';
import { baseDatabaseOptions } from './database-options';

@Module({})
export class DatabaseModule {
  /** @param applicationName shown in pg_stat_activity (storeapp-api / storeapp-worker). */
  static forRoot(applicationName: string) {
    return {
      module: DatabaseModule,
      imports: [
        TypeOrmModule.forRootAsync({
          inject: [AppConfig],
          useFactory: (config: AppConfig) => ({
            ...baseDatabaseOptions(
              {
                DB_HOST: config.get('DB_HOST'),
                DB_PORT: config.get('DB_PORT'),
                DB_NAME: config.get('DB_NAME'),
                DB_USER: config.get('DB_USER'),
                DB_PASSWORD: config.get('DB_PASSWORD'),
                DB_POOL_SIZE: config.get('DB_POOL_SIZE'),
              },
              applicationName,
            ),
            autoLoadEntities: true,
          }),
        }),
      ],
    };
  }
}
