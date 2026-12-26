import { Module } from '@nestjs/common';
import { PostgresSearchService } from './postgres-search.service';
import { SearchService } from './search.service';

/** Text search over products and categories. */
@Module({
  providers: [{ provide: SearchService, useClass: PostgresSearchService }],
  exports: [SearchService],
})
export class SearchModule {}
