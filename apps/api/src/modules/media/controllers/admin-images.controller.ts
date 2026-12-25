import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { ApiBody, ApiConsumes, ApiOperation, ApiTags } from '@nestjs/swagger';
import { ImageLimits, Permission } from '@storeapp/shared';
import { CurrentStaff, RequireAnyPermission, StaffOnly } from '../../../core/auth/auth.decorators';
import { type AuthenticatedStaff } from '../../../core/auth/authenticated-staff';
import { DomainError } from '../../../core/http/domain-error';
import {
  ApiEnvelopeResponse,
  ApiErrorResponses,
} from '../../../core/swagger/api-responses.decorator';
import { ImageDto, UpdateImageDto, UploadImageDto, UploadImageFormDto } from '../dto/image.dto';
import { ImagesService } from '../services/images.service';

@ApiTags('admin: images')
@Controller('admin')
export class AdminImagesController {
  constructor(private readonly images: ImagesService) {}

  @Post('uploads/images')
  @RequireAnyPermission(
    Permission.CATALOG_MANAGE,
    Permission.CONTENT_MANAGE,
    Permission.SETTINGS_STORE,
  )
  @UseInterceptors(
    // In memory: the size is capped, and nothing is left on disk.
    FileInterceptor('file', { limits: { fileSize: ImageLimits.BYTES_MAX, files: 1, fields: 10 } }),
  )
  @ApiConsumes('multipart/form-data')
  @ApiBody({ type: UploadImageFormDto })
  @ApiOperation({
    summary: 'Upload an image',
    description:
      'CATALOG and CATEGORY need `catalog.manage`, BANNER `content.manage`, BRAND ' +
      '`settings.store`. Sizes are generated in the background: poll `GET /admin/images/:id` ' +
      'until READY or FAILED. An image nothing uses is deleted after a day. ' +
      '400 IMAGE_TYPE_UNSUPPORTED or IMAGE_DIMENSIONS_INVALID.',
  })
  @ApiEnvelopeResponse(ImageDto, 201)
  @ApiErrorResponses(400, 401, 403, 413, 503)
  upload(
    @UploadedFile() file: Express.Multer.File | undefined,
    @Body() body: UploadImageDto,
    @CurrentStaff() actor: AuthenticatedStaff,
  ): Promise<ImageDto> {
    if (!file) throw DomainError.invalidField('file', 'isNotEmpty', 'Choose a file');
    return this.images.upload({ ...body, file: file.buffer }, actor);
  }

  @Get('images/:id')
  @StaffOnly()
  @ApiOperation({ summary: 'One image, with its status and sizes' })
  @ApiEnvelopeResponse(ImageDto)
  @ApiErrorResponses(400, 401, 403, 404)
  get(@Param('id', ParseUUIDPipe) id: string): Promise<ImageDto> {
    return this.images.get(id);
  }

  @Patch('images/:id')
  @RequireAnyPermission(
    Permission.CATALOG_MANAGE,
    Permission.CONTENT_MANAGE,
    Permission.SETTINGS_STORE,
  )
  @ApiOperation({
    summary: 'Edit the alt text',
    description: 'Needs the permission that uploads this kind of image.',
  })
  @ApiEnvelopeResponse(ImageDto)
  @ApiErrorResponses(400, 401, 403, 404)
  update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: UpdateImageDto,
    @CurrentStaff() actor: AuthenticatedStaff,
  ): Promise<ImageDto> {
    return this.images.updateAlt(id, body, actor);
  }
}
