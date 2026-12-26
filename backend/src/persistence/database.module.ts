import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { createDatabaseOptions } from './database.config';

@Module({
  imports: [
    TypeOrmModule.forRootAsync({
      useFactory: () => {
        const databaseOptions = createDatabaseOptions();
        return Object.assign({}, databaseOptions, {
          retryAttempts: 3,
          retryDelay: 1000,
        });
      },
    }),
  ],
})
export class DatabaseModule {}
