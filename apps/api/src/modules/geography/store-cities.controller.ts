import { Controller, Get, Header } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import {
  ApiEnvelopeArrayResponse,
  ApiErrorResponses,
} from '../../core/swagger/api-responses.decorator';
import { CitiesService } from './cities.service';
import { CityDto, toCityDto } from './city.dto';

@ApiTags('store')
@Controller('store/cities')
export class StoreCitiesController {
  constructor(private readonly cities: CitiesService) {}

  @Get()
  @Header('Cache-Control', 'public, max-age=300')
  @ApiOperation({ summary: 'Cities we deliver to, for address forms' })
  @ApiEnvelopeArrayResponse(CityDto)
  @ApiErrorResponses(429)
  async list(): Promise<CityDto[]> {
    return (await this.cities.listActive()).map(toCityDto);
  }
}
